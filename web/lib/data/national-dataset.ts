/**
 * ARUNIKA — National 2025 Dataset Access Layer & Visualization Prep (Phase 2)
 *
 * Read-only, deeply frozen access layer over `national-2025.generated.json`
 * (38 Indonesian provinces × 3 methodology-matched BPS indicators = 114 verified
 * observations + 3 official BPS Indonesia reference benchmarks).
 *
 * Strictly preserves:
 * - Official BPS national reference values (population-weighted) SEPARATE from
 *   unweighted simple arithmetic means across the 38 provinces.
 * - Explicit missing-data visibility (`null` never converted to `0`).
 * - Full per-observation source attribution (URL, table name, retrieval date).
 * - Seamless adaptation into Phase 1's 6-layer `DatasetContractBundle`.
 */

import type { IndicatorId } from "@/types/data.types";
import type {
  AnalyticsOutputContract,
  DatasetContractBundle,
  DatasetMetadataContract,
  ProcessedObservationRecord,
  RawDataLayerDescriptor,
  ValidationReportContract,
} from "@/types/national-data.types";
import { NATIONAL_REGION_ID } from "@/lib/data/region-registry";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { calculateAverageRanks, calculateMax, calculateMean, calculateMin, calculateRange } from "@/lib/data/statistics";
import rawNationalJson from "@/lib/data/generated/national-2025.generated.json";

export interface NationalProvinceEntry {
  readonly region_id: string;
  readonly bps_code: string;
  readonly kemendagri_code: string;
  readonly name: string;
  readonly official_bps_name: string;
  readonly island_group: string;
  readonly periode_bps: string;
  readonly periode_pum: string;
}

export interface NationalBenchmarkEntry {
  readonly indicator_id: IndicatorId;
  readonly official_name: string;
  readonly reference_year: number;
  readonly reference_period: string;
  readonly value: number | null;
  readonly raw_value_precision: string | null;
  readonly unit: "persen" | "tahun";
  readonly display_unit: "%" | "Tahun";
  readonly methodology: string;
  readonly source_url: string;
  readonly source_table_name: string;
  readonly last_updated: string;
  readonly retrieval_date: string;
}

export interface NationalObservationEntry {
  readonly region_id: string;
  readonly province_bps_code: string;
  readonly province_kemendagri_code: string;
  readonly province_name: string;
  readonly island_group: string;
  readonly indicator_id: IndicatorId;
  readonly indicator_official_name: string;
  readonly reference_year: number;
  readonly reference_period: string;
  readonly value: number | null;
  readonly raw_value_precision: string | null;
  readonly value_state: "present" | "missing";
  readonly unit: "persen" | "tahun";
  readonly display_unit: "%" | "Tahun";
  readonly methodology: string;
  readonly source_url: string;
  readonly source_table_name: string;
  readonly last_updated: string;
  readonly retrieval_date: string;
  readonly verification_status: "verified" | "missing_unverified";
  readonly missing_reason: string | null;
}

export interface National2025DatasetPayload {
  readonly dataset_id: string;
  readonly dataset_version: string;
  readonly schema_version: string;
  readonly geography_era: "indonesia-38-post2022";
  readonly boundary_version: string;
  readonly reference_year: 2025;
  readonly retrieval_date: string;
  readonly source_checksums_sha256: Readonly<Record<string, string>>;
  readonly excluded_non_matching_urls: readonly {
    readonly url: string;
    readonly reason: string;
    readonly replaced_with: string;
  }[];
  readonly summary: {
    readonly province_count: number;
    readonly indicator_count: number;
    readonly expected_max_observations: number;
    readonly verified_observations: number;
    readonly missing_observations: number;
    readonly is_complete_panel: boolean;
  };
  readonly provinces: readonly NationalProvinceEntry[];
  readonly national_benchmarks: readonly NationalBenchmarkEntry[];
  readonly observations: readonly NationalObservationEntry[];
}

function deepFreeze<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === "object") {
    Object.freeze(value);
    for (const prop of Object.values(value as Record<string, unknown>)) {
      if (prop !== null && typeof prop === "object" && !Object.isFrozen(prop)) {
        deepFreeze(prop);
      }
    }
  }
  return value;
}

const FROZEN_NATIONAL = deepFreeze(
  rawNationalJson as unknown as National2025DatasetPayload
);

