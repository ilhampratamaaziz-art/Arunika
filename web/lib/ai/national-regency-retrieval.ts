/**
 * ARUNIKA — National Regency/City Data Retrieval Module (Source-Backed).
 *
 * Retrieves verified BPS regency/city observations (38 provinces, 514 units, 2021–2025)
 * directly from the static export source files (`/data/regencies/{provinceBpsCode}.json`)
 * with zero hardcoded values, zero `node:fs` dependencies, and strict lineage handling.
 *
 * Lineage codes in source JSON:
 * - `d`: direct_current_identity (pengukuran langsung identitas kabupaten/kota saat ini)
 * - `p`: reparented_historical_parent_source (data historis dari provinsi induk sebelum pemekaran)
 * - `g`: reparented_pre_expansion_regrouped (data historis pengelompokan ulang pra-pemekaran)
 * - `u`: unavailable / null (data BPS tidak tersedia; tidak pernah diubah menjadi 0)
 */

import type { AiClientHistoryTurn } from "@/lib/ai-client/api-client";
import {
  resolveRegionAndIndicator,
  type ResolvedIndicator,
  type ResolvedRegion,
} from "@/lib/ai/region-indicator-resolver";
import type {
  AiVerifiedResponse,
  EvidenceItem,
  ProvenanceMetadata,
  VerifiedKeyFinding,
} from "@/lib/ai/types";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import type { IndicatorId } from "@/types/data.types";

export type RegencyLineageCode = "d" | "p" | "g" | "u";

export interface ProvinceRegencyEntry {
  readonly bpsCode: string;
  readonly name: string;
  readonly type: "kabupaten" | "kota";
  readonly kemendagriCode: string;
  readonly historicalParentBpsCode: string;
  readonly historicalRegencyBpsCode: string;
  readonly reparented: boolean;
}

export interface ProvinceBenchmarkCell {
  readonly value: number | null;
  readonly raw: string | null;
  readonly sourceUrl: string;
  readonly sourceTitle: string;
}

export interface ProvinceRegencyFile {
  readonly provinceBpsCode: string;
  readonly provinceName: string;
  readonly kemendagriCode: string;
  readonly islandGroup: string;
  readonly hasVerifiedRegencyGeoJson: boolean;
  readonly isPapuaRegion: boolean;
  readonly isPapuaDob: boolean;
  readonly years: readonly number[];
  readonly regencies: readonly ProvinceRegencyEntry[];
  readonly benchmarks: Readonly<
    Record<IndicatorId, Readonly<Record<string, ProvinceBenchmarkCell | undefined>>>
  >;
  readonly sources: Readonly<
    Record<IndicatorId, { readonly url: string; readonly title: string }>
  >;
  readonly values: Readonly<
    Record<
      string,
      Readonly<Record<IndicatorId, Readonly<Record<string, number | null | undefined>>>>
    >
  >;
  readonly lineage: Readonly<
    Record<
      string,
      Readonly<
        Record<IndicatorId, Readonly<Record<string, RegencyLineageCode | undefined>>>
      >
    >
  >;
}

export interface RegencyRetrievalOptions {
  readonly loader?: (provinceBpsCode: string) => Promise<ProvinceRegencyFile | null>;
}

const regencyCache = new Map<string, ProvinceRegencyFile>();

