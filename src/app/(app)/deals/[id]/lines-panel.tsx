"use client";
import { useState } from "react";
import { toast } from "sonner";
import { LinesGrid } from "@/components/crm/lines-grid";
import { useActor } from "@/components/crm/providers";
import { linesView } from "@/domain/workflow";
import type { LineField } from "@/domain/lines";
import type { DealView } from "@/server/services/deals";
import { FinishRequestDialog } from "./request-cards";

type Line = DealView["lines"][number];
const OPEN = ["REQUESTED", "IN_PROGRESS"];

/**
 * The Lines tab: one grid for every role, with the cells the server's whitelist opens and the heading that says what
 * the viewer is here for. When the buyer's save puts a cost on the last line, the success message carries the one
 * next step (Complete pricing) rather than opening a dialog on its own.
 */
export function LinesPanel({ dealId, version, lines, viewer, lineEditable, open, frozen, pricingRequests, facts, purchasePeople }: {
  dealId: string; version: number; lines: Line[]; viewer: DealView["viewer"]; lineEditable: { thirdParty: LineField[]; ownIp: LineField[] }; open: boolean;
  /** An open pricing request: what is sold cannot change */ frozen: boolean;
  pricingRequests: DealView["pricingRequests"]; facts: DealView["facts"]; purchasePeople: { id: string; fullName: string }[];
}) {
  const actor = useActor();
  const [finish, setFinish] = useState<string | null>(null);
  const view = linesView(viewer);
  const myPricing = pricingRequests.find((r) => OPEN.includes(r.status) && (r.assignedToId === actor.id || actor.role === "ADMIN"));
  const heading = !open
    ? { title: "Lines", note: "The deal is closed; the lines are read-only." }
    : viewer.role === "PRESALES"
      ? { title: "Bill of quantities", note: frozen ? "Purchase is pricing these lines; they are frozen until pricing completes." : "What the customer buys: OEM, business unit, sub-category and a description per line, with the cost of own-IP lines. Edit in place and save once; purchase costs the third-party lines." }
      : viewer.role === "PURCHASE"
        ? { title: "Purchase costs", note: "The unit cost you can buy each third-party line at, by hand or read out of the vendors' quotations. Edit in place and save once." }
        : { title: "Lines", note: frozen ? "Purchase is pricing these lines; what is sold is frozen until they complete. Prices can still be set." : "What is being sold (OEM, business unit, sub-category, description) and at what price. Edit in place and save once; the value and margin follow." };
  return (
    <>
      <LinesGrid key={version} dealId={dealId} version={version} lines={lines} editable={lineEditable} view={view} title={heading.title} note={heading.note}
        onSaved={(r) => {
          if (!(myPricing && r.costsChanged > 0 && r.allCosted)) return false;
          toast.success("Costs saved: every line has one", { action: { label: "Complete pricing", onClick: () => setFinish(myPricing.id) }, duration: 10_000 });
          return true;
        }} />
      {finish && <FinishRequestDialog kind="pricing" dealId={dealId} requestId={finish} facts={facts} purchasePeople={purchasePeople} lastBuyerId={null} onClose={() => setFinish(null)} />}
    </>
  );
}
