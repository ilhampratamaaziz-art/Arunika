import { describe, expect, it } from "vitest";
import {
  buildNationalHistogramBins,
  calculateQuantileLinear,
  computeBenchmarkSplit,
  computeIndicatorDistributionStats,
  detectNationalOutliers,
  generateNationalInsights,
  getNationalIndicatorProfileBundle,
} from "@/lib/data/national-insight-engine";

describe("National Development Insight Engine (Phase 7B)", () => {
  it("computes linear-interpolation quantiles accurately and handles edge cases", () => {
    expect(calculateQuantileLinear([], 0.5)).toBeNull();
    expect(calculateQuantileLinear([7], 0.25)).toBe(7);
    expect(calculateQuantileLinear([10, 20, 30, 40], 0.5)).toBe(25);
    expect(calculateQuantileLinear([10, 20, 30, 40], 0.25)).toBe(17.5);
    expect(calculateQuantileLinear([10, 20, 30, 40], 0.75)).toBe(32.5);
  });

  it("handles missing/null values safely without coercing to zero", () => {
    const empty = computeIndicatorDistributionStats([null, undefined, Number.NaN]);
    expect(empty.validCount).toBe(0);
    expect(empty.missingCount).toBe(3);
    expect(empty.mean).toBeNull();
    expect(empty.median).toBeNull();
    expect(empty.sdPop).toBeNull();
    expect(empty.iqr).toBeNull();

    const partial = computeIndicatorDistributionStats([10, null, 20, undefined, 30]);
    expect(partial.validCount).toBe(3);
    expect(partial.missingCount).toBe(2);
    expect(partial.mean).toBe(20);
    expect(partial.median).toBe(20);
    expect(partial.range).toBe(20);
    expect(partial.variancePop).toBeCloseTo(66.666667, 4);
    expect(partial.sdPop).toBeCloseTo(8.164966, 4);
    expect(partial.cvPct).toBeCloseTo(40.8248, 3);
  });

  it("verifies exact 2025 national poverty dispersion & dual benchmarks", () => {
    const bundle = getNationalIndicatorProfileBundle("kemiskinan");
    expect(bundle.stats.validCount).toBe(38);
    expect(bundle.stats.missingCount).toBe(0);
    expect(bundle.stats.min).toBe(3.72);
    expect(bundle.stats.max).toBe(30.03);
    expect(bundle.stats.range).toBe(26.31);
    expect(bundle.stats.median).toBeCloseTo(9.49, 2);
    expect(bundle.stats.mean).toBeCloseTo(10.6111, 3);
    expect(bundle.benchmark.officialIndonesiaValue).toBe(8.47);
    expect(bundle.benchmark.diffSimpleMinusOfficial).toBeCloseTo(2.1411, 3);
    expect(
      bundle.benchmark.aboveOfficialCount +
        bundle.benchmark.equalOfficialCount +
        bundle.benchmark.belowOfficialCount
    ).toBe(38);
  });

  it("builds complete histogram bins summing to 38 provinces", () => {
    for (const id of ["kemiskinan", "rls", "uhh"] as const) {
      const bins = buildNationalHistogramBins(id, 6);
      expect(bins).toHaveLength(6);
      const total = bins.reduce((acc, b) => acc + b.count, 0);
      expect(total).toBe(38);
    }
  });

  it("detects Tukey 1.5×IQR outliers as valid extreme observations", () => {
    const pov = detectNationalOutliers("kemiskinan");
    expect(pov.outliers.length).toBeGreaterThan(0);
    expect(pov.outliers.some((o) => o.provinceBpsCode === "97")).toBe(true);

    const rls = detectNationalOutliers("rls");
    expect(rls.outliers.some((o) => o.provinceBpsCode === "97")).toBe(true);
  });

  it("computes benchmark splits cleanly for all 3 indicators", () => {
    for (const id of ["kemiskinan", "rls", "uhh"] as const) {
      const sp = computeBenchmarkSplit(id);
      expect(sp.officialIndonesiaValue).not.toBeNull();
      expect(sp.simpleMean38).not.toBeNull();
      expect(sp.aboveOfficialCount + sp.equalOfficialCount + sp.belowOfficialCount).toBe(38);
    }
  });

  it("generates all 8 rule-based deterministic insights with zero causal claims", () => {
    const insights = generateNationalInsights("kemiskinan");
    expect(insights).toHaveLength(8);
    const rules = new Set(insights.map((i) => i.ruleType));
    expect(rules).toEqual(
      new Set([
        "highest_lowest",
        "largest_gap",
        "province_distribution",
        "benchmark_comparison",
        "island_group_comparison",
        "indicator_dispersion",
        "unusual_values",
        "cross_indicator_patterns",
      ])
    );
    for (const ins of insights) {
      expect(ins.containsCausalClaim).toBe(false);
      expect(ins.sourceUrl).toContain("bps.go.id");
      expect(Object.keys(ins.metrics).length).toBeGreaterThan(0);
    }
  });
});
