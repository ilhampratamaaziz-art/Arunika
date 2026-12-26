/**
 * ARUNIKA — Phase 4: Unified Regional Data Engine (38 Provinces, 514 Regencies/Cities, 2021–2025)
 *
 * Server/build-time/test read-only engine integrating:
 * - Phase 1 Canonical Regional Registry (`514` unique regencies/cities across `38` provinces)
 * - Phase 1 Papua Historical Crosswalk (`42` Papua-region units, `26` reparented DOBs)
 * - Phase 0 Lampung Regional Dataset (`18`: `15` kab/kota, `225` obs) via read-only adapter
 * - Phase 2 Pilot Datasets (`12`, `32`, `35`: `98` kab/kota, `1,470` obs)
 * - Phase 3 National Expansion Datasets (`34` remaining provinces: `401` kab/kota, `6,015` obs)
 * - Authoritative Official Provincial Benchmarks (`2021–2025`, `534` verified BPS RI values)
 *
 * Statistical & Historical Integrity Guarantees:
 * - Official provincial benchmarks are NEVER derived from unweighted averages of regencies.
 * - Unweighted simpleMean/median are explicitly separated from `officialProvincialBenchmark`.
 * - Missing/unavailable observations remain strictly `null` (never converted to `0`).
 * - Papua DOB pre-expansion observations (`2021–2023`) explicitly carry their lineage type
 *   (`reparented_historical_parent_source` or `reparented_pre_expansion_regrouped`),
 *   `historicalParentProvinceBpsCode`, and `historicalRegencyBpsCode`.
 * - Existing production datasets and checksums are NEVER modified.
 */

import fs from "node:fs";
import path from "node:path";
import type { ApprovedYear, IndicatorId } from "@/types/data.types";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { calculateAverageRanks } from "@/lib/data/statistics";
import { computeIndicatorDistributionStats } from "@/lib/data/national-insight-engine";
import {
  getNationalObservationForYear,
  type NationalMapYear,
} from "@/lib/data/national-map-helpers";

export type HistoricalLineageType =
  | "direct_current_identity"
  | "reparented_historical_parent_source"
  | "reparented_pre_expansion_regrouped"
  | "unavailable";

export interface CanonicalRegencyRecord {
  readonly province_bps_code: string;
  readonly province_name: string;
  readonly province_kemendagri_code: string;
  readonly island_group: string;
  readonly regency_bps_code: string;
  readonly regency_name: string;
  readonly regency_name_pum: string | null;
  readonly administrative_type: "kabupaten" | "kota";
  readonly kemendagri_code: string | null;
  readonly valid_from: string;
  readonly valid_to: string;
  readonly historical_parent_province: string;
  readonly current_parent_province: string;
  readonly source_url: string;
  readonly verification_status: string;
}

export interface PapuaCrosswalkRecord {
  readonly historical_province_bps_code: string;
  readonly historical_province_name: string;
  readonly historical_regency_bps_code: string;
  readonly historical_regency_name: string;
  readonly historical_kemendagri_code: string | null;
  readonly historical_valid_period: string;
  readonly current_province_bps_code: string;
  readonly current_province_name: string;
  readonly current_regency_bps_code: string;
  readonly current_regency_name: string;
  readonly current_kemendagri_code: string | null;
  readonly current_valid_period: string;
  readonly administrative_type: "kabupaten" | "kota";
  readonly reparented: boolean;
  readonly bps_code_changed: boolean;
  readonly kemendagri_code_changed: boolean;
}

