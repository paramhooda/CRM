# Progression CRM: product specification

This is what the CRM does and the rules it enforces. It is written from the owner's own description of the
product; where the owner's words were not available and the behaviour was taken from the previous version of the
application, the item is marked **[inferred]**. Everything built on this branch is built against this document.

## 1. Purpose

"A CRM that is functionally able like Salesforce, but it looks simple with minimalist and only required data and
fields." It is the internal CRM of Progression, a systems integrator and managed services provider, used by about
30 people. It tracks accounts, contacts, leads and deals; it runs the hand-over from sales to presales (BOQ) and to
purchase (pricing); it shows each team only what they need; and it gives sales management funnels by business unit,
Sub BU, OEM, product and sales person, plus a page for running pipeline review calls.

"Use best practices and industry standard conventions for a typical Systems Integrator / Managed Services
Provider." "Keep only basic stuff that is required."

## 2. Who uses it

| Role | What they do | What they see |
|---|---|---|
| **Sales** (account manager, deal owner) | Creates accounts, contacts, leads and deals; pulls presales into a deal; asks purchase for pricing; sets sales prices; sends the proposal; closes the deal. "Sending the quotation is the role of the deal owner." | Their own records only. |
| **Sales Head** (manager) | Everything a sales person does, for their team; reviews pipelines; approves prices when an approval rule applies; can move a deal back a stage or reopen a closed one. | Their team's records (everyone who reports to them, directly or indirectly). A Sales Head with no reports sees every sales person. |
| **Presales** | "Presales would be required to fill in BOQ." Builds the bill of quantities on deals assigned to them: refines the lines (products, quantities, terms) and can ask purchase for pricing. | Only the deals they are assigned to, and only the technical side: lines, quantities and costs. Never the sales price, margin, forecast, funnel or dashboards. "Their role is not sales or opportunity building." |
| **Purchase** | "Purchase should be notified to get pricing." Enters the purchase price (unit cost) on the lines of deals where a pricing request is assigned to them. | Only those deals, and only lines and costs. Never sales prices, margin, forecast, the funnel or the customer's PO. |
| **Admin** | Manages users and roles, master data (lookups and the product catalogue), approval rules; sees the audit log and everything else. | Everything. |

Finance is not a user. Closed-won lines are stored so that "later on it is easy to add an API to send billable
data to finance"; nothing is built for finance now.

Sign-in is by email and password. The login is structured so that Microsoft 365 sign-in can be added later without
changing the data model.

## 3. Glossary

- **Account:** a customer or prospect company. Has a GSTIN (unique), industry, segment and an owner.
- **Contact:** a person at an account. Email is unique across contacts.
- **Lead:** an unqualified enquiry (company, person, source, interest). Converted once into an account, a contact
  and a deal.
- **Deal (opportunity):** a sale being pursued at an account, owned by one sales person, in exactly one stage.
- **Line (opportunity line):** one item sold on a deal: a catalogue product or a custom item, with quantity, revenue
  model, sales price and purchase cost. Every line carries its business unit, Sub BU and OEM, so funnels can be cut
  "BU wise, category wise, OEM wise, product wise".
- **Business unit (BU) → Sub BU:** IT Infrastructure, Cloud, Services, Cybersecurity, each with its Sub BUs
  (IT Infrastructure: Server, Storage, Laptop, Desktop, Workstation, Licence, Networking, Others. Cloud: Hosting,
  Managed Hosting, DRaaS, Colo, Public Cloud, Licence. Services: FMS, NOC, AMC, Professional Services, Backup as a
  Service. Cybersecurity: SOC, Licence, Compliance.)
- **OEM:** the vendor of what is sold. Its own list; "OEM is not mapped to BU".
- **Own IP:** the OEM is Progression or Neon Cloud. "There's no separate field for it." **[inferred]** The OEM
  record carries an *Own IP* flag the admin can set, so the rule survives a rename.
- **Sales method:** B2B, MoQ or Stock. "Applies only when the OEM isn't Progression or Neon Cloud."
- **Revenue model:** One-time, or ARR (annual recurring, with a term in months).
- **Forecast category:** Commit, Upside, Pipeline.
- **Customer segment:** Enterprise, Mid-market, SMB, Government/PSU.
- **Lead source:** OEM Referral, Distributor Referral, Existing Customer, Inbound, Outbound, Tender, Event.
- **GM (gross margin):** sales price minus purchase cost, as a percentage of sales price.

## 4. The sales process

