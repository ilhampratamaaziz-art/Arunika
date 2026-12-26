import { describe, expect, it } from "vitest";
import {
  AUTHORITATIVE_SHA256_BASELINES,
  INDICATOR_DEFINITIONS,
} from "@/lib/data/constants";
import {
  getAllProvinces,
  getAllRegisteredRegions,
  getChildRegions,
  getHistoricalRegions,
  getHistoricalRelationsForRegion,
  getNationalRegistrySnapshot,
  getPendingVerificationProvinces,
  getRegionDataAvailability,
  getRegisteredRegionByBpsCode,
  getRegisteredRegionById,
  getVerifiedProvinces,
  LAMPUNG_PROVINCE_REGION_ID,
  NATIONAL_REGION_ID,
  resolveHistoricalRegionAtYear,
  toRegencyRegionId,
} from "@/lib/data/region-registry";
import {
  getIndicatorAvailabilityForScope,
  getIndicatorMethodologyChanges,
  getIndicatorRegistrySnapshot,
  getIndicatorsByDomain,
  getRegisteredIndicatorById,
  getRegisteredIndicators,
  registerIndicatorDefinition,
} from "@/lib/data/indicator-registry";
import {
  adaptValidationResult,
  checkDatasetBoundaryCompatibility,
  createDatasetReader,
  createLampungLegacyDatasetBundle,
  LAMPUNG_LEGACY_DATASET_ID,
} from "@/lib/data/dataset-contract";
import { getObservation, getObservationsByIndicatorAndYear } from "@/lib/data/queries";
import { summarizeObservations } from "@/lib/data/statistics";
import type {
  DatasetContractBundle,
  ExtensibleIndicatorDefinition,
} from "@/types/national-data.types";

