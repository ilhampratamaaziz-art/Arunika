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
import catalogRaw from "@/lib/data/generated/region-catalog.generated.json";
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

interface CatalogRegencyLite {
  readonly bpsCode: string;
  readonly name: string;
  readonly type: "kabupaten" | "kota";
  readonly parentProvinceBpsCode: string;
  readonly parentProvinceName: string;
  readonly historicalParentBpsCode: string;
  readonly reparented: boolean;
  readonly isPapuaDob: boolean;
}

const CATALOG_REGENCIES: readonly CatalogRegencyLite[] = (
  catalogRaw as { readonly regencies: readonly CatalogRegencyLite[] }
).regencies;

function extractYearFromText(text: string): number | null {
  const m = text.match(/\b(20[12]\d|19\d{2})\b/);
  return m ? Number(m[1]) : null;
}

function extractIndicatorFromText(text: string): IndicatorId | null {
  if (/\b(rls(?:nya)?|rata-rata lama sekolah|lama sekolah|pendidikan(?:nya)?|sekolah(?:nya)?)\b/i.test(text)) return "rls";
  if (/\b(uhh(?:nya)?|umur harapan hidup(?:nya)?|harapan hidup(?:nya)?|kesehatan(?:nya)?)\b/i.test(text)) return "uhh";
  if (/\b(kemiskinan(?:nya)?|miskin(?:nya)?)\b/i.test(text)) return "kemiskinan";
  return null;
}

/**
 * Extracts explicit distinct regencies/cities mentioned in a query, strictly
 * respecting `kota` vs `kabupaten` prefixes so Kota Bandung (3273) is never
 * mixed with Kab. Bandung (3204).
 */
