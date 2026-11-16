import type { ReactNode } from "react";
import Link from "next/link";
import type { Tone } from "./stat-tile";
import { cn } from "@/lib/utils";

export type Metric = { label: ReactNode; value: ReactNode; tone?: Tone; /** The detailed list behind the number */ href?: string };
const TONE: Record<Tone, string> = { default: "text-foreground", blue: "text-tint-blue-foreground", red: "text-tint-red-foreground", amber: "text-tint-amber-foreground", green: "text-tint-green-foreground" };

/** One card of label/value columns (the management strip); a column with an href opens its list. */
export function MetricStrip({ metrics, className }: { metrics: Metric[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-6 rounded-2xl border border-border bg-card px-6 py-5 shadow-card sm:grid-cols-3 lg:grid-cols-6", className)}>
      {metrics.map((m, i) => {
        const body = (
          <>
            <div className="truncate text-sm text-muted-foreground">{m.label}</div>
            <div className={cn("mt-1 text-2xl font-bold tracking-tight tabular", TONE[m.tone ?? "default"])}>{m.value}</div>
          </>
        );
        return m.href ? <Link key={i} href={m.href} className="min-w-0 rounded-lg transition-colors hover:text-link">{body}</Link> : <div key={i} className="min-w-0">{body}</div>;
      })}
    </div>
  );
}
