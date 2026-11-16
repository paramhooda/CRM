import { describe, expect, it } from "vitest";
import { as, expectError, expectOk, uniq } from "./helpers";

type Lookups = { businessUnits: { id: string; name: string }[]; subBusinessUnits: { id: string; name: string; businessUnitId: string }[]; oems: { id: string; name: string; isOwnIp: boolean }[]; stages: { key: string }[]; forecasts: { key: string }[] };

describe("lookups", () => {
  it("everyone signed in gets the active lookups and stage meta", async () => {
    const c = await as("purchase");
    const l = expectOk(await c.get<Lookups>("/lookups"));
    expect(l.businessUnits.map((b) => b.name)).toEqual(["IT Infrastructure", "Cloud", "Services", "Cybersecurity"]);
    expect(l.oems.filter((o) => o.isOwnIp).map((o) => o.name)).toEqual(["Progression", "Neon Cloud"]);
    expect(l.stages.map((s) => s.key)).toContain("PROPOSAL_SUBMITTED");
    expect(l.stages.map((s) => s.key)).not.toContain("IDENTIFIED");
    expect(l.forecasts.map((f) => f.key)).toEqual(["COMMIT", "UPSIDE", "PIPELINE"]);
  });

  it("only an admin edits master data; a new OEM appears in the lookups, a deactivated one disappears", async () => {
    const rep = await as("rep");
    expectError(await rep.post("/admin/lookups/oems", { name: uniq("Palo Alto") }), 403);
    expectError(await rep.get("/admin/lookups/oems"), 403);
    const admin = await as("admin");
    expectError(await admin.get("/admin/lookups/nope"), 404);
    const name = uniq("Palo Alto");
    const created = expectOk(await admin.post<{ id: string; name: string; isOwnIp: boolean }>("/admin/lookups/oems", { name, isOwnIp: false }));
    expect(created.isOwnIp).toBe(false);
    expectError(await admin.post("/admin/lookups/oems", { name }), 409, "DUPLICATE");
    expectError(await admin.post("/admin/lookups/oems", { name: "" }), 400, "VALIDATION");
    let l = expectOk(await (await as("rep")).get<Lookups>("/lookups"));
    expect(l.oems.some((o) => o.id === created.id)).toBe(true);
    expectOk(await admin.patch(`/admin/lookups/oems/${created.id}`, { isActive: false }));
    l = expectOk(await rep.get<Lookups>("/lookups"));
    expect(l.oems.some((o) => o.id === created.id)).toBe(false);
    const all = expectOk(await admin.get<{ rows: { id: string }[] }>("/admin/lookups/oems?includeInactive=true"));
    expect(all.rows.some((o) => o.id === created.id)).toBe(true);
  });

  it("a Sub BU needs a real business unit", async () => {
    const admin = await as("admin");
    const l = expectOk(await admin.get<Lookups>("/lookups"));
    expectError(await admin.post("/admin/lookups/sub-business-units", { name: uniq("Edge"), businessUnitId: "00000000-0000-0000-0000-000000000000" }), 400);
    const row = expectOk(await admin.post<{ id: string; needsPresales: boolean }>("/admin/lookups/sub-business-units", { name: uniq("Edge"), businessUnitId: l.businessUnits[0]!.id, needsPresales: true }));
    expect(row.needsPresales).toBe(true);
    expectOk(await admin.patch(`/admin/lookups/sub-business-units/${row.id}`, { isActive: false }));
  });
});