export async function loadProvinceRegencyData(
  provinceBpsCode: string
): Promise<ProvinceRegencyFile | null> {
  const cached = regencyCache.get(provinceBpsCode);
  if (cached) return cached;

  try {
    const res = await fetch(`/data/regencies/${encodeURIComponent(provinceBpsCode)}.json`, {
      cache: "force-cache",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as ProvinceRegencyFile;
    if (!data || !Array.isArray(data.regencies) || !data.values || !data.lineage) {
      return null;
    }
    regencyCache.set(provinceBpsCode, data);
    return data;
  } catch {
    return null;
  }
}

function buildRegencyProvenance(
  data: ProvinceRegencyFile,
  indicatorId: IndicatorId,
  notes: readonly string[]
): ProvenanceMetadata {
  const src = data.sources[indicatorId];
  return {
    datasetVersion: "arunika-regional-514-2021_2025",
    sourceCsvSha256: "public-regency-json",
    sourceInstitution: `Badan Pusat Statistik (BPS) — ${src.title}`,
    coveragePeriod: "2021–2025",
    regionCount: 15,
    methodologyNotes: [
      `Sumber resmi: ${src.title} (${src.url}).`,
      ...notes,
    ],
    limitations: [
      "Nilai null pada seri historis (terutama DOB Papua 2021–2023) tidak pernah diubah menjadi nol.",
      "Lineage p/g menandakan data historis pra-pemekaran dan tidak setara dengan pengukuran langsung DOB pasca-pemekaran (lineage d).",
    ],
  };
}

function describeLineage(
  code: RegencyLineageCode,
  entry: ProvinceRegencyEntry,
  year: number
): {
  readonly label: string;
  readonly isDirect: boolean;
  readonly detail: string;
} {
  if (code === "d") {
    return {
      label: "Pengukuran langsung (lineage d)",
      isDirect: true,
      detail: `Observasi tahun ${year} tercatat langsung pada identitas administratif ${entry.name} (BPS ${entry.bpsCode}).`,
    };
  }
  if (code === "p") {
    return {
      label: "Data historis provinsi induk (lineage p — tidak setara pengukuran langsung)",
      isDirect: false,
      detail: `Pada tahun ${year}, nilai ini merupakan data historis yang bersumber dari provinsi induk (BPS ${entry.historicalParentBpsCode}, kode historis ${entry.historicalRegencyBpsCode}) sebelum pemekaran. Nilai ini bukan pengukuran langsung identitas DOB saat ini dan tidak setara dengan pengukuran langsung (lineage d).`,
    };
  }
  if (code === "g") {
    return {
      label: "Data historis pengelompokan ulang pra-pemekaran (lineage g — tidak setara pengukuran langsung)",
      isDirect: false,
      detail: `Pada tahun ${year}, nilai ini merupakan data historis hasil pengelompokan ulang pra-pemekaran dari provinsi induk (BPS ${entry.historicalParentBpsCode}, kode historis ${entry.historicalRegencyBpsCode}). Nilai ini bukan pengukuran langsung identitas DOB saat ini dan tidak setara dengan pengukuran langsung (lineage d).`,
    };
  }
  return {
    label: "Data tidak tersedia (lineage u)",
    isDirect: false,
    detail: `Data BPS untuk ${entry.name} pada tahun ${year} tidak tersedia.`,
  };
}

function formatIndicatorShortLabel(indicatorId: IndicatorId): string {
  if (indicatorId === "kemiskinan") return "Persentase Penduduk Miskin (Kemiskinan)";
  if (indicatorId === "rls") return "Rata-rata Lama Sekolah (RLS)";
  return "Umur Harapan Hidup (UHH)";
}

function formatUnitLabel(indicatorId: IndicatorId): string {
  return INDICATOR_DEFINITIONS[indicatorId].displayUnit;
}

function buildMissingYearClarification(
  region: ResolvedRegion,
  indicator: ResolvedIndicator,
  availableYears: readonly number[]
): AiVerifiedResponse {
  const yearRange =
    availableYears.length > 0
      ? `${availableYears[0]}–${availableYears[availableYears.length - 1]}`
      : "2021–2025";
  const provCode = region.parentProvinceBpsCode ?? "";
  return {
    status: "clarification_required",
    capability: null,
    mode: "clarification",
    summary: `Tahun pengukuran belum disebutkan untuk ${indicator.label} di ${region.officialName} (BPS ${region.bpsCode}, ${region.parentProvinceName ?? ""}). Silakan sebutkan tahun yang diinginkan (${yearRange}) agar ARUNIKA menampilkan angka aktual dari dataset resmi BPS.`,
    keyFindings: [
      {
        title: "Klarifikasi Tahun Diperlukan",
        detail: `Data ${region.officialName} tersedia untuk rentang tahun ${yearRange}. ARUNIKA tidak memilih tahun secara diam-diam ketika pertanyaan belum menyebutkan tahun dan tidak memiliki konteks tahun sebelumnya.`,
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    provenance: {
      datasetVersion: "arunika-regional-514-2021_2025",
      sourceCsvSha256: "region-catalog-generated",
      sourceInstitution: "Badan Pusat Statistik (BPS) RI",
      coveragePeriod: "2021–2025",
      regionCount: 15,
      methodologyNotes: [
        `Wilayah ${region.officialName} (BPS ${region.bpsCode}) dapat ditelusuri di /peta-interaktif/?prov=${provCode}.`,
      ],
      limitations: [
        "Pertanyaan tanpa tahun tidak diasumsikan otomatis ke tahun tertentu.",
      ],
    },
    followUpSuggestions: [
      `Berapa ${indicator.id} ${region.officialName} 2025?`,
      `Berapa ${indicator.id} ${region.officialName} 2024?`,
    ],
  };
}

function buildUnsupportedYearRefusal(
  region: ResolvedRegion,
  requestedYear: number,
  availableYears: readonly number[]
): AiVerifiedResponse {
  const yearRange =
    availableYears.length > 0
      ? `${availableYears[0]}–${availableYears[availableYears.length - 1]}`
      : "2021–2025";
  return {
    status: "out_of_scope",
    capability: null,
    mode: "scope_refusal",
    summary: `Data tahun ${requestedYear} untuk ${region.officialName} (BPS ${region.bpsCode}) tidak tersedia di dataset ARUNIKA. Rentang tahun resmi BPS yang tersedia saat ini adalah ${yearRange}. ARUNIKA tidak mengarang atau melakukan ekstrapolasi nilai di luar rentang tersebut.`,
    keyFindings: [],
    evidence: [],
    provenance: {
      datasetVersion: "arunika-regional-514-2021_2025",
      sourceCsvSha256: "region-catalog-generated",
      sourceInstitution: "Badan Pusat Statistik (BPS) RI",
      coveragePeriod: "2021–2025",
      regionCount: 15,
      methodologyNotes: [`Tahun yang tersedia: ${yearRange}.`],
      limitations: ["Data di luar rentang 2021–2025 tidak tersedia dan tidak diestimasi."],
    },
    followUpSuggestions: [
      `Berapa kemiskinan ${region.officialName} 2025?`,
    ],
  };
}

function buildValueResponse(
  region: ResolvedRegion,
  indicator: ResolvedIndicator,
  year: number,
  data: ProvinceRegencyFile
): AiVerifiedResponse {
  const entry = data.regencies.find((r) => r.bpsCode === region.bpsCode);
  if (!entry) {
    return {
      status: "out_of_scope",
      capability: null,
      mode: "scope_refusal",
      summary: `Entri ${region.officialName} (BPS ${region.bpsCode}) tidak ditemukan pada berkas data Provinsi ${data.provinceName}.`,
      keyFindings: [],
      evidence: [],
      provenance: buildRegencyProvenance(data, indicator.id, [
        "Entri wilayah tidak ditemukan pada berkas JSON provinsi.",
      ]),
      followUpSuggestions: [],
    };
  }

  const yearKey = String(year);
  const value = data.values[entry.bpsCode]?.[indicator.id]?.[yearKey] ?? null;
  const lineageCode: RegencyLineageCode =
    data.lineage[entry.bpsCode]?.[indicator.id]?.[yearKey] ?? "u";
  const lineageInfo = describeLineage(lineageCode, entry, year);
  const indicatorLabel = formatIndicatorShortLabel(indicator.id);
  const unitLabel = formatUnitLabel(indicator.id);
  const def = INDICATOR_DEFINITIONS[indicator.id];
  const src = data.sources[indicator.id];

  if (value === null || !Number.isFinite(value)) {
    return {
      status: "out_of_scope",
      capability: null,
      mode: "scope_refusal",
      summary: `Data BPS ${indicatorLabel} untuk ${entry.name} (BPS ${entry.bpsCode}, ${data.provinceName}) tahun ${year} tidak tersedia (null). ARUNIKA tidak mengubah data yang tidak tersedia menjadi angka nol.`,
      keyFindings: [
        {
          title: "Status Data: Tidak Tersedia",
          detail: lineageInfo.detail,
          classification: "scope_boundary",
        },
      ],
      evidence: [],
      provenance: buildRegencyProvenance(data, indicator.id, [
        `Status observasi: null / ${lineageCode}.`,
      ]),
      followUpSuggestions: [
        `Berapa ${indicator.id} ${entry.name} 2025?`,
      ],
    };
  }

  const formattedValue = formatIndicatorValue(value, indicator.id);
  const benchmarkCell = data.benchmarks[indicator.id]?.[yearKey];
  const benchmarkValue = benchmarkCell?.value ?? null;

  const benchmarkSentence =
    benchmarkValue !== null && Number.isFinite(benchmarkValue)
      ? ` Sebagai pembanding, angka Provinsi ${data.provinceName} tahun ${year} adalah ${formatIndicatorValue(
          benchmarkValue,
          indicator.id
        )}.`
      : ` Angka benchmark Provinsi ${data.provinceName} tahun ${year} tidak tersedia (null) karena belum berdiri/diterbitkan BPS pada periode tersebut.`;

  const summary = lineageInfo.isDirect
    ? `${indicatorLabel} ${entry.name} (BPS ${entry.bpsCode}, Provinsi ${data.provinceName}) tahun ${year} tercatat ${formattedValue} (${lineageInfo.label}).${benchmarkSentence}`
    : `${indicatorLabel} ${entry.name} (BPS ${entry.bpsCode}, Provinsi ${data.provinceName}) tahun ${year} tercatat ${formattedValue} — catatan penting: ${lineageInfo.label}. ${lineageInfo.detail}${benchmarkSentence}`;

  const keyFindings: VerifiedKeyFinding[] = [
    {
      title: `${entry.name} — ${indicator.label} (${year})`,
      detail: `${formattedValue} (${def.officialName}). Sumber: ${src.title}.`,
      classification: lineageInfo.isDirect ? "descriptive_fact" : "scope_boundary",
    },
    {
      title: `Status Lineage: ${lineageCode}`,
      detail: lineageInfo.detail,
      classification: lineageInfo.isDirect ? "descriptive_fact" : "scope_boundary",
    },
  ];

  const evidence: EvidenceItem[] = [
    {
      evidenceId: `REG-${entry.bpsCode}-${indicator.id.toUpperCase()}-${year}`,
      indicatorId: indicator.id,
      indicatorOfficialName: def.officialName,
      bpsVariableId: def.bpsVariableId,
      regionCode: entry.bpsCode as EvidenceItem["regionCode"],
      regionName: entry.name,
      period: String(year),
      numericValue: value,
      formattedValue,
      unit: unitLabel,
      calculationMethod: lineageInfo.isDirect
        ? "direct_bps_regency_observation"
        : `historical_non_direct_lineage_${lineageCode}`,
      source: `${src.title} (${src.url})`,
    },
  ];

  const comparisonRows: string[][] = [
    [
      entry.name,
      formatIndicatorNumeric(value, indicator.id) +
        (indicator.id === "kemiskinan" ? "%" : ` ${unitLabel}`),
      lineageCode,
      String(year),
    ],
  ];
  if (benchmarkValue !== null && Number.isFinite(benchmarkValue)) {
    comparisonRows.push([
      `Provinsi ${data.provinceName}`,
      formatIndicatorValue(benchmarkValue, indicator.id),
      "benchmark provinsi",
      String(year),
    ]);
  }

  return {
    status: "ok",
    capability: "data_assistant",
    mode: "deterministic_primary",
    summary,
    keyFindings,
    evidence,
    comparisonTable: {
      caption: `${indicatorLabel} — ${entry.name} (${data.provinceName}, ${year})`,
      columns: ["Wilayah", "Nilai", "Status Lineage", "Tahun"],
      rows: comparisonRows,
    },
    provenance: buildRegencyProvenance(data, indicator.id, [
      `Lihat visualisasi peta kabupaten/kota di /peta-interaktif/?prov=${data.provinceBpsCode}.`,
    ]),
    followUpSuggestions: [
      `Berapa ${indicator.id === "kemiskinan" ? "RLS" : "kemiskinan"} ${entry.name} ${year}?`,
      `Berapa ${indicator.id} Provinsi ${data.provinceName} ${year}?`,
    ],
  };
}

/**
 * Asynchronously resolves and answers individual non-Lampung regency/city
 * queries directly from `/data/regencies/{provinceBpsCode}.json`.
 *
 * Returns `null` for provinces, Lampung regencies, rankings, trends, ambiguous
 * names, unknown places, or unsupported indicators so existing engines handle them.
 */
export async function tryAnswerNationalRegencyQueryAsync(
  question: string,
  history: readonly AiClientHistoryTurn[] = [],
  options: RegencyRetrievalOptions = {}
): Promise<AiVerifiedResponse | null> {
  void history;
  const q = question.trim();
  if (!q) return null;

  // Let comparative/ranking/trend questions pass through to national-query-engine.
  if (
    /\b(banding|perbandingan|ranking|peringkat|tertinggi|terendah|termiskin|terbaik|terburuk|terbesar|terkecil|top\s+\d+|\d+\s+(?:kabupaten|kota)|tren|perubahan|naik|turun|semua|seluruh|rata-rata\s+nasional)\b/i.test(
      q
    )
  ) {
    return null;
  }

  const resolved = resolveRegionAndIndicator(q);
  if (
    resolved.status !== "resolved" &&
    resolved.status !== "missing_year" &&
    resolved.status !== "unavailable_data"
  ) {
    return null;
  }

  const region = resolved.region;
  // Provinces and Lampung (18) stay on their existing engines.
  if (region.kind === "province" || region.parentProvinceBpsCode === "18") {
    return null;
  }

  const provCode = region.parentProvinceBpsCode;
  if (!provCode) return null;

  if (resolved.status === "missing_year") {
    return buildMissingYearClarification(
      region,
      resolved.indicator,
      resolved.availableYears
    );
  }

  if (resolved.status === "unavailable_data") {
    if (resolved.reason === "unsupported_year") {
      return buildUnsupportedYearRefusal(
        region,
        resolved.requestedYear,
        resolved.availableYears
      );
    }
    if (
      resolved.reason === "reparented_parent_source" &&
      resolved.indicator !== null
    ) {
      const loader = options.loader ?? loadProvinceRegencyData;
      const data = await loader(provCode);
      if (!data) return null;
      return buildValueResponse(
        region,
        resolved.indicator,
        resolved.requestedYear,
        data
      );
    }
    return null;
  }

  // resolved.status === "resolved"
  const loader = options.loader ?? loadProvinceRegencyData;
  const data = await loader(provCode);
  if (!data) return null;

  if (!data.years.includes(resolved.year)) {
    return buildUnsupportedYearRefusal(region, resolved.year, data.years);
  }

  return buildValueResponse(region, resolved.indicator, resolved.year, data);
}
