import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import type { Actor } from "../auth/actor";
import { NotFound } from "../errors";
import { recordChanges, recordEvent } from "../audit";
import { assertPermission, usersLite, visibleOwnerIds } from "../authz/scope";
import { teamUserIds, type UserRef } from "@/domain/scope";
import { computeCard, type CardLineInput, type CardResult } from "@/domain/variable-pay";
import { fiscalYearRange, fyLabel } from "@/domain/fiscal";
import { toNumber } from "@/domain/money";
import { DEFAULT_LABELS, type TargetCardInput } from "@/contracts/targets";
import { getSetting } from "./settings";

export type ActualSource = "ZOHO" | "CRM" | "MANUAL" | "NONE";

const cardInclude = { lines: { include: { businessUnit: { select: { id: true, name: true, colourToken: true } } }, orderBy: { sortOrder: "asc" } }, user: { select: { id: true, fullName: true, role: true, managerId: true, manager: { select: { fullName: true } } } } } as const;
type CardRecord = Prisma.TargetCardGetPayload<{ include: typeof cardInclude }>;

/** GM actual per business unit for a set of people in a fiscal year, from billings first and the CRM's closed-won deals otherwise. */
async function actualsByBu(userIds: string[], fiscalYear: number): Promise<Map<string, { byBu: Map<string, number>; source: ActualSource }>> {
  const out = new Map<string, { byBu: Map<string, number>; source: ActualSource }>();
  if (!userIds.length) return out;
  const { from, to } = fiscalYearRange(fiscalYear);
  const toEnd = new Date(to.getTime() + 86_400_000);
  const billed = await db.billing.groupBy({ by: ["userId", "businessUnitId"], where: { userId: { in: userIds }, invoiceDate: { gte: from, lte: to } }, _sum: { gmAmount: true, amount: true } });
  const billedUsers = new Set(billed.map((b) => b.userId));
  for (const b of billed) {
    const u = out.get(b.userId) ?? { byBu: new Map(), source: "ZOHO" as ActualSource };
    // billings without a cost count their full amount: better a known billing than a blank
    u.byBu.set(b.businessUnitId, (u.byBu.get(b.businessUnitId) ?? 0) + toNumber(b._sum.gmAmount ?? b._sum.amount));
    out.set(b.userId, u);
  }
  const rest = userIds.filter((id) => !billedUsers.has(id));
  if (rest.length) {
    const deals = await db.deal.findMany({ where: { ownerId: { in: rest }, stage: "CLOSED_WON", deletedAt: null, closedAt: { gte: from, lt: toEnd } }, select: { ownerId: true, lines: { select: { businessUnitId: true, lineValue: true, lineCost: true } } } });
    for (const d of deals) {
      const u = out.get(d.ownerId) ?? { byBu: new Map(), source: "CRM" as ActualSource };
      for (const l of d.lines) u.byBu.set(l.businessUnitId, (u.byBu.get(l.businessUnitId) ?? 0) + toNumber(l.lineValue) - toNumber(l.lineCost));
      out.set(d.ownerId, u);
    }
    for (const id of rest) if (!out.has(id)) out.set(id, { byBu: new Map(), source: "NONE" });
  }
  return out;
}

const sumBu = (m: Map<string, number> | undefined) => [...(m?.values() ?? [])].reduce((a, b) => a + b, 0);

/** The card's lines with their actuals filled in by the rules above, computed through the pure variable-pay module. */
async function evaluate(card: CardRecord, users: UserRef[]): Promise<{ result: CardResult; source: ActualSource; lines: (CardResult["lines"][number] & { id: string; businessUnitId: string | null; manualActual: string | null; weightInput: string | null })[] }> {
  const team = teamUserIds(users, card.userId);
  const actuals = await actualsByBu([card.userId, ...team], card.fiscalYear);
  const own = actuals.get(card.userId);
  const inputs: CardLineInput[] = card.lines.map((l) => {
    const manual = l.manualActual === null ? null : l.manualActual.toString();
    const actual = l.kind === "OTHER" ? manual : manual ?? (l.kind === "BU" ? (own && own.source !== "NONE" ? own.byBu.get(l.businessUnitId!) ?? 0 : null) : team.length ? team.reduce((a, id) => a + sumBu(actuals.get(id)?.byBu), 0) : null);
    return { kind: l.kind, label: l.kind === "BU" ? l.businessUnit?.name ?? "Business unit" : l.label ?? DEFAULT_LABELS[l.kind], target: l.gmTarget.toString(), weightPct: l.weightPct?.toString() ?? null, actual };
  });
  const result = computeCard({ pool: card.variablePool.toString(), lines: inputs });
  const source: ActualSource = card.lines.some((l) => l.kind === "BU" && l.manualActual !== null) ? "MANUAL" : own?.source ?? "NONE";
  return { result, source, lines: result.lines.map((r, i) => ({ ...r, id: card.lines[i]!.id, businessUnitId: card.lines[i]!.businessUnitId, manualActual: card.lines[i]!.manualActual?.toString() ?? null, weightInput: card.lines[i]!.weightPct?.toString() ?? null })) };
}