Stage and status are one field. "User should only be permitted to behave as per system design… These steps
should follow a process flow, from stage to stage." "One click to advance deal to next stage. Sometimes a stage
might need to be skipped, but that skip should happen after reaching that stage."

| Stage | Who works it | To advance (the gate) |
|---|---|---|
| **Qualified** | Sales | Every new deal starts here ("opportunity created means by default it is qualified"; there is no Identified stage because "there was no difference between identified and qualified"). Needs a primary contact and a close date that is not in the past. If the deal needs presales, advancing hands it over: the move asks for the presales engineer, a due date, the scope and, when none is on file yet, the customer's requirement document (RFP, SoW or similar), then creates the presales request and moves to BOQ. Otherwise it goes straight to Proposal Submitted. |
| **BOQ** | Presales | "BOQ is a pre-sales role." Opening the deal starts the request (there is no Start button); presales refines the lines (sales cannot touch them meanwhile) and submits the BOQ, which needs at least one line. When third-party lines still need a cost, submitting names the buyer and raises the pricing request in the same step, so purchase has something due at once. Skip BOQ is offered only here, for a deal that turns out not to need presales. |
| **Proposal Submitted** | Sales | Reached only when every line has a sales price **and a purchase cost** (so the margin is known and a GM approval rule cannot be skipped by leaving costs empty), no presales or pricing request is open, and any approval the rules ask for has been given. "Upon pricing, sales will add margin and create & send quote." The proposal goes out from the deal page: **Send proposal** generates the quotation (a PDF from the lines, numbered QT-FY27-0001 and stored under Documents), emails it from the sales person's own address with any deal document ticked, and moves the deal here when it has gone. Quotes sent from elsewhere are downloaded and the proposal is **marked as sent**, which is the same move by hand. |
| **Negotiation** | Sales | Advance from Proposal Submitted. |
| **Closed-Won** | Sales | From Proposal Submitted or Negotiation, with the customer's PO number and the PO file attached, every line priced and costed, no open request, and the prices approved if a rule applies (a discount given in Negotiation lapses the earlier approval). In Proposal Submitted and Negotiation the customer can be emailed again, with a revised quote if needed, without a stage change. |
| **Hold** | Sales | From any open stage, with a reason. Resume returns the deal to the stage it was held from. |
| **Closed-Lost / Dropped** | Sales | From any open stage or Hold, with a reason from the loss-reason list. Dropped is not a loss (it does not count against win rate). |

Also:
- **Back** one stage and **Reopen** a closed deal (to its last open stage), with a reason: the deal owner has every
  move on their own deal, managers the same on their team's deals.
- Nobody can jump stages or click a stage to land on it. The server re-checks every move; the UI only offers the
  moves that are allowed and says why the others are not.
- Every stage change records who made it, when, the reason, the deal value at that moment and the days spent in the
  previous stage, so time-in-stage can be reported.
- Closed deals are read-only. On hold, nothing is worked: lines are locked and requests cannot be started or
  finished until sales resumes the deal.
- **What's next.** The deal page opens with the stage's checklist for the person looking at it: their own step
  first with the one button that does it, the reason when it cannot be done yet, and who is being waited on with
  the due date. Presales and purchase see their own steps and one line for everything sales does, never a price.
  The checklist is computed on the server from the same rules that gate the moves; the screen never decides.
- **Same outcome, one way.** "User should only be permitted to behave as per system design": every outcome on a
  deal is reached from exactly one place, the way Salesforce, HubSpot and Zoho lay a record out.
  1. *Path and one button.* The stage path with the "What's next" panel under it is the only place a stage move or
     a hand-over starts (advance, send the proposal, close as won, resume, reopen; ask presales or purchase; submit
     the BOQ; complete pricing; ask for approval). The header carries no stage button.
  2. *An Actions menu for everything else.* Edit details, reassign, email the customer (once the proposal is out),
     and the moves that are exceptions to the path (put on hold, move back, close as lost, drop, skip BOQ, and
     a side step the panel is not showing, such as Negotiation from Proposal Submitted), then delete or restore.
     The reason shows on a greyed item. The deal owner has every move on their own deal; reopening a closed deal is
     theirs as much as a manager's.
  3. *Lines edited in place, saved with a bar.* One grid for every role (below); a Save / Cancel bar appears only
     once something changed, one Save sends everything, Cancel reverts. While the bar is showing, the panel's
     button waits ("Save your changes on the Lines tab first"), so saving and submitting never compete. No line
     dialog, no second grid, nothing saves on its own.
  4. *Related cards show, they do not act.* On Overview the request and approval cards carry status, who, by when
     and what for; the rare reassign or cancel sits in the card's own small menu, and the approver's Approve /
     Reject stays on the approval card. Documents keep their own upload, download and delete.
  5. *Guide, never ambush.* When a save completes a step, the confirmation names the one next step as its action
     ("Costs saved: every line has one · Complete pricing"); no dialog opens by itself.