describe("ARUNIKA Region Registry (Phase 1)", () => {
  it("models all 38 Indonesian provinces with verified BPS and Kemendagri codes", () => {
    const snapshot = getNationalRegistrySnapshot();
    const provinces = getAllProvinces();
    const verified = getVerifiedProvinces();
    const pending = getPendingVerificationProvinces();

    expect(snapshot.expectedProvinceCount).toBe(38);
    expect(provinces).toHaveLength(38);
    expect(snapshot.currentProvinceCount).toBe(38);
    expect(verified).toHaveLength(38);
    expect(pending).toHaveLength(0);
    expect(verified.every((p) => p.bpsCode !== null && p.kemendagriCode !== null)).toBe(true);
    expect(verified.every((p) => p.parentRegionId === NATIONAL_REGION_ID)).toBe(true);
    // Verify Papua BPS vs Kemendagri code distinction from BPS SIG API
    expect(getRegisteredRegionById("id-prov-papua-barat")?.bpsCode).toBe("91");
    expect(getRegisteredRegionById("id-prov-papua-barat")?.kemendagriCode).toBe("92");
    expect(getRegisteredRegionById("id-prov-papua")?.bpsCode).toBe("94");
    expect(getRegisteredRegionById("id-prov-papua")?.kemendagriCode).toBe("91");
    expect(getRegisteredRegionById("id-prov-papua-pegunungan")?.bpsCode).toBe("97");
    expect(getRegisteredRegionById("id-prov-papua-pegunungan")?.kemendagriCode).toBe("95");
    expect(
      snapshot.requiredReferenceSources.some((s) => s.status === "needed")
    ).toBe(true);
  });

  it("ensures unique region IDs and links all 15 verified Lampung regencies/cities", () => {
    const all = getAllRegisteredRegions();
    const uniqueIds = new Set(all.map((r) => r.regionId));
    expect(uniqueIds.size).toBe(all.length);

    const lampungChildren = getChildRegions(LAMPUNG_PROVINCE_REGION_ID);
    expect(lampungChildren).toHaveLength(15);
    expect(lampungChildren.every((c) => c.bpsCode !== null)).toBe(true);
    expect(
      lampungChildren.every((c) => c.verificationStatus === "verified_bps_code")
    ).toBe(true);

    expect(getRegisteredRegionByBpsCode("18")?.regionId).toBe(
      LAMPUNG_PROVINCE_REGION_ID
    );
    expect(getRegisteredRegionByBpsCode("1872")?.adminLevel).toBe("city");
    expect(getRegisteredRegionByBpsCode("1810")?.kemendagriCode).toBe("18.10");
    expect(getRegisteredRegionByBpsCode("9999")).toBeNull();
  });

  it("separates historical Papua entities and blocks silent cross-era assumptions", () => {
    const historical = getHistoricalRegions();
    expect(historical).toHaveLength(2);
    expect(historical.every((h) => h.codeStatus === "historical")).toBe(true);
    expect(historical.every((h) => h.temporalStatus === "split_source")).toBe(
      true
    );

    const papuaRels = getHistoricalRelationsForRegion("id-prov-papua-selatan");
    expect(papuaRels).toHaveLength(1);
    expect(papuaRels[0]?.effectiveYear).toBe(2022);
    expect(papuaRels[0]?.autoAggregateAllowed).toBe(false);
    expect(papuaRels[0]?.targetRegionIds).toHaveLength(4);

    const pbRels = getHistoricalRelationsForRegion("id-prov-papua-barat-daya");
    expect(pbRels).toHaveLength(1);
    expect(pbRels[0]?.effectiveYear).toBe(2022);
    expect(pbRels[0]?.autoAggregateAllowed).toBe(false);
    expect(pbRels[0]?.targetRegionIds).toEqual([
      "id-prov-papua-barat",
      "id-prov-papua-barat-daya",
    ]);

    const beforeSplit = resolveHistoricalRegionAtYear(
      "id-prov-papua-pegunungan",
      2021
    );
    expect(beforeSplit.status).toBe("split_caution_before_effective_year");
    expect(beforeSplit.relatedHistoricalRegions).toEqual([
      "id-prov-papua-pre2022",
    ]);

    const afterSplit = resolveHistoricalRegionAtYear(
      "id-prov-papua-pre2022",
      2024
    );
    expect(afterSplit.status).toBe("historical_entity_after_split");
    expect(afterSplit.relatedHistoricalRegions).toContain("id-prov-papua");

    expect(resolveHistoricalRegionAtYear("id-prov-lampung", 2025).status).toBe(
      "active_for_year"
    );
    expect(resolveHistoricalRegionAtYear("id-unknown", 2025).status).toBe(
      "unknown_region"
    );
  });

  it("never assumes all provinces have dataset coverage", () => {
    const bundle = createLampungLegacyDatasetBundle();
    expect(
      getRegionDataAvailability(toRegencyRegionId("1871"), bundle.metadata)
        .hasDataset
    ).toBe(true);
    expect(
      getRegionDataAvailability("id-prov-jawa-barat", bundle.metadata)
        .hasDataset
    ).toBe(false);
    expect(
      getRegionDataAvailability("id-prov-jawa-barat", bundle.metadata)
        .coverageLevel
    ).toBe("none");
    expect(getRegionDataAvailability("id-prov-aceh", null).hasDataset).toBe(
      false
    );
  });
});