export interface UnifiedObservation {
  readonly observationId: string;
  readonly provinceBpsCode: string;
  readonly provinceName: string;
  readonly regencyBpsCode: string;
  readonly regencyName: string;
  readonly administrativeType: "kabupaten" | "kota";
  readonly kemendagriCode: string | null;
  readonly indicatorId: IndicatorId;
  readonly year: ApprovedYear;
  readonly referencePeriod: string;
  readonly value: number | null;
  readonly rawValuePrecision: string | null;
  readonly valueState: "present" | "missing" | "unavailable";
  readonly unit: "persen" | "tahun";
  readonly displayUnit: "%" | "Tahun";
  readonly methodology: string;
  readonly sourceUrl: string;
  readonly sourceTableTitle: string;
  readonly verificationStatus: string;
  readonly lineageType: HistoricalLineageType;
  readonly historicalParentProvinceBpsCode: string;
  readonly historicalRegencyBpsCode: string;
  readonly boundaryEra: "indonesia-34-pre2022" | "indonesia-38-post2022";
  readonly sourceDatasetOrigin:
    | "phase0_lampung_adapter"
    | "phase2_pilot"
    | "phase3_national";
}

export interface AuthoritativeProvincialBenchmark {
  readonly provinceBpsCode: string;
  readonly provinceName: string;
  readonly indicatorId: IndicatorId;
  readonly year: ApprovedYear;
  readonly referencePeriod: string;
  readonly value: number | null;
  readonly rawValuePrecision: string | null;
  readonly unit: "persen" | "tahun";
  readonly displayUnit: "%" | "Tahun";
  readonly isAuthoritativeBenchmark: true;
  readonly sourceUrl: string;
  readonly sourceTableName: string;
  readonly methodology: string;
  readonly verificationStatus: "verified" | "missing_unverified";
}

export interface UnifiedRankingEntry {
  readonly rank: number | null;
  readonly regencyBpsCode: string;
  readonly regencyName: string;
  readonly administrativeType: "kabupaten" | "kota";
  readonly kemendagriCode: string | null;
  readonly value: number | null;
  readonly rawValuePrecision: string | null;
  readonly deltaFromOfficialProvince: number | null;
  readonly lineageType: HistoricalLineageType;
}

export interface ProvinceIndicatorSummary {
  readonly provinceBpsCode: string;
  readonly provinceName: string;
  readonly indicatorId: IndicatorId;
  readonly year: ApprovedYear;
  readonly expectedRegencyCount: number;
  readonly validCount: number;
  readonly missingCount: number;
  /** Unweighted arithmetic mean across valid regencies — NOT the official provincial figure! */
  readonly unweightedSimpleMean: number | null;
  readonly median: number | null;
  readonly min: { readonly regencyBpsCode: string; readonly regencyName: string; readonly value: number } | null;
  readonly max: { readonly regencyBpsCode: string; readonly regencyName: string; readonly value: number } | null;
  /** Authoritative published BPS provincial figure (properly weighted/life-tabled). */
  readonly officialProvincialBenchmark: AuthoritativeProvincialBenchmark | null;
  readonly aggregationNote: string;
}

export interface PapuaLineageAuditSummary {
  readonly totalPapuaRegencies: number;
  readonly reparentedDobRegencies: number;
  readonly directCurrentIdentityObs: number;
  readonly reparentedParentSourceObs: number;
  readonly reparentedPreExpansionRegroupedObs: number;
  readonly unavailableObs: number;
  readonly comparabilityWarning: string;
}

export interface GeoJsonReadinessAudit {
  readonly totalProvinces: number;
  readonly totalRegencies: number;
  readonly provincesWithRegencyGeoJson: readonly string[];
  readonly regenciesWithGeoJsonCount: number;
  readonly regenciesMissingGeoJsonCount: number;
  readonly coveragePercent: number;
  readonly lampungGeoJsonPath: string;
  readonly nationalProvinceGeoJsonNote: string;
  readonly missingProvincesCount: number;
  readonly readyForFullNationalRegencyMap: boolean;
}

interface RawManifestEntry {
  readonly province_bps_code: string;
  readonly province_name: string;
  readonly regency_count: number;
  readonly expected_observations: number;
  readonly verified_observations: number;
  readonly missing_observations: number;
  readonly status: string;
  readonly file: string;
}

interface RawManifest {
  readonly provinces: readonly RawManifestEntry[];
}

