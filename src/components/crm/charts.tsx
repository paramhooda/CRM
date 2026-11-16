"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "./states";
import { Segmented } from "./segmented";
import { ArrowLink } from "./link-arrow";
import { BU_SOLID, CHART_MAGNITUDE, CHART_SERIES } from "./pills";
import { inr } from "@/domain/money";
import { cn } from "@/lib/utils";

export type Bucket = { key: string; label: string; value: number; count: number; colourToken?: string };

/** Ordered buckets take one hue, light to dark: the earlier the stage (or the softer the forecast), the lighter. */
const ORDERED: Record<string, string> = {
  QUALIFIED: CHART_MAGNITUDE[0]!,
  BOQ: CHART_MAGNITUDE[1]!,
  PROPOSAL_SUBMITTED: CHART_MAGNITUDE[2]!,
  NEGOTIATION: CHART_MAGNITUDE[3]!,
  HOLD: "var(--muted-foreground)",
  PIPELINE: CHART_MAGNITUDE[0]!,
  UPSIDE: CHART_MAGNITUDE[2]!,
  COMMIT: CHART_MAGNITUDE[4]!,
};

/** Where a bar leads: a list filtered by `param=key`, or (without `param`) the page `base/key` plus `suffix`. Data only: it crosses from server to client. */
export type ChartLink = { base: string; param?: string; suffix?: string };

/** The card chrome every chart shares: bold title, grey description, optional controls row (segmented + link). */
export function ChartCard({ title, description, controls, action, children, className }: { title: ReactNode; description?: ReactNode; controls?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("rounded-2xl", className)}>
      <CardHeader className="pb-0">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="text-[17px]">{title}</CardTitle>
            {description && <CardDescription className="mt-1 text-sm">{description}</CardDescription>}
          </div>
          {action}
        </div>
        {controls && <div className="mt-3 flex flex-wrap items-center gap-3">{controls}</div>}
      </CardHeader>
      <CardContent className="pt-4">{children}</CardContent>
    </Card>
  );
}