describe("ARUNIKA Indicator Registry (Phase 1)", () => {
  it("preserves exact official definitions, units, and methodology breaks for initial 3 indicators", () => {
    const indicators = getRegisteredIndicators();
    expect(indicators).toHaveLength(3);

    const pov = getRegisteredIndicatorById("kemiskinan");
    expect(pov?.officialName).toBe(INDICATOR_DEFINITIONS.kemiskinan.officialName);
    expect(pov?.unit).toBe("persen");
    expect(pov?.sourceVariableRefs[0]?.variableId).toBe(36);

    const rls = getRegisteredIndicatorById("rls");
    expect(rls?.officialName).toBe(INDICATOR_DEFINITIONS.rls.officialName);
    expect(rls?.unit).toBe("tahun");
    expect(getIndicatorMethodologyChanges("rls")).toHaveLength(1);
    expect(getIndicatorMethodologyChanges("rls")[0]?.comparableAcrossBreak).toBe(
      false
    );

    const uhh = getRegisteredIndicatorById("uhh");
    expect(uhh?.officialName).toBe(INDICATOR_DEFINITIONS.uhh.officialName);
    expect(getIndicatorMethodologyChanges("uhh")[0]?.bpsVariableIdBefore).toBe(
      43
    );
    expect(getIndicatorMethodologyChanges("uhh")[0]?.bpsVariableIdAfter).toBe(
      241
    );

    expect(getIndicatorsByDomain("pendidikan").map((i) => i.id)).toEqual(["rls"]);
    expect(
      getIndicatorAvailabilityForScope("kemiskinan", "regency_subset")[0]?.status
    ).toBe("available");
    expect(
      getIndicatorAvailabilityForScope("kemiskinan", "national")[0]?.status
    ).toBe("unavailable");
  });

  it("supports immutable extension with new indicators without mutating base registry", () => {
    const baseSnapshot = getIndicatorRegistrySnapshot();
    const customIndicator: ExtensibleIndicatorDefinition = {
      id: "ipm-planned",
      name: "Indeks Pembangunan Manusia",
      shortLabel: "IPM",
      officialName: "Indeks Pembangunan Manusia (Planned)",
      domain: "demografi",
      definition: "Placeholder metadata uji ekstensibilitas registry.",
      unit: "indeks",
      displayUnit: "Poin",
      changeUnit: "Poin",
      decimalPrecision: 2,
      preferredDirection: "higher",
      methodology: "Belum dimuat pada Fase 1.",
      sourceOrganization: "BPS RI",
      sourceVariableRefs: [],
      referencePeriod: "Tahunan",
      availability: [],
      methodologyChanges: [],
      prohibitedSubstitutions: [],
      verificationStatus: "pending_official_verification",
    };

    const extended = registerIndicatorDefinition(baseSnapshot, customIndicator);
    expect(extended.indicators).toHaveLength(4);
    expect(getRegisteredIndicators()).toHaveLength(3);
    expect(() =>
      registerIndicatorDefinition(extended, customIndicator)
    ).toThrow(/already registered/);
  });
});