- **Needs you.** The top bar carries a task icon with the count of deals whose current step is the signed-in
  person's and a quick list of the first few (as HubSpot, Salesforce and Zoho keep tasks and notifications); the
  full list, with the step, the due date and an Open button, is the "Needs attention" section of Home (after the
  numbers) and My work for presales and purchase. Managers also see how many deals wait on their team.

**Commit**, **Upside** and **Pipeline** are set by the sales person. A deal in Commit that has not reached Proposal
Submitted is flagged in pipeline review. **[inferred]**

## 5. Hand-offs

**Presales request** (sales → presales). Created when a deal that needs presales advances into BOQ (the one way to
hand a deal to presales from Qualified), or raised by hand in BOQ when none is open (a second look after a cancelled
or submitted BOQ). Either way the customer's requirement must be on file, as a document presales can see. It names
the engineer, a due date and the scope. Opening the deal starts it; presales edits the lines and submits it with a short
summary, naming the buyer when third-party lines still need a cost (the pricing request is raised in the same step).
Presales lands on the **lines grid** as the bill of quantities: every line a row (catalogue product or custom
description, BU, Sub BU, OEM, quantity, unit, model, term; costs read-only), rows added by hand or read out of a document,
edited in place with one Save for the whole bill, and never a price;
while it is open the lines belong to presales (the assignee of the open request) and sales cannot change them or ask
purchase. The deal's *presales owner* is the engineer on the latest request. Whether a deal needs presales is
suggested from the Sub BUs on its lines (each Sub BU has a *needs presales* flag an admin maintains) and can be
changed by sales. "When I select no pre-sales required, it must not ask me to send to pre-sales."

**Pricing request** (sales or presales → purchase). Raised on an open deal with a buyer, due date and notes, in any
open stage (a re-quote in Negotiation is real), once the deal has a line to cost (a third-party line, or any line
still without a cost). Purchase opens it and lands on the lines with only the cost cells open, enters the unit
purchase cost on every line that has none, by hand or read out of the vendors' quotations, saves, and completes it
from the one next step the confirmation offers; while it is open nobody but an admin changes what is sold (sales
may still set prices). **Costs are purchase's alone.** Nobody on the sales side enters one: not sales when creating a
deal or adding a line (the server refuses it), not presales on the BOQ. An own-IP catalogue line (Progression, Neon
Cloud: NOC, FMS, AMC, SOC…) arrives with the product's standard cost from the catalogue the moment it is added; a
custom own-IP line, or a product with no standard cost, is costed by purchase like any other. An admin may set or
change any cost. **One lines grid for every role; what a cell is depends on the server's whitelist, what the grid
shows on the role, never on what happens to be editable**: a cell is an input when the viewer may change that
group of fields on that line and plain text otherwise, so the assigned presales engineer sees the BOQ frozen (text
cells) while purchase is pricing and is never offered "Import vendor quotes" (the assigned buyer's tool, an admin
may stand in); presales and purchase never see a price, a value or a margin; sales sees cost read-only, price, value
and GM with the totals, and the catalogue list price pre-fills a new line's price. Presales sees purchase's costs
read-only. "Sales will add pricing per product after getting prices from Purchase."

Only one presales request and one pricing request can be open on a deal at a time. Either can be cancelled or
reassigned by the person who raised it or a manager. Presales and purchase see their open requests, overdue first,
on their **My work** page, each with one line saying what is left to do ("Not started", "3 lines to cost"): "easy
to come online and see what work they have to do. They don't need to see any fancy numbers."

## 6. Lines and money

- A deal has one or more lines. A line is a catalogue product (which fixes BU, Sub BU and OEM) or a custom item
  with those three chosen by hand.
- Per line: quantity, unit, revenue model, term in months (ARR only), unit sales price, unit purchase cost, sales
  method (non-own-IP only), and *last updated*.
- Line value: one-time = quantity × unit price; ARR = quantity × unit price (annual) × term / 12.
  Annual recurring value = quantity × unit price for ARR lines.