interface RawProvinceFileObs {
  readonly province_bps_code: string;
  readonly province_name: string;
  readonly regency_bps_code: string;
  readonly regency_name: string;
  readonly administrative_type: "kabupaten" | "kota";
  readonly kemendagri_code: string | null;
  readonly source_section_province_bps_code?: string;
  readonly historical_regency_bps_code?: string;
  readonly indicator_id: IndicatorId;
  readonly year: ApprovedYear;
  readonly reference_period: string;
  readonly value: number | null;
  readonly raw_value_precision: string | null;
  readonly unit: "persen" | "tahun";
  readonly display_unit: "%" | "Tahun";
  readonly source_url: string;
  readonly source_table_title: string;
  readonly methodology: string;
  readonly verification_status: string;
}

interface RawProvinceFile {
  readonly observations: readonly RawProvinceFileObs[];
}

interface RawLampungRecord {
  readonly kabupaten_kota: string;
  readonly tahun: ApprovedYear;
  readonly indikator: string;
  readonly nilai: number | null;
  readonly satuan: "persen" | "tahun";
  readonly sumber: string;
  readonly indicatorId: IndicatorId;
  readonly regionCode: string;
  readonly rawValuePrecision: string | null;
  readonly valueState: "present" | "missing" | "unavailable" | "invalid";
}

interface RawLampungDataset {
  readonly records: readonly RawLampungRecord[];
}

interface EngineCache {
  readonly regencies: readonly CanonicalRegencyRecord[];
  readonly regenciesByProv: ReadonlyMap<string, readonly CanonicalRegencyRecord[]>;
  readonly regencyByCode: ReadonlyMap<string, CanonicalRegencyRecord>;
  readonly crosswalkByCurr: ReadonlyMap<string, PapuaCrosswalkRecord>;
  readonly obsByKey: ReadonlyMap<string, UnifiedObservation>;
  readonly obsByProv: ReadonlyMap<string, readonly UnifiedObservation[]>;
  readonly obsByReg: ReadonlyMap<string, readonly UnifiedObservation[]>;
  readonly manifestEntries: readonly RawManifestEntry[];
  readonly allProvinces: readonly {
    readonly bpsCode: string;
    readonly name: string;
    readonly regencyCount: number;
  }[];
}

const APPROVED_YEARS: readonly ApprovedYear[] = Object.freeze([2021, 2022, 2023, 2024, 2025]);
const INDICATOR_IDS: readonly IndicatorId[] = Object.freeze(["kemiskinan", "rls", "uhh"]);
const PAPUA_PROVINCE_CODES = new Set(["91", "92", "94", "95", "96", "97"]);

function resolveRepoRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, "data/registry/canonical_regencies_514_2025.json"))) {
    return cwd;
  }
  const parent = path.resolve(cwd, "..");
  if (fs.existsSync(path.join(parent, "data/registry/canonical_regencies_514_2025.json"))) {
    return parent;
  }
  throw new Error(`Cannot locate repository root containing data/registry from cwd=${cwd}`);
}

let cachedEngine: EngineCache | null = null;

