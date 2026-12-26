/**
 * ARUNIKA — National Development Intelligence Platform (Phase 1 Foundation)
 * Extensible national data contracts separating:
 *   1. Administrative & historical geography registry (38 provinces + sub-national hierarchy)
 *   2. Extensible indicator registry (definitions, methodologies, availability, breaks)
 *   3. Separated dataset layers (raw, processed, metadata, geographic, analytics, validation)
 *   4. Generic read-only dataset reader contract (region-agnostic)
 *
 * Legacy Lampung-only closed unions remain intact in `@/types/data.types` for
 * strict backward compatibility during phased migration.
 */

import type {
  DataQualityResult,
  IndicatorId,
  ObservationValueState,
  ValidationGateId,
  ValidationSeverity,
} from "@/types/data.types";

export type AdminLevel = "national" | "province" | "regency" | "city";

export type RegionCodeStatus = "current" | "historical";

export type RegionTemporalStatus =
  | "active"
  | "split_source"
  | "historical_inactive";

export type RegionVerificationStatus =
  | "verified_bps_code"
  | "pending_bps_verification"
  | "historical_deprecated";

export type CodeChangeEventType =
  | "pemekaran"
  | "code_reassignment"
  | "rename"
  | "merger";

export interface HistoricalRegionRelation {
  readonly relationId: string;
  readonly eventType: CodeChangeEventType;
  readonly sourceRegionId: string;
  readonly targetRegionIds: readonly string[];
  readonly effectiveYear: number;
  readonly effectiveDate: string | null;
  readonly legalBasisRef: string | null;
  readonly legalBasisStatus: "verified" | "pending_official_verification";
  readonly autoAggregateAllowed: boolean;
  readonly comparabilityNote: string;
}

export interface AdministrativeRegion {
  /** Stable internal identifier decoupled from unverified external codes. */
  readonly regionId: string;
  /** Verified official BPS code ONLY; strictly null when unverified in repository. */
  readonly bpsCode: string | null;
  /** Distinguishes active/current codes from historical pre-split codes. */
  readonly codeStatus: RegionCodeStatus;
  /** Verified Kemendagri code (PUM / Kepmendagri) when available, else null. */
  readonly kemendagriCode: string | null;
  readonly name: string;
  readonly officialName: string;
  readonly adminLevel: AdminLevel;
  readonly parentRegionId: string | null;
  readonly islandGroup: string | null;
  readonly validFromYear: number | null;
  readonly validToYear: number | null;
  readonly temporalStatus: RegionTemporalStatus;
  readonly verificationStatus: RegionVerificationStatus;
  readonly verificationSource: string | null;
  readonly historicalNotes?: string;
}

export interface RequiredReferenceSource {
  readonly id: string;
  readonly name: string;
  readonly organization: string;
  readonly purpose: string;
  readonly url: string | null;
  readonly status: "needed" | "partially_present" | "verified";
}

export interface RegionRegistrySnapshot {
  readonly registryVersion: string;
  readonly expectedProvinceCount: 38;
  readonly currentProvinceCount: number;
  readonly verifiedProvinceCount: number;
  readonly pendingProvinceCount: number;
  readonly historicalEntityCount: number;
  readonly unverifiedNotice: string;
  readonly requiredReferenceSources: readonly RequiredReferenceSource[];
  readonly regions: readonly AdministrativeRegion[];
  readonly historicalRelations: readonly HistoricalRegionRelation[];
}

export interface RegionDataAvailability {
  readonly regionId: string;
  readonly hasDataset: boolean;
  readonly coverageLevel: "none" | "partial" | "complete";
  readonly availableYears: readonly number[];
  readonly availableIndicatorIds: readonly string[];
  readonly note: string;
}

export type IndicatorDataDomain =
  | "kemiskinan"
  | "pendidikan"
  | "kesehatan"
  | "ekonomi"
  | "demografi"
  | "infrastruktur"
  | "lainnya";

export type IndicatorAvailabilityStatus =
  | "available"
  | "partial"
  | "planned"
  | "unavailable";

export interface IndicatorSourceVariableRef {
  readonly domainId: number | string | null;
  readonly variableId: number | string | null;
  readonly scope: string;
  readonly verified: boolean;
  readonly officialTableName: string | null;
}

export interface MethodologyChangeRecord {
  readonly effectiveYear: number | null;
  readonly previousMethod: string;
  readonly currentMethod: string;
  readonly bpsVariableIdBefore: number | string | null;
  readonly bpsVariableIdAfter: number | string | null;
  readonly comparableAcrossBreak: boolean;
  readonly note: string;
}

