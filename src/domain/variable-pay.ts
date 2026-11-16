// Variable pay from a target card, as on the owner's sheet: each line's share of the pool is its share of the total
// GM target (a weight can override it), the line earns its pool share times its attainment, and the overall
// attainment adds accelerators above 100%. Pure and unit-tested against the sheet.
import Decimal from "decimal.js";
import { dec, round2, type Money } from "./money";

export type TargetLineKind = "BU" | "TEAM" | "OTHER";

export type CardLineInput = { kind: TargetLineKind; label: string; target: Money; /** Null follows the target share */ weightPct?: Money; actual: Money };

export type AcceleratorConfig = {
  /** Attainment where accelerator 1 starts and ends, in percent */
  acc1From: number;
  acc1To: number;
  /** Multiplier on the pool for the band (1.25x pays 0.25 extra) */
  acc1x: number;
  acc2x: number;
};
export const DEFAULT_ACCELERATORS: AcceleratorConfig = { acc1From: 100, acc1To: 150, acc1x: 1.25, acc2x: 1.5 };

export type CardLineResult = {
  kind: TargetLineKind;
  label: string;
  target: string;
  /** The share of the pool this line carries, in percent (overridden or derived) */
  weightPct: string;
  weightOverridden: boolean;
  /** The share of the pool this line carries, in rupees */
  rowPool: string;
  actual: string | null;
  /** actual / target in percent; null without a target or an actual */
  attainmentPct: string | null;
  /** rowPool × attainment, as on the sheet (negative targets and actuals flow through unchanged) */
  earned: string;
};

export type CardResult = {
  pool: string;
  lines: CardLineResult[];
  targetTotal: string;
  actualTotal: string;
  overallPct: string | null;
  weightTotal: string;
  /** The weights add up to 100 (always true when every line follows its target share) */
  weightsOk: boolean;
  basePayout: string;
  accelerator1: string;
  accelerator2: string;
  totalPayout: string;
};

const s = (d: Decimal) => round2(d).toFixed(2);
const pct1 = (d: Decimal) => d.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);
const ZERO = new Decimal(0);

/** The whole card: per-line share, attainment and earned pay, then the payout block. */
export function computeCard(card: { pool: Money; lines: CardLineInput[] }, cfg: AcceleratorConfig = DEFAULT_ACCELERATORS): CardResult {
  const pool = dec(card.pool) ?? ZERO;
  const targets = card.lines.map((l) => dec(l.target) ?? ZERO);
  const targetTotal = targets.reduce((a, t) => a.plus(t), ZERO);
  let actualTotal = ZERO, weightTotal = ZERO, base = ZERO;
  const lines: CardLineResult[] = card.lines.map((l, i) => {
    const target = targets[i]!;
    const override = dec(l.weightPct);
    const weight = override ?? (targetTotal.isZero() ? ZERO : target.div(targetTotal).mul(100));
    const actual = dec(l.actual);
    const rowPool = pool.mul(weight).div(100);
    const attainment = actual && !target.isZero() ? actual.div(target).mul(100) : null;
    const earned = attainment ? rowPool.mul(attainment).div(100) : ZERO;
    actualTotal = actualTotal.plus(actual ?? ZERO);
    weightTotal = weightTotal.plus(weight);
    base = base.plus(earned);
    return { kind: l.kind, label: l.label, target: s(target), weightPct: pct1(weight), weightOverridden: override !== null, rowPool: s(rowPool), actual: actual ? s(actual) : null, attainmentPct: attainment ? pct1(attainment) : null, earned: s(earned) };
  });
  const overall = targetTotal.isZero() ? null : actualTotal.div(targetTotal).mul(100);
  const over = (from: number, to: number | null) => (overall && overall.gt(from) ? (to === null ? overall : Decimal.min(overall, to)).minus(from).div(100) : ZERO);
  const acc1 = pool.mul(cfg.acc1x - 1).mul(over(cfg.acc1From, cfg.acc1To));
  const acc2 = pool.mul(cfg.acc2x - 1).mul(over(cfg.acc1To, null));
  return {
    pool: s(pool),
    lines,
    targetTotal: s(targetTotal),
    actualTotal: s(actualTotal),
    overallPct: overall ? pct1(overall) : null,
    weightTotal: pct1(weightTotal),
    weightsOk: lines.length === 0 || weightTotal.minus(100).abs().lte("0.05"),
    basePayout: s(base),
    accelerator1: s(acc1),
    accelerator2: s(acc2),
    totalPayout: s(base.plus(acc1).plus(acc2)),
  };
}
