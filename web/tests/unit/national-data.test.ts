import { describe, expect, it } from "vitest";
import {
  compareNationalProvinces,
  createDatasetReader,
  createLampungLegacyDatasetBundle,
  createNationalDatasetContractBundle,
  evaluateNationalEraComparability,
  getNationalIndicatorRanking,
  getNationalMissingDataReport,
  getNationalObservation2025,
  getNationalObservations2025,
  getNationalProvinces2025,
  getNationalReferenceBenchmark,
  getNationalRegionalDistribution,
  getNationalSourceAttributions,
  getRecommendedGeographyEra,
  loadNational2025Payload,
  validateGroundedAiEnvelope,
  buildUnavailableDataResponse,
} from "@/lib/data";

describe("ARUNIKA National 2025 Dataset (Phase 2)", () => {
  it("loads 38 unique verified provinces with exact BPS & Kemendagri Papua codes", () => {
    const payload = loadNational2025Payload();
    const provinces = getNationalProvinces2025();

    expect(provinces).toHaveLength(38);
    expect(new Set(provinces.map((p) => p.bps_code)).size).toBe(38);
    expect(new Set(provinces.map((p) => p.region_id)).size).toBe(38);
    expect(payload.summary.verified_observations).toBe(114);
    expect(payload.summary.missing_observations).toBe(0);
    expect(payload.summary.is_complete_panel).toBe(true);

    // BPS vs Kemendagri code distinction verified from BPS SIG API
    const byName = new Map(provinces.map((p) => [p.name, p]));
    expect(byName.get("Papua Barat")?.bps_code).toBe("91");
    expect(byName.get("Papua Barat")?.kemendagri_code).toBe("92");
    expect(byName.get("Papua Barat Daya")?.bps_code).toBe("92");
    expect(byName.get("Papua Barat Daya")?.kemendagri_code).toBe("96");
    expect(byName.get("Papua")?.bps_code).toBe("94");
    expect(byName.get("Papua")?.kemendagri_code).toBe("91");
    expect(byName.get("Papua Selatan")?.bps_code).toBe("95");
    expect(byName.get("Papua Selatan")?.kemendagri_code).toBe("93");
    expect(byName.get("Papua Tengah")?.bps_code).toBe("96");
    expect(byName.get("Papua Tengah")?.kemendagri_code).toBe("94");
    expect(byName.get("Papua Pegunungan")?.bps_code).toBe("97");
    expect(byName.get("Papua Pegunungan")?.kemendagri_code).toBe("95");
  });

  it("preserves exact 2025 BPS verified values, methodology, and source provenance", () => {
    const obs = getNationalObservations2025();
    expect(obs).toHaveLength(114);
    for (const o of obs) {
      expect(o.verification_status).toBe("verified");
      expect(o.source_url).toMatch(/^https:\/\/www\.bps\.go\.id\//);
      expect(o.source_table_name.length).toBeGreaterThan(10);
      expect(o.retrieval_date).toBe("2026-12-26");
    }

    // Official BPS national benchmarks
    expect(getNationalReferenceBenchmark("kemiskinan")?.value).toBe(8.47);
    expect(getNationalReferenceBenchmark("rls")?.value).toBe(9.07);
    expect(getNationalReferenceBenchmark("uhh")?.value).toBe(74.47);

    // Lampung cross-checks (verified against BPS province values)
    expect(getNationalObservation2025("18", "kemiskinan")?.raw_value_precision).toBe("10.00");
    expect(getNationalObservation2025("18", "rls")?.raw_value_precision).toBe("8.61");
    expect(getNationalObservation2025("18", "uhh")?.raw_value_precision).toBe("74.71");

    // Extremes sanity check from official tables
    expect(getNationalObservation2025("51", "kemiskinan")?.value).toBe(3.72); // Bali lowest
    expect(getNationalObservation2025("97", "kemiskinan")?.value).toBe(30.03); // Papua Pegunungan highest
    expect(getNationalObservation2025("31", "rls")?.value).toBe(11.59); // DKI Jakarta highest
    expect(getNationalObservation2025("97", "rls")?.raw_value_precision).toBe("4.30"); // Papua Pegunungan lowest
    expect(getNationalObservation2025("31", "uhh")?.value).toBe(76.27); // DKI Jakarta highest
    expect(getNationalObservation2025("97", "uhh")?.value).toBe(67.55); // Papua Pegunungan lowest

    // Methodology guardrails (March poverty, RLS 25+ Metode Baru, UHH LF SP2020 combined)
    expect(getNationalObservation2025("18", "kemiskinan")?.reference_period).toBe("Maret 2025");
    expect(getNationalObservation2025("18", "rls")?.methodology).toContain("Metode Baru");
    expect(getNationalObservation2025("18", "rls")?.methodology).not.toContain("15 Tahun");
    expect(getNationalObservation2025("18", "uhh")?.methodology).toContain("SP2020");
    expect(getNationalSourceAttributions()).toHaveLength(3);
  });

  it("supports visualization-prep ranking, comparison, regional distribution, and contract reader", () => {
    const povRanking = getNationalIndicatorRanking("kemiskinan");
    expect(povRanking).toHaveLength(38);
    expect(povRanking[0]?.provinceName).toBe("Bali");
    expect(povRanking[0]?.rank).toBe(1);
    expect(povRanking[37]?.provinceName).toBe("Papua Pegunungan");

    const cmp = compareNationalProvinces("31", "97", "rls");
    expect(cmp.differenceAMinusB).toBe(7.29);
    expect(cmp.officialIndonesiaValue).toBe(9.07);

    const dist = getNationalRegionalDistribution("uhh");
    expect(dist.reduce((acc, g) => acc + g.provinceCount, 0)).toBe(38);

    const missing = getNationalMissingDataReport();
    expect(missing.totalSlots).toBe(114);
    expect(missing.missingCount).toBe(0);

    // Works seamlessly through Phase 1 DatasetContractBundle reader
    const reader = createDatasetReader(createNationalDatasetContractBundle());
    expect(reader.getObservations().count).toBe(114);
    expect(reader.getObservation("id-prov-lampung", "kemiskinan", 2025).record?.value).toBe(10.0);

    // Legacy Lampung dataset remains completely intact (225 rows)
    const legacyReader = createDatasetReader(createLampungLegacyDatasetBundle());
    expect(legacyReader.getObservations().count).toBe(225);
  });
});

describe("ARUNIKA Historical Era Strategy & AI Safety Contract (Phase 2)", () => {
  it("blocks incompatible comparisons across the 2022 Papua boundary", () => {
    expect(
      evaluateNationalEraComparability(
        "indonesia-38-post2022",
        "indonesia-38-post2022"
      ).comparable
    ).toBe(true);
    expect(
      evaluateNationalEraComparability(
        "indonesia-34-pre2022",
        "indonesia-38-post2022"
      ).comparable
    ).toBe(false);
    expect(getRecommendedGeographyEra(2021).provinceCount).toBe(34);
    expect(getRecommendedGeographyEra(2022).warning).not.toBeNull();
    expect(getRecommendedGeographyEra(2025).provinceCount).toBe(38);
  });

  it("enforces strict AI grounding citations and forbids causal/policy fabrication", () => {
    const valid = validateGroundedAiEnvelope({
      status: "grounded_ok",
      statement:
        "Pada Maret 2025, persentase penduduk miskin di Provinsi Lampung tercatat 10,00%, berada di atas angka nasional Indonesia (8,47%).",
      citations: [
        {
          provinceBpsCode: "18",
          provinceName: "Lampung",
          indicatorId: "kemiskinan",
          indicatorOfficialName: "Persentase Penduduk Miskin",
          referenceYear: 2025,
          referencePeriod: "Maret 2025",
          value: 10.0,
          rawValuePrecision: "10.00",
          unit: "persen",
          sourceTableName: "Jumlah dan Persentase Penduduk Miskin Menurut Provinsi, 2025",
          sourceUrl: "https://www.bps.go.id/id/statistics-table/3/...",
          verificationStatus: "verified",
        },
      ],
      containsCausalClaim: false,
      containsPolicyRecommendation: false,
      missingDataDisclosed: false,
      methodologicalCaveats: [],
      disclaimer: "Descriptive only.",
    });
    expect(valid.valid).toBe(true);

    const invalid = validateGroundedAiEnvelope({
      status: "grounded_ok",
      statement:
        "Rendahnya RLS menyebabkan kemiskinan tinggi, sehingga pemerintah harus menaikkan anggaran pendidikan.",
      citations: [],
      containsCausalClaim: false,
      containsPolicyRecommendation: false,
      missingDataDisclosed: false,
      methodologicalCaveats: [],
      disclaimer: "Bad example.",
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.violations.some((v) => v.includes("AI_MISSING_CITATION"))).toBe(true);
    expect(invalid.violations.some((v) => v.includes("AI_CAUSAL_CLAIM_FORBIDDEN"))).toBe(true);
    expect(invalid.violations.some((v) => v.includes("AI_POLICY_PRESCRIPTION_FORBIDDEN"))).toBe(true);

    const unavailable = buildUnavailableDataResponse(
      "inflasi kabupaten/kota",
      "Belum termasuk cakupan dataset Phase 2."
    );
    expect(unavailable.status).toBe("unavailable_data");
    expect(unavailable.missingDataDisclosed).toBe(true);
  });
});
