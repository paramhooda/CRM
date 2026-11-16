import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ArrowRight, BadgeCheck, CalendarClock, CalendarDays, Crosshair, Footprints, Inbox, ListTodo, Target, Trophy, TriangleAlert } from "lucide-react";
import { requireActor } from "@/server/auth/actor";
import { homeMetrics, myActions, type HomeWindow } from "@/server/services/metrics";
import { homeTargets } from "@/server/services/targets";
import { salesPeopleFor } from "@/server/services/people";
import { getSetting } from "@/server/services/settings";
import { dealListQuery } from "@/contracts/deals";
import { PageHero, HeroControl } from "@/components/crm/hero";
import { Segmented } from "@/components/crm/segmented";
import { SectionLabel } from "@/components/crm/section-label";
import { StatTile } from "@/components/crm/stat-tile";
import { FilterBar } from "@/components/crm/filter-bar";
import { DealFilters } from "@/components/crm/deal-filters";
import { BarChartCard, DonutCard, FlowCard, ChartCard, GaugeCard } from "@/components/crm/charts";
import { MetricStrip } from "@/components/crm/metric-row";
import { ArrowLink } from "@/components/crm/link-arrow";
import { StagePill, BU_SOLID } from "@/components/crm/pills";
import { Money } from "@/components/crm/money";
import { RecordCode } from "@/components/crm/code";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HeatCard, AgeingCard, LoadCard } from "./cards";
import { inr, lakh } from "@/domain/money";
import { fiscalYearOf } from "@/domain/fiscal";
import { relativeDays } from "@/lib/format";
import { queryString, type Query } from "@/lib/url-state";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Home" };

const windowSchema = z.enum(["30", "90", "fy"]);
const WINDOW_LABEL: Record<HomeWindow, string> = { "30": "last 30 days", "90": "last 90 days", fy: "this financial year" };

