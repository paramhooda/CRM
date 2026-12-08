# Progression CRM v2: build report

Branch `crm-v2`. Built from scratch against `docs/PRODUCT.md`; the old application was removed in the first commit
(only the brand assets were kept). Every table and column is described in `docs/DATA_DICTIONARY.md`.

## 1. What was built

**Data model** (31 tables, 14 enums, one migration): admin-editable lookups (business units with a colour, Sub BUs with
a *needs presales* flag, OEMs with an *Own IP* flag, lead sources, segments, industries, loss reasons, document kinds,
sales methods), the product catalogue, users with a reporting line, password identities and database sessions
(structured so a Microsoft 365 identity can be added without a schema change), accounts (unique GSTIN), contacts
(unique email), leads, deals with opportunity lines and derived roll-ups, stage history, a field-level audit log,
presales and pricing requests, deal documents (stored in the database), approval rules with ordered steps, deal
approvals, pipeline reviews and quarterly targets. Soft deletes on accounts, contacts, leads, deals, products and
documents; permanent UUID ids; UTC timestamps; money as decimal(16,2) with currency.

**API** (`/api/v1`, 56 route files): one wrapper enforces the session, the role, the CSRF header on writes, zod
validation with field errors and a uniform error envelope. Services enforce record scope (own / team / everything /
assigned) and strip sell-side fields for presales and purchase. Out-of-scope records answer 404. Optimistic locking on
deals (`version`), login rate limiting and lockout, CSV exports with BOM and formula-safe cells.

**Business rules** (pure, unit-tested): eight stages with gates (contact and future close date to leave Qualified;
priced lines, no open request and a valid approval to send a proposal; PO number and Customer PO document to close as
won; Hold/Resume; Lost and Dropped with a reason; Back and Reopen for managers only), line and deal money
(one-time and ARR, GM, primary BU/OEM), approval matching and chain resolution with a price fingerprint so a changed
price lapses an approval, visibility scope, the permission matrix, review flags and per-person summaries, fiscal year
(April to March), rupee formatting, record codes.

**Screens** (shadcn/ui on the design system in `docs/DESIGN.md`, light and dark through tokens): sign-in; Home (numbers, to-do, filterable click-through
charts) for sales roles; My work for presales and purchase; deals list with totals and a read-only board; new deal
with a line editor (catalogue or custom lines, one-time or ARR); the deal page (facts, stage path, one Advance button
and a menu for every other move with the fields each needs, lines by role, presales and pricing request cards, price
approval card, documents, history with old and new values); accounts with contacts and deals; contacts; leads with
convert and disqualify; approvals inbox; pipeline review with scope and window, changes, flags, per-person summaries,
mark reviewed and past reviews; admin: users, master data for every lookup, product catalogue, approval rules,
targets, audit log; account settings and password change. Loading, empty and error states on every screen.

**Seed**: reference data plus deterministic demo data (28 people across the five roles and two sales teams, 106
catalogue products, 40 accounts, ~120 contacts, 30 leads, 160 deals in every stage with lines, requests, approvals,
documents, history and audit rows, targets, a past review). Password for every demo user: `Progression@123`.

**Tooling**: `scripts/test-all.sh` runs the whole proof from an empty database; GitHub Actions runs it with a Postgres
service and builds the Docker image; `docker compose up --build` runs Postgres and the app, migrating on start;
`npm run docs:dictionary` regenerates the data dictionary from the schema comments; `CLAUDE.md` carries the rules for
future changes.

**Deal flow, hardened for non-technical users** (third round): one set of rules in `domain/stages.ts` and
`domain/workflow.ts` decides, per role and stage, what can be done and what comes next, and every screen renders
the server's answer. A "What's next" panel opens every deal page: the viewer's own step first with the one button
that does it, the reason when it cannot be done yet, who is being waited on and by when; presales and purchase see
their own steps and one line for everything sales does, never a price. The gaps the audit found are closed:
a deal is handed to presales only through Advance to BOQ, with a required scope and the customer's requirement
document (uploaded inside the dialog when missing; an open request is reused, never doubled); purchase can be asked
only once lines with a third-party OEM exist, in any open stage, and not by sales while presales is still building
the BOQ; lines are frozen for sales while presales works and for everyone but the buyer while purchase prices them;
every line needs a cost before the proposal, so a GM approval rule cannot be skipped by leaving costs empty; Won
needs final, approved prices (a Negotiation discount lapses the approval, and approval can be asked for in any open
stage); nothing is worked while a deal is on hold; deleted deals have no moves. The customer contact can be picked or
added from the deal page, My work says what is left to do on each request, uncosted lines say so, and the sales
note on what happens next is edited in place. Optional, key-gated OpenAI helpers draft the presales scope and the
BOQ summary and write a plain-English deal brief for a pipeline call.

