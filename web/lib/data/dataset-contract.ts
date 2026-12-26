/**
 * ARUNIKA — Dataset Contract & Lampung Legacy Adapter (Phase 1 Foundation)
 *
 * Separates the six architectural layers cleanly:
 *   1. Raw Data descriptor (checksums & provenance only)
 *   2. Processed observations (region-agnostic `ProcessedObservationRecord`)
 *   3. Dataset metadata (coverage, lifecycle, missing value policy, boundary meta)
 *   4. Geographic metadata (boundary version, CRS, supported historical years)
 *   5. Analytics output envelope (explicitly non-official)
 *   6. Validation report envelope (never fabricates gate pass results)
 *
 * Includes `createLampungLegacyDatasetBundle()` as an explicit, testable adapter
 * over the existing validated 225-observation Lampung dataset so numbers, precision,
 * and source checksums remain 100% untouched.
 */

import type { DataQualityResult } from "@/types/data.types";
import type {
  AnalyticsOutputContract,
  BoundaryCompatibilityCheckResult,
  DatasetContractBundle,
  DatasetContractReader,
  DatasetMetadataContract,
  DatasetQueryResponse,
  GeographicMetadataContract,
  ObservationFilter,
  PeriodGranularity,
  ProcessedObservationRecord,
  RawDataLayerDescriptor,
  SingleProcessedObservationResponse,
  ValidationReportContract,
} from "@/types/national-data.types";
import {
  AUTHORITATIVE_SHA256_BASELINES,
  DATASET_VERSION,
  WILKERSTAT_BOUNDARY_DISCLAIMER,
} from "@/lib/data/constants";
import {
  loadAllDatasetRecords,
  loadDatasetPayload,
  loadDatasetSummary,
  loadGeographic2025Summary,
} from "@/lib/data/dataset";
import {
  getRegisteredRegionById,
  LAMPUNG_PROVINCE_REGION_ID,
  resolveHistoricalRegionAtYear,
  toRegencyRegionId,
} from "@/lib/data/region-registry";
import { getRegisteredIndicatorById } from "@/lib/data/indicator-registry";

export const LAMPUNG_LEGACY_DATASET_ID =
  "lampung-bps-regency-2021-2025" as const;

export const NATIONAL_DATASET_SCHEMA_VERSION = "1.0.0-arunika-phase1" as const;

function resolvePeriodGranularity(indicatorId: string): PeriodGranularity {
  if (indicatorId === "kemiskinan") return "march";
  return "annual";
}

/**
 * Adapts a real `DataQualityResult` produced by `validate-data.ts` into the
 * contract's `ValidationReportContract` without altering pass/fail outcomes.
 */
export function adaptValidationResult(
  datasetId: string,
  datasetVersion: string,
  report: DataQualityResult
): ValidationReportContract {
  return Object.freeze({
    reportId: `validation-${datasetId}`,
    datasetId,
    datasetVersion,
    gateEvaluationStatus: "evaluated",
    passed: report.passed,
    gateCount: report.gateCount,
    passedGates: report.passedGates,
    failedGates: report.failedGates,
    totalIssues: report.totalIssues,
    metrics: Object.freeze({
      totalObservations: report.metrics.totalObservations,
      distinctRegions: report.metrics.distinctRegions,
      distinctYears: report.metrics.distinctYears,
      distinctIndicators: report.metrics.distinctIndicators,
      missingObservations: report.metrics.missingObservations,
      duplicateCombinations: report.metrics.duplicateCombinations,
    }),
    issues: Object.freeze(
      report.gates.flatMap((g) =>
        g.issues.map((i) =>
          Object.freeze({
            gate: i.gate,
            severity: i.severity,
            code: i.code,
            message: i.message,
            ...(i.recordRef ? { recordRef: i.recordRef } : {}),
          })
        )
      )
    ),
    sourceReport: report,
  });
}

/**
 * Checks whether a dataset's geographic boundary version matches a requested year,
 * surfacing explicit lock or split cautions instead of silently joining mismatched eras.
 */
