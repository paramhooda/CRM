"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fyLabel } from "@/domain/fiscal";
import { queryString } from "@/lib/url-state";
import { fmtDate } from "@/lib/format";

/** The fiscal year a targets screen shows, kept in the URL. */
export function FySelect({ fiscalYear, years }: { fiscalYear: number; years: number[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <Select value={String(fiscalYear)} onValueChange={(v) => router.replace(`${pathname}${queryString(params, { fy: v })}`)}>
      <SelectTrigger className="w-32" aria-label="Fiscal year"><SelectValue /></SelectTrigger>
      <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>{fyLabel(y)}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** Where a card's BU actuals come from, in words. */
export function SourceNote({ source, lastSyncAt, short = false }: { source: "ZOHO" | "CRM" | "MANUAL" | "NONE"; lastSyncAt?: string | null; short?: boolean }) {
  switch (source) {
    case "ZOHO": return <>{short ? "Zoho Books" : `Actuals from Zoho Books billings${lastSyncAt ? `, synced ${fmtDate(lastSyncAt)}` : ""}`}</>;
    case "MANUAL": return <>{short ? "Entered by hand" : "BU actuals entered by hand on this card"}</>;
    case "CRM": return <>{short ? "CRM estimate" : "Estimated from closed-won deals (value less cost) until Zoho Books billings are synced"}</>;
    default: return <>{short ? "Nothing yet" : "No billings or closed-won deals yet this year"}</>;
  }
}
