import { describe, expect, it } from "vitest";
import { mapInvoice, userForSalesperson, type BillingRef, type ZohoInvoice } from "@/domain/billing";

const ref: BillingRef = {
  users: [{ id: "u-bansi", fullName: "Bansi Dhar" }, { id: "u-naresh", fullName: "Naresh Kumar" }],
  salespeople: { "N. Kumar": "u-naresh" },
  businessUnits: [{ id: "bu-cloud", name: "Cloud" }, { id: "bu-it", name: "IT Infrastructure" }],
  buField: "cf_business_unit",
};
const inv = (p: Partial<ZohoInvoice> = {}): ZohoInvoice => ({ invoice_id: "INV1", invoice_number: "INV-0001", date: "2026-07-15", status: "paid", customer_name: "Acme", salesperson_name: "Bansi Dhar", sub_total: 100000, ...p });

describe("Zoho invoices become billings per sales person and business unit", () => {
  it("maps the salesperson by the admin's mapping first, then by full name, case and spacing aside", () => {
    expect(userForSalesperson("bansi  dhar", ref)).toBe("u-bansi");
    expect(userForSalesperson("N. Kumar", ref)).toBe("u-naresh");
    expect(userForSalesperson("Somebody Else", ref)).toBeNull();
  });

  it("splits an invoice by the business unit on its lines, with GM from the purchase rates when every line has one", () => {
    const r = mapInvoice(inv({ line_items: [
      { name: "VMs", quantity: 2, rate: 30000, item_total: 60000, purchase_rate: 20000, custom_fields: [{ api_name: "cf_business_unit", value: "Cloud" }] },
      { name: "Backup", quantity: 1, rate: 40000, item_total: 40000, purchase_rate: 25000, custom_fields: [{ api_name: "cf_business_unit", value: "cloud" }] },
      { name: "Switch", quantity: 1, rate: 50000, item_total: 50000, purchase_rate: 42000, custom_fields: [{ label: "Business Unit", value: "IT Infrastructure" }] },
    ] }), ref);
    expect(r.skipped).toEqual([]);
    expect(r.rows).toEqual([
      { externalId: "INV1:bu-cloud", userId: "u-bansi", businessUnitId: "bu-cloud", invoiceDate: "2026-07-15", invoiceNumber: "INV-0001", customerName: "Acme", amount: "100000.00", gmAmount: "35000.00" },
      { externalId: "INV1:bu-it", userId: "u-bansi", businessUnitId: "bu-it", invoiceDate: "2026-07-15", invoiceNumber: "INV-0001", customerName: "Acme", amount: "50000.00", gmAmount: "8000.00" },
    ]);
  });

  it("uses the invoice's own BU field when lines carry none, and keeps the billing without GM when a purchase rate is missing", () => {
    const r = mapInvoice(inv({ custom_fields: [{ api_name: "cf_business_unit", value: "Cloud" }], line_items: [{ name: "Licences", quantity: 10, rate: 1000, item_total: 10000 }, { name: "Setup", quantity: 1, rate: 5000, item_total: 5000, purchase_rate: 1000 }] }), ref);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ businessUnitId: "bu-cloud", amount: "15000.00", gmAmount: null });
  });

  it("an invoice with no lines takes its subtotal; drafts, voids, unmapped people and unknown units are skipped with a reason", () => {
    expect(mapInvoice(inv({ custom_fields: [{ api_name: "cf_business_unit", value: "Cloud" }] }), ref).rows[0]).toMatchObject({ amount: "100000.00", gmAmount: null });
    expect(mapInvoice(inv({ status: "draft" }), ref)).toEqual({ rows: [], skipped: ["INV-0001: draft"] });
    expect(mapInvoice(inv({ salesperson_name: "Nobody" }), ref).skipped[0]).toMatch(/not mapped/);
    const r = mapInvoice(inv({ line_items: [{ name: "x", item_total: 10, custom_fields: [{ api_name: "cf_business_unit", value: "Toys" }] }] }), ref);
    expect(r.rows).toEqual([]);
    expect(r.skipped[0]).toMatch(/"Toys" not found/);
  });
});
