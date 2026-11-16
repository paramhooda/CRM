import { z } from "zod";
import { optionalText } from "./common";

const rupees = z.union([z.number(), z.string()]).transform(String).pipe(z.string().regex(/^-?\d+(\.\d{1,2})?$/, "Enter an amount."));

/** One row of a target card. BU rows name the unit; team and other rows carry a label. Amounts are rupees. */
export const targetLineSchema = z
  .object({
    kind: z.enum(["BU", "TEAM", "OTHER"]),
    businessUnitId: z.string().uuid().nullable().optional(),
    label: optionalText(80),
    gmTarget: rupees,
    /** Percent; omitted or null follows the line's share of the total target */
    weightPct: z.union([z.number(), z.string()]).transform(String).pipe(z.string().regex(/^-?\d+(\.\d{1,2})?$/, "Enter a percentage.")).nullable().optional(),
    /** Rupees; the actual for OTHER rows, or an override on a BU row */
    manualActual: rupees.nullable().optional(),
  })
  .superRefine((l, ctx) => {
    if (l.kind === "BU" && !l.businessUnitId) ctx.addIssue({ code: "custom", path: ["businessUnitId"], message: "Pick the business unit." });
    if (l.kind !== "BU" && !l.label) ctx.addIssue({ code: "custom", path: ["label"], message: "Name the row." });
  });

export const targetCardSchema = z
  .object({
    variablePool: rupees,
    notes: optionalText(2000),
    lines: z.array(targetLineSchema).max(30),
  })
  .superRefine((c, ctx) => {
    const bus = c.lines.filter((l) => l.kind === "BU").map((l) => l.businessUnitId);
    if (new Set(bus).size !== bus.length) ctx.addIssue({ code: "custom", path: ["lines"], message: "A business unit appears twice." });
    if (c.lines.filter((l) => l.kind === "TEAM").length > 1) ctx.addIssue({ code: "custom", path: ["lines"], message: "One team performance row only." });
  });
export type TargetCardInput = z.infer<typeof targetCardSchema>;

export const fiscalYearQuery = z.object({ fiscal_year: z.coerce.number().int().min(2020).max(2100).optional() });

/** What a target line is called when the admin does not say */
export const DEFAULT_LABELS = { TEAM: "Team performance", OTHER: "Other / Strategic" } as const;
