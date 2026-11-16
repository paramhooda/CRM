"use client";
import { useState } from "react";
import { BarChartCard, ChartCard, type Bucket } from "@/components/crm/charts";
import { Heatmap } from "@/components/crm/heatmap";
import { Segmented } from "@/components/crm/segmented";
import { ArrowLink } from "@/components/crm/link-arrow";

const DAY_MS = 86_400_000;
/** The yyyy-mm-dd of the last seven days, indexed Monday-first like the heatmap's rows. */
function weekDays(today: string): string[] {
  const end = new Date(`${today}T00:00:00Z`);
  const out: string[] = Array(7).fill("");
  for (let i = 0; i < 7; i++) {
    const d = new Date(end.getTime() - i * DAY_MS);
    out[(d.getUTCDay() + 6) % 7] = d.toISOString().slice(0, 10);
  }
  return out;
}

/** Stage moves by weekday and hour: the last seven days (a cell opens that hour's deals), or the whole window as a pattern. */
export function HeatCard({ week, window, weekCount, windowCount, from, to, today, hrefBase }: { week: number[][]; window: number[][]; weekCount: number; windowCount: number; from: string; to: string; today: string; hrefBase: string }) {
  const [mode, setMode] = useState<"week" | "window">("week");
  const cells = mode === "week" ? week : window;
  const n = mode === "week" ? weekCount : windowCount;
  const days = weekDays(today);
  const join = hrefBase.includes("?") ? "&" : "?";
  return (
    <ChartCard title="When deals move" description={`${n} stage change${n === 1 ? "" : "s"} · ${mode === "week" ? "last 7 days; a cell opens that hour's deals" : `${from} – ${to}`} · Asia/Kolkata`} action={<Segmented size="sm" options={[{ value: "week", label: "Last 7 days" }, { value: "window", label: "Pattern" }]} value={mode} onChange={setMode} aria-label="Heatmap range" />}>
      <Heatmap cells={cells} hrefFor={mode === "week" ? (d, h) => `${hrefBase}${join}moved_on=${days[d]}&hour=${h}` : undefined} />
    </ChartCard>
  );
}

/** Open deals by days in their stage; all of them, or only those past their close date. A bar opens the deals. */
export function AgeingCard({ all, pastClose, open, overdue, hrefBase, pastCloseHref }: { all: Bucket[]; pastClose: Bucket[]; open: number; overdue: number; hrefBase: string; pastCloseHref: string }) {
  const [mode, setMode] = useState<"all" | "past">("all");
  return (
    <BarChartCard
      title="Backlog ageing"
      description={`${open} open · ${overdue} past close date · days in the current stage; a bar opens the deals`}
      data={(mode === "all" ? all : pastClose).map((b) => ({ ...b, value: b.count }))}
      unit="count"
      link={{ base: mode === "all" ? hrefBase : pastCloseHref, param: "age" }}
      controls={<><Segmented size="sm" options={[{ value: "all", label: "All open" }, { value: "past", label: "Past close" }]} value={mode} onChange={setMode} aria-label="Ageing scope" /><ArrowLink href={hrefBase}>All open</ArrowLink></>}
    />
  );
}

/** Open pipeline by the person or the business unit that carries it. */
export function LoadCard({ byOwner, byBusinessUnit, dealsHref }: { byOwner: Bucket[]; byBusinessUnit: Bucket[]; dealsHref: string }) {
  const [mode, setMode] = useState<"owner" | "bu">(byOwner.length ? "owner" : "bu");
  return (
    <BarChartCard
      title="Who carries the load"
      description="Open pipeline by sales person or business unit; a bar opens the deals"
      data={mode === "owner" ? byOwner : byBusinessUnit}
      colour={mode === "bu" ? "bu" : "primary"}
      link={{ base: dealsHref, param: mode === "owner" ? "owner" : "bu" }}
      controls={<>{byOwner.length > 0 && <Segmented size="sm" options={[{ value: "owner", label: "By sales person" }, { value: "bu", label: "By BU" }]} value={mode} onChange={setMode} aria-label="Load scope" />}<ArrowLink href={dealsHref}>All open</ArrowLink></>}
    />
  );
}
