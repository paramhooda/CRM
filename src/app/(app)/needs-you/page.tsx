import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CheckSquare, CirclePlay, Footprints, Hourglass, Inbox } from "lucide-react";
import { requireActor } from "@/server/auth/actor";
import { homeMetrics, myActions, myWork, type MyAction } from "@/server/services/metrics";
import { PageHeader } from "@/components/crm/page-header";
import { SectionLabel } from "@/components/crm/section-label";
import { StatTile } from "@/components/crm/stat-tile";
import { StagePill, StatusPill } from "@/components/crm/pills";
import { EmptyState } from "@/components/crm/states";
import { ArrowLink } from "@/components/crm/link-arrow";
import { Money } from "@/components/crm/money";
import { RecordCode } from "@/components/crm/code";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtDate, relativeDays } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Needs you" };

/** One row per deal: what the person has to do on it, when it is due, and the way in. */
function ActionRows({ rows, slot, showOwner }: { rows: MyAction[]; slot: string; showOwner: boolean }) {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-card" data-slot={slot}>
      {rows.map((a) => (
        <div key={a.id} className={cn("flex flex-wrap items-center gap-3 px-5 py-3", a.overdue && "bg-destructive/5")}>
          <div className="min-w-0 flex-1">
            <Link href={`/deals/${a.id}`} className="font-medium hover:text-link">{a.name}</Link>
            <div className="text-xs text-muted-foreground"><RecordCode>{a.code}</RecordCode> · {a.account}{showOwner ? ` · ${a.owner}` : ""}</div>
            <div className="mt-0.5 text-sm" data-slot={`${slot}-step`}>{a.step}</div>
          </div>
          <StagePill stage={a.stage} dot />
          {a.due && <span className={cn("w-32 text-right text-xs", a.overdue ? "font-medium text-destructive" : "text-muted-foreground")}>{a.overdue ? "Was due" : "Due"} {fmtDate(a.due)}</span>}
          <Link href={`/deals/${a.id}`} className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary-hover">Open</Link>
        </div>
      ))}
    </div>
  );
}

/**
 * Everything waiting on the signed-in person, in one place, reached from the sidebar and the top bar. Sales roles:
 * the deals whose current step is theirs, then what else is worth a look; managers also see what waits on their
 * team. Presales and purchase: their request queue, overdue first.
 */