- Line GM % = (unit price − unit cost) / unit price.
- Deal value = sum of line values. ARR = sum of annual recurring values. Deal GM % = (value − cost) / value, shown
  only when every priced line has a cost. The deal's primary BU and OEM are those of its largest line.
- Filtering deals by BU, Sub BU or OEM includes a deal if any line matches.
- Money is stored as a decimal with a currency (INR) and displayed in lakh and crore (₹48.6 L, ₹1.25 Cr).
- The fiscal year runs April to March; FY27 is April 2026 to March 2027. Deal codes are numbered per fiscal year
  (OPP-FY27-0042).
- Contract start and end dates belong in the ERP, not the CRM.
- **[inferred]** Presales owner and next step are tracked on the deal rather than on each line, because presales is
  engaged per deal. Each line keeps its own last-updated time.

## 7. Price approvals

"Allow admin to configure approval process. When deal owner tries to advance deal with certain margin, it should go
through approval chain. Create a template in admin page where I can define these approval workflows."

- An approval rule has conditions (deal GM below a percentage, deal value at or above an amount, a business unit)
  and an ordered list of approvers (the owner's manager, anyone in a role, or a named person). Every condition on a
  rule must hold for it to apply; several rules act as "or".
- When a rule applies, the owner asks for approval before advancing to Proposal Submitted, and again before closing
  as won if the prices changed since. Approval can be asked for in any open stage once every line is priced and
  costed. Approvers see it in their inbox and approve or reject with a note. Nobody approves their own request; a
  step with no other approver passes on its own. The approval card and the What's next step name the rule that
  applies; past reasons are shown as of the time of the request.
- The two example rules ship **switched off**. Admins turn them on, or write their own, under Approval rules; the
  flow behind them is live the moment a rule is active.
- An approval covers exactly the lines and prices it was asked for. If a line's quantity, price, cost, model or term
  changes afterwards, the approval lapses and a new one is needed.
- With no rules defined, no approval is ever asked for. "We do rate to rate deals sometimes": there is no built-in
  minimum margin.

## 8. Leads

A lead captures the company, the person, the source, the business unit of interest and an estimated value. Statuses:
New, Contacted, Qualified, Converted, Disqualified (with a reason). **Convert** happens once and creates (or picks)
the account and the contact and creates the deal at Qualified.

## 9. Documents

Files can be attached to a deal with a kind: Customer RFP, SoW, Solution document, Supplier quote, Customer PO,
Proposal, Quotation, Other. "Optional but may be required": the customer's requirement (any kind presales can see)
is required to hand a deal to presales, and the **Customer PO at Closed-Won**. Purchase and presales can attach
supplier quotes and solution documents to deals they work on; "customer PO", "proposal" and "quotation" carry sales
prices and are visible to sales roles only. Files are stored in the database (up to 20 MB each).

**Quotations** are generated, not uploaded: an A4 PDF from the deal's lines (description, HSN/SAC, quantity, unit
price and amount in INR, recurring lines per year over the term), the company block from Admin → Settings, the
customer's address and GSTIN, the contact, validity, notes, terms and the sender's signature. Amounts are exclusive
of GST ("GST extra as applicable"). Quotes are numbered per fiscal year (QT-FY27-0001) and revised per deal; each
revision is a new document. Only final prices qualify: every line priced and costed and any approval given.

**Emails** go out from the deal page from the sales person's own address through the SMTP server an admin sets up
under Settings, with any number of CCs and any deal document attached; every email, sent or failed, is kept on the
deal. Without a mail server the portal offers download only.

## 10. Pipeline review

"I will use this in a team sales call, select the sales person, and review their funnel and their changes." The
review page takes a scope (one sales person, a manager's team, or everyone) and a start point (last review, 7, 14 or
30 days, quarter start, or a date) and shows every open deal with what changed since then (value, stage, close date,
forecast, owner) and flags that "must be brought to attention": close date passed, close date pushed, no activity
for 21 days, stuck in a stage longer than its norm, Commit without a proposal. For each person it shows what has
gone well (won, advanced, new pipeline) and what is lagging (pushed, past close, quiet deals, commit vs target).
**Mark reviewed** records the review with notes; "since last review" is tracked per person.

## 11. Home and analytics