export function loadNational2025Payload(): Readonly<National2025DatasetPayload> {
  return FROZEN_NATIONAL;
}

export function getNationalProvinces2025(): readonly NationalProvinceEntry[] {
  return FROZEN_NATIONAL.provinces;
}

export function getNationalObservations2025(
  indicatorId?: IndicatorId
): readonly NationalObservationEntry[] {
  if (!indicatorId) return FROZEN_NATIONAL.observations;
  return Object.freeze(
    FROZEN_NATIONAL.observations.filter((o) => o.indicator_id === indicatorId)
  );
}

export function getNationalObservation2025(
  provinceBpsCode: string,
  indicatorId: IndicatorId
): NationalObservationEntry | null {
  const code = provinceBpsCode.trim();
  return (
    FROZEN_NATIONAL.observations.find(
      (o) => o.province_bps_code === code && o.indicator_id === indicatorId
    ) ?? null
  );
}

export function getNationalReferenceBenchmark(
  indicatorId: IndicatorId
): NationalBenchmarkEntry | null {
  return (
    FROZEN_NATIONAL.national_benchmarks.find(
      (b) => b.indicator_id === indicatorId
    ) ?? null
  );
}

export function getNationalSourceAttributions(): readonly {
  readonly indicatorId: IndicatorId;
  readonly officialName: string;
  readonly sourceTableName: string;
  readonly sourceUrl: string;
  readonly referencePeriod: string;
  readonly lastUpdated: string;
  readonly retrievalDate: string;
}[] {
  return Object.freeze(
    FROZEN_NATIONAL.national_benchmarks.map((b) =>
      Object.freeze({
        indicatorId: b.indicator_id,
        officialName: b.official_name,
        sourceTableName: b.source_table_name,
        sourceUrl: b.source_url,
        referencePeriod: b.reference_period,
        lastUpdated: b.last_updated,
        retrievalDate: b.retrieval_date,
      })
    )
  );
}

export interface NationalRankingEntry {
  readonly rank: number | null;
  readonly provinceBpsCode: string;
  readonly provinceName: string;
  readonly islandGroup: string;
  readonly value: number | null;
  readonly rawValuePrecision: string | null;
  readonly deltaFromOfficialIndonesia: number | null;
  readonly verificationStatus: "verified" | "missing_unverified";
}

/**
 * Deterministic tie-safe ranking across 38 provinces (uses existing
 * `calculateAverageRanks` helper). Missing values receive `rank: null`.
 */
export function getNationalIndicatorRanking(
  indicatorId: IndicatorId
): readonly NationalRankingEntry[] {
  const obs = getNationalObservations2025(indicatorId);
  const direction = INDICATOR_DEFINITIONS[indicatorId].preferredDirection;
  const benchmark = getNationalReferenceBenchmark(indicatorId)?.value ?? null;

  const rankMap = calculateAverageRanks(
    obs.map((o) => ({ key: o.province_bps_code, value: o.value })),
    direction
  );

  return Object.freeze(
    [...obs]
      .map((o) => ({
        rank: rankMap.get(o.province_bps_code) ?? null,
        provinceBpsCode: o.province_bps_code,
        provinceName: o.province_name,
        islandGroup: o.island_group,
        value: o.value,
        rawValuePrecision: o.raw_value_precision,
        deltaFromOfficialIndonesia:
          o.value !== null && benchmark !== null
            ? Number((o.value - benchmark).toFixed(6))
            : null,
        verificationStatus: o.verification_status,
      }))
      .sort((a, b) => {
        if (a.rank === null && b.rank === null) {
          return a.provinceBpsCode.localeCompare(b.provinceBpsCode);
        }
        if (a.rank === null) return 1;
        if (b.rank === null) return -1;
        return a.rank - b.rank || a.provinceBpsCode.localeCompare(b.provinceBpsCode);
      })
  );
}

export interface NationalProvinceComparison {
  readonly indicatorId: IndicatorId;
  readonly provinceA: NationalObservationEntry | null;
  readonly provinceB: NationalObservationEntry | null;
  readonly differenceAMinusB: number | null;
  readonly officialIndonesiaValue: number | null;
}

