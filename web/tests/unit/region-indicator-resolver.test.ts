import { describe, expect, it } from "vitest";
import {
  resolveRegionAndIndicator,
  buildResolverClarificationMessage,
} from "@/lib/ai/region-indicator-resolver";

describe("Tahap 1 — Shared Region & Indicator Resolver (TDD)", () => {
  it("1. maps alias 'sby' to Kota Surabaya (city, BPS 3578)", () => {
    const res = resolveRegionAndIndicator("berapa kemiskinan sby 2025?");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.region.bpsCode).toBe("3578");
      expect(res.region.kind).toBe("city");
      expect(res.region.parentProvinceBpsCode).toBe("35");
      expect(res.indicator.id).toBe("kemiskinan");
      expect(res.year).toBe(2025);
    }
  });

  it("2. maps alias 'jkt' to DKI Jakarta (province, BPS 31)", () => {
    const res = resolveRegionAndIndicator("brp kemiskinan jkt 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.region.bpsCode).toBe("31");
      expect(res.region.kind).toBe("province");
      expect(res.indicator.id).toBe("kemiskinan");
      expect(res.year).toBe(2025);
    }
  });

  it("3. maps alias 'jogja' to DI Yogyakarta (province, BPS 34) and distinguishes 'kota yogyakarta' (city, BPS 3471)", () => {
    const provRes = resolveRegionAndIndicator("kemiskinan jogja 2025");
    expect(provRes.status).toBe("resolved");
    if (provRes.status === "resolved") {
      expect(provRes.region.bpsCode).toBe("34");
      expect(provRes.region.kind).toBe("province");
    }

    const cityRes = resolveRegionAndIndicator("kemiskinan kota yogyakarta 2025");
    expect(cityRes.status).toBe("resolved");
    if (cityRes.status === "resolved") {
      expect(cityRes.region.bpsCode).toBe("3471");
      expect(cityRes.region.kind).toBe("city");
      expect(cityRes.region.parentProvinceBpsCode).toBe("34");
    }
  });

  it("4. maps alias 'jabar' to Jawa Barat (province, BPS 32)", () => {
    const res = resolveRegionAndIndicator("rls jabar 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.region.bpsCode).toBe("32");
      expect(res.region.kind).toBe("province");
      expect(res.indicator.id).toBe("rls");
    }
  });

  it("5. maps alias 'jatim' to Jawa Timur (province, BPS 35) and 'jateng' to Jawa Tengah (BPS 33)", () => {
    const jatim = resolveRegionAndIndicator("uhh jatim 2025");
    expect(jatim.status).toBe("resolved");
    if (jatim.status === "resolved") {
      expect(jatim.region.bpsCode).toBe("35");
      expect(jatim.region.kind).toBe("province");
      expect(jatim.indicator.id).toBe("uhh");
    }

    const jateng = resolveRegionAndIndicator("kemiskinan jateng 2025");
    expect(jateng.status).toBe("resolved");
    if (jateng.status === "resolved") {
      expect(jateng.region.bpsCode).toBe("33");
      expect(jateng.region.kind).toBe("province");
    }
  });

  it("6. returns ambiguous for bare 'Bandung' (Kota Bandung vs Kabupaten Bandung)", () => {
    const res = resolveRegionAndIndicator("kemiskinan bandung 2025");
    expect(res.status).toBe("ambiguous");
    if (res.status === "ambiguous") {
      const codes = res.candidates.map((c) => c.bpsCode);
      expect(codes).toContain("3204");
      expect(codes).toContain("3273");
      expect(res.candidates.every((c) => c.parentProvinceBpsCode !== "18")).toBe(true);
      const msg = buildResolverClarificationMessage(res);
      expect(msg.toLowerCase()).not.toContain("lampung");
      expect(msg.toLowerCase()).toMatch(/kota|kabupaten/);
    }
  });

  it("7. returns ambiguous for bare 'Bogor' (Kota Bogor vs Kabupaten Bogor)", () => {
    const res = resolveRegionAndIndicator("kemiskinan bogor 2025");
    expect(res.status).toBe("ambiguous");
    if (res.status === "ambiguous") {
      const codes = res.candidates.map((c) => c.bpsCode);
      expect(codes).toContain("3201");
      expect(codes).toContain("3271");
    }
  });

  it("8. resolves 'Kota Bandung' as city (BPS 3273)", () => {
    const res = resolveRegionAndIndicator("kemiskinan Kota Bandung 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.region.bpsCode).toBe("3273");
      expect(res.region.kind).toBe("city");
      expect(res.region.parentProvinceBpsCode).toBe("32");
    }
  });

  it("9. resolves 'Kabupaten Bandung' as regency (BPS 3204)", () => {
    const res = resolveRegionAndIndicator("kemiskinan Kabupaten Bandung 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.region.bpsCode).toBe("3204");
      expect(res.region.kind).toBe("regency");
      expect(res.region.parentProvinceBpsCode).toBe("32");
    }
  });

  it("10. resolves 'Kota Bogor' as city (BPS 3271)", () => {
    const res = resolveRegionAndIndicator("rls Kota Bogor 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.region.bpsCode).toBe("3271");
      expect(res.region.kind).toBe("city");
      expect(res.region.parentProvinceBpsCode).toBe("32");
    }
  });

  it("11. resolves 'Kabupaten Bogor' as regency (BPS 3201)", () => {
    const res = resolveRegionAndIndicator("rls Kabupaten Bogor 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.region.bpsCode).toBe("3201");
      expect(res.region.kind).toBe("regency");
      expect(res.region.parentProvinceBpsCode).toBe("32");
    }
  });

  it("12. returns not_found for unknown region without falling back to Lampung", () => {
    const res = resolveRegionAndIndicator("kemiskinan Kota Atlantis 2025");
    expect(res.status).toBe("not_found");
    if (res.status === "not_found") {
      const msg = buildResolverClarificationMessage(res);
      expect(msg.toLowerCase()).not.toContain("lampung");
    }
  });

  it("13. returns unsupported_indicator for 'pengangguran di Bogor' (never substitutes poverty)", () => {
    const res = resolveRegionAndIndicator("pengangguran di Kota Bogor 2025");
    expect(res.status).toBe("unsupported_indicator");
    if (res.status === "unsupported_indicator") {
      expect(res.unsupportedTerm.toLowerCase()).toContain("pengangguran");
    }
  });

  it("14. recognizes 'kemiskinan' as indicator kemiskinan", () => {
    const res = resolveRegionAndIndicator("kemiskinan Lampung 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.indicator.id).toBe("kemiskinan");
    }
  });

  it("15. maps 'pendidikan' to RLS with explicitAssumption note (no silent mapping)", () => {
    const res = resolveRegionAndIndicator("pendidikan Jawa Barat 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.indicator.id).toBe("rls");
      expect(res.indicator.explicitAssumption).toBeTruthy();
    }
  });

  it("16. does NOT silently coerce unsupported year 2019 to 2025", () => {
    const res = resolveRegionAndIndicator("kemiskinan Jawa Barat 2019");
    expect(res.status).toBe("unavailable_data");
    if (res.status === "unavailable_data") {
      expect(res.requestedYear).toBe(2019);
      expect(res.reason).toBe("unsupported_year");
    }
  });

  it("17. preserves Papua DOB null & lineage metadata for 2021–2023", () => {
    const res = resolveRegionAndIndicator("kemiskinan Papua Pegunungan 2022");
    expect(res.status).toBe("unavailable_data");
    if (res.status === "unavailable_data") {
      expect(res.region.bpsCode).toBe("97");
      expect(res.requestedYear).toBe(2022);
      expect(res.reason).toBe("papua_dob_null");
    }
  });

  it("18. never defaults to Lampung when no region or unknown indicator is given", () => {
    const unknownInd = resolveRegionAndIndicator("bagaimana kondisi Kota Surabaya 2025?");
    expect(unknownInd.status).toBe("unknown_indicator");
    if (unknownInd.status === "unknown_indicator") {
      expect(unknownInd.region.bpsCode).toBe("3578");
    }

    const noRegion = resolveRegionAndIndicator("berapa kemiskinan 2025?");
    expect(noRegion.status).toBe("needs_clarification");
  });

  it("19. returns missing_year when region and indicator are resolved without a year", () => {
    const res = resolveRegionAndIndicator("berapa kemiskinan Kota Surabaya");
    expect(res.status).toBe("missing_year");
    if (res.status === "missing_year") {
      expect(res.region.bpsCode).toBe("3578");
      expect(res.indicator.id).toBe("kemiskinan");
      expect(res.availableYears).toEqual([2021, 2022, 2023, 2024, 2025]);
    }
  });

  it("20. handles Bug A/B/C QA regressions (comparison unknown, compound explicit unknown, superlative -nya)", () => {
    // Bug A: comparison with two unknown regions -> not_found (no catalog region needed)
    const hogNarnia = resolveRegionAndIndicator("Bandingkan Hogwarts dengan Narnia");
    expect(hogNarnia.status).toBe("not_found");

    // Bug B: valid explicit cue followed by comparison + unknown explicit cue -> not_found
    const metroFiktif = resolveRegionAndIndicator("Kemiskinan Kota Metro dibandingkan Kabupaten Fiktif");
    expect(metroFiktif.status).toBe("not_found");

    // Mixed valid + unknown variants
    expect(resolveRegionAndIndicator("Kemiskinan Pesawaran dan Kota Atlantis").status).toBe("not_found");
    expect(resolveRegionAndIndicator("Bandingkan Bandar Lampung dengan Hogwarts").status).toBe("not_found");
    expect(resolveRegionAndIndicator("RLS Jawa Barat dan Provinsi Wakanda").status).toBe("not_found");

    // Bug C: superlatives with -nya suffix must NOT trigger false positive not_found
    for (const q of [
      "Kabupaten termiskinnya apa?",
      "Kabupaten tertingginya apa?",
      "Kabupaten terendahnya apa?",
      "Provinsi termiskinnya apa?",
      "Kabupaten terbesar apa?",
    ]) {
      expect(resolveRegionAndIndicator(q).status, `superlative "${q}"`).not.toBe("not_found");
    }

    // Valid anomaly check: both Pesawaran & Bandar Lampung are valid, missing indicator -> unknown_indicator
    const validCmp = resolveRegionAndIndicator("Bandingkan Pesawaran dengan Bandar Lampung");
    expect(validCmp.status).toBe("unknown_indicator");
    expect(resolveRegionAndIndicator("Kemiskinan Pesawaran sebelum dan sesudah pemekaran").status).toBe("missing_year");
    expect(resolveRegionAndIndicator("Kemiskinan Kota Metro dan Kabupaten Pringsewu").status).toBe("missing_year");
    expect(resolveRegionAndIndicator("RLS Jawa Barat dibandingkan Jawa Tengah").status).toBe("missing_year");
    expect(resolveRegionAndIndicator("10 provinsi dengan kemiskinan tertinggi tahun 2025").status).toBe("needs_clarification");
  });
});
