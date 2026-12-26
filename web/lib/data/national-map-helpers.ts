/**
 * ARUNIKA — National Map Historical Coverage & Summary Helpers
 *
 * Pure deterministic helpers separating historical year availability,
 * boundary-era metadata, and summary statistics from Leaflet UI rendering.
 *
 * Data integrity guarantees:
 * - 2025 national baseline (38 provinces, 114 observations) comes untouched from
 *   `national-2025.generated.json`.
 * - 2021–2024 historical observations (420 verified BPS RI values + 12 official
 *   benchmarks) come verbatim from `national-historical-2021-2024.json`.
 * - 2021–2023 strictly report 34 pre-expansion provinces; 4 DOB Papua provinces
 *   (92, 95, 96, 97) remain `null` (no fabrication, interpolation, or backcasting).
 * - September poverty values are excluded so March Susenas series stays pure.
 */

import type { IndicatorId } from "@/types/data.types";
import {
  getNationalIndicatorRanking,
  getNationalProvinces2025,
  getNationalReferenceBenchmark,
  type NationalBenchmarkEntry,
  type NationalRankingEntry,
} from "@/lib/data/national-dataset";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { calculateAverageRanks } from "@/lib/data/statistics";
import { computeIndicatorDistributionStats } from "@/lib/data/national-insight-engine";
import {
  getRecommendedGeographyEra,
  type NationalGeographyEraId,
} from "@/lib/data/national-historical-strategy";
import rawHistoricalJson from "@/lib/data/generated/national-historical-2021-2024.json";

export const NATIONAL_MAP_YEARS = [2021, 2022, 2023, 2024, 2025] as const;
export type NationalMapYear = (typeof NATIONAL_MAP_YEARS)[number];

/** 4 DOB Papua provinces created in 2022; null in BPS 2021–2023 series. */
export const PAPUA_DOB_BPS_CODES: ReadonlySet<string> = Object.freeze(
  new Set(["92", "95", "96", "97"])
);

type HistoricalYearKey = "2021" | "2022" | "2023" | "2024";

interface HistoricalSourceMeta {
  readonly table_name: string;
  readonly base_url: string;
  readonly unit: "persen" | "tahun";
  readonly display_unit: "%" | "Tahun";
  readonly methodology: string;
}

interface HistoricalYearBlock {
  readonly expected_provinces: 34 | 38;
  readonly boundary_era: NationalGeographyEraId;
  readonly benchmarks: Readonly<Record<IndicatorId, number>>;
  readonly values: Readonly<Record<string, Readonly<Record<IndicatorId, number | null>>>>;
}

interface HistoricalDatasetPayload {
  readonly dataset_id: string;
  readonly retrieved_at: string;
  readonly sources: Readonly<Record<IndicatorId, HistoricalSourceMeta>>;
  readonly years: Readonly<Record<HistoricalYearKey, HistoricalYearBlock>>;
}

const HISTORICAL_DATA = rawHistoricalJson as HistoricalDatasetPayload;

export interface NationalYearCoverageInfo {
  readonly year: NationalMapYear;
  readonly isAvailable: boolean;
  readonly isPreExpansionPapua: boolean;
  readonly validProvinceCount: number;
  readonly expectedProvinceCount: 34 | 38;
  readonly eraId: NationalGeographyEraId;
  readonly statusLabel: string;
  readonly reasonTitle: string;
  readonly reasonDetail: string;
}

function getHistoricalYearBlock(year: NationalMapYear): HistoricalYearBlock | null {
  if (year === 2025) return null;
  return HISTORICAL_DATA.years[String(year) as HistoricalYearKey] ?? null;
}

