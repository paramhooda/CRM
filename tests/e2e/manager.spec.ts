import { test, expect, type Page } from "@playwright/test";
import { api, go, login, signedIn } from "./helpers";

/** Parses the CSV the export produces (BOM, CRLF, quoted fields). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\r") { /* CRLF */ }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || r[0]);
}

export async function csv(page: Page, path: string) {
  const res = await page.request.get(path);
  expect(res.status()).toBe(200);
  const text = await res.text();
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const [header, ...body] = parseCsv(text);
  return { header: header!, body };
}

/** The app's ₹ L / Cr rounding, so a sum can be compared with what the screen shows. */
const inr = (n: number) => (n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${+(n / 1e5).toFixed(1)} L` : `₹${Math.round(n).toLocaleString("en-IN")}`);

test("the manager's pipeline total and open-deal count match the records behind them", async ({ page }) => {
  await login(page, "salesHead");
  // Home tile
  await go(page, "/home");
  const tile = page.locator("section[aria-label='Numbers'] a", { hasText: "Open pipeline" });
  const tileValue = (await tile.locator("[data-slot=stat-value]").innerText()).trim();
  const tileCount = Number(/([\d,]+) deals/.exec(await tile.locator("[data-slot=stat-note]").innerText())![1]!.replace(/\D/g, ""));

  // Deals list, open deals only, shows the same total in its footer
  const OPEN = "stage=QUALIFIED&stage=BOQ&stage=PROPOSAL_SUBMITTED&stage=NEGOTIATION";
  await go(page, `/deals?${OPEN}&pageSize=10`);
  const footer = await page.getByText(/deals · ₹/).innerText();
  expect(footer).toContain(`${tileCount.toLocaleString("en-IN")} deals`);
  expect(footer).toContain(`${tileValue} total`);

  // The export of the same query sums to the same figure, row by row
  const { header, body } = await csv(page, `/api/v1/exports/deals?${OPEN}`);
  const vi = header.findIndex((h) => /^(deal )?value/i.test(h));
  expect(vi).toBeGreaterThan(-1);
  expect(body.length).toBe(tileCount);
  const sum = body.reduce((s, r) => s + Number(r[vi] || 0), 0);
  expect(inr(sum)).toBe(tileValue);
});

test("every Home number opens the list behind it: the Past close tile's count is the filtered list's footer", async ({ page }) => {
  await login(page, "salesHead");
  await go(page, "/home");
  const tile = page.locator("section[aria-label='Numbers'] a", { hasText: "Past close date" });
  const count = Number((await tile.locator("[data-slot=stat-value]").innerText()).replace(/\D/g, ""));
  await tile.click();
  await expect(page).toHaveURL(/\/deals\?.*past_close=true/);
  await expect(page.getByLabel("Overdue")).toContainText("Past close date"); // the list says what it shows
  if (count > 0) await expect(page.getByText(/deals · ₹/)).toContainText(`${count.toLocaleString("en-IN")} deals`);
  else await expect(page.getByText("No deals match")).toBeVisible();
  // and the lists at the bottom of Home lead to the same place
  await go(page, "/home");
  await expect(page.locator("[data-slot=needs-you]")).toHaveCount(0); // what needs you is its own page now
});

test("a filtered deals export matches the filtered table", async ({ page }) => {
  await login(page, "salesHead");
  await go(page, "/deals?stage=NEGOTIATION&pageSize=200");
  const total = Number((await page.getByText(/\d+ deals · ₹/).innerText()).split(" ")[0]);
  const names = await page.locator("table tbody").getByRole("link").allInnerTexts();
  const { header, body } = await csv(page, "/api/v1/exports/deals?stage=NEGOTIATION");
  expect(body.length).toBe(total);
  const ni = header.indexOf("Deal");
  const exported = new Set(body.map((r) => r[ni]));
  for (const n of names) expect(exported.has(n.split("\n")[0]!)).toBe(true);
  const si = header.indexOf("Stage");
  expect(body.every((r) => r[si] === "Negotiation")).toBe(true);
});

test("a filtered accounts export matches the screen", async ({ page }) => {
  await login(page, "rep");
  await go(page, "/accounts?q=Ltd&pageSize=200");
  const total = Number((await page.getByText(/\d+ records?/).innerText()).replace(/\D/g, ""));
  const names = (await page.locator("table tbody").getByRole("link").allInnerTexts()).map((n) => n.split("\n")[0]!.replace(/\s*\(deleted\)$/, ""));
  const { header, body } = await csv(page, "/api/v1/exports/accounts?q=Ltd");
  expect(body.length).toBe(total);
  const ni = header.indexOf("Account");
  expect(new Set(body.map((r) => r[ni]))).toEqual(new Set(names));
});

test("a sales head reviews the pipeline and marks it reviewed", async ({ page }) => {
  await login(page, "salesHead");
  await go(page, "/reviews?scope=team&since=14d");
  await expect(page.getByText("Deals in scope")).toBeVisible();
  await expect(page.locator("section[aria-label='People']").getByText(/deals · since/).first()).toBeVisible();
  const note = `Push proposals before quarter end (${Date.now()})`;
  await page.fill("#review-notes", note);
  await page.getByRole("button", { name: "Mark reviewed" }).click();
  await expect(page.getByText("Review recorded")).toBeVisible();
  await go(page, "/reviews/history");
  await expect(page.getByText(note)).toBeVisible();
});

test("the owner's target sheet: a lead sets up a member's card, the member sees it on Home, the lead sees the team", async ({ browser }) => {
  const lead = await signedIn(browser, "lead");
  const users = (await api<{ rows: { id: string; email: string }[] }>(lead.page, "GET", "/users")).rows;
  const naresh = users.find((u) => u.email === "naresh.kumar@progression.com")!.id;
  await go(lead.page, `/targets/${naresh}?fy=2027`);
  const card = lead.page.locator("[data-slot=target-card]");
  await lead.page.fill("#pool", "20");
  // start from no rows (a card may exist from an earlier run), then one row per business unit and the strategic row
  for (;;) {
    const remove = card.getByRole("button", { name: /^Remove row/ }).first();
    if ((await remove.count()) === 0) break;
    await remove.click();
  }
  for (let i = 0; i < 4; i++) await lead.page.getByRole("button", { name: "Business unit" }).click();
  for (const [name, t] of [["IT Infrastructure", "240"], ["Cloud", "110"], ["Services", "350"], ["Cybersecurity", "20"]]) {
    const row = card.locator("tbody tr", { hasText: name! });
    await row.getByLabel(/^GM target for row/).fill(t!);
    await row.getByLabel(/^GM actual for row/).fill("0"); // as on the sheet: nothing billed yet on these
  }
  await lead.page.getByRole("button", { name: "Other / strategic" }).click();
  // the strategic row (named in an input, so addressed by label) carries the rest of the sheet's 1,740 total
  await card.getByLabel("GM target for row 5").fill("1020");
  await card.getByLabel("GM actual for row 5").fill("756");
  await expect(card.getByText("1,740.00")).toBeVisible(); // total GM target
  await expect(card.getByText("74.1%")).toBeVisible(); // 756 of 1,020 on that row; 43.4% overall
  await expect(card.locator("[data-slot=total-payout]")).toHaveText("8.69");
  await lead.page.getByRole("button", { name: /Create card|Save card/ }).click();
  await expect(lead.page.getByText("Target card saved")).toBeVisible();
  // the lead's Home shows the team, with Naresh's attainment
  await go(lead.page, "/home");
  const graphics = lead.page.locator("[data-slot=targets-graphics]");
  await expect(graphics.getByText("Team attainment")).toBeVisible();
  await expect(graphics.getByText("Naresh Kumar")).toBeVisible(); // a bar of the team chart
  // the Targets list is the lead's team only
  await go(lead.page, "/targets?fy=2027");
  await expect(lead.page.locator("[data-slot=targets-list]")).toContainText("Naresh Kumar");
  await expect(lead.page.locator("[data-slot=targets-list]")).not.toContainText("Kamal Thakur");
  await lead.context.close();

  const rep = await signedIn(browser, "rep2");
  await go(rep.page, "/home");
  const tile = rep.page.locator("section[aria-label='Numbers'] a", { hasText: "Target attainment" });
  await expect(tile.locator("[data-slot=stat-value]")).toHaveText("43.4%");
  await expect(tile.locator("[data-slot=stat-note]")).toContainText("pay so far 8.69 L");
  await expect(rep.page.locator("[data-slot=gauge-value]")).toHaveText("43.4%");
  await tile.click();
  await expect(rep.page).toHaveURL(new RegExp(`/targets/${naresh}`));
  await expect(rep.page.getByRole("button", { name: /Save card|Create card/ })).toHaveCount(0); // read-only for the rep
  await rep.context.close();
});
