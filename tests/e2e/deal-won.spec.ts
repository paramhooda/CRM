import { test, expect, type Page } from "@playwright/test";
import { go, createAccount, login, pdf, pickCombobox, pickSelect, signedIn, uid } from "./helpers";

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

// One deal from creation to Closed-Won through every screen: sales → presales (BOQ) → purchase (prices) →
// proposal → negotiation → PO → won. Each hand-over is done by the person it belongs to.
let dealUrl = "";
const dealName = `Lifecycle deal ${uid()}`;

async function addLine(page: Page, fill: () => Promise<void>) {
  await page.getByRole("button", { name: "Add line" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await fill();
  await page.getByRole("button", { name: "Add line" }).last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("sales creates the deal with three lines (third party, own IP and recurring own IP), each an OEM, BU, Sub BU and description", async ({ page }) => {
  await login(page, "rep");
  const account = await createAccount(page, `Lifecycle Corp ${uid()}`);
  await go(page, "/deals/new");
  await page.fill("#name", dealName);
  await pickCombobox(page, page.locator("#account"), account.name.slice(0, 14), new RegExp(account.name));
  await pickSelect(page, "Customer contact", /Test Contact/);
  await pickSelect(page, "Forecast", "Upside");

  // 1. a third-party server: purchase will cost it
  await addLine(page, async () => {
    await expect(page.locator("#line-product")).toHaveCount(0); // no catalogue: the description says what is sold
    await page.fill("#line-description", "Dell 2U rack server, 2x Xeon Gold, 512 GB");
    await pickSelect(page, "Business unit", "IT Infrastructure");
    await pickSelect(page, "Sub BU", "Server");
    await pickSelect(page, "OEM", "Dell");
    await page.fill("#line-quantity", "2");
    await page.fill("#line-unitSalesPrice", "1200000");
  });
  // 2. custom own-IP line: no sales method
  await addLine(page, async () => {
    await page.fill("#line-description", "Installation and commissioning");
    await pickSelect(page, "Business unit", "Services");
    await pickSelect(page, "Sub BU", "FMS");
    await pickSelect(page, "OEM", "Progression");
    await expect(page.getByLabel("Sales method")).toBeDisabled();
    await page.fill("#line-unitSalesPrice", "200000");
  });
  // 3. a recurring own-IP cloud line, sized per deal: presales will cost it
  await addLine(page, async () => {
    await page.fill("#line-description", "Neon Cloud virtual compute pool, 64 vCPU / 256 GB");
    await pickSelect(page, "Business unit", "Cloud");
    await pickSelect(page, "Sub BU", /^Hosting$/);
    await pickSelect(page, "OEM", "Neon Cloud");
    await page.getByRole("radio", { name: "Recurring (ARR)" }).click();
    await page.fill("#line-termMonths", "12");
    await page.fill("#line-unitSalesPrice", "2000000");
  });
  await expect(page.getByRole("row")).toHaveCount(4); // header + 3 lines
  await expect(page.getByText("Value ₹46 L")).toBeVisible();
  // The Server Sub BU suggests presales
  await expect(page.getByRole("switch", { name: /Needs presales/ })).toHaveAttribute("data-state", "checked");

  await page.getByRole("button", { name: "Create deal" }).click();
  await expect(page).toHaveURL(/\/deals\/[0-9a-f-]+$/);
  dealUrl = page.url();
  await expect(page.getByText("Qualified", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("tab", { name: /Lines 3/ })).toBeVisible();
});

const headline = (page: Page) => page.locator("[data-slot=next-headline]");
const panel = (page: Page) => page.getByRole("region", { name: "What's next" });

test("sales follows the one button: attach the customer's requirement, then Advance to BOQ hands over to presales", async ({ page }) => {
  await login(page, "rep");
  await go(page, dealUrl);
  // The panel's button is the only way forward: no stage button in the header, the exceptions sit under Actions
  await expect(headline(page)).toHaveText(/Your next step: attach the customer's requirement/);
  await expect(page.getByRole("button", { name: /^Advance to/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Put on hold" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Advance to BOQ/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await panel(page).getByRole("button", { name: "Attach document" }).click();
  await pickSelect(page, "Kind", "Customer RFP");
  await page.locator("#doc-file").setInputFiles(pdf("customer-rfp.pdf"));
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByText("Document uploaded")).toBeVisible();
  await expect(headline(page)).toHaveText(/Your next step: hand over to presales/);
  await panel(page).getByRole("button", { name: "Advance to BOQ" }).click();
  await pickSelect(page, "Presales engineer", "Rakesh Yadav");
  // The scope is required; the document is already on file, so it is not asked for again
  await page.getByRole("dialog").getByRole("button", { name: "Advance to BOQ" }).click();
  await expect(page.getByText("Say what presales should size and specify.")).toBeVisible();
  await expect(page.locator("#mv-doc-file")).toHaveCount(0);
  await page.fill("#mv-scope", "Size the server BOQ with the customer's IT team");
  await page.getByRole("dialog").getByRole("button", { name: "Advance to BOQ" }).click();
  await expect(page.getByText("Moved to BOQ")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("BOQ", { exact: true }).first()).toBeVisible();
  await expect(headline(page)).toHaveText("Waiting on presales (Rakesh Yadav): submit the BOQ");
  await expect(page.getByRole("tab", { name: /Documents 1/ })).toBeVisible();
  // Nothing to press until presales submits, and the lines are presales' now: the grid is text, no Save bar
  await expect(panel(page).getByRole("button")).toHaveCount(1); // the note's Edit
  await page.getByRole("tab", { name: /Lines/ }).click();
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0);
  await expect(page.getByLabel(/for row 1$/)).toHaveCount(0);
  await expect(page.locator("[data-slot=save-bar]")).toHaveCount(0);
});

test("presales lands on the deal from My work (opening it starts the request), costs the own-IP lines, refines the BOQ and submits it to purchase, never seeing a price", async ({ browser }) => {
  const { context, page } = await signedIn(browser, "presales");
  await go(page, "/needs-you");
  const row = page.locator("section[aria-label='Open requests']").getByText(dealName).locator("xpath=ancestor::div[contains(@class,'flex-wrap')][1]");
  await expect(row.locator("[data-slot=todo]")).toHaveText("Not started");
  await row.getByRole("link", { name: "Open deal" }).click();
  await expect(page).toHaveURL(dealUrl);
  await expect(headline(page)).toHaveText("Your next step: submit the BOQ");
  await expect(page.getByText("Expected GM")).toHaveCount(0);
  // opening the deal started the request (no Start button anywhere) and landed on the lines, where the work is
  await expect(page.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /Lines/ })).toHaveAttribute("data-state", "active");
  // The BOQ is one grid edited in place: the spec is presales'; the own-IP lines take their cost here, the Dell line is purchase's (text), prices nowhere
  const boq = page.getByRole("region", { name: "Lines" });
  await expect(boq.getByText("Bill of quantities")).toBeVisible();
  await expect(boq.locator("[data-slot=lines-grid] thead")).not.toContainText(/price/i);
  await expect(boq.getByLabel("Cost for row 1")).toHaveCount(0); // Dell: purchase costs it
  await expect(boq.getByText("No cost")).toHaveCount(1);
  await expect(panel(page).getByRole("button", { name: "Submit BOQ" })).toBeDisabled(); // not until the own-IP lines are costed
  await expect(panel(page).locator("[data-slot=next-reason]")).toHaveText("Enter the cost on 2 own-IP lines first.");
  // purchase's job is nowhere on presales' page
  await expect(page.getByRole("button", { name: /Import vendor quotes|Enter costs/ })).toHaveCount(0);
  await expect(page.locator("[data-slot=save-bar]")).toHaveCount(0);
  await boq.getByLabel("Cost for row 2").fill("120000");
  await boq.getByLabel("Cost for row 3").fill("1598400");
  // Something changed: the Save bar appears and the panel's step waits for it, so Save and Submit never compete
  const bar = page.locator("[data-slot=save-bar]");
  await expect(bar).toContainText("2 rows changed");
  await expect(panel(page).getByRole("button", { name: "Submit BOQ" })).toBeDisabled();
  await expect(panel(page).locator("[data-slot=next-reason]")).toHaveText("Save your changes on the Lines tab first.");
  await bar.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Lines saved")).toBeVisible();
  await expect(bar).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Submit BOQ" }).click();
  await page.fill("#reason", "Sized with the customer: 2 servers, 12 months of compute");
  // the Dell line still needs a cost, so submitting names the buyer and asks purchase in the same step
  await expect(page.getByRole("dialog").getByText(/1 third-party line still needs a purchase cost/)).toBeVisible();
  await pickSelect(page, "Buyer", "Neeraj Julius");
  await page.getByRole("dialog").getByRole("button", { name: "Submit BOQ and ask purchase" }).click();
  await expect(page.getByText("BOQ submitted and sent to purchase")).toBeVisible();
  await expect(headline(page)).toHaveText(/Waiting on purchase \(Neeraj Julius\)/);
  // Handed over: no more editing for presales
  await page.getByRole("tab", { name: /Lines/ }).click();
  await expect(page.getByLabel(/for row 2$/)).toHaveCount(0);
  await context.close();
});

test("sales sees purchase has the deal; purchase is told which lines to cost and can only complete once they are", async ({ browser }) => {
  const rep = await signedIn(browser, "rep");
  await go(rep.page, "/needs-you");
  // nothing on the rep: the deal is with purchase
  await expect(rep.page.locator("[data-slot=needs-you]").getByText(dealName)).toHaveCount(0);
  await go(rep.page, dealUrl);
  await expect(headline(rep.page)).toHaveText("Waiting on purchase (Neeraj Julius): enter the purchase cost on the remaining line and complete pricing");
  // While purchase prices, sales can still price but not change what is sold: the same grid, quantity as text
  await rep.page.getByRole("tab", { name: /Lines/ }).click();
  await expect(rep.page.getByRole("button", { name: "Add row" })).toHaveCount(0);
  await expect(rep.page.getByLabel("Quantity for row 1")).toHaveCount(0);
  await expect(rep.page.getByLabel("Price for row 1")).toBeEnabled();
  await rep.context.close();

  const buyer = await signedIn(browser, "purchase");
  await go(buyer.page, "/needs-you");
  await buyer.page.locator("section[aria-label='Open requests']").getByText(dealName).locator("xpath=ancestor::div[contains(@class,'flex-wrap')][1]").getByRole("link", { name: "Open deal" }).click();
  await expect(headline(buyer.page)).toHaveText("Your next step: enter the purchase cost on the remaining line and complete pricing");
  // Opening the deal started the request and landed on the lines, where only the third-party cost is open
  await expect(buyer.page.getByRole("tab", { name: /Lines/ })).toHaveAttribute("data-state", "active");
  const grid = buyer.page.getByRole("region", { name: "Lines" });
  await expect(grid.getByText("Purchase costs")).toBeVisible();
  await expect(grid.getByLabel("Description for row 1")).toHaveCount(0);
  await expect(grid.locator("thead")).not.toContainText(/price/i);
  await expect(grid.getByLabel("Cost for row 1")).toHaveValue("");
  await expect(grid.getByLabel(/^Cost for row [23]$/)).toHaveCount(0); // own-IP costs are presales', read-only here
  await expect(grid.getByText("₹1,20,000.00")).toBeVisible();
  await grid.getByLabel("Cost for row 1").fill("1000000");
  await buyer.page.locator("[data-slot=save-bar]").getByRole("button", { name: "Save" }).click();
  // Every line has a cost now: the message points to the one next step rather than a dialog opening by itself
  const done = buyer.page.locator("[data-sonner-toast]").filter({ hasText: "Costs saved: every line has one" });
  await expect(done).toBeVisible();
  await expect(buyer.page.getByRole("dialog")).toHaveCount(0);
  await done.getByRole("button", { name: "Complete pricing" }).click();
  await expect(buyer.page.getByRole("dialog", { name: "Complete pricing" })).toBeVisible();
  await buyer.page.fill("#reason", "Best supplier price, 30-day validity");
  await buyer.page.getByRole("dialog").getByRole("button", { name: "Complete pricing" }).click();
  await expect(buyer.page.getByText("Pricing completed")).toBeVisible();
  await expect(headline(buyer.page)).toHaveText(/Waiting on sales/);
  await buyer.context.close();
});

test("sales follows the panel: proposal, negotiation, PO and won; history has every date", async ({ page }) => {
  await login(page, "rep");
  await go(page, dealUrl);
  await expect(page.getByText(/Expected GM/)).toBeVisible();
  await expect(headline(page)).toHaveText("Your next step: send the proposal (quote and email)");
  // Prices are changed in the same grid, in place: the value follows as you type, then once saved
  await page.getByRole("tab", { name: /Lines/ }).click();
  await expect(page.getByLabel("Quantity for row 1")).toBeVisible(); // what is sold is sales' again
  await page.getByLabel("Price for row 2").fill("250000");
  await expect(page.locator("[data-slot=lines-grid] tfoot")).toContainText("₹46.5 L");
  await page.locator("[data-slot=save-bar]").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Lines saved")).toBeVisible();
  await expect(page.getByText("₹46.5 L").first()).toBeVisible();
  // The proposal: generate the quotation here, download it, and (no mail server in the test run) mark it as sent
  await panel(page).getByRole("button", { name: "Send proposal" }).click();
  const send = page.getByRole("dialog", { name: "Send the proposal" });
  await expect(send.getByText("No quotation yet")).toBeVisible();
  await send.locator("#q-notes").fill("Includes installation and a 3-year warranty.");
  await send.getByRole("button", { name: "Generate quote" }).click();
  await expect(send.getByText(/^QT-FY\d{2}-\d{4}$/)).toBeVisible();
  await expect(send.getByRole("link", { name: "Download quote" })).toHaveAttribute("href", /\/api\/v1\/documents\/.+\/download/);
  await expect(send.getByRole("checkbox", { name: /Attach QT-FY/ })).toBeChecked();
  await expect(send.getByText("Email is not set up on this server")).toBeVisible();
  await expect(send.getByRole("button", { name: "Send and move to Proposal Submitted" })).toBeDisabled();
  await send.getByRole("button", { name: "Mark as sent outside the CRM" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByText("Moved to Proposal Submitted")).toBeVisible();
  await expect(page.getByRole("tab", { name: /Documents 2/ })).toBeVisible(); // the requirement and the quotation
  await expect(headline(page)).toHaveText("Your next step: attach the customer's PO under Documents");
  // Requests are over: nothing invites one now
  await expect(page.getByRole("button", { name: "Ask presales" })).toHaveCount(0);
  // Negotiation is a side step off the path here, so it is under Actions; won stays the panel's
  await page.getByRole("button", { name: "Actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Close as won" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Advance to Negotiation" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Advance to Negotiation" }).click();
  await expect(page.getByText("Moved to Negotiation")).toBeVisible();

  // Won needs the customer's PO on file: the panel attaches it with the kind preselected; no "Close as won" until then
  await expect(page.getByRole("button", { name: "Close as won" })).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Attach PO" }).click();
  await expect(page.getByRole("dialog").getByLabel("Kind")).toContainText("Customer PO");
  await page.locator("#doc-file").setInputFiles(pdf("customer-po.pdf"));
  await page.fill("#doc-desc", "Signed PO");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByText("Document uploaded")).toBeVisible();
  await expect(headline(page)).toHaveText("Your next step: close as won (enter the PO number)");

  await panel(page).getByRole("button", { name: "Close as won" }).click();
  await page.fill("#mv-po", "PO/LIFE/2026/001");
  await page.getByRole("dialog").getByRole("button", { name: "Close as won" }).click();
  await expect(page.getByText("Deal closed as won")).toBeVisible();
  await expect(page.getByText("Closed-Won", { exact: true }).first()).toBeVisible();
  await expect(headline(page)).toHaveText(/^Won\./);
  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page.getByText("PO/LIFE/2026/001")).toBeVisible();
  // Closed deals can't be edited
  await expect(page.getByRole("button", { name: /Advance/ })).toHaveCount(0);

  await page.getByRole("tab", { name: "History" }).click();
  const stageList = page.getByRole("list", { name: "Stage history" }).or(page.locator("section[aria-label='Stage history'] ol"));
  await expect(stageList.getByRole("listitem")).toHaveCount(5);
  const today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" });
  await expect(stageList.getByText(today).first()).toBeVisible();
  for (const label of ["Qualified", "BOQ", "Proposal Submitted", "Negotiation", "Closed-Won"]) await expect(stageList.getByText(label, { exact: true }).first()).toBeVisible();
});
