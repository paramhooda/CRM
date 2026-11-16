// Turning a Zoho Books invoice into billing rows per sales person and business unit. Pure: the sync fetches,
// this decides, the service writes. GM is the billed amount less the items' purchase cost when Zoho carries one
// on every line; otherwise the billing is kept without GM and the card says so.
import Decimal from "decimal.js";
import { round2 } from "./money";

export type ZohoLineItem = { item_id?: string; name?: string; quantity?: number; rate?: number; item_total?: number; purchase_rate?: number | null; custom_fields?: { api_name?: string; label?: string; value?: unknown }[] };
export type ZohoInvoice = {
  invoice_id: string;
  invoice_number?: string;
  date: string;
  status?: string;
  customer_name?: string;
  salesperson_name?: string;
  sub_total?: number;
  custom_fields?: { api_name?: string; label?: string; value?: unknown }[];
  line_items?: ZohoLineItem[];
};

export type BillingRef = { users: { id: string; fullName: string }[]; /** Zoho salesperson name → user id, set by the admin */ salespeople: Record<string, string>; businessUnits: { id: string; name: string }[]; /** The custom field holding the business unit */ buField: string };

export type MappedBilling = { externalId: string; userId: string; businessUnitId: string; invoiceDate: string; invoiceNumber: string | null; customerName: string | null; amount: string; gmAmount: string | null };
export type MapResult = { rows: MappedBilling[]; skipped: string[] };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

function customField(fields: { api_name?: string; label?: string; value?: unknown }[] | undefined, name: string): string | null {
  // Zoho names a custom field by API name (cf_business_unit) and by label (Business Unit); either is accepted
  const n = norm(name);
  const asLabel = norm(name.replace(/^cf_/, "").replace(/_/g, " "));
  const f = fields?.find((x) => (x.api_name && norm(x.api_name) === n) || (x.label && (norm(x.label) === n || norm(x.label) === asLabel)));
  return f && f.value != null && String(f.value).trim() ? String(f.value) : null;
}

/** The user a Zoho salesperson name belongs to: the admin's mapping first, then the full name. */
export function userForSalesperson(name: string | undefined, ref: BillingRef): string | null {
  if (!name) return null;
  const mapped = Object.entries(ref.salespeople).find(([k]) => norm(k) === norm(name));
  if (mapped) return mapped[1];
  return ref.users.find((u) => norm(u.fullName) === norm(name))?.id ?? null;
}

/** One invoice → one billing per business unit found on it (the invoice's field, or each line's). */
export function mapInvoice(inv: ZohoInvoice, ref: BillingRef): MapResult {
  const skipped: string[] = [];
  const status = (inv.status ?? "").toLowerCase();
  if (status === "draft" || status === "void") return { rows: [], skipped: [`${inv.invoice_number ?? inv.invoice_id}: ${status}`] };
  const userId = userForSalesperson(inv.salesperson_name, ref);
  if (!userId) return { rows: [], skipped: [`${inv.invoice_number ?? inv.invoice_id}: salesperson "${inv.salesperson_name ?? ""}" is not mapped to a CRM user`] };
  const buByName = new Map(ref.businessUnits.map((b) => [norm(b.name), b.id]));
  const invoiceBu = customField(inv.custom_fields, ref.buField);
  const byBu = new Map<string, { amount: Decimal; cost: Decimal | null }>();
  const lines = inv.line_items ?? [];
  if (!lines.length) {
    const buId = invoiceBu ? buByName.get(norm(invoiceBu)) : undefined;
    if (!buId) return { rows: [], skipped: [`${inv.invoice_number ?? inv.invoice_id}: business unit "${invoiceBu ?? ""}" not found`] };
    byBu.set(buId, { amount: new Decimal(inv.sub_total ?? 0), cost: null });
  }
  for (const l of lines) {
    const buName = customField(l.custom_fields, ref.buField) ?? invoiceBu;
    const buId = buName ? buByName.get(norm(buName)) : undefined;
    if (!buId) {
      skipped.push(`${inv.invoice_number ?? inv.invoice_id} · ${l.name ?? "line"}: business unit "${buName ?? ""}" not found`);
      continue;
    }
    const total = new Decimal(l.item_total ?? (l.rate ?? 0) * (l.quantity ?? 0));
    const cost = l.purchase_rate != null ? new Decimal(l.purchase_rate).mul(l.quantity ?? 0) : null;
    const cur = byBu.get(buId) ?? { amount: new Decimal(0), cost: new Decimal(0) };
    byBu.set(buId, { amount: cur.amount.plus(total), cost: cur.cost === null || cost === null ? null : cur.cost.plus(cost) });
  }
  const rows: MappedBilling[] = [...byBu.entries()].map(([businessUnitId, v]) => ({
    externalId: `${inv.invoice_id}:${businessUnitId}`,
    userId,
    businessUnitId,
    invoiceDate: inv.date.slice(0, 10),
    invoiceNumber: inv.invoice_number ?? null,
    customerName: inv.customer_name ?? null,
    amount: round2(v.amount).toFixed(2),
    gmAmount: v.cost === null ? null : round2(v.amount.minus(v.cost)).toFixed(2),
  }));
  return { rows, skipped };
}