**A seamless flow, fourth round**: the work moves on by itself. Submitting a BOQ with third-party lines still to
cost names the buyer and raises the pricing request in the same transaction; opening a deal starts the request
assigned to you; the top bar carries a Needs you task icon with the count and a quick list, and Home shows the
full list under the numbers (every deal whose current step is yours, overdue first; managers also see how many
deals wait on their team). Costs and prices are entered in
one grid with one save, and completing pricing is offered the moment every line is costed. Sales send the proposal
from the deal: the quotation is generated as a PDF from the lines (pdfkit, numbered per fiscal year, revised per
deal, stored as a sales-only document), emailed from the sender's own address through the admin's SMTP server with
any deal document attached (nodemailer), and the deal moves to Proposal Submitted when it has gone; quotes sent
from elsewhere are downloaded and marked as sent. The deal owner has every move on their own deal (back, reopen,
delete). Admin → Settings holds the company block, the mail server, the alerts (all off by default: the "GM alert"
the owner saw was a value-based approval rule, which now names itself) and the assistant's key; the two example
approval rules ship off. The assistant also drafts the proposal email; admins see where to set it up.

**BOQ and costs, fifth round**: presales and purchase come to a deal for one job, so the Lines tab is that job.
Presales lands on one BOQ grid (product combobox or custom description, BU / Sub BU / OEM, quantity, unit, model,
term, own-IP cost; add and remove rows; one Save sends the whole bill in one request) and never sees a price.
Purchase lands on the cost grid alone, and the moment the last cost is saved the Complete pricing dialog opens.
With the assistant on, both read documents: "Import from document" turns a solution document, BOQ sheet, quote or
email (PDF, Excel through exceljs, CSV, .eml, screenshot) into proposed lines matched to the catalogue and the
lookups, and "Import vendor quotes" reads one or more quotations into unit costs per line, lowest vendor first.
Every import is reviewed row by row with what to check, and nothing is saved until the grid is saved. The server
checks role, file count and kind before anything reaches the assistant, and the matching rules are pure and
unit-tested.

**Roles decide the Lines tab; Home is numbers and charts; Needs you is a page, sixth round**: the Lines tab used to
pick its workspace from what happened to be editable, so a presales engineer whose lines were frozen by an open
pricing request was handed purchase's cost grid and "Import vendor quotes". One pure rule (`linesWorkspace`) now
decides by role and assignment: presales always gets the BOQ grid (frozen, own-IP costs only, while purchase prices)
and never a cost grid, "Enter costs", vendor import or "Complete pricing"; the buyer gets the cost grid alone. Home
opens with six linked numbers and the charts, keeps the stage table and the accounts strip as stats, and ends with
at most two six-row lists; every tile, bar, slice, heat cell and figure opens the filtered list behind it, which the
deals, accounts and leads lists now understand (past close date, next step, days in stage, opened / won / moved on a
day, added since) and show as a select or a removable chip. What needs the signed-in person moved to its own
**Needs you** page, reached from the sidebar and the top bar with the same count for every role; managers also see
what waits on their team; presales and purchase land there with their queue.

**Targets by business unit, the hierarchy, and Zoho Books, seventh round**: the owner's variable-pay sheet is now the
Targets page: a card per sales person and fiscal year with a pool, a GM target per business unit, a team row for
leads and strategic rows; each row's share of the pool follows its share of the total target, earns that share
times its attainment, and the pool accelerates above 100% (the pure `variable-pay` rule reproduces the sheet: 43.4%
and 8.69 L). Actuals come from billings per person and BU, pulled from Zoho Books through a connection the admin
sets up under Settings (credentials write-only, "Test connection", "Sync now", a salesperson-name map; the pure
`billing` rule maps an invoice to rows per business unit with GM from purchase rates); until Zoho is live the cards
estimate actuals from closed-won deals and say so, and a manager may type an actual. The sales hierarchy follows the
owner's teams: Rakesh Pawar and Nitin Singh are team leads (Sales Heads) under Vivek, each seeing, reviewing,
approving for and targeting exactly their team; admins move people under Users → Reports to, or on the Team structure tree. Home shows every sales
person their own card's numbers and leads their team's performance. Home itself was then reshaped on the owner's
note: one row of five KPIs, immediately the target graphics (attainment meter with accelerator marks, GM by line,
team attainment bars), then the charts.