function loadEngine(): EngineCache {
  if (cachedEngine) return cachedEngine;

  const root = resolveRepoRoot();
  const registryJson = JSON.parse(
    fs.readFileSync(path.join(root, "data/registry/canonical_regencies_514_2025.json"), "utf8")
  ) as { readonly records: readonly CanonicalRegencyRecord[] };

  const crosswalkJson = JSON.parse(
    fs.readFileSync(path.join(root, "data/registry/papua_regency_crosswalk_2021_2025.json"), "utf8")
  ) as { readonly mappings: readonly PapuaCrosswalkRecord[] };

  const manifestJson = JSON.parse(
    fs.readFileSync(path.join(root, "data/regional_national/manifest_38_provinces.json"), "utf8")
  ) as RawManifest;

  const regencies = Object.freeze(registryJson.records);
  const regencyByCode = new Map<string, CanonicalRegencyRecord>();
  const regenciesByProvMut = new Map<string, CanonicalRegencyRecord[]>();

  for (const r of regencies) {
    regencyByCode.set(r.regency_bps_code, r);
    const list = regenciesByProvMut.get(r.province_bps_code) ?? [];
    list.push(r);
    regenciesByProvMut.set(r.province_bps_code, list);
  }

  const crosswalkByCurr = new Map<string, PapuaCrosswalkRecord>();
  for (const m of crosswalkJson.mappings) {
    crosswalkByCurr.set(m.current_regency_bps_code, m);
  }

  const obsByKey = new Map<string, UnifiedObservation>();
  const obsByProvMut = new Map<string, UnifiedObservation[]>();
  const obsByRegMut = new Map<string, UnifiedObservation[]>();

  const pushObs = (obs: UnifiedObservation): void => {
    const key = `${obs.provinceBpsCode}:${obs.regencyBpsCode}:${obs.indicatorId}:${obs.year}`;
    obsByKey.set(key, obs);
    const pList = obsByProvMut.get(obs.provinceBpsCode) ?? [];
    pList.push(obs);
    obsByProvMut.set(obs.provinceBpsCode, pList);
    const rList = obsByRegMut.get(obs.regencyBpsCode) ?? [];
    rList.push(obs);
    obsByRegMut.set(obs.regencyBpsCode, rList);
  };

  for (const entry of manifestJson.provinces) {
    // 1. Read-only adapter for existing Lampung production dataset (BPS 18)
    if (entry.province_bps_code === "18") {
      const lampungJson = JSON.parse(
        fs.readFileSync(path.join(root, "web/lib/data/generated/dataset.generated.json"), "utf8")
      ) as RawLampungDataset;

      for (const rec of lampungJson.records) {
        const reg = regencyByCode.get(rec.regionCode);
        if (!reg) continue;
        const isPresent = rec.nilai !== null && Number.isFinite(rec.nilai) && rec.valueState === "present";
        const obs: UnifiedObservation = Object.freeze({
          observationId: `id:18:${rec.regionCode}:${rec.indicatorId}:${rec.tahun}`,
          provinceBpsCode: "18",
          provinceName: "Lampung",
          regencyBpsCode: rec.regionCode,
          regencyName: reg.regency_name,
          administrativeType: reg.administrative_type,
          kemendagriCode: reg.kemendagri_code,
          indicatorId: rec.indicatorId,
          year: rec.tahun,
          referencePeriod: rec.indicatorId === "kemiskinan" ? `Maret ${rec.tahun}` : String(rec.tahun),
          value: isPresent ? rec.nilai : null,
          rawValuePrecision: rec.rawValuePrecision,
          valueState: isPresent ? "present" : "missing",
          unit: rec.satuan,
          displayUnit: rec.satuan === "persen" ? "%" : "Tahun",
          methodology: INDICATOR_DEFINITIONS[rec.indicatorId].methodology,
          sourceUrl: "https://lampung.bps.go.id",
          sourceTableTitle: rec.indikator,
          verificationStatus: isPresent ? "verified_bps_official" : "unavailable",
          lineageType: isPresent ? "direct_current_identity" : "unavailable",
          historicalParentProvinceBpsCode: "18",
          historicalRegencyBpsCode: rec.regionCode,
          boundaryEra: rec.tahun <= 2023 ? "indonesia-34-pre2022" : "indonesia-38-post2022",
          sourceDatasetOrigin: "phase0_lampung_adapter",
        });
        pushObs(obs);
      }
      continue;
    }

    // 2. Phase 2 pilot (12, 32, 35) & Phase 3 national (34 remaining provinces)
    const ds = JSON.parse(
      fs.readFileSync(path.join(root, entry.file), "utf8")
    ) as RawProvinceFile;

    const origin: UnifiedObservation["sourceDatasetOrigin"] =
      entry.status === "verified_phase2_pilot" ? "phase2_pilot" : "phase3_national";

    for (const raw of ds.observations) {
      const cw = crosswalkByCurr.get(raw.regency_bps_code);
      const isPresent = raw.value !== null && Number.isFinite(raw.value);

      let lineageType: HistoricalLineageType;
      if (!isPresent) {
        lineageType = "unavailable";
      } else if (cw?.reparented && raw.year <= 2023) {
        lineageType =
          raw.source_section_province_bps_code &&
          raw.source_section_province_bps_code !== raw.province_bps_code
            ? "reparented_historical_parent_source"
            : "reparented_pre_expansion_regrouped";
      } else {
        lineageType = "direct_current_identity";
      }

      const histParent =
        cw && raw.year <= 2023 ? cw.historical_province_bps_code : raw.province_bps_code;
      const histRegCode =
        raw.historical_regency_bps_code ??
        (cw && raw.year <= 2023 ? cw.historical_regency_bps_code : raw.regency_bps_code);

      const obs: UnifiedObservation = Object.freeze({
        observationId: `id:${raw.province_bps_code}:${raw.regency_bps_code}:${raw.indicator_id}:${raw.year}`,
        provinceBpsCode: raw.province_bps_code,
        provinceName: raw.province_name,
        regencyBpsCode: raw.regency_bps_code,
        regencyName: raw.regency_name,
        administrativeType: raw.administrative_type,
        kemendagriCode: raw.kemendagri_code,
        indicatorId: raw.indicator_id,
        year: raw.year,
        referencePeriod: raw.reference_period,
        value: isPresent ? raw.value : null,
        rawValuePrecision: raw.raw_value_precision,
        valueState: isPresent ? "present" : "missing",
        unit: raw.unit,
        displayUnit: raw.display_unit,
        methodology: raw.methodology,
        sourceUrl: raw.source_url,
        sourceTableTitle: raw.source_table_title,
        verificationStatus: raw.verification_status,
        lineageType,
        historicalParentProvinceBpsCode: histParent,
        historicalRegencyBpsCode: histRegCode,
        boundaryEra: raw.year <= 2023 ? "indonesia-34-pre2022" : "indonesia-38-post2022",
        sourceDatasetOrigin: origin,
      });
      pushObs(obs);
    }
  }

  const regenciesByProv = new Map<string, readonly CanonicalRegencyRecord[]>();
  for (const [k, v] of regenciesByProvMut) {
    regenciesByProv.set(k, Object.freeze(v));
  }
  const obsByProv = new Map<string, readonly UnifiedObservation[]>();
  for (const [k, v] of obsByProvMut) {
    obsByProv.set(k, Object.freeze(v));
  }
  const obsByReg = new Map<string, readonly UnifiedObservation[]>();
  for (const [k, v] of obsByRegMut) {
    obsByReg.set(k, Object.freeze(v));
  }

  const allProvinces = Object.freeze(
    manifestJson.provinces.map((p) =>
      Object.freeze({
        bpsCode: p.province_bps_code,
        name: p.province_name,
        regencyCount: p.regency_count,
      })
    )
  );

  cachedEngine = Object.freeze({
    regencies,
    regenciesByProv,
    regencyByCode,
    crosswalkByCurr,
    obsByKey,
    obsByProv,
    obsByReg,
    manifestEntries: Object.freeze(manifestJson.provinces),
    allProvinces,
  });
  return cachedEngine;
}