export function getNationalYearCoverageInfo(
  year: NationalMapYear
): NationalYearCoverageInfo {
  const era = getRecommendedGeographyEra(year);

  if (year === 2025) {
    return Object.freeze({
      year: 2025,
      isAvailable: true,
      isPreExpansionPapua: false,
      validProvinceCount: 38,
      expectedProvinceCount: 38,
      eraId: era.eraId,
      statusLabel: "38/38 Tersedia",
      reasonTitle: "Snapshot Nasional Terverifikasi 2025",
      reasonDetail:
        "Seluruh 38 provinsi Indonesia (114 observasi lintas 3 indikator) telah diverifikasi langsung dari tabel resmi BPS RI menggunakan batas pasca-pemekaran Papua 2022.",
    });
  }

  const block = getHistoricalYearBlock(year);
  if (!block) {
    return Object.freeze({
      year,
      isAvailable: false,
      isPreExpansionPapua: year <= 2023,
      validProvinceCount: 0,
      expectedProvinceCount: year <= 2023 ? 34 : 38,
      eraId: era.eraId,
      statusLabel: "Belum Tersedia",
      reasonTitle: `Data Nasional ${year} Belum Tersedia`,
      reasonDetail: "Data historis resmi BPS untuk tahun ini belum dimuat.",
    });
  }

  const validCount = Object.values(block.values).filter(
    (entry) => entry.kemiskinan !== null && Number.isFinite(entry.kemiskinan)
  ).length;

  if (year <= 2023) {
    return Object.freeze({
      year,
      isAvailable: validCount > 0,
      isPreExpansionPapua: true,
      validProvinceCount: validCount,
      expectedProvinceCount: 34,
      eraId: "indonesia-34-pre2022",
      statusLabel: `${validCount}/34 Tersedia`,
      reasonTitle: `Seri Historis Resmi BPS ${year} (Era 34 Provinsi)`,
      reasonDetail:
        "Data resmi BPS untuk 34 provinsi pra-pemekaran Papua telah diverifikasi langsung dari www.bps.go.id. Empat DOB Papua (92, 95, 96, 97) ditampilkan abu-abu netral (null) karena belum diterbitkan BPS pada seri ini. Nilai Papua (94) dan Papua Barat (91) mencakup wilayah induk pra-pemekaran sehingga tidak langsung setara dengan 2024–2025.",
    });
  }

  return Object.freeze({
    year,
    isAvailable: validCount > 0,
    isPreExpansionPapua: false,
    validProvinceCount: validCount,
    expectedProvinceCount: 38,
    eraId: "indonesia-38-post2022",
    statusLabel: `${validCount}/38 Tersedia`,
    reasonTitle: `Seri Historis Resmi BPS ${year} (Era 38 Provinsi)`,
    reasonDetail:
      "Seluruh 38 provinsi Indonesia pasca-pemekaran Papua telah diverifikasi langsung dari tabel resmi BPS RI dengan metodologi yang konsisten dengan baseline 2025.",
  });
}

export function getNationalHistoricalBenchmark(
  year: NationalMapYear,
  indicatorId: IndicatorId
): NationalBenchmarkEntry | null {
  if (year === 2025) {
    return getNationalReferenceBenchmark(indicatorId);
  }
  const block = getHistoricalYearBlock(year);
  if (!block) return null;
  const val = block.benchmarks[indicatorId];
  const src = HISTORICAL_DATA.sources[indicatorId];
  const sourceUrl =
    indicatorId === "kemiskinan" ? `${src.base_url}?year=${year}` : src.base_url;

  return Object.freeze({
    indicator_id: indicatorId,
    official_name: INDICATOR_DEFINITIONS[indicatorId].officialName,
    reference_year: year,
    reference_period: indicatorId === "kemiskinan" ? `Maret ${year}` : `${year}`,
    value: val,
    raw_value_precision: val.toFixed(2),
    unit: src.unit,
    display_unit: src.display_unit,
    methodology: src.methodology,
    source_url: sourceUrl,
    source_table_name: src.table_name,
    last_updated: HISTORICAL_DATA.retrieved_at,
    retrieval_date: HISTORICAL_DATA.retrieved_at,
  });
}