**Same outcome, one way, eighth round**: the deal page offered the same outcome in several places (a stage button
and a "More" menu in the header beside the panel's button; Save BOQ and then Submit BOQ in two places; Save costs
and Complete pricing twice; prices settable four ways; Ask for approval twice), which confused the people it was
meant to guide. It now follows the layout every standard CRM uses: the path with one button in the What's next
panel is the only place a move or hand-over starts; an **Actions** menu holds edit, reassign, email the customer
and the exception moves (a pure rule, `menuMoves`, decides which moves are the panel's and which the menu's;
reopening is the owner's step as much as a manager's); one lines grid for every role is edited in place, with the
cells the server's whitelist opens as controls and everything else as text, and a Save / Cancel bar that appears
only once something changed, while the panel's button waits with "Save your changes on the Lines tab first"; the
request and approval cards on Overview show status only, with reassign and cancel in a row menu; and when the
buyer's save costs the last line the confirmation carries Complete pricing as its one action instead of a dialog
opening by itself. The price grid, the BOQ grid, the line dialog on the deal page and the header's stage buttons
are gone.

**Costs belong to purchase, a minimal catalogue, and a UAT-ready start, ninth round**: "why is presales putting
prices for NOC?" Presales had a cost input on own-IP lines, and sales could post a purchase cost when creating a
deal. Now nobody on the sales side enters a cost: an own-IP catalogue line arrives with the product's standard
cost, every line still without one (third party, a custom own-IP line) is purchase's through the pricing request,
the server refuses a cost from sales or presales (400 at creation, 403 in the editor), and the "own-IP costs" step
is gone. The seed catalogue is 25 products, one or two per Sub BU (was 106 from templates × OEMs), the OEM list
the ones they use, and the seed creates products and people only when missing, so an admin's prices and a
person's password survive a restart (the made-up sales targets moved to the demo data). For UAT the container
seeds only an empty database (`--if-empty`), without demo data the people get a temporary password
(`SEED_PASSWORD`) and a forced change at first sign-in, Postgres is no longer published on the host (the
developer override file does that locally), and `docs/UAT.md` is the runbook. Next.js moved to 16.4.6 for the
published advisories against 16.4.3.

**Team structure, tenth round**: the owner could not see the hierarchy anywhere, so Admin → **Team structure** draws
it as a tree (`admin/team`): the sales heads at the top, each team nested under its lead with the team size, a
"Reports to" select on every person that saves in place through the same user update the Users page uses (the
server still refuses a loop or a manager who is not a Sales Head or Admin, and the select never offers someone's
own report), sales people without a manager under "Not in a team", and presales and purchase listed without a
line. The purchase manager is Neeraj Julius in the seed and the demo sign-ins.

**No product catalogue, eleventh round**: "I only want to know how many servers I sold, not how many 16-core or
8-core servers." A line is now an OEM, a business unit, a Sub BU and a free description typed by presales or sales;
the catalogue, its admin page, routes, seed, product combobox, list-price pre-fill, standard cost and the "by
product" cut are gone (the `products` table and `deal_lines.product_id` stay in the database for old history,
unused). NOC moved from Services to Cloud. Costs follow the owner's rule "purchase prices everything except own
IP": purchase costs third-party lines through the pricing request; an own-IP line's cost depends on the
configuration sized for that deal, so the presales engineer enters it on the BOQ and cannot submit the BOQ until
every own-IP line has one; sales never costs; the assistant's document import matches OEM, BU and Sub BU by name.

## 2. Decisions and assumptions

Taken with the owner during the build:

- **Deal model**: product-level opportunity lines (the Salesforce "opportunity products" pattern) with BU, Sub BU and
  OEM on every line, so funnels cut by BU, Sub BU, OEM and product. No bundles, no quote generator.
- **Stages**: no "Identified" stage; new deals start at Qualified.
- **Kept**: leads, documents on deals, admin-defined approval chains, the pipeline review page.
- **Flow rules** (third round, with the owner): the proposal document stays optional (quotes are often produced
  outside the upload flow), the customer's requirement is mandatory for the hand-over to presales, every line must
  be costed before a proposal, and the assistant uses an OpenAI key the owner supplies.
- **Quotes and email** (fourth round, with the owner): no tax on the quote ("GST extra as applicable"); sending the
  proposal from the portal moves the stage, but sending is optional (download, or mark as sent); mail goes from the
  sender's own address with any number of CCs through an SMTP server configured in Admin; the deal owner has local
  admin rights on their own deals; alerts and approval flows are configurable and start switched off.