describe("products", () => {
  it("the catalogue is readable by everyone; only an admin changes it; soft delete and restore", async () => {
    const presales = await as("presales");
    const list = expectOk(await presales.get<{ rows: { id: string; code: string; oemId: string; businessUnitId: string; subBusinessUnitId: string }[] }>("/products?q=rack"));
    expect(list.rows.length).toBeGreaterThan(0);
    expect(list.rows[0]!.code).toMatch(/^PRD-\d{4}$/);
    const sample = list.rows[0]!;
    expectError(await presales.post("/admin/products", { name: "x", businessUnitId: sample.businessUnitId, subBusinessUnitId: sample.subBusinessUnitId, oemId: sample.oemId }), 403);

    const admin = await as("admin");
    const name = uniq("Test switch");
    const created = expectOk(await admin.post<{ id: string; code: string; listPrice: string | null }>("/admin/products", { name, businessUnitId: sample.businessUnitId, subBusinessUnitId: sample.subBusinessUnitId, oemId: sample.oemId, unit: "Nos", listPrice: 12345.5 }));
    expect(created.code).toMatch(/^PRD-\d{4}$/);
    expect(created.listPrice).toBe("12345.5");
    expectError(await admin.post("/admin/products", { name, businessUnitId: sample.businessUnitId, subBusinessUnitId: sample.subBusinessUnitId, oemId: sample.oemId }), 409);
    expectError(await admin.post("/admin/products", { name: uniq("ARR no term"), businessUnitId: sample.businessUnitId, subBusinessUnitId: sample.subBusinessUnitId, oemId: sample.oemId, revenueModel: "ARR", defaultTermMonths: null }), 400);

    const updated = expectOk(await admin.patch<{ name: string }>(`/admin/products/${created.id}`, { name: name + " v2" }));
    expect(updated.name).toBe(name + " v2");
    expectOk(await admin.del(`/admin/products/${created.id}`));
    expect(expectOk(await presales.get<{ rows: { id: string }[] }>(`/products?q=${encodeURIComponent(name)}`)).rows).toEqual([]);
    expect(expectOk(await admin.get<{ rows: { id: string }[] }>(`/products?q=${encodeURIComponent(name)}&includeDeleted=true`)).rows.map((r) => r.id)).toContain(created.id);
    expectOk(await admin.post(`/admin/products/${created.id}/restore`));
    expect(expectOk(await presales.get<{ rows: { id: string }[] }>(`/products?q=${encodeURIComponent(name)}`)).rows.map((r) => r.id)).toContain(created.id);
    expectOk(await admin.del(`/admin/products/${created.id}`));
  });
});

describe("users", () => {
  it("the directory is visible to all; creating, editing, resetting and deactivating is admin only", async () => {
    const rep = await as("rep");
    const dir = expectOk(await rep.get<{ rows: { id: string; email: string; role: string; lockedUntil?: unknown }[] }>("/users"));
    expect(dir.rows.length).toBeGreaterThan(20);
    expect(dir.rows[0]).not.toHaveProperty("lockedUntil");
    expectError(await rep.post("/admin/users", { fullName: "X Y", email: "x@progression.com", role: "SALES", temporaryPassword: "Temp-Pass-1234" }), 403);

    const admin = await as("admin");
    const head = dir.rows.find((u) => u.email === "vivek.malhotra@progression.com")!;
    const email = `${uniq("new.rep").replace(/\s+/g, ".").toLowerCase()}@progression.com`;
    expectError(await admin.post("/admin/users", { fullName: "New Rep", email, role: "SALES", managerId: head.id, temporaryPassword: "short" }), 400);
    const u = expectOk(await admin.post<{ id: string; email: string }>("/admin/users", { fullName: "New Rep", email, role: "SALES", managerId: head.id, temporaryPassword: "Temp-Pass-1234" }));
    expectError(await admin.post("/admin/users", { fullName: "New Rep", email, role: "SALES", temporaryPassword: "Temp-Pass-1234" }), 409, "DUPLICATE_EMAIL");
    expectError(await admin.patch(`/admin/users/${u.id}`, { managerId: u.id }), 400);
    expectError(await admin.patch(`/admin/users/${u.id}`, { managerId: dir.rows.find((x) => x.role === "SALES")!.id }), 400); // a rep can't be a manager
    expectOk(await admin.patch(`/admin/users/${u.id}`, { title: "Account Manager", role: "PRESALES" }));
    expectOk(await admin.post(`/admin/users/${u.id}/reset-password`, { temporaryPassword: "Another-Temp-99" }));
    expectOk(await admin.patch(`/admin/users/${u.id}`, { isActive: false }));
    const after = expectOk(await admin.get<{ rows: { id: string; isActive: boolean }[] }>("/users?includeInactive=true"));
    expect(after.rows.find((x) => x.id === u.id)?.isActive).toBe(false);
    expect(expectOk(await rep.get<{ rows: { id: string }[] }>("/users")).rows.some((x) => x.id === u.id)).toBe(false);
  });
});

