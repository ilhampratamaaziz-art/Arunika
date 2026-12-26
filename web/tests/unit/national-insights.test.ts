import { describe, expect, it } from "vitest";
import {
  getNationalComparisonInterpretation,
  getNationalIndicatorInsight,
  getNationalPairwiseCorrelation,
  getProvinceProfileRows,
  PAPUA_EXPANSION_BPS_CODES,
} from "@/lib/data";

describe("ARUNIKA National Insight Engine (Phase 3)", () => {
  it("generates accurate non-causal indicator insights grounded in 2025 BPS data", () => {
    const pov = getNationalIndicatorInsight("kemiskinan");
    expect(pov.validProvinceCount).toBe(38);
    expect(pov.missingProvinceCount).toBe(0);
    expect(pov.officialIndonesiaValue).toBe(8.47);
    expect(pov.highestEntry?.provinceName).toBe("Papua Pegunungan");
    expect(pov.lowestEntry?.provinceName).toBe("Bali");
    expect(pov.bestRankedEntry?.provinceName).toBe("Bali");
    expect(pov.gapMaxMin).toBe(26.31);
    expect(pov.containsCausalClaim).toBe(false);
    expect(pov.factualObservation).toContain("Papua Pegunungan");
    expect(pov.factualObservation).toContain("Bali");
    expect(pov.sourceUrl).toMatch(/^https:\/\/www\.bps\.go\.id\//);

    const rls = getNationalIndicatorInsight("rls");
    expect(rls.bestRankedEntry?.provinceName).toBe("DKI Jakarta");
    expect(rls.lowestEntry?.provinceName).toBe("Papua Pegunungan");
    expect(rls.officialIndonesiaValue).toBe(9.07);

    const uhh = getNationalIndicatorInsight("uhh");
    expect(uhh.bestRankedEntry?.provinceName).toBe("DKI Jakarta");
    expect(uhh.lowestEntry?.provinceName).toBe("Papua Pegunungan");
    expect(uhh.officialIndonesiaValue).toBe(74.47);
  });

  it("builds province profile rows with exact rank, benchmark delta, and source", () => {
    const lampungRows = getProvinceProfileRows("18");
    expect(lampungRows).toHaveLength(3);
    expect(lampungRows[0]?.observation?.raw_value_precision).toBe("10.00");
    expect(lampungRows[0]?.deltaFromIndonesia).toBe(1.53);
    expect(lampungRows[0]?.relativePositionText).toContain("di atas");
    expect(lampungRows[1]?.observation?.raw_value_precision).toBe("8.61");
    expect(lampungRows[1]?.deltaFromIndonesia).toBe(-0.46);
    expect(lampungRows[2]?.observation?.raw_value_precision).toBe("74.71");
    expect(lampungRows[2]?.deltaFromIndonesia).toBe(0.24);
    expect(PAPUA_EXPANSION_BPS_CODES.size).toBe(6);
  });

  it("generates factual non-causal comparison narratives and handles unknown provinces safely", () => {
    const cmp = getNationalComparisonInterpretation("31", "97", "rls");
    expect(cmp.containsCausalClaim).toBe(false);
    expect(cmp.statement).toContain("DKI Jakarta");
    expect(cmp.statement).toContain("Papua Pegunungan");
    expect(cmp.statement).toContain("7,29 Tahun");
    expect(cmp.statement).toContain("tidak menjelaskan faktor penyebabnya");

    const invalid = getNationalComparisonInterpretation("31", "00", "rls");
    expect(invalid.statement).toContain("belum dapat dihitung");
  });

  it("computes descriptive Pearson r across 38 provinces without claiming causation", () => {
    const corrPovUhh = getNationalPairwiseCorrelation("kemiskinan", "uhh");
    expect(corrPovUhh.n).toBe(38);
    expect(corrPovUhh.pearsonR).not.toBeNull();
    expect(corrPovUhh.pearsonR!).toBeLessThan(0);
    expect(corrPovUhh.containsCausalClaim).toBe(false);

    const corrRlsUhh = getNationalPairwiseCorrelation("rls", "uhh");
    expect(corrRlsUhh.n).toBe(38);
    expect(corrRlsUhh.pearsonR!).toBeGreaterThan(0);
  });
});