Sales roles land on **Home**: the numbers first, then the charts, and only at the very end one or two short lists;
"analytics should be filterable" (period, BU, Sub BU, OEM, sales person) and "dashboard elements should be
clickable and should take to the selected detailed view", so **every number, bar, slice, heat cell and strip figure
opens the filtered list behind it** (deals past their close date, deals in a stage for 31–60 days, deals opened or
won on a day, stage changes in an hour, accounts added in the window, leads converted, and so on), and the list
says what it is filtered by. Numbers: open pipeline, commit this quarter, won this fiscal year against target,
past close date, win rate, average expected GM (amber only when the admin sets a threshold under Settings →
Alerts). Charts: deal flow per day, forecast split, when deals move, open by BU, backlog ageing, who carries the
load, price approvals, stage performance, pipeline by stage, OEM, Sub BU and BU. Lists, last: deals past their
close date and deals with a missing or overdue next step, six rows each with the full list one click away.

**Your targets.** Home opens with one row of five numbers (open pipeline, commit this quarter, won this year with
the win rate, past close date, target attainment with the pay earned so far) and, right under it, the target
graphics: a half-donut meter of attainment against the card with the 100% and 150% accelerator marks and a slim
bar per line, a donut of GM by line, and for team leads and heads a bar per member's attainment (a bar opens the
card). Every chart card follows below.

**Needs you** is its own page, reached from the sidebar (with the count) and from the top-bar task icon (count and
a quick list): the deals whose current step is mine, overdue first, with the step and the due date; for a manager
also "waiting on your team"; and the other things worth a look (approvals waiting on me, my overdue requests, close
dates passed, next steps missing). Presales and purchase land on it: their request queue, overdue first, with one
line saying what is left to do. They do not see the funnel.

## 12. Master data