async function cardOut(card: CardRecord) {
  const users = await usersLite();
  const e = await evaluate(card, users);
  const zoho = await getSetting("zoho");
  return {
    id: card.id,
    userId: card.userId,
    user: { fullName: card.user.fullName, role: card.user.role, manager: card.user.manager?.fullName ?? null },
    fiscalYear: card.fiscalYear,
    fyLabel: fyLabel(card.fiscalYear),
    variablePool: card.variablePool.toString(),
    notes: card.notes,
    /** Where the BU actuals come from: Zoho Books billings, the CRM's closed-won deals, a hand-entered figure, or nothing yet */
    actualSource: e.source,
    lastSyncAt: zoho.lastSyncAt ?? null,
    isLeader: teamUserIds(users, card.userId).length > 0,
    lines: e.lines,
    totals: { targetTotal: e.result.targetTotal, actualTotal: e.result.actualTotal, overallPct: e.result.overallPct, weightTotal: e.result.weightTotal, weightsOk: e.result.weightsOk, basePayout: e.result.basePayout, accelerator1: e.result.accelerator1, accelerator2: e.result.accelerator2, totalPayout: e.result.totalPayout },
    updatedAt: card.updatedAt,
  };
}
export type TargetCardView = Awaited<ReturnType<typeof cardOut>>;

async function inScope(actor: Actor, userId: string) {
  const ids = await visibleOwnerIds(actor);
  if (ids !== null && !ids.includes(userId)) throw new NotFound("That person is not in your team.");
}

/** Every sales person in the actor's scope for the year, with their card's headline numbers when one exists. */
export async function listCards(actor: Actor, fiscalYear: number) {
  assertPermission(actor, "targets.view");
  const ids = await visibleOwnerIds(actor);
  const people = await db.user.findMany({ where: { isActive: true, role: { in: ["SALES", "SALES_HEAD"] }, ...(ids ? { id: { in: ids } } : {}) }, select: { id: true, fullName: true, role: true, managerId: true, manager: { select: { fullName: true } } }, orderBy: { fullName: "asc" } });
  const cards = await db.targetCard.findMany({ where: { fiscalYear, userId: { in: people.map((p) => p.id) } }, include: cardInclude });
  const users = await usersLite();
  const rows = [];
  for (const p of people) {
    const card = cards.find((c) => c.userId === p.id);
    const e = card ? await evaluate(card, users) : null;
    rows.push({ userId: p.id, fullName: p.fullName, role: p.role, manager: p.manager?.fullName ?? null, isLeader: teamUserIds(users, p.id).length > 0, card: card && e ? { variablePool: card.variablePool.toString(), lineCount: card.lines.length, actualSource: e.source, ...e.result } : null });
  }
  return { fiscalYear, fyLabel: fyLabel(fiscalYear), rows };
}

export async function getCard(actor: Actor, userId: string, fiscalYear: number) {
  assertPermission(actor, "targets.view");
  await inScope(actor, userId);
  const card = await db.targetCard.findUnique({ where: { userId_fiscalYear: { userId, fiscalYear } }, include: cardInclude });
  if (!card) {
    const user = await db.user.findFirst({ where: { id: userId, isActive: true, role: { in: ["SALES", "SALES_HEAD"] } }, select: { id: true, fullName: true, role: true, manager: { select: { fullName: true } } } });
    if (!user) throw new NotFound();
    return { card: null, user: { id: user.id, fullName: user.fullName, role: user.role, manager: user.manager?.fullName ?? null }, fiscalYear, fyLabel: fyLabel(fiscalYear), isLeader: teamUserIds(await usersLite(), userId).length > 0 };
  }
  return { card: await cardOut(card), user: { id: card.user.id, fullName: card.user.fullName, role: card.user.role, manager: card.user.manager?.fullName ?? null }, fiscalYear, fyLabel: fyLabel(fiscalYear), isLeader: teamUserIds(await usersLite(), userId).length > 0 };
}