/** A horizontal bar chart of amounts by bucket. Every bar links to the matching filtered list (`base` + `param=key`). */
export function BarChartCard({ title, description, data, link, colour = "primary", controls, action, unit = "money", footer }: { title: ReactNode; description?: ReactNode; data: Bucket[]; link?: ChartLink; colour?: "primary" | "bu" | "stage"; controls?: ReactNode; action?: ReactNode; unit?: "money" | "count" | "pct"; footer?: ReactNode }) {
  const router = useRouter();
  const rows = data.filter((d) => d.value > 0 || d.count > 0);
  const href = link ? (b: Bucket) => (link.param ? `${link.base}${link.base.includes("?") ? "&" : "?"}${link.param}=${encodeURIComponent(b.key)}` : `${link.base}/${encodeURIComponent(b.key)}${link.suffix ?? ""}`) : null;
  const config: ChartConfig = { value: { label: "Value" } };
  const fill = (b: Bucket) => (colour === "bu" && b.colourToken ? BU_SOLID[b.colourToken] ?? "var(--primary)" : colour === "stage" ? ORDERED[b.key] ?? "var(--primary)" : "var(--primary)");
  const fmt = (v: number) => (unit === "money" ? inr(v) : unit === "pct" ? `${v.toFixed(1)}%` : String(v));
  return (
    <ChartCard title={title} description={description} controls={controls} action={action}>
      {rows.length === 0 ? (
        <EmptyState title="Nothing in this view" className="py-8" />
      ) : (
        <ChartContainer config={config} className="aspect-auto w-full" style={{ height: Math.max(120, rows.length * 34) }}>
          <BarChart data={rows} layout="vertical" margin={{ left: 0, right: 84, top: 4, bottom: 4 }} barCategoryGap={8}>
            <XAxis type="number" hide domain={[0, unit === "pct" ? (d: number) => Math.max(100, d) : "dataMax"]} />
            <YAxis type="category" dataKey="label" width={130} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} interval={0} />
            <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent formatter={(v, _n, item) => <span className="tabular">{fmt(Number(v))}{unit === "pct" ? "" : ` · ${(item.payload as Bucket).count} deal${(item.payload as Bucket).count === 1 ? "" : "s"}`}</span>} hideLabel={false} />} />
            <Bar dataKey="value" radius={3} label={{ position: "right", fontSize: 11, fill: "var(--muted-foreground)", formatter: (v: unknown) => fmt(Number(v)) }} onClick={(d) => href && router.push(href(d as unknown as Bucket))} className={href ? "cursor-pointer" : undefined}>
              {rows.map((b) => (
                <Cell key={b.key} fill={unit === "pct" ? (b.value >= 100 ? "var(--chart-3)" : b.value < 50 ? "var(--chart-4)" : "var(--primary)") : fill(b)} />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      )}
      {footer && <div className="mt-4 border-t border-border pt-4 text-sm text-muted-foreground">{footer}</div>}
    </ChartCard>
  );
}

export type Series = { key: string; label: string; colour: string };
export type FlowView = { key: string; label: string; series: Series[]; data: Record<string, number | string>[]; unit?: "money" | "count" };

/** Two or three thin series per day with light gridlines and legend dots; a segmented control switches the view. */
/** Where a bar leads: `base` plus the query param named for the series clicked, set to the bar's day (yyyy-mm-dd). */
export type BarHref = { base: string; params: Record<string, string> };

export function FlowCard({ title, description, views, link, barHref }: { title: ReactNode; description?: ReactNode; views: FlowView[]; link?: { href: string; label: string }; barHref?: BarHref }) {
  const router = useRouter();
  const hrefFor = (day: string, seriesKey: string) => {
    const param = barHref?.params[seriesKey];
    return barHref && param ? `${barHref.base}${barHref.base.includes("?") ? "&" : "?"}${param}=${day}` : null;
  };
  const [key, setKey] = useState(views[0]?.key ?? "");
  const view = views.find((v) => v.key === key) ?? views[0]!;
  const config: ChartConfig = Object.fromEntries(view.series.map((s) => [s.key, { label: s.label, color: s.colour }]));
  const fmt = (v: number) => (view.unit === "money" ? inr(v) : String(v));
  const empty = view.data.every((d) => view.series.every((s) => !Number(d[s.key])));
  return (
    <ChartCard
      title={title}
      description={description}
      controls={
        <>
          {views.length > 1 && <Segmented size="sm" options={views.map((v) => ({ value: v.key, label: v.label }))} value={view.key} onChange={setKey} aria-label="Chart view" />}
          {link && <ArrowLink href={link.href}>{link.label}</ArrowLink>}
        </>
      }
    >
      {empty ? (
        <EmptyState title="Nothing in this window" className="py-8" />
      ) : (
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <BarChart data={view.data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} barGap={2} barCategoryGap="35%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} width={36} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} allowDecimals={false} tickFormatter={(v: number) => (view.unit === "money" ? inr(v) : String(v))} />
            <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent formatter={(v, name) => <span className="tabular">{config[String(name)]?.label}: {fmt(Number(v))}</span>} />} />
            {view.series.map((s) => (
              <Bar key={s.key} dataKey={s.key} fill={s.colour} radius={[2, 2, 0, 0]} maxBarSize={10} onClick={(d) => { const h = hrefFor(String((d as unknown as { day: string }).day), s.key); if (h) router.push(h); }} className={barHref ? "cursor-pointer" : undefined} />
            ))}
          </BarChart>
        </ChartContainer>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-sm">
        {view.series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: s.colour }} />{s.label}</span>
        ))}
      </div>
    </ChartCard>
  );
}

export type Slice = { key: string; label: string; value: number; colour?: string; href?: string };

/** A donut with a centre value and a legend table (name, count, share). */
export function DonutCard({ title, description, data, centre, footer, action, unit = "count", className }: { title: ReactNode; description?: ReactNode; data: Slice[]; centre: { value: ReactNode; label?: ReactNode; tone?: "default" | "red" | "green" }; footer?: ReactNode; action?: ReactNode; unit?: "count" | "money"; className?: string }) {
  const router = useRouter();
  const rows = data.map((d, i) => ({ ...d, colour: d.colour ?? CHART_SERIES[i % CHART_SERIES.length]! }));
  const total = rows.reduce((a, d) => a + d.value, 0);
  const config: ChartConfig = Object.fromEntries(rows.map((r) => [r.key, { label: r.label, color: r.colour }]));
  const fmt = (v: number) => (unit === "money" ? inr(v) : v.toLocaleString("en-IN"));
  return (
    <ChartCard title={title} description={description} action={action} className={className}>
      {total === 0 ? (
        <EmptyState title="Nothing in this view" className="py-8" />
      ) : (
        <div className="flex flex-wrap items-center gap-6">
          <div className="relative size-44 shrink-0">
            <ChartContainer config={config} className="aspect-auto size-44">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent nameKey="label" formatter={(v, _n, item) => <span className="tabular">{(item.payload as Slice).label}: {fmt(Number(v))}</span>} hideLabel />} />
                <Pie data={rows} dataKey="value" nameKey="label" innerRadius={58} outerRadius={86} paddingAngle={2} stroke="var(--card)" strokeWidth={2} isAnimationActive={false} onClick={(d) => (d as unknown as Slice).href && router.push((d as unknown as Slice).href!)}>
                  {rows.map((r) => <Cell key={r.key} fill={r.colour} className={r.href ? "cursor-pointer" : undefined} />)}
                </Pie>
              </PieChart>
            </ChartContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <div className={cn("text-2xl font-bold tracking-tight tabular", centre.tone === "red" && "text-tint-red-foreground", centre.tone === "green" && "text-tint-green-foreground")}>{centre.value}</div>
              {centre.label && <div className="max-w-24 text-xs leading-tight text-muted-foreground">{centre.label}</div>}
            </div>
          </div>
          <table className="min-w-0 flex-1 text-sm">
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="py-1.5 pr-3"><span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: r.colour }} />{r.href ? <a href={r.href} className="hover:text-link">{r.label}</a> : r.label}</span></td>
                  <td className="py-1.5 pr-3 text-right font-semibold tabular">{fmt(r.value)}</td>
                  <td className="py-1.5 text-right text-muted-foreground tabular">{total ? Math.round((r.value / total) * 100) : 0}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {footer && <div className="mt-4 border-t border-border pt-4 text-sm text-muted-foreground">{footer}</div>}
    </ChartCard>
  );
}