// =========================================================================
// Public Read-Only Query API
// =========================================================================

export function getCanonicalProvinces38() {
  return loadEngine().allProvinces;
}

export function getAllCanonicalRegencies514(): readonly CanonicalRegencyRecord[] {
  return loadEngine().regencies;
}

export function getRegenciesInProvince(
  provinceBpsCode: string
): readonly CanonicalRegencyRecord[] {
  return loadEngine().regenciesByProv.get(provinceBpsCode) ?? Object.freeze([]);
}

export function getUnifiedObservation(
  provinceBpsCode: string,
  regencyBpsCode: string,
  indicatorId: IndicatorId,
  year: ApprovedYear
): UnifiedObservation | null {
  const key = `${provinceBpsCode}:${regencyBpsCode}:${indicatorId}:${year}`;
  return loadEngine().obsByKey.get(key) ?? null;
}

export function getProvinceRegencyObservations(
  provinceBpsCode: string,
  indicatorId: IndicatorId,
  year: ApprovedYear
): readonly UnifiedObservation[] {
  const all = loadEngine().obsByProv.get(provinceBpsCode) ?? [];
  return Object.freeze(
    all.filter((o) => o.indicatorId === indicatorId && o.year === year)
  );
}

/**
 * Returns the authoritative published BPS provincial benchmark figure.
 * NEVER computed as an unweighted average of regency/city observations.
 */