Admins maintain: users and roles (and who reports to whom), business units, Sub BUs (with the *needs presales*
flag), OEMs (with the *Own IP* flag), lead sources, segments, industries, loss reasons, document kinds, sales
methods, the product catalogue (code, name, BU, Sub BU, OEM, unit, revenue model, default term, list price, standard
cost, HSN/SAC; the seed starts it with one or two products per Sub BU and never overwrites the admin's changes),
approval rules, the reporting line (who reports to whom; a team lead is a Sales Head: edited per person under
Users, or as a whole on the **Team structure** page, a tree of the sales heads and their teams with each person's
"Reports to" changed in place, presales and purchase listed without a line) and the
variable-pay **target cards**. Lookup values are deactivated, never deleted, so history keeps its meaning. Changes show
in dropdowns immediately.

**Target cards** (the owner's sheet, per sales person and fiscal year): a variable pool, one row per business unit
with a GM target, a "Team performance" row for leads (its actual is the team's combined GM), and "Other / Strategic"
rows whose actual is entered by hand. Each row's share of the pool is its share of the total target unless a weight
is typed; a row earns its share of the pool times its attainment (so 8.69 L on 43.4%); above 100% overall the pool
pays 1.25x between 100 and 150% and 1.5x beyond. Amounts are in ₹ lakh. A head sets cards for their team, an admin
for everyone, a rep reads their own. The old quarterly value targets are kept in the database but no longer edited.

**Billings and Zoho Books.** The GM actual on a BU row comes from **billings**: rows per sales person, business
unit and invoice, pulled from Zoho Books once an admin connects it under Settings (data centre, organisation id, a
self-client's id and secret, a refresh token, the custom field that carries the business unit, and a map for
salesperson names that differ from CRM names). An invoice is credited to its Zoho salesperson, split by the
business unit on its lines, with GM = line total − purchase rate × quantity when Zoho has a purchase rate on every
line. "Sync now" pulls what changed since the last sync and says what it wrote and what it could not map. Until
Zoho is connected, BU actuals are **estimated from closed-won deals** (line value less cost) and the card says so;
a manager may also type an actual on any row.

## 13. Permissions

Every permission is enforced on the server on every route; hiding a button is never the control.

| | Admin | Sales Head | Sales | Presales | Purchase |
|---|---|---|---|---|---|
| Accounts, contacts, leads | all | team | own | read, on assigned deals | read, on assigned deals |
| Deals: read | all | team | own | assigned, technical view | assigned, technical view |
| Deals: create, edit header, stage moves, prices | ✓ | team | own | – | – |
| Lines: products, quantities, model, term | ✓ | team | own | assigned, while open | – |
| Lines: purchase cost | ✓ | – | – | – | assigned, every line |
| Back a stage, reopen, delete | ✓ | team | own | – | – |
| Restore | ✓ | – | – | – | – |
| Presales / pricing requests | ✓ | team | own deals | submit (assignee, names the buyer) / raise pricing while assigned | complete (assignee) |
| Quotes and emails to the customer | ✓ | team | own | – | – |
| Documents | ✓ | team | own | non-sales kinds on assigned deals | non-sales kinds on assigned deals |
| Approvals | decide when listed | decide when listed | request; decide when listed | – | – |
| Home dashboard, pipeline review | all | team | own | – | – |
| Needs you | own steps, team | own steps, team | own steps | assigned requests | assigned requests |
| Target cards | all | team | own, read-only | – | – |
| Users, master data, approval rules, settings (Zoho Books), audit log | ✓ | – | – | – | – |
| Export | same as the list | same | same | same, technical columns | same, technical columns |

A record outside someone's scope behaves as if it does not exist (404), whether reached through the UI or the API.

## 14. Audit and history

Every create, update, delete and restore is logged with who, when, the field, the old value and the new value.
Deal value, GM, stage, owner, forecast and close date changes are always field-level. Every deal shows its History:
stage changes with days in stage, and field changes. Admins can see the whole log.

## 15. Exports

Every list (deals, lines, accounts, contacts, leads, audit) exports what is on screen, with the same filters and the
same columns the viewer is allowed to see, as CSV (UTF-8 with BOM, opens directly in Excel; cells are protected
against spreadsheet formula injection). **[inferred]** Native .xlsx is not produced.

## 16. Non-functional

- **Security:** bcrypt-hashed passwords; database-backed sessions that expire (12 hours idle, 72 hours absolute)
  and are revoked on password or role change; ten failed sign-ins lock the account for 15 minutes; API writes need
  a custom header (CSRF); all input validated on the client and again on the server with field-level messages; no
  unhandled errors or blank screens; secrets in `.env`.
- **Data:** business-readable table and column names; permanent IDs; records link by ID; unique GSTIN and emails;
  soft deletes with admin restore; UTC timestamps; decimals for money; every schema change is a migration.
- **Look and feel:** the design system in `docs/DESIGN.md` (light, flat, quiet: Geist, zinc neutrals, a brand-blue
  scale, 1px borders, faint shadows, 36px controls, every colour, font, radius and shadow a token); shadcn/ui; one
  table, one form style, one empty state, one toast; loading and empty states on every screen; colour carries
  meaning (stage tags, forecast tags, a colour per BU) and nothing else is loud; light mode first, dark mode through
  the same tokens; WCAG AA contrast; tags always carry text.
- **Deployment:** one `docker compose up` (Postgres + app); migrations run on start.
- **Settings (Admin):** the company block printed on quotes; the SMTP server the portal sends through (with a test
  email); the alerts the team sees, every one off until switched on (expected-GM amber threshold, quiet days, stuck
  in stage, close date passed, Commit without a proposal, no next step); and the assistant's key and model (with a
  test). Secrets are write-only and redacted in the audit log.
- **Assistant (optional):** with an OpenAI key under Settings (or `OPENAI_API_KEY` in `.env`), the hand-over dialog,
  Submit BOQ and the proposal email offer "Draft with AI" (written from the deal's lines and documents, never
  prices), sales roles get a one-click plain-English deal brief for a pipeline call, and documents are read into the
  deal: "Import from document" on the lines grid turns a solution document, BOQ sheet, quote or email (PDF, Excel,
  CSV, .eml or a screenshot) into proposed lines matched to the catalogue, BU, Sub BU and OEM; "Import vendor
  quotes" (the assigned buyer's tool) reads one or more vendor quotations into unit costs per line (the lowest of
  several vendors wins). Every import is shown for review with what to check, ticked rows go into the grid, and nothing is
  saved until the person saves the grid. Off without a key: admins
  see a "Set up the assistant" link where the Brief button would be, nobody else sees anything. When on, deal text
  is sent to OpenAI. Nothing is saved until the person submits the dialog.

## 17. Out of scope (deliberately)

Bundle pricing (one price for several lines); quote templates and GST per line (one quotation layout, amounts
exclusive of GST); supplier quotes tied to lines; health scores; notifications (email is outbound only, from the
deal page); password-reset emails (an admin resets passwords); backup and upgrade scripts; HTTPS termination; saved views; a command palette; an activities /
tasks module; competitor, distributor, deal-registration and procurement-mode fields; contract dates (ERP); native
Excel files; Microsoft 365 sign-in (prepared for, not built); anything for finance beyond keeping lines billable.

## 18. Assumptions

Each item marked **[inferred]** above, plus: demo data includes a second Sales Head with a smaller team so that team
scoping can be seen; "activity" on a deal means any recorded change to it; the kanban view is read-only (moves happen
on the deal page where the gates can be explained).