describe("ARUNIKA Dataset Contract, Missing Values & Lampung Backward Compatibility", () => {
  it("separates all 6 architectural layers and preserves checksum & provenance", () => {
    const bundle = createLampungLegacyDatasetBundle();

    expect(bundle.raw.restrictedFromPublic).toBe(true);
    expect(bundle.raw.checksumsByLogicalKey.integratedProcessedCsv).toBe(
      AUTHORITATIVE_SHA256_BASELINES.integratedCsv
    );
    expect(bundle.metadata.datasetId).toBe(LAMPUNG_LEGACY_DATASET_ID);
    expect(bundle.metadata.status).toBe("legacy_baseline");
    expect(bundle.metadata.sourceCsvSha256).toBe(
      AUTHORITATIVE_SHA256_BASELINES.integratedCsv
    );
    expect(bundle.metadata.missingValuePolicy).toBe(
      "preserve_null_no_interpolation"
    );
    expect(bundle.geographic?.referenceYear).toBe(2025);
    expect(bundle.geographic?.featureCount).toBe(15);
    expect(bundle.analytics?.isOfficialBpsRelease).toBe(false);
    expect(bundle.validation.gateEvaluationStatus).toBe(
      "delegated_to_validate_data"
    );
    expect(bundle.validation.passed).toBeNull();
    expect(bundle.validation.metrics.totalObservations).toBe(225);
  });

  it("matches existing Lampung observations and descriptive stats identically", () => {
    const bundle = createLampungLegacyDatasetBundle();
    const reader = createDatasetReader(bundle);

    expect(reader.getObservations().count).toBe(225);
    expect(reader.getAvailableYears()).toEqual([2021, 2022, 2023, 2024, 2025]);
    expect(reader.getAvailableRegionIds()).toHaveLength(15);
    expect(reader.getMissingCount()).toBe(0);

    const legacyTanggamus = getObservation("Tanggamus", "kemiskinan", 2025);
    const adaptedTanggamus = reader.getObservation(
      toRegencyRegionId("1802"),
      "kemiskinan",
      2025
    );
    expect(adaptedTanggamus.status).toBe("ok");
    expect(adaptedTanggamus.record?.value).toBe(legacyTanggamus.record?.nilai);
    expect(adaptedTanggamus.record?.rawValuePrecision).toBe("10.10");

    const legacyMetroUhh = getObservation("Metro", "uhh", 2025);
    const adaptedMetroUhh = reader.getObservation(
      toRegencyRegionId("1872"),
      "uhh",
      2025
    );
    expect(adaptedMetroUhh.record?.value).toBe(legacyMetroUhh.record?.nilai);
    expect(adaptedMetroUhh.record?.value).toBe(75.86);

    const legacyPov2025 = getObservationsByIndicatorAndYear("kemiskinan", 2025);
    const legacyStats = summarizeObservations(legacyPov2025.data);
    const adaptedPov2025 = reader.getObservations({
      indicatorId: "kemiskinan",
      year: 2025,
    });
    const adaptedMean =
      adaptedPov2025.data.reduce((acc, r) => acc + (r.value ?? 0), 0) /
      adaptedPov2025.count;

    expect(adaptedPov2025.count).toBe(15);
    expect(Number(adaptedMean.toFixed(6))).toBe(
      Number((legacyStats.mean ?? 0).toFixed(6))
    );
    expect(Object.isFrozen(adaptedTanggamus.record)).toBe(true);
  });

  it("handles sparse national datasets and missing values without zero-filling or interpolation", () => {
    const syntheticSparseBundle: DatasetContractBundle = {
      raw: {
        layerId: "synthetic-test-raw",
        sourceSystem: "Test fixture",
        retrievalDate: "2026-12-26",
        fileCount: 0,
        checksumsByLogicalKey: {},
        restrictedFromPublic: true,
        note: "Synthetic unit test fixture (not official BPS data).",
      },
      processed: [
        {
          datasetId: "test-sparse-national",
          regionId: "id-prov-lampung",
          regionCode: "18",
          regionCodeStatus: "current",
          regionName: "Lampung",
          adminLevel: "province",
          parentRegionId: NATIONAL_REGION_ID,
          indicatorId: "kemiskinan",
          year: 2025,
          period: "2025",
          periodGranularity: "annual",
          value: null,
          rawValuePrecision: null,
          valueState: "missing",
          unit: "persen",
          source: "Test fixture",
          boundaryVersion: null,
        },
        {
          datasetId: "test-sparse-national",
          regionId: "id-prov-jawa-barat",
          regionCode: null,
          regionCodeStatus: "current",
          regionName: "Jawa Barat",
          adminLevel: "province",
          parentRegionId: NATIONAL_REGION_ID,
          indicatorId: "kemiskinan",
          year: 2025,
          period: "2025",
          periodGranularity: "annual",
          value: 7.5,
          rawValuePrecision: "7.50",
          valueState: "present",
          unit: "persen",
          source: "Test fixture",
          boundaryVersion: null,
        },
      ],
      metadata: {
        datasetId: "test-sparse-national",
        datasetVersion: "test-0.1.0",
        schemaVersion: "1.0.0-arunika-phase1",
        title: "Synthetic Sparse Fixture",
        granularity: "province",
        coverageScope: "Partial test subset",
        coveredRegionIds: ["id-prov-lampung", "id-prov-jawa-barat"],
        yearsCovered: [2021, 2025],
        indicatorIds: ["kemiskinan"],
        sourceOrganizations: ["Unit Test"],
        sourceCsvSha256: null,
        collectedAt: "2026-12-26",
        status: "planned_not_loaded",
        isCompletePanel: false,
        expectedObservations: 4,
        actualObservations: 2,
        missingObservations: 2,
        missingValuePolicy: "preserve_null_no_interpolation",
        boundaryCompatibility: {
          boundaryVersion: "boundary-2025",
          referenceYear: 2025,
          supportsHistoricalSplits: true,
          disclaimer: "Test boundary metadata.",
        },
        provenanceNotes: [],
      },
      geographic: null,
      analytics: null,
      validation: {
        reportId: "val-test",
        datasetId: "test-sparse-national",
        datasetVersion: "test-0.1.0",
        gateEvaluationStatus: "delegated_to_validate_data",
        passed: null,
        gateCount: 8,
        passedGates: null,
        failedGates: null,
        totalIssues: null,
        metrics: {
          totalObservations: 2,
          distinctRegions: 2,
          distinctYears: 1,
          distinctIndicators: 1,
          missingObservations: 1,
          duplicateCombinations: 0,
        },
        issues: [],
      },
    };

    const reader = createDatasetReader(syntheticSparseBundle);
    expect(reader.getMissingCount()).toBe(1);

    const missingObs = reader.getObservation(
      "id-prov-lampung",
      "kemiskinan",
      2025
    );
    expect(missingObs.status).toBe("missing_value");
    expect(missingObs.record?.value).toBeNull();
    expect(missingObs.record?.valueState).toBe("missing");

    const presentOnly = reader.getObservations({ includeMissing: false });
    expect(presentOnly.count).toBe(1);
    expect(presentOnly.data[0]?.regionId).toBe("id-prov-jawa-barat");

    const papuaBefore = reader.getObservation(
      "id-prov-papua-selatan",
      "kemiskinan",
      2021
    );
    expect(papuaBefore.status).toBe("unavailable");
    expect(papuaBefore.message).toContain("pemekaran");

    expect(
      checkDatasetBoundaryCompatibility(syntheticSparseBundle.metadata, 2025)
        .status
    ).toBe("exact_match");
    expect(
      checkDatasetBoundaryCompatibility(syntheticSparseBundle.metadata, 2021)
        .status
    ).toBe("historical_split_caution");
    expect(
      checkDatasetBoundaryCompatibility(
        createLampungLegacyDatasetBundle().metadata,
        2021
      ).status
    ).toBe("reference_only_locked");
    expect(getRegisteredRegionById("id-prov-papua-selatan")?.bpsCode).toBe("95");
    expect(getRegisteredRegionById("id-prov-papua-selatan")?.kemendagriCode).toBe("93");
    expect(getRegisteredRegionById("id-prov-papua-pre2022")?.bpsCode).toBeNull();
  });

  it("adapts validation gate reports accurately without changing pass/fail outcomes", () => {
    const adapted = adaptValidationResult("sample-ds", "v1", {
      passed: false,
      gateCount: 8,
      passedGates: 7,
      failedGates: 1,
      totalIssues: 1,
      gates: [
        {
          gate: "G5",
          name: "Gate 5",
          passed: false,
          checkedCount: 1,
          summary: "Failed",
          issues: [
            {
              gate: "G5",
              severity: "error",
              code: "G5_TEST",
              file: "sample.csv",
              recordRef: "row:2",
              message: "Invalid value",
              remediation: "Fix source",
            },
          ],
        },
      ],
      metrics: {
        totalObservations: 1,
        distinctRegions: 1,
        distinctYears: 1,
        distinctIndicators: 1,
        missingObservations: 0,
        duplicateCombinations: 0,
        geoFeatureCount: 0,
        geoMatchedIndicatorValues: 0,
      },
    });
    expect(adapted.gateEvaluationStatus).toBe("evaluated");
    expect(adapted.passed).toBe(false);
    expect(adapted.failedGates).toBe(1);
    expect(adapted.issues[0]?.code).toBe("G5_TEST");
  });
});