- **Design system** (`docs/DESIGN.md`): matched to the owner's reference application. A white sidebar with one
  line per module that minimises to an icon rail (the owner asked for "simple module-wise" navigation, with New
  deal as a button inside Deals rather than a second entry), a 76px top bar with search, New deal, an approvals
  badge and the avatar; a hero card with a
  period segmented control and a scope select at the top of every page; uppercase section captions; trend tiles
  with tinted icon squares, sparklines and delta pills; flow bars, donuts and a weekday × hour heatmap; a stage
  performance table; one metric row per business unit and an accounts strip; dotted status pills and underline tabs.
  Every colour, font, radius and shadow is a token and a unit test keeps raw values out of components and every
  tinted pair at WCAG AA. The sign-in page offers one-click demo logins for the five roles when `SEED_DEMO_DATA`
  is true.

Inferred where the brief was silent (each is also marked **[inferred]** in `docs/PRODUCT.md`):

- Presales owner and next step live on the deal, not on each line; lines keep their own last-updated time.
- "Own IP" is a flag on the OEM record (so a rename cannot break the rule).
- Lines are hard-deleted with an audit row; the deal around them is soft-deleted.
- The Customer PO file and PO number are required at Closed-Won.
- Deleting accounts, leads and deals is a manager permission; restoring is admin only. A rep deactivates nothing.
- Excel export is CSV with a BOM, which Excel opens directly; no native `.xlsx`.
- Demo data has a second Sales Head with a smaller team so team scoping is visible.
- The board view is read-only; moves happen on the deal page so every gate can be explained.
- Exports for presales and purchase contain only the technical columns they can see on screen.

## 3. Left out on purpose

Bundle pricing; quote documents, versions and printing; supplier quotes tied to lines; health scores and insight
engines; email, notifications and SMTP; password-reset emails (an admin resets passwords instead); backup, upgrade and
restore scripts; HTTPS termination; saved views; a command palette; an activities/tasks module; competitor,
distributor, deal-registration and procurement-mode fields; contract dates (they belong in the ERP); native Excel
files; Microsoft 365 sign-in (the identity table is ready for it); anything for finance beyond keeping closed-won lines
intact. The rate-limit store is in-process (fine for one app instance; a second instance would need a shared store).

## 4. Verification

Everything below was run by `scripts/test-all.sh` from an empty database: recreate → migrate → seed → lint → typecheck
→ unit tests → production build → start → API tests → browser tests → screenshots.