export function compareNationalProvinces(
  bpsCodeA: string,
  bpsCodeB: string,
  indicatorId: IndicatorId
): NationalProvinceComparison {
  const a = getNationalObservation2025(bpsCodeA, indicatorId);
  const b = getNationalObservation2025(bpsCodeB, indicatorId);
  const diff =
    a?.value !== null &&
    a?.value !== undefined &&
    b?.value !== null &&
    b?.value !== undefined
      ? Number((a.value - b.value).toFixed(6))
      : null;

  return Object.freeze({
    indicatorId,
    provinceA: a,
    provinceB: b,
    differenceAMinusB: diff,
    officialIndonesiaValue:
      getNationalReferenceBenchmark(indicatorId)?.value ?? null,
  });
}

export interface RegionalDistributionRow {
  readonly islandGroup: string;
  readonly provinceCount: number;
  readonly validCount: number;
  readonly missingCount: number;
  /** Simple unweighted arithmetic mean across provinces in this island group. */
  readonly simpleMean: number | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly range: number | null;
}

/**
 * Computes regional distribution summary per island group.
 * Explicitly labels `simpleMean` as unweighted (NOT population-weighted).
 */
export function getNationalRegionalDistribution(
  indicatorId: IndicatorId
): readonly RegionalDistributionRow[] {
  const obs = getNationalObservations2025(indicatorId);
  const groups = new Map<string, NationalObservationEntry[]>();
  for (const o of obs) {
    const bucket = groups.get(o.island_group) ?? [];
    bucket.push(o);
    groups.set(o.island_group, bucket);
  }

  return Object.freeze(
    Array.from(groups.entries()).map(([islandGroup, items]) => {
      const vals = items.map((i) => i.value);
      const validCount = vals.filter((v) => v !== null && Number.isFinite(v)).length;
      return Object.freeze({
        islandGroup,
        provinceCount: items.length,
        validCount,
        missingCount: items.length - validCount,
        simpleMean:
          calculateMean(vals) !== null
            ? Number((calculateMean(vals) as number).toFixed(6))
            : null,
        min: calculateMin(vals),
        max: calculateMax(vals),
        range: calculateRange(vals),
      });
    })
  );
}

export function getNationalMissingDataReport(): {
  readonly totalSlots: number;
  readonly verifiedCount: number;
  readonly missingCount: number;
  readonly missingItems: readonly {
    readonly provinceBpsCode: string;
    readonly provinceName: string;
    readonly indicatorId: IndicatorId;
    readonly reason: string | null;
  }[];
} {
  const missingItems = FROZEN_NATIONAL.observations
    .filter((o) => o.value === null || o.verification_status !== "verified")
    .map((o) =>
      Object.freeze({
        provinceBpsCode: o.province_bps_code,
        provinceName: o.province_name,
        indicatorId: o.indicator_id,
        reason: o.missing_reason,
      })
    );

  return Object.freeze({
    totalSlots: FROZEN_NATIONAL.observations.length,
    verifiedCount: FROZEN_NATIONAL.summary.verified_observations,
    missingCount: missingItems.length,
    missingItems: Object.freeze(missingItems),
  });
}

/**
 * Adapts the verified 38-province 2025 national dataset directly into Phase 1's
 * 6-layer `DatasetContractBundle` so region-agnostic readers consume it cleanly
 * without modifying UI components.
 */
