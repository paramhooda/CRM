"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { OptionSelect } from "@/components/crm/form";
import { useLookups } from "@/components/crm/providers";
import { api, errorMessage } from "@/client/api";
import { computeCard, type TargetLineKind } from "@/domain/variable-pay";
import { fromLakh, lakh } from "@/domain/money";
import { DEFAULT_LABELS } from "@/contracts/targets";
import type { TargetCardView } from "@/server/services/targets";
import { SourceNote } from "../fy-select";
import { cn } from "@/lib/utils";

type Row = { key: string; kind: TargetLineKind; businessUnitId: string | null; label: string; target: string; weight: string; manualActual: string; /** The actual the server worked out (billings or CRM estimate), in rupees */ serverActual: string | null };
let seq = 0;
const key = () => `r${++seq}`;
const toL = (rupees: string | null) => (rupees === null || rupees === "" ? "" : lakh(rupees).replace(/,/g, ""));

/**
 * The target card as the owner's sheet: PLAN (GM target per row, its share of the pool), ACTUALS (GM actual,
 * attainment, pay earned), TOTAL, then the VARIABLE PAYOUT block. Managers edit, reps read. Amounts in ₹ lakh.
 */
export function TargetCardEditor({ userId, fiscalYear, initial, isLeader, canSet }: { userId: string; fiscalYear: number; initial: TargetCardView | null; isLeader: boolean; canSet: boolean }) {
  const L = useLookups();
  const router = useRouter();
  const [pool, setPool] = useState(initial ? toL(initial.variablePool) : "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    initial
      ? initial.lines.map((l) => ({ key: key(), kind: l.kind, businessUnitId: l.businessUnitId, label: l.kind === "BU" ? "" : l.label, target: toL(l.target), weight: l.weightInput ? String(Number(l.weightInput)) : "", manualActual: toL(l.manualActual), serverActual: l.manualActual === null ? l.actual : null }))
      : L.businessUnits.map((b) => ({ key: key(), kind: "BU" as const, businessUnitId: b.id, label: "", target: "", weight: "", manualActual: "", serverActual: null })),
  );
  const [pending, setPending] = useState(false);
  const buName = (id: string | null) => L.businessUnits.find((b) => b.id === id)?.name ?? "Business unit";
  const result = useMemo(
    () =>
      computeCard({
        pool: fromLakh(pool || "0") ?? "0",
        lines: rows.map((r) => ({ kind: r.kind, label: r.kind === "BU" ? buName(r.businessUnitId) : r.label || DEFAULT_LABELS[r.kind], target: fromLakh(r.target || "0") ?? "0", weightPct: r.weight.trim() ? r.weight : null, actual: r.manualActual.trim() ? fromLakh(r.manualActual) : r.serverActual })),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, rows, L.businessUnits],
  );
  const update = (k: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...patch } : r)));
  const add = (kind: TargetLineKind) => setRows((rs) => [...rs, { key: key(), kind, businessUnitId: kind === "BU" ? L.businessUnits.find((b) => !rs.some((r) => r.businessUnitId === b.id))?.id ?? null : null, label: kind === "BU" ? "" : DEFAULT_LABELS[kind], target: "", weight: "", manualActual: "", serverActual: null }]);
  const save = async () => {
    const poolR = fromLakh(pool);
    if (poolR === null) return toast.error("Enter the variable pool in ₹ lakh, e.g. 20.");
    const lines = [];
    for (const r of rows) {
      const target = fromLakh(r.target || "0");
      if (target === null) return toast.error(`${r.kind === "BU" ? buName(r.businessUnitId) : r.label}: the GM target must be a number of lakh.`);
      if (r.kind === "BU" && !r.businessUnitId) return toast.error("Pick the business unit on every BU row.");
      if (r.weight.trim() && !/^-?\d+(\.\d{1,2})?$/.test(r.weight.trim())) return toast.error("Weights are percentages, e.g. 20.");
      const manual = r.manualActual.trim() ? fromLakh(r.manualActual) : null;
      if (r.manualActual.trim() && manual === null) return toast.error("Actuals are a number of lakh.");
      lines.push({ kind: r.kind, businessUnitId: r.businessUnitId, label: r.kind === "BU" ? null : r.label || DEFAULT_LABELS[r.kind], gmTarget: target, weightPct: r.weight.trim() || null, manualActual: manual });
    }
    setPending(true);
    try {
      await api.put(`/targets/${userId}?fiscal_year=${fiscalYear}`, { variablePool: poolR, notes: notes || null, lines });
      toast.success("Target card saved");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  };
  const num = "h-9 w-28 text-right tabular";
  const cell = "px-3 py-2";
  const tone = (pct: string | null) => (pct === null ? "text-muted-foreground" : Number(pct) >= 100 ? "text-tint-green-foreground" : Number(pct) < 0 ? "text-tint-red-foreground" : "text-tint-green-foreground");
  if (!initial && !canSet) return <div className="rounded-2xl border border-border bg-card px-5 py-6 text-sm text-muted-foreground shadow-card">No target card for this year yet; your manager sets it up.</div>;
  return (
    <div className="flex flex-col gap-6" data-slot="target-card">
      <div className="grid gap-4 rounded-2xl border border-border bg-card p-5 shadow-card md:grid-cols-[auto_1fr] md:items-center">
        <div className="flex items-center gap-3">
          <label htmlFor="pool" className="text-sm font-medium text-muted-foreground">Variable pool (₹ L)</label>
          {canSet ? <Input id="pool" inputMode="decimal" value={pool} onChange={(e) => setPool(e.target.value)} className={cn(num, "bg-tint-amber/40")} placeholder="20.00" /> : <span className="text-lg font-semibold tabular">{lakh(fromLakh(pool || "0") ?? "0")}</span>}
        </div>
        <div className="text-xs text-muted-foreground"><SourceNote source={initial?.actualSource ?? "NONE"} lastSyncAt={initial?.lastSyncAt} /></div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs font-semibold uppercase tracking-wide">
                <th colSpan={5} className="bg-sidebar px-4 py-2 text-left text-sidebar-foreground">Plan</th>
                <th colSpan={3} className="bg-tint-green px-4 py-2 text-left text-tint-green-foreground">Actuals</th>
                {canSet && <th className="w-10" />}
              </tr>
              <tr className="border-b border-border bg-background text-left text-xs text-muted-foreground">
                <th className={cn(cell, "w-8")}>#</th>
                <th className={cn(cell, "min-w-56 font-medium")}>Vertical</th>
                <th className={cn(cell, "text-right font-medium")}>GM target (₹L)</th>
                <th className={cn(cell, "text-right font-medium")}>Weight</th>
                <th className={cn(cell, "text-right font-medium")}>Row pool (₹L)</th>
                <th className={cn(cell, "text-right font-medium")}>GM actual (₹L)</th>
                <th className={cn(cell, "text-right font-medium")}>Attainment</th>
                <th className={cn(cell, "text-right font-medium")}>Var earned (₹L)</th>
                {canSet && <th />}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r, i) => {
                const c = result.lines[i]!;
                const manualOnly = r.kind === "OTHER";
                return (
                  <tr key={r.key} className={cn(r.kind !== "BU" && "italic")}>
                    <td className={cn(cell, "text-xs text-muted-foreground")}>{i + 1}</td>
                    <td className={cell}>
                      {r.kind === "BU" ? (
                        canSet ? <OptionSelect value={r.businessUnitId} onChange={(v) => update(r.key, { businessUnitId: v })} options={L.businessUnits} label={`Business unit for row ${i + 1}`} /> : <span className="not-italic">{buName(r.businessUnitId)}</span>
                      ) : canSet ? (
                        <Input value={r.label} onChange={(e) => update(r.key, { label: e.target.value })} aria-label={`Name for row ${i + 1}`} className="h-9" />
                      ) : (
                        r.label
                      )}
                    </td>
                    <td className={cn(cell, "text-right")}>{canSet ? <Input inputMode="decimal" value={r.target} onChange={(e) => update(r.key, { target: e.target.value })} aria-label={`GM target for row ${i + 1}`} className={cn(num, "ml-auto bg-tint-amber/40")} placeholder="0.00" /> : <span className="tabular">{lakh(c.target)}</span>}</td>
                    <td className={cn(cell, "text-right")}>
                      {canSet ? (
                        <Input inputMode="decimal" value={r.weight} onChange={(e) => update(r.key, { weight: e.target.value })} aria-label={`Weight for row ${i + 1}`} className={cn("ml-auto h-9 w-20 text-right tabular", r.weight.trim() ? "bg-tint-amber/40" : "")} placeholder={`${c.weightPct}%`} title="Leave blank to follow the target's share of the total" />
                      ) : (
                        <span className="tabular">{c.weightPct}%</span>
                      )}
                    </td>
                    <td className={cn(cell, "text-right font-medium tabular text-tint-green-foreground")}>{lakh(c.rowPool)}</td>
                    <td className={cn(cell, "text-right")}>
                      {canSet ? (
                        <Input inputMode="decimal" value={r.manualActual} onChange={(e) => update(r.key, { manualActual: e.target.value })} aria-label={`GM actual for row ${i + 1}`} className={cn(num, "ml-auto bg-tint-amber/40")} placeholder={manualOnly ? "0.00" : r.serverActual !== null ? toL(r.serverActual) : r.kind === "TEAM" ? "team" : "—"} title={manualOnly ? "Entered by hand" : "Leave blank to use the synced or estimated figure"} />
                      ) : (
                        <span className="tabular">{c.actual === null ? "—" : lakh(c.actual)}</span>
                      )}
                    </td>
                    <td className={cn(cell, "text-right font-medium tabular", tone(c.attainmentPct))}>{c.attainmentPct === null ? "—" : `${c.attainmentPct}%`}</td>
                    <td className={cn(cell, "text-right font-medium tabular text-tint-green-foreground")}>{lakh(c.earned)}</td>
                    {canSet && <td className="px-2 text-right"><Button variant="ghost" size="icon-xs" aria-label={`Remove row ${i + 1}`} className="text-destructive hover:text-destructive" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 /></Button></td>}
                  </tr>
                );
              })}
              <tr className="bg-muted/40 font-semibold">
                <td className={cn(cell, "text-xs text-muted-foreground")}>{rows.length + 1}</td>
                <td className={cell}>TOTAL</td>
                <td className={cn(cell, "text-right tabular")}>{lakh(result.targetTotal)}</td>
                <td className={cn(cell, "text-right tabular", !result.weightsOk && "text-destructive")}>{result.weightTotal}%</td>
                <td className={cn(cell, "text-right tabular")}>{lakh(result.pool)}</td>
                <td className={cn(cell, "text-right tabular")}>{lakh(result.actualTotal)}</td>
                <td className={cn(cell, "text-right tabular")}>{result.overallPct === null ? "—" : `${result.overallPct}%`}</td>
                <td className={cn(cell, "text-right tabular")}>{lakh(result.basePayout)}</td>
                {canSet && <td />}
              </tr>
            </tbody>
          </table>
        </div>
        {canSet && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => add("BU")} disabled={rows.filter((r) => r.kind === "BU").length >= L.businessUnits.length}><Plus /> Business unit</Button>
              {isLeader && !rows.some((r) => r.kind === "TEAM") && <Button size="sm" variant="outline" onClick={() => add("TEAM")}><Plus /> Team performance</Button>}
              <Button size="sm" variant="outline" onClick={() => add("OTHER")}><Plus /> Other / strategic</Button>
            </div>
            <span className="text-xs text-muted-foreground">{result.weightsOk ? "Weights follow each row's share of the total target unless you type one." : `Weights add up to ${result.weightTotal}%, not 100%.`}</span>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card" data-slot="payout">
          <div className="bg-sidebar px-4 py-2 text-xs font-semibold uppercase tracking-wide text-sidebar-foreground">Variable payout</div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-border">
              {[
                ["Overall attainment", result.overallPct === null ? "—" : `${result.overallPct}%`],
                ["Base payout (₹L)", lakh(result.basePayout)],
                ["Accelerator 1 (100%–150% @ 1.25x)", lakh(result.accelerator1)],
                ["Accelerator 2 (150%+ @ 1.5x)", lakh(result.accelerator2)],
              ].map(([k, v]) => (
                <tr key={k}><td className="px-4 py-2.5">{k}</td><td className="px-4 py-2.5 text-right font-medium tabular text-tint-green-foreground">{v}</td></tr>
              ))}
              <tr className="bg-tint-green/40 text-base font-bold"><td className="px-4 py-3">TOTAL VARIABLE PAYOUT (₹L)</td><td className="px-4 py-3 text-right tabular" data-slot="total-payout">{lakh(result.totalPayout)}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-card">
          <label htmlFor="notes" className="text-sm font-medium">Notes on the plan</label>
          {canSet ? <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={5} placeholder="What the plan rewards, exclusions, when it is paid." /> : <p className="text-sm text-muted-foreground">{notes || "—"}</p>}
          {canSet && <div className="mt-auto flex justify-end"><Button onClick={save} disabled={pending}>{initial ? "Save card" : "Create card"}</Button></div>}
        </div>
      </div>
    </div>
  );
}
