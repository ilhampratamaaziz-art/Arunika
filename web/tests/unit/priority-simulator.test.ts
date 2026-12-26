import { describe, expect, it } from "vitest";
import {
  BALANCED_WEIGHTS_PCT,
  PRIORITY_PRESETS,
  computeSpearman,
  normalizeMinMax,
  rebalanceWeightsPct,
  runPrioritySimulation,
  validatePriorityWeights,
  type PrioritySnapshotRow,
} from "@/lib/data/priority-simulator";

describe("Phase 7D — Development Priority Simulator", () => {
  it("normalizes min-max in both priority directions and handles zero range safely", () => {
    // Higher is priority (Kemiskinan)
    expect(normalizeMinMax(10, 10, 30, "higher_is_priority")).toBe(0);
    expect(normalizeMinMax(30, 10, 30, "higher_is_priority")).toBe(1);
    expect(normalizeMinMax(20, 10, 30, "higher_is_priority")).toBe(0.5);

    // Lower is priority (RLS, UHH)
    expect(normalizeMinMax(10, 10, 30, "lower_is_priority")).toBe(1);
    expect(normalizeMinMax(30, 10, 30, "lower_is_priority")).toBe(0);
    expect(normalizeMinMax(15, 10, 30, "lower_is_priority")).toBe(0.75);

    // Zero-range safeguard
    expect(normalizeMinMax(5, 5, 5, "higher_is_priority")).toBe(0);
    expect(normalizeMinMax(5, 5, 5, "lower_is_priority")).toBe(0);

    // Missing value preserved as null
    expect(normalizeMinMax(null, 10, 30, "higher_is_priority")).toBeNull();
  });

  it("validates weights summing to 100% and safely falls back on invalid inputs", () => {
    const exact = validatePriorityWeights({ kemiskinan: 60, rls: 20, uhh: 20 });
    expect(exact.isValid).toBe(true);
    expect(exact.isExact100).toBe(true);
    expect(exact.usedFallback).toBe(false);
    expect(
      exact.normalized.kemiskinan + exact.normalized.rls + exact.normalized.uhh
    ).toBeCloseTo(1, 8);

    const proportional = validatePriorityWeights({ kemiskinan: 2, rls: 1, uhh: 1 });
    expect(proportional.isValid).toBe(true);
    expect(proportional.isExact100).toBe(false);
    expect(proportional.normalized.kemiskinan).toBeCloseTo(0.5, 6);

    const negative = validatePriorityWeights({ kemiskinan: -10, rls: 60, uhh: 50 });
    expect(negative.isValid).toBe(false);
    expect(negative.usedFallback).toBe(true);
    expect(negative.normalized.kemiskinan).toBeCloseTo(1 / 3, 6);

    const zero = validatePriorityWeights({ kemiskinan: 0, rls: 0, uhh: 0 });
    expect(zero.isValid).toBe(false);
    expect(zero.usedFallback).toBe(true);
  });

  it("rebalances integer slider weights strictly to 100%", () => {
    const next = rebalanceWeightsPct({ kemiskinan: 60, rls: 20, uhh: 20 }, "kemiskinan", 80);
    expect(next.kemiskinan + next.rls + next.uhh).toBe(100);
    expect(next.kemiskinan).toBe(80);
    expect(next.rls).toBe(10);
    expect(next.uhh).toBe(10);

    const clamped = rebalanceWeightsPct({ kemiskinan: 34, rls: 33, uhh: 33 }, "rls", 120);
    expect(clamped.rls).toBe(100);
    expect(clamped.kemiskinan).toBe(0);
    expect(clamped.uhh).toBe(0);
  });

  it("handles ties deterministically using competition ranking", () => {
    const synthetic: PrioritySnapshotRow[] = [
      { bpsCode: "12", name: "Prov B", islandGroup: "Test", kemiskinan: 20, rls: 8, uhh: 70 },
      { bpsCode: "11", name: "Prov A", islandGroup: "Test", kemiskinan: 20, rls: 8, uhh: 70 },
      { bpsCode: "13", name: "Prov C", islandGroup: "Test", kemiskinan: 10, rls: 10, uhh: 75 },
    ];
    const sim = runPrioritySimulation(BALANCED_WEIGHTS_PCT, synthetic);
    expect(sim.rows.map((r) => [r.bpsCode, r.rank])).toEqual([
      ["11", 1],
      ["12", 1],
      ["13", 3],
    ]);
    // Identical tied series must yield Spearman rho = 1.0000
    expect(sim.spearmanVsBaseline).toBe(1);
  });

  it("computes Spearman rho with tied ranks using Pearson of average ranks", () => {
    // Independent hand calculation:
    // A = [0.8, 0.8, 0.4, 0.2] -> avg ranks [1.5, 1.5, 3, 4], centered [-1, -1, 0.5, 1.5]
    // B = [0.9, 0.5, 0.5, 0.1] -> avg ranks [1, 2.5, 2.5, 4], centered [-1.5, 0, 0, 1.5]
    // sumXY = 3.75, sumX2 = 4.5, sumY2 = 4.5 => rho = 3.75 / 4.5 = 0.8333
    expect(computeSpearman([0.8, 0.8, 0.4, 0.2], [0.9, 0.5, 0.5, 0.1])).toBe(0.8333);

    // End-to-end simulation with tied scores:
    // Display keeps competition ranks, Spearman uses average ranks (not shortcut formula)
    const tiedRows: PrioritySnapshotRow[] = [
      { bpsCode: "11", name: "A", islandGroup: "T", kemiskinan: 30, rls: 8, uhh: 70 },
      { bpsCode: "12", name: "B", islandGroup: "T", kemiskinan: 30, rls: 10, uhh: 72 },
      { bpsCode: "13", name: "C", islandGroup: "T", kemiskinan: 10, rls: 10, uhh: 72 },
      { bpsCode: "14", name: "D", islandGroup: "T", kemiskinan: 10, rls: 12, uhh: 74 },
    ];
    // Pure kemiskinan focus -> [1, 1, 0, 0] (avg ranks [1.5, 1.5, 3.5, 3.5])
    // Balanced baseline -> [1, 2/3, 1/3, 0] (avg ranks [1, 2, 3, 4])
    // Independent check: centered X = [-1, -1, 1, 1], Y = [-1.5, -0.5, 0.5, 1.5]
    // sumXY = 1.5 + 0.5 + 0.5 + 1.5 = 4, sumX2 = 4, sumY2 = 5
    // rho = 4 / sqrt(20) = 0.8944
    const sim = runPrioritySimulation({ kemiskinan: 100, rls: 0, uhh: 0 }, tiedRows);
    expect(sim.rows.map((r) => r.rank)).toEqual([1, 1, 3, 3]);
    expect(sim.spearmanVsBaseline).toBe(0.8944);

    // All-tied constant series has zero variance -> undefined (null), never NaN
    expect(computeSpearman([0.5, 0.5, 0.5], [1, 2, 3])).toBeNull();
  });

  it("simulates all 38 verified Indonesian provinces across all 3 presets accurately", () => {
    const balanced = runPrioritySimulation(PRIORITY_PRESETS[0]!.weightsPct);
    const povertyFocus = runPrioritySimulation(PRIORITY_PRESETS[1]!.weightsPct);
    const humanDevFocus = runPrioritySimulation(PRIORITY_PRESETS[2]!.weightsPct);

    expect(balanced.rows).toHaveLength(38);
    expect(balanced.matchedPresetId).toBe("balanced");
    expect(balanced.changedProvinceCount).toBe(0);
    expect(balanced.spearmanVsBaseline).toBe(1);
    expect(balanced.top5[0]?.bpsCode).toBe("97"); // Papua Pegunungan
    expect(balanced.top5[0]?.priorityScore100).toBeCloseTo(100, 2);

    // Every raw observation preserved untouched
    const pg = balanced.rows.find((r) => r.bpsCode === "97")!;
    expect(pg.rawValues.kemiskinan).toBe(30.03);
    expect(pg.rawValues.rls).toBe(4.3);
    expect(pg.rawValues.uhh).toBe(67.55);

    // Poverty focus
    expect(povertyFocus.matchedPresetId).toBe("poverty_focus");
    expect(povertyFocus.rows).toHaveLength(38);
    expect(povertyFocus.largestRise).not.toBeNull();
    expect(povertyFocus.largestDrop).not.toBeNull();

    // Education & Health focus: ranking shifts vs Balanced baseline
    expect(humanDevFocus.matchedPresetId).toBe("human_dev_focus");
    expect(humanDevFocus.rows).toHaveLength(38);
    expect(humanDevFocus.changedProvinceCount).toBeGreaterThan(0);
    expect(humanDevFocus.spearmanVsBaseline).not.toBeNull();
    expect(humanDevFocus.spearmanVsBaseline!).toBeLessThan(1);
    expect(humanDevFocus.spearmanVsBaseline!).toBeGreaterThan(0.8);
    expect(humanDevFocus.insights).toHaveLength(3);
  });
});
