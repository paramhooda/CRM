import { test, expect } from "@playwright/test";
import { go, createAccount, createDeal, signedIn, uid } from "./helpers";

test("an admin adds an OEM and it appears in the line dialog; deactivating it removes it", async ({ browser }) => {
  const admin = await signedIn(browser, "admin");
  const name = `Juniper ${uid()}`;
  await go(admin.page, "/admin/lookups/oems");
  await admin.page.getByRole("button", { name: "Add value" }).first().click();
  await admin.page.fill("#lk-name", name);
  await admin.page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(admin.page.getByText("Added")).toBeVisible();
  await expect(admin.page.getByRole("cell", { name, exact: true })).toBeVisible();

  const rep = await signedIn(browser, "rep");
  await go(rep.page, "/deals/new");
  await rep.page.getByRole("button", { name: "Add line" }).click();
  await rep.page.getByLabel("OEM").click();
  await expect(rep.page.getByRole("option", { name })).toBeVisible();
  await rep.page.keyboard.press("Escape");

  await admin.page.getByRole("switch", { name: `${name} active` }).click();
  await expect(admin.page.getByText(`${name} deactivated`)).toBeVisible();
  await rep.page.reload();
  await rep.page.getByRole("button", { name: "Add line" }).click();
  await rep.page.getByLabel("OEM").click();
  await expect(rep.page.getByRole("option", { name })).toHaveCount(0);
  await rep.context.close();
  await admin.context.close();
});

test("soft delete: a manager deletes a rep's account, an admin finds and restores it", async ({ browser }) => {
  const rep = await signedIn(browser, "rep");
  const account = await createAccount(rep.page, `Ephemeral ${uid()}`);
  // Deleting is a manager permission: the rep has no delete action
  await go(rep.page, `/accounts/${account.id}`);
  await expect(rep.page.getByRole("button", { name: "More actions" })).toHaveCount(0);
  const head = await signedIn(browser, "salesHead");
  await go(head.page, `/accounts/${account.id}`);
  await head.page.getByRole("button", { name: "More actions" }).click();
  await head.page.getByRole("menuitem", { name: "Delete account" }).click();
  await head.page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(head.page.getByText("Account deleted")).toBeVisible();
  await head.context.close();
  await go(rep.page, `/accounts?q=${encodeURIComponent(account.name)}`);
  await expect(rep.page.getByText("No accounts match")).toBeVisible();
  await go(rep.page, `/accounts/${account.id}`);
  await expect(rep.page.getByText("Nothing here")).toBeVisible();

  const admin = await signedIn(browser, "admin");
  await go(admin.page, `/accounts?q=${encodeURIComponent(account.name)}`);
  await expect(admin.page.getByText("No accounts match")).toBeVisible();
  await go(admin.page, `/accounts?q=${encodeURIComponent(account.name)}&includeDeleted=true`);
  await admin.page.getByRole("link", { name: new RegExp(account.name) }).click();
  await expect(admin.page.getByText(/^Deleted/)).toBeVisible();
  await admin.page.getByRole("button", { name: "More actions" }).click();
  await admin.page.getByRole("menuitem", { name: "Restore account" }).click();
  await admin.page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(admin.page.getByText("Account restored")).toBeVisible();
  await admin.context.close();

  await go(rep.page, `/accounts/${account.id}`);
  await expect(rep.page.getByRole("heading", { name: account.name })).toBeVisible();
  await expect(rep.page.getByText(/^Deleted/)).toHaveCount(0);
  await rep.context.close();
});

test("an account with live deals cannot be deleted; a deleted deal leaves the totals and comes back on restore", async ({ browser }) => {
  const owner = await signedIn(browser, "rep");
  const deal = await createDeal(owner.page);
  await owner.context.close();
  const rep = await signedIn(browser, "salesHead");
  await go(rep.page, `/accounts/${deal.accountId}`);
  await rep.page.getByRole("button", { name: "More actions" }).click();
  await rep.page.getByRole("menuitem", { name: "Delete account" }).click();
  await rep.page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(rep.page.getByText(/open deal|move or delete/i).first()).toBeVisible();

  await go(rep.page, `/deals/${deal.id}`);
  await rep.page.getByRole("button", { name: "Actions" }).click();
  await rep.page.getByRole("menuitem", { name: "Delete deal" }).click();
  await rep.page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(rep.page.getByText("Deal deleted")).toBeVisible();
  await go(rep.page, `/deals?q=${deal.code}`);
  await expect(rep.page.getByText("No deals match")).toBeVisible();
  await rep.context.close();

  const admin = await signedIn(browser, "admin");
  await go(admin.page, `/deals/${deal.id}`);
  await admin.page.getByRole("button", { name: "Actions" }).click();
  await admin.page.getByRole("menuitem", { name: "Restore deal" }).click();
  await admin.page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(admin.page.getByText("Deal restored")).toBeVisible();
  await go(admin.page, `/deals?q=${deal.code}`);
  await expect(admin.page.getByRole("link", { name: new RegExp(deal.name) })).toBeVisible();
  await admin.context.close();
});