export interface IndicatorAvailabilityCoverage {
  readonly scopeId: string;
  readonly scopeLevel: "national" | "province_subset" | "regency_subset";
  readonly regionIds: readonly string[];
  readonly yearsAvailable: readonly number[];
  readonly referencePeriod: string;
  readonly expectedObservations: number | null;
  readonly status: IndicatorAvailabilityStatus;
  readonly missingDataPolicy: "preserve_null_no_interpolation";
  readonly note: string;
}

export interface ExtensibleIndicatorDefinition {
  readonly id: string;
  readonly name: string;
  readonly shortLabel: string;
  readonly officialName: string;
  readonly domain: IndicatorDataDomain;
  readonly definition: string;
  readonly unit: string;
  readonly displayUnit: string;
  readonly changeUnit: string;
  readonly decimalPrecision: number;
  readonly preferredDirection: "lower" | "higher" | "neutral";
  readonly methodology: string;
  readonly sourceOrganization: string;
  readonly sourceVariableRefs: readonly IndicatorSourceVariableRef[];
  readonly referencePeriod: string;
  readonly availability: readonly IndicatorAvailabilityCoverage[];
  readonly methodologyChanges: readonly MethodologyChangeRecord[];
  readonly prohibitedSubstitutions: readonly string[];
  readonly routeSlug?: string;
  readonly legacyIndicatorId?: IndicatorId;
  readonly verificationStatus: "verified" | "pending_official_verification";
}

export interface IndicatorRegistrySnapshot {
  readonly registryVersion: string;
  readonly indicators: readonly ExtensibleIndicatorDefinition[];
}

export type DatasetGranularity =
  | "national"
  | "province"
  | "regency_city"
  | "mixed";

export type PeriodGranularity =
  | "annual"
  | "march"
  | "september"
  | "semester"
  | "quarterly"
  | "custom";

export type DatasetLifecycleStatus =
  | "verified_active"
  | "legacy_baseline"
  | "planned_not_loaded";

/** Layer 1: Raw data provenance descriptor (never embeds raw file paths or secrets). */
export interface RawDataLayerDescriptor {
  readonly layerId: string;
  readonly sourceSystem: string;
  readonly retrievalDate: string;
  readonly fileCount: number;
  readonly checksumsByLogicalKey: Readonly<Record<string, string>>;
  readonly restrictedFromPublic: true;
  readonly note: string;
}

/** Layer 2: Region-agnostic processed statistical observation record. */
export interface ProcessedObservationRecord {
  readonly datasetId: string;
  readonly regionId: string;
  readonly regionCode: string | null;
  readonly regionCodeStatus: RegionCodeStatus;
  readonly regionName: string;
  readonly adminLevel: AdminLevel;
  readonly parentRegionId: string | null;
  readonly indicatorId: string;
  readonly year: number;
  /** Exact period label as recorded in source (never fabricated month suffixes). */
  readonly period: string;
  readonly periodGranularity: PeriodGranularity;
  readonly value: number | null;
  readonly rawValuePrecision: string | null;
  readonly valueState: ObservationValueState;
  readonly unit: string;
  readonly source: string;
  readonly boundaryVersion: string | null;
}

export interface BoundaryCompatibilityMeta {
  readonly boundaryVersion: string | null;
  readonly referenceYear: number | null;
  readonly supportsHistoricalSplits: boolean;
  readonly disclaimer: string;
}

/** Layer 3: Dataset-level metadata & provenance contract. */
export interface DatasetMetadataContract {
  readonly datasetId: string;
  readonly datasetVersion: string;
  readonly schemaVersion: string;
  readonly title: string;
  readonly granularity: DatasetGranularity;
  readonly coverageScope: string;
  readonly coveredRegionIds: readonly string[];
  readonly yearsCovered: readonly number[];
  readonly indicatorIds: readonly string[];
  readonly sourceOrganizations: readonly string[];
  readonly sourceCsvSha256: string | null;
  readonly collectedAt: string;
  readonly status: DatasetLifecycleStatus;
  readonly isCompletePanel: boolean;
  readonly expectedObservations: number | null;
  readonly actualObservations: number;
  readonly missingObservations: number;
  readonly missingValuePolicy: "preserve_null_no_interpolation";
  readonly boundaryCompatibility: BoundaryCompatibilityMeta;
  readonly provenanceNotes: readonly string[];
}

