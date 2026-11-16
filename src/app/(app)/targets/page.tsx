import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActor } from "@/server/auth/actor";
import { listCards } from "@/server/services/targets";
import { can } from "@/domain/permissions";
import { fiscalYearOf } from "@/domain/fiscal";
import { lakh } from "@/domain/money";
import { PageHeader } from "@/components/crm/page-header";
import { EmptyState } from "@/components/crm/states";
import { Button } from "@/components/ui/button";
import { FySelect, SourceNote } from "./fy-select";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Targets" };

/** One row per sales person in scope: the headline numbers of their variable-pay target card for the year. */
export default async function TargetsPage({ searchParams }: { searchParams: Promise<{ fy?: string }> }) {
  const actor = await requireActor();
  if (!can(actor.role, "targets.view")) redirect("/");
  const { fy } = await searchParams;
  const current = fiscalYearOf(new Date());
  const fiscalYear = fy && /^\d{4}$/.test(fy) ? Number(fy) : current;
  const list = await listCards(actor, fiscalYear);
  const canSet = can(actor.role, "targets.set");
  const tone = (pct: string | null) => (pct === null ? "text-muted-foreground" : Number(pct) >= 100 ? "text-tint-green-foreground" : Number(pct) >= 75 ? "text-foreground" : "text-tint-amber-foreground");
  return (
    <>
      <PageHeader title="Targets" description={`Variable-pay target cards for ${list.fyLabel} (April to March): GM targets per business unit, the team's performance for leaders, and what each person has earned so far. Amounts in ₹ lakh.`} actions={<FySelect fiscalYear={fiscalYear} years={[current - 1, current, current + 1]} />} />
      {list.rows.length === 0 ? (
        <EmptyState title="No sales people in your team" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-slot="targets-list">
              <thead className="border-b border-border bg-background text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Sales person</th>
                  <th className="px-3 py-2.5 font-medium">Reports to</th>
                  <th className="px-3 py-2.5 text-right font-medium">Variable pool</th>
                  <th className="px-3 py-2.5 text-right font-medium">GM target</th>
                  <th className="px-3 py-2.5 text-right font-medium">GM actual</th>
                  <th className="px-3 py-2.5 text-right font-medium">Attainment</th>
                  <th className="px-3 py-2.5 text-right font-medium">Payout so far</th>
                  <th className="px-3 py-2.5 font-medium">Actuals</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {list.rows.map((r) => (
                  <tr key={r.userId} className="hover:bg-muted/40">
                    <td className="whitespace-nowrap px-5 py-3"><Link href={`/targets/${r.userId}?fy=${fiscalYear}`} className="font-medium hover:text-link">{r.fullName}</Link>{r.isLeader && <span className="ml-2 rounded-md bg-tint-blue px-1.5 py-0.5 text-[11px] font-medium text-tint-blue-foreground">Team lead</span>}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{r.manager ?? "—"}</td>
                    <td className="px-3 py-3 text-right tabular">{r.card ? lakh(r.card.variablePool) : "—"}</td>
                    <td className="px-3 py-3 text-right tabular">{r.card ? lakh(r.card.targetTotal) : "—"}</td>
                    <td className="px-3 py-3 text-right tabular">{r.card ? lakh(r.card.actualTotal) : "—"}</td>
                    <td className={cn("px-3 py-3 text-right font-medium tabular", tone(r.card?.overallPct ?? null))}>{r.card?.overallPct !== null && r.card ? `${r.card.overallPct}%` : "—"}</td>
                    <td className="px-3 py-3 text-right font-semibold tabular">{r.card ? lakh(r.card.totalPayout) : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">{r.card ? <SourceNote source={r.card.actualSource} short /> : "No card yet"}</td>
                    <td className="px-5 py-3 text-right"><Button asChild size="sm" variant={r.card ? "outline" : "default"}><Link href={`/targets/${r.userId}?fy=${fiscalYear}`}>{r.card ? "Open" : canSet ? "Set up card" : "Open"}</Link></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