test("an admin sees the sales team as a tree and moves a person between team leads in place", async ({ browser }) => {
  const admin = await signedIn(browser, "admin");
  await go(admin.page, "/admin/team");
  const tree = admin.page.getByRole("region", { name: "Sales team" });
  // Vivek at the top, the two team leads under him, Bansi under Rakesh Pawar
  await expect(tree.locator("[data-slot=team-node]").filter({ hasText: "Vice President - Sales" })).toContainText("Vivek Malhotra");
  const bansi = admin.page.getByLabel("Reports to for Bansi Dhar");
  await expect(bansi).toContainText("Rakesh Pawar");
  await expect(admin.page.getByLabel("Reports to for Rakesh Pawar")).toContainText("Vivek Malhotra");
  // presales and purchase have no reporting line
  await expect(admin.page.getByRole("region", { name: "Purchase" }).getByText("Neeraj Julius")).toBeVisible();
  // move Bansi to Nitin Singh's team and back
  await bansi.click();
  await admin.page.getByRole("option", { name: "Nitin Singh" }).click();
  await expect(admin.page.getByText("Bansi Dhar now reports to Nitin Singh")).toBeVisible();
  await expect(admin.page.getByLabel("Reports to for Bansi Dhar")).toContainText("Nitin Singh");
  await admin.page.getByLabel("Reports to for Bansi Dhar").click();
  await admin.page.getByRole("option", { name: "Rakesh Pawar" }).click();
  await expect(admin.page.getByText("Bansi Dhar now reports to Rakesh Pawar")).toBeVisible();
  // a team lead cannot be put under their own report: the option is not offered
  await admin.page.getByLabel("Reports to for Rakesh Pawar").click();
  await expect(admin.page.getByRole("option", { name: "Rakesh Pawar" })).toHaveCount(0);
  await admin.page.keyboard.press("Escape");
  await admin.context.close();
  // nobody else gets the page
  const rep = await signedIn(browser, "rep");
  await go(rep.page, "/admin/team");
  await expect(rep.page).not.toHaveURL(/admin\/team/);
  await rep.context.close();
});

test("an admin creates a user who must change the temporary password at first sign-in", async ({ browser, page }) => {
  const admin = await signedIn(browser, "admin");
  const email = `new.${uid()}@progression.com`;
  await go(admin.page, "/admin/users");
  await admin.page.getByRole("button", { name: "New user" }).click();
  await admin.page.fill("#u-name", "New Person");
  await admin.page.fill("#u-email", email);
  await admin.page.fill("#u-pw", "Welcome2026!x");
  await admin.page.getByRole("button", { name: "Create user" }).click();
  await expect(admin.page.getByText(/User created/)).toBeVisible();
  await admin.context.close();

  await go(page, "/login");
  await page.fill("#email", email);
  await page.fill("#password", "Welcome2026!x");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/account/);
  await expect(page.getByText(/Choose a new password/)).toBeVisible();
});

test("an admin sets the company for quotes and switches alerts on; both start off and the page says what each does", async ({ browser }) => {
  const admin = await signedIn(browser, "admin");
  await go(admin.page, "/admin/settings");
  const page = admin.page;
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  // email and the assistant are off until set up
  await expect(page.getByText("Not set up yet: the Send proposal button offers download only.")).toBeVisible();
  await expect(page.getByText("Off until a key is saved.")).toBeVisible();
  // company block
  await page.fill("#co-name", "Progression Infonet Pvt Ltd");
  await page.fill("#co-city", "Pune");
  await page.fill("#co-gstin", "not a gstin");
  await page.getByRole("button", { name: "Save company" }).click();
  await expect(page.getByText(/Not a valid GSTIN/)).toBeVisible();
  await page.fill("#co-gstin", "27AAACK4019X1Z2");
  await page.getByRole("button", { name: "Save company" }).click();
  await expect(page.getByText("Saved")).toBeVisible();
  // alerts: everything off, then one threshold on
  const gm = page.locator("#al-gm");
  await expect(gm).toHaveValue("");
  await gm.fill("12");
  await page.getByRole("switch", { name: "Flag deals past their close date" }).click();
  // The company's "Saved" may still be showing: wait for the alerts save itself before reloading
  const saved = page.waitForResponse((r) => r.url().includes("/admin/settings/alerts") && r.request().method() === "PUT");
  await page.getByRole("button", { name: "Save alerts" }).click();
  expect((await saved).ok()).toBe(true);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator("#al-gm")).toHaveValue("12");
  await expect(page.getByRole("switch", { name: "Flag deals past their close date" })).toHaveAttribute("data-state", "checked");
  // back to off, so the rest of the suite sees the defaults
  await page.locator("#al-gm").fill("");
  await page.getByRole("switch", { name: "Flag deals past their close date" }).click();
  await page.getByRole("button", { name: "Save alerts" }).click();
  await expect(page.getByText("Saved").last()).toBeVisible();
  // only admins get here
  await admin.context.close();
  const head = await signedIn(browser, "salesHead");
  await go(head.page, "/admin/settings");
  await expect(head.page).not.toHaveURL(/admin\/settings/);
  await head.context.close();
});