export function checkDatasetBoundaryCompatibility(
  metadata: DatasetMetadataContract,
  requestedYear: number
): BoundaryCompatibilityCheckResult {
  const { boundaryVersion, referenceYear, supportsHistoricalSplits } =
    metadata.boundaryCompatibility;

  if (referenceYear === null || boundaryVersion === null) {
    return Object.freeze({
      status: "unverified",
      requestedYear,
      boundaryVersion,
      boundaryReferenceYear: referenceYear,
      message:
        "Versi batas geografis dataset belum terverifikasi untuk tahun yang diminta.",
    });
  }

  if (requestedYear === referenceYear) {
    return Object.freeze({
      status: "exact_match",
      requestedYear,
      boundaryVersion,
      boundaryReferenceYear: referenceYear,
      message: `Tahun ${requestedYear} cocok tepat dengan tahun referensi batas geografis (${boundaryVersion}).`,
    });
  }

  if (supportsHistoricalSplits) {
    return Object.freeze({
      status: "historical_split_caution",
      requestedYear,
      boundaryVersion,
      boundaryReferenceYear: referenceYear,
      message: `Tahun ${requestedYear} berbeda dari referensi batas ${referenceYear} (${boundaryVersion}). Pastikan crosswalk pemekaran wilayah historis diterapkan sebelum membandingkan antarperiode.`,
    });
  }

  return Object.freeze({
    status: "reference_only_locked",
    requestedYear,
    boundaryVersion,
    boundaryReferenceYear: referenceYear,
    message: `Geometri terkunci pada referensi ${referenceYear} (${boundaryVersion}); tidak tersedia batas historis terpisah untuk tahun ${requestedYear}.`,
  });
}

/**
 * Explicit backward-compatibility adapter wrapping the validated legacy Lampung
 * dataset (225 observations, 15 regencies/cities, 2021–2025) into the 6-layer
 * ARUNIKA national dataset contract without mutating any numbers or checksums.
 */
export function createLampungLegacyDatasetBundle(): DatasetContractBundle {
  const payload = loadDatasetPayload();
  const summary = loadDatasetSummary();
  const geoSummary = loadGeographic2025Summary();
  const legacyRecords = loadAllDatasetRecords();

  const raw: RawDataLayerDescriptor = Object.freeze({
    layerId: "lampung-bps-raw-layer",
    sourceSystem: "BPS Web API (Data Dinamis, domain 1800)",
    retrievalDate: payload.sourceCollectionDate,
    fileCount: Object.keys(AUTHORITATIVE_SHA256_BASELINES.rawBpsJson).length,
    checksumsByLogicalKey: Object.freeze({
      integratedProcessedCsv: AUTHORITATIVE_SHA256_BASELINES.integratedCsv,
      metadataJson: AUTHORITATIVE_SHA256_BASELINES.metadataJson,
      repairedWilkerstatGeoJson:
        AUTHORITATIVE_SHA256_BASELINES.repairedWilkerstatGeoJson,
      regionNameMappingCsv: AUTHORITATIVE_SHA256_BASELINES.regionNameMappingCsv,
    }),
    restrictedFromPublic: true,
    note: "Berkas raw BPS tetap berada di luar aset publik web/public/. Checksum di atas merujuk baseline terverifikasi repositori.",
  });

  const processed: readonly ProcessedObservationRecord[] = Object.freeze(
    legacyRecords.map((rec) =>
      Object.freeze({
        datasetId: LAMPUNG_LEGACY_DATASET_ID,
        regionId: toRegencyRegionId(rec.regionCode),
        regionCode: rec.regionCode,
        regionCodeStatus: "current" as const,
        regionName: rec.kabupaten_kota,
        adminLevel:
          rec.regionCode === "1871" || rec.regionCode === "1872"
            ? ("city" as const)
            : ("regency" as const),
        parentRegionId: LAMPUNG_PROVINCE_REGION_ID,
        indicatorId: rec.indicatorId,
        year: rec.tahun,
        period: String(rec.tahun),
        periodGranularity: resolvePeriodGranularity(rec.indicatorId),
        value: rec.nilai,
        rawValuePrecision: rec.rawValuePrecision,
        valueState: rec.valueState,
        unit: rec.satuan,
        source: rec.sumber,
        boundaryVersion: geoSummary.geometryPeriod,
      })
    )
  );

  const coveredRegionIds = Object.freeze(
    [...new Set(processed.map((r) => r.regionId))].sort()
  );
  const yearsCovered = Object.freeze([...summary.years]);
  const indicatorIds = Object.freeze(["kemiskinan", "rls", "uhh"]);

  const metadata: DatasetMetadataContract = Object.freeze({
    datasetId: LAMPUNG_LEGACY_DATASET_ID,
    datasetVersion: DATASET_VERSION,
    schemaVersion: NATIONAL_DATASET_SCHEMA_VERSION,
    title: "Dataset Historis BPS Kabupaten/Kota Provinsi Lampung (2021–2025)",
    granularity: "regency_city",
    coverageScope: "15 Kabupaten/Kota di Provinsi Lampung (legacy baseline)",
    coveredRegionIds,
    yearsCovered,
    indicatorIds,
    sourceOrganizations: Object.freeze([
      "Badan Pusat Statistik Republik Indonesia",
      "BPS Provinsi Lampung",
    ]),
    sourceCsvSha256: payload.sourceCsvSha256,
    collectedAt: payload.sourceCollectionDate,
    status: "legacy_baseline",
    isCompletePanel: summary.missingObservations === 0,
    expectedObservations: summary.totalObservations,
    actualObservations: processed.length,
    missingObservations: summary.missingObservations,
    missingValuePolicy: "preserve_null_no_interpolation",
    boundaryCompatibility: Object.freeze({
      boundaryVersion: geoSummary.geometryPeriod,
      referenceYear: geoSummary.referenceYear,
      supportsHistoricalSplits: false,
      disclaimer: WILKERSTAT_BOUNDARY_DISCLAIMER,
    }),
    provenanceNotes: Object.freeze([
      "Adapter kompatibilitas mundur terhadap dataset Lampung 225 observasi tanpa mengubah angka, presisi string desimal, maupun checksum berkas sumber.",
      "Dataset nasional 38 provinsi belum tersedia pada adapter ini; hanya mencakup 15 kabupaten/kota Provinsi Lampung.",
    ]),
  });

  const geographic: GeographicMetadataContract = Object.freeze({
    layerId: "lampung-wilkerstat-2025-p1",
    sourceOrganization: "Badan Pusat Statistik Republik Indonesia",
    datasetName:
      "Peta Wilayah Kerja Statistik (Wilkerstat) Tingkat Kabupaten/Kota 2025 Periode 1",
    sourceUrl: "https://sig.bps.go.id/peta-wilkerstat",
    period: geoSummary.geometryPeriod,
    crs: geoSummary.crs,
    geometryType: geoSummary.geometryType,
    adminLevel: "regency",
    featureCount: geoSummary.featureCount,
    geometrySimplified: geoSummary.geometrySimplified,
    boundaryVersion: geoSummary.geometryPeriod,
    referenceYear: geoSummary.referenceYear,
    supportsHistoricalYears: Object.freeze([]),
    legalBoundaryDisclaimer: WILKERSTAT_BOUNDARY_DISCLAIMER,
    verificationStatus: "verified",
  });

  const analytics: AnalyticsOutputContract = Object.freeze({
    analyticsId: "lampung-derived-analytics-v1",
    datasetId: LAMPUNG_LEGACY_DATASET_ID,
    datasetVersion: DATASET_VERSION,
    generatedAt: null,
    methodLabel:
      "Dihitung oleh pipeline deterministik dari data BPS Provinsi Lampung (domain 1800, var_id 36/243/241)",
    isOfficialBpsRelease: false,
    disclaimer:
      "Dihitung dari data BPS, bukan rilis resmi BPS. Modul analitik turunan tetap terpisah dari observasi mentah dan terproses.",
    payload: null,
  });

  const distinctYears = new Set(processed.map((r) => r.year)).size;
  const distinctIndicators = new Set(processed.map((r) => r.indicatorId)).size;
  const missingCount = processed.filter(
    (r) => r.value === null || r.valueState === "missing"
  ).length;

  const validation: ValidationReportContract = Object.freeze({
    reportId: `validation-${LAMPUNG_LEGACY_DATASET_ID}-summary`,
    datasetId: LAMPUNG_LEGACY_DATASET_ID,
    datasetVersion: DATASET_VERSION,
    gateEvaluationStatus: "delegated_to_validate_data",
    passed: null,
    gateCount: 8,
    passedGates: null,
    failedGates: null,
    totalIssues: null,
    metrics: Object.freeze({
      totalObservations: processed.length,
      distinctRegions: coveredRegionIds.length,
      distinctYears,
      distinctIndicators,
      missingObservations: missingCount,
      duplicateCombinations: summary.duplicateCombinations,
    }),
    issues: Object.freeze([]),
  });

  return Object.freeze({
    raw,
    processed,
    metadata,
    geographic,
    analytics,
    validation,
  });
}