describe("targets", () => {
  it("a team lead sets up a member's card from the owner's sheet; the rep reads it; nobody sets outside their team", async () => {
    const rep = await as("rep");
    const lead = await as("lead");
    const head = await as("salesHead");
    const west = await as("regionalHead");
    const me = expectOk(await rep.get<{ rows: { id: string; email: string }[] }>("/users")).rows.find((u) => u.email === "bansi.dhar@progression.com")!.id;
    const bus = expectOk(await rep.get<{ businessUnits: { id: string; name: string }[] }>("/lookups")).businessUnits;
    const bu = (name: string) => bus.find((b) => b.name === name)!.id;
    const L = (n: number) => String(n * 100_000);
    const card = {
      variablePool: L(20),
      notes: "FY27 plan",
      lines: [
        // BU actuals are typed in as 0 here, like the sheet's empty cells: otherwise the demo data's closed-won deals would count
        { kind: "BU", businessUnitId: bu("Cybersecurity"), gmTarget: L(20), manualActual: "0" },
        { kind: "BU", businessUnitId: bu("Cloud"), gmTarget: L(110), manualActual: "0" },
        { kind: "BU", businessUnitId: bu("Services"), gmTarget: L(350), manualActual: "0" },
        { kind: "BU", businessUnitId: bu("IT Infrastructure"), gmTarget: L(240), manualActual: "0" },
        { kind: "TEAM", label: "Team performance", gmTarget: L(1220) },
        { kind: "OTHER", label: "Other / Strategic", gmTarget: L(-200), manualActual: L(756) },
      ],
    };
    expectError(await rep.put(`/targets/${me}?fiscal_year=2027`, card), 403); // reps read, managers set
    expectError(await west.put(`/targets/${me}?fiscal_year=2027`, card), 404); // Bansi is not in Anita's team
    expectError(await west.get(`/targets/${me}?fiscal_year=2027`), 404);
    expectError(await lead.put(`/targets/${me}?fiscal_year=2027`, { ...card, lines: [...card.lines, { kind: "BU", businessUnitId: bu("Cloud"), gmTarget: "1" }] }), 400); // a BU twice
    type Card = { totals: { targetTotal: string; actualTotal: string; overallPct: string | null; basePayout: string; totalPayout: string; weightsOk: boolean }; lines: { kind: string; label: string; weightPct: string; rowPool: string; actual: string | null; attainmentPct: string | null; earned: string }[]; actualSource: string };
    const saved = expectOk(await lead.put<Card>(`/targets/${me}?fiscal_year=2027`, card));
    expect(saved.totals).toMatchObject({ targetTotal: "174000000.00", actualTotal: "75600000.00", overallPct: "43.4", basePayout: "868965.52", totalPayout: "868965.52", weightsOk: true });
    expect(saved.lines[5]).toMatchObject({ kind: "OTHER", attainmentPct: "-378.0", earned: "868965.52" });
    expect(saved.lines[0]).toMatchObject({ label: "Cybersecurity", weightPct: "1.1", rowPool: "22988.51" });
    expect(saved.actualSource).toBe("MANUAL");
    // the rep sees their own card, the head sees it in the list, and the lead's list is their team only
    const mine = expectOk(await rep.get<{ card: Card | null }>(`/targets/${me}?fiscal_year=2027`));
    expect(mine.card?.totals.overallPct).toBe("43.4");
    const list = expectOk(await lead.get<{ rows: { userId: string; card: { overallPct: string | null } | null }[] }>("/targets?fiscal_year=2027"));
    expect(list.rows.find((r) => r.userId === me)?.card?.overallPct).toBe("43.4");
    const kamal = expectOk(await head.get<{ rows: { id: string; email: string }[] }>("/users")).rows.find((u) => u.email === "kamal.thakur@progression.com")!.id;
    expect(list.rows.some((r) => r.userId === kamal)).toBe(false);
    expect(expectOk(await head.get<{ rows: { userId: string }[] }>("/targets?fiscal_year=2027")).rows.some((r) => r.userId === me)).toBe(true);
    expect(expectOk(await rep.get<{ rows: { userId: string }[] }>("/targets?fiscal_year=2027")).rows.map((r) => r.userId)).toEqual([me]);
    expectError(await (await as("presales")).get("/targets"), 403);
    // a team lead's own card may carry a team row; a rep's may not
    const leadId = expectOk(await head.get<{ rows: { id: string; email: string }[] }>("/users")).rows.find((u) => u.email === "rakesh.pawar@progression.com")!.id;
    const leadCard = expectOk(await head.put<Card & { lines: { actual: string | null }[] }>(`/targets/${leadId}?fiscal_year=2027`, { variablePool: L(20), lines: [{ kind: "TEAM", label: "Team performance", gmTarget: L(1220) }] }));
    expect(leadCard.lines[0]!.label).toBe("Team performance");
  });

  it("settings are admin-only, secrets never come back, and alerts switch the review flags on", async () => {
    const admin = await as("admin");
    const head = await as("salesHead");
    expectError(await head.get("/admin/settings/alerts"), 403);
    expectError(await admin.get("/admin/settings/nonsense"), 404);
    const alerts = expectOk(await admin.get<Record<string, unknown>>("/admin/settings/alerts"));
    expect(alerts).toMatchObject({ gmAmberBelowPct: null, quietDays: null, stuck: false, closeDatePassed: false });
    expectError(await admin.put("/admin/settings/alerts", { gmAmberBelowPct: 150 }), 400);
    expect(expectOk(await admin.put<Record<string, unknown>>("/admin/settings/alerts", { gmAmberBelowPct: 12.5, quietDays: 30, closeDatePassed: true })).gmAmberBelowPct).toBe(12.5);
    // mail: the password is stored but never returned; no host means mail is off
    const mail = expectOk(await admin.put<Record<string, unknown>>("/admin/settings/mail", { host: "", port: 587, user: "x", password: "secret" }));
    expect(mail.passwordSet).toBe(true);
    expect(mail).not.toHaveProperty("password");
    expectError(await admin.post("/admin/settings/mail/test"), 409, "MAIL_OFF");
    expectError(await admin.post("/admin/settings/ai/test"), 404, "AI_OFF");
    const company = expectOk(await admin.put<Record<string, unknown>>("/admin/settings/company", { name: "Progression Infonet", gstin: "27AAACK4019X1Z2", city: "Pune" }));
    expect(company).toMatchObject({ name: "Progression Infonet", city: "Pune" });
    expectError(await admin.put("/admin/settings/company", { name: "X", gstin: "bad" }), 400);
    // back to the defaults so the rest of the suite sees alerts off
    expectOk(await admin.put("/admin/settings/alerts", { gmAmberBelowPct: null, quietDays: null, closeDatePassed: false }));
    expectOk(await admin.put("/admin/settings/mail", { host: "", user: "", password: "" }));
  });
});