export function getNationalHistoricalRankings(
  year: NationalMapYear,
  indicatorId: IndicatorId
): readonly NationalRankingEntry[] {
  if (year === 2025) {
    return getNationalIndicatorRanking(indicatorId);
  }
  const block = getHistoricalYearBlock(year);
  if (!block) return Object.freeze([]);

  const provinces = getNationalProvinces2025();
  const direction = INDICATOR_DEFINITIONS[indicatorId].preferredDirection;
  const benchmark = block.benchmarks[indicatorId];

  const rawEntries = provinces.map((p) => {
    const val = block.values[p.bps_code]?.[indicatorId] ?? null;
    return {
      provinceBpsCode: p.bps_code,
      provinceName: p.name,
      islandGroup: p.island_group,
      value: val,
    };
  });

  const rankMap = calculateAverageRanks(
    rawEntries.map((r) => ({ key: r.provinceBpsCode, value: r.value })),
    direction
  );

  return Object.freeze(
    rawEntries
      .map((r) => ({
        rank: rankMap.get(r.provinceBpsCode) ?? null,
        provinceBpsCode: r.provinceBpsCode,
        provinceName: r.provinceName,
        islandGroup: r.islandGroup,
        value: r.value,
        rawValuePrecision: r.value !== null ? r.value.toFixed(2) : null,
        deltaFromOfficialIndonesia:
          r.value !== null ? Number((r.value - benchmark).toFixed(6)) : null,
        verificationStatus:
          r.value !== null
            ? ("verified" as const)
            : ("missing_unverified" as const),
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

export function getNationalHistoricalDatasetSummary(): {
  readonly historicalYears: readonly HistoricalYearKey[];
  readonly historicalObservationCount: number;
  readonly historicalBenchmarkCount: number;
  readonly combinedObservationCount: number;
  readonly combinedBenchmarkCount: number;
} {
  const keys: HistoricalYearKey[] = ["2021", "2022", "2023", "2024"];
  let histObs = 0;
  let histBench = 0;
  const indicators: IndicatorId[] = ["kemiskinan", "rls", "uhh"];
  for (const yr of keys) {
    const block = HISTORICAL_DATA.years[yr];
    for (const ind of indicators) {
      if (typeof block.benchmarks[ind] === "number" && Number.isFinite(block.benchmarks[ind])) {
        histBench += 1;
      }
      for (const row of Object.values(block.values)) {
        if (typeof row[ind] === "number" && Number.isFinite(row[ind])) {
          histObs += 1;
        }
      }
    }
  }
  return Object.freeze({
    historicalYears: Object.freeze(keys),
    historicalObservationCount: histObs,
    historicalBenchmarkCount: histBench,
    combinedObservationCount: histObs + 114,
    combinedBenchmarkCount: histBench + 3,
  });
}

export interface NationalMapSummaryStats {
  readonly validCount: number;
  readonly expectedCount: number;
  readonly highest: { readonly name: string; readonly bpsCode: string; readonly value: number; readonly raw: string | null } | null;
  readonly lowest: { readonly name: string; readonly bpsCode: string; readonly value: number; readonly raw: string | null } | null;
  readonly simpleMean: number | null;
  readonly median: number | null;
  readonly officialBenchmark: number | null;
  readonly diffMeanVsOfficial: number | null;
}

/**
 * Computes live summary metrics from verified province rows only.
 * Returns null metrics when no valid observations exist for the selected year.
 */
export function computeNationalMapSummaryStats(
  rows: readonly NationalRankingEntry[],
  officialBenchmark: number | null,
  expectedCount = 38
): NationalMapSummaryStats {
  const validRows = rows.filter(
    (r): r is NationalRankingEntry & { readonly value: number } =>
      r.value !== null && Number.isFinite(r.value)
  );

  if (validRows.length === 0) {
    return Object.freeze({
      validCount: 0,
      expectedCount,
      highest: null,
      lowest: null,
      simpleMean: null,
      median: null,
      officialBenchmark,
      diffMeanVsOfficial: null,
    });
  }

  const sortedDesc = [...validRows].sort((a, b) => b.value - a.value);
  const hi = sortedDesc[0]!;
  const lo = sortedDesc[sortedDesc.length - 1]!;
  const dist = computeIndicatorDistributionStats(validRows.map((r) => r.value));
  const diff =
    dist.mean !== null && officialBenchmark !== null
      ? Number((dist.mean - officialBenchmark).toFixed(4))
      : null;

  return Object.freeze({
    validCount: validRows.length,
    expectedCount,
    highest: Object.freeze({
      name: hi.provinceName,
      bpsCode: hi.provinceBpsCode,
      value: hi.value,
      raw: hi.rawValuePrecision,
    }),
    lowest: Object.freeze({
      name: lo.provinceName,
      bpsCode: lo.provinceBpsCode,
      value: lo.value,
      raw: lo.rawValuePrecision,
    }),
    simpleMean: dist.mean,
    median: dist.median,
    officialBenchmark,
    diffMeanVsOfficial: diff,
  });
}

/** 2 mother Papua provinces whose boundaries split in 2022 (BPS codes 91 & 94). */
export const PAPUA_MOTHER_BPS_CODES: ReadonlySet<string> = Object.freeze(
  new Set(["91", "94"])
);

export interface HistoricalObservationRecord {
  readonly year: NationalMapYear;
  readonly bpsCode: string;
  readonly kemendagriCode: string;
  readonly provinceName: string;
  readonly islandGroup: string;
  readonly indicatorId: IndicatorId;
  readonly value: number | null;
  readonly rawValuePrecision: string | null;
  readonly verificationStatus: "verified" | "missing_unverified";
  readonly isPreExpansionPapua: boolean;
  readonly isPreExpansionDob: boolean;
  readonly isMotherProvince: boolean;
  readonly expectedProvinceCount: 34 | 38;
  readonly sourceUrl: string;
  readonly sourceTableName: string;
  readonly methodology: string;
}

export function getNationalObservationForYear(
  year: NationalMapYear,
  bpsCode: string,
  indicatorId: IndicatorId
): HistoricalObservationRecord | null {
  const province = getNationalProvinces2025().find((p) => p.bps_code === bpsCode);
  if (!province) return null;

  const isMother = PAPUA_MOTHER_BPS_CODES.has(bpsCode);

  if (year === 2025) {
    const rankRow = getNationalIndicatorRanking(indicatorId).find(
      (r) => r.provinceBpsCode === bpsCode
    );
    const bench = getNationalReferenceBenchmark(indicatorId);
    const val = rankRow?.value ?? null;
    return Object.freeze({
      year: 2025,
      bpsCode,
      kemendagriCode: province.kemendagri_code,
      provinceName: province.name,
      islandGroup: province.island_group,
      indicatorId,
      value: val,
      rawValuePrecision: rankRow?.rawValuePrecision ?? (val !== null ? val.toFixed(2) : null),
      verificationStatus: val !== null ? "verified" : "missing_unverified",
      isPreExpansionPapua: false,
      isPreExpansionDob: false,
      isMotherProvince: isMother,
      expectedProvinceCount: 38,
      sourceUrl: bench?.source_url ?? "",
      sourceTableName: bench?.source_table_name ?? "",
      methodology: bench?.methodology ?? "",
    });
  }

  const block = getHistoricalYearBlock(year);
  if (!block) return null;
  const val = block.values[bpsCode]?.[indicatorId] ?? null;
  const src = HISTORICAL_DATA.sources[indicatorId];
  const isPreExpansion = year <= 2023;
  const isPreExpansionDob =
    isPreExpansion && PAPUA_DOB_BPS_CODES.has(bpsCode) && val === null;

  return Object.freeze({
    year,
    bpsCode,
    kemendagriCode: province.kemendagri_code,
    provinceName: province.name,
    islandGroup: province.island_group,
    indicatorId,
    value: val,
    rawValuePrecision: val !== null ? val.toFixed(2) : null,
    verificationStatus: val !== null ? "verified" : "missing_unverified",
    isPreExpansionPapua: isPreExpansion,
    isPreExpansionDob,
    isMotherProvince: isMother,
    expectedProvinceCount: block.expected_provinces,
    sourceUrl: indicatorId === "kemiskinan" ? `${src.base_url}?year=${year}` : src.base_url,
    sourceTableName: src.table_name,
    methodology: src.methodology,
  });
}

export interface NationalTimeSeriesPoint {
  readonly year: NationalMapYear;
  readonly value: number | null;
  readonly rawValuePrecision: string | null;
  readonly expectedProvinceCount: 34 | 38;
  readonly isPreExpansionPapua: boolean;
  readonly isPreExpansionDob: boolean;
  readonly rank: number | null;
}

export function getNationalTimeSeries(
  bpsCode: string,
  indicatorId: IndicatorId
): readonly NationalTimeSeriesPoint[] {
  return Object.freeze(
    NATIONAL_MAP_YEARS.map((yr) => {
      const obs = getNationalObservationForYear(yr, bpsCode, indicatorId);
      const ranking = getNationalHistoricalRankings(yr, indicatorId);
      const rankEntry = ranking.find((r) => r.provinceBpsCode === bpsCode);
      return Object.freeze({
        year: yr,
        value: obs?.value ?? null,
        rawValuePrecision: obs?.rawValuePrecision ?? null,
        expectedProvinceCount: yr <= 2023 ? (34 as const) : (38 as const),
        isPreExpansionPapua: yr <= 2023,
        isPreExpansionDob: obs?.isPreExpansionDob ?? false,
        rank: rankEntry?.rank ?? null,
      });
    })
  );
}

export interface NationalBenchmarkSeriesPoint {
  readonly year: NationalMapYear;
  readonly officialValue: number | null;
  readonly officialRaw: string | null;
  readonly simpleMean: number | null;
  readonly median: number | null;
  readonly validCount: number;
  readonly expectedProvinceCount: 34 | 38;
  readonly isPreExpansionPapua: boolean;
  readonly sourceUrl: string;
  readonly sourceTableName: string;
}

export function getNationalBenchmarkSeries(
  indicatorId: IndicatorId
): readonly NationalBenchmarkSeriesPoint[] {
  return Object.freeze(
    NATIONAL_MAP_YEARS.map((yr) => {
      const bench = getNationalHistoricalBenchmark(yr, indicatorId);
      const rows = getNationalHistoricalRankings(yr, indicatorId);
      const summary = computeNationalMapSummaryStats(
        rows,
        bench?.value ?? null,
        yr <= 2023 ? 34 : 38
      );
      return Object.freeze({
        year: yr,
        officialValue: bench?.value ?? null,
        officialRaw: bench?.raw_value_precision ?? null,
        simpleMean: summary.simpleMean,
        median: summary.median,
        validCount: summary.validCount,
        expectedProvinceCount: yr <= 2023 ? (34 as const) : (38 as const),
        isPreExpansionPapua: yr <= 2023,
        sourceUrl: bench?.source_url ?? "",
        sourceTableName: bench?.source_table_name ?? "",
      });
    })
  );
}

export interface ProvinceChangeRow {
  readonly bpsCode: string;
  readonly name: string;
  readonly islandGroup: string;
  readonly value2021: number;
  readonly value2025: number;
  readonly delta: number;
}

export interface PovertyChangeCheck2021To2025 {
  readonly comparableCount: number;
  readonly decreased: readonly ProvinceChangeRow[];
  readonly increased: readonly ProvinceChangeRow[];
  readonly unchanged: readonly ProvinceChangeRow[];
  readonly excludedMotherCodes: readonly string[];
  readonly excludedDobCodes: readonly string[];
}

/**
 * Compares 2021 vs 2025 strictly across the 32 provinces whose administrative
 * boundaries did NOT change during the 2022 Papua expansion.
 * Mother provinces (91, 94) and 4 DOBs (92, 95, 96, 97) are explicitly excluded.
 */
export function getPovertyChangeCheck2021To2025(): PovertyChangeCheck2021To2025 {
  const provinces = getNationalProvinces2025();
  const decreased: ProvinceChangeRow[] = [];
  const increased: ProvinceChangeRow[] = [];
  const unchanged: ProvinceChangeRow[] = [];

  for (const p of provinces) {
    if (PAPUA_DOB_BPS_CODES.has(p.bps_code) || PAPUA_MOTHER_BPS_CODES.has(p.bps_code)) {
      continue;
    }
    const o21 = getNationalObservationForYear(2021, p.bps_code, "kemiskinan");
    const o25 = getNationalObservationForYear(2025, p.bps_code, "kemiskinan");
    if (o21?.value === null || o21?.value === undefined || o25?.value === null || o25?.value === undefined) {
      continue;
    }
    const delta = Number((o25.value - o21.value).toFixed(4));
    const row: ProvinceChangeRow = Object.freeze({
      bpsCode: p.bps_code,
      name: p.name,
      islandGroup: p.island_group,
      value2021: o21.value,
      value2025: o25.value,
      delta,
    });
    if (delta < 0) decreased.push(row);
    else if (delta > 0) increased.push(row);
    else unchanged.push(row);
  }

  decreased.sort((a, b) => a.delta - b.delta);
  increased.sort((a, b) => b.delta - a.delta);

  return Object.freeze({
    comparableCount: decreased.length + increased.length + unchanged.length,
    decreased: Object.freeze(decreased),
    increased: Object.freeze(increased),
    unchanged: Object.freeze(unchanged),
    excludedMotherCodes: Object.freeze(["91", "94"]),
    excludedDobCodes: Object.freeze(["92", "95", "96", "97"]),
  });
}
