import { describe, expect, it } from "vitest";
import {
  NATIONAL_MAP_YEARS,
  PAPUA_DOB_BPS_CODES,
  computeNationalMapSummaryStats,
  getNationalHistoricalBenchmark,
  getNationalHistoricalDatasetSummary,
  getNationalHistoricalRankings,
  getNationalYearCoverageInfo,
} from "@/lib/data/national-map-helpers";
import {
  getNationalIndicatorRanking,
  getNationalReferenceBenchmark,
} from "@/lib/data/national-dataset";

describe("National Map Historical Coverage & Summary Helpers", () => {
  it("exposes all five years 2021–2025 with verified BPS availability (34/34/34/38/38)", () => {
    expect(NATIONAL_MAP_YEARS).toEqual([2021, 2022, 2023, 2024, 2025]);

    const y2021 = getNationalYearCoverageInfo(2021);
    expect(y2021.isAvailable).toBe(true);
    expect(y2021.isPreExpansionPapua).toBe(true);
    expect(y2021.expectedProvinceCount).toBe(34);
    expect(y2021.validProvinceCount).toBe(34);
    expect(y2021.statusLabel).toBe("34/34 Tersedia");

    const y2022 = getNationalYearCoverageInfo(2022);
    expect(y2022.isAvailable).toBe(true);
    expect(y2022.isPreExpansionPapua).toBe(true);
    expect(y2022.expectedProvinceCount).toBe(34);
    expect(y2022.validProvinceCount).toBe(34);

    const y2023 = getNationalYearCoverageInfo(2023);
    expect(y2023.isAvailable).toBe(true);
    expect(y2023.isPreExpansionPapua).toBe(true);
    expect(y2023.expectedProvinceCount).toBe(34);
    expect(y2023.validProvinceCount).toBe(34);

    const y2024 = getNationalYearCoverageInfo(2024);
    expect(y2024.isAvailable).toBe(true);
    expect(y2024.isPreExpansionPapua).toBe(false);
    expect(y2024.expectedProvinceCount).toBe(38);
    expect(y2024.validProvinceCount).toBe(38);
    expect(y2024.statusLabel).toBe("38/38 Tersedia");

    const y2025 = getNationalYearCoverageInfo(2025);
    expect(y2025.isAvailable).toBe(true);
    expect(y2025.isPreExpansionPapua).toBe(false);
    expect(y2025.expectedProvinceCount).toBe(38);
    expect(y2025.validProvinceCount).toBe(38);
  });

  it("reports 420 new historical observations and 534 combined (2021–2025)", () => {
    const summary = getNationalHistoricalDatasetSummary();
    expect(summary.historicalYears).toEqual(["2021", "2022", "2023", "2024"]);
    expect(summary.historicalObservationCount).toBe(420);
    expect(summary.historicalBenchmarkCount).toBe(12);
    expect(summary.combinedObservationCount).toBe(534);
    expect(summary.combinedBenchmarkCount).toBe(15);
  });

  it("keeps 4 DOB Papua provinces strictly null for 2021–2023 and populated for 2024–2025", () => {
    for (const yr of [2021, 2022, 2023] as const) {
      for (const ind of ["kemiskinan", "rls", "uhh"] as const) {
        const rows = getNationalHistoricalRankings(yr, ind);
        expect(rows).toHaveLength(38);
        const valid = rows.filter((r) => r.value !== null);
        const missing = rows.filter((r) => r.value === null);
        expect(valid).toHaveLength(34);
        expect(missing).toHaveLength(4);
        for (const m of missing) {
          expect(PAPUA_DOB_BPS_CODES.has(m.provinceBpsCode)).toBe(true);
          expect(m.rank).toBeNull();
          expect(m.verificationStatus).toBe("missing_unverified");
        }
      }
    }

    for (const yr of [2024, 2025] as const) {
      for (const ind of ["kemiskinan", "rls", "uhh"] as const) {
        const rows = getNationalHistoricalRankings(yr, ind);
        expect(rows).toHaveLength(38);
        expect(rows.every((r) => r.value !== null && r.rank !== null)).toBe(true);
      }
    }
  });

  it("returns verbatim official BPS Indonesia benchmarks across 2021–2025", () => {
    expect(getNationalHistoricalBenchmark(2021, "kemiskinan")?.value).toBe(10.14);
    expect(getNationalHistoricalBenchmark(2022, "kemiskinan")?.value).toBe(9.54);
    expect(getNationalHistoricalBenchmark(2023, "kemiskinan")?.value).toBe(9.36);
    expect(getNationalHistoricalBenchmark(2024, "kemiskinan")?.value).toBe(9.03);
    expect(getNationalHistoricalBenchmark(2025, "kemiskinan")?.value).toBe(8.47);

    expect(getNationalHistoricalBenchmark(2021, "rls")?.value).toBe(8.54);
    expect(getNationalHistoricalBenchmark(2024, "rls")?.value).toBe(8.85);
    expect(getNationalHistoricalBenchmark(2021, "uhh")?.value).toBe(73.46);
    expect(getNationalHistoricalBenchmark(2024, "uhh")?.value).toBe(74.15);
  });

  it("computes accurate summary stats for 2025 and empty arrays", () => {
    const empty = computeNationalMapSummaryStats([], 8.47, 34);
    expect(empty.validCount).toBe(0);
    expect(empty.highest).toBeNull();
    expect(empty.lowest).toBeNull();
    expect(empty.simpleMean).toBeNull();
    expect(empty.median).toBeNull();

    const rows = getNationalIndicatorRanking("kemiskinan");
    const bench = getNationalReferenceBenchmark("kemiskinan")?.value ?? null;
    const stats = computeNationalMapSummaryStats(rows, bench, 38);
    expect(stats.validCount).toBe(38);
    expect(stats.highest?.value).toBe(30.03);
    expect(stats.lowest?.value).toBe(3.72);
    expect(stats.simpleMean).toBeCloseTo(10.6111, 3);
    expect(stats.median).toBe(9.49);
    expect(stats.officialBenchmark).toBe(8.47);
    expect(stats.diffMeanVsOfficial).toBeCloseTo(2.1411, 3);
  });
});