describe("zoho books", () => {
  it("is off until credentials are saved, the secrets never come back, and only an admin syncs", async () => {
    const admin = await as("admin");
    const head = await as("salesHead");
    expectError(await head.post("/admin/zoho/sync", {}), 403);
    expectError(await head.post("/admin/settings/zoho/test"), 403);
    expectOk(await admin.put("/admin/settings/zoho", { region: "in", organizationId: "", clientId: "", clientSecret: "", refreshToken: "", buField: "cf_business_unit", salespeople: {} }));
    expectError(await admin.post("/admin/settings/zoho/test"), 409, "ZOHO_OFF");
    expectError(await admin.post("/admin/zoho/sync", {}), 409, "ZOHO_OFF");
    const saved = expectOk(await admin.put<Record<string, unknown>>("/admin/settings/zoho", { region: "in", organizationId: "123", clientId: "cid", clientSecret: "shh", refreshToken: "rt", buField: "cf_bu", salespeople: {} }));
    expect(saved).toMatchObject({ organizationId: "123", clientSecretSet: true, refreshTokenSet: true });
    expect(saved).not.toHaveProperty("clientSecret");
    expect(saved).not.toHaveProperty("refreshToken");
    // configured but Zoho is not reachable from here: a plain failure, nothing written
    const r = await admin.post("/admin/settings/zoho/test");
    expect([502, 409]).toContain(r.status);
    expectOk(await admin.put("/admin/settings/zoho", { region: "in", organizationId: "", clientId: "", clientSecret: "", refreshToken: "", buField: "cf_business_unit", salespeople: {} }));
    expect(expectOk(await admin.get<{ rows: unknown[] }>("/billings")).rows).toEqual([]);
    expectError(await (await as("presales")).get("/billings"), 403);
  });
});
