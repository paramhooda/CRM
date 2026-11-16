import { describe, expect, it } from "vitest";
import { computeCard } from "@/domain/variable-pay";
import { fromLakh, lakh } from "@/domain/money";

const L = (n: number) => n * 100_000; // the sheet is in ₹ lakh

describe("variable pay from a target card", () => {
  it("reproduces the owner's sheet: pool 20 L, six lines, only Other / Strategic has an actual", () => {
    const r = computeCard({
      pool: L(20),
      lines: [
        { kind: "BU", label: "Security / Cybersecurity", target: L(20), actual: null },
        { kind: "BU", label: "Progression Cloud", target: L(110), actual: null },
        { kind: "BU", label: "Services (AMC/FMS)", target: L(350), actual: null },
        { kind: "BU", label: "SI (Hardware)", target: L(240), actual: null },
        { kind: "TEAM", label: "Team Performance", target: L(1220), actual: null },
        { kind: "OTHER", label: "Other / Strategic", target: L(-200), actual: L(756) },
      ],
    });
    // the weight is each line's share of the 1,740 total, the row pool that share of the 20 L pool
    expect(r.lines.map((l) => l.weightPct)).toEqual(["1.1", "6.3", "20.1", "13.8", "70.1", "-11.5"]);
    expect(r.lines.map((l) => lakh(l.rowPool))).toEqual(["0.23", "1.26", "4.02", "2.76", "14.02", "-2.30"]);
    expect(r.lines[5]).toMatchObject({ attainmentPct: "-378.0" });
    expect(lakh(r.lines[5]!.earned)).toBe("8.69");
    expect(lakh(r.targetTotal)).toBe("1,740.00");
    expect(lakh(r.actualTotal)).toBe("756.00");
    expect(r.overallPct).toBe("43.4");
    expect(r.weightsOk).toBe(true);
    expect(lakh(r.basePayout)).toBe("8.69");
    expect(r.accelerator1).toBe("0.00");
    expect(r.accelerator2).toBe("0.00");
    expect(lakh(r.totalPayout)).toBe("8.69");
  });

  it("a weight typed on a line overrides its target share", () => {
    const r = computeCard({ pool: L(20), lines: [{ kind: "BU", label: "x", target: L(100), weightPct: 40, actual: L(50) }, { kind: "BU", label: "y", target: L(100), actual: null }] });
    expect(r.lines[0]).toMatchObject({ weightPct: "40.0", weightOverridden: true, rowPool: L(8).toFixed(2), attainmentPct: "50.0", earned: L(4).toFixed(2) });
    expect(r.lines[1]).toMatchObject({ weightPct: "50.0", weightOverridden: false });
    expect(r.weightsOk).toBe(false); // 90 in all: the card says so
  });

  it("accelerators: 1.25x between 100% and 150%, 1.5x beyond, on the pool", () => {
    const at = (actual: number) => computeCard({ pool: L(20), lines: [{ kind: "BU", label: "x", target: L(100), actual: L(actual) }] });
    expect(at(100)).toMatchObject({ overallPct: "100.0", basePayout: L(20).toFixed(2), accelerator1: "0.00", accelerator2: "0.00", totalPayout: L(20).toFixed(2) });
    expect(at(120)).toMatchObject({ basePayout: L(24).toFixed(2), accelerator1: L(1).toFixed(2), accelerator2: "0.00", totalPayout: L(25).toFixed(2) });
    expect(at(160)).toMatchObject({ basePayout: L(32).toFixed(2), accelerator1: L(2.5).toFixed(2), accelerator2: L(1).toFixed(2), totalPayout: L(35.5).toFixed(2) });
  });

  it("a line without a target has no attainment and earns nothing; no lines means nothing to flag", () => {
    const r = computeCard({ pool: L(10), lines: [{ kind: "BU", label: "a", target: 0, actual: L(5) }, { kind: "OTHER", label: "b", target: L(10), actual: null }] });
    expect(r.lines[0]).toMatchObject({ attainmentPct: null, earned: "0.00", weightPct: "0.0" });
    expect(r.lines[1]).toMatchObject({ actual: null, attainmentPct: null, weightPct: "100.0" });
    expect(r.overallPct).toBe("50.0"); // 5 of the 10 targeted
    expect(computeCard({ pool: L(10), lines: [] })).toMatchObject({ overallPct: null, weightsOk: true, totalPayout: "0.00" });
  });

  it("lakh formatting round-trips what a person types", () => {
    expect(lakh(174_000_000)).toBe("1,740.00");
    expect(lakh(-230_000)).toBe("-2.30");
    expect(fromLakh("1,220.5")).toBe("122050000.00");
    expect(fromLakh("-200")).toBe("-20000000.00");
    expect(fromLakh("abc")).toBeNull();
  });
});