function matchesFilter(
  record: ProcessedObservationRecord,
  filter?: ObservationFilter
): boolean {
  if (!filter) return true;
  if (filter.regionIds && !filter.regionIds.includes(record.regionId)) {
    return false;
  }
  if (
    filter.parentRegionId !== undefined &&
    record.parentRegionId !== filter.parentRegionId
  ) {
    return false;
  }
  if (
    filter.adminLevel !== undefined &&
    record.adminLevel !== filter.adminLevel
  ) {
    return false;
  }
  if (
    filter.indicatorId !== undefined &&
    record.indicatorId !== filter.indicatorId
  ) {
    return false;
  }
  if (filter.year !== undefined && record.year !== filter.year) {
    return false;
  }
  if (filter.period !== undefined && record.period !== filter.period) {
    return false;
  }
  if (
    filter.includeMissing === false &&
    (record.value === null || record.valueState === "missing")
  ) {
    return false;
  }
  return true;
}

/**
 * Region-agnostic read-only query reader over any compliant `DatasetContractBundle`.
 * Preserves missing/null values explicitly (never replaces null with 0 or interpolates).
 */
export function createDatasetReader<TAnalytics = unknown>(
  bundle: DatasetContractBundle<TAnalytics>
): DatasetContractReader {
  const { processed, metadata, geographic, validation } = bundle;

  return Object.freeze({
    getDatasetMetadata: () => metadata,
    getGeographicMetadata: () => geographic,
    getValidationSummary: () => validation,

    getObservations(
      filter?: ObservationFilter
    ): DatasetQueryResponse<ProcessedObservationRecord> {
      if (filter?.indicatorId && !getRegisteredIndicatorById(filter.indicatorId) && !metadata.indicatorIds.includes(filter.indicatorId)) {
        return Object.freeze({
          status: "unsupported_indicator",
          data: Object.freeze([]),
          count: 0,
          message: `Indikator '${filter.indicatorId}' tidak tersedia pada registry maupun dataset '${metadata.datasetId}'.`,
        });
      }
      if (
        filter?.year !== undefined &&
        metadata.yearsCovered.length > 0 &&
        !metadata.yearsCovered.includes(filter.year)
      ) {
        return Object.freeze({
          status: "unavailable_year",
          data: Object.freeze([]),
          count: 0,
          message: `Tahun ${filter.year} tidak tersedia pada dataset '${metadata.datasetId}'.`,
        });
      }
      const filtered = processed.filter((r) => matchesFilter(r, filter));
      return Object.freeze({
        status: filtered.length > 0 ? "ok" : "empty",
        data: Object.freeze(filtered),
        count: filtered.length,
      });
    },

    getObservation(
      regionId: string,
      indicatorId: string,
      year: number
    ): SingleProcessedObservationResponse {
      const trimmedRegion = regionId.trim();
      const trimmedIndicator = indicatorId.trim();

      const reg = getRegisteredRegionById(trimmedRegion);
      if (!reg && !metadata.coveredRegionIds.includes(trimmedRegion)) {
        return Object.freeze({
          status: "unknown_region",
          record: null,
          message: `Wilayah '${trimmedRegion}' tidak dikenal pada registry maupun dataset '${metadata.datasetId}'.`,
        });
      }

      if (
        !getRegisteredIndicatorById(trimmedIndicator) &&
        !metadata.indicatorIds.includes(trimmedIndicator)
      ) {
        return Object.freeze({
          status: "unsupported_indicator",
          record: null,
          message: `Indikator '${trimmedIndicator}' tidak dikenal pada registry maupun dataset '${metadata.datasetId}'.`,
        });
      }

      if (
        metadata.yearsCovered.length > 0 &&
        !metadata.yearsCovered.includes(year)
      ) {
        return Object.freeze({
          status: "unavailable_year",
          record: null,
          message: `Tahun ${year} tidak tersedia pada dataset '${metadata.datasetId}'.`,
        });
      }

      const found = processed.find(
        (r) =>
          r.regionId === trimmedRegion &&
          r.indicatorId === trimmedIndicator &&
          r.year === year
      );

      if (!found) {
        const histCheck = resolveHistoricalRegionAtYear(trimmedRegion, year);
        return Object.freeze({
          status: "unavailable",
          record: null,
          message:
            histCheck.status === "split_caution_before_effective_year" ||
            histCheck.status === "historical_entity_after_split"
              ? histCheck.note
              : `Observasi (${trimmedRegion}, ${trimmedIndicator}, ${year}) tidak tersedia pada dataset '${metadata.datasetId}'.`,
        });
      }

      if (found.value === null || found.valueState === "missing") {
        return Object.freeze({
          status: "missing_value",
          record: found,
          message: `Nilai observasi (${trimmedRegion}, ${trimmedIndicator}, ${year}) kosong/hilang dan tidak diubah menjadi nol.`,
        });
      }

      return Object.freeze({
        status: "ok",
        record: found,
      });
    },

    getAvailableYears(indicatorId?: string, regionId?: string): readonly number[] {
      const years = new Set<number>();
      for (const r of processed) {
        if (indicatorId !== undefined && r.indicatorId !== indicatorId) continue;
        if (regionId !== undefined && r.regionId !== regionId) continue;
        years.add(r.year);
      }
      return Object.freeze([...years].sort((a, b) => a - b));
    },

    getAvailableRegionIds(indicatorId?: string, year?: number): readonly string[] {
      const ids = new Set<string>();
      for (const r of processed) {
        if (indicatorId !== undefined && r.indicatorId !== indicatorId) continue;
        if (year !== undefined && r.year !== year) continue;
        ids.add(r.regionId);
      }
      return Object.freeze([...ids].sort());
    },

    getMissingCount(filter?: ObservationFilter): number {
      return processed.filter(
        (r) =>
          matchesFilter(r, { ...filter, includeMissing: true }) &&
          (r.value === null || r.valueState === "missing")
      ).length;
    },
  });
}
