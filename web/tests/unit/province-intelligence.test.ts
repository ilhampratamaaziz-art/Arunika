import { describe, expect, it } from "vitest";
import { getNationalProvinces2025 } from "@/lib/data/national-dataset";
import { buildProvinceIntelligenceProfile } from "@/lib/data/province-intelligence";

describe("Province Intelligence Profile — All 38 Provinces (Phase 7C)", () => {
  it("resolves all 38 provinces with valid 3-indicator rankings, dual benchmarks, and same-island peers", () => {
    const provinces = getNationalProvinces2025();
    expect(provinces).toHaveLength(38);

    const islandCounts = new Map<string, number>();
    for (const p of provinces) {
      const profile = buildProvinceIntelligenceProfile(p.bps_code);
      expect(profile).not.toBeNull();
      expect(profile!.province.bpsCode).toBe(p.bps_code);
      expect(profile!.province.kemendagriCode).toBe(p.kemendagri_code);
      expect(profile!.allProvinces).toHaveLength(38);
      expect(profile!.indicators).toHaveLength(3);

      for (const ind of profile!.indicators) {
        expect(ind.value).not.toBeNull();
        expect(ind.rank).toBeGreaterThanOrEqual(1);
        expect(ind.rank).toBeLessThanOrEqual(38);
        expect(ind.totalRanked).toBe(38);
        expect(ind.officialIndonesiaValue).not.toBeNull();
        expect(ind.simpleMean38).not.toBeNull();
        expect(ind.islandRank).toBeGreaterThanOrEqual(1);
        expect(ind.islandRank).toBeLessThanOrEqual(ind.islandCount);
        expect(ind.islandPeers).toHaveLength(ind.islandCount);
        expect(ind.islandPeers.filter((r) => r.isCurrent)).toHaveLength(1);
        expect(ind.sourceUrl).toContain("bps.go.id");
        expect(ind.insights).toHaveLength(3);
        // No subjective labels without classification
        expect(ind.positionLabel).not.toMatch(/\b(maju|tertinggal|berhasil)\b/i);
      }

      islandCounts.set(p.island_group, (islandCounts.get(p.island_group) ?? 0) + 1);
    }

    const totalAcrossIslands = [...islandCounts.values()].reduce((a, b) => a + b, 0);
    expect(totalAcrossIslands).toBe(38);
  });

  it("keeps BPS vs Kemendagri codes distinct for Papua Pegunungan (97 vs 95)", () => {
    const pp = buildProvinceIntelligenceProfile("97");
    expect(pp).not.toBeNull();
    expect(pp!.province.bpsCode).toBe("97");
    expect(pp!.province.kemendagriCode).toBe("95");
    expect(pp!.province.isPapuaExpansion).toBe(true);
    expect(pp!.indicators[0]!.isOutlier).toBe(true);
  });

  it("separates official BPS Indonesia benchmark from simple mean 38 for Lampung (18)", () => {
    const lampung = buildProvinceIntelligenceProfile("18");
    expect(lampung).not.toBeNull();
    expect(lampung!.province.isLampung).toBe(true);
    const pov = lampung!.indicators.find((i) => i.indicatorId === "kemiskinan")!;
    expect(pov.value).toBe(10);
    expect(pov.officialIndonesiaValue).toBe(8.47);
    expect(pov.simpleMean38).toBeCloseTo(10.6111, 3);
    expect(pov.deltaFromOfficial).toBeCloseTo(1.53, 2);
    expect(pov.deltaFromSimpleMean).toBeCloseTo(-0.6111, 3);
  });

  it("returns null safely for non-existent province code", () => {
    expect(buildProvinceIntelligenceProfile("99")).toBeNull();
    expect(buildProvinceIntelligenceProfile("")).toBeNull();
  });
});