export default async function NeedsYouPage() {
  const actor = await requireActor();
  if (actor.role === "PRESALES" || actor.role === "PURCHASE") return <SupportQueue />;
  const [actions, m] = await Promise.all([myActions(actor), homeMetrics(actor, {}, "30")]);
  const manager = actor.role !== "SALES";
  const todoCount = m.todo.approvals + m.todo.pastCloseCount + m.todo.nextStepCount + m.todo.overdueRequests.length;
  return (
    <>
      <PageHeader title="Needs you" description="The deals whose next step is yours, overdue first, and what else is worth a look." />
      <SectionLabel note={actions.count ? `${actions.count} deal${actions.count === 1 ? "" : "s"} waiting on you` : "Nothing waiting on you"}>Your next steps</SectionLabel>
      {actions.rows.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card px-5 py-4 text-sm text-muted-foreground shadow-card">Every deal of yours is with someone else or up to date.</div>
      ) : (
        <ActionRows rows={actions.rows} slot="needs-you" showOwner={false} />
      )}
      {actions.count > actions.rows.length && <p className="mt-2 text-xs text-muted-foreground">And {actions.count - actions.rows.length} more.</p>}

      {manager && (
        <>
          <SectionLabel className="mt-8" note={actions.team ? `${actions.team} deal${actions.team === 1 ? "" : "s"} waiting on a sales person in your team` : "Nothing waiting on your team"}>Waiting on your team</SectionLabel>
          {actions.teamRows.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card px-5 py-4 text-sm text-muted-foreground shadow-card">Your team&apos;s deals are with presales, purchase or an approver, or up to date.</div>
          ) : (
            <ActionRows rows={actions.teamRows} slot="team" showOwner />
          )}
        </>
      )}

      <SectionLabel className="mt-8" note={todoCount ? `${todoCount} item${todoCount === 1 ? "" : "s"}` : "Dates and next steps are in order"}>Also worth a look</SectionLabel>
      {todoCount === 0 ? (
        <EmptyState title="Nothing else" description="Close dates and next steps are up to date." className="py-8" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {m.todo.approvals > 0 && (
            <Link href="/approvals" className="flex items-center gap-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-card transition-colors hover:border-border-strong">
              <span className="flex size-10 items-center justify-center rounded-lg bg-tint-blue text-tint-blue-foreground"><CheckSquare className="size-5" /></span>
              <div className="flex-1 text-[15px]"><span className="font-semibold">{m.todo.approvals} price approval{m.todo.approvals > 1 ? "s" : ""}</span> waiting on you</div>
            </Link>
          )}
          {m.todo.overdueRequests.map((r) => (
            <Link key={r.id} href={`/deals/${r.deal.id}`} className="flex items-center gap-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-card transition-colors hover:border-border-strong">
              <span className="flex size-10 items-center justify-center rounded-lg bg-tint-amber text-tint-amber-foreground"><Hourglass className="size-5" /></span>
              <div className="flex-1 text-[15px]"><RecordCode className="text-foreground">{r.deal.code}</RecordCode> · your request to {r.assignedTo} was due {fmtDate(r.dueDate)}</div>
            </Link>
          ))}
          {m.todo.pastClose.length > 0 && (
            <Card className="rounded-2xl md:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="flex items-center gap-2 text-[17px]"><CalendarClock className="size-5 text-tint-red-foreground" /> Close date passed ({m.todo.pastCloseCount})</CardTitle><ArrowLink href="/deals?past_close=true">All</ArrowLink></CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {m.todo.pastClose.map((d) => (
                  <Link key={d.id} href={`/deals/${d.id}`} className="flex items-center gap-4 px-5 py-2.5 text-sm hover:bg-muted/50">
                    <RecordCode className="w-28 shrink-0">{d.code}</RecordCode>
                    <span className="min-w-0 flex-1 truncate">{d.name} <span className="text-muted-foreground">· {d.account}</span></span>
                    <StagePill stage={d.stage as never} dot />
                    <Money value={d.dealValue} className="w-20 text-right font-medium" />
                    <span className="w-20 text-right text-xs font-medium text-tint-red-foreground">{relativeDays(d.expectedCloseDate)}</span>
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
          {m.todo.nextStep.length > 0 && (
            <Card className="rounded-2xl md:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="flex items-center gap-2 text-[17px]"><Footprints className="size-5 text-tint-amber-foreground" /> Next step missing or overdue ({m.todo.nextStepCount})</CardTitle><ArrowLink href="/deals?next_step=missing">All</ArrowLink></CardHeader>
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
      )}
    </>
  );
}

/** Presales and purchase: the requests on their plate, overdue first (the badge counts the same open deals). */
async function SupportQueue() {
  const actor = await requireActor();
  const w = await myWork(actor);
  const what = w.kind === "pricing" ? "pricing request" : "BOQ request";
  const open = w.open.filter((r) => r.dealOpen);
  const held = w.open.length - open.length;
  return (
    <>
      <PageHeader title="Needs you" description={w.kind === "pricing" ? "Deals waiting for your purchase prices, overdue first." : "Deals waiting for your BOQ, overdue first."} />
      <SectionLabel note="Requests assigned to you">Your queue</SectionLabel>
      <section className="grid gap-4 sm:grid-cols-3" aria-label="Counts">
        <StatTile label="Open" value={open.length} icon={Inbox} iconTone="blue" note={held ? `${what}s on your plate · ${held} on hold` : `${what}s on your plate`} />
        <StatTile label="Overdue" value={open.filter((r) => r.overdue).length} icon={Hourglass} iconTone="red" tone={open.some((r) => r.overdue) ? "red" : "default"} note={open.some((r) => r.overdue) ? "past the due date" : "nothing overdue"} />
        <StatTile label="Not started" value={open.filter((r) => r.status === "REQUESTED").length} icon={CirclePlay} iconTone="amber" tone={open.some((r) => r.status === "REQUESTED") ? "amber" : "default"} note="opening the deal starts it" />
      </section>
      <section className="mt-8" aria-label="Open requests">
        <SectionLabel>Open</SectionLabel>
        {w.open.length === 0 ? (
          <EmptyState title="Nothing open" description={`New ${what}s show here as soon as sales raises them.`} />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-card">
            {w.open.map((r) => (
              <div key={r.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", r.overdue && "bg-destructive/5")}>
                <div className="min-w-0 flex-1">
                  <Link href={`/deals/${r.deal.id}`} className="font-medium hover:text-link">{r.deal.name}</Link>
                  <div className="text-xs text-muted-foreground"><RecordCode>{r.deal.code}</RecordCode> · {r.deal.account.name} · {r.deal.owner.fullName} · {r.deal._count.lines} line{r.deal._count.lines === 1 ? "" : "s"}</div>
                  {"scope" in r && r.scope && <div className="mt-1 line-clamp-2 text-sm text-muted-foreground">{r.scope}</div>}
                  {"notes" in r && r.notes && <div className="mt-1 line-clamp-2 text-sm text-muted-foreground">{r.notes}</div>}
                  <div className="mt-1 text-sm font-medium" data-slot="todo">{r.todo}</div>
                </div>
                <StagePill stage={r.deal.stage} dot />
                <StatusPill status={r.overdue ? "OVERDUE" : r.status} dot />
                <span className={cn("w-28 text-right text-xs", r.overdue ? "font-medium text-destructive" : "text-muted-foreground")}>Due {fmtDate(r.dueDate)} · {relativeDays(r.dueDate)}</span>
                <Button asChild size="sm"><Link href={`/deals/${r.deal.id}`}>Open deal</Link></Button>
              </div>
            ))}
          </div>
        )}
      </section>
      {w.done.length > 0 && (
        <section className="mt-8" aria-label="Recently finished">
          <SectionLabel>Recently finished</SectionLabel>
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-card">
            {w.done.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                <Link href={`/deals/${r.deal.id}`} className="min-w-0 flex-1 truncate hover:text-link">{r.deal.name} <RecordCode>· {r.deal.code}</RecordCode></Link>
                <StatusPill status={r.status} />
                <span className="text-xs text-muted-foreground">{fmtDate(r.updatedAt)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