export function getProvincialBenchmark(
  provinceBpsCode: string,
  indicatorId: IndicatorId,
  year: ApprovedYear
): AuthoritativeProvincialBenchmark | null {
  const rec = getNationalObservationForYear(year as NationalMapYear, provinceBpsCode, indicatorId);
  if (!rec) return null;
  return Object.freeze({
    provinceBpsCode: rec.bpsCode,
    provinceName: rec.provinceName,
    indicatorId,
    year,
    referencePeriod: indicatorId === "kemiskinan" ? `Maret ${year}` : String(year),
    value: rec.value,
    rawValuePrecision: rec.rawValuePrecision,
    unit: indicatorId === "kemiskinan" ? "persen" : "tahun",
    displayUnit: indicatorId === "kemiskinan" ? "%" : "Tahun",
    isAuthoritativeBenchmark: true,
    sourceUrl: rec.sourceUrl,
    sourceTableName: rec.sourceTableName,
    methodology: rec.methodology,
    verificationStatus: rec.verificationStatus,
  });
}

export function getRegencyTimeSeries(
  regencyBpsCode: string,
  indicatorId: IndicatorId
): readonly UnifiedObservation[] {
  const all = loadEngine().obsByReg.get(regencyBpsCode) ?? [];
  return Object.freeze(
    all
      .filter((o) => o.indicatorId === indicatorId)
      .sort((a, b) => a.year - b.year)
  );
}

/**
 * Tie-safe intra-province ranking using `calculateAverageRanks`.
 * Null/missing observations are excluded and assigned `rank: null`.
 */
export function getProvinceRegencyRanking(
  provinceBpsCode: string,
  indicatorId: IndicatorId,
  year: ApprovedYear
): readonly UnifiedRankingEntry[] {
  const obs = getProvinceRegencyObservations(provinceBpsCode, indicatorId, year);
  const direction = INDICATOR_DEFINITIONS[indicatorId].preferredDirection;
  const benchVal = getProvincialBenchmark(provinceBpsCode, indicatorId, year)?.value ?? null;

  const rankMap = calculateAverageRanks(
    obs.map((o) => ({ key: o.regencyBpsCode, value: o.value })),
    direction
  );

  return Object.freeze(
    obs
      .map((o) => ({
        rank: rankMap.get(o.regencyBpsCode) ?? null,
        regencyBpsCode: o.regencyBpsCode,
        regencyName: o.regencyName,
        administrativeType: o.administrativeType,
        kemendagriCode: o.kemendagriCode,
        value: o.value,
        rawValuePrecision: o.rawValuePrecision,
        deltaFromOfficialProvince:
          o.value !== null && benchVal !== null
            ? Number((o.value - benchVal).toFixed(4))
            : null,
        lineageType: o.lineageType,
      }))
      .sort((a, b) => {
        if (a.rank === null && b.rank === null) {
          return a.regencyBpsCode.localeCompare(b.regencyBpsCode);
        }
        if (a.rank === null) return 1;
        if (b.rank === null) return -1;
        return a.rank - b.rank || a.regencyBpsCode.localeCompare(b.regencyBpsCode);
      })
  );
}

