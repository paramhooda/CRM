"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { queryString } from "@/lib/url-state";
import { cn } from "@/lib/utils";

export type FilterOption = { value: string; label: string };
export type FilterDef = { key: string; label: string; options: FilterOption[]; width?: string; /** The text of the "everything" row, default "<label>: all" */ allLabel?: string };
/** A filter that arrives in the URL from a chart or a tile (a day, a date) rather than from a select: shown as a removable chip. */
export type ChipDef = { key: string; label: (value: string) => string; /** Other params that go with it (an hour with its day) */ also?: string[] };

/** The one filter bar: a search box and selects, all written to the URL so lists, charts and exports agree. */
export function FilterBar({ filters, chips = [], search, className, children }: { filters: FilterDef[]; chips?: ChipDef[]; search?: { placeholder: string }; className?: string; children?: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const urlQ = params.get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  const [seenUrlQ, setSeenUrlQ] = useState(urlQ);
  if (urlQ !== seenUrlQ) {
    // The URL changed under us (back button, Clear): follow it
    setSeenUrlQ(urlQ);
    setQ(urlQ);
  }

  const apply = (patch: Record<string, string | null>) => startTransition(() => router.replace(`${pathname}${queryString(params, patch)}`, { scroll: false }));
  const shownChips = chips.filter((c) => params.get(c.key));
  const active = filters.filter((f) => params.get(f.key)).length + shownChips.length + (params.get("q") ? 1 : 0);
  const chipClear = (c: ChipDef): Record<string, null> => Object.fromEntries([c.key, ...(c.also ?? [])].map((k) => [k, null]));

  return (
    <div className={cn("mb-4 flex flex-wrap items-center gap-2", className)}>
      {search && (
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            apply({ q: q.trim() || null });
          }}
        >
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={search.placeholder} aria-label="Search" className="w-64 pl-8" />
        </form>
      )}
      {filters.map((f) => (
        <Select key={f.key} value={params.get(f.key) ?? "__all"} onValueChange={(v) => apply({ [f.key]: v === "__all" ? null : v })}>
          <SelectTrigger aria-label={f.label} className={cn(f.width ?? "w-auto min-w-36")}>
            <SelectValue placeholder={f.label} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all">{f.allLabel ?? `${f.label}: all`}</SelectItem>
            {f.options.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {shownChips.map((c) => (
        <Button key={c.key} variant="outline" size="sm" className="rounded-full" onClick={() => apply(chipClear(c))} aria-label={`Remove filter: ${c.label(params.get(c.key)!)}`}>
          {c.label(params.get(c.key)!)} <X />
        </Button>
      ))}
      {children}
      {active > 0 && (
        <Button variant="ghost" onClick={() => apply(Object.fromEntries([...filters.map((f) => [f.key, null]), ...chips.flatMap((c) => Object.entries(chipClear(c))), ["q", null]]))}>
          <X /> Clear
        </Button>
      )}
    </div>
  );
}