/** Layer 4: Geographic boundary metadata contract. */
export interface GeographicMetadataContract {
  readonly layerId: string;
  readonly sourceOrganization: string;
  readonly datasetName: string;
  readonly sourceUrl: string;
  readonly period: string;
  readonly crs: string;
  readonly geometryType: string;
  readonly adminLevel: AdminLevel;
  readonly featureCount: number;
  readonly geometrySimplified: boolean;
  readonly boundaryVersion: string;
  readonly referenceYear: number;
  readonly supportsHistoricalYears: readonly number[];
  readonly legalBoundaryDisclaimer: string;
  readonly verificationStatus: "verified" | "pending_verification";
}

/** Layer 5: Derived analytics output envelope (explicitly non-official). */
export interface AnalyticsOutputContract<TPayload = unknown> {
  readonly analyticsId: string;
  readonly datasetId: string;
  readonly datasetVersion: string;
  readonly generatedAt: string | null;
  readonly methodLabel: string;
  readonly isOfficialBpsRelease: false;
  readonly disclaimer: string;
  readonly payload: TPayload | null;
}

export interface ValidationReportIssueSummary {
  readonly gate: ValidationGateId;
  readonly severity: ValidationSeverity;
  readonly code: string;
  readonly message: string;
  readonly recordRef?: string;
}

/** Layer 6: Validation report summary envelope. */
export interface ValidationReportContract {
  readonly reportId: string;
  readonly datasetId: string;
  readonly datasetVersion: string;
  readonly gateEvaluationStatus: "evaluated" | "delegated_to_validate_data";
  readonly passed: boolean | null;
  readonly gateCount: number;
  readonly passedGates: number | null;
  readonly failedGates: number | null;
  readonly totalIssues: number | null;
  readonly metrics: {
    readonly totalObservations: number;
    readonly distinctRegions: number;
    readonly distinctYears: number;
    readonly distinctIndicators: number;
    readonly missingObservations: number;
    readonly duplicateCombinations: number;
  };
  readonly issues: readonly ValidationReportIssueSummary[];
  readonly sourceReport?: DataQualityResult;
}

/** Unified 6-layer dataset bundle separating raw, processed, metadata, geo, analytics, validation. */
export interface DatasetContractBundle<TAnalytics = unknown> {
  readonly raw: RawDataLayerDescriptor;
  readonly processed: readonly ProcessedObservationRecord[];
  readonly metadata: DatasetMetadataContract;
  readonly geographic: GeographicMetadataContract | null;
  readonly analytics: AnalyticsOutputContract<TAnalytics> | null;
  readonly validation: ValidationReportContract;
}

export interface ObservationFilter {
  readonly regionIds?: readonly string[];
  readonly parentRegionId?: string;
  readonly adminLevel?: AdminLevel;
  readonly indicatorId?: string;
  readonly year?: number;
  readonly period?: string;
  readonly includeMissing?: boolean;
}

export type DatasetQueryStatus =
  | "ok"
  | "empty"
  | "missing_value"
  | "unavailable"
  | "unsupported_indicator"
  | "unknown_region"
  | "unavailable_year";

export interface DatasetQueryResponse<T> {
  readonly status: DatasetQueryStatus;
  readonly data: readonly T[];
  readonly count: number;
  readonly message?: string;
}

export interface SingleProcessedObservationResponse {
  readonly status: DatasetQueryStatus;
  readonly record: ProcessedObservationRecord | null;
  readonly message?: string;
}

export interface BoundaryCompatibilityCheckResult {
  readonly status:
    | "exact_match"
    | "reference_only_locked"
    | "historical_split_caution"
    | "unverified";
  readonly requestedYear: number;
  readonly boundaryVersion: string | null;
  readonly boundaryReferenceYear: number | null;
  readonly message: string;
}

export interface DatasetContractReader {
  getDatasetMetadata(): Readonly<DatasetMetadataContract>;
  getGeographicMetadata(): Readonly<GeographicMetadataContract> | null;
  getValidationSummary(): Readonly<ValidationReportContract>;
  getObservations(
    filter?: ObservationFilter
  ): DatasetQueryResponse<ProcessedObservationRecord>;
  getObservation(
    regionId: string,
    indicatorId: string,
    year: number
  ): SingleProcessedObservationResponse;
  getAvailableYears(indicatorId?: string, regionId?: string): readonly number[];
  getAvailableRegionIds(indicatorId?: string, year?: number): readonly string[];
  getMissingCount(filter?: ObservationFilter): number;
}