/** Creates or replaces the card and its lines; every change is audited. */
export async function putCard(actor: Actor, userId: string, fiscalYear: number, input: TargetCardInput, requestId: string) {
  assertPermission(actor, "targets.set");
  await inScope(actor, userId);
  const user = await db.user.findFirst({ where: { id: userId, isActive: true, role: { in: ["SALES", "SALES_HEAD"] } }, select: { id: true } });
  if (!user) throw new NotFound();
  const before = await db.targetCard.findUnique({ where: { userId_fiscalYear: { userId, fiscalYear } }, include: cardInclude });
  const card = await db.$transaction(async (tx) => {
    const c = await tx.targetCard.upsert({ where: { userId_fiscalYear: { userId, fiscalYear } }, create: { userId, fiscalYear, variablePool: input.variablePool, notes: input.notes ?? null }, update: { variablePool: input.variablePool, notes: input.notes ?? null } });
    await tx.targetLine.deleteMany({ where: { cardId: c.id } });
    for (const [i, l] of input.lines.entries()) {
      await tx.targetLine.create({ data: { cardId: c.id, kind: l.kind, businessUnitId: l.kind === "BU" ? l.businessUnitId : null, label: l.kind === "BU" ? null : l.label ?? DEFAULT_LABELS[l.kind], gmTarget: l.gmTarget, weightPct: l.weightPct ?? null, manualActual: l.manualActual ?? null, sortOrder: i } });
    }
    const head: { variablePool: string | null; notes: string | null } = before ? { variablePool: before.variablePool.toString(), notes: before.notes } : { variablePool: null, notes: null };
    await recordChanges(tx, { entityType: "target_card", entityId: c.id, userId: actor.id, requestId, before: head, after: { variablePool: input.variablePool, notes: input.notes ?? null } });
    const describe = (ls: { kind: string; businessUnit?: { name: string } | null; businessUnitId?: string | null; label?: string | null; gmTarget: { toString(): string }; manualActual?: { toString(): string } | null }[]) =>
      ls.map((l) => `${l.kind === "BU" ? l.businessUnit?.name ?? l.businessUnitId : l.label}: ${l.gmTarget.toString()}${l.manualActual != null ? ` (actual ${l.manualActual.toString()})` : ""}`).join("; ");
    const after = await tx.targetCard.findUniqueOrThrow({ where: { id: c.id }, include: cardInclude });
    const oldLines = before ? describe(before.lines) : null;
    const newLines = describe(after.lines);
    if (oldLines !== newLines) await recordEvent(tx, { entityType: "target_card", entityId: c.id, action: before ? "UPDATE" : "CREATE", userId: actor.id, requestId, field: "lines", oldValue: oldLines, newValue: newLines });
    return after;
  });
  return cardOut(card);
}

/** What Home shows: the person's own card, and for anyone with reports the team's cards side by side. */
export async function homeTargets(actor: Actor, fiscalYear: number) {
  const users = await usersLite();
  const own = await db.targetCard.findUnique({ where: { userId_fiscalYear: { userId: actor.id, fiscalYear } }, include: cardInclude });
  const ownCard = own ? await cardOut(own) : null;
  const teamIds = teamUserIds(users, actor.id);
  const members = teamIds.length ? await db.user.findMany({ where: { id: { in: teamIds }, isActive: true, role: { in: ["SALES", "SALES_HEAD"] } }, select: { id: true, fullName: true, role: true }, orderBy: { fullName: "asc" } }) : [];
  const cards = members.length ? await db.targetCard.findMany({ where: { fiscalYear, userId: { in: members.map((m) => m.id) } }, include: cardInclude }) : [];
  const team = [];
  for (const m of members) {
    const card = cards.find((c) => c.userId === m.id);
    const e = card ? await evaluate(card, users) : null;
    team.push({ userId: m.id, fullName: m.fullName, role: m.role, isLeader: teamUserIds(users, m.id).length > 0, targetTotal: e?.result.targetTotal ?? null, actualTotal: e?.result.actualTotal ?? null, overallPct: e?.result.overallPct ?? null, totalPayout: e?.result.totalPayout ?? null, actualSource: e?.source ?? null });
  }
  team.sort((a, b) => Number(b.overallPct ?? -1e9) - Number(a.overallPct ?? -1e9));
  return { fiscalYear, fyLabel: fyLabel(fiscalYear), own: ownCard, team, canSet: actor.role === "ADMIN" || actor.role === "SALES_HEAD" };
}
