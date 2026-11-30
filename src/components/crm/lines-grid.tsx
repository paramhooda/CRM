"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Combobox, type ComboOption } from "./combobox";
import { OptionSelect } from "./form";
import { ImportDialog } from "./import-dialog";
import { ConfirmDialog } from "./dialogs";
import { useAiEnabled, useLookups } from "./providers";
import { emptyLine, lineUpsertBody, type LineDraft } from "./line-dialog";
import { api, errorMessage } from "@/client/api";
import { deriveLine, rollupDeal, type LineField } from "@/domain/lines";
import { inr, pct } from "@/domain/money";
import type { ExtractedCost, ExtractedLine } from "@/domain/ai-extract";
import type { ProductRow } from "@/server/services/products";
import { REVENUE_MODEL_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Fired on `window` with `detail: boolean` whenever the grid gains or loses unsaved changes, so the panel's step waits. */
export const LINES_DIRTY_EVENT = "crm:lines-dirty";

export type GridLine = {
  id: string; lineNo: number; productId: string | null; product: { name: string } | null; description: string; businessUnitId: string; subBusinessUnitId: string; oemId: string;
  quantity: string; unit: string; revenueModel: "ONE_TIME" | "ARR"; termMonths: number | null; unitPurchaseCost: string | null; unitSalesPrice?: string | null; salesMethodId?: string | null;
  /** The field groups the viewer may change on this line (from the server) */
  editable: string[];
};
export type SaveResult = { saved: number; costsChanged: number; allCosted: boolean };

type Row = LineDraft & { key: string; lineNo?: number; deleted?: boolean; issues?: string[] };
const MONEY = /^\d+(\.\d{1,2})?$/;
const SPEC_KEYS = ["productId", "description", "businessUnitId", "subBusinessUnitId", "oemId", "quantity", "unit", "revenueModel", "termMonths"] as const;
let seq = 0;
const key = () => `r${++seq}`;

/**
 * The lines of a deal as one grid for every role, edited in place: a cell is an input when the viewer may change
 * that group of fields on that line (the server's whitelist) and plain text otherwise. A Save / Cancel bar appears
 * only once something changed and sends everything in one PATCH; prices and margins are shown to sales only.
 */
export function LinesGrid({ dealId, version, lines, editable, view, title, note, onSaved }: {
  dealId: string; version: number; lines: GridLine[];
  /** What a new row may carry, by OEM kind */
  editable: { thirdParty: LineField[]; ownIp: LineField[] };
  view: { prices: boolean; vendorImport: boolean };
  title: string; note: string;
  /** Return true to own the success message (the caller shows its own) */
  onSaved?: (r: SaveResult) => boolean | void;
}) {
  const L = useLookups();
  const router = useRouter();
  const ai = useAiEnabled();
  const toRow = (l: GridLine): Row => ({ key: l.id, id: l.id, lineNo: l.lineNo, productId: l.productId, productLabel: l.product?.name, description: l.description, businessUnitId: l.businessUnitId, subBusinessUnitId: l.subBusinessUnitId, oemId: l.oemId, quantity: l.quantity, unit: l.unit, revenueModel: l.revenueModel, termMonths: l.termMonths ? String(l.termMonths) : "", unitSalesPrice: l.unitSalesPrice ?? "", unitPurchaseCost: l.unitPurchaseCost ?? "", salesMethodId: l.salesMethodId ?? null });
  const [rows, setRows] = useState<Row[]>(() => lines.map(toRow));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [importing, setImporting] = useState<"boq" | "prices" | null>(null);
  const [removing, setRemoving] = useState<Row | null>(null);
  const perLine = new Map(lines.map((l) => [l.id, l]));
  const ownIp = (r: Row) => !!L.oems.find((o) => o.id === r.oemId)?.isOwnIp;
  /** The groups the viewer may change on a row: the server's answer for a saved line, the OEM kind's for a new one */
  const can = (r: Row, f: LineField) => (r.id ? (perLine.get(r.id)?.editable ?? []) : ownIp(r) ? editable.ownIp : editable.thirdParty).includes(f);
  const canAdd = editable.thirdParty.includes("spec");
  const original = new Map(lines.map((l) => [l.id, toRow(l)]));
  const changed = (r: Row) => {
    const o = r.id ? original.get(r.id) : undefined;
    if (!o) return true;
    return [...SPEC_KEYS, "unitSalesPrice", "unitPurchaseCost", "salesMethodId"].some((k) => String(r[k as keyof Row] ?? "") !== String(o[k as keyof Row] ?? ""));
  };
  const live = rows.filter((r) => !r.deleted);
  const removed = rows.filter((r) => r.deleted);
  const changedRows = live.filter(changed);
  const dirty = changedRows.length > 0 || removed.length > 0;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(LINES_DIRTY_EVENT, { detail: dirty }));
    return () => { window.dispatchEvent(new CustomEvent(LINES_DIRTY_EVENT, { detail: false })); };
  }, [dirty]);

  const update = (k: string, patch: Partial<Row>) => { setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...patch } : r))); setErrors((e) => { const { [k]: _d, ...rest } = e; return rest; }); };
  const loadProducts = useCallback(async (q: string) => {
    const r = await api.get<{ rows: ProductRow[] }>(`/products?q=${encodeURIComponent(q)}`);
    return r.rows.map((p) => ({ value: p.id, label: p.name, hint: `${p.oem.name} · ${p.subBusinessUnit.name}`, product: p }) as ComboOption & { product: ProductRow });
  }, []);
  const pickProduct = (r: Row, id: string | null, option?: ComboOption) => {
    const p = (option as (ComboOption & { product?: ProductRow }) | undefined)?.product;
    update(r.key, {
      productId: id, productLabel: option?.label,
      ...(p ? { description: p.name, businessUnitId: p.businessUnitId, subBusinessUnitId: p.subBusinessUnitId, oemId: p.oemId, unit: p.unit, revenueModel: p.revenueModel, termMonths: p.defaultTermMonths ? String(p.defaultTermMonths) : "", unitPurchaseCost: p.oem.isOwnIp && p.standardCost ? p.standardCost : "", unitSalesPrice: can(r, "price") && !r.unitSalesPrice ? p.listPrice ?? "" : r.unitSalesPrice, salesMethodId: p.oem.isOwnIp ? null : r.salesMethodId } : {}),
    });
  };
  const addRow = () => setRows((rs) => [...rs, { ...emptyLine(), key: key() }]);
  const importLines = (xs: ExtractedLine[]) => setRows((rs) => [...rs, ...xs.map((x) => ({ ...emptyLine(), key: key(), productId: x.productId, productLabel: x.productLabel ?? undefined, description: x.description, businessUnitId: x.businessUnitId, subBusinessUnitId: x.subBusinessUnitId, oemId: x.oemId, quantity: x.quantity, unit: x.unit, revenueModel: x.revenueModel, termMonths: x.termMonths, unitPurchaseCost: x.unitPurchaseCost, issues: x.issues }))]);
  const importCosts = (costs: ExtractedCost[]) => {
    setRows((rs) => rs.map((r) => { const c = costs.find((x) => x.lineId === r.id); return c && can(r, "cost") ? { ...r, unitPurchaseCost: c.unitPurchaseCost } : r; }));
    toast.success(`${costs.length} cost${costs.length === 1 ? "" : "s"} filled from the quotes; check and save`);
  };
  const remove = (r: Row) => (r.id ? update(r.key, { deleted: true }) : setRows((rs) => rs.filter((x) => x.key !== r.key)));
  const cancel = () => { setRows(lines.map(toRow)); setErrors({}); };

  const save = async () => {
    const errs: Record<string, string> = {};
    for (const r of changedRows) {
      if (can(r, "spec")) {
        if (!r.description.trim()) errs[r.key] = "Describe what is sold.";
        else if (!r.businessUnitId || !r.subBusinessUnitId || !r.oemId) errs[r.key] = "Pick the business unit, Sub BU and OEM.";
        else if (!MONEY.test(r.quantity) || Number(r.quantity) <= 0) errs[r.key] = "Quantity must be more than zero.";
        else if (r.revenueModel === "ARR" && !(Number(r.termMonths) >= 1 && Number(r.termMonths) <= 120)) errs[r.key] = "A recurring line needs a term of 1 to 120 months.";
      }
      if (!errs[r.key] && r.unitPurchaseCost && !MONEY.test(r.unitPurchaseCost)) errs[r.key] = "The cost is an amount with at most two decimals.";
      if (!errs[r.key] && r.unitSalesPrice && !MONEY.test(r.unitSalesPrice)) errs[r.key] = "The price is an amount with at most two decimals.";
    }
    if (Object.keys(errs).length) return setErrors(errs);
    const upserts = changedRows.map((r) => lineUpsertBody(r, new Set<LineField>(r.id ? ((perLine.get(r.id)?.editable ?? []) as LineField[]) : ownIp(r) ? editable.ownIp : editable.thirdParty)));
    const deleteIds = removed.filter((r) => r.id).map((r) => r.id!);
    setPending(true);
    try {
      await api.patch(`/deals/${dealId}/lines`, { version, upserts, deleteIds });
      const costsChanged = changedRows.filter((r) => (original.get(r.id ?? "")?.unitPurchaseCost ?? "") !== r.unitPurchaseCost).length;
      const result: SaveResult = { saved: upserts.length + deleteIds.length, costsChanged, allCosted: live.length > 0 && live.every((r) => !!r.unitPurchaseCost) };
      if (!onSaved?.(result)) toast.success(deleteIds.length && !upserts.length ? `${deleteIds.length} line${deleteIds.length === 1 ? "" : "s"} removed` : "Lines saved");
      // The deal's version moves with the save and the parent keys the grid on it: the fresh lines remount it
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
      setPending(false);
    }
  };

  const name = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? "—";
  const subsFor = (bu: string | null) => L.subBusinessUnits.filter((s) => !bu || s.businessUnitId === bu);
  const derived = (r: Row) => deriveLine({ quantity: r.quantity, revenueModel: r.revenueModel, termMonths: r.termMonths ? Number(r.termMonths) : null, unitSalesPrice: r.unitSalesPrice, unitPurchaseCost: r.unitPurchaseCost });
  const totals = view.prices ? rollupDeal(live.map((r, i) => ({ ...derived(r), revenueModel: r.revenueModel, businessUnitId: r.businessUnitId ?? "", oemId: r.oemId ?? "", lineNo: i + 1, unitSalesPrice: r.unitSalesPrice }))) : null;
  const anyCost = live.some((r) => can(r, "cost"));
  const columns = view.prices ? 9 : 8;
  const muted = "text-xs text-muted-foreground";
  const th = "px-2 py-2 font-medium";

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4" aria-label="Lines">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-sm font-semibold">{title}</h2><p className="text-xs text-muted-foreground">{note}</p></div>
        <div className="flex gap-2">
          {canAdd && ai && <Button size="sm" variant="outline" onClick={() => setImporting("boq")}><FileUp /> Import from document</Button>}
          {view.vendorImport && anyCost && ai && <Button size="sm" variant="outline" onClick={() => setImporting("prices")}><FileUp /> Import vendor quotes</Button>}
          {canAdd && <Button size="sm" variant="outline" onClick={addRow}><Plus /> Add row</Button>}
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className={cn("w-full text-sm", view.prices ? "min-w-[1000px]" : "min-w-[860px]")} data-slot="lines-grid">
          <thead className="bg-background text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-7 px-2 py-2">#</th><th className={cn("min-w-40", th)}>Product / description</th><th className={cn("w-36", th)}>BU · Sub BU · OEM</th>
              <th className={cn("w-28 text-right", th)}>Qty · unit</th><th className={cn("w-36", th)}>Model · term</th>
              <th className={cn("w-28 whitespace-nowrap text-right", th)}>Unit cost</th>
              {view.prices ? <><th className={cn("w-32 whitespace-nowrap text-right", th)}>Unit price</th><th className={cn("w-28 text-right", th)}>Value · GM</th></> : <th className={cn("w-28 whitespace-nowrap text-right", th)}>Line cost</th>}
              <th className="w-9 px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {live.length === 0 && <tr><td colSpan={columns} className="px-3 py-6 text-center text-sm text-muted-foreground">{canAdd ? "No lines yet. Add a row, or import them from a document." : "Nothing has been added to this deal yet."}</td></tr>}
            {live.map((r, i) => {
              const spec = can(r, "spec");
              const cost = can(r, "cost");
              const price = view.prices && can(r, "price");
              const locked = !!r.productId;
              const d = derived(r);
              const gm = d.expectedGmPct !== null ? Number(d.expectedGmPct) : null;
              const n = i + 1;
              return (
                <tr key={r.key} className={cn("align-top", errors[r.key] && "bg-destructive/5")}>
                  <td className={cn("px-2 py-2", muted)}>{n}</td>
                  <td className="px-2 py-2">
                    <div className="flex flex-col gap-1">
                      {spec && <Combobox value={r.productId} onChange={(v, o) => pickProduct(r, v, o)} load={loadProducts} options={r.productId && r.productLabel ? [{ value: r.productId, label: r.productLabel }] : undefined} placeholder="Catalogue product" searchPlaceholder="Search products…" allowClear className="h-8 w-44" />}
                      {spec ? <Input value={r.description} onChange={(e) => update(r.key, { description: e.target.value })} placeholder="Description" aria-label={`Description for row ${n}`} className="h-8 w-44" /> : <><div className="font-medium">{r.description}</div><div className={muted}>{r.productLabel ? `Catalogue · ${r.productLabel}` : "Custom"}</div></>}
                      {(errors[r.key] || r.issues?.length) && <div className={cn("text-xs", errors[r.key] ? "text-destructive" : "text-warning")} role={errors[r.key] ? "alert" : undefined}>{errors[r.key] ?? r.issues!.join("; ")}</div>}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    {spec ? (
                      <div className="flex w-36 flex-col gap-1">
                        <OptionSelect value={r.businessUnitId} onChange={(v) => update(r.key, { businessUnitId: v, subBusinessUnitId: null })} options={L.businessUnits} disabled={locked} label={`Business unit for row ${n}`} placeholder="Business unit" />
                        <OptionSelect value={r.subBusinessUnitId} onChange={(v) => update(r.key, { subBusinessUnitId: v })} options={subsFor(r.businessUnitId)} disabled={locked} label={`Sub BU for row ${n}`} placeholder="Sub BU" />
                        <OptionSelect value={r.oemId} onChange={(v) => update(r.key, { oemId: v, unitPurchaseCost: "", salesMethodId: null })} options={L.oems} disabled={locked} label={`OEM for row ${n}`} placeholder="OEM" />
                      </div>
                    ) : <><div>{name(L.businessUnits, r.businessUnitId)} <span className={muted}>· {name(L.subBusinessUnits, r.subBusinessUnitId)}</span></div><div className={muted}>{name(L.oems, r.oemId)}</div></>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular">
                    {spec ? (
                      <div className="flex justify-end gap-1">
                        <Input inputMode="decimal" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })} aria-label={`Quantity for row ${n}`} className="h-8 w-12 px-1.5 text-right tabular" />
                        <Input value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })} aria-label={`Unit for row ${n}`} className="h-8 w-11 px-1.5" />
                      </div>
                    ) : <>{r.quantity} <span className={muted}>{r.unit}</span></>}
                  </td>
                  <td className="px-2 py-2">
                    {spec ? (
                      <div className="flex gap-1">
                        <div className="w-28"><OptionSelect value={r.revenueModel} onChange={(v) => update(r.key, { revenueModel: (v as "ONE_TIME" | "ARR") ?? "ONE_TIME", termMonths: v === "ARR" ? r.termMonths || "12" : "" })} options={[{ id: "ONE_TIME", name: "One-time" }, { id: "ARR", name: "Recurring" }]} label={`Model for row ${n}`} /></div>
                        {r.revenueModel === "ARR" && <Input inputMode="numeric" value={r.termMonths} onChange={(e) => update(r.key, { termMonths: e.target.value })} aria-label={`Term in months for row ${n}`} placeholder="mo" className="h-8 w-12 shrink-0 px-1.5 text-right tabular" />}
                      </div>
                    ) : <span className={muted}>{REVENUE_MODEL_LABEL[r.revenueModel]}{r.revenueModel === "ARR" ? ` · ${r.termMonths || 12} mo` : ""}</span>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular">{cost ? <Input inputMode="decimal" value={r.unitPurchaseCost} onChange={(e) => update(r.key, { unitPurchaseCost: e.target.value.trim() })} aria-label={`Cost for row ${n}`} placeholder="0.00" className="h-8 w-24 px-1.5 text-right tabular" /> : r.unitPurchaseCost ? inr(r.unitPurchaseCost, { precise: true }) : <span className="text-warning">No cost</span>}</td>
                  {view.prices ? (
                    <>
                      <td className="whitespace-nowrap px-2 py-2 text-right tabular">
                        {price ? (
                          <div className="flex flex-col items-end gap-1">
                            <Input inputMode="decimal" value={r.unitSalesPrice} onChange={(e) => update(r.key, { unitSalesPrice: e.target.value.trim() })} aria-label={`Price for row ${n}`} placeholder="0.00" className="h-8 w-28 px-1.5 text-right tabular" />
                            {!ownIp(r) && <OptionSelect value={r.salesMethodId} onChange={(v) => update(r.key, { salesMethodId: v })} options={L.salesMethods} none="Not set" placeholder="Method" label={`Sales method for row ${n}`} />}
                          </div>
                        ) : r.unitSalesPrice ? <><div>{inr(r.unitSalesPrice, { precise: true })}</div>{r.salesMethodId && <div className={muted}>{name(L.salesMethods, r.salesMethodId)}</div>}</> : <span className="text-warning">Not priced</span>}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right tabular">
                        <div className="font-medium">{d.lineValue === null ? <span className="text-muted-foreground">—</span> : inr(d.lineValue)}</div>
                        <div className={cn(muted, gm !== null && gm < 0 && "text-destructive")}>{gm === null ? "GM —" : `GM ${pct(gm, 1)}`}</div>
                      </td>
                    </>
                  ) : (
                    <td className="px-2 py-2 text-right tabular">{d.lineCost === null ? <span className="text-muted-foreground">—</span> : inr(d.lineCost)}</td>
                  )}
                  <td className="px-2 py-2">{(r.id ? can(r, "delete") : true) && <Button variant="ghost" size="icon-xs" aria-label={`Remove row ${n}`} className="text-destructive hover:text-destructive" onClick={() => (r.id ? setRemoving(r) : remove(r))}><Trash2 /></Button>}</td>
                </tr>
              );
            })}
          </tbody>
          {totals && live.length > 0 && (
            <tfoot className="border-t border-border bg-muted/40 text-sm">
              <tr>
                <td colSpan={5} className="px-2 py-2 text-xs text-muted-foreground">{live.length} line{live.length === 1 ? "" : "s"}{Number(totals.annualRecurringValue) > 0 ? ` · ARR ${inr(totals.annualRecurringValue)}` : ""}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular"><span className="text-xs text-muted-foreground">Cost </span><span className="font-medium">{inr(totals.totalCost)}</span></td>
                <td className="px-2 py-2" />
                <td className="whitespace-nowrap px-2 py-2 text-right tabular"><div><span className="text-xs text-muted-foreground">Value </span><span className="font-semibold">{inr(totals.dealValue)}</span></div><div className="text-xs text-muted-foreground">GM <span className="font-semibold text-foreground">{pct(totals.expectedGmPct, 1)}</span></div></td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {dirty && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-selected px-3 py-2 text-sm text-selected-foreground" role="status" data-slot="save-bar">
          <span>{changedRows.length > 0 && `${changedRows.length} row${changedRows.length === 1 ? "" : "s"} changed`}{changedRows.length > 0 && removed.length > 0 && " · "}{removed.length > 0 && `${removed.length} removed`}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={cancel} disabled={pending}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={pending}>Save</Button>
          </div>
        </div>
      )}
      {importing === "boq" && <ImportDialog dealId={dealId} kind="boq" onImportLines={importLines} onClose={() => setImporting(null)} />}
      {importing === "prices" && <ImportDialog dealId={dealId} kind="prices" onImportCosts={importCosts} onClose={() => setImporting(null)} />}
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title="Remove this line?" description="It goes when you save; Cancel brings it back until then." destructive confirmLabel="Remove" onConfirm={() => { if (removing) remove(removing); setRemoving(null); }} />
    </section>
  );
}
