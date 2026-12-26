import { describe, expect, it } from "vitest";
import {
  compareRegencies,
  detectMissingObservations,
  getAllCanonicalRegencies514,
  getCanonicalProvinces38,
  getEngineTotals,
  getGeoJsonReadinessAudit,
  getPapuaHistoricalLineageAudit,
  getProvinceIndicatorSummary,
  getProvinceRegencyObservations,
  getProvinceRegencyRanking,
  getProvincialBenchmark,
  getRegenciesInProvince,
  getRegencyTimeSeries,
  getUnifiedObservation,
} from "@/lib/data/unified-regional-engine";

describe("ARUNIKA Phase 4 — Unified Regional Data Engine (38 Provinces, 514 Regencies, 2021–2025)", () => {
  it("loads all 38 provinces, 514 canonical regencies/cities, and 7,710 verified observations", () => {
    const totals = getEngineTotals();
    expect(totals.provinceCount).toBe(38);
    expect(totals.regencyCount).toBe(514);
    expect(totals.totalObservations).toBe(7710);

    expect(getCanonicalProvinces38()).toHaveLength(38);
    expect(getAllCanonicalRegencies514()).toHaveLength(514);
    expect(detectMissingObservations()).toHaveLength(0);
  });

  it("preserves Lampung (BPS 18) via read-only adapter with exact legacy match", () => {
    const regs = getRegenciesInProvince("18");
    expect(regs).toHaveLength(15);

    const lamBar2021 = getUnifiedObservation("18", "1801", "kemiskinan", 2021);
    expect(lamBar2021).not.toBeNull();
    expect(lamBar2021?.value).toBe(12.82);
    expect(lamBar2021?.sourceDatasetOrigin).toBe("phase0_lampung_adapter");
    expect(lamBar2021?.lineageType).toBe("direct_current_identity");

    const ranking2025 = getProvinceRegencyRanking("18", "kemiskinan", 2025);
    expect(ranking2025).toHaveLength(15);
    expect(ranking2025[0]?.rank).toBe(1);
    expect(ranking2025.every((r) => r.value !== null && r.rank !== null)).toBe(true);
  });

  it("returns accurate time-series, rankings, comparisons, and separated official benchmarks", () => {
    // Kota Surabaya (3578) poverty 2021–2025
    const sbySeries = getRegencyTimeSeries("3578", "kemiskinan");
    expect(sbySeries).toHaveLength(5);
    expect(sbySeries.map((s) => s.year)).toEqual([2021, 2022, 2023, 2024, 2025]);
    expect(sbySeries[0]?.value).toBe(5.23);
    expect(sbySeries[4]?.value).toBe(3.56);

    // Cross-province comparison (Kota Medan 1275 vs Kota Bandung 3273 vs Kota Surabaya 3578)
    const cmp = compareRegencies(["1275", "3273", "3578"], "rls", 2025);
    expect(cmp).toHaveLength(3);
    expect(cmp.map((c) => c.provinceBpsCode)).toEqual(["12", "32", "35"]);

    // Official provincial benchmark kept SEPARATE from unweighted simple mean
    const sum = getProvinceIndicatorSummary("32", "kemiskinan", 2025);
    expect(sum.expectedRegencyCount).toBe(27);
    expect(sum.validCount).toBe(27);
    expect(sum.missingCount).toBe(0);
    expect(sum.officialProvincialBenchmark?.isAuthoritativeBenchmark).toBe(true);
    expect(sum.officialProvincialBenchmark?.value).toBe(7.02);
    expect(sum.unweightedSimpleMean).not.toBeNull();
    expect(sum.aggregationNote).toMatch(/TANPA bobot/i);
  });

  it("explicitly distinguishes Papua DOB historical lineage and never maps parent province figure to DOB", () => {
    const audit = getPapuaHistoricalLineageAudit();
    expect(audit.totalPapuaRegencies).toBe(42);
    expect(audit.reparentedDobRegencies).toBe(26);
    expect(audit.reparentedParentSourceObs).toBe(156); // 26 DOB × 2 (RLS, UHH) × 3 (2021–2023)
    expect(audit.reparentedPreExpansionRegroupedObs).toBe(78); // 26 DOB × 1 (kemiskinan) × 3 (2021–2023)
    expect(audit.directCurrentIdentityObs).toBe(630 - 156 - 78);

    // Official provincial benchmark for Papua Selatan (95) in 2022 MUST remain null!
    const ps2022Bench = getProvincialBenchmark("95", "kemiskinan", 2022);
    expect(ps2022Bench?.value).toBeNull();
    expect(ps2022Bench?.verificationStatus).toBe("missing_unverified");

    // Merauke (9501) RLS 2022 explicitly tagged as parent-source lineage (historical 9401 under Papua 94)
    const meraukeRls2022 = getUnifiedObservation("95", "9501", "rls", 2022);
    expect(meraukeRls2022?.lineageType).toBe("reparented_historical_parent_source");
    expect(meraukeRls2022?.historicalParentProvinceBpsCode).toBe("94");
    expect(meraukeRls2022?.historicalRegencyBpsCode).toBe("9401");

    // Merauke (9501) RLS 2025 is direct current identity
    const meraukeRls2025 = getUnifiedObservation("95", "9501", "rls", 2025);
    expect(meraukeRls2025?.lineageType).toBe("direct_current_identity");
  });

  it("reports honest kabupaten/kota GeoJSON readiness (1/38 provinces, 15/514 regencies)", () => {
    const geo = getGeoJsonReadinessAudit();
    expect(geo.totalProvinces).toBe(38);
    expect(geo.totalRegencies).toBe(514);
    expect(geo.provincesWithRegencyGeoJson).toEqual(["18"]);
    expect(geo.regenciesWithGeoJsonCount).toBe(15);
    expect(geo.regenciesMissingGeoJsonCount).toBe(499);
    expect(geo.readyForFullNationalRegencyMap).toBe(false);
    expect(geo.nationalProvinceGeoJsonNote).toMatch(/BUKAN geometri 514/i);
  });

  it("serves non-empty observations for all 38 provinces across 2021–2025", () => {
    const provs = getCanonicalProvinces38();
    for (const p of provs) {
      const obs2025 = getProvinceRegencyObservations(p.bpsCode, "kemiskinan", 2025);
      expect(obs2025).toHaveLength(p.regencyCount);
      expect(obs2025.every((o) => o.value !== null)).toBe(true);
    }
  });
});