export function compareRegencies(
  regencyBpsCodes: readonly string[],
  indicatorId: IndicatorId,
  year: ApprovedYear
): readonly UnifiedObservation[] {
  const engine = loadEngine();
  const out: UnifiedObservation[] = [];
  for (const code of regencyBpsCodes) {
    const reg = engine.regencyByCode.get(code);
    if (!reg) continue;
    const obs = getUnifiedObservation(reg.province_bps_code, code, indicatorId, year);
    if (obs) out.push(obs);
  }
  return Object.freeze(out);
}

export function getProvinceIndicatorSummary(
  provinceBpsCode: string,
  indicatorId: IndicatorId,
  year: ApprovedYear
): ProvinceIndicatorSummary {
  const engine = loadEngine();
  const regencies = engine.regenciesByProv.get(provinceBpsCode) ?? [];
  const provName = regencies[0]?.province_name ?? provinceBpsCode;
  const obs = getProvinceRegencyObservations(provinceBpsCode, indicatorId, year);
  const valid = obs.filter(
    (o): o is UnifiedObservation & { readonly value: number } =>
      o.value !== null && Number.isFinite(o.value)
  );
  const bench = getProvincialBenchmark(provinceBpsCode, indicatorId, year);

  if (valid.length === 0) {
    return Object.freeze({
      provinceBpsCode,
      provinceName: provName,
      indicatorId,
      year,
      expectedRegencyCount: regencies.length,
      validCount: 0,
      missingCount: regencies.length,
      unweightedSimpleMean: null,
      median: null,
      min: null,
      max: null,
      officialProvincialBenchmark: bench,
      aggregationNote:
        "Angka resmi provinsi disimpan terpisah. Tidak ada observasi kab/kota valid untuk ringkasan tidak berbobot.",
    });
  }

  const dist = computeIndicatorDistributionStats(valid.map((v) => v.value));
  const sortedAsc = [...valid].sort((a, b) => a.value - b.value);
  const lo = sortedAsc[0]!;
  const hi = sortedAsc[sortedAsc.length - 1]!;

  return Object.freeze({
    provinceBpsCode,
    provinceName: provName,
    indicatorId,
    year,
    expectedRegencyCount: regencies.length,
    validCount: valid.length,
    missingCount: regencies.length - valid.length,
    unweightedSimpleMean: dist.mean,
    median: dist.median,
    min: Object.freeze({
      regencyBpsCode: lo.regencyBpsCode,
      regencyName: lo.regencyName,
      value: lo.value,
    }),
    max: Object.freeze({
      regencyBpsCode: hi.regencyBpsCode,
      regencyName: hi.regencyName,
      value: hi.value,
    }),
    officialProvincialBenchmark: bench,
    aggregationNote:
      "unweightedSimpleMean adalah rata-rata aritmetika sederhana antar kab/kota (TANPA bobot penduduk/mortalitas). Gunakan officialProvincialBenchmark sebagai angka resmi BPS provinsi.",
  });
}

export function detectMissingObservations(
  provinceBpsCode?: string
): readonly {
  readonly provinceBpsCode: string;
  readonly regencyBpsCode: string;
  readonly indicatorId: IndicatorId;
  readonly year: ApprovedYear;
  readonly reason: "missing_record" | "null_value";
}[] {
  const engine = loadEngine();
  const targetRegs = provinceBpsCode
    ? engine.regenciesByProv.get(provinceBpsCode) ?? []
    : engine.regencies;
  const missing: {
    provinceBpsCode: string;
    regencyBpsCode: string;
    indicatorId: IndicatorId;
    year: ApprovedYear;
    reason: "missing_record" | "null_value";
  }[] = [];

  for (const reg of targetRegs) {
    for (const ind of INDICATOR_IDS) {
      for (const yr of APPROVED_YEARS) {
        const obs = getUnifiedObservation(reg.province_bps_code, reg.regency_bps_code, ind, yr);
        if (!obs) {
          missing.push({
            provinceBpsCode: reg.province_bps_code,
            regencyBpsCode: reg.regency_bps_code,
            indicatorId: ind,
            year: yr,
            reason: "missing_record",
          });
        } else if (obs.value === null) {
          missing.push({
            provinceBpsCode: reg.province_bps_code,
            regencyBpsCode: reg.regency_bps_code,
            indicatorId: ind,
            year: yr,
            reason: "null_value",
          });
        }
      }
    }
  }
  return Object.freeze(missing);
}