export function createNationalDatasetContractBundle(): DatasetContractBundle {
  const raw: RawDataLayerDescriptor = Object.freeze({
    layerId: "arunika-national-2025-raw",
    sourceSystem: "BPS RI Statistical Tables (www.bps.go.id) & BPS SIG API",
    retrievalDate: FROZEN_NATIONAL.retrieval_date,
    fileCount: Object.keys(FROZEN_NATIONAL.source_checksums_sha256).length,
    checksumsByLogicalKey: FROZEN_NATIONAL.source_checksums_sha256,
    restrictedFromPublic: true,
    note: "Raw snapshot disimpan di data/raw/national/ (bukan web/public/).",
  });

  const processed: readonly ProcessedObservationRecord[] = Object.freeze(
    FROZEN_NATIONAL.observations.map((o) =>
      Object.freeze({
        datasetId: FROZEN_NATIONAL.dataset_id,
        regionId: o.region_id,
        regionCode: o.province_bps_code,
        regionCodeStatus: "current" as const,
        regionName: o.province_name,
        adminLevel: "province" as const,
        parentRegionId: NATIONAL_REGION_ID,
        indicatorId: o.indicator_id,
        year: o.reference_year,
        period: o.reference_period,
        periodGranularity:
          o.indicator_id === "kemiskinan" ? ("march" as const) : ("annual" as const),
        value: o.value,
        rawValuePrecision: o.raw_value_precision,
        valueState: o.value_state,
        unit: o.unit,
        source: `${o.source_table_name} (${o.source_url})`,
        boundaryVersion: FROZEN_NATIONAL.boundary_version,
      })
    )
  );

  const metadata: DatasetMetadataContract = Object.freeze({
    datasetId: FROZEN_NATIONAL.dataset_id,
    datasetVersion: FROZEN_NATIONAL.dataset_version,
    schemaVersion: FROZEN_NATIONAL.schema_version,
    title: "Dataset Nasional 38 Provinsi Indonesia (2025)",
    granularity: "province",
    coverageScope: "38 Provinsi di Indonesia (snapshot 2025 pasca-pemekaran Papua)",
    coveredRegionIds: Object.freeze(
      FROZEN_NATIONAL.provinces.map((p) => p.region_id)
    ),
    yearsCovered: Object.freeze([2025]),
    indicatorIds: Object.freeze(["kemiskinan", "rls", "uhh"]),
    sourceOrganizations: Object.freeze(["Badan Pusat Statistik Republik Indonesia"]),
    sourceCsvSha256: null,
    collectedAt: FROZEN_NATIONAL.retrieval_date,
    status: "verified_active",
    isCompletePanel: FROZEN_NATIONAL.summary.is_complete_panel,
    expectedObservations: FROZEN_NATIONAL.summary.expected_max_observations,
    actualObservations: FROZEN_NATIONAL.summary.verified_observations,
    missingObservations: FROZEN_NATIONAL.summary.missing_observations,
    missingValuePolicy: "preserve_null_no_interpolation",
    boundaryCompatibility: Object.freeze({
      boundaryVersion: FROZEN_NATIONAL.boundary_version,
      referenceYear: 2025,
      supportsHistoricalSplits: false,
      disclaimer:
        "Snapshot 2025 menggunakan batas 38 provinsi pasca-pemekaran Papua 2022. Tidak boleh dibandingkan langsung dengan panel historis 34 provinsi tanpa crosswalk resmi BPS.",
    }),
    provenanceNotes: Object.freeze([
      "Seluruh 114 observasi diverifikasi langsung dari tabel resmi www.bps.go.id (bukan potongan pencarian).",
      "Angka nasional Indonesia (8,47%; 9,07 Tahun; 74,47 Tahun) merupakan angka resmi BPS berbobot penduduk dan disimpan terpisah dari rata-rata sederhana 38 provinsi.",
    ]),
  });

  const analytics: AnalyticsOutputContract = Object.freeze({
    analyticsId: "arunika-national-2025-analytics",
    datasetId: FROZEN_NATIONAL.dataset_id,
    datasetVersion: FROZEN_NATIONAL.dataset_version,
    generatedAt: FROZEN_NATIONAL.retrieval_date,
    methodLabel: "Peringkat deterministik & distribusi wilayah pulau dari data BPS 2025",
    isOfficialBpsRelease: false,
    disclaimer:
      "Ringkasan peringkat dan rata-rata sederhana wilayah dihitung oleh ARUNIKA dari data BPS, bukan rilis resmi BPS.",
    payload: null,
  });

  const validation: ValidationReportContract = Object.freeze({
    reportId: `validation-${FROZEN_NATIONAL.dataset_id}`,
    datasetId: FROZEN_NATIONAL.dataset_id,
    datasetVersion: FROZEN_NATIONAL.dataset_version,
    gateEvaluationStatus: "delegated_to_validate_data",
    passed: null,
    gateCount: 8,
    passedGates: null,
    failedGates: null,
    totalIssues: null,
    metrics: Object.freeze({
      totalObservations: FROZEN_NATIONAL.observations.length,
      distinctRegions: FROZEN_NATIONAL.provinces.length,
      distinctYears: 1,
      distinctIndicators: FROZEN_NATIONAL.summary.indicator_count,
      missingObservations: FROZEN_NATIONAL.summary.missing_observations,
      duplicateCombinations: 0,
    }),
    issues: Object.freeze([]),
  });

  return Object.freeze({
    raw,
    processed,
    metadata,
    geographic: null,
    analytics,
    validation,
  });
}
