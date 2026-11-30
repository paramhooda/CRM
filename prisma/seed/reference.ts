// Reference data: lookups, catalogue, people and the example approval rules. Safe to run again: lookups are
// upserted by name, products and people are created only when missing, so an admin's edits (prices, roles,
// passwords, deactivations) survive a later run.
import bcrypt from "bcryptjs";
import type { PrismaClient } from "../../src/generated/prisma/client";
import { BUSINESS_UNITS, DOCUMENT_KINDS, INDUSTRIES, LEAD_SOURCES, LOSS_REASONS, OEMS, SALES_METHODS, SEGMENTS } from "./data/lookups";
import { PRODUCTS } from "./data/products";
import { DEMO_PASSWORD, PEOPLE, emailOf } from "./data/people";

export type Reference = Awaited<ReturnType<typeof seedReference>>;

export type ReferenceOptions = {
  /** The password every seeded person starts with */
  password?: string;
  /** Real installations: everyone sets their own password at first sign-in */
  mustChangePassword?: boolean;
};

export async function seedReference(db: PrismaClient, log: (s: string) => void, opts: ReferenceOptions = {}) {
  // Lookups
  const bus = new Map<string, { id: string; subs: Map<string, { id: string; needsPresales: boolean }> }>();
  for (const [i, bu] of BUSINESS_UNITS.entries()) {
    const row = await db.businessUnit.upsert({
      where: { name: bu.name },
      create: { name: bu.name, code: bu.code, colourToken: bu.colourToken, sortOrder: i },
      update: { code: bu.code, colourToken: bu.colourToken, sortOrder: i },
    });
    const subs = new Map<string, { id: string; needsPresales: boolean }>();
    for (const [j, sub] of bu.subBusinessUnits.entries()) {
      const s = await db.subBusinessUnit.upsert({
        where: { businessUnitId_name: { businessUnitId: row.id, name: sub.name } },
        create: { businessUnitId: row.id, name: sub.name, needsPresales: sub.needsPresales, sortOrder: j },
        update: { needsPresales: sub.needsPresales, sortOrder: j },
      });
      subs.set(sub.name, { id: s.id, needsPresales: sub.needsPresales });
    }
    bus.set(bu.name, { id: row.id, subs });
  }
  const oems = new Map<string, { id: string; isOwnIp: boolean }>();
  for (const [i, o] of OEMS.entries()) {
    const row = await db.oem.upsert({ where: { name: o.name }, create: { name: o.name, isOwnIp: o.isOwnIp, sortOrder: i }, update: { isOwnIp: o.isOwnIp, sortOrder: i } });
    oems.set(o.name, { id: row.id, isOwnIp: o.isOwnIp });
  }
  const simple = async (model: { upsert: (a: { where: { name: string }; create: { name: string; sortOrder: number }; update: { sortOrder: number } }) => Promise<{ id: string; name: string }> }, names: string[]) => {
    const m = new Map<string, string>();
    for (const [i, name] of names.entries()) m.set(name, (await model.upsert({ where: { name }, create: { name, sortOrder: i }, update: { sortOrder: i } })).id);
    return m;
  };
  const leadSources = await simple(db.leadSource, LEAD_SOURCES);
  const segments = await simple(db.segment, SEGMENTS);
  const industries = await simple(db.industry, INDUSTRIES);
  const salesMethods = await simple(db.salesMethod, SALES_METHODS);
  const lossReasons = new Map<string, string>();
  for (const [i, r] of LOSS_REASONS.entries())
    lossReasons.set(r.name, (await db.lossReason.upsert({ where: { name: r.name }, create: { name: r.name, appliesTo: r.appliesTo, sortOrder: i }, update: { appliesTo: r.appliesTo, sortOrder: i } })).id);
  const documentKinds = new Map<string, string>();
  for (const [i, k] of DOCUMENT_KINDS.entries())
    documentKinds.set(
      k.name,
      (
        await db.documentKind.upsert({
          where: { name: k.name },
          create: { name: k.name, restrictedToSales: k.restrictedToSales, requiredAtWon: k.requiredAtWon, sortOrder: i },
          update: { restrictedToSales: k.restrictedToSales, requiredAtWon: k.requiredAtWon, sortOrder: i },
        })
      ).id,
    );
  log(`Lookups: ${BUSINESS_UNITS.length} BUs, ${OEMS.length} OEMs`);

  // People: created once with the starting password; a person already there keeps their password, role and status
  const password = opts.password ?? DEMO_PASSWORD;
  const passwordHash = await bcrypt.hash(password, 10);
  const users = new Map<string, { id: string; role: string; email: string }>();
  let created = 0;
  for (const p of PEOPLE) {
    const email = emailOf(p);
    const existing = await db.user.findUnique({ where: { email } });
    const row = existing ?? (await db.user.create({ data: { fullName: p.fullName, email, role: p.role, title: p.title, mustChangePassword: !!opts.mustChangePassword } }));
    if (!existing) {
      created++;
      await db.authIdentity.create({ data: { userId: row.id, provider: "PASSWORD", providerSubject: email, passwordHash } });
    }
    users.set(p.fullName, { id: row.id, role: p.role, email });
  }
  for (const p of PEOPLE) {
    if (!p.manager) continue;
    const u = users.get(p.fullName)!;
    const current = await db.user.findUnique({ where: { id: u.id }, select: { managerId: true } });
    if (!current?.managerId) await db.user.update({ where: { id: u.id }, data: { managerId: users.get(p.manager)!.id } });
  }
  log(`People: ${PEOPLE.length} (${created} created${created ? `, starting password ${password}${opts.mustChangePassword ? ", changed at first sign-in" : ""}` : ""})`);

  // Catalogue: created once; prices and costs are the admin's to change afterwards
  const products: { id: string; name: string; bu: string; sub: string; oem: string; revenueModel: "ONE_TIME" | "ARR"; termMonths: number | null; listPrice: number; standardCost: number | null; unit: string }[] = [];
  let newProducts = 0;
  for (const [i, sp] of PRODUCTS.entries()) {
    const oem = oems.get(sp.oem)!;
    const bu = bus.get(sp.businessUnit)!;
    const existing = await db.product.findUnique({ where: { oemId_name: { oemId: oem.id, name: sp.name } } });
    const row = existing ?? (await db.product.create({
      data: {
        code: `PRD-${String(i + 1).padStart(4, "0")}`, name: sp.name, businessUnitId: bu.id, subBusinessUnitId: bu.subs.get(sp.subBusinessUnit)!.id, oemId: oem.id, unit: sp.unit,
        revenueModel: sp.revenueModel, defaultTermMonths: sp.termMonths ?? null, listPrice: sp.listPrice, standardCost: oem.isOwnIp ? sp.standardCost ?? null : null, hsnSac: sp.hsnSac,
      },
    }));
    if (!existing) newProducts++;
    products.push({ id: row.id, name: sp.name, bu: sp.businessUnit, sub: sp.subBusinessUnit, oem: sp.oem, revenueModel: sp.revenueModel, termMonths: sp.termMonths ?? null, listPrice: Number(row.listPrice ?? sp.listPrice), standardCost: row.standardCost === null ? null : Number(row.standardCost), unit: row.unit });
  }
  const prd = await db.sequence.findUnique({ where: { key: "PRD" } });
  if (!prd || prd.nextValue < BigInt(PRODUCTS.length + 1)) await db.sequence.upsert({ where: { key: "PRD" }, create: { key: "PRD", nextValue: BigInt(PRODUCTS.length + 1) }, update: { nextValue: BigInt(PRODUCTS.length + 1) } });
  log(`Catalogue: ${products.length} products (${newProducts} created)`);

  // Approval rules (two examples; admins change them)
  const salesHeadRule = async (name: string, data: { gmBelowPct?: number; dealValueAtLeast?: number; isActive?: boolean }, steps: { kind: "OWNER_MANAGER" | "ROLE"; role?: "SALES_HEAD" | "ADMIN" }[]) => {
    const existing = await db.approvalRule.findUnique({ where: { name } });
    if (existing) return;
    await db.approvalRule.create({
      data: {
        name, ...data,
        steps: { create: steps.map((s, i) => ({ stepNo: i + 1, approverKind: s.kind, approverRole: s.role ?? null })) },
      },
    });
  };
  // Both examples start switched off: the owner turns approvals on from Admin → Approval rules when the process is set
  await salesHeadRule("Low margin: GM below 12%", { gmBelowPct: 12, isActive: false }, [{ kind: "OWNER_MANAGER" }, { kind: "ROLE", role: "SALES_HEAD" }]);
  await salesHeadRule("Large deal: ₹1 Cr or more", { dealValueAtLeast: 10_000_000, isActive: false }, [{ kind: "ROLE", role: "SALES_HEAD" }]);

  return { bus, oems, leadSources, segments, industries, salesMethods, lossReasons, documentKinds, users, products };
}