export function getPapuaHistoricalLineageAudit(): PapuaLineageAuditSummary {
  const engine = loadEngine();
  let direct = 0;
  let parentSource = 0;
  let regrouped = 0;
  let unavail = 0;
  let reparentedRegs = 0;
  let totalPapuaRegs = 0;

  for (const code of PAPUA_PROVINCE_CODES) {
    const regs = engine.regenciesByProv.get(code) ?? [];
    totalPapuaRegs += regs.length;
    for (const r of regs) {
      if (engine.crosswalkByCurr.get(r.regency_bps_code)?.reparented) {
        reparentedRegs += 1;
      }
    }
    const obs = engine.obsByProv.get(code) ?? [];
    for (const o of obs) {
      if (o.lineageType === "direct_current_identity") direct += 1;
      else if (o.lineageType === "reparented_historical_parent_source") parentSource += 1;
      else if (o.lineageType === "reparented_pre_expansion_regrouped") regrouped += 1;
      else unavail += 1;
    }
  }

  return Object.freeze({
    totalPapuaRegencies: totalPapuaRegs,
    reparentedDobRegencies: reparentedRegs,
    directCurrentIdentityObs: direct,
    reparentedParentSourceObs: parentSource,
    reparentedPreExpansionRegroupedObs: regrouped,
    unavailableObs: unavail,
    comparabilityWarning:
      "Kelengkapan 630 baris observasi wilayah Papua (42 kab/kota × 3 × 5) BUKAN bukti keseragaman batas administratif provinsi: 26 kab/kota DOB berpindah dari Papua Barat (91) & Papua (94) ke 4 DOB (92, 95, 96, 97) pada 2024. Nilai provinsi induk 2021–2023 TIDAK PERNAH disajikan sebagai angka DOB.",
  });
}

/**
 * Honest audit of kabupaten/kota GeoJSON availability inside the repository.
 * Does NOT assume the 38-province GeoJSON contains regency-level polygons.
 */
export function getGeoJsonReadinessAudit(): GeoJsonReadinessAudit {
  const root = resolveRepoRoot();
  const lampungGeoPath = path.join(root, "web/public/geojson/lampung_indicators_2025.geojson");
  const hasLampung = fs.existsSync(lampungGeoPath);
  let lampungFeatureCount = 0;

  if (hasLampung) {
    const geo = JSON.parse(fs.readFileSync(lampungGeoPath, "utf8")) as {
      readonly features?: readonly unknown[];
    };
    lampungFeatureCount = Array.isArray(geo.features) ? geo.features.length : 0;
  }

  const totalRegencies = loadEngine().regencies.length;
  const covered = hasLampung ? lampungFeatureCount : 0;

  return Object.freeze({
    totalProvinces: 38,
    totalRegencies,
    provincesWithRegencyGeoJson: Object.freeze(hasLampung ? ["18"] : []),
    regenciesWithGeoJsonCount: covered,
    regenciesMissingGeoJsonCount: totalRegencies - covered,
    coveragePercent: Number(((covered / totalRegencies) * 100).toFixed(2)),
    lampungGeoJsonPath: "web/public/geojson/lampung_indicators_2025.geojson",
    nationalProvinceGeoJsonNote:
      "web/public/geojson/indonesia_38_provinces_2025.geojson HANYA berisi batas 38 provinsi (lisensi MIT indikatif), BUKAN geometri 514 kabupaten/kota.",
    missingProvincesCount: hasLampung ? 37 : 38,
    readyForFullNationalRegencyMap: covered === totalRegencies,
  });
}

export function getEngineTotals() {
  const engine = loadEngine();
  return Object.freeze({
    provinceCount: engine.allProvinces.length,
    regencyCount: engine.regencies.length,
    totalObservations: engine.obsByKey.size,
  });
}