| Step | Result |
|---|---|
| Recreate test database, `prisma migrate deploy`, seed | pass |
| Lint, typecheck | pass |
| Unit tests (stages, workflow checklist and request rules, which moves are the panel's and which the Actions menu's, lines, approvals, quotation, AI prompts and document extraction, scope and permissions, review flags and alert config, what the lines grid shows each role, variable pay from a target card against the owner's sheet, Zoho invoices to billings, formatting, design tokens) | pass, 82 tests |
| Production build (`next build`) | pass |
| API tests (every route group: happy path, validation, 401, 403, out-of-scope 404, 409, shaped responses, CSV; the flow rules: document before hand-over, lines before pricing, frozen lines, costs before proposal, approval before won, nothing on hold; Submit BOQ hands to purchase; Needs you per role; owner back, reopen and delete; settings admin-only with secrets never returned; alerts switching review flags; quotes 409 until final and a real PDF download; email off, refused and recorded, manual advance; document import checked for role, files and kind before the assistant; presales frozen by an open pricing request keeps the BOQ and never a third-party cost or vendor import; Needs you team rows for managers; the list filters Home's numbers open; target cards set by a team lead for their team only and read by the rep, the sheet's numbers back from the API; Zoho Books off until credentials are saved, secrets never returned, sync admin-only) | pass, 54 tests |
| Browser tests, every core flow per role (including Home → filtered list, Needs you from the sidebar and the top bar, presales never offered purchase's grid, a lead sets up a target card from the sheet and the member sees it on Home) | pass, 37 tests |
| Screenshots of every main screen per role | pass, 7 runs, 41 images |

Browser flows, by requirement:

| Flow | Role(s) | Spec | Result |
|---|---|---|---|
| Login and logout; one-click demo login; wrong password refused; support roles kept off the funnel | all five roles | `tests/e2e/auth.spec.ts` | pass |
| Create an account and a contact; GSTIN validated | Sales | `tests/e2e/accounts.spec.ts` | pass |
| Capture, work, convert and disqualify a lead | Sales | `tests/e2e/leads.spec.ts` | pass |
| Deal with three lines (catalogue, custom own-IP, recurring) created through the screens | Sales | `tests/e2e/deal-won.spec.ts` | pass |
| Following only the What's next panel: no stage button in the header and hold under Actions; sales attaches the requirement from the panel, then Advance to BOQ (scope required, the document not asked for again); presales told to start, costs the own-IP line in the grid, the Save bar appears and Submit BOQ waits until saved, then submits naming the buyer; purchase told which line to cost in the same grid with only costs open, saves, and completes from the confirmation's one action; sales sets a price in place (value follows), sends the proposal, moves to Negotiation from Actions, attaches the PO and closes won from the panel; every stage dated in History; lines read-only text for the wrong role at each step | Sales, Presales, Purchase | `tests/e2e/deal-won.spec.ts` | pass |
| Hold, resume, Closed-Lost with a required reason and Dropped from Actions; the owner reopens from the panel (Delete the only menu item left) | Sales, Sales Head | `tests/e2e/deal-lost.spec.ts` | pass |
| Edit name, forecast and a line price; History and the audit log show old and new values; stale save refused | Sales, Admin | `tests/e2e/audit.spec.ts` | pass |
| Another rep cannot see or change a deal through the screens or the API (404); regional head sees only their team | Sales ×2, Sales Head ×2 | `tests/e2e/access.spec.ts` | pass |
| Presales and purchase see only assigned deals, never prices, GM or the customer PO; in the one grid presales gets text cells and purchase's cost read-only, purchase the cost cells, neither an Actions menu; writes need the request header | Presales, Purchase | `tests/e2e/access.spec.ts` | pass |
| Manager's open-pipeline tile = deals list total = export sum, row by row; filtered exports match the table | Sales Head, Sales | `tests/e2e/manager.spec.ts` | pass |
| Pipeline review: scope, window, mark reviewed, past reviews | Sales Head | `tests/e2e/manager.spec.ts` | pass |
| Admin adds an OEM and it appears in the line dialog; deactivating removes it | Admin, Sales | `tests/e2e/admin.spec.ts` | pass |
| Soft delete and restore of an account and a deal; an account with live deals cannot be deleted | Sales Head, Admin, Sales | `tests/e2e/admin.spec.ts` | pass |
| Admin creates a user; first sign-in forces a password change | Admin, new user | `tests/e2e/admin.spec.ts` | pass |

Defects the suite found and that were fixed before this report: the line dialog's submit bubbled into the deal form
(a deal could be saved with no lines); blank optional fields failed client-side validation; the PO number was dropped
when an Advance landed on Closed-Won; the fields a stage move sets (hold reason, loss reason, PO number, presales
owner) were not audited; test dates were computed in UTC while the app counts "today" in IST.

**Not verified in the build environment:** the Docker image. The sandbox this was built in does not let a container
reach the npm registry (TLS is intercepted), so `docker build` gets the base image and then fails inside `npm ci`.
The Dockerfile uses only the official `node:22-alpine` image and `npm ci`; the CI workflow's `docker` job builds
it on every push, and the first `docker compose -f docker-compose.yml up -d --build` on the UAT server
(`docs/UAT.md`) is the check. The start-up path itself (migrate, seed an empty database once with reference data and
people who must change their password, do nothing on a second start) was run here against a local Postgres.

Screenshots of every main screen, per role, are in `docs/screenshots/` (light, dark and a phone-width view of the
deals list). They were checked against `docs/DESIGN.md`: `#fafafa` page and sidebar, white cards with 1px borders and faint
shadows, brand-blue primary, links and selection, stage and forecast tags that always carry text, one colour per
business unit in tags and charts, codes and money in Geist Mono, 36px controls, loading and empty states.

## 5. How to run locally

```
cp .env.example .env            # works as is for a local run
docker compose up -d db         # Postgres 16 on :5432
npm install                     # also generates the Prisma client
npm run db:migrate              # applies prisma/migrations
npm run db:seed                 # reference + demo data (every demo user: Progression@123)
npm run dev                     # http://localhost:3000
```

Sign in as `vivek.malhotra@progression.com` (Sales Head), `rakesh.pawar@progression.com` (Sales),
`rakesh.yadav@progression.com` (Presales), `neeraj.julius@progression.com` (Purchase) or `admin@progression.com`.

Whole stack in Docker: `docker compose up --build` (set `SEED_DEMO_DATA=true` in `.env` for the demo data). Tests: `npm test`, `npm run test:api`, `npm run test:e2e` against a running seeded server,
or `npm run test:all` for the full proof. A UAT or production server follows `docs/UAT.md` (reference data and the
real people only, temporary passwords changed at first sign-in, HTTPS through a reverse proxy, backups).