export type MeterLine = { key: string; label: string; /** Attainment in percent; null without a target or an actual */ pct: number | null; detail: ReactNode; href?: string };

/**
 * Attainment as a half-donut meter: the band fills to the attainment (capped at 200%), with ticks at 100% and at the
 * accelerator thresholds, the figure in the centre, and one slim bar per line underneath.
 */
export function GaugeCard({ title, description, pct, centreLabel, lines, marks = [100, 150], action, footer, className }: { title: ReactNode; description?: ReactNode; pct: number | null; centreLabel?: ReactNode; lines: MeterLine[]; marks?: number[]; action?: ReactNode; footer?: ReactNode; className?: string }) {
  const MAX = 200;
  const filled = pct === null ? 0 : Math.max(0, Math.min(pct, MAX));
  const tone = pct === null ? "var(--muted-foreground)" : pct >= 100 ? "var(--chart-3)" : pct >= 50 ? "var(--primary)" : "var(--chart-4)";
  const data = [{ key: "filled", value: filled, colour: tone }, { key: "rest", value: MAX - filled, colour: "var(--muted)" }];
  const config: ChartConfig = { filled: { label: "Attainment", color: tone }, rest: { label: "To go", color: "var(--muted)" } };
  // a mark at p% sits at the angle 180° − p/MAX × 180°, on a 92px radius from the centre of a 192px-wide half-donut
  const mark = (p: number) => {
    const a = Math.PI - (p / MAX) * Math.PI;
    return { left: `${50 + 50 * Math.cos(a) * (92 / 96)}%`, top: `${100 - (92 / 96) * 100 * Math.sin(a)}%` };
  };
  return (
    <ChartCard title={title} description={description} action={action} className={className}>
      <div className="flex flex-wrap items-center gap-6">
        <div className="relative h-24 w-48 shrink-0" data-slot="gauge">
          <ChartContainer config={config} className="aspect-auto h-24 w-48">
            <PieChart margin={{ top: 0, bottom: 0, left: 0, right: 0 }}>
              <Pie data={data} dataKey="value" nameKey="key" startAngle={180} endAngle={0} cx="50%" cy="100%" innerRadius={62} outerRadius={92} stroke="var(--card)" strokeWidth={2} isAnimationActive={false}>
                {data.map((d) => <Cell key={d.key} fill={d.colour} />)}
              </Pie>
            </PieChart>
          </ChartContainer>
          {marks.map((p) => (
            <span key={p} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-[10px] font-medium text-muted-foreground" style={mark(p)} aria-hidden>{p}%</span>
          ))}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center text-center">
            <div className="text-2xl font-bold tracking-tight tabular" data-slot="gauge-value">{pct === null ? "—" : `${pct.toFixed(1)}%`}</div>
            {centreLabel && <div className="text-xs leading-tight text-muted-foreground">{centreLabel}</div>}
          </div>
        </div>
        <ul className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-3">
              <span className="w-36 shrink-0 truncate">{l.href ? <a href={l.href} className="hover:text-link">{l.label}</a> : l.label}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${l.pct === null ? 0 : Math.max(0, Math.min(l.pct, 100))}%`, background: l.pct !== null && l.pct >= 100 ? "var(--chart-3)" : "var(--primary)" }} /></span>
              <span className="w-14 shrink-0 text-right font-medium tabular">{l.pct === null ? "—" : `${l.pct.toFixed(0)}%`}</span>
              <span className="hidden w-28 shrink-0 text-right text-xs text-muted-foreground tabular sm:block">{l.detail}</span>
            </li>
          ))}
          {lines.length === 0 && <li className="text-sm text-muted-foreground">No lines on the card yet.</li>}
        </ul>
      </div>
      {footer && <div className="mt-4 border-t border-border pt-4 text-sm text-muted-foreground">{footer}</div>}
    </ChartCard>
  );
}
