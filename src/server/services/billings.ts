import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import type { Actor } from "../auth/actor";
import { recordEvent } from "../audit";
import { assertPermission, visibleOwnerIds } from "../authz/scope";
import { fetchInvoices } from "../zoho";
import { getSetting, settingEntityId } from "./settings";
import { mapInvoice, type BillingRef } from "@/domain/billing";
import { fiscalYearOf, fiscalYearRange } from "@/domain/fiscal";

/**
 * Pulls invoices from Zoho Books and keeps one billing row per invoice and business unit, credited to the sales
 * person on the invoice. Re-running updates rows in place (the Zoho id is the key); nothing is ever deleted.
 */
export async function syncZoho(actor: Actor, input: { since?: string | null }, requestId: string) {
  assertPermission(actor, "lookups.manage");
  const cfg = await getSetting("zoho");
  const { from } = fiscalYearRange(fiscalYearOf(new Date()));
  const since = input.since ?? cfg.lastSyncAt?.slice(0, 10) ?? from.toISOString().slice(0, 10);
  const [users, businessUnits] = await Promise.all([db.user.findMany({ where: { isActive: true, role: { in: ["SALES", "SALES_HEAD", "ADMIN"] } }, select: { id: true, fullName: true } }), db.businessUnit.findMany({ select: { id: true, name: true } })]);
  const ref: BillingRef = { users, businessUnits, salespeople: cfg.salespeople ?? {}, buField: cfg.buField };
  const invoices = await fetchInvoices(since);
  let written = 0;
  const skipped: string[] = [];
  const unmapped = new Set<string>();
  for (const inv of invoices) {
    const m = mapInvoice(inv, ref);
    for (const s of m.skipped) {
      skipped.push(s);
      if (/not mapped/.test(s) && inv.salesperson_name) unmapped.add(inv.salesperson_name);
    }
    for (const r of m.rows) {
      await db.billing.upsert({
        where: { source_externalId: { source: "ZOHO", externalId: r.externalId } },
        create: { source: "ZOHO", externalId: r.externalId, userId: r.userId, businessUnitId: r.businessUnitId, invoiceDate: new Date(`${r.invoiceDate}T00:00:00Z`), invoiceNumber: r.invoiceNumber, customerName: r.customerName, amount: r.amount, gmAmount: r.gmAmount },
        update: { userId: r.userId, invoiceDate: new Date(`${r.invoiceDate}T00:00:00Z`), invoiceNumber: r.invoiceNumber, customerName: r.customerName, amount: r.amount, gmAmount: r.gmAmount },
      });
      written++;
    }
  }
  const note = `${invoices.length} invoice${invoices.length === 1 ? "" : "s"} since ${since}: ${written} billing row${written === 1 ? "" : "s"} written${skipped.length ? `, ${skipped.length} skipped` : ""}${unmapped.size ? ` · not mapped: ${[...unmapped].join(", ")}` : ""}`;
  const now = new Date().toISOString();
  await db.$transaction(async (tx) => {
    const row = await tx.setting.findUnique({ where: { key: "zoho" } });
    const value = { ...((row?.value as Record<string, unknown>) ?? {}), lastSyncAt: now, lastSyncNote: note } as Prisma.InputJsonValue;
    await tx.setting.upsert({ where: { key: "zoho" }, create: { key: "zoho", value, updatedById: actor.id }, update: { value, updatedById: actor.id } });
    await recordEvent(tx, { entityType: "setting", entityId: settingEntityId("zoho"), action: "UPDATE", userId: actor.id, requestId, field: "sync", newValue: note });
  });
  return { since, invoices: invoices.length, written, skipped: skipped.slice(0, 50), skippedCount: skipped.length, unmapped: [...unmapped], lastSyncAt: now, note };
}

/** Billing rows for people in the actor's scope, newest first; the detail behind a card's actuals. */
export async function listBillings(actor: Actor, f: { userId?: string; fiscalYear: number }) {
  assertPermission(actor, "targets.view");
  const ids = await visibleOwnerIds(actor);
  if (f.userId && ids !== null && !ids.includes(f.userId)) return { rows: [] };
  const { from, to } = fiscalYearRange(f.fiscalYear);
  const rows = await db.billing.findMany({
    where: { invoiceDate: { gte: from, lte: to }, ...(f.userId ? { userId: f.userId } : ids ? { userId: { in: ids } } : {}) },
    include: { businessUnit: { select: { name: true } }, user: { select: { fullName: true } } },
    orderBy: { invoiceDate: "desc" },
    take: 500,
  });
  return { rows: rows.map((r) => ({ id: r.id, user: r.user.fullName, businessUnit: r.businessUnit.name, invoiceDate: r.invoiceDate.toISOString().slice(0, 10), invoiceNumber: r.invoiceNumber, customerName: r.customerName, amount: r.amount.toString(), gmAmount: r.gmAmount?.toString() ?? null, source: r.source })) };
}