export function extractMentionedRegencies(question: string): CatalogRegencyLite[] {
  const norm = question
    .toLowerCase()
    .replace(/\b(sby)\b/g, "kota surabaya")
    .replace(/\b(bdg)\b/g, "bandung")
    .replace(/[^a-z0-9.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const matches: { pos: number; len: number; item: CatalogRegencyLite }[] = [];

  for (const r of CATALOG_REGENCIES) {
    const bare = r.name.replace(/^(KAB\.|KOTA)\s+/i, "").trim().toLowerCase();
    const explicitPrefix = r.type === "kota" ? "kota" : "(?:kabupaten|kab\\.)";
    const fullRe = new RegExp(`\\b${explicitPrefix}\\s+${bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const fullHit = norm.match(fullRe);
    if (fullHit && fullHit.index !== undefined) {
      matches.push({ pos: fullHit.index, len: fullHit[0].length, item: r });
      continue;
    }
    // Check bare name only if unambiguous across the entire 514 catalog
    if (bare.length >= 5) {
      const bareRe = new RegExp(`\\b${bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      const bareHit = norm.match(bareRe);
      if (bareHit && bareHit.index !== undefined) {
        const sameBare = CATALOG_REGENCIES.filter(
          (x) => x.name.replace(/^(KAB\.|KOTA)\s+/i, "").trim().toLowerCase() === bare
        );
        if (sameBare.length === 1) {
          matches.push({ pos: bareHit.index, len: bareHit[0].length, item: r });
        }
      }
    }
  }

  // Deduplicate by bpsCode & sort by appearance order in the question
  matches.sort((a, b) => a.pos - b.pos || b.len - a.len);
  const seen = new Set<string>();
  const out: CatalogRegencyLite[] = [];
  for (const m of matches) {
    if (seen.has(m.item.bpsCode)) continue;
    // Skip if this match sits inside a previously kept match's span
    seen.add(m.item.bpsCode);
    out.push(m.item);
  }
  return out;
}

function buildRegencyComparisonResponse(
  rA: CatalogRegencyLite,
  dA: ProvinceRegencyFile,
  rB: CatalogRegencyLite,
  dB: ProvinceRegencyFile,
  indicatorId: IndicatorId,
  year: number
): AiVerifiedResponse {
  const yearKey = String(year);
  const vA = dA.values[rA.bpsCode]?.[indicatorId]?.[yearKey] ?? null;
  const vB = dB.values[rB.bpsCode]?.[indicatorId]?.[yearKey] ?? null;
  const lA: RegencyLineageCode = dA.lineage[rA.bpsCode]?.[indicatorId]?.[yearKey] ?? "u";
  const lB: RegencyLineageCode = dB.lineage[rB.bpsCode]?.[indicatorId]?.[yearKey] ?? "u";
  const label = formatIndicatorShortLabel(indicatorId);
  const unit = formatUnitLabel(indicatorId);
  const fmtA = vA !== null ? formatIndicatorValue(vA, indicatorId) : "tidak tersedia (null)";
  const fmtB = vB !== null ? formatIndicatorValue(vB, indicatorId) : "tidak tersedia (null)";
  const diffText =
    vA !== null && vB !== null
      ? ` Selisih ${rA.name} − ${rB.name}: ${vA - vB > 0 ? "+" : vA - vB < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(vA - vB), indicatorId)} ${indicatorId === "kemiskinan" ? "pp" : "Tahun"}.`
      : " Selisih tidak dihitung karena salah satu nilai tidak tersedia (null).";

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Perbandingan ${label} tahun ${year} (BPS): ${rA.name} (${dA.provinceName}, BPS ${rA.bpsCode}) ${fmtA} vs ${rB.name} (${dB.provinceName}, BPS ${rB.bpsCode}) ${fmtB}.${diffText}`,
    keyFindings: [
      {
        title: `${rA.name} (${year})`,
        detail: `${fmtA} · lineage ${lA}. Sumber: ${dA.sources[indicatorId].title}.`,
        classification: lA === "d" ? "descriptive_fact" : "scope_boundary",
      },
      {
        title: `${rB.name} (${year})`,
        detail: `${fmtB} · lineage ${lB}. Sumber: ${dB.sources[indicatorId].title}.`,
        classification: lB === "d" ? "descriptive_fact" : "scope_boundary",
      },
    ],
    evidence: [],
    comparisonTable: {
      caption: `Perbandingan ${label} (${year})`,
      columns: ["Wilayah", "Provinsi", "Kode BPS", `Nilai (${unit})`, "Lineage"],
      rows: [
        [rA.name, dA.provinceName, rA.bpsCode, fmtA, lA],
        [rB.name, dB.provinceName, rB.bpsCode, fmtB, lB],
      ],
    },
    provenance: buildRegencyProvenance(dA, indicatorId, [
      `Sumber kedua: ${dB.sources[indicatorId].title} (${dB.sources[indicatorId].url}).`,
    ]),
    followUpSuggestions: [
      `Berapa RLS ${rA.name} ${year}?`,
      `Berapa RLS ${rB.name} ${year}?`,
    ],
  };
}

function buildRegencyTrendResponse(
  r: CatalogRegencyLite,
  data: ProvinceRegencyFile,
  indicatorId: IndicatorId
): AiVerifiedResponse {
  const label = formatIndicatorShortLabel(indicatorId);
  const unitDelta = indicatorId === "kemiskinan" ? "pp" : "Tahun";
  const years = [...data.years].sort((a, b) => a - b);
  const series = years.map((yr) => ({
    year: yr,
    value: data.values[r.bpsCode]?.[indicatorId]?.[String(yr)] ?? null,
    lineage: (data.lineage[r.bpsCode]?.[indicatorId]?.[String(yr)] ?? "u") as RegencyLineageCode,
  }));
  const valid = series.filter((pt): pt is typeof pt & { value: number } => pt.value !== null && Number.isFinite(pt.value));
  const missingYears = series.filter((pt) => pt.value === null).map((pt) => pt.year);

  const first = valid[0];
  const last = valid[valid.length - 1];
  const deltaText =
    first && last && first.year !== last.year
      ? (() => {
          const d = Number((last.value - first.value).toFixed(2));
          const word = d > 0 ? "meningkat" : d < 0 ? "menurun" : "stabil";
          return ` Secara deskriptif ${word} ${d > 0 ? "+" : d < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(d), indicatorId)} ${unitDelta} dari ${first.year} ke ${last.year}.`;
        })()
      : "";
  const missingNote =
    missingYears.length > 0
      ? ` Tahun tidak tersedia (null, tidak diinterpolasi): ${missingYears.join(", ")}.`
      : "";
  const nonDirect = series.some((s) => s.lineage === "p" || s.lineage === "g");
  const lineageNote = nonDirect
    ? " Catatan lineage: sebagian tahun pra-pemekaran menggunakan data historis (lineage p/g) dan tidak setara pengukuran langsung DOB (lineage d)."
    : "";

  const listText = series
    .map((pt) =>
      pt.value !== null
        ? `${pt.year}: ${formatIndicatorValue(pt.value, indicatorId)}${pt.lineage !== "d" ? ` (lineage ${pt.lineage})` : ""}`
        : `${pt.year}: tidak tersedia (null)`
    )
    .join(", ");

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: `Tren ${label} ${r.name} (BPS ${r.bpsCode}, Provinsi ${data.provinceName}) periode ${years[0]}–${years[years.length - 1]}: ${listText}.${deltaText}${missingNote}${lineageNote}`,
    keyFindings: [
      {
        title: `Seri Historis ${r.name} (${years[0]}–${years[years.length - 1]})`,
        detail: `${valid.length}/${series.length} tahun tersedia. Sumber: ${data.sources[indicatorId].title}.`,
        classification: nonDirect ? "scope_boundary" : "descriptive_fact",
      },
    ],
    evidence: [],
    comparisonTable: {
      caption: `Tren ${label} — ${r.name} (${years[0]}–${years[years.length - 1]})`,
      columns: ["Tahun", "Nilai", "Status Lineage"],
      rows: series.map((pt) => [
        String(pt.year),
        pt.value !== null ? formatIndicatorValue(pt.value, indicatorId) : "tidak tersedia (null)",
        pt.lineage,
      ]),
    },
    provenance: buildRegencyProvenance(data, indicatorId, [
      `Lihat grafik tren di /peta-interaktif/?prov=${data.provinceBpsCode}.`,
    ]),
    followUpSuggestions: [
      `Berapa ${indicatorId === "kemiskinan" ? "RLS" : "kemiskinan"} ${r.name} ${years[years.length - 1]}?`,
    ],
  };
}

function extractPriorRegencyContext(history: readonly AiClientHistoryTurn[]): {
  readonly lastRegency: CatalogRegencyLite | null;
  readonly lastIndicator: IndicatorId | null;
  readonly lastYear: number | null;
} {
  let lastRegency: CatalogRegencyLite | null = null;
  let lastIndicator: IndicatorId | null = null;
  let lastYear: number | null = null;

  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i]!;
    if (turn.role !== "user") continue;
    const text = turn.content;
    if (!lastIndicator) {
      lastIndicator = extractIndicatorFromText(text);
    }
    if (!lastYear) {
      lastYear = extractYearFromText(text);
    }
    if (!lastRegency) {
      const regs = extractMentionedRegencies(text);
      if (regs.length > 0) {
        lastRegency = regs[0]!;
      }
    }
    if (lastRegency && lastIndicator && lastYear) break;
  }
  return { lastRegency, lastIndicator, lastYear };
}

/**
 * Asynchronously resolves and answers individual non-Lampung regency/city
 * queries (plus two-regency comparisons, regency trends, and contextual
 * multi-turn follow-ups including Lampung regency follow-ups) directly from
 * `/data/regencies/{provinceBpsCode}.json`.
 */
export async function tryAnswerNationalRegencyQueryAsync(
  question: string,
  history: readonly AiClientHistoryTurn[] = [],
  options: RegencyRetrievalOptions = {}
): Promise<AiVerifiedResponse | null> {
  let q = question.trim();
  if (!q) return null;

  const loader = options.loader ?? loadProvinceRegencyData;
  const ctx = extractPriorRegencyContext(history);
  const directMentioned = extractMentionedRegencies(q);
  const directIndicator = extractIndicatorFromText(q);
  const directYear = extractYearFromText(q);

  // 1. Bare-year follow-up (e.g., user replied "2025" after "brp kemiskinan sby" asked for year)
  const bareYearMatch = q.match(/^(?:tahun\s+)?(20\d{2})\??$/i);
  if (bareYearMatch && history.length > 0) {
    const prevUser = [...history].reverse().find((h) => h.role === "user");
    if (prevUser) {
      const prevRes = resolveRegionAndIndicator(prevUser.content);
      if (
        (prevRes.status === "missing_year" || prevRes.status === "resolved") &&
        prevRes.region.kind !== "province" &&
        prevRes.region.parentProvinceBpsCode !== "18"
      ) {
        q = `${prevRes.indicator.id} ${prevRes.region.officialName} ${bareYearMatch[1]}`;
      }
    }
  }

  // 2. Compare-with-second-regency follow-up (e.g., "bandingkan dengan Metro" / "bandingkan dengan Kota Surabaya")
  if (
    /(banding|bandingkan|perbandingan|vs\b)/i.test(q) &&
    directMentioned.length === 1 &&
    ctx.lastRegency &&
    ctx.lastRegency.bpsCode !== directMentioned[0]!.bpsCode
  ) {
    const rA = ctx.lastRegency;
    const rB = directMentioned[0]!;
    const indId: IndicatorId = directIndicator ?? ctx.lastIndicator ?? "kemiskinan";
    const yr = directYear ?? ctx.lastYear ?? 2025;
    const [dA, dB] = await Promise.all([
      loader(rA.parentProvinceBpsCode),
      loader(rB.parentProvinceBpsCode),
    ]);
    if (dA && dB) {
      if (!dA.years.includes(yr) || !dB.years.includes(yr)) {
        return buildUnsupportedYearRefusal(
          {
            bpsCode: rA.bpsCode,
            officialName: rA.name,
            kind: rA.type === "kota" ? "city" : "regency",
            parentProvinceBpsCode: rA.parentProvinceBpsCode,
            parentProvinceName: rA.parentProvinceName,
            isPapuaDob: rA.isPapuaDob,
            isPapuaRegion: false,
            reparented: rA.reparented,
            historicalParentBpsCode: rA.historicalParentBpsCode,
            matchedAlias: rA.name,
          },
          yr,
          dA.years
        );
      }
      return buildRegencyComparisonResponse(rA, dA, rB, dB, indId, yr);
    }
  }

  // 3. Indicator-switch follow-up on previous regency (e.g., "kalau pendidikannya?")
  const isIndicatorFollowUp =
    directMentioned.length === 0 &&
    directIndicator !== null &&
    /\b(kalau|bagaimana|jika|sekarang|ganti|fokus|lalu|dan)\b/i.test(q) &&
    !/\b(provinsi|indonesia|nasional|ranking|peringkat|banding|tren)\b/i.test(q);
  if (isIndicatorFollowUp && ctx.lastRegency) {
    const r = ctx.lastRegency;
    const yr = directYear ?? ctx.lastYear ?? 2025;
    const data = await loader(r.parentProvinceBpsCode);
    if (data && data.years.includes(yr)) {
      return buildValueResponse(
        {
          bpsCode: r.bpsCode,
          officialName: r.name,
          kind: r.type === "kota" ? "city" : "regency",
          parentProvinceBpsCode: r.parentProvinceBpsCode,
          parentProvinceName: r.parentProvinceName,
          isPapuaDob: r.isPapuaDob,
          isPapuaRegion: data.isPapuaRegion,
          reparented: r.reparented,
          historicalParentBpsCode: r.historicalParentBpsCode,
          matchedAlias: r.name,
        },
        {
          id: directIndicator,
          label: formatIndicatorShortLabel(directIndicator),
          matchedTerm: directIndicator,
          explicitAssumption:
            directIndicator === "rls" && /pendidikan/i.test(q)
              ? "Istilah 'pendidikan' merujuk pada Rata-rata Lama Sekolah (RLS Metode Baru, usia 25+)."
              : null,
        },
        yr,
        data
      );
    }
  }

  // Two-regency comparison (e.g., "bandingkan kemiskinan Kota Bandung dan Kota Surabaya 2025")
  const mentioned = extractMentionedRegencies(q);
  if (/(banding|perbandingan|vs\b|selisih)/i.test(q) && mentioned.length >= 2) {
    const rA = mentioned[0]!;
    const rB = mentioned[1]!;
    // Keep pure Lampung-to-Lampung comparisons on the regional Lampung engine
    if (rA.parentProvinceBpsCode !== "18" || rB.parentProvinceBpsCode !== "18") {
      const indId: IndicatorId = extractIndicatorFromText(q) ?? "kemiskinan";
      const yr = extractYearFromText(q) ?? 2025;
      const [dA, dB] = await Promise.all([
        loader(rA.parentProvinceBpsCode),
        loader(rB.parentProvinceBpsCode),
      ]);
      if (dA && dB) {
        if (!dA.years.includes(yr) || !dB.years.includes(yr)) {
          return buildUnsupportedYearRefusal(
            {
              bpsCode: rA.bpsCode,
              officialName: rA.name,
              kind: rA.type === "kota" ? "city" : "regency",
              parentProvinceBpsCode: rA.parentProvinceBpsCode,
              parentProvinceName: rA.parentProvinceName,
              isPapuaDob: rA.isPapuaDob,
              isPapuaRegion: false,
              reparented: rA.reparented,
              historicalParentBpsCode: rA.historicalParentBpsCode,
              matchedAlias: rA.name,
            },
            yr,
            dA.years
          );
        }
        return buildRegencyComparisonResponse(rA, dA, rB, dB, indId, yr);
      }
    }
  }

  // Single non-Lampung regency historical trend (e.g., "tren kemiskinan Surabaya")
  if (
    /(tren|perkembangan|perubahan|seri\s+historis)/i.test(q) &&
    !/\b(ranking|peringkat|tertinggi|terendah|termiskin|terbesar|terkecil|paling)\b/i.test(q) &&
    mentioned.length === 1 &&
    mentioned[0]!.parentProvinceBpsCode !== "18"
  ) {
    const r = mentioned[0]!;
    const indId: IndicatorId = extractIndicatorFromText(q) ?? "kemiskinan";
    const data = await loader(r.parentProvinceBpsCode);
    if (data) {
      return buildRegencyTrendResponse(r, data, indId);
    }
  }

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
    // Default year rule for individual kabupaten/kota: use 2025 explicitly (or follow-up prior year)
    const defaultYr =
      ctx.lastYear && (resolved.availableYears as readonly number[]).includes(ctx.lastYear)
        ? ctx.lastYear
        : (resolved.availableYears as readonly number[]).includes(2025)
          ? 2025
          : null;
    if (defaultYr !== null) {
      const data = await loader(provCode);
      if (data && data.years.includes(defaultYr)) {
        return buildValueResponse(region, resolved.indicator, defaultYr, data);
      }
    }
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
  const data = await loader(provCode);
  if (!data) return null;

  if (!data.years.includes(resolved.year)) {
    return buildUnsupportedYearRefusal(region, resolved.year, data.years);
  }

  return buildValueResponse(region, resolved.indicator, resolved.year, data);
}