function greeting(now: Date) {
  const h = new Date(now.getTime() + 330 * 60_000).getUTCHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
const longDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * The sales home: the numbers, then the charts, and at the very end the two lists that need a person's eye. Every
 * tile, bar, slice, cell and number opens the filtered list behind it; what needs *you* lives on its own page.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requireActor();
  if (actor.role === "PRESALES" || actor.role === "PURCHASE") redirect("/needs-you");
  const q = await searchParams;
  const parsed = dealListQuery.safeParse(q);
  const filters = parsed.success ? parsed.data : {};
  const win = windowSchema.safeParse(q.days);
  const window: HomeWindow = win.success ? win.data : "30";
  const fiscalYear = fiscalYearOf(new Date());
  const [m, owners, alerts, actions, targets] = await Promise.all([homeMetrics(actor, filters, window), salesPeopleFor(actor), getSetting("alerts"), myActions(actor), homeTargets(actor, fiscalYear)]);
  const now = new Date();
  // Every link below keeps the page's own filters (BU, owner, period) so the list shows the same slice
  const dealsHref = (patch: Record<string, string | null>) => `/deals${queryString(q, { open: "true", days: null, ...patch })}`;
  const attentionHref = (patch: Record<string, string | null>) => `/deals${queryString(q, { open: null, days: null, ...patch })}`;
  const here = (patch: Record<string, string | null>) => `/home${queryString(q, patch)}`;
  const firstName = actor.fullName.split(" ")[0];
  const windowNote = `${longDay(m.window.from)} – ${longDay(m.window.to)}`;
  const manager = actor.role !== "SALES" && owners.length > 1;
  const BU_COLOUR = (token: string) => BU_SOLID[token] ?? "var(--primary)";
  const gmAmber = (pct: number | null) => pct !== null && alerts.gmAmberBelowPct !== null && pct < alerts.gmAmberBelowPct;

  return (
    <>
      <PageHero
        eyebrow={<><CalendarDays className="size-4" />{now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}</>}
        title={`${greeting(now)}, ${firstName}`}
        description={`Your pipeline and your team's deals · ${m.period.fy} · ${m.period.quarterLabel}`}
        controls={
          <>
            <HeroControl label="Period">
              <Segmented options={[{ value: "30", label: "30 days", href: here({ days: null }) }, { value: "90", label: "90 days", href: here({ days: "90" }) }, { value: "fy", label: m.period.fy, href: here({ days: "fy" }) }]} value={window} aria-label="Period" />
            </HeroControl>
            {manager && (
              <HeroControl label="Scope">
                <FilterBar className="mb-0" filters={[{ key: "owner", label: "Sales person", allLabel: "Whole team", options: owners.map((o) => ({ value: o.id, label: o.fullName })), width: "w-56" }]} />
              </HeroControl>
            )}
          </>
        }
      />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Showing <span className="font-medium text-foreground">{filters.owner ? owners.find((o) => o.id === filters.owner)?.fullName ?? "one person" : manager ? "whole team" : "your deals"} · {WINDOW_LABEL[window]} ({windowNote})</span></p>
        {actions.count > 0 && (
          <Link href="/needs-you" className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-sm font-medium shadow-card transition-colors hover:border-border-strong" data-slot="needs-you-link">
            <ListTodo className="size-4 text-destructive" /> {actions.count} deal{actions.count === 1 ? "" : "s"} need{actions.count === 1 ? "s" : ""} you <ArrowRight className="size-4 text-muted-foreground" />
          </Link>
        )}
      </div>

      <SectionLabel note={`Open now, and the ${WINDOW_LABEL[window]} · every number opens its list`}>Sales</SectionLabel>
      <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label="Numbers">
        <StatTile label="Open pipeline" value={inr(m.kpis.openPipeline.value)} icon={Inbox} iconTone="blue" series={m.kpis.openPipeline.series} delta={{ pct: m.kpis.openPipeline.delta }} note={`${m.kpis.openPipeline.count} deals · ${m.kpis.openPipeline.opened} opened`} href={dealsHref({})} />
        <StatTile label={`Commit · ${m.period.quarter}`} value={inr(m.kpis.commitThisQuarter.value)} icon={Target} iconTone="green" tone={m.kpis.commitThisQuarter.target && m.kpis.commitThisQuarter.value >= m.kpis.commitThisQuarter.target ? "green" : "default"} series={m.kpis.commitThisQuarter.series} note={m.kpis.commitThisQuarter.target ? `of ${inr(m.kpis.commitThisQuarter.target)} target` : `${m.kpis.commitThisQuarter.count} deals`} href={dealsHref({ forecast: "COMMIT", period: "this-q" })} />
        <StatTile label={`Won · ${m.period.fy}`} value={inr(m.kpis.wonFytd.value)} icon={Trophy} iconTone="blue" series={m.kpis.wonFytd.series} delta={{ pct: m.kpis.wonFytd.delta }} note={`${m.kpis.wonFytd.count} won · win rate ${m.kpis.winRate.pct === null ? "—" : `${m.kpis.winRate.pct}%`}`} href={`/deals${queryString(q, { stage: "CLOSED_WON", period: "this-fy", days: null })}`} />
        <StatTile label="Past close date" value={m.kpis.pastClose.count} tone={m.kpis.pastClose.count ? "red" : "default"} icon={TriangleAlert} iconTone="red" series={m.kpis.pastClose.series} note={m.kpis.pastClose.count ? `${inr(m.kpis.pastClose.value)} to re-date or close` : "every open deal is in date"} href={attentionHref({ past_close: "true" })} />
        <StatTile label="Target attainment" value={targets.own?.totals.overallPct ? `${targets.own.totals.overallPct}%` : "—"} tone={targets.own?.totals.overallPct && Number(targets.own.totals.overallPct) >= 100 ? "green" : "default"} icon={Crosshair} iconTone="amber" note={targets.own ? `${lakh(targets.own.totals.actualTotal)} of ${lakh(targets.own.totals.targetTotal)} L GM · pay so far ${lakh(targets.own.totals.totalPayout)} L` : targets.canSet ? "no target card yet: set one up" : "no target card yet"} href={targets.own ? `/targets/${actor.id}?fy=${fiscalYear}` : "/targets"} />
      </section>

      <div className={cn("mb-6 grid gap-6", targets.team.length > 0 ? "xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]" : "xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]")} data-slot="targets-graphics">
        <GaugeCard
          title={`Target attainment · ${targets.fyLabel}`}
          description={targets.own ? (targets.own.actualSource === "ZOHO" ? "GM billed (Zoho Books) against your card; the band fills to 200%, with the accelerator marks" : targets.own.actualSource === "CRM" ? "GM against your card, estimated from closed-won deals until Zoho Books is synced" : targets.own.actualSource === "MANUAL" ? "GM against your card, as entered by your manager" : "Nothing billed against your card yet") : targets.canSet ? "No card for you this year; set cards up under Targets" : "Your manager has not set up your card for this year yet"}
          pct={targets.own?.totals.overallPct ? Number(targets.own.totals.overallPct) : null}
          centreLabel={targets.own ? `pay so far ${lakh(targets.own.totals.totalPayout)} L` : undefined}
          lines={(targets.own?.lines ?? []).map((l) => ({ key: l.id, label: l.label, pct: l.attainmentPct === null ? null : Number(l.attainmentPct), detail: `${l.actual === null ? "—" : lakh(l.actual)} / ${lakh(l.target)} L`, href: `/targets/${actor.id}?fy=${fiscalYear}` }))}
          action={<ArrowLink href={targets.own ? `/targets/${actor.id}?fy=${fiscalYear}` : "/targets"}>{targets.own ? "My card" : "Targets"}</ArrowLink>}
        />
        <DonutCard
          title="GM by line"
          description={targets.own ? "Where this year's GM has come from, against each line's target" : "Target card lines and the GM each has brought in"}
          data={(targets.own?.lines ?? []).filter((l) => l.actual !== null && Number(l.actual) > 0).map((l, i) => ({ key: l.id, label: l.label, value: Number(l.actual), colour: l.kind === "BU" ? ["var(--chart-1)", "var(--chart-3)", "var(--chart-6)", "var(--chart-7)", "var(--chart-5)"][i % 5] : l.kind === "TEAM" ? "var(--chart-2)" : "var(--chart-4)", href: `/targets/${actor.id}?fy=${fiscalYear}` }))}
          unit="money"
          centre={{ value: targets.own ? lakh(targets.own.totals.actualTotal) : "—", label: "₹ L GM so far" }}
          footer={targets.own ? <>Target <span className="font-medium text-foreground">{lakh(targets.own.totals.targetTotal)} L</span> · pool <span className="font-medium text-foreground">{lakh(targets.own.variablePool)} L</span>{Number(targets.own.totals.accelerator1) + Number(targets.own.totals.accelerator2) > 0 ? " · accelerators earned" : " · accelerators above 100%"}</> : undefined}
        />
        {targets.team.length > 0 && (
          <BarChartCard
            title="Team attainment"
            description={`Each member's GM against their card · ${targets.fyLabel}; a bar opens the card`}
            unit="pct"
            data={targets.team.map((t) => ({ key: t.userId, label: t.fullName, value: t.overallPct === null ? 0 : Math.max(0, Number(t.overallPct)), count: 1 }))}
            link={{ base: "/targets", suffix: `?fy=${fiscalYear}` }}
            footer={(() => { const tt = targets.team.reduce((a, t) => a + Number(t.targetTotal ?? 0), 0); const aa = targets.team.reduce((a, t) => a + Number(t.actualTotal ?? 0), 0); const noCard = targets.team.filter((t) => t.targetTotal === null).length; return <>Team <span className="font-medium text-foreground">{tt ? `${((aa / tt) * 100).toFixed(1)}%` : "—"}</span> · {lakh(aa)} of {lakh(tt)} L{noCard ? ` · ${noCard} without a card` : ""}</>; })()}
          />
        )}
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <FlowCard
          title="Deal flow"
          description={`Opened and won per day; a bar opens that day's deals · ${windowNote}`}
          views={[
            { key: "flow", label: "Flow", series: [{ key: "created", label: "Opened", colour: "var(--chart-1)" }, { key: "won", label: "Won", colour: "var(--chart-3)" }], data: m.flow },
            { key: "stages", label: "Stage moves", series: [{ key: "advanced", label: "Advanced", colour: "var(--chart-1)" }, { key: "setBack", label: "Set back or held", colour: "var(--chart-4)" }, { key: "closed", label: "Closed", colour: "var(--chart-3)" }], data: m.flow },
            { key: "value", label: "Value", unit: "money", series: [{ key: "createdValue", label: "Opened", colour: "var(--chart-1)" }, { key: "wonValue", label: "Won", colour: "var(--chart-3)" }], data: m.flow },
          ]}
          link={{ href: "/reviews", label: "Pipeline review" }}
          barHref={{ base: attentionHref({}), params: { created: "created_on", createdValue: "created_on", won: "won_on", wonValue: "won_on", advanced: "moved_on", setBack: "moved_on", closed: "moved_on" } }}
        />
        <DonutCard
          title={`Forecast · ${m.period.quarter}`}
          description="Open deals closing this quarter by forecast category; a slice opens the list"
          data={m.charts.byForecast.map((b, i) => ({ key: b.key, label: b.label, value: b.value, colour: ["var(--chart-mag-5)", "var(--chart-mag-3)", "var(--chart-mag-1)"][i], href: dealsHref({ forecast: b.key }) }))}
          unit="money"
          centre={{ value: inr(m.kpis.commitThisQuarter.value), label: "commit this quarter", tone: m.kpis.commitThisQuarter.target && m.kpis.commitThisQuarter.value >= m.kpis.commitThisQuarter.target ? "green" : "default" }}
          footer={m.kpis.commitThisQuarter.target ? <>Target: <span className="font-medium text-foreground">{inr(m.kpis.commitThisQuarter.target)}</span> · {m.kpis.commitThisQuarter.count} commit deals</> : `${m.kpis.commitThisQuarter.count} commit deals`}
        />
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <HeatCard week={m.heat.week} window={m.heat.window} weekCount={m.heat.weekCount} windowCount={m.heat.windowCount} from={longDay(m.window.from)} to={longDay(m.window.to)} today={m.window.to} hrefBase={attentionHref({})} />
        <DonutCard
          title="Open by business unit"
          description="Open line value by business unit; a slice opens the deals"
          action={<ArrowLink href={dealsHref({})}>All open</ArrowLink>}
          data={m.charts.byBusinessUnit.map((b) => ({ key: b.key, label: b.label, value: b.value, colour: BU_COLOUR(b.colourToken ?? ""), href: dealsHref({ bu: b.key }) }))}
          unit="money"
          centre={{ value: m.kpis.openPipeline.count, label: "open deals" }}
          footer={<>Past close date: <span className="font-medium text-foreground">{m.businessUnits.map((b) => `${b.pastClose} ${b.name}`).join(" · ") || "none"}</span></>}
        />
      </div>
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <AgeingCard all={m.ageing.all} pastClose={m.ageing.pastClose} open={m.kpis.openPipeline.count} overdue={m.kpis.pastClose.count} hrefBase={attentionHref({})} pastCloseHref={attentionHref({ past_close: "true" })} />
        <LoadCard byOwner={m.charts.byOwner} byBusinessUnit={m.charts.byBusinessUnit} dealsHref={dealsHref({})} />
        <ChartCard title="Price approvals" description={`In your scope: open now, and decided in the ${WINDOW_LABEL[window]}; a number opens the approvals`} action={<ArrowLink href="/approvals">My approvals</ArrowLink>}>
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: "Pending", value: m.approvalsWindow.pending, tone: m.approvalsWindow.pending ? "text-tint-amber-foreground" : "", href: "/approvals" },
              { label: "Approved", value: m.approvalsWindow.approved, tone: "text-tint-green-foreground", href: "/approvals?tab=decided" },
              { label: "Rejected", value: m.approvalsWindow.rejected, tone: m.approvalsWindow.rejected ? "text-tint-red-foreground" : "", href: "/approvals?tab=decided" },
            ].map((x) => (
              <Link key={x.label} href={x.href} className="rounded-lg hover:text-link">
                <div className="text-sm text-muted-foreground">{x.label}</div>
                <div className={cn("mt-1 text-3xl font-bold tracking-tight tabular", x.tone)}>{x.value}</div>
              </Link>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"><span className="inline-flex items-center gap-2"><BadgeCheck className="size-4 text-tint-green-foreground" />{m.todo.approvals ? `${m.todo.approvals} waiting on you` : "Nothing waiting on you"}</span><Link href="/reviews" className={cn("hover:text-link", gmAmber(m.kpis.avgGm.pct) && "font-medium text-tint-amber-foreground")}>Avg expected GM {m.kpis.avgGm.pct === null ? "—" : `${m.kpis.avgGm.pct}%`}{m.kpis.avgGm.delta !== null ? ` (${m.kpis.avgGm.delta > 0 ? "+" : ""}${m.kpis.avgGm.delta} pts)` : ""} on {m.kpis.avgGm.count} costed deals</Link></div>
        </ChartCard>
      </div>

      <ChartCard title="Stage performance" description={`Open deals in each stage, how long they have sat there, and what moved on ${windowNote}; a stage opens its deals`} action={<ArrowLink href="/reviews">Pipeline review</ArrowLink>} className="mb-8">
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-border bg-background text-left text-xs text-muted-foreground">
              <tr><th className="px-5 py-2.5 font-medium">Stage</th><th className="px-3 py-2.5 text-right font-medium">Open</th><th className="px-3 py-2.5 text-right font-medium">Value</th><th className="px-3 py-2.5 text-right font-medium">Median days in stage</th><th className="px-3 py-2.5 text-right font-medium">Moved on</th><th className="px-3 py-2.5 text-right font-medium">Won from here</th><th className="px-5 py-2.5 text-right font-medium">Lost or dropped</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {m.stagePerformance.map((r) => (
                <tr key={r.stage}>
                  <td className="px-5 py-3"><Link href={dealsHref({ stage: r.stage })}><StagePill stage={r.stage} dot /></Link></td>
                  <td className="px-3 py-3 text-right tabular"><Link href={dealsHref({ stage: r.stage })} className="hover:text-link">{r.open}</Link></td>
                  <td className="px-3 py-3 text-right tabular">{inr(r.value)}</td>
                  <td className="px-3 py-3 text-right tabular">{r.medianDays === null ? "—" : `${Math.round(r.medianDays)}d`}</td>
                  <td className="px-3 py-3 text-right tabular">{r.movedOn}</td>
                  <td className={cn("px-3 py-3 text-right tabular", r.wonFromHere && "font-medium text-tint-green-foreground")}>{r.wonFromHere}</td>
                  <td className={cn("px-5 py-3 text-right tabular", r.lostFromHere && "font-medium text-tint-red-foreground")}>{r.lostFromHere}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>

      <SectionLabel note="Accounts, contacts and leads in your scope · each number opens its list">Accounts</SectionLabel>
      <MetricStrip
        className="mb-8"
        metrics={[
          { label: "Active accounts", value: m.accounts.active, href: "/accounts" },
          { label: "With open deals", value: m.accounts.withOpenDeals, href: "/accounts?open=true" },
          { label: `New ${WINDOW_LABEL[window]}`, value: m.accounts.fresh, tone: m.accounts.fresh ? "green" : "default", href: `/accounts?since=${m.window.from}` },
          { label: "New leads", value: m.accounts.leadsNew, tone: m.accounts.leadsNew ? "blue" : "default", href: `/leads?since=${m.window.from}` },
          { label: "Leads converted", value: m.accounts.leadsConverted, tone: m.accounts.leadsConverted ? "green" : "default", href: `/leads?status=CONVERTED&since=${m.window.from}` },
          { label: "Contacts", value: m.accounts.contacts, href: "/contacts" },
        ]}
      />

      <SectionLabel note="Line value of open deals; filter by business unit, Sub BU or OEM; a bar opens the deals">Pipeline by</SectionLabel>
      <DealFilters owners={owners} period={true} search={false} />
      <div className="mb-8 grid gap-6 md:grid-cols-2">
        <BarChartCard title="By stage" description="Open deals" data={m.charts.byStage} colour="stage" link={{ base: dealsHref({}), param: "stage" }} />
        <BarChartCard title="By OEM" description="Top 10 by line value" data={m.charts.byOem} link={{ base: dealsHref({}), param: "oem" }} />
        <BarChartCard title="By Sub BU" description="Top 12 by line value" data={m.charts.bySubBusinessUnit} link={{ base: dealsHref({}), param: "sub_bu" }} />
        <BarChartCard title="By business unit" description="Line value by BU" data={m.charts.byBusinessUnit} colour="bu" link={{ base: dealsHref({}), param: "bu" }} />
      </div>

      {(m.todo.pastClose.length > 0 || m.todo.nextStep.length > 0) && (
        <>
          <SectionLabel note="The deals a person has to look at; the full lists are one click away">Worth a look</SectionLabel>
          <div className="grid gap-4 md:grid-cols-2">
            {m.todo.pastClose.length > 0 && (
              <Card className="rounded-2xl">
                <CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="flex items-center gap-2 text-[17px]"><CalendarClock className="size-5 text-tint-red-foreground" /> Close date passed ({m.todo.pastCloseCount})</CardTitle><ArrowLink href={attentionHref({ past_close: "true" })}>All</ArrowLink></CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {m.todo.pastClose.map((d) => (
                    <Link key={d.id} href={`/deals/${d.id}`} className="flex items-center gap-4 px-5 py-2.5 text-sm hover:bg-muted/50">
                      <RecordCode className="w-28 shrink-0">{d.code}</RecordCode>
                      <span className="min-w-0 flex-1 truncate">{d.name} <span className="text-muted-foreground">· {d.account}</span></span>
                      <Money value={d.dealValue} className="w-20 text-right font-medium" />
                      <span className="w-20 text-right text-xs font-medium text-tint-red-foreground">{relativeDays(d.expectedCloseDate)}</span>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
            {m.todo.nextStep.length > 0 && (
              <Card className="rounded-2xl">
                <CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="flex items-center gap-2 text-[17px]"><Footprints className="size-5 text-tint-amber-foreground" /> Next step missing or overdue ({m.todo.nextStepCount})</CardTitle><ArrowLink href={attentionHref({ next_step: "missing" })}>All</ArrowLink></CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {m.todo.nextStep.map((d) => (
                    <Link key={d.id} href={`/deals/${d.id}`} className="flex items-center gap-4 px-5 py-2.5 text-sm hover:bg-muted/50">
                      <RecordCode className="w-28 shrink-0">{d.code}</RecordCode>
                      <span className="min-w-0 flex-1 truncate">{d.name} <span className="text-muted-foreground">· {d.account}</span></span>
                      <span className="truncate text-xs text-muted-foreground">{d.nextStep ? `${d.nextStep} · ${relativeDays(d.nextStepDate)}` : "No next step"}</span>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        </>
      )}
    </>
  );
}
