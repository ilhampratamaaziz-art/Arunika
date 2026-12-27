/**
 * ARUNIKA — Deterministic National Development Intelligence Query Engine (Phase 6).
 *
 * Answers natural-language Indonesian queries about the verified 2025 national dataset
 * (38 provinces × 3 indicators = 114 observations + 3 official BPS Indonesia benchmarks)
 * without fabricating values, interpolating years, or making unsupported causal claims.
 *
 * Routing discipline:
 * - Lampung regency/city queries (e.g., "Pesawaran", "Metro", "kabupaten/kota di Lampung")
 *   return `null` so the caller delegates to the existing Lampung 2021–2025 engine.
 * - Unsupported indicators (e.g., pengangguran, inflasi, PDRB, stunting, IPM) return an
 *   explicit `out_of_scope` explanation.
 * - Unsupported years for national queries (anything other than 2025) refuse fabrication
 *   and explain that national data covers snapshot 2025 only.
 */

import type { IndicatorId } from "@/types/data.types";
import type {
  AiVerifiedResponse,
  EvidenceItem,
  ProvenanceMetadata,
  VerifiedKeyFinding,
} from "@/lib/ai/types";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import {
  getNationalIndicatorRanking,
  getNationalObservation2025,
  getNationalProvinces2025,
  getNationalReferenceBenchmark,
  getNationalRegionalDistribution,
  loadNational2025Payload,
  type NationalProvinceEntry,
} from "@/lib/data/national-dataset";
import {
  getNationalIndicatorInsight,
  getNationalPairwiseCorrelation,
} from "@/lib/data/national-insights";
import { getNationalIndicatorProfileBundle } from "@/lib/data/national-insight-engine";
import { buildProvinceIntelligenceProfile } from "@/lib/data/province-intelligence";
import {
  PRIORITY_PRESETS,
  formatWeightPct,
  runPrioritySimulation,
  type PriorityPresetId,
} from "@/lib/data/priority-simulator";
import {
  NATIONAL_MAP_YEARS,
  PAPUA_DOB_BPS_CODES,
  PAPUA_MOTHER_BPS_CODES,
  computeNationalMapSummaryStats,
  getNationalBenchmarkSeries,
  getNationalHistoricalBenchmark,
  getNationalHistoricalRankings,
  getNationalObservationForYear,
  getNationalTimeSeries,
  getPovertyChangeCheck2021To2025,
  type NationalMapYear,
} from "@/lib/data/national-map-helpers";
import {
  buildResolverClarificationMessage,
  resolveRegionAndIndicator,
} from "@/lib/ai/region-indicator-resolver";
import regency2025SnapshotRaw from "@/lib/data/generated/regency-2025-snapshot.generated.json";

interface RegencySnapshot2025Item {
  readonly bpsCode: string;
  readonly name: string;
  readonly type: "kabupaten" | "kota";
  readonly provinceBpsCode: string;
  readonly provinceName: string;
  readonly kemiskinan: number | null;
  readonly rls: number | null;
  readonly uhh: number | null;
}

const REGENCY_2025_ITEMS = (
  regency2025SnapshotRaw as { readonly items: readonly RegencySnapshot2025Item[] }
).items;

const LAMPUNG_REGENCY_PATTERNS = [
  "lampung barat",
  "tanggamus",
  "lampung selatan",
  "lampung timur",
  "lampung tengah",
  "lampung utara",
  "way kanan",
  "tulang bawang barat",
  "tulang bawang",
  "pesawaran",
  "pringsewu",
  "mesuji",
  "pesisir barat",
  "bandar lampung",
  "kota metro",
  "kabupaten/kota di lampung",
  "kabupaten di lampung",
  "kab/kota di lampung",
  "kab/kota lampung",
  "15 kabupaten",
  "15 kab",
  "wilkerstat",
  "pencilan iqr",
  "anomali iqr",
] as const;

const UNSUPPORTED_INDICATORS = [
  "pengangguran",
  "tpt",
  "inflasi",
  "pdrb",
  "gdp",
  "stunting",
  "gizi buruk",
  "ipm",
  "indeks pembangunan manusia",
  "rasio gini",
  "gini ratio",
  "kriminalitas",
  "suku bunga",
  "kurs rupiah",
  "apbd",
  "belanja daerah",
  "pendapatan asli daerah",
  "infrastruktur",
  "jalan rusak",
  "jembatan",
  "indeks inovasi teknologi",
  "indeks inovasi",
  "inovasi teknologi",
  "indeks kebahagiaan",
  "kebahagiaan",
  "pdrb per kapita",
  "kualitas udara",
  "literasi digital",
] as const;

const PROVINCE_ALIASES: readonly { readonly alias: string; readonly code: string }[] = [
  { alias: "papua barat daya", code: "92" },
  { alias: "papua pegunungan", code: "97" },
  { alias: "papua selatan", code: "95" },
  { alias: "papua tengah", code: "96" },
  { alias: "papua barat", code: "91" },
  { alias: "kepulauan bangka belitung", code: "19" },
  { alias: "bangka belitung", code: "19" },
  { alias: "babel", code: "19" },
  { alias: "kepulauan riau", code: "21" },
  { alias: "kepri", code: "21" },
  { alias: "daerah istimewa yogyakarta", code: "34" },
  { alias: "di yogyakarta", code: "34" },
  { alias: "yogyakarta", code: "34" },
  { alias: "jogja", code: "34" },
  { alias: "diy", code: "34" },
  { alias: "dki jakarta", code: "31" },
  { alias: "jakarta", code: "31" },
  { alias: "jkt", code: "31" },
  { alias: "dki", code: "31" },
  { alias: "sumatera utara", code: "12" },
  { alias: "sumatera barat", code: "13" },
  { alias: "sumatera selatan", code: "16" },
  { alias: "sumut", code: "12" },
  { alias: "sumbar", code: "13" },
  { alias: "sumsel", code: "16" },
  { alias: "jawa barat", code: "32" },
  { alias: "jawa tengah", code: "33" },
  { alias: "jawa timur", code: "35" },
  { alias: "jabar", code: "32" },
  { alias: "jateng", code: "33" },
  { alias: "jatim", code: "35" },
  { alias: "nusa tenggara barat", code: "52" },
  { alias: "nusa tenggara timur", code: "53" },
  { alias: "ntb", code: "52" },
  { alias: "ntt", code: "53" },
  { alias: "kalimantan barat", code: "61" },
  { alias: "kalimantan tengah", code: "62" },
  { alias: "kalimantan selatan", code: "63" },
  { alias: "kalimantan timur", code: "64" },
  { alias: "kalimantan utara", code: "65" },
  { alias: "kalbar", code: "61" },
  { alias: "kalteng", code: "62" },
  { alias: "kalsel", code: "63" },
  { alias: "kaltim", code: "64" },
  { alias: "kaltara", code: "65" },
  { alias: "sulawesi utara", code: "71" },
  { alias: "sulawesi tengah", code: "72" },
  { alias: "sulawesi selatan", code: "73" },
  { alias: "sulawesi tenggara", code: "74" },
  { alias: "sulawesi barat", code: "76" },
  { alias: "sulut", code: "71" },
  { alias: "sulteng", code: "72" },
  { alias: "sulsel", code: "73" },
  { alias: "sultra", code: "74" },
  { alias: "sulbar", code: "76" },
  { alias: "maluku utara", code: "82" },
  { alias: "malut", code: "82" },
  { alias: "maluku", code: "81" },
  { alias: "gorontalo", code: "75" },
  { alias: "bengkulu", code: "17" },
  { alias: "banten", code: "36" },
  { alias: "jambi", code: "15" },
  { alias: "aceh", code: "11" },
  { alias: "riau", code: "14" },
  { alias: "bali", code: "51" },
  { alias: "lampung", code: "18" },
  { alias: "papua", code: "94" },
];

const INDICATOR_ORDER: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];

const BPS_VAR_ID: Readonly<Record<IndicatorId, 36 | 243 | 241>> = {
  kemiskinan: 36,
  rls: 243,
  uhh: 241,
};

function buildNationalProvenance(extraNotes: readonly string[] = []): ProvenanceMetadata {
  const payload = loadNational2025Payload();
  return {
    datasetVersion: payload.dataset_version,
    sourceCsvSha256: `national-2021-2025-retrieved-${payload.retrieval_date}`,
    sourceInstitution: "Badan Pusat Statistik (BPS) RI — Seri Nasional 2021–2025",
    coveragePeriod: "2021–2025",
    regionCount: 15,
    methodologyNotes: [
      "Dataset nasional ARUNIKA mencakup seri historis resmi BPS RI 2021–2025 (534 observasi terverifikasi + 15 benchmark resmi Indonesia): 2021–2023 mencakup 34 provinsi (pra-pemekaran Papua) dan 2024–2025 mencakup 38 provinsi (pasca-pemekaran Papua).",
      "Kemiskinan mengacu pada periode Maret (Susenas; seri September tidak dicampur), RLS menggunakan Metode Baru IPM (usia 25+), dan UHH menggunakan Metode Baru Long Form SP2020 gabungan.",
      ...extraNotes,
    ],
    limitations: [
      "Pada tahun 2021–2023, 4 provinsi DOB Papua — Papua Barat Daya (BPS 92), Papua Selatan (BPS 95), Papua Tengah (BPS 96), dan Papua Pegunungan (BPS 97) — bernilai null karena belum dimekarkan/diterbitkan BPS; tidak dianggap nol dan tidak di-backcast.",
      "Nilai Papua (BPS 94) dan Papua Barat (BPS 91) pada 2021–2023 mencakup wilayah induk pra-pemekaran sehingga tidak dapat dibandingkan langsung dengan seri 2024–2025.",
      "Perbandingan deskriptif dan korelasi statistik tidak membuktikan hubungan sebab-akibat.",
    ],
  };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function includesWord(text: string, phrase: string): boolean {
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(phrase)}([^a-z0-9]|$)`, "i");
  return re.test(text);
}

function detectIndicators(q: string): IndicatorId[] {
  const found: IndicatorId[] = [];
  if (/(kemiskinan|kemiskn|kmiskinan|miskin|miskn|poverty)/i.test(q)) found.push("kemiskinan");
  if (/(^|[^a-z])rls([^a-z]|$)|lama sekolah|lama skolah|pendidikan|penddik|pndidikan/i.test(q)) found.push("rls");
  if (/(^|[^a-z])uhh([^a-z]|$)|harapan hidup|hrapan hidup|kesehatan|keshatan|kshatan|ahh/i.test(q)) found.push("uhh");
  return found;
}

function consonantSkeleton(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/[aeiou]/g, "");
}

function detectProvinces(q: string): NationalProvinceEntry[] {
  const provinces = getNationalProvinces2025();
  const byCode = new Map(provinces.map((p) => [p.bps_code, p]));
  let working = q.toLowerCase();
  const matchedCodes: string[] = [];
  const seen = new Set<string>();

  for (const { alias, code } of PROVINCE_ALIASES) {
    if (seen.has(code)) continue;
    const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(alias)}([^a-z0-9]|$)`, "gi");
    if (re.test(working)) {
      seen.add(code);
      matchedCodes.push(code);
      // Mask matched span so "papua barat daya" does not double-match "papua barat" or "papua"
      working = working.replace(re, " ___ ");
    }
  }

  // Deterministic typo fallback (e.g., "jwa timr" -> "jawa timur") via consonant skeleton on tokens/bigrams
  if (matchedCodes.length === 0) {
    const tokens = q
      .toLowerCase()
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    const candidates: string[] = [...tokens];
    for (let i = 0; i + 1 < tokens.length; i += 1) {
      candidates.push(`${tokens[i]} ${tokens[i + 1]}`);
    }
    for (let i = 0; i + 2 < tokens.length; i += 1) {
      candidates.push(`${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`);
    }
    const candidateSkeletons = new Set(
      candidates.map(consonantSkeleton).filter((sk) => sk.length >= 4)
    );
    for (const { alias, code } of PROVINCE_ALIASES) {
      if (seen.has(code) || alias.length < 6) continue;
      const aliasSk = consonantSkeleton(alias);
      if (aliasSk.length >= 4 && candidateSkeletons.has(aliasSk)) {
        seen.add(code);
        matchedCodes.push(code);
      }
    }
  }

  return matchedCodes
    .map((c) => byCode.get(c))
    .filter((p): p is NationalProvinceEntry => Boolean(p));
}

function detectYears(q: string): number[] {
  const matches = q.match(/\b(201\d|202\d|2030)\b/g);
  if (!matches) return [];
  return [...new Set(matches.map(Number))];
}

function makeEvidence(
  provCode: string,
  provName: string,
  indId: IndicatorId
): EvidenceItem | null {
  const obs = getNationalObservation2025(provCode, indId);
  if (!obs || obs.value === null) return null;
  const def = INDICATOR_DEFINITIONS[indId];
  return {
    evidenceId: `nat:${indId}:${provCode}:2025`,
    indicatorId: indId,
    indicatorOfficialName: def.officialName,
    bpsVariableId: BPS_VAR_ID[indId],
    regionCode: "ALL_15",
    regionName: `${provName} (BPS ${provCode})`,
    period: obs.reference_period,
    numericValue: obs.value,
    formattedValue: formatIndicatorValue(obs.value, indId, obs.raw_value_precision),
    unit: def.displayUnit,
    calculationMethod: obs.methodology,
    source: `${obs.source_table_name} (${obs.source_url})`,
  };
}

function isLampungRegencyQuery(q: string): boolean {
  if (LAMPUNG_REGENCY_PATTERNS.some((p) => includesWord(q, p))) return true;
  // Bare "metro" refers to Kota Metro unless accompanied by national context
  if (includesWord(q, "metro") && !/(indonesia|nasional|provinsi)/i.test(q)) {
    return true;
  }
  return false;
}

function buildUnsupportedIndicatorResponse(term: string): AiVerifiedResponse {
  return {
    status: "out_of_scope",
    capability: null,
    mode: "scope_refusal",
    summary: `Indikator "${term}" belum tersedia di dataset ARUNIKA. Saat ini ARUNIKA hanya memiliki 3 indikator resmi BPS: Persentase Penduduk Miskin, Rata-rata Lama Sekolah (RLS Metode Baru), dan Umur Harapan Hidup (UHH LF SP2020).`,
    keyFindings: [
      {
        title: "Indikator yang Tersedia",
        detail:
          "Kemiskinan (Maret 2025), RLS (2025 Metode Baru), dan UHH (2025 LF SP2020) untuk 38 provinsi, plus seri historis 2021–2025 untuk 15 kabupaten/kota Provinsi Lampung.",
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    provenance: buildNationalProvenance(),
    followUpSuggestions: [
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
      "Provinsi mana yang memiliki RLS tertinggi?",
      "Bagaimana posisi Lampung dibandingkan Indonesia?",
    ],
  };
}

function buildUnsupportedNationalYearResponse(years: number[]): AiVerifiedResponse {
  return {
    status: "out_of_scope",
    capability: null,
    mode: "scope_refusal",
    summary: `Data nasional untuk tahun ${years.join(", ")} belum tersedia di ARUNIKA. Cakupan resmi BPS RI yang telah diverifikasi adalah periode 2021–2025 (34 provinsi untuk 2021–2023 dan 38 provinsi untuk 2024–2025). ARUNIKA tidak melakukan interpolasi, ekstrapolasi, atau mengarang angka di luar periode tersebut.`,
    keyFindings: [
      {
        title: "Cakupan Tahun yang Diverifikasi",
        detail:
          "Nasional BPS RI: 2021–2023 (34 provinsi/tahun, 4 DOB Papua null) dan 2024–2025 (38 provinsi/tahun), total 534 observasi + 15 benchmark. Studi Regional Lampung (15 kabupaten/kota): 2021–2025 (225 observasi).",
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    provenance: buildNationalProvenance(),
    followUpSuggestions: [
      "Bagaimana perkembangan kemiskinan Indonesia dari 2021 sampai 2025?",
      "Provinsi mana yang memiliki RLS tertinggi pada 2022?",
      "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
    ],
  };
}

function buildGreetingResponse(): AiVerifiedResponse {
  return {
    status: "ok",
    capability: "data_assistant",
    mode: "deterministic_primary",
    summary:
      "Halo! Saya ARUNIKA AI — asisten intelijen data pembangunan nasional Indonesia. Saya membantu menjelajahi, membandingkan, dan memahami data resmi Badan Pusat Statistik (BPS) untuk 38 provinsi Indonesia dan 514 kabupaten/kota periode 2021–2025 (Kemiskinan, Rata-rata Lama Sekolah/RLS, dan Umur Harapan Hidup/UHH), termasuk studi regional mendalam Provinsi Lampung.",
    keyFindings: [
      {
        title: "Cakupan Nasional (38 Provinsi · 2021–2025)",
        detail:
          "Tanyakan peringkat provinsi, filter ambang batas, perbandingan antarprovinsi/pulau, tren 2021–2025, maupun status pemekaran DOB Papua (34 vs 38 provinsi).",
        classification: "descriptive_fact",
      },
      {
        title: "Cakupan Regional (514 Kab/Kota & Lampung)",
        detail:
          "Sebutkan nama kabupaten/kota Lampung (misalnya Metro, Pesawaran, Lampung Utara) untuk analisis sub-provinsi 2021–2025 dan uji sensitivitas IQR.",
        classification: "descriptive_fact",
      },
    ],
    evidence: [],
    provenance: buildNationalProvenance([
      "ARUNIKA AI hanya menggunakan data resmi BPS terverifikasi tanpa mengarang angka.",
    ]),
    followUpSuggestions: [
      "5 provinsi termiskin tahun 2025?",
      "Berapa kemiskinan Lampung 2025?",
      "Provinsi dengan kemiskinan di bawah 5 persen?",
    ],
  };
}

function buildTopNPoorestResponse(
  n: number,
  year: NationalMapYear
): AiVerifiedResponse {
  const limit = Math.max(1, Math.min(38, n));
  const bench = getNationalReferenceBenchmark("kemiskinan");
  const rows =
    year === 2025
      ? getNationalIndicatorRanking("kemiskinan")
          .filter((r): r is typeof r & { readonly value: number } => r.value !== null)
          .sort((a, b) => b.value - a.value)
      : getNationalHistoricalRankings(year, "kemiskinan")
          .filter((r): r is typeof r & { readonly value: number } => r.value !== null)
          .sort((a, b) => b.value - a.value);

  const top = rows.slice(0, limit);
  const officialVal = year === 2025 ? bench?.value ?? null : null;
  const evidence: EvidenceItem[] =
    year === 2025
      ? top
          .map((r) => makeEvidence(r.provinceBpsCode, r.provinceName, "kemiskinan"))
          .filter((ev): ev is EvidenceItem => ev !== null)
      : [];

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Berikut ${top.length} provinsi dengan persentase penduduk miskin tertinggi (termiskin) di Indonesia tahun ${year} (cakupan ${rows.length} provinsi BPS RI): ${top.map((r, idx) => `${idx + 1}. ${r.provinceName} (${formatIndicatorValue(r.value, "kemiskinan")})`).join(", ")}.${officialVal !== null ? ` Benchmark resmi BPS Indonesia 2025: ${formatIndicatorValue(officialVal, "kemiskinan", bench?.raw_value_precision)}.` : ""}`,
    keyFindings: [
      {
        title: `Urutan ${top.length} Provinsi Kemiskinan Tertinggi (${year})`,
        detail: `Diurutkan dari persentase tertinggi ke lebih rendah. Peringkat teratas beban kemiskinan: ${top[0]?.provinceName ?? "—"} (${formatIndicatorValue(top[0]?.value ?? null, "kemiskinan")}).`,
        classification: "descriptive_fact",
      },
    ],
    evidence,
    comparisonTable: {
      caption: `${top.length} Provinsi Termiskin Indonesia (${year})`,
      columns: ["No", "Provinsi", "Kelompok Pulau", "Kemiskinan", ...(officialVal !== null ? ["Δ Indonesia"] : [])],
      rows: top.map((r, idx) => {
        const delta = officialVal !== null ? Number((r.value - officialVal).toFixed(2)) : null;
        return [
          `#${idx + 1}`,
          r.provinceName,
          r.islandGroup,
          formatIndicatorValue(r.value, "kemiskinan"),
          ...(officialVal !== null
            ? [delta !== null ? `${delta > 0 ? "+" : delta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(delta), "kemiskinan")} pp` : "N/A"]
            : []),
        ];
      }),
    },
    provenance: buildNationalProvenance([
      year <= 2023 ? "Seri pra-pemekaran 34 provinsi (4 DOB Papua null dan dikecualikan)." : "Seri pasca-pemekaran 38 provinsi resmi BPS RI.",
    ]),
    followUpSuggestions: [
      "Provinsi dengan kemiskinan di bawah 5 persen?",
      "Bandingkan Papua Pegunungan dan Bali tahun 2025.",
      "Bagaimana tren kemiskinan Indonesia dari 2021 sampai 2025?",
    ],
  };
}

function buildThresholdFilterResponse(
  indId: IndicatorId,
  op: "<" | "<=" | ">" | ">=",
  threshold: number,
  year: NationalMapYear
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const allRows =
    year === 2025
      ? getNationalIndicatorRanking(indId).filter((r): r is typeof r & { readonly value: number } => r.value !== null)
      : getNationalHistoricalRankings(year, indId).filter((r): r is typeof r & { readonly value: number } => r.value !== null);

  const matchFn = (v: number) => {
    if (op === "<") return v < threshold;
    if (op === "<=") return v <= threshold;
    if (op === ">") return v > threshold;
    return v >= threshold;
  };

  const matched = allRows
    .filter((r) => matchFn(r.value))
    .sort((a, b) => (op === "<" || op === "<=" ? a.value - b.value : b.value - a.value));

  const opLabel =
    op === "<" ? "di bawah" : op === "<=" ? "maksimal" : op === ">" ? "di atas" : "minimal";
  const unitLabel = indId === "kemiskinan" ? "%" : " Tahun";
  const threshText = `${String(threshold).replace(".", ",")}${unitLabel}`;

  const evidence: EvidenceItem[] =
    year === 2025
      ? matched
          .map((r) => makeEvidence(r.provinceBpsCode, r.provinceName, indId))
          .filter((ev): ev is EvidenceItem => ev !== null)
      : [];

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary:
      matched.length > 0
        ? `Terdapat ${matched.length} dari ${allRows.length} provinsi dengan nilai ${def.shortLabel} ${opLabel} ${threshText} pada tahun ${year}: ${matched.map((r) => `${r.provinceName} (${formatIndicatorValue(r.value, indId)})`).join(", ")}.`
        : `Tidak ada provinsi dengan nilai ${def.shortLabel} ${opLabel} ${threshText} pada tahun ${year} (cakupan ${allRows.length} provinsi BPS RI).`,
    keyFindings: [
      {
        title: `Filter Numerik Eksak (${def.shortLabel} ${op} ${threshText}, ${year})`,
        detail: `Evaluasi ketat menggunakan operator '${op}' terhadap ${allRows.length} provinsi terverifikasi BPS (tanpa mengikutsertakan nilai batas apabila operator bersifat ketat).`,
        classification: "descriptive_fact",
      },
    ],
    evidence,
    comparisonTable:
      matched.length > 0
        ? {
            caption: `Provinsi dengan ${def.shortLabel} ${opLabel} ${threshText} (${year})`,
            columns: ["No", "Provinsi", "Kelompok Pulau", def.shortLabel, "Rank Nasional"],
            rows: matched.map((r, idx) => [
              String(idx + 1),
              r.provinceName,
              r.islandGroup,
              formatIndicatorValue(r.value, indId),
              `#${r.rank ?? "-"}/${allRows.length}`,
            ]),
          }
        : undefined,
    provenance: buildNationalProvenance([
      `Filter dihitung secara deterministik dari data resmi BPS RI tahun ${year}.`,
    ]),
    followUpSuggestions: [
      "5 provinsi termiskin?",
      "Berapa kemiskinan Indonesia tahun 2025?",
      "Bandingkan Bali dan DKI Jakarta tahun 2025.",
    ],
  };
}

function buildLargestProvinceChangeResponse(
  indId: IndicatorId,
  startYear: NationalMapYear,
  endYear: NationalMapYear,
  explicitAssumption?: string,
  direction: "increase" | "decrease" | "not_decrease" | "improve" = "improve"
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const unitDelta = indId === "kemiskinan" ? "pp" : "Tahun";
  const excludedCodes = new Set(["91", "92", "94", "95", "96", "97"]); // 2 mother + 4 DOB Papua (boundary shift)
  const provinces = getNationalProvinces2025();

  const allChanges: {
    readonly code: string;
    readonly name: string;
    readonly island: string;
    readonly vStart: number;
    readonly vEnd: number;
    readonly absDelta: number;
    readonly relPct: number;
  }[] = [];

  for (const p of provinces) {
    if (startYear <= 2023 && endYear >= 2024 && excludedCodes.has(p.bps_code)) continue;
    const s = getNationalTimeSeries(p.bps_code, indId);
    const vStart = s.find((x) => x.year === startYear)?.value ?? null;
    const vEnd = s.find((x) => x.year === endYear)?.value ?? null;
    if (vStart === null || vEnd === null) continue;
    allChanges.push({
      code: p.bps_code,
      name: p.name,
      island: p.island_group,
      vStart,
      vEnd,
      absDelta: Number((vEnd - vStart).toFixed(2)),
      relPct: vStart !== 0 ? Number((((vEnd - vStart) / vStart) * 100).toFixed(2)) : 0,
    });
  }

  // Filter strictly according to requested direction (never substitute opposite direction)
  const filtered =
    direction === "increase"
      ? allChanges.filter((c) => c.absDelta > 0)
      : direction === "decrease"
        ? allChanges.filter((c) => c.absDelta < 0)
        : direction === "not_decrease"
          ? allChanges.filter((c) => c.absDelta >= 0)
          : allChanges;

  if (filtered.length === 0) {
    const dirDesc =
      direction === "increase"
        ? "kenaikan (delta > 0)"
        : direction === "decrease"
          ? "penurunan (delta < 0)"
          : "tidak turun (delta ≥ 0)";
    return {
      status: "ok",
      capability: "insight_generator",
      mode: "deterministic_primary",
      summary: `${explicitAssumption ? `${explicitAssumption} ` : ""}Tidak ditemukan provinsi (0 dari ${allChanges.length} provinsi yang sebanding secara batas wilayah, ${startYear}–${endYear}) yang mengalami ${dirDesc} pada indikator ${def.shortLabel}. 6 provinsi wilayah Papua dikecualikan karena perubahan batas pemekaran 2022.`,
      keyFindings: [
        {
          title: `Hasil Filter Arah Perubahan (${startYear}–${endYear})`,
          detail: `Seluruh ${allChanges.length} provinsi sebanding dievaluasi langsung dari selisih ${endYear} − ${startYear}. Tidak ada wilayah yang memenuhi kriteria ${dirDesc}, dan ARUNIKA tidak mengambil wilayah dari arah berlawanan.`,
          classification: "descriptive_fact",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance([
        `Evaluasi arah perubahan ${endYear} − ${startYear} pada ${allChanges.length} provinsi sebanding.`,
      ]),
      followUpSuggestions: [
        `Bagaimana tren ${def.shortLabel} Indonesia dari 2021 sampai 2025?`,
        "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
      ],
    };
  }

  const effectiveOrder =
    direction === "increase" || direction === "not_decrease"
      ? "desc"
      : direction === "decrease"
        ? "asc"
        : indId === "kemiskinan"
          ? "asc"
          : "desc";

  filtered.sort((a, b) =>
    effectiveOrder === "asc" ? a.absDelta - b.absDelta : b.absDelta - a.absDelta
  );

  const top5 = filtered.slice(0, 5);
  const winner = top5[0]!;
  const isNegative = winner.absDelta < 0;
  const changeWord =
    winner.absDelta > 0
      ? "peningkatan absolut"
      : winner.absDelta < 0
        ? "penurunan absolut"
        : "perubahan nol";
  const povertyImproveNote =
    indId === "kemiskinan" && isNegative
      ? " (penurunan persentase kemiskinan menunjukkan kondisi membaik)"
      : "";
  const captionWord =
    effectiveOrder === "asc" ? "Penurunan" : "Peningkatan";

  const evidence: EvidenceItem[] = [makeEvidence(winner.code, winner.name, indId)].filter(
    (ev): ev is EvidenceItem => ev !== null
  );

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: `${explicitAssumption ? `${explicitAssumption} ` : ""}Di antara ${allChanges.length} provinsi yang sebanding secara batas wilayah (${startYear}–${endYear}), ${changeWord} ${def.shortLabel} terbesar tercatat di ${winner.name}: ${formatIndicatorValue(winner.vStart, indId)} (${startYear}) menjadi ${formatIndicatorValue(winner.vEnd, indId)} (${endYear}), atau ${winner.absDelta > 0 ? "+" : winner.absDelta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(winner.absDelta), indId)} ${unitDelta} (${winner.relPct > 0 ? "+" : winner.relPct < 0 ? "\u2212" : ""}${Math.abs(winner.relPct).toFixed(2).replace(".", ",")}%)${povertyImproveNote}.`,
    keyFindings: [
      ...(explicitAssumption
        ? [
            {
              title: "Asumsi Indikator (Pendidikan → RLS)",
              detail: explicitAssumption,
              classification: "scope_boundary" as const,
            },
          ]
        : []),
      {
        title: `Perbandingan Ketat ${allChanges.length} Provinsi Sebanding`,
        detail:
          startYear <= 2023 && endYear >= 2024
            ? "6 provinsi wilayah Papua (BPS 91, 92, 94, 95, 96, 97) dikecualikan dari peringkat perubahan 2021–2025 karena perubahan batas pemekaran DOB Papua 2022."
            : `Seluruh ${allChanges.length} provinsi dihitung langsung dari selisih ${endYear} − ${startYear}.`,
        classification: "scope_boundary",
      },
    ],
    evidence,
    comparisonTable: {
      caption: `${top5.length} Provinsi dengan ${captionWord} ${def.shortLabel} Terbesar (${startYear}–${endYear})`,
      columns: ["No", "Provinsi", String(startYear), String(endYear), `Δ Absolut (${unitDelta})`, "Δ Relatif (%)"],
      rows: top5.map((r, idx) => [
        `#${idx + 1}`,
        r.name,
        formatIndicatorValue(r.vStart, indId),
        formatIndicatorValue(r.vEnd, indId),
        `${r.absDelta > 0 ? "+" : r.absDelta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(r.absDelta), indId)} ${unitDelta}`,
        `${r.relPct > 0 ? "+" : r.relPct < 0 ? "\u2212" : ""}${Math.abs(r.relPct).toFixed(2).replace(".", ",")}%`,
      ]),
    },
    provenance: buildNationalProvenance([
      `Perhitungan deterministik ${endYear} − ${startYear} pada ${allChanges.length} provinsi sebanding secara administratif.`,
    ]),
    followUpSuggestions: [
      `Bagaimana tren ${def.shortLabel} Indonesia dari 2021 sampai 2025?`,
      "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
      "5 provinsi termiskin?",
    ],
  };
}

function buildTopNProvinceRankingResponse(
  indId: IndicatorId,
  n: number,
  sortOrder: "highest" | "lowest",
  year: NationalMapYear,
  explicitAssumption?: string
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const rows = (
    year === 2025 ? getNationalIndicatorRanking(indId) : getNationalHistoricalRankings(year, indId)
  ).filter((r): r is typeof r & { readonly value: number } => r.value !== null);

  rows.sort((a, b) => (sortOrder === "highest" ? b.value - a.value : a.value - b.value));
  const limit = Math.max(1, Math.min(rows.length, n));
  const top = rows.slice(0, limit);
  const orderLabel = sortOrder === "highest" ? "tertinggi" : "terendah";

  const evidence: EvidenceItem[] =
    year === 2025
      ? top
          .map((r) => makeEvidence(r.provinceBpsCode, r.provinceName, indId))
          .filter((ev): ev is EvidenceItem => ev !== null)
      : [];

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `${explicitAssumption ? `${explicitAssumption} ` : ""}Berikut tepat ${top.length} provinsi dengan nilai ${def.shortLabel} ${orderLabel} di Indonesia tahun ${year} (cakupan ${rows.length} provinsi valid BPS RI): ${top.map((r, idx) => `${idx + 1}. ${r.provinceName} (${formatIndicatorValue(r.value, indId)})`).join(", ")}.`,
    keyFindings: [
      {
        title: `${top.length} Provinsi ${def.shortLabel} ${orderLabel === "tertinggi" ? "Tertinggi" : "Terendah"} (${year})`,
        detail: `Diurutkan secara deterministik dari nilai ${orderLabel === "tertinggi" ? "terbesar ke terkecil" : "terkecil ke terbesar"} pada level provinsi.`,
        classification: "descriptive_fact",
      },
    ],
    evidence,
    comparisonTable: {
      caption: `${top.length} Provinsi dengan ${def.shortLabel} ${orderLabel === "tertinggi" ? "Tertinggi" : "Terendah"} (${year})`,
      columns: ["No", "Provinsi", "Kelompok Pulau", def.shortLabel],
      rows: top.map((r, idx) => [
        `#${idx + 1}`,
        r.provinceName,
        r.islandGroup,
        formatIndicatorValue(r.value, indId),
      ]),
    },
    provenance: buildNationalProvenance([
      `Peringkat eksak ${top.length} provinsi untuk ${def.officialName} tahun ${year}.`,
    ]),
    followUpSuggestions: [
      "5 provinsi termiskin?",
      "Provinsi dengan kemiskinan di bawah 5 persen?",
      "Bagaimana tren Indonesia dari 2021 sampai 2025?",
    ],
  };
}

function formatRankLabel(rank: number | null | undefined, denom?: number): string {
  if (rank === null || rank === undefined || !Number.isFinite(rank)) return "—";
  const isTied = !Number.isInteger(rank);
  const rankFormatted = isTied ? rank.toFixed(1).replace(".", ",") : String(rank);
  const suffix = denom ? `/${denom}` : "";
  return isTied ? `#${rankFormatted}${suffix} (peringkat bersama)` : `#${rankFormatted}${suffix}`;
}

function buildTopNRegencyRankingResponse(
  indId: IndicatorId,
  n: number,
  level: "kabupaten" | "kota" | "kabupaten_kota",
  sortOrder: "highest" | "lowest",
  explicitAssumption?: string,
  provinceFilter?: NationalProvinceEntry
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const levelLabel =
    level === "kabupaten"
      ? "kabupaten"
      : level === "kota"
        ? "kota"
        : "kabupaten/kota";

  // Apply province filter BEFORE sorting and slicing so province-scoped queries never leak national results
  const pool = REGENCY_2025_ITEMS.filter((item) => {
    if (provinceFilter && item.provinceBpsCode !== provinceFilter.bps_code) return false;
    if (level === "kabupaten" && item.type !== "kabupaten") return false;
    if (level === "kota" && item.type !== "kota") return false;
    return item[indId] !== null;
  });

  pool.sort((a, b) => {
    const va = a[indId]!;
    const vb = b[indId]!;
    return sortOrder === "highest" ? vb - va : va - vb;
  });

  const limit = Math.max(1, Math.min(pool.length, n));
  const top = pool.slice(0, limit);
  const orderLabel = sortOrder === "highest" ? "tertinggi" : "terendah";
  const scopeLabel = provinceFilter
    ? `di Provinsi ${provinceFilter.name}`
    : "di Indonesia";

  let provinceLead = "";
  if (provinceFilter) {
    const provObs = getNationalObservation2025(provinceFilter.bps_code, indId);
    if (provObs && provObs.value !== null) {
      provinceLead = `${def.shortLabel} Provinsi ${provinceFilter.name} tahun 2025 tercatat ${formatIndicatorValue(
        provObs.value,
        indId,
        provObs.raw_value_precision
      )}. `;
    }
  }

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `${explicitAssumption ? `${explicitAssumption} ` : ""}${provinceLead}Berikut tepat ${top.length} ${levelLabel} dengan nilai ${def.shortLabel} ${orderLabel} ${scopeLabel} tahun 2025 (dihitung dari ${pool.length} ${levelLabel} valid${provinceFilter ? ` di ${provinceFilter.name}` : " dalam basis data 514 kab/kota BPS RI"}): ${top.map((r, idx) => `${idx + 1}. ${r.name} (${r.provinceName}, ${formatIndicatorValue(r[indId], indId)})`).join(", ")}.`,
    keyFindings: [
      {
        title: `Peringkat Level ${levelLabel.toUpperCase()}${provinceFilter ? ` — ${provinceFilter.name}` : " (Bukan Provinsi)"}`,
        detail: `Seluruh ${top.length} hasil difilter ketat pada jenis wilayah '${levelLabel}'${provinceFilter ? ` di Provinsi ${provinceFilter.name}` : ""} dari dataset 514 kabupaten/kota BPS 2025 (nilai null dikecualikan, tidak dianggap nol).`,
        classification: "descriptive_fact",
      },
    ],
    evidence: [],
    comparisonTable: {
      caption: `${top.length} ${levelLabel === "kabupaten" ? "Kabupaten" : levelLabel === "kota" ? "Kota" : "Kabupaten/Kota"} dengan ${def.shortLabel} ${orderLabel === "tertinggi" ? "Tertinggi" : "Terendah"} ${scopeLabel} (2025)`,
      columns: ["No", "Wilayah", "Provinsi", "Kode BPS", def.shortLabel],
      rows: top.map((r, idx) => [
        `#${idx + 1}`,
        r.name,
        r.provinceName,
        r.bpsCode,
        formatIndicatorValue(r[indId], indId),
      ]),
    },
    provenance: buildNationalProvenance([
      `Peringkat dihitung dari snapshot 2025 seluruh 514 kabupaten/kota ARUNIKA${provinceFilter ? ` dengan filter Provinsi ${provinceFilter.name} (BPS ${provinceFilter.bps_code})` : ""} (sumber: BPS RI).`,
    ]),
    followUpSuggestions: [
      "5 provinsi termiskin?",
      "3 provinsi dengan pendidikan tertinggi?",
      "Provinsi dengan kemiskinan di bawah 5 persen?",
    ],
  };
}

function buildCausalWhyRefusalResponse(
  prov: NationalProvinceEntry,
  indId: IndicatorId,
  year: NationalMapYear
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const obs =
    year === 2025
      ? getNationalObservation2025(prov.bps_code, indId)
      : getNationalObservationForYear(year, prov.bps_code, indId);
  const val = obs?.value ?? null;
  const rawPrec =
    obs && "raw_value_precision" in obs ? obs.raw_value_precision : undefined;
  const sourceTable =
    obs && "source_table_name" in obs ? obs.source_table_name : "BPS RI";
  const valText =
    val !== null
      ? `${def.shortLabel} Provinsi ${prov.name} (BPS ${prov.bps_code}) pada tahun ${year} tercatat sebesar ${formatIndicatorValue(val, indId, rawPrec)}`
      : `data ${def.shortLabel} Provinsi ${prov.name} (BPS ${prov.bps_code}) pada tahun ${year} belum tersedia (bernilai null)`;
  const evidence =
    year === 2025 ? [makeEvidence(prov.bps_code, prov.name, indId)].filter((e): e is EvidenceItem => e !== null) : [];

  return {
    status: "ok",
    capability: "data_assistant",
    mode: "deterministic_primary",
    summary: `Dataset ARUNIKA bersifat deskriptif dan tidak cukup untuk menentukan penyebab kondisi pembangunan (faktor ekonomi, geografis, maupun sosial tidak dapat disimpulkan dari peringkat atau korelasi). Secara deskriptif, ${valText} menurut data resmi BPS RI.`,
    keyFindings: [
      {
        title: "Batas Kausalitas Data",
        detail:
          "ARUNIKA tidak menyimpulkan alasan atau penyebab mengapa suatu wilayah memiliki angka kemiskinan, RLS, atau UHH tertentu tanpa sumber penelitian primer khusus.",
        classification: "scope_boundary",
      },
      {
        title: `Data Deskriptif Tersedia (${year})`,
        detail: `${valText}. Sumber: ${sourceTable}.`,
        classification: "descriptive_fact",
      },
    ],
    evidence,
    provenance: buildNationalProvenance([
      "Penjelasan batas kausalitas non-kausal ARUNIKA (tidak mengarang faktor penyebab).",
    ]),
    followUpSuggestions: [
      `Bagaimana posisi ${prov.name} dibandingkan Indonesia pada 2025?`,
      "Apa keterbatasan data ARUNIKA yang perlu diperhatikan?",
    ],
  };
}

function buildNationalRankingResponse(indId: IndicatorId): AiVerifiedResponse {
  const ins = getNationalIndicatorInsight(indId);
  const ranking = getNationalIndicatorRanking(indId);
  const bench = getNationalReferenceBenchmark(indId);
  const def = INDICATOR_DEFINITIONS[indId];
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";

  const top5 = ranking.slice(0, 5);
  const bottom5 = ranking.slice(-5).reverse();

  const evidence: EvidenceItem[] = [];
  for (const r of [...top5, ...bottom5]) {
    const ev = makeEvidence(r.provinceBpsCode, r.provinceName, indId);
    if (ev) evidence.push(ev);
  }

  const rows: string[][] = [
    ...top5.map((r) => [
      `#${r.rank ?? "-"}`,
      r.provinceName,
      r.islandGroup,
      formatIndicatorValue(r.value, indId, r.rawValuePrecision),
      r.deltaFromOfficialIndonesia !== null
        ? `${r.deltaFromOfficialIndonesia > 0 ? "+" : r.deltaFromOfficialIndonesia < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(r.deltaFromOfficialIndonesia), indId)} ${unitShort}`
        : "N/A",
    ]),
    ...bottom5.map((r) => [
      `#${r.rank ?? "-"}`,
      r.provinceName,
      r.islandGroup,
      formatIndicatorValue(r.value, indId, r.rawValuePrecision),
      r.deltaFromOfficialIndonesia !== null
        ? `${r.deltaFromOfficialIndonesia > 0 ? "+" : r.deltaFromOfficialIndonesia < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(r.deltaFromOfficialIndonesia), indId)} ${unitShort}`
        : "N/A",
    ]),
  ];

  const keyFindings: VerifiedKeyFinding[] = [
    {
      title: `Referensi Resmi Indonesia (${bench?.reference_period ?? "2025"})`,
      detail: `${def.officialName}: ${ins.officialIndonesiaFormatted}. Sumber: ${ins.sourceTableName}.`,
      classification: "descriptive_fact",
    },
    {
      title: "Posisi Paling Favorable & Tertinggi Beban",
      detail: ins.factualObservation,
      classification: "descriptive_fact",
    },
    {
      title: "Rata-rata Sederhana 38 Provinsi",
      detail:
        ins.simpleMean38 !== null
          ? `${formatIndicatorValue(ins.simpleMean38, indId)} (bukan rata-rata berbobot penduduk; berbeda dari angka resmi BPS Indonesia ${ins.officialIndonesiaFormatted}).`
          : "Tidak tersedia",
      classification: "scope_boundary",
    },
  ];

  return {
    status: "ok",
    capability: "data_assistant",
    mode: "deterministic_primary",
    summary: `Cakupan 38 provinsi resmi BPS RI (${ins.referencePeriod}): ${ins.factualObservation} Angka resmi BPS Indonesia: ${ins.officialIndonesiaFormatted}.`,
    keyFindings,
    evidence,
    comparisonTable: {
      caption: `Peringkat 5 Terbaik & 5 Terbawah ${def.shortLabel} — 38 Provinsi Indonesia (${ins.referencePeriod})`,
      columns: ["Peringkat", "Provinsi", "Kelompok Pulau", "Nilai", "Δ Indonesia"],
      rows,
    },
    provenance: buildNationalProvenance([`Sumber tabel resmi: ${ins.sourceUrl}`]),
    followUpSuggestions: [
      "Bagaimana posisi Lampung dibandingkan Indonesia?",
      "Bandingkan UHH DKI Jakarta dan Lampung.",
      "Bagaimana perkembangan kemiskinan kabupaten/kota di Lampung?",
    ],
  };
}

function buildProvinceVsIndonesiaResponse(
  prov: NationalProvinceEntry,
  indicators: readonly IndicatorId[]
): AiVerifiedResponse {
  const chosen = indicators.length > 0 ? indicators : INDICATOR_ORDER;
  const rows: string[][] = [];
  const evidence: EvidenceItem[] = [];
  const keyFindings: VerifiedKeyFinding[] = [];
  const summaryParts: string[] = [];

  for (const indId of chosen) {
    const def = INDICATOR_DEFINITIONS[indId];
    const obs = getNationalObservation2025(prov.bps_code, indId);
    const bench = getNationalReferenceBenchmark(indId);
    const rankEntry = getNationalIndicatorRanking(indId).find(
      (r) => r.provinceBpsCode === prov.bps_code
    );
    const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
    const valStr = obs?.value !== null && obs?.value !== undefined
      ? formatIndicatorValue(obs.value, indId, obs.raw_value_precision)
      : "Tidak tersedia";
    const idStr = formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision);
    const delta = rankEntry?.deltaFromOfficialIndonesia ?? null;
    const deltaStr =
      delta !== null
        ? `${delta > 0 ? "+" : delta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(delta), indId)} ${unitShort}`
        : "N/A";
    const rankStr = formatRankLabel(rankEntry?.rank, 38);

    rows.push([
      `${def.shortLabel} (${obs?.reference_period ?? "2025"})`,
      valStr,
      idStr,
      deltaStr,
      rankStr,
    ]);
    summaryParts.push(`${def.shortLabel}: ${valStr} vs Indonesia ${idStr} (${rankStr})`);

    const ev = makeEvidence(prov.bps_code, prov.name, indId);
    if (ev) evidence.push(ev);

    const compareNote =
      delta === null
        ? "Selisih tidak tersedia."
        : indId === "kemiskinan"
          ? delta > 0
            ? `Lebih tinggi ${formatIndicatorNumeric(Math.abs(delta), indId)} pp dari Indonesia (beban kemiskinan relatif lebih besar).`
            : `Lebih rendah ${formatIndicatorNumeric(Math.abs(delta), indId)} pp dari Indonesia.`
          : delta > 0
            ? `Lebih tinggi ${formatIndicatorNumeric(Math.abs(delta), indId)} Tahun dari Indonesia.`
            : `Lebih rendah ${formatIndicatorNumeric(Math.abs(delta), indId)} Tahun dari Indonesia.`;

    keyFindings.push({
      title: `${def.shortLabel} — ${prov.name} (${obs?.reference_period ?? "2025"})`,
      detail: `${valStr} (peringkat ${rankStr}); Indonesia ${idStr}. ${compareNote}`,
      classification: "descriptive_fact",
    });
  }

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Posisi Provinsi ${prov.name} (Kode BPS ${prov.bps_code}) terhadap referensi resmi BPS Indonesia tahun 2025 — ${summaryParts.join("; ")}.`,
    keyFindings,
    evidence,
    comparisonTable: {
      caption: `Perbandingan ${prov.name} (BPS ${prov.bps_code} / Kemendagri ${prov.kemendagri_code}) vs Indonesia BPS (2025)`,
      columns: ["Indikator", prov.name, "Indonesia (BPS)", "Selisih", "Peringkat"],
      rows,
    },
    provenance: buildNationalProvenance(),
    followUpSuggestions: [
      `Bandingkan ${prov.name} dengan DKI Jakarta.`,
      "Provinsi mana yang memiliki RLS tertinggi?",
      prov.bps_code === "18"
        ? "Bagaimana perkembangan kemiskinan kabupaten/kota di Lampung?"
        : "Bagaimana posisi Lampung dibandingkan Indonesia?",
    ],
  };
}

function buildMultiProvinceComparisonResponse(
  provs: readonly NationalProvinceEntry[],
  indicators: readonly IndicatorId[]
): AiVerifiedResponse {
  const chosen = indicators.length > 0 ? indicators : INDICATOR_ORDER;
  const targets = provs.slice(0, 4);
  const columns = [
    "Indikator",
    ...targets.map((p) => p.name),
    "Indonesia (BPS)",
  ];
  const rows: string[][] = [];
  const evidence: EvidenceItem[] = [];
  const keyFindings: VerifiedKeyFinding[] = [];
  const summaryParts: string[] = [];

  for (const indId of chosen) {
    const def = INDICATOR_DEFINITIONS[indId];
    const bench = getNationalReferenceBenchmark(indId);
    const ranking = getNationalIndicatorRanking(indId);
    const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";

    const row: string[] = [`${def.shortLabel} (${bench?.reference_period ?? "2025"})`];
    const vals: { name: string; value: number | null; rank: number | null; str: string }[] = [];

    for (const p of targets) {
      const obs = getNationalObservation2025(p.bps_code, indId);
      const rk = ranking.find((r) => r.provinceBpsCode === p.bps_code)?.rank ?? null;
      const str =
        obs?.value !== null && obs?.value !== undefined
          ? formatIndicatorValue(obs.value, indId, obs.raw_value_precision)
          : "N/A";
      row.push(rk ? `${str} (#${rk})` : str);
      vals.push({ name: p.name, value: obs?.value ?? null, rank: rk, str });
      const ev = makeEvidence(p.bps_code, p.name, indId);
      if (ev) evidence.push(ev);
    }

    row.push(formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision));
    rows.push(row);

    const p0 = vals[0];
    const p1 = vals[1];
    let diffText = "";
    if (p0 && p1 && p0.value !== null && p1.value !== null) {
      const d = p0.value - p1.value;
      diffText = ` Selisih ${p0.name} − ${p1.name}: ${d > 0 ? "+" : d < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(d), indId)} ${unitShort}.`;
      summaryParts.push(`${def.shortLabel}: ${p0.name} ${p0.str} vs ${p1.name} ${p1.str}`);
    }

    keyFindings.push({
      title: `${def.shortLabel} (${bench?.reference_period ?? "2025"})`,
      detail: `${vals.map((v) => `${v.name} ${v.str}${v.rank ? ` (#${v.rank})` : ""}`).join(" · ")}.${diffText}`,
      classification: "descriptive_fact",
    });
  }

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Perbandingan ${targets.map((p) => p.name).join(" vs ")} tahun 2025 (BPS RI) — ${summaryParts.join("; ")}.`,
    keyFindings,
    evidence,
    comparisonTable: {
      caption: `Perbandingan Antarprovinsi — Data Resmi BPS RI (2025)`,
      columns,
      rows,
    },
    provenance: buildNationalProvenance(),
    followUpSuggestions: [
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
      "Bagaimana hubungan antara kemiskinan dan UHH di Indonesia?",
      "Bagaimana perkembangan kemiskinan kabupaten/kota di Lampung?",
    ],
  };
}

function buildNonMonotonicityResponse(
  indA: IndicatorId,
  indB: IndicatorId
): AiVerifiedResponse {
  const corr = getNationalPairwiseCorrelation(indA, indB);
  const defA = INDICATOR_DEFINITIONS[indA];
  const defB = INDICATOR_DEFINITIONS[indB];
  const rA = getNationalIndicatorRanking(indA);
  const rB = getNationalIndicatorRanking(indB);
  const mapB = new Map(rB.map((r) => [r.provinceBpsCode, r]));

  // Find a real counterexample: top-half on indA rank but bottom-half on indB rank
  const counterexamples = rA
    .filter((a) => {
      const b = mapB.get(a.provinceBpsCode);
      return a.rank !== null && b?.rank !== null && b?.rank !== undefined && a.rank <= 15 && b.rank >= 24;
    })
    .slice(0, 3);

  const unitA = indA === "kemiskinan" ? "%" : "Tahun";
  const unitB = indB === "kemiskinan" ? "%" : "Tahun";

  return {
    status: "ok",
    capability: "relationship_analysis",
    mode: "deterministic_primary",
    summary: `Tidak selalu. Hubungan ${defA.shortLabel} dan ${defB.shortLabel} di 38 provinsi Indonesia (2025) bersifat deskriptif dan tidak deterministik${corr.pearsonR !== null ? ` (Pearson r = ${corr.pearsonR.toFixed(4).replace(".", ",").replace("-", "\u2212")}, n = ${corr.n})` : ""}.${counterexamples.length > 0 ? ` Contoh pengecualian nyata: ${counterexamples[0]!.provinceName} berada di peringkat #${counterexamples[0]!.rank}/38 untuk ${defA.shortLabel} tetapi #${mapB.get(counterexamples[0]!.provinceBpsCode)?.rank}/38 untuk ${defB.shortLabel}.` : ""}`,
    keyFindings: [
      {
        title: `Korelasi Linier Deskriptif — ${defA.shortLabel} vs ${defB.shortLabel}`,
        detail: corr.summaryText,
        classification: "correlation_only",
      },
      {
        title: "Peringatan Non-Kausalitas & Multi-Faktor",
        detail:
          "Korelasi bukan hubungan sebab-akibat. Capaian satu indikator tidak secara otomatis menjamin capaian tinggi pada indikator lain.",
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    comparisonTable:
      counterexamples.length > 0
        ? {
            caption: `Contoh Non-Monotonisitas ${defA.shortLabel} vs ${defB.shortLabel} (2025)`,
            columns: ["Provinsi", defA.shortLabel, `Rank ${defA.shortLabel}`, defB.shortLabel, `Rank ${defB.shortLabel}`],
            rows: counterexamples.map((a) => {
              const b = mapB.get(a.provinceBpsCode);
              return [
                a.provinceName,
                a.value !== null ? `${formatIndicatorNumeric(a.value, indA)} ${unitA}` : "N/A",
                `#${a.rank ?? "-"}/38`,
                b?.value !== null && b?.value !== undefined ? `${formatIndicatorNumeric(b.value, indB)} ${unitB}` : "N/A",
                `#${b?.rank ?? "-"}/38`,
              ];
            }),
          }
        : undefined,
    provenance: buildNationalProvenance([
      "Korelasi dihitung secara deskriptif pada cross-section 38 provinsi tahun 2025.",
    ]),
    followUpSuggestions: [
      "Apa hubungan antara kemiskinan, pendidikan, dan kesehatan berdasarkan data ARUNIKA?",
      "Apa keterbatasan data ARUNIKA yang perlu diperhatikan?",
      "Provinsi mana yang memiliki kemiskinan tertinggi dan terendah pada 2025?",
    ],
  };
}

function buildSingleIndicatorWelfareCaveatResponse(indId: IndicatorId): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const top = getNationalIndicatorRanking(indId).find((r) => r.rank === 1);
  const allInds: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];
  const topDetails = top
    ? allInds.map((id) => {
        const row = getNationalIndicatorRanking(id).find((r) => r.provinceBpsCode === top.provinceBpsCode);
        return [
          INDICATOR_DEFINITIONS[id].shortLabel,
          row?.value !== null && row?.value !== undefined ? formatIndicatorValue(row.value, id, row.rawValuePrecision) : "N/A",
          `#${row?.rank ?? "-"}/38`,
        ];
      })
    : [];

  return {
    status: "ok",
    capability: "relationship_analysis",
    mode: "deterministic_primary",
    summary: `Tidak selalu. ${def.shortLabel} hanya mengukur satu dimensi pembangunan sehingga tidak cukup untuk menyimpulkan tingkat kesejahteraan secara menyeluruh. Kesejahteraan bersifat multidimensi dan perlu dilihat bersama indikator ekonomi, pendidikan, serta kesehatan lainnya.${top ? ` Sebagai contoh, ${top.provinceName} menempati #1 pada ${def.shortLabel} (${formatIndicatorValue(top.value, indId, top.rawValuePrecision)}) tetapi tetap perlu dievaluasi pada indikator lain.` : ""}`,
    keyFindings: [
      {
        title: `Batasan Interpretasi Indikator Tunggal (${def.shortLabel})`,
        detail: `${def.shortLabel} tidak menangkap ketimpangan pendapatan, kualitas layanan, daya beli, maupun beban kemiskinan absolut. ARUNIKA menyajikan tiga indikator terpisah agar tidak terjadi penyederhanaan berlebihan.`,
        classification: "scope_boundary",
      },
      {
        title: "Non-Kausalitas & Multidimensi",
        detail:
          "Tingginya nilai satu indikator tidak otomatis membuktikan hubungan sebab-akibat atau menjamin seluruh indikator kesejahteraan lain berada di peringkat terbaik.",
        classification: "correlation_only",
      },
    ],
    evidence: [],
    comparisonTable: top
      ? {
          caption: `Profil 3 Indikator ${top.provinceName} (Peringkat #1 ${def.shortLabel}, 2025)`,
          columns: ["Indikator", "Nilai 2025", "Peringkat Nasional"],
          rows: topDetails,
        }
      : undefined,
    provenance: buildNationalProvenance([
      "Evaluasi kesejahteraan multidimensi melampaui cakupan 3 indikator BPS yang tersedia di ARUNIKA.",
    ]),
    followUpSuggestions: [
      "Apa hubungan antara kemiskinan, pendidikan, dan kesehatan berdasarkan data ARUNIKA?",
      "Apakah provinsi dengan kemiskinan rendah selalu memiliki RLS tinggi?",
      "Apa keterbatasan data ARUNIKA yang perlu diperhatikan?",
    ],
  };
}

function buildAllThreeCorrelationsResponse(): AiVerifiedResponse {
  const pairs: readonly [IndicatorId, IndicatorId][] = [
    ["kemiskinan", "rls"],
    ["kemiskinan", "uhh"],
    ["rls", "uhh"],
  ];
  const results = pairs.map(([a, b]) => getNationalPairwiseCorrelation(a, b));
  const fmtR = (v: number | null) =>
    v !== null ? v.toFixed(4).replace(".", ",").replace("-", "\u2212") : "N/A";

  return {
    status: "ok",
    capability: "relationship_analysis",
    mode: "deterministic_primary",
    summary: `Pada cross-section 38 provinsi Indonesia tahun 2025 (n = 38), korelasi deskriptif Pearson tercatat: Kemiskinan–RLS r = ${fmtR(results[0]!.pearsonR)}, Kemiskinan–UHH r = ${fmtR(results[1]!.pearsonR)}, dan RLS–UHH r = ${fmtR(results[2]!.pearsonR)}. Seluruh angka hanya menggambarkan asosiasi statistik deskriptif, bukan hubungan sebab-akibat.`,
    keyFindings: results.map((c) => ({
      title: c.label,
      detail: c.summaryText,
      classification: "correlation_only",
    })),
    evidence: [],
    comparisonTable: {
      caption: "Ringkasan Korelasi Deskriptif 3 Pasangan Indikator Nasional (2025, n = 38)",
      columns: ["Pasangan Indikator", "n", "Pearson (r)", "Sifat Temuan"],
      rows: results.map((c) => [c.label, String(c.n), fmtR(c.pearsonR), "Deskriptif (Non-Kausal)"]),
    },
    provenance: buildNationalProvenance([
      "Korelasi dihitung dari 38 provinsi tahun 2025; tidak dapat digunakan sebagai bukti kausalitas.",
    ]),
    followUpSuggestions: [
      "Apakah provinsi dengan kemiskinan rendah selalu memiliki RLS tinggi?",
      "Apakah UHH tinggi selalu menunjukkan tingkat kesejahteraan lebih baik?",
      "Apa keterbatasan data ARUNIKA yang perlu diperhatikan?",
    ],
  };
}

function buildProvinceCrossYearOverviewResponse(
  prov: NationalProvinceEntry,
  yearA: NationalMapYear,
  yearB: NationalMapYear
): AiVerifiedResponse {
  const [yStart, yEnd] = yearA <= yearB ? [yearA, yearB] : [yearB, yearA];
  const allInds: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];
  const rows: string[][] = [];
  const findings: AiVerifiedResponse["keyFindings"][number][] = [];

  for (const indId of allInds) {
    const series = getNationalTimeSeries(prov.bps_code, indId);
    const pStart = series.find((p) => p.year === yStart);
    const pEnd = series.find((p) => p.year === yEnd);
    const vStart = pStart?.value ?? null;
    const vEnd = pEnd?.value ?? null;
    const unitDelta = indId === "kemiskinan" ? "pp" : "Tahun";
    const absDelta = vStart !== null && vEnd !== null ? Number((vEnd - vStart).toFixed(2)) : null;
    const relPct =
      vStart !== null && vEnd !== null && vStart !== 0
        ? Number((((vEnd - vStart) / vStart) * 100).toFixed(2))
        : null;
    const absStr =
      absDelta !== null
        ? `${absDelta > 0 ? "+" : absDelta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(absDelta), indId)} ${unitDelta}`
        : "N/A";
    const relStr =
      relPct !== null
        ? `${relPct > 0 ? "+" : relPct < 0 ? "\u2212" : ""}${Math.abs(relPct).toFixed(2).replace(".", ",")}%`
        : "N/A";
    const def = INDICATOR_DEFINITIONS[indId];
    rows.push([
      def.shortLabel,
      vStart !== null ? formatIndicatorValue(vStart, indId) : "null",
      vEnd !== null ? formatIndicatorValue(vEnd, indId) : "null",
      absStr,
      relStr,
    ]);
    findings.push({
      title: `${def.shortLabel} (${yStart} → ${yEnd})`,
      detail: `${vStart !== null ? formatIndicatorValue(vStart, indId) : "null"} → ${vEnd !== null ? formatIndicatorValue(vEnd, indId) : "null"} (perubahan absolut: ${absStr}; relatif: ${relStr}).`,
      classification: "descriptive_fact",
    });
  }

  const boundaryNote =
    yStart <= 2023 && yEnd >= 2024
      ? " Perhatikan perubahan batas provinsi nasional 34 (2021–2023) menjadi 38 (2024–2025) saat menafsirkan peringkat."
      : "";

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: `Perbandingan kondisi ${prov.name} (BPS ${prov.bps_code}) tahun ${yStart} vs ${yEnd} pada tiga indikator resmi BPS (satuan absolut dan perubahan relatif dipisahkan agar tidak mencampur % dan Tahun).${boundaryNote}`,
    keyFindings: findings,
    evidence: [],
    comparisonTable: {
      caption: `Perbandingan ${prov.name} (BPS ${prov.bps_code}) — ${yStart} vs ${yEnd}`,
      columns: ["Indikator", String(yStart), String(yEnd), "Δ Absolut", "Δ Relatif"],
      rows,
    },
    provenance: buildNationalProvenance([
      "Perubahan absolut mempertahankan satuan asli indikator (pp untuk kemiskinan, Tahun untuk RLS & UHH).",
    ]),
    followUpSuggestions: [
      `Apa indikator yang mengalami perubahan terbesar di ${prov.name}?`,
      `Bagaimana tren kemiskinan ${prov.name} dari 2021 sampai 2025?`,
      `Apa keterbatasan data ARUNIKA yang perlu diperhatikan?`,
    ],
  };
}

function buildLargestChangeIndicatorResponse(prov: NationalProvinceEntry): AiVerifiedResponse {
  const allInds: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];
  const stats = allInds.map((indId) => {
    const series = getNationalTimeSeries(prov.bps_code, indId);
    const p2021 = series.find((p) => p.year === 2021)?.value ?? null;
    const p2025 = series.find((p) => p.year === 2025)?.value ?? null;
    const absDelta = p2021 !== null && p2025 !== null ? Number((p2025 - p2021).toFixed(2)) : null;
    const relPct =
      p2021 !== null && p2025 !== null && p2021 !== 0
        ? Number((((p2025 - p2021) / p2021) * 100).toFixed(2))
        : null;
    return {
      indId,
      label: INDICATOR_DEFINITIONS[indId].shortLabel,
      unitDelta: indId === "kemiskinan" ? "pp" : "Tahun",
      p2021,
      p2025,
      absDelta,
      relPct,
    };
  });

  const sortedByRel = [...stats]
    .filter((s) => s.relPct !== null)
    .sort((a, b) => Math.abs(b.relPct!) - Math.abs(a.relPct!));
  const top = sortedByRel[0] ?? null;

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: top
      ? `Secara perubahan relatif (persentase terhadap baseline 2021), ${top.label} mencatat pergerakan terbesar di ${prov.name} (2021–2025): ${top.relPct! > 0 ? "+" : top.relPct! < 0 ? "\u2212" : ""}${Math.abs(top.relPct!).toFixed(2).replace(".", ",")}% (absolut: ${top.absDelta! > 0 ? "+" : top.absDelta! < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(top.absDelta!), top.indId)} ${top.unitDelta}). Perubahan absolut antarindikator tidak dibandingkan langsung karena satuannya berbeda (% vs Tahun).`
      : `Data historis 2021–2025 tidak lengkap untuk menghitung perubahan terbesar di ${prov.name}.`,
    keyFindings: stats.map((s) => ({
      title: `${s.label} (2021 → 2025)`,
      detail:
        s.p2021 !== null && s.p2025 !== null && s.absDelta !== null && s.relPct !== null
          ? `${formatIndicatorValue(s.p2021, s.indId)} → ${formatIndicatorValue(s.p2025, s.indId)} | Absolut: ${s.absDelta > 0 ? "+" : s.absDelta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(s.absDelta), s.indId)} ${s.unitDelta} | Relatif: ${s.relPct > 0 ? "+" : s.relPct < 0 ? "\u2212" : ""}${Math.abs(s.relPct).toFixed(2).replace(".", ",")}%.`
          : "Data tidak tersedia untuk periode 2021–2025.",
      classification: "descriptive_fact",
    })),
    evidence: [],
    comparisonTable: {
      caption: `Perubahan Absolut vs Relatif Tiga Indikator — ${prov.name} (2021–2025)`,
      columns: ["Indikator", "2021", "2025", "Δ Absolut", "Δ Relatif (%)"],
      rows: stats.map((s) => [
        s.label,
        s.p2021 !== null ? formatIndicatorValue(s.p2021, s.indId) : "null",
        s.p2025 !== null ? formatIndicatorValue(s.p2025, s.indId) : "null",
        s.absDelta !== null ? `${s.absDelta > 0 ? "+" : s.absDelta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(s.absDelta), s.indId)} ${s.unitDelta}` : "N/A",
        s.relPct !== null ? `${s.relPct > 0 ? "+" : s.relPct < 0 ? "\u2212" : ""}${Math.abs(s.relPct).toFixed(2).replace(".", ",")}%` : "N/A",
      ]),
    },
    provenance: buildNationalProvenance([
      "Satuan absolut dipisahkan (pp untuk kemiskinan, Tahun untuk RLS/UHH); perbandingan besaran lintas indikator hanya menggunakan perubahan relatif (%).",
    ]),
    followUpSuggestions: [
      `Bandingkan kondisi ${prov.name} tahun 2021 dan 2025.`,
      `Bagaimana tren kemiskinan ${prov.name} dari 2021 sampai 2025?`,
      `Apa keterbatasan data ARUNIKA yang perlu diperhatikan?`,
    ],
  };
}

function buildMultiTurnSummaryResponse(
  provs: readonly NationalProvinceEntry[],
  activeYear: NationalMapYear
): AiVerifiedResponse {
  const targetProvs = provs.length > 0 ? provs.slice(0, 3) : [];
  if (targetProvs.length === 0) {
    return buildDataLimitationsResponse();
  }
  const allInds: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];
  const cmpRes =
    targetProvs.length >= 2
      ? buildMultiProvinceComparisonResponse(targetProvs, allInds)
      : buildProvinceVsIndonesiaResponse(targetProvs[0]!, allInds);

  return {
    ...cmpRes,
    summary: `Ringkasan analisis percakapan (${targetProvs.map((p) => p.name).join(" vs ")}, tahun referensi ${activeYear}): ${cmpRes.summary}`,
    keyFindings: [
      ...cmpRes.keyFindings,
      {
        title: "Keterbatasan Data & Metodologi",
        detail:
          "Data bersumber dari seri resmi BPS 2021–2025 (34 prov. pada 2021–2023; 38 prov. pada 2024–2025). Empat DOB Papua (BPS 92, 95, 96, 97) bernilai null pada tingkat provinsi 2021–2023 dan berlineage non-langsung (p/g) pada tingkat kab/kota. Seluruh temuan bersifat deskriptif dan tidak membuktikan hubungan sebab-akibat.",
        classification: "scope_boundary",
      },
    ],
    followUpSuggestions: [
      "Apa keterbatasan data ARUNIKA yang perlu diperhatikan?",
      "Jelaskan perbedaan direct, historical parent, dan pre-expansion regrouped.",
      "Bagaimana tren kemiskinan Indonesia dari 2021 sampai 2025?",
    ],
  };
}

function buildCorrelationResponse(indA: IndicatorId, indB: IndicatorId): AiVerifiedResponse {
  const corr = getNationalPairwiseCorrelation(indA, indB);
  return {
    status: "ok",
    capability: "relationship_analysis",
    mode: "deterministic_primary",
    summary: corr.summaryText,
    keyFindings: [
      {
        title: `Korelasi Linier Pearson — ${corr.label}`,
        detail:
          corr.pearsonR !== null
            ? `r = ${corr.pearsonR.toFixed(4).replace(".", ",").replace("-", "\u2212")} (n = ${corr.n} provinsi, tahun 2025).`
            : "Data tidak mencukupi.",
        classification: "correlation_only",
      },
      {
        title: "Peringatan Non-Kausalitas",
        detail:
          "Korelasi mengukur asosiasi statistik deskriptif pada satu titik waktu (2025) dan tidak membuktikan hubungan sebab-akibat.",
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    provenance: buildNationalProvenance(),
    followUpSuggestions: [
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
      "Bagaimana posisi Lampung dibandingkan Indonesia?",
      "Provinsi mana yang memiliki RLS tertinggi?",
    ],
  };
}

function buildIslandDistributionResponse(indId: IndicatorId): AiVerifiedResponse {
  const rows = getNationalRegionalDistribution(indId);
  const bench = getNationalReferenceBenchmark(indId);
  const def = INDICATOR_DEFINITIONS[indId];
  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: `Distribusi rata-rata sederhana ${def.shortLabel} pada 7 kelompok pulau Indonesia (2025). Angka resmi BPS Indonesia (berbobot penduduk): ${formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision)}.`,
    keyFindings: [
      {
        title: "Catatan Metodologi Rata-rata Pulau",
        detail:
          "Nilai per kelompok pulau merupakan rata-rata aritmetika sederhana provinsi (bukan berbobot jumlah penduduk).",
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    comparisonTable: {
      caption: `Distribusi ${def.shortLabel} menurut 7 Kelompok Pulau (2025)`,
      columns: ["Kelompok Pulau", "Jml Provinsi", "Rata-rata Sederhana", "Min", "Maks"],
      rows: rows.map((r) => [
        r.islandGroup,
        String(r.provinceCount),
        formatIndicatorValue(r.simpleMean, indId),
        formatIndicatorValue(r.min, indId),
        formatIndicatorValue(r.max, indId),
      ]),
    },
    provenance: buildNationalProvenance(),
    followUpSuggestions: [
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
      "Bandingkan UHH DKI Jakarta dan Lampung.",
      "Bagaimana posisi Lampung dibandingkan Indonesia?",
    ],
  };
}

const ISLAND_ALIASES: readonly { readonly pattern: RegExp; readonly islandGroup: string }[] = [
  { pattern: /(^|[^a-z])(sumatera|sumatra)([^a-z]|$)/i, islandGroup: "Sumatera" },
  { pattern: /(^|[^a-z])jawa([^a-z]|$)/i, islandGroup: "Jawa" },
  { pattern: /(^|[^a-z])(bali\s*(dan|&)\s*nusa tenggara|nusa tenggara)([^a-z]|$)/i, islandGroup: "Bali dan Nusa Tenggara" },
  { pattern: /(^|[^a-z])kalimantan([^a-z]|$)/i, islandGroup: "Kalimantan" },
  { pattern: /(^|[^a-z])sulawesi([^a-z]|$)/i, islandGroup: "Sulawesi" },
  { pattern: /(^|[^a-z])maluku([^a-z]|$)/i, islandGroup: "Maluku" },
];

function detectIslandGroups(q: string): string[] {
  const found: string[] = [];
  for (const item of ISLAND_ALIASES) {
    if (item.pattern.test(q) && !found.includes(item.islandGroup)) {
      found.push(item.islandGroup);
    }
  }
  return found;
}

function buildIslandGroupComparisonResponse(
  islandGroups: readonly string[],
  indId: IndicatorId
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
  const bench = getNationalReferenceBenchmark(indId);
  const allRanking = getNationalIndicatorRanking(indId);

  const stats = islandGroups.map((group) => {
    const rows = allRanking.filter(
      (r) =>
        r.islandGroup.toLowerCase() === group.toLowerCase() && r.value !== null
    ) as (typeof allRanking[number] & { readonly value: number })[];
    const sorted = [...rows].sort((a, b) => b.value - a.value);
    const mean =
      sorted.length > 0
        ? sorted.reduce((acc, r) => acc + r.value, 0) / sorted.length
        : null;
    return {
      group,
      count: sorted.length,
      mean,
      highest: sorted[0] ?? null,
      lowest: sorted[sorted.length - 1] ?? null,
    };
  });

  const a = stats[0]!;
  const b = stats[1]!;
  const delta =
    a.mean !== null && b.mean !== null
      ? Number((a.mean - b.mean).toFixed(2))
      : null;

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Perbandingan rata-rata sederhana ${def.shortLabel} (2025): ${a.group} (${a.count} prov.) ${formatIndicatorValue(a.mean, indId)} vs ${b.group} (${b.count} prov.) ${formatIndicatorValue(b.mean, indId)}.${delta !== null ? ` Selisih ${a.group} \u2212 ${b.group}: ${delta > 0 ? "+" : delta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(delta), indId)} ${unitShort}.` : ""} Angka referensi resmi BPS Indonesia: ${formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision)}.`,
    keyFindings: stats.map((s) => ({
      title: `Kelompok Pulau ${s.group} (${s.count} provinsi)`,
      detail: `Rata-rata aritmetika sederhana: ${formatIndicatorValue(s.mean, indId)} (bukan berbobot penduduk). Rentang: ${s.highest ? `${s.highest.provinceName} (${formatIndicatorValue(s.highest.value, indId)})` : "N/A"} s.d. ${s.lowest ? `${s.lowest.provinceName} (${formatIndicatorValue(s.lowest.value, indId)})` : "N/A"}.`,
      classification: "descriptive_fact",
    })),
    evidence: [],
    comparisonTable: {
      caption: `Perbandingan Kelompok Pulau ${islandGroups.join(" vs ")} — ${def.shortLabel} (2025)`,
      columns: ["Kelompok Pulau", "Provinsi", "Mean Sederhana", "Tertinggi", "Terendah"],
      rows: stats.map((s) => [
        s.group,
        `${s.count} prov.`,
        formatIndicatorValue(s.mean, indId),
        s.highest ? `${s.highest.provinceName} (${formatIndicatorValue(s.highest.value, indId)})` : "N/A",
        s.lowest ? `${s.lowest.provinceName} (${formatIndicatorValue(s.lowest.value, indId)})` : "N/A",
      ]),
    },
    provenance: buildNationalProvenance([
      "Nilai rata-rata pulau dihitung secara aritmetika sederhana tanpa bobot penduduk.",
    ]),
    followUpSuggestions: [
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
      "Mengapa rata-rata kemiskinan 38 provinsi berbeda dari angka resmi BPS?",
      "Bagaimana posisi Lampung dibandingkan Indonesia?",
    ],
  };
}

function buildPapuaLineageTermsResponse(): AiVerifiedResponse {
  return {
    status: "ok",
    capability: "data_assistant",
    mode: "deterministic_primary",
    summary:
      "ARUNIKA membedakan tiga kategori lineage historis pada 7.710 observasi kabupaten/kota (514 wilayah × 3 indikator × 5 tahun, 2021–2025): direct (d, 7.476 observasi), historical parent (p, 156 observasi), dan pre-expansion regrouped (g, 78 observasi). Pada peta DOB Papua tahun 2021–2023, kategori p dan g (serta null) ditampilkan abu-abu netral (#CBD5E1) agar tidak disalahartikan sebagai pengukuran langsung provinsi hasil pemekaran.",
    keyFindings: [
      {
        title: "direct (kode d — 7.476 observasi)",
        detail:
          "Pengukuran langsung BPS yang cocok dengan identitas provinsi dan kabupaten/kota saat ini. Ditampilkan dengan skala warna choropleth normal.",
        classification: "descriptive_fact",
      },
      {
        title: "historical parent (kode p — 156 observasi)",
        detail:
          "Nilai historis (2021–2023) berasal dari provinsi induk sebelum pemekaran DOB Papua 2022 (BPS 94 Papua atau BPS 91 Papua Barat). Bukan pengukuran langsung provinsi DOB; ditampilkan abu-abu netral (#CBD5E1).",
        classification: "scope_boundary",
      },
      {
        title: "pre-expansion regrouped (kode g — 78 observasi)",
        detail:
          "Nilai historis (2021–2023) dikelompokkan ulang oleh BPS ke struktur wilayah baru pasca-pemekaran. Tetap dibedakan dari data langsung dan ditampilkan abu-abu netral (#CBD5E1).",
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    comparisonTable: {
      caption: "Ringkasan Lineage Historis Kabupaten/Kota ARUNIKA (2021–2025)",
      columns: ["Kode", "Kategori", "Observasi", "Warna Peta (DOB 2021–2023)"],
      rows: [
        ["d", "direct_current_identity", "7.476", "Skala choropleth normal"],
        ["p", "reparented_historical_parent_source", "156", "Abu-abu netral (#CBD5E1)"],
        ["g", "reparented_pre_expansion_regrouped", "78", "Abu-abu netral (#CBD5E1)"],
        ["null", "Data BPS tidak tersedia", "0 (kab/kota) / 36 (prov. DOB 2021–2023)", "Abu-abu netral (#CBD5E1)"],
      ],
    },
    provenance: buildNationalProvenance([
      "Status lineage kabupaten/kota merujuk langsung pada crosswalk resmi Papua 2021–2025 dan Unified Regional Data Engine.",
    ]),
    followUpSuggestions: [
      "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
      "Berapa tingkat kemiskinan Papua Selatan tahun 2022?",
      "Apa keterbatasan data ARUNIKA yang perlu diperhatikan?",
    ],
  };
}

function buildDataLimitationsResponse(): AiVerifiedResponse {
  return {
    status: "ok",
    capability: "data_assistant",
    mode: "deterministic_primary",
    summary:
      "ARUNIKA hanya menyajikan data deskriptif resmi BPS yang telah diverifikasi untuk periode 2021–2025 (bukan data inferensial kausal, bukan proyeksi, dan bukan pengganti sistem kebijakan resmi pemerintah).",
    keyFindings: [
      {
        title: "Batas Tahun & Transisi Wilayah Papua",
        detail:
          "Data nasional mencakup 2021–2025 (34 provinsi pada 2021–2023; 38 provinsi pada 2024–2025). Empat DOB Papua (BPS 92, 95, 96, 97) bernilai null pada tingkat provinsi 2021–2023 (36 sel) dan berlineage non-langsung (p/g) pada tingkat kabupaten/kota. Tahun <2021 atau >2025 tidak tersedia dan tidak diekstrapolasi.",
        classification: "scope_boundary",
      },
      {
        title: "Benchmark Resmi vs Rata-rata Sederhana & Non-Kausalitas",
        detail:
          "Angka resmi BPS Indonesia berbobot penduduk selalu dipisahkan dari rata-rata aritmetika sederhana provinsi/kabupaten. Seluruh statistik dan korelasi bersifat deskriptif dan tidak membuktikan hubungan sebab-akibat.",
        classification: "scope_boundary",
      },
      {
        title: "Geometri Indikatif, Ilustrasi & Mode AI",
        detail:
          "GeoJSON 38 provinsi (lisensi MIT komunitas) dan 514 kabupaten/kota (simplifikasi BPS Wilkerstat 2025 Periode 1) hanya untuk visualisasi indikatif, bukan penetapan batas hukum resmi. Tiga gambar hero berstatus ilustrasi AI (bukan bukti statistik). Tanpa API key server, ARUNIKA AI berjalan dalam mode deterministik.",
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    provenance: buildNationalProvenance([
      "Seluruh keterbatasan diringkas dari kontrak dataset dan metodologi resmi ARUNIKA.",
    ]),
    followUpSuggestions: [
      "Jelaskan perbedaan direct, historical parent, dan pre-expansion regrouped.",
      "Mengapa rata-rata kemiskinan 38 provinsi berbeda dari angka resmi BPS?",
      "Bagaimana tren kemiskinan Indonesia dari 2021 sampai 2025?",
    ],
  };
}

function buildSpecificIslandResponse(
  islandGroup: string,
  indId: IndicatorId
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
  const bench = getNationalReferenceBenchmark(indId);
  const ranking = getNationalIndicatorRanking(indId).filter(
    (r) => r.islandGroup.toLowerCase() === islandGroup.toLowerCase()
  );
  const validVals = ranking
    .filter((r): r is typeof r & { readonly value: number } => r.value !== null)
    .sort((a, b) => b.value - a.value);
  const highest = validVals[0] ?? null;
  const lowest = validVals[validVals.length - 1] ?? null;
  const mean =
    validVals.length > 0
      ? validVals.reduce((acc, r) => acc + r.value, 0) / validVals.length
      : null;
  const gap =
    highest && lowest ? Number((highest.value - lowest.value).toFixed(4)) : null;

  const evidence: EvidenceItem[] = [];
  for (const r of validVals) {
    const ev = makeEvidence(r.provinceBpsCode, r.provinceName, indId);
    if (ev) evidence.push(ev);
  }

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Di kelompok pulau ${islandGroup} (${validVals.length} provinsi, 2025), rata-rata sederhana ${def.shortLabel} adalah ${formatIndicatorValue(mean, indId)} dengan rentang ${highest ? `${highest.provinceName} (${formatIndicatorValue(highest.value, indId, highest.rawValuePrecision)})` : "N/A"} hingga ${lowest ? `${lowest.provinceName} (${formatIndicatorValue(lowest.value, indId, lowest.rawValuePrecision)})` : "N/A"}${gap !== null ? ` (selisih ${formatIndicatorNumeric(gap, indId)} ${unitShort})` : ""}.`,
    keyFindings: [
      {
        title: `Rata-rata Sederhana ${islandGroup} vs Benchmark Resmi BPS`,
        detail: `Rata-rata aritmetika ${validVals.length} provinsi di ${islandGroup}: ${formatIndicatorValue(mean, indId)} (bukan berbobot penduduk). Angka resmi BPS Indonesia: ${formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision)}.`,
        classification: "descriptive_fact",
      },
      {
        title: "Rentang Kesenjangan Internal Pulau",
        detail:
          highest && lowest && gap !== null
            ? `Tertinggi: ${highest.provinceName} (${formatIndicatorValue(highest.value, indId, highest.rawValuePrecision)}). Terendah: ${lowest.provinceName} (${formatIndicatorValue(lowest.value, indId, lowest.rawValuePrecision)}). Selisih: ${formatIndicatorNumeric(gap, indId)} ${unitShort}.`
            : "Rentang tidak tersedia.",
        classification: "descriptive_fact",
      },
    ],
    evidence,
    comparisonTable: {
      caption: `${def.shortLabel} di Kelompok Pulau ${islandGroup} — BPS RI (2025)`,
      columns: ["Rank Nasional", "Provinsi", "Nilai", "Δ Indonesia"],
      rows: validVals.map((r) => [
        `#${r.rank ?? "-"}`,
        r.provinceName,
        formatIndicatorValue(r.value, indId, r.rawValuePrecision),
        r.deltaFromOfficialIndonesia !== null
          ? `${r.deltaFromOfficialIndonesia > 0 ? "+" : r.deltaFromOfficialIndonesia < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(r.deltaFromOfficialIndonesia), indId)} ${unitShort}`
          : "N/A",
      ]),
    },
    provenance: buildNationalProvenance([
      "Nilai rata-rata pulau dihitung secara aritmetika sederhana tanpa bobot penduduk.",
    ]),
    followUpSuggestions: [
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
      "Mengapa rata-rata kemiskinan 38 provinsi berbeda dari angka resmi BPS?",
      "Apa indikator dengan variasi terbesar di tingkat nasional?",
    ],
  };
}

function buildDispersionResponse(): AiVerifiedResponse {
  const bundles = INDICATOR_ORDER.map((id) => getNationalIndicatorProfileBundle(id)).sort(
    (a, b) => (b.stats.cvPct ?? 0) - (a.stats.cvPct ?? 0)
  );
  const widest = bundles[0]!;
  const narrowest = bundles[bundles.length - 1]!;

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: `Indikator dengan variasi relatif terbesar di tingkat nasional tahun 2025 adalah ${widest.shortLabel} (CV ${widest.stats.cvPct?.toFixed(2).replace(".", ",") ?? "N/A"}%, SD populasi ${widest.stats.sdPop !== null ? formatIndicatorNumeric(widest.stats.sdPop, widest.indicatorId) : "N/A"}, rentang ${widest.stats.range !== null ? formatIndicatorNumeric(widest.stats.range, widest.indicatorId) : "N/A"} ${widest.indicatorId === "kemiskinan" ? "pp" : "Tahun"}), jauh di atas ${narrowest.shortLabel} (CV ${narrowest.stats.cvPct?.toFixed(2).replace(".", ",") ?? "N/A"}%).`,
    keyFindings: [
      {
        title: "Mengapa Menggunakan Coefficient of Variation (CV)?",
        detail:
          "CV (= SD populasi ÷ rata-rata × 100%) menormalkan sebaran terhadap skala masing-masing indikator sehingga persen kemiskinan dan tahun RLS/UHH dapat dibandingkan secara adil.",
        classification: "descriptive_fact",
      },
      {
        title: `Pencilan Statistik Tukey (1,5×IQR) pada ${widest.shortLabel}`,
        detail:
          widest.outliers.length > 0
            ? `Terdeteksi ${widest.outliers.length} provinsi di luar pagar Tukey: ${widest.outliers.map((o) => `${o.provinceName} (${formatIndicatorValue(o.value, widest.indicatorId)})`).join(", ")}. Seluruhnya observasi resmi BPS yang valid.`
            : "Tidak ditemukan pencilan di luar pagar Tukey 1,5×IQR.",
        classification: "descriptive_fact",
      },
    ],
    evidence: widest.outliers
      .map((o) => makeEvidence(o.provinceBpsCode, o.provinceName, widest.indicatorId))
      .filter((e): e is EvidenceItem => e !== null),
    comparisonTable: {
      caption: "Perbandingan Dispersi Statistik 3 Indikator Nasional (N = 38, 2025)",
      columns: ["Indikator", "Mean 38", "SD Pop.", "IQR", "CV (%)"],
      rows: bundles.map((b) => [
        b.shortLabel,
        b.stats.mean !== null ? formatIndicatorValue(b.stats.mean, b.indicatorId) : "N/A",
        b.stats.sdPop !== null ? formatIndicatorNumeric(b.stats.sdPop, b.indicatorId) : "N/A",
        b.stats.iqr !== null ? formatIndicatorNumeric(b.stats.iqr, b.indicatorId) : "N/A",
        b.stats.cvPct !== null ? `${b.stats.cvPct.toFixed(2).replace(".", ",")}%` : "N/A",
      ]),
    },
    provenance: buildNationalProvenance([
      "Varians dan simpangan baku menggunakan pembagi populasi N = 38 karena seluruh provinsi tercakup lengkap.",
    ]),
    followUpSuggestions: [
      "Mengapa rata-rata kemiskinan 38 provinsi berbeda dari angka resmi BPS?",
      "Bagaimana perubahan ranking jika fokus simulasi diarahkan ke pendidikan dan kesehatan?",
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
    ],
  };
}

function buildBenchmarkDifferenceResponse(indId: IndicatorId): AiVerifiedResponse {
  const bundle = getNationalIndicatorProfileBundle(indId);
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
  const diff = bundle.benchmark.diffSimpleMinusOfficial;
  const diffStr =
    diff !== null
      ? `${diff > 0 ? "+" : diff < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(diff), indId)} ${unitShort}`
      : "N/A";

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: `Rata-rata sederhana 38 provinsi untuk ${bundle.shortLabel} (${formatIndicatorValue(bundle.benchmark.simpleMean38, indId)}) berbeda ${diffStr} dari angka resmi BPS Indonesia (${formatIndicatorValue(bundle.benchmark.officialIndonesiaValue, indId)}) karena angka resmi BPS dihitung berbobot penduduk/metode nasional, sedangkan rata-rata 38 provinsi memberi bobot sama (1/38) pada setiap provinsi tanpa memandang jumlah penduduk.`,
    keyFindings: [
      {
        title: "Data Resmi BPS Indonesia vs Rata-rata Sederhana 38 Provinsi",
        detail: `Resmi BPS (${bundle.referencePeriod}): ${formatIndicatorValue(bundle.benchmark.officialIndonesiaValue, indId)}. Rata-rata sederhana 38 provinsi: ${formatIndicatorValue(bundle.benchmark.simpleMean38, indId)}. Sebanyak ${bundle.benchmark.aboveOfficialCount} provinsi berada di atas dan ${bundle.benchmark.belowOfficialCount} di bawah angka resmi Indonesia.`,
        classification: "descriptive_fact",
      },
      {
        title: "Dampak Provinsi Berpenduduk Kecil dengan Nilai Ekstrem",
        detail: `Median nasional berada di ${formatIndicatorValue(bundle.stats.median, indId)}. Provinsi dengan populasi kecil tetapi nilai ekstrem ikut menarik rata-rata sederhana (1/38) lebih jauh dibanding pengaruhnya pada agregat nasional berbobot penduduk.`,
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    comparisonTable: {
      caption: `Pemisahan Benchmark ${bundle.shortLabel} — BPS RI (${bundle.referencePeriod})`,
      columns: ["Jenis Ukuran", "Nilai", "Keterangan"],
      rows: [
        [
          "Benchmark Resmi BPS Indonesia",
          formatIndicatorValue(bundle.benchmark.officialIndonesiaValue, indId),
          "Resmi BPS (berbobot penduduk/metode nasional)",
        ],
        [
          "Rata-rata Sederhana 38 Provinsi",
          formatIndicatorValue(bundle.benchmark.simpleMean38, indId),
          "Aritmetika μ = Σxᵢ ÷ 38 (hasil hitung ARUNIKA)",
        ],
        [
          "Median 38 Provinsi",
          formatIndicatorValue(bundle.stats.median, indId),
          "Nilai tengah urutan 38 provinsi (kuartil R-7)",
        ],
      ],
    },
    provenance: buildNationalProvenance([
      "ARUNIKA tidak pernah mencampur rata-rata sederhana 38 provinsi dengan angka resmi BPS Indonesia.",
    ]),
    followUpSuggestions: [
      "Apa indikator dengan variasi terbesar di tingkat nasional?",
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
      "Bagaimana perubahan ranking jika fokus simulasi diarahkan ke pendidikan dan kesehatan?",
    ],
  };
}

function buildPrioritySimulationResponse(q: string): AiVerifiedResponse {
  let presetId: PriorityPresetId = "balanced";
  if (/(pendidikan|kesehatan|rls|uhh)/i.test(q) && !/fokus\s+kemiskinan/i.test(q)) {
    presetId = "human_dev_focus";
  } else if (/kemiskinan/i.test(q)) {
    presetId = "poverty_focus";
  }

  const preset = PRIORITY_PRESETS.find((p) => p.id === presetId) ?? PRIORITY_PRESETS[0]!;
  const sim = runPrioritySimulation(preset.weightsPct);
  const wText = `Kemiskinan ${formatWeightPct(sim.activeWeights.weightsPct.kemiskinan)}, RLS ${formatWeightPct(sim.activeWeights.weightsPct.rls)}, UHH ${formatWeightPct(sim.activeWeights.weightsPct.uhh)}`;
  const rhoText =
    sim.spearmanVsBaseline !== null
      ? sim.spearmanVsBaseline.toFixed(4).replace(".", ",")
      : "N/A";

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: `[HASIL SIMULASI — Bukan Data Resmi] Pada skenario "${preset.label}" (${wText}), lima besar prioritas relatif dipimpin ${sim.top5[0]?.name ?? "—"} (skor ${sim.top5[0]?.priorityScore100?.toFixed(2).replace(".", ",") ?? "—"}/100). Sebanyak ${sim.changedProvinceCount}/38 provinsi berubah peringkat dibanding baseline Seimbang (Spearman ρ = ${rhoText}).`,
    keyFindings: [
      {
        title: "Pergerakan Peringkat Terbesar (vs Baseline Seimbang)",
        detail:
          sim.largestRise && sim.largestDrop
            ? `Naik terbesar: ${sim.largestRise.name} (+${sim.largestRise.rankDelta} posisi, #${sim.largestRise.baselineRank} → #${sim.largestRise.rank}). Turun terbesar: ${sim.largestDrop.name} (${sim.largestDrop.rankDelta} posisi, #${sim.largestDrop.baselineRank} → #${sim.largestDrop.rank}).`
            : "Seluruh 38 provinsi identik dengan urutan baseline Seimbang.",
        classification: "descriptive_fact",
      },
      {
        title: "Peringatan Wajib — Batasan Simulasi",
        detail:
          "Ini adalah simulasi prioritas relatif berbasis normalisasi min-max dan bobot matematis, BUKAN prediksi dampak kebijakan maupun rekomendasi anggaran resmi pemerintah.",
        classification: "scope_boundary",
      },
    ],
    evidence: sim.top5
      .map((r) => makeEvidence(r.bpsCode, r.name, "kemiskinan"))
      .filter((e): e is EvidenceItem => e !== null),
    comparisonTable: {
      caption: `Hasil Simulasi Top 5 Prioritas Relatif — Skenario ${preset.label} (Basis BPS 2025)`,
      columns: ["Rank", "Provinsi", "Skor (0–100)", "Δ Rank vs Seimbang", "Kemiskinan (%)"],
      rows: sim.top5.map((r) => [
        `#${r.rank ?? "-"}`,
        r.name,
        r.priorityScore100?.toFixed(2).replace(".", ",") ?? "N/A",
        r.rankDelta !== null
          ? r.rankDelta > 0
            ? `+${r.rankDelta}`
            : String(r.rankDelta)
          : "0",
        r.rawValues.kemiskinan !== null
          ? `${r.rawValues.kemiskinan.toFixed(2).replace(".", ",")}%`
          : "N/A",
      ]),
    },
    provenance: buildNationalProvenance([
      "Skor dihitung deterministik oleh Development Priority Simulator (normalisasi min-max + jumlah terbobot). Spearman ρ dihitung menggunakan korelasi Pearson dari average ranks.",
    ]),
    followUpSuggestions: [
      "Bandingkan perubahan jika fokus simulasi diarahkan ke kemiskinan.",
      "Apa indikator dengan variasi terbesar di tingkat nasional?",
      "Mengapa rata-rata kemiskinan 38 provinsi berbeda dari angka resmi BPS?",
    ],
  };
}

function buildProvinceSameIslandResponse(
  prov: NationalProvinceEntry,
  indicators: readonly IndicatorId[]
): AiVerifiedResponse {
  const profile = buildProvinceIntelligenceProfile(prov.bps_code);
  const focusInd = indicators[0] ?? "kemiskinan";
  const card = profile?.indicators.find((c) => c.indicatorId === focusInd);
  const def = INDICATOR_DEFINITIONS[focusInd];
  const islandPeers = card?.islandPeers ?? [];

  if (!profile || !card) {
    return buildProvinceVsIndonesiaResponse(prov, indicators);
  }

  const evidence: EvidenceItem[] = [];
  for (const peer of islandPeers) {
    const ev = makeEvidence(peer.bpsCode, peer.name, focusInd);
    if (ev) evidence.push(ev);
  }

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Di kelompok pulau ${profile.province.islandGroup} (${card.islandCount} provinsi, 2025), ${profile.province.name} berada di peringkat #${card.islandRank ?? "-"}/${card.islandCount} pada indikator ${def.shortLabel} dengan nilai ${card.formattedValue} (rata-rata sederhana ${profile.province.islandGroup}: ${formatIndicatorValue(card.islandSimpleMean, focusInd)}; peringkat nasional #${card.rank ?? "-"}/38).`,
    keyFindings: [
      {
        title: `Posisi ${profile.province.name} di ${profile.province.islandGroup} (${def.shortLabel})`,
        detail: `Nilai ${profile.province.name}: ${card.formattedValue} (#${card.islandRank ?? "-"}/${card.islandCount} di ${profile.province.islandGroup}). Rata-rata sederhana ${profile.province.islandGroup}: ${formatIndicatorValue(card.islandSimpleMean, focusInd)} (bukan berbobot penduduk).`,
        classification: "descriptive_fact",
      },
      {
        title: "Perbandingan terhadap Benchmark Resmi BPS Indonesia",
        detail: `Benchmark resmi Indonesia (BPS): ${card.officialIndonesiaFormatted}. Rata-rata sederhana 38 provinsi: ${card.simpleMean38Formatted}.`,
        classification: "descriptive_fact",
      },
    ],
    evidence,
    comparisonTable: {
      caption: `Perbandingan ${profile.province.name} dengan Provinsi Lain di ${profile.province.islandGroup} — ${def.shortLabel} (2025)`,
      columns: ["Rank Pulau", "Provinsi", "Nilai", "Rank Nasional"],
      rows: islandPeers.map((p) => [
        `#${p.islandRank ?? "-"}`,
        p.isCurrent ? `${p.name} (Terpilih)` : p.name,
        p.formattedValue,
        `#${p.nationalRank ?? "-"}/38`,
      ]),
    },
    provenance: buildNationalProvenance([
      "Peringkat kelompok pulau dihitung deterministik oleh Province Intelligence Engine berdasarkan data resmi BPS 2025.",
    ]),
    followUpSuggestions: [
      `Bagaimana posisi ${profile.province.name} dibandingkan Indonesia?`,
      "Bandingkan tingkat kemiskinan seluruh provinsi.",
      "Apa indikator dengan variasi terbesar di tingkat nasional?",
    ],
  };
}

function buildMethodologyExplainerResponse(q: string): AiVerifiedResponse | null {
  // 1. Spearman correlation on simulator
  if (/spearman/i.test(q)) {
    return {
      status: "ok",
      capability: "insight_generator",
      mode: "deterministic_primary",
      summary:
        "Korelasi urutan Spearman (ρ) pada Development Priority Simulator mengukur seberapa stabil peringkat 38 provinsi antara skenario bobot aktif dan baseline Seimbang (rentang −1 sampai +1; nilai mendekati +1 berarti urutan sangat stabil). ARUNIKA menghitung Spearman ρ sebagai korelasi Pearson dari average (fractional) ranks sehingga tetap eksak apabila terdapat skor seri (tied ranks).",
      keyFindings: [
        {
          title: "Interpretasi Nilai Spearman ρ",
          detail:
            "ρ = 1,0000 berarti urutan seluruh 38 provinsi identik dengan skenario Seimbang. Semakin kecil nilai ρ, semakin sensitif peringkat provinsi terhadap perubahan bobot indikator.",
          classification: "descriptive_fact",
        },
        {
          title: "Batasan Interpretasi",
          detail:
            "Spearman ρ hanya mengukur kesamaan urutan matematis hasil simulasi, bukan ukuran kualitas kebijakan maupun hubungan sebab-akibat.",
          classification: "scope_boundary",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance([
        "Rumus Spearman ρ pada priority-simulator.ts: korelasi Pearson atas average ranks (epsilon 1e-9), mengembalikan null bila seluruh skor identik.",
      ]),
      followUpSuggestions: [
        "Bagaimana simulator menghitung skor prioritas?",
        "Bagaimana perubahan ranking jika fokus simulasi diarahkan ke pendidikan dan kesehatan?",
        "Apa perbedaan mean dan median?",
      ],
    };
  }

  // 2. How priority simulator calculates score
  if (
    /(simulator|simulasi).*(hitung|menghitung|rumus|cara|skor|formula|normalisasi)|(hitung|menghitung|rumus|cara).*(skor prioritas|simulator)/i.test(
      q
    )
  ) {
    return {
      status: "ok",
      capability: "insight_generator",
      mode: "deterministic_primary",
      summary:
        "Development Priority Simulator menghitung skor prioritas relatif (0–100) dalam 2 tahap: (1) normalisasi min-max dua arah — Kemiskinan memakai (x − min) / (max − min) karena nilai lebih tinggi berarti beban lebih tinggi, sedangkan RLS dan UHH memakai (max − x) / (max − min) karena nilai lebih rendah berarti prioritas relatif lebih tinggi; (2) penjumlahan terbobot Skor = W₁·Kemiskinan + W₂·RLS + W₃·UHH dengan total bobot tepat 100%.",
      keyFindings: [
        {
          title: "Peringkat & Penanganan Seri",
          detail:
            "Peringkat tampilan menggunakan competition ranking (skor seri mendapat peringkat sama, diurutkan deterministik berdasarkan kode BPS naik), sedangkan sensitivitas terhadap baseline Seimbang (1/3 masing-masing) diukur dengan Spearman ρ berbasis average ranks.",
          classification: "descriptive_fact",
        },
        {
          title: "Peringatan Wajib — Hasil Simulasi Bukan Data Resmi",
          detail:
            "Normalisasi min-max sensitif terhadap nilai ekstrem (mis. Papua Pegunungan) dan skor ini hanyalah urutan prioritas relatif deskriptif, BUKAN prediksi kebijakan atau rekomendasi anggaran resmi.",
          classification: "scope_boundary",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance([
        "Seluruh perhitungan dijalankan lokal di peramban oleh priority-simulator.ts tanpa mengubah data resmi BPS 2025.",
      ]),
      followUpSuggestions: [
        "Apa arti nilai Spearman correlation pada simulator?",
        "Provinsi mana yang menjadi prioritas berdasarkan skenario seimbang?",
        "Bagaimana perubahan ranking jika fokus simulasi diarahkan ke pendidikan dan kesehatan?",
      ],
    };
  }

  // 3. Mean vs Median
  if (
    /(mean|rata-rata).*(median)|(median).*(mean|rata-rata)/i.test(q) &&
    !/kabupaten|kota|bandar lampung|metro/i.test(q)
  ) {
    const pov = getNationalIndicatorProfileBundle("kemiskinan");
    return {
      status: "ok",
      capability: "insight_generator",
      mode: "deterministic_primary",
      summary: `Mean (rata-rata aritmetika, μ = Σxᵢ ÷ N) menjumlahkan seluruh nilai lalu membaginya dengan jumlah wilayah sehingga sensitif terhadap nilai ekstrem, sedangkan Median (kuartil Q2 / persentil ke-50 metode R-7) adalah nilai tengah data terurut sehingga tahan terhadap pencilan. Contoh pada Kemiskinan 38 provinsi 2025: rata-rata sederhana adalah ${formatIndicatorValue(pov.stats.mean, "kemiskinan")} sedangkan median berada di ${formatIndicatorValue(pov.stats.median, "kemiskinan")} (angka resmi BPS Indonesia berbobot penduduk: ${formatIndicatorValue(pov.benchmark.officialIndonesiaValue, "kemiskinan")}).`,
      keyFindings: [
        {
          title: "Kapan Membaca Mean vs Median?",
          detail:
            "Bila terdapat provinsi dengan nilai sangat jauh dari mayoritas (seperti Papua Pegunungan 30,03%), mean tertarik ke atas sementara median tetap menggambarkan posisi tengah tipikal provinsi.",
          classification: "descriptive_fact",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance([
        "Kuartil R-7 (PERCENTILE.INC) digunakan konsisten pada National Development Insight Engine.",
      ]),
      followUpSuggestions: [
        "Mengapa rata-rata kemiskinan 38 provinsi berbeda dari angka resmi BPS?",
        "Apa arti coefficient of variation?",
        "Bagaimana IQR dihitung?",
      ],
    };
  }

  // 4. Coefficient of Variation (CV)
  if (/(coefficient of variation|koefisien variasi)/i.test(q)) {
    const pov = getNationalIndicatorProfileBundle("kemiskinan");
    const uhh = getNationalIndicatorProfileBundle("uhh");
    return {
      status: "ok",
      capability: "insight_generator",
      mode: "deterministic_primary",
      summary: `Coefficient of Variation (CV) adalah rasio simpangan baku populasi terhadap rata-rata dalam persen: CV = (SD populasi ÷ |rata-rata|) × 100%. CV digunakan untuk membandingkan tingkat variasi relatif antarindikator yang satuannya berbeda (% vs Tahun). Pada 2025 (N = 38), CV terbesar adalah Kemiskinan (${pov.stats.cvPct?.toFixed(2).replace(".", ",") ?? "N/A"}%) dan terkecil adalah UHH (${uhh.stats.cvPct?.toFixed(2).replace(".", ",") ?? "N/A"}%).`,
      keyFindings: [
        {
          title: "Pembagi Standar Deviasi",
          detail:
            "ARUNIKA memakai simpangan baku populasi (pembagi N = 38 untuk nasional dan N = 15 untuk Lampung) karena seluruh wilayah tercakup lengkap, bukan sampel acak.",
          classification: "descriptive_fact",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance(),
      followUpSuggestions: [
        "Apa indikator dengan variasi terbesar di tingkat nasional?",
        "Bagaimana IQR dihitung?",
        "Apa perbedaan mean dan median?",
      ],
    };
  }

  // 5. IQR & Tukey Outlier definition (national)
  if (
    /(bagaimana|apa arti|cara hitung|rumus|definisi).*(iqr|interquartile|outlier|pencilan)|(iqr|outlier|pencilan).*(dihitung|adalah|arti)/i.test(
      q
    ) &&
    !/lampung|kabupaten|kota/i.test(q)
  ) {
    const pov = getNationalIndicatorProfileBundle("kemiskinan");
    return {
      status: "ok",
      capability: "insight_generator",
      mode: "deterministic_primary",
      summary: `Interquartile Range (IQR) dihitung sebagai selisih kuartil ketiga dikurangi kuartil pertama (IQR = Q3 − Q1 menggunakan interpolasi linier R-7). Nilai statistik ekstrem (outlier/pencilan) dideteksi dengan pagar Tukey 1,5×IQR: batas bawah Q1 − 1,5×IQR dan batas atas Q3 + 1,5×IQR. Pada Kemiskinan nasional 2025, Q1 = ${formatIndicatorValue(pov.stats.q1, "kemiskinan")}, Q3 = ${formatIndicatorValue(pov.stats.q3, "kemiskinan")}, dan IQR = ${pov.stats.iqr !== null ? formatIndicatorNumeric(pov.stats.iqr, "kemiskinan") : "N/A"} pp.`,
      keyFindings: [
        {
          title: "Pencilan Statistik ≠ Kesalahan Data",
          detail:
            "Provinsi yang melewati pagar Tukey 1,5×IQR tetap merupakan observasi resmi BPS yang valid (0 kesalahan validasi) dan menandakan kondisi ekstrem secara statistik.",
          classification: "scope_boundary",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance(),
      followUpSuggestions: [
        "Apa indikator dengan variasi terbesar di tingkat nasional?",
        "Apa arti coefficient of variation?",
        "Apa perbedaan mean dan median?",
      ],
    };
  }

  return null;
}

function isNationalMapYear(year: number): year is NationalMapYear {
  return (NATIONAL_MAP_YEARS as readonly number[]).includes(year);
}

function makeHistoricalEvidence(
  year: NationalMapYear,
  provCode: string,
  provName: string,
  indId: IndicatorId
): EvidenceItem | null {
  const obs = getNationalObservationForYear(year, provCode, indId);
  if (!obs || obs.value === null) return null;
  const def = INDICATOR_DEFINITIONS[indId];
  return {
    evidenceId: `nat:${indId}:${provCode}:${year}`,
    indicatorId: indId,
    indicatorOfficialName: def.officialName,
    bpsVariableId: BPS_VAR_ID[indId],
    regionCode: "ALL_15",
    regionName: `${provName} (BPS ${provCode})`,
    period: indId === "kemiskinan" ? `Maret ${year}` : `${year}`,
    numericValue: obs.value,
    formattedValue: formatIndicatorValue(obs.value, indId, obs.rawValuePrecision),
    unit: def.displayUnit,
    calculationMethod: obs.methodology,
    source: `${obs.sourceTableName} (${obs.sourceUrl})`,
  };
}

function buildPapuaDobMissingResponse(
  prov: NationalProvinceEntry,
  year: NationalMapYear,
  indId: IndicatorId
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const obs2024 = getNationalObservationForYear(2024, prov.bps_code, indId);
  const obs2025 = getNationalObservationForYear(2025, prov.bps_code, indId);
  const evidence: EvidenceItem[] = [];
  const ev24 = makeHistoricalEvidence(2024, prov.bps_code, prov.name, indId);
  const ev25 = makeHistoricalEvidence(2025, prov.bps_code, prov.name, indId);
  if (ev24) evidence.push(ev24);
  if (ev25) evidence.push(ev25);

  const availNote =
    obs2024?.value !== null && obs2024?.value !== undefined && obs2025?.value !== null && obs2025?.value !== undefined
      ? `Data ${prov.name} (BPS ${prov.bps_code}) baru tersedia pada seri 38 provinsi: ${formatIndicatorValue(obs2024.value, indId, obs2024.rawValuePrecision)} (2024) dan ${formatIndicatorValue(obs2025.value, indId, obs2025.rawValuePrecision)} (2025).`
      : `Data ${prov.name} mulai tersedia pada seri 38 provinsi (2024–2025).`;

  return {
    status: "ok",
    capability: "data_assistant",
    mode: "deterministic_primary",
    summary: `Data ${def.shortLabel} ${prov.name} (Kode BPS ${prov.bps_code}, Kemendagri ${prov.kemendagri_code}) belum tersedia untuk tahun ${year} karena pada periode tersebut statistik provinsi resmi BPS masih menggunakan cakupan wilayah pra-pemekaran DOB Papua (34 provinsi). Nilai historisnya disimpan sebagai null — tidak boleh dianggap sebagai nol atau dibuat melalui interpolasi maupun backcasting — sehingga ${prov.name} tidak dimasukkan dalam perhitungan peringkat tahun ${year} (penyebut #/34).`,
    keyFindings: [
      {
        title: "Keterbatasan Cakupan Historis (Bukan Kesalahan Sistem)",
        detail: `Pada seri BPS ${year}, empat DOB Papua belum diterbitkan sebagai entitas terpisah: Papua Barat Daya (BPS ${"92"}, Kemendagri ${"96"}), Papua Selatan (BPS ${"95"}, Kemendagri ${"93"}), Papua Tengah (BPS ${"96"}, Kemendagri ${"94"}), dan Papua Pegunungan (BPS ${"97"}, Kemendagri ${"95"}).`,
        classification: "scope_boundary",
      },
      {
        title: "Ketersediaan Pasca-Pemekaran (2024–2025)",
        detail: availNote,
        classification: "descriptive_fact",
      },
      {
        title: "Catatan Pemisahan Kode & Batas Wilayah",
        detail: `Perhatikan perbedaan kode resmi: untuk ${prov.name}, kode BPS adalah ${prov.bps_code} sedangkan kode Kemendagri adalah ${prov.kemendagri_code}. Provinsi induk Papua (BPS 94) dan Papua Barat (BPS 91) pada ${year} masih mencakup wilayah sebelum pemekaran sehingga tidak dapat disamakan langsung dengan seri 2024–2025.`,
        classification: "scope_boundary",
      },
    ],
    evidence,
    comparisonTable: {
      caption: `Ketersediaan Data ${def.shortLabel} ${prov.name} (BPS ${prov.bps_code}) 2021–2025`,
      columns: ["Tahun", "Cakupan Nasional", "Nilai", "Status"],
      rows: NATIONAL_MAP_YEARS.map((yr) => {
        const rec = getNationalObservationForYear(yr, prov.bps_code, indId);
        return [
          String(yr),
          yr <= 2023 ? "34 provinsi" : "38 provinsi",
          rec?.value !== null && rec?.value !== undefined
            ? formatIndicatorValue(rec.value, indId, rec.rawValuePrecision)
            : "null (belum tersedia)",
          yr <= 2023 ? "Pra-pemekaran DOB" : "Terverifikasi BPS",
        ];
      }),
    },
    provenance: buildNationalProvenance([
      `Penjelasan keterbatasan cakupan historis ${prov.name} (BPS ${prov.bps_code} / Kemendagri ${prov.kemendagri_code}) pada tahun ${year}.`,
    ]),
    followUpSuggestions: [
      `Berapa ${def.shortLabel} ${prov.name} pada 2024 dan 2025?`,
      "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
      "Bandingkan Papua Barat sebelum dan sesudah pemekaran.",
    ],
  };
}

function buildPapuaBoundaryTransitionResponse(): AiVerifiedResponse {
  const papua23 = getNationalObservationForYear(2023, "94", "kemiskinan");
  const papua24 = getNationalObservationForYear(2024, "94", "kemiskinan");
  const pb23 = getNationalObservationForYear(2023, "91", "kemiskinan");
  const pb24 = getNationalObservationForYear(2024, "91", "kemiskinan");
  const evidence: EvidenceItem[] = [];
  for (const [yr, code, name] of [
    [2023, "94", "Papua"],
    [2024, "94", "Papua"],
    [2023, "91", "Papua Barat"],
    [2024, "91", "Papua Barat"],
  ] as const) {
    const ev = makeHistoricalEvidence(yr, code, name, "kemiskinan");
    if (ev) evidence.push(ev);
  }

  return {
    status: "ok",
    capability: "data_assistant",
    mode: "deterministic_primary",
    summary: `Jumlah provinsi dalam dataset nasional BPS RI berubah dari 34 provinsi (2021–2023) menjadi 38 provinsi (2024–2025) karena berlakunya seri statistik pasca-pemekaran empat Daerah Otonom Baru (DOB) Papua pada tahun 2022: Papua Barat Daya (BPS 92), Papua Selatan (BPS 95), Papua Tengah (BPS 96), dan Papua Pegunungan (BPS 97).`,
    keyFindings: [
      {
        title: "Kode Wilayah Resmi (BPS vs Kemendagri)",
        detail:
          "Papua Barat Daya (BPS 92 / Kemendagri 96), Papua Selatan (BPS 95 / Kemendagri 93), Papua Tengah (BPS 96 / Kemendagri 94), dan Papua Pegunungan (BPS 97 / Kemendagri 95) bernilai null pada 2021–2023 dan mulai tersedia pada 2024–2025.",
        classification: "scope_boundary",
      },
      {
        title: "Dampak Batas Wilayah pada Provinsi Induk",
        detail: `Pada indikator Kemiskinan (Maret), Papua (BPS 94) tercatat ${formatIndicatorValue(papua23?.value ?? null, "kemiskinan")} pada 2023 (wilayah induk pra-pemekaran) dan ${formatIndicatorValue(papua24?.value ?? null, "kemiskinan")} pada 2024 (pasca-pemekaran). Papua Barat (BPS 91) tercatat ${formatIndicatorValue(pb23?.value ?? null, "kemiskinan")} (2023) vs ${formatIndicatorValue(pb24?.value ?? null, "kemiskinan")} (2024). Perubahan tersebut dipengaruhi pemisahan batas administratif, bukan semata perubahan kesejahteraan penduduk.`,
        classification: "descriptive_fact",
      },
      {
        title: "Aturan Integritas Statistik ARUNIKA",
        detail:
          "ARUNIKA tidak melakukan backcasting atau membagi angka provinsi induk ke DOB untuk 2021–2023, serta memisahkan penyebut peringkat (#/34 untuk 2021–2023 vs #/38 untuk 2024–2025).",
        classification: "scope_boundary",
      },
    ],
    evidence,
    comparisonTable: {
      caption: "Daftar 6 Provinsi Wilayah Papua — Pemetaan Kode & Ketersediaan Seri BPS",
      columns: ["Provinsi", "Kode BPS", "Kemendagri", "Status 2021–2023", "Status 2024–2025"],
      rows: [
        ["Papua Barat (induk)", "91", "92", "Tersedia (pra-pemekaran)", "Tersedia (pasca-pemekaran)"],
        ["Papua Barat Daya (DOB)", "92", "96", "null (belum tersedia)", "Tersedia"],
        ["Papua (induk)", "94", "91", "Tersedia (pra-pemekaran)", "Tersedia (pasca-pemekaran)"],
        ["Papua Selatan (DOB)", "95", "93", "null (belum tersedia)", "Tersedia"],
        ["Papua Tengah (DOB)", "96", "94", "null (belum tersedia)", "Tersedia"],
        ["Papua Pegunungan (DOB)", "97", "95", "null (belum tersedia)", "Tersedia"],
      ],
    },
    provenance: buildNationalProvenance([
      "Transisi cakupan geografis nasional 34 provinsi (2021–2023) menjadi 38 provinsi (2024–2025) sesuai rilis tabel resmi BPS RI.",
    ]),
    followUpSuggestions: [
      "Kenapa Papua Selatan tidak memiliki data kemiskinan tahun 2022?",
      "Bandingkan Papua Barat sebelum dan sesudah pemekaran.",
      "Bagaimana perkembangan kemiskinan Indonesia dari 2021 sampai 2025?",
    ],
  };
}

function buildNationalTrendResponse(indId: IndicatorId): AiVerifiedResponse {
  const series = getNationalBenchmarkSeries(indId);
  const def = INDICATOR_DEFINITIONS[indId];
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
  const first = series[0]!;
  const last = series[series.length - 1]!;
  const deltaOfficial =
    first.officialValue !== null && last.officialValue !== null
      ? Number((last.officialValue - first.officialValue).toFixed(4))
      : null;
  const deltaStr =
    deltaOfficial !== null
      ? `${deltaOfficial > 0 ? "+" : deltaOfficial < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(deltaOfficial), indId)} ${unitShort}`
      : "—";

  const evidence: EvidenceItem[] = series
    .filter((pt) => pt.officialValue !== null)
    .map((pt) => ({
      evidenceId: `nat:bench:${indId}:${pt.year}`,
      indicatorId: indId,
      indicatorOfficialName: def.officialName,
      bpsVariableId: BPS_VAR_ID[indId],
      regionCode: "ALL_15",
      regionName: "Indonesia (Benchmark Resmi BPS RI)",
      period: indId === "kemiskinan" ? `Maret ${pt.year}` : `${pt.year}`,
      numericValue: pt.officialValue!,
      formattedValue: formatIndicatorValue(pt.officialValue, indId, pt.officialRaw),
      unit: def.displayUnit,
      calculationMethod: "Angka resmi agregat nasional BPS RI",
      source: `${pt.sourceTableName} (${pt.sourceUrl})`,
    }));

  const directionDesc =
    indId === "kemiskinan"
      ? deltaOfficial !== null && deltaOfficial < 0
        ? "menurun"
        : "meningkat"
      : deltaOfficial !== null && deltaOfficial > 0
        ? "meningkat"
        : "menurun";

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary: `Secara resmi menurut BPS RI, ${def.shortLabel} Indonesia ${directionDesc} dari ${formatIndicatorValue(first.officialValue, indId, first.officialRaw)} (${first.year}) menjadi ${formatIndicatorValue(last.officialValue, indId, last.officialRaw)} (${last.year}), atau perubahan sebesar ${deltaStr}. Perlu diperhatikan bahwa cakupan provinsi pada rata-rata sederhana berubah dari 34 provinsi (2021–2023) menjadi 38 provinsi (2024–2025).`,
    keyFindings: [
      {
        title: `Perbandingan Benchmark Resmi vs Rata-rata Sederhana`,
        detail: `Pada 2025, angka resmi BPS RI adalah ${formatIndicatorValue(last.officialValue, indId, last.officialRaw)} (berbobot penduduk), sedangkan rata-rata aritmetika sederhana 38 provinsi adalah ${formatIndicatorValue(last.simpleMean, indId)} dan median ${formatIndicatorValue(last.median, indId)}. Kedua metrik dipisahkan agar tidak tertukar.`,
        classification: "descriptive_fact",
      },
      {
        title: "Catatan Perubahan Batas Provinsi 2023 → 2024",
        detail:
          "Pada 2021–2023, 4 DOB Papua (BPS 92, 95, 96, 97) bernilai null dan tidak dihitung dalam rata-rata/median. Lonjakan jumlah provinsi menjadi 38 pada 2024 memengaruhi rata-rata tidak berbobot, sementara seri resmi Indonesia tetap menggunakan agregat populasi nasional BPS.",
        classification: "scope_boundary",
      },
    ],
    evidence,
    comparisonTable: {
      caption: `Perkembangan ${def.shortLabel} Indonesia 2021–2025 (BPS RI)`,
      columns: ["Tahun", "Cakupan", "BPS RI (Resmi)", "Mean Sederhana", "Median"],
      rows: series.map((pt) => [
        String(pt.year),
        `${pt.validCount}/${pt.expectedProvinceCount} prov.`,
        formatIndicatorValue(pt.officialValue, indId, pt.officialRaw),
        formatIndicatorValue(pt.simpleMean, indId),
        formatIndicatorValue(pt.median, indId),
      ]),
    },
    provenance: buildNationalProvenance([
      `Analisis tren nasional ${def.officialName} periode 2021–2025 menggunakan benchmark resmi BPS RI dan ringkasan distribusi tahunan.`,
    ]),
    followUpSuggestions:
      indId === "kemiskinan"
        ? [
            "Apakah kemiskinan seluruh provinsi mengalami penurunan?",
            "Bagaimana tren RLS nasional 2021 sampai 2025?",
            "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
          ]
        : [
            "Bagaimana perkembangan kemiskinan Indonesia dari 2021 sampai 2025?",
            "Provinsi mana yang memiliki RLS tertinggi pada 2022?",
            "Bagaimana perubahan UHH Lampung sejak 2021?",
          ],
  };
}

function buildPovertyDecreaseCheckResponse(): AiVerifiedResponse {
  const check = getPovertyChangeCheck2021To2025();
  const topDecreased = check.decreased.slice(0, 3);
  const increasedList = check.increased;
  const unchangedList = check.unchanged;

  const evidence: EvidenceItem[] = [];
  for (const r of [...increasedList, ...topDecreased].slice(0, 8)) {
    const ev21 = makeHistoricalEvidence(2021, r.bpsCode, r.name, "kemiskinan");
    const ev25 = makeHistoricalEvidence(2025, r.bpsCode, r.name, "kemiskinan");
    if (ev21) evidence.push(ev21);
    if (ev25) evidence.push(ev25);
  }

  const allDecreased = increasedList.length === 0 && unchangedList.length === 0;
  const increasedNames = increasedList
    .map(
      (r) =>
        `${r.name} (+${formatIndicatorNumeric(r.delta, "kemiskinan")} pp: ${formatIndicatorValue(r.value2021, "kemiskinan")} → ${formatIndicatorValue(r.value2025, "kemiskinan")})`
    )
    .join("; ");

  const summary = allDecreased
    ? `Ya, seluruh ${check.comparableCount} provinsi dengan batas wilayah tetap (tidak terdampak pemekaran Papua) mengalami penurunan persentase kemiskinan dari Maret 2021 ke Maret 2025. Enam provinsi wilayah Papua dikecualikan dari perbandingan langsung karena perubahan batas administratif dan data DOB yang belum tersedia pada 2021.`
    : `Tidak seluruh provinsi mengalami penurunan. Dari ${check.comparableCount} provinsi dengan batas wilayah tetap (2021–2025), sebanyak ${check.decreased.length} provinsi mengalami penurunan, ${check.increased.length} provinsi mengalami kenaikan (${increasedNames}), dan ${check.unchanged.length} provinsi stagnan. Enam provinsi wilayah Papua dikecualikan karena perubahan batas administratif.`;

  const tableRows: string[][] = [
    ...increasedList.map((r) => [
      r.name,
      formatIndicatorValue(r.value2021, "kemiskinan"),
      formatIndicatorValue(r.value2025, "kemiskinan"),
      `+${formatIndicatorNumeric(r.delta, "kemiskinan")} pp`,
      "Naik",
    ]),
    ...topDecreased.map((r) => [
      r.name,
      formatIndicatorValue(r.value2021, "kemiskinan"),
      formatIndicatorValue(r.value2025, "kemiskinan"),
      `\u2212${formatIndicatorNumeric(Math.abs(r.delta), "kemiskinan")} pp`,
      "Turun terbesar",
    ]),
  ];

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary,
    keyFindings: [
      {
        title: `Penurunan Terbesar (${check.comparableCount} Provinsi Sebanding)`,
        detail: topDecreased
          .map(
            (r) =>
              `${r.name}: ${formatIndicatorValue(r.value2021, "kemiskinan")} → ${formatIndicatorValue(r.value2025, "kemiskinan")} (\u2212${formatIndicatorNumeric(Math.abs(r.delta), "kemiskinan")} pp)`
          )
          .join("; "),
        classification: "descriptive_fact",
      },
      {
        title: "Pengecualian Wilayah Papua (Batas Tidak Sebanding)",
        detail:
          "Papua Barat (BPS 91) dan Papua (BPS 94) mengalami perubahan batas wilayah akibat pemekaran 2022, sementara Papua Barat Daya (92), Papua Selatan (95), Papua Tengah (96), dan Papua Pegunungan (97) bernilai null pada 2021. Keenam provinsi ini tidak dicampur dalam perbandingan perubahan 2021→2025.",
        classification: "scope_boundary",
      },
    ],
    evidence,
    comparisonTable: {
      caption: "Ringkasan Perubahan Kemiskinan (Maret) 2021 vs 2025 — Provinsi dengan Batas Tetap",
      columns: ["Provinsi", "Maret 2021", "Maret 2025", "Δ (pp)", "Arah"],
      rows: tableRows,
    },
    provenance: buildNationalProvenance([
      `Uji penurunan kemiskinan dilakukan ketat pada ${check.comparableCount} provinsi dengan batas administratif identik antara Maret 2021 dan Maret 2025.`,
    ]),
    followUpSuggestions: [
      "Bagaimana perkembangan kemiskinan Indonesia dari 2021 sampai 2025?",
      "Bandingkan Papua Barat sebelum dan sesudah pemekaran.",
      "Provinsi mana yang memiliki kemiskinan tertinggi pada 2025?",
    ],
  };
}

function buildProvinceTrendResponse(
  prov: NationalProvinceEntry,
  indId: IndicatorId
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const isMother = PAPUA_MOTHER_BPS_CODES.has(prov.bps_code);
  const series = getNationalTimeSeries(prov.bps_code, indId);
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";

  const evidence: EvidenceItem[] = [];
  for (const pt of series) {
    if (pt.value !== null) {
      const ev = makeHistoricalEvidence(pt.year, prov.bps_code, prov.name, indId);
      if (ev) evidence.push(ev);
    }
  }

  const firstValid = series.find((p) => p.value !== null);
  const lastValid = [...series].reverse().find((p) => p.value !== null);

  let summary: string;
  if (isMother) {
    const p23 = series.find((p) => p.year === 2023);
    const p24 = series.find((p) => p.year === 2024);
    summary = `${prov.name} (BPS ${prov.bps_code}, Kemendagri ${prov.kemendagri_code}) merupakan provinsi induk yang terdampak pemekaran DOB Papua. Pada era pra-pemekaran (34 provinsi), ${def.shortLabel} tercatat ${formatIndicatorValue(p23?.value ?? null, indId, p23?.rawValuePrecision)} (2023), sedangkan pada era pasca-pemekaran (38 provinsi) tercatat ${formatIndicatorValue(p24?.value ?? null, indId, p24?.rawValuePrecision)} (2024) dan ${formatIndicatorValue(lastValid?.value ?? null, indId, lastValid?.rawValuePrecision)} (2025). Perbedaan antara 2023 dan 2024 tidak dapat ditafsirkan sebagai kenaikan/penurunan riil murni karena cakupan wilayahnya berbeda.`;
  } else if (firstValid && lastValid) {
    const delta = Number((lastValid.value! - firstValid.value!).toFixed(4));
    const deltaWord = delta > 0 ? "meningkat" : delta < 0 ? "menurun" : "tidak berubah";
    const deltaStr = `${delta > 0 ? "+" : delta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(delta), indId)} ${unitShort}`;
    summary = `${def.shortLabel} Provinsi ${prov.name} (BPS ${prov.bps_code}) ${deltaWord} dari ${formatIndicatorValue(firstValid.value, indId, firstValid.rawValuePrecision)} (${firstValid.year}) menjadi ${formatIndicatorValue(lastValid.value, indId, lastValid.rawValuePrecision)} (${lastValid.year}), atau perubahan sebesar ${deltaStr}.`;
  } else {
    summary = `Data historis ${def.shortLabel} untuk ${prov.name} belum lengkap pada periode yang diminta.`;
  }

  const keyFindings: VerifiedKeyFinding[] = [
    {
      title: isMother ? "Perbandingan Pra vs Pasca Pemekaran" : `Ringkasan Tren ${prov.name}`,
      detail: series
        .map(
          (pt) =>
            `${pt.year}: ${pt.value !== null ? formatIndicatorValue(pt.value, indId, pt.rawValuePrecision) : "null"} (${pt.value !== null && pt.rank !== null ? `#${pt.rank}/${pt.expectedProvinceCount}` : "tidak masuk peringkat"})`
        )
        .join(" · "),
      classification: "descriptive_fact",
    },
  ];

  if (isMother) {
    keyFindings.push({
      title: "Peringatan Komparabilitas Batas Wilayah",
      detail:
        prov.bps_code === "91"
          ? "Papua Barat (BPS 91) sebelum pemekaran mencakup wilayah yang kini menjadi Papua Barat Daya (BPS 92). Bandingkan seri 2021–2023 secara terpisah dari seri 2024–2025."
          : "Papua (BPS 94) sebelum pemekaran mencakup wilayah yang kini menjadi Papua Selatan (BPS 95), Papua Tengah (BPS 96), dan Papua Pegunungan (BPS 97). Bandingkan seri 2021–2023 secara terpisah dari seri 2024–2025.",
      classification: "scope_boundary",
    });
  } else if (PAPUA_DOB_BPS_CODES.has(prov.bps_code)) {
    keyFindings.push({
      title: "Keterbatasan DOB Papua (2021–2023)",
      detail: `Sebagai DOB baru, ${prov.name} (BPS ${prov.bps_code}) bernilai null pada 2021–2023 dan tidak boleh dianggap nol atau diinterpolasi.`,
      classification: "scope_boundary",
    });
  }

  return {
    status: "ok",
    capability: "insight_generator",
    mode: "deterministic_primary",
    summary,
    keyFindings,
    evidence,
    comparisonTable: {
      caption: `Seri Historis ${def.shortLabel} ${prov.name} (BPS ${prov.bps_code}) 2021–2025`,
      columns: ["Tahun", "Nilai", "Peringkat", "Era Batas"],
      rows: series.map((pt) => [
        String(pt.year),
        pt.value !== null ? formatIndicatorValue(pt.value, indId, pt.rawValuePrecision) : "null",
        pt.value !== null && pt.rank !== null ? `#${pt.rank}/${pt.expectedProvinceCount}` : "—",
        pt.isPreExpansionPapua ? "34 prov. (pra-pemekaran)" : "38 prov. (pasca-pemekaran)",
      ]),
    },
    provenance: buildNationalProvenance([
      `Seri waktu ${def.officialName} Provinsi ${prov.name} (BPS ${prov.bps_code}) periode 2021–2025.`,
    ]),
    followUpSuggestions: [
      "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
      `Bagaimana posisi ${prov.name} dibandingkan Indonesia pada 2025?`,
      "Bagaimana perkembangan kemiskinan Indonesia dari 2021 sampai 2025?",
    ],
  };
}

function buildHistoricalRankingResponse(
  year: NationalMapYear,
  indId: IndicatorId
): AiVerifiedResponse {
  const def = INDICATOR_DEFINITIONS[indId];
  const ranking = getNationalHistoricalRankings(year, indId).filter(
    (r) => r.value !== null && r.rank !== null
  );
  const bench = getNationalHistoricalBenchmark(year, indId);
  const expected = year <= 2023 ? 34 : 38;
  const stats = computeNationalMapSummaryStats(ranking, bench?.value ?? null, expected);
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";

  const top5 = ranking.slice(0, 5);
  const bottom5 = [...ranking].slice(-5).reverse();
  const evidence: EvidenceItem[] = [];
  for (const r of [...top5, ...bottom5]) {
    const ev = makeHistoricalEvidence(year, r.provinceBpsCode, r.provinceName, indId);
    if (ev) evidence.push(ev);
  }

  const rows: string[][] = [...top5, ...bottom5].map((r) => [
    `#${r.rank ?? "-"}`,
    r.provinceName,
    r.islandGroup,
    formatIndicatorValue(r.value, indId, r.rawValuePrecision),
    r.deltaFromOfficialIndonesia !== null
      ? `${r.deltaFromOfficialIndonesia > 0 ? "+" : r.deltaFromOfficialIndonesia < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(r.deltaFromOfficialIndonesia), indId)} ${unitShort}`
      : "—",
  ]);

  const best = ranking[0]!;
  const worst = ranking[ranking.length - 1]!;
  const keyFindings: VerifiedKeyFinding[] = [
    {
      title: `Cakupan & Benchmark Resmi BPS RI (${year})`,
      detail: `Sebanyak ${stats.validCount}/${expected} provinsi terverifikasi. Angka resmi BPS RI: ${formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision)}. Rata-rata sederhana ${stats.validCount} provinsi: ${formatIndicatorValue(stats.simpleMean, indId)} · Median: ${formatIndicatorValue(stats.median, indId)}.`,
      classification: "descriptive_fact",
    },
  ];
  if (year <= 2023) {
    keyFindings.push({
      title: "Catatan Batas Pra-Pemekaran (34 Provinsi)",
      detail:
        "Pada tahun ini, 4 DOB Papua (BPS 92, 95, 96, 97) bernilai null dan dikecualikan dari peringkat. Angka Papua (94) dan Papua Barat (91) mencakup wilayah induk pra-pemekaran.",
      classification: "scope_boundary",
    });
  }

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Pada tahun ${year} (cakupan ${expected} provinsi resmi BPS RI), ${def.shortLabel} terbaik berada di ${best.provinceName} (${formatIndicatorValue(best.value, indId, best.rawValuePrecision)}, peringkat #${best.rank}/${expected}), sedangkan capaian terendah/terberat berada di ${worst.provinceName} (${formatIndicatorValue(worst.value, indId, worst.rawValuePrecision)}, peringkat #${worst.rank}/${expected}). Benchmark resmi BPS RI: ${formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision)}.`,
    keyFindings,
    evidence,
    comparisonTable: {
      caption: `5 Teratas & 5 Terbawah ${def.shortLabel} Tahun ${year} (${expected} Provinsi BPS RI)`,
      columns: ["Peringkat", "Provinsi", "Pulau", "Nilai", "Δ BPS RI"],
      rows,
    },
    provenance: buildNationalProvenance([
      `Peringkat dihitung menggunakan average ranks pada ${stats.validCount} provinsi valid tahun ${year}.`,
    ]),
    followUpSuggestions: [
      `Bagaimana perkembangan ${def.shortLabel} Indonesia dari 2021 sampai 2025?`,
      year <= 2023
        ? `Kenapa Papua Selatan tidak memiliki data ${def.shortLabel.toLowerCase()} tahun ${year}?`
        : `Bandingkan ${def.shortLabel} tahun ${year} dan 2025.`,
      "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
    ],
  };
}

function buildHistoricalSingleProvinceResponse(
  year: NationalMapYear,
  prov: NationalProvinceEntry,
  requestedIndicators: readonly IndicatorId[]
): AiVerifiedResponse {
  const targetInds = requestedIndicators.length > 0 ? requestedIndicators : INDICATOR_ORDER;
  if (year <= 2023 && PAPUA_DOB_BPS_CODES.has(prov.bps_code)) {
    return buildPapuaDobMissingResponse(prov, year, targetInds[0]!);
  }

  const expected = year <= 2023 ? 34 : 38;
  const evidence: EvidenceItem[] = [];
  const rows: string[][] = [];
  const parts: string[] = [];

  for (const indId of targetInds) {
    const def = INDICATOR_DEFINITIONS[indId];
    const ranking = getNationalHistoricalRankings(year, indId);
    const entry = ranking.find((r) => r.provinceBpsCode === prov.bps_code);
    const bench = getNationalHistoricalBenchmark(year, indId);
    const ev = makeHistoricalEvidence(year, prov.bps_code, prov.name, indId);
    if (ev) evidence.push(ev);

    const valStr = formatIndicatorValue(entry?.value ?? null, indId, entry?.rawValuePrecision);
    const benchStr = formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision);
    parts.push(`${def.shortLabel} ${valStr} (#${entry?.rank ?? "—"}/${expected}, BPS RI ${benchStr})`);
    rows.push([def.shortLabel, valStr, `#${entry?.rank ?? "—"}/${expected}`, benchStr]);
  }

  const keyFindings: VerifiedKeyFinding[] = [
    {
      title: `Posisi ${prov.name} Tahun ${year}`,
      detail: `Kode BPS ${prov.bps_code} · Kemendagri ${prov.kemendagri_code} · Kelompok pulau ${prov.island_group}.`,
      classification: "descriptive_fact",
    },
  ];
  if (year <= 2023 && PAPUA_MOTHER_BPS_CODES.has(prov.bps_code)) {
    keyFindings.push({
      title: "Catatan Wilayah Induk Pra-Pemekaran",
      detail: `Pada ${year}, ${prov.name} (BPS ${prov.bps_code}) mencakup wilayah pra-pemekaran (34 provinsi) sehingga tidak dapat disamakan langsung dengan seri 2024–2025.`,
      classification: "scope_boundary",
    });
  }

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Pada tahun ${year} (${expected} provinsi resmi BPS RI), indikator Provinsi ${prov.name} (Kode BPS ${prov.bps_code}) adalah: ${parts.join("; ")}.`,
    keyFindings,
    evidence,
    comparisonTable: {
      caption: `Profil ${prov.name} vs Benchmark Resmi BPS RI (${year})`,
      columns: ["Indikator", `${prov.name} (${year})`, "Peringkat", "BPS RI"],
      rows,
    },
    provenance: buildNationalProvenance([
      `Data provinsi ${prov.name} (BPS ${prov.bps_code}) tahun ${year} bersumber dari tabel resmi BPS RI.`,
    ]),
    followUpSuggestions: [
      `Bagaimana perubahan ${INDICATOR_DEFINITIONS[targetInds[0]!].shortLabel} ${prov.name} sejak 2021?`,
      `Bagaimana posisi ${prov.name} dibandingkan Indonesia pada 2025?`,
    ],
  };
}

function buildHistoricalMultiProvinceResponse(
  year: NationalMapYear,
  provs: readonly NationalProvinceEntry[],
  requestedIndicators: readonly IndicatorId[]
): AiVerifiedResponse {
  const indId = requestedIndicators[0] ?? "kemiskinan";
  const def = INDICATOR_DEFINITIONS[indId];
  const expected = year <= 2023 ? 34 : 38;
  const ranking = getNationalHistoricalRankings(year, indId);
  const bench = getNationalHistoricalBenchmark(year, indId);
  const evidence: EvidenceItem[] = [];
  const rows: string[][] = [];
  const parts: string[] = [];

  for (const p of provs) {
    const entry = ranking.find((r) => r.provinceBpsCode === p.bps_code);
    if (entry?.value !== null && entry?.value !== undefined) {
      const ev = makeHistoricalEvidence(year, p.bps_code, p.name, indId);
      if (ev) evidence.push(ev);
      const valStr = formatIndicatorValue(entry.value, indId, entry.rawValuePrecision);
      parts.push(`${p.name}: ${valStr} (#${entry.rank ?? "—"}/${expected})`);
      rows.push([p.name, p.bps_code, valStr, `#${entry.rank ?? "—"}/${expected}`]);
    } else {
      parts.push(`${p.name}: null (pra-pemekaran / belum tersedia)`);
      rows.push([p.name, p.bps_code, "null", "—"]);
    }
  }

  return {
    status: "ok",
    capability: "regional_comparison",
    mode: "deterministic_primary",
    summary: `Perbandingan ${def.shortLabel} tahun ${year} (${expected} provinsi BPS RI, benchmark nasional ${formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision)}): ${parts.join(" vs ")}.`,
    keyFindings: [
      {
        title: `Catatan Metodologi (${year})`,
        detail:
          year <= 2023
            ? "Nilai null untuk DOB Papua pada 2021–2023 bukan nol dan dikecualikan dari perhitungan selisih/peringkat."
            : "Seluruh 38 provinsi tersedia dan terverifikasi pada seri resmi BPS tahun ini.",
        classification: year <= 2023 ? "scope_boundary" : "descriptive_fact",
      },
    ],
    evidence,
    comparisonTable: {
      caption: `Perbandingan ${def.shortLabel} (${year})`,
      columns: ["Provinsi", "Kode BPS", "Nilai", "Peringkat"],
      rows,
    },
    provenance: buildNationalProvenance([
      `Perbandingan antarprovinsi tahun ${year} menggunakan data resmi BPS RI.`,
    ]),
    followUpSuggestions: [
      `Bagaimana perkembangan ${def.shortLabel} Indonesia dari 2021 sampai 2025?`,
      "Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?",
    ],
  };
}

function extractLastNationalYearFromHistory(
  history: readonly NationalQueryHistoryTurn[]
): NationalMapYear | null {
  // Prioritize most recent user turns to avoid picking "2021–2025" boilerplate in assistant caveats
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i];
    if (!turn || turn.role !== "user" || !turn.content) continue;
    const years = detectYears(turn.content).filter(isNationalMapYear);
    if (years.length === 1) return years[0]!;
  }
  return null;
}

export interface NationalQueryHistoryTurn {
  readonly role: "user" | "assistant";
  readonly content: string;
}

interface ConversationContextState {
  readonly provinces: NationalProvinceEntry[];
  readonly anchorProvince: NationalProvinceEntry | null;
  readonly activeScope: "single" | "compare" | "national";
  readonly lastIndicator: IndicatorId | null;
  readonly lastYear: NationalMapYear | null;
}

function extractConversationContext(
  history: readonly NationalQueryHistoryTurn[]
): ConversationContextState {
  const provinces: NationalProvinceEntry[] = [];
  const seenCodes = new Set<string>();
  let anchorProvince: NationalProvinceEntry | null = null;
  let activeScope: "single" | "compare" | "national" = "national";
  let activeScopeDecided = false;
  let lastIndicator: IndicatorId | null = null;
  let lastYear: NationalMapYear | null = null;

  // Determine anchor province from the oldest USER turn mentioning a province
  for (let i = 0; i < history.length; i += 1) {
    const turn = history[i];
    if (turn?.role !== "user" || !turn.content) continue;
    const found = detectProvinces(turn.content.toLowerCase());
    if (found.length > 0) {
      anchorProvince = found[0]!;
      break;
    }
  }

  // Walk newest → oldest, prioritizing USER turns so regional assistant tables (which mention
  // Lampung regencies like Mesuji/Lampung Utara) never wipe out province context from earlier turns.
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i];
    if (!turn?.content) continue;
    const lower = turn.content.toLowerCase();

    if (lastIndicator === null) {
      const inds = detectIndicators(lower);
      if (inds.length === 1) lastIndicator = inds[0]!;
    }
    if (lastYear === null) {
      const yrs = detectYears(lower).filter(isNationalMapYear);
      if (yrs.length === 1) lastYear = yrs[0]!;
    }

    if (turn.role === "user" && !activeScopeDecided) {
      const userProvs = detectProvinces(lower);
      if (/(kembali ke|fokus ke|hanya)\s+/i.test(lower) && userProvs.length === 1) {
        activeScope = "single";
        activeScopeDecided = true;
      } else if (userProvs.length >= 2 || /(bandingkan|bandingin|\bvs\b|versus)/i.test(lower)) {
        activeScope = "compare";
        activeScopeDecided = true;
      } else if (userProvs.length === 1) {
        activeScope = "single";
        activeScopeDecided = true;
      }
    }

    // Extract provinces from user turns, or from assistant turns that are NOT regional regency tables
    if (turn.role === "user" || !isLampungRegencyQuery(lower)) {
      const found = detectProvinces(lower);
      for (const p of found) {
        if (!seenCodes.has(p.bps_code)) {
          seenCodes.add(p.bps_code);
          provinces.push(p);
        }
      }
    }
  }

  return { provinces, anchorProvince, activeScope, lastIndicator, lastYear };
}

/**
 * Attempts to answer a user message using the verified 2025 National Dataset (38 provinces).
 * Supports multi-turn conversational context via optional `history`.
 * Returns `null` when the query belongs to Studi Regional Lampung (15 kab/kota, 2021–2025)
 * or is a generic greeting/help request that the existing Lampung engine handles cleanly.
 */
export function tryHandleNationalQuery(
  userMessage: string,
  history: readonly NationalQueryHistoryTurn[] = []
): AiVerifiedResponse | null {
  const raw = userMessage.trim();
  if (!raw) return null;
  const q = raw.toLowerCase();

  // 0. General greeting (introduce ARUNIKA as National Development Intelligence Platform)
  if (/^(halo|hai|hello|hi|selamat\s+(pagi|siang|sore|malam)|assalamu'?alaikum|permisi|tes|test)[!.?\s]*$/i.test(q)) {
    return buildGreetingResponse();
  }

  // 0a. Non-statistical general trivia / out-of-scope prompts (never fall back to Lampung!)
  if (
    /\b(siapa\s+presiden|presiden\s+indonesia|resep\s+|masak\s+|cuaca\s+|jadwal\s+film|harga\s+emas|skor\s+bola|lirik\s+lagu|puisi|cerpen|zodiak|horoskop)\b/i.test(
      q
    )
  ) {
    return {
      status: "out_of_scope",
      capability: null,
      mode: "scope_refusal",
      summary:
        "Pertanyaan ini berada di luar cakupan statistik pembangunan ARUNIKA. ARUNIKA hanya melayani data resmi BPS tentang Kemiskinan, Rata-rata Lama Sekolah (RLS), dan Umur Harapan Hidup (UHH) untuk 38 provinsi dan 514 kabupaten/kota (2021–2025).",
      keyFindings: [],
      evidence: [],
      provenance: buildNationalProvenance([
        "Penolakan eksplisit untuk pertanyaan non-statistik agar tidak pernah fallback ke data wilayah default.",
      ]),
      followUpSuggestions: [
        "Berapa kemiskinan Provinsi Lampung tahun 2025?",
        "5 kabupaten termiskin di Jawa Timur?",
      ],
    };
  }

  // 0b. Missing-region personal query ("daerah saya miskin tidak?")
  if (
    /\b(daerah\s+saya|wilayah\s+saya|tempat\s+saya|kampung\s+saya|kota\s+saya|kabupaten\s+saya)\b/i.test(
      q
    )
  ) {
    return {
      status: "clarification_required",
      capability: null,
      mode: "clarification",
      summary:
        "Nama wilayah belum disebutkan. Silakan sebutkan nama provinsi atau kabupaten/kota Anda beserta indikator (Kemiskinan, RLS, atau UHH) dan tahun referensi (2021–2025) agar ARUNIKA menampilkan data resmi BPS yang tepat.",
      keyFindings: [],
      evidence: [],
      provenance: buildNationalProvenance([
        "Permintaan klarifikasi wilayah agar tidak pernah menebak atau memakai wilayah default.",
      ]),
      followUpSuggestions: [
        "Berapa kemiskinan Kota Surabaya tahun 2025?",
        "Berapa kemiskinan Provinsi Jawa Barat tahun 2025?",
      ],
    };
  }

  // 1. Unsupported indicator refusal (unless query also explicitly asks about supported indicators)
  const indicators = detectIndicators(q);
  const badInd = UNSUPPORTED_INDICATORS.find((term) => includesWord(q, term));
  if (badInd && indicators.length === 0) {
    return buildUnsupportedIndicatorResponse(badInd);
  }
  const unknownIndexMatch =
    indicators.length === 0
      ? q.match(/\b(indeks\s+[a-z]+(?:\s+[a-z]+)?)\b/i)
      : null;
  if (unknownIndexMatch && !/(indeks\s+prioritas|simulasi|bobot)/i.test(q)) {
    return buildUnsupportedIndicatorResponse(unknownIndexMatch[1]!);
  }

  // 1a. Shared Tahap 1 resolver guard (ambiguous / unknown non-Lampung regions)
  const sharedResolved = resolveRegionAndIndicator(raw);
  if (
    sharedResolved.status === "ambiguous" &&
    !isLampungRegencyQuery(q) &&
    !/(banding|perbanding|selisih)/i.test(q)
  ) {
    return {
      status: "clarification_required",
      capability: null,
      mode: "clarification",
      summary: buildResolverClarificationMessage(sharedResolved),
      keyFindings: [],
      evidence: [],
      provenance: buildNationalProvenance([
        "Resolver wilayah bersama mendeteksi nama kabupaten/kota yang ambigu tanpa memilih otomatis.",
      ]),
      followUpSuggestions: sharedResolved.candidates.map(
        (c) => `Berapa kemiskinan ${c.officialName} tahun 2025?`
      ),
    };
  }
  if (sharedResolved.status === "not_found" && !isLampungRegencyQuery(q)) {
    return {
      status: "clarification_required",
      capability: null,
      mode: "clarification",
      summary: buildResolverClarificationMessage(sharedResolved),
      keyFindings: [],
      evidence: [],
      provenance: buildNationalProvenance([
        "Resolver wilayah bersama tidak menemukan wilayah yang diminta dan meminta klarifikasi tanpa fallback ke Lampung.",
      ]),
      followUpSuggestions: [
        "Berapa kemiskinan Kota Surabaya tahun 2025?",
        "Berapa kemiskinan Provinsi Jawa Barat tahun 2025?",
      ],
    };
  }
  if (
    (sharedResolved.status === "resolved" ||
      sharedResolved.status === "missing_year") &&
    sharedResolved.region.kind !== "province" &&
    sharedResolved.region.parentProvinceBpsCode !== "18"
  ) {
    const r = sharedResolved.region;
    const kindLabel = r.kind === "city" ? "kota" : "kabupaten";
    return {
      status: "out_of_scope",
      capability: null,
      mode: "scope_refusal",
      summary: `Wilayah ${r.officialName} (BPS ${r.bpsCode}, ${r.parentProvinceName}) teridentifikasi sebagai ${kindLabel}. Asisten utama saat ini belum memuat rincian statistik tingkat kabupaten/kota di luar Lampung — data ${r.officialName} dapat ditelusuri di halaman Peta & Data Kabupaten/Kota (/peta-interaktif/?prov=${r.parentProvinceBpsCode}).`,
      keyFindings: [],
      evidence: [],
      provenance: buildNationalProvenance([
        "Mencegah fallback ke Lampung atau substitusi angka provinsi induk untuk pertanyaan kab/kota non-Lampung.",
      ]),
      followUpSuggestions: [
        `Berapa ${sharedResolved.indicator.id === "kemiskinan" ? "kemiskinan" : sharedResolved.indicator.id} Provinsi ${r.parentProvinceName} tahun 2025?`,
      ],
    };
  }
  if (
    sharedResolved.status === "unknown_indicator" &&
    sharedResolved.region.kind !== "province" &&
    sharedResolved.region.parentProvinceBpsCode !== "18"
  ) {
    return {
      status: "clarification_required",
      capability: null,
      mode: "clarification",
      summary: buildResolverClarificationMessage(sharedResolved),
      keyFindings: [],
      evidence: [],
      provenance: buildNationalProvenance([
        "Pertanyaan tanpa indikator tidak otomatis dipetakan ke kemiskinan maupun Lampung.",
      ]),
      followUpSuggestions: [
        `Berapa kemiskinan ${sharedResolved.region.officialName} tahun 2025?`,
      ],
    };
  }

  // 1b. Statistical & methodological reasoning explainers (C3, C5, C6)
  if (
    /(korelasi|hubungan).*(nasional|indonesia|agregat|antarprovinsi).*(diterapkan|berlaku|tiap provinsi|setiap provinsi|masing-masing provinsi)/i.test(
      q
    )
  ) {
    return {
      status: "ok",
      capability: "data_assistant",
      mode: "deterministic_primary",
      summary:
        "Tidak dapat diterapkan langsung. Korelasi tingkat nasional (antarprovinsi, n = 38) menggambarkan pola agregat lintas provinsi dan tidak otomatis berlaku di dalam setiap provinsi maupun individu (risiko ecological fallacy). Hubungan di tingkat kabupaten/kota bisa berbeda arah atau kekuatannya, serta tidak membuktikan hubungan sebab-akibat.",
      keyFindings: [
        {
          title: "Risiko Ecological Fallacy",
          detail:
            "Pola korelasi antarprovinsi (misalnya Kemiskinan–RLS r = −0,6652 atau Kemiskinan–UHH r = −0,8609 pada 2025) tidak boleh digeneralisasikan menjadi kesimpulan otomatis untuk satu provinsi atau rumah tangga tertentu.",
          classification: "scope_boundary",
        },
        {
          title: "Non-Kausalitas & Variasi Lokal",
          detail:
            "Sebagai contoh, di tingkat kabupaten/kota Lampung sendiri, arah korelasi dapat berubah ketika pencilan IQR dikecualikan. Analisis lokal selalu perlu memakai data sub-provinsi yang relevan.",
          classification: "correlation_only",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance([
        "Penjelasan metodologis tentang batasan inferensi korelasi agregat (ecological fallacy).",
      ]),
      followUpSuggestions: [
        "Apa hubungan antara kemiskinan, pendidikan, dan kesehatan berdasarkan data ARUNIKA?",
        "Apakah provinsi dengan kemiskinan rendah selalu memiliki RLS tinggi?",
      ],
    };
  }

  if (
    /(perubahan relatif|perubahan absolut).*(dibandingkan langsung|sama|setara|beda|perbedaan)/i.test(
      q
    )
  ) {
    return {
      status: "ok",
      capability: "data_assistant",
      mode: "deterministic_primary",
      summary:
        "Tidak dapat dibandingkan langsung tanpa memahami satuan dan baseline. Perubahan absolut menggunakan satuan asli indikator (persentase poin/pp untuk Kemiskinan, Tahun untuk RLS dan UHH), sedangkan perubahan relatif mengukur persentase perubahan terhadap nilai awal (baseline). Keduanya saling melengkapi namun tidak setara.",
      keyFindings: [
        {
          title: "Perubahan Absolut (Satuan Asli)",
          detail:
            "Contoh: penurunan Kemiskinan Lampung dari 12,62% (2021) ke 10,00% (2025) adalah −2,62 pp, sedangkan kenaikan RLS dari 8,08 ke 8,61 adalah +0,53 Tahun. Nilai −2,62 pp dan +0,53 Tahun tidak dapat dibandingkan langsung secara angka.",
          classification: "descriptive_fact",
        },
        {
          title: "Perubahan Relatif (% terhadap Baseline)",
          detail:
            "Persentase relatif bergantung pada besarnya nilai awal: penurunan 2 pp dari 4% (−50%) terasa jauh lebih besar secara relatif dibanding penurunan 2 pp dari 20% (−10%).",
          classification: "scope_boundary",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance([
        "ARUNIKA selalu memisahkan perubahan absolut (pp/Tahun) dan perubahan relatif (%) dalam tabel perbandingan historis.",
      ]),
      followUpSuggestions: [
        "Bandingkan kondisi Lampung tahun 2021 dan 2025.",
        "Apa indikator yang mengalami perubahan terbesar di Lampung?",
      ],
    };
  }

  if (
    /(ranking|peringkat).*(bukti|keberhasilan pembangunan|menentukan|cukup|satu-satunya)/i.test(
      q
    )
  ) {
    return {
      status: "ok",
      capability: "data_assistant",
      mode: "deterministic_primary",
      summary:
        "Tidak cukup. Peringkat pada satu indikator hanya menunjukkan posisi relatif secara deskriptif, bukan bukti menyeluruh keberhasilan atau kegagalan pembangunan. Pembangunan bersifat multidimensi dan dipengaruhi konteks geografis, demografis, fiskal, serta faktor historis yang berada di luar tiga indikator ARUNIKA.",
      keyFindings: [
        {
          title: "Posisi Relatif vs Evaluasi Kebijakan",
          detail:
            "Peringkat bisa berubah hanya karena pergerakan wilayah lain atau perubahan jumlah provinsi (34 ke 38 pada 2024), meskipun kondisi internal suatu wilayah stabil atau membaik.",
          classification: "scope_boundary",
        },
        {
          title: "Keterbatasan Cakupan 3 Indikator",
          detail:
            "ARUNIKA hanya mencakup Kemiskinan, RLS, dan UHH — belum mencakup PDRB, ketimpangan, pengangguran, maupun kualitas layanan. Peringkat tidak membuktikan efektivitas kebijakan pemerintah.",
          classification: "scope_boundary",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance([
        "Peringkat digunakan sebagai alat eksplorasi deskriptif, bukan skor evaluasi kebijakan resmi.",
      ]),
      followUpSuggestions: [
        "Apakah UHH tinggi selalu menunjukkan tingkat kesejahteraan lebih baik?",
        "Apa keterbatasan data ARUNIKA yang perlu diperhatikan?",
      ],
    };
  }

  // 1c. Extreme vowel-stripped slang / broad "paling maju" / ambiguous "daerah" (B1, B2, B3)
  if (/(prvn|trtnggl|pddknya|plng\s+trtnggl)/i.test(q) && indicators.length === 0) {
    return {
      status: "clarification_required",
      capability: null,
      mode: "deterministic_primary",
      summary:
        "Maaf, maksud singkatan dalam pertanyaan tersebut belum cukup jelas untuk diproses secara akurat tanpa menebak. Apakah Anda ingin menanyakan provinsi dengan tingkat kemiskinan tertinggi, RLS terendah, atau UHH terendah?",
      keyFindings: [],
      evidence: [],
      provenance: buildNationalProvenance([
        "ARUNIKA meminta klarifikasi alih-alih menebak indikator dari singkatan ekstrem.",
      ]),
      followUpSuggestions: [
        "Provinsi mana yang memiliki kemiskinan tertinggi dan terendah pada 2025?",
        "Provinsi mana yang memiliki RLS terendah pada 2025?",
        "Provinsi mana yang memiliki UHH terendah pada 2025?",
      ],
    };
  }

  if (
    /(provinsi|daerah).*(paling maju|termaju|terbaik secara keseluruhan)/i.test(q) &&
    indicators.length === 0
  ) {
    return {
      status: "clarification_required",
      capability: null,
      mode: "deterministic_primary",
      summary:
        "ARUNIKA tidak menetapkan satu indeks tunggal untuk menyebut provinsi \"paling maju\". Pembangunan bersifat multidimensi — silakan pilih salah satu indikator resmi BPS (Kemiskinan, RLS, atau UHH), atau gunakan Development Priority Simulator untuk mencoba bobot prioritas relatif Anda sendiri.",
      keyFindings: [
        {
          title: "Tidak Ada Peringkat Tunggal Resmi di ARUNIKA",
          detail:
            "Sebagai gambaran deskriptif 2025: Bali memiliki Kemiskinan terendah (3,72%), sedangkan DKI Jakarta memiliki RLS tertinggi (11,59 Tahun) dan UHH tertinggi (76,27 Tahun).",
          classification: "descriptive_fact",
        },
      ],
      evidence: [],
      provenance: buildNationalProvenance([
        "ARUNIKA tidak menggabungkan tiga indikator menjadi satu klaim resmi provinsi termaju.",
      ]),
      followUpSuggestions: [
        "Provinsi mana yang memiliki kemiskinan tertinggi dan terendah pada 2025?",
        "Berapa RLS Indonesia tahun 2025?",
        "Berapa UHH Indonesia tahun 2025?",
      ],
    };
  }

  // 2. Delegate explicit Lampung regency/city queries to existing Lampung 2021–2025 engine
  if (isLampungRegencyQuery(q)) {
    return null;
  }

  // 2b. Methodology & simulator formula explainers (Spearman, simulator score, mean vs median, CV, IQR/outlier)
  const methodologyHit = buildMethodologyExplainerResponse(q);
  if (methodologyHit) {
    return methodologyHit;
  }

  let matchedProvs = detectProvinces(q);
  const matchedIslands = detectIslandGroups(q);
  const matchedIsland = matchedIslands[0] ?? null;

  // 2c. Structured conversational context carryover (province pair, indicator, year)
  const detectedYears = detectYears(q);
  let carriedYear: NationalMapYear | null = null;
  const ctxState: ConversationContextState =
    history.length > 0
      ? extractConversationContext(history)
      : { provinces: [], anchorProvince: null, activeScope: "national", lastIndicator: null, lastYear: null };
  const isSummaryTurn =
    history.length > 0 &&
    /(rangkum|ringkas|kesimpulan\s+(seluruh|semua|hasil)|summary)/i.test(q);
  let effectiveIndicators: IndicatorId[] = [...indicators];

  if (history.length > 0) {
    const isFollowUpCue =
      /(kalau|kalo|gimana|bagaimana|lalu|terus|dan|nya\b|berapa|tertinggi|terendah|termiskin|fokus|sekarang|masih sama|kesimpulan|menggunakan|pakai|ganti|ubah)/i.test(
        q
      );
    const isIndicatorFollowUp =
      matchedProvs.length === 0 &&
      indicators.length > 0 &&
      isFollowUpCue &&
      !/(indonesia|nasional|seluruh provinsi|38 provinsi)/i.test(q);
    const isYearOnlyFollowUp =
      matchedProvs.length === 0 &&
      indicators.length === 0 &&
      detectedYears.length > 0 &&
      isFollowUpCue &&
      ctxState.lastIndicator !== null;
    const isCompareFollowUp =
      matchedProvs.length === 1 &&
      /(dibandingkan|bandingkan|bandingin|versus|\bvs\b|dengan|sama|kalau)/i.test(q);

    if (isIndicatorFollowUp && ctxState.provinces.length > 0 && !/(provinsi mana|tertinggi|terendah|termiskin)/i.test(q)) {
      // Respect user's active scope: single province after "kembali ke X" vs pair after comparison
      matchedProvs =
        ctxState.activeScope === "single"
          ? [ctxState.provinces[0]!]
          : ctxState.provinces.slice(0, 2);
    } else if (isCompareFollowUp && ctxState.provinces.length > 0) {
      const currentCode = matchedProvs[0]!.bps_code;
      // Prefer the conversation's anchor province (e.g., Lampung) so switching comparison target works cleanly
      const carry =
        ctxState.anchorProvince && ctxState.anchorProvince.bps_code !== currentCode
          ? ctxState.anchorProvince
          : ctxState.provinces.find((p) => p.bps_code !== currentCode);
      if (carry) {
        matchedProvs = [carry, matchedProvs[0]!];
      }
    }

    if (isYearOnlyFollowUp && ctxState.lastIndicator !== null) {
      effectiveIndicators = [ctxState.lastIndicator];
    }

    if (detectedYears.length === 0 && isFollowUpCue) {
      carriedYear = ctxState.lastYear ?? extractLastNationalYearFromHistory(history);
    }
  }

  // Multi-turn summary handler
  if (isSummaryTurn) {
    return buildMultiTurnSummaryResponse(
      matchedProvs.length > 0 ? matchedProvs : ctxState.provinces,
      carriedYear ?? 2025
    );
  }

  const isBoundaryTransitionQuery =
    (/(mengapa|kenapa|alasan|beda|berbeda|ubah|berubah|transisi).*(34.*38|38.*34|jumlah provinsi|pemekaran|dob|2023.*2024|2024.*2023)|(pemekaran papua|dob papua)/i.test(
      q
    ) &&
      !/(rata-rata|rerata|mean|benchmark)/i.test(q) &&
      !/(tidak memiliki|belum tersedia|kosong|null|hilang|kenapa.*papua (selatan|tengah|pegunungan|barat daya))/i.test(q));
  const isPovertyDecreaseAllQuery =
    /(apakah|benarkah).*(kemiskinan|miskin).*(seluruh|semua).*(provinsi).*(turun|menurun|penurunan)/i.test(
      q
    );
  const isTrendQuery =
    /(perkembangan|tren|trend|perubahan|progres|evolusi|dari\s+2021|sejak\s+2021|2021\s*(-|–|sampai|hingga|s\.?d\.?)\s*2025|sebelum dan sesudah pemekaran)/i.test(
      q
    );
  const isMissingDataWhyQuery =
    /(kenapa|mengapa|alasan).*(tidak memiliki|tidak ada|belum tersedia|kosong|null|hilang)/i.test(
      q
    );

  const isPrioritySimQuery =
    /(simulasi|simulator|fokus.*simulasi|ubah.*bobot|perubahan ranking|prioritas relatif|skenario.*(seimbang|kemiskinan|pendidikan|kesehatan)|bobot.*(lebih tinggi|berubah|pendidikan|kesehatan|kemiskinan))/i.test(
      q
    );
  const isBenchmarkDiffQuery =
    /(mengapa|kenapa|beda|berbeda|perbedaan|selisih|apakah|sama\s+dengan).*(rata-rata|rerata|mean|benchmark).*(resmi|bps|rata-rata|sederhana|nasional)|(rata-rata|rerata).*(38 provinsi|nasional|indonesia).*(bps|resmi|sederhana|seluruh provinsi)/i.test(
      q
    );
  const isDispersionQuery =
    /(variasi|dispersi|simpangan baku|koefisien variasi|\bcv\b|iqr|pencilan|outlier).*(terbesar|tertinggi|nasional|indikator|lintas)/i.test(
      q
    );
  const mentionsIndonesia =
    /(indonesia|nasional|seluruh provinsi|38 provinsi|34 provinsi|antar\s*provinsi|antarprovinsi|se-indonesia|kelompok pulau|nusantara)/i.test(
      q
    );
  const mentionsProvinceGeneric =
    includesWord(q, "provinsi") ||
    /(daerah|wilayah).*(paling tinggi|tertinggi|termiskin|terendah|terbaik|terburuk|paling rendah|paling buruk)/i.test(
      q
    );

  // Benchmark difference explanation intent (must run before boundary transition check)
  if (isBenchmarkDiffQuery) {
    return buildBenchmarkDifferenceResponse(indicators[0] ?? "kemiskinan");
  }

  // Papua regency lineage terminology (direct / historical parent / pre-expansion regrouped)
  if (
    /(historical\s+parent|pre-?expansion\s+regrouped|\bregrouped\b|lineage.*(papua|historis)|direct.*parent)/i.test(
      q
    )
  ) {
    return buildPapuaLineageTermsResponse();
  }

  // ARUNIKA data limitations & scope explainer
  if (/(keterbatasan|batasan)\s+(data|dataset|arunika)|\blimitations?\b/i.test(q)) {
    return buildDataLimitationsResponse();
  }

  // Boundary transition explainer (34 -> 38 provinces)
  if (isBoundaryTransitionQuery) {
    return buildPapuaBoundaryTransitionResponse();
  }

  // "Apakah kemiskinan seluruh provinsi mengalami penurunan?"
  if (isPovertyDecreaseAllQuery) {
    return buildPovertyDecreaseCheckResponse();
  }

  // Priority simulator intent (always national 38-province 2025)
  if (isPrioritySimQuery) {
    return buildPrioritySimulationResponse(q);
  }

  // National dispersion / largest variation intent
  if (isDispersionQuery) {
    return buildDispersionResponse();
  }

  // Conceptual non-monotonicity ("selalu" / "pasti") with 2+ indicators (Q10)
  if (/(selalu|pasti|otomatis)/i.test(q) && indicators.length >= 2) {
    return buildNonMonotonicityResponse(indicators[0]!, indicators[1]!);
  }

  // Single-indicator welfare caveat ("selalu" + kesejahteraan/lebih baik) (Q22)
  if (
    /(selalu|pasti|otomatis)/i.test(q) &&
    indicators.length === 1 &&
    /(kesejahteraan|sejahtera|lebih baik|makmur|maju)/i.test(q)
  ) {
    return buildSingleIndicatorWelfareCaveatResponse(indicators[0]!);
  }

  // Three-indicator relationship overview (Q23)
  if (
    /(hubungan|korelasi|asosiasi|keterkaitan)/i.test(q) &&
    indicators.length >= 3
  ) {
    return buildAllThreeCorrelationsResponse();
  }

  // Largest indicator change for a province (Q15)
  if (
    matchedProvs.length === 1 &&
    /(indikator.*(perubahan|berubah|bergerak).*(terbesar|paling besar|signifikan)|(perubahan|berubah).*(terbesar|paling besar).*indikator)/i.test(
      q
    )
  ) {
    return buildLargestChangeIndicatorResponse(matchedProvs[0]!);
  }

  // 2d. Specific Top-N kabupaten/kota OR Top-N provinsi rankings, threshold filters, causal-why & direction-aware trend change
  if (
    /\b(kabupaten|kota)\b/i.test(q) &&
    /\b(paling\s+(?:turun|naik|menurun|meningkat)|(?:penurunan|peningkatan|kenaikan)\s+(?:terbesar|tertinggi))\b/i.test(
      q
    ) &&
    matchedProvs.length === 0
  ) {
    return {
      status: "out_of_scope",
      capability: null,
      mode: "scope_refusal",
      summary:
        "Ranking perubahan antarperiode (delta 2021–2025) lintas seluruh 514 kabupaten/kota belum tersedia pada mesin ranking utama. Saat ini mesin ranking mendukung ranking perubahan antarprovinsi (2021–2025), ranking snapshot 514 kabupaten/kota tahun 2025, serta tren individual per kabupaten/kota.",
      keyFindings: [],
      evidence: [],
      provenance: buildNationalProvenance([
        "Menolak substitusi agregat nasional atau ranking provinsi untuk permintaan perubahan kabupaten/kota.",
      ]),
      followUpSuggestions: [
        "Provinsi mana yang kemiskinannya paling turun sejak 2021?",
        "Tren kemiskinan Surabaya",
      ],
    };
  }

  const regencyRankMatch = q.match(
    /(?:top\s*)?(\d+)?\s*(kabupaten\/kota|kab\/kota|kabupaten|kota)\b.*?(tertinggi|terendah|terbaik|terburuk|termiskin|\bmiskin\b)/i
  );
  if (regencyRankMatch && !/(lampung)/i.test(q)) {
    const requestedYr = detectedYears[0] ?? carriedYear ?? 2025;
    if (requestedYr !== 2025) {
      return {
        status: "out_of_scope",
        capability: null,
        mode: "scope_refusal",
        summary: `Ranking tingkat kabupaten/kota nasional pada asisten utama saat ini hanya tersedia untuk snapshot tahun 2025 (bukan ${requestedYr}). ARUNIKA tidak menggunakan angka 2025 untuk menjawab pertanyaan tahun ${requestedYr}. Untuk menelusuri data historis ${requestedYr} per provinsi, buka halaman Peta & Data Kabupaten/Kota (/peta-interaktif/).`,
        keyFindings: [],
        evidence: [],
        provenance: buildNationalProvenance([
          `Guard tahun historis mencegah substitusi snapshot 2025 pada ranking kab/kota tahun ${requestedYr}.`,
        ]),
        followUpSuggestions: [
          "10 kabupaten termiskin di Indonesia tahun 2025?",
          `5 provinsi termiskin tahun ${requestedYr}?`,
        ],
      };
    }
    const rawLevel = regencyRankMatch[2]!.toLowerCase();
    const level: "kabupaten" | "kota" | "kabupaten_kota" =
      rawLevel === "kabupaten" ? "kabupaten" : rawLevel === "kota" ? "kota" : "kabupaten_kota";
    const n = regencyRankMatch[1] ? Number(regencyRankMatch[1]) : 5;
    const indId: IndicatorId = effectiveIndicators[0] ?? "kemiskinan";
    const sortOrder: "highest" | "lowest" =
      /\bterendah\b/i.test(q) ||
      (/\bterbaik\b/i.test(q) && indId === "kemiskinan") ||
      (/\bterburuk\b/i.test(q) && indId !== "kemiskinan")
        ? "lowest"
        : "highest";
    const explicitAssumption =
      /pendidikan/i.test(q) && !/\brls\b|rata-rata lama sekolah/i.test(q)
        ? "Catatan asumsi: istilah 'pendidikan' pada data ARUNIKA merujuk ke Rata-rata Lama Sekolah (RLS Metode Baru, usia 25+)."
        : undefined;
    const provinceFilter = matchedProvs.length === 1 ? matchedProvs[0] : undefined;
    return buildTopNRegencyRankingResponse(
      indId,
      n,
      level,
      sortOrder,
      explicitAssumption,
      provinceFilter
    );
  }

  const provRankMatch = q.match(
    /(?:top\s*)?(\d+)\s+provinsi\b.*?(tertinggi|terendah|terbaik|terburuk|termiskin|\bmiskin\b)/i
  );
  if (provRankMatch && !/(di\s+bawah|di\s+atas|kurang\s+dari|lebih\s+dari)/i.test(q)) {
    const n = Number(provRankMatch[1]);
    const indId: IndicatorId = effectiveIndicators[0] ?? "kemiskinan";
    const sortOrder: "highest" | "lowest" =
      /\bterendah\b/i.test(q) ||
      (/\bterbaik\b/i.test(q) && indId === "kemiskinan") ||
      (/\bterburuk\b/i.test(q) && indId !== "kemiskinan")
        ? "lowest"
        : "highest";
    const validYr = detectedYears.find(isNationalMapYear) ?? carriedYear ?? 2025;
    const explicitAssumption =
      /pendidikan/i.test(q) && !/\brls\b|rata-rata lama sekolah/i.test(q)
        ? "Catatan asumsi: istilah 'pendidikan' pada data ARUNIKA merujuk ke Rata-rata Lama Sekolah (RLS Metode Baru, usia 25+)."
        : undefined;
    return buildTopNProvinceRankingResponse(indId, n, sortOrder, validYr, explicitAssumption);
  }

  const topPoorestMatch = q.match(
    /(?:top\s*)?(\d+)\s+provinsi\s+(?:paling\s+)?(termiskin|miskin|kemiskinan\s+tertinggi)/i
  );
  if (topPoorestMatch) {
    const n = Number(topPoorestMatch[1]);
    const validYr = detectedYears.find(isNationalMapYear) ?? carriedYear ?? 2025;
    return buildTopNPoorestResponse(n, validYr);
  }

  const thresholdMatch = q.match(
    /(di\s+bawah|kurang\s+dari|<=|>=|<|>|di\s+atas|lebih\s+dari)\s*(\d+(?:[.,]\d+)?)\s*(%|persen|tahun)?/i
  );
  const isInlineEquationNoise =
    thresholdMatch !== null &&
    (thresholdMatch[1] === "<" || thresholdMatch[1] === ">" || thresholdMatch[1] === "<=" || thresholdMatch[1] === ">=") &&
    /\b[a-z]\s*=\s*\d+(?:[.,]\d+)?\s*(?:<=|>=|<|>)\s*\d+/i.test(q);
  if (
    thresholdMatch &&
    !isInlineEquationNoise &&
    (effectiveIndicators.length > 0 || /kemiskinan|miskin|rls|uhh/i.test(q)) &&
    (mentionsIndonesia || includesWord(q, "provinsi") || !isLampungRegencyQuery(q))
  ) {
    const rawOp = thresholdMatch[1]!.toLowerCase().replace(/\s+/g, " ");
    const op: "<" | "<=" | ">" | ">=" =
      rawOp === "di bawah" || rawOp === "kurang dari" || rawOp === "<"
        ? "<"
        : rawOp === "<="
          ? "<="
          : rawOp === "di atas" || rawOp === "lebih dari" || rawOp === ">"
            ? ">"
            : ">=";
    const threshold = Number(thresholdMatch[2]!.replace(",", "."));
    const validYr = detectedYears.find(isNationalMapYear) ?? carriedYear ?? 2025;
    const indId = effectiveIndicators[0] ?? "kemiskinan";
    if (Number.isFinite(threshold) && threshold >= 0) {
      return buildThresholdFilterResponse(indId, op, threshold, validYr);
    }
  }

  if (
    /provinsi/i.test(q) &&
    /(tidak\s+(?:turun|menurun)|penurunan|turun|menurun|peningkatan|meningkat|kenaikan|naik|membaik|perubahan|berubah)/i.test(q) &&
    /(terbesar|tertinggi|terkecil|terendah|paling\s+(?:besar|tinggi|cepat|signifikan|turun|naik|menurun|meningkat)|mana|tidak\s+(?:turun|menurun))/i.test(q) &&
    /(pendidikan|rls|sekolah|kemiskinan|miskin|uhh|kesehatan|harapan hidup)/i.test(q) &&
    !/seluruh\s+provinsi\s+mengalami\s+penurunan/i.test(q) &&
    !/rata-rata\s+nasional|agregat\s+indonesia/i.test(q) &&
    matchedProvs.length === 0
  ) {
    const indId: IndicatorId =
      effectiveIndicators[0] ??
      (/pendidikan|sekolah|rls/i.test(q)
        ? "rls"
        : /kesehatan|harapan hidup|uhh/i.test(q)
          ? "uhh"
          : "kemiskinan");
    const explicitAssumption =
      /pendidikan/i.test(q) && !/\brls\b|rata-rata lama sekolah/i.test(q)
        ? "Catatan asumsi: istilah 'pendidikan' pada data ARUNIKA merujuk ke Rata-rata Lama Sekolah (RLS Metode Baru, usia 25+)."
        : undefined;
    const startYr = detectedYears.find(isNationalMapYear) ?? 2021;
    const endYr = detectedYears.filter(isNationalMapYear).slice(-1)[0] ?? 2025;
    const direction: "increase" | "decrease" | "not_decrease" | "improve" = /tidak\s+(?:turun|menurun)/i.test(q)
      ? "not_decrease"
      : /(penurunan|turun|menurun)/i.test(q)
        ? "decrease"
        : /(peningkatan|meningkat|kenaikan|naik)/i.test(q)
          ? "increase"
          : "improve";
    return buildLargestProvinceChangeResponse(
      indId,
      (startYr === endYr ? 2021 : Math.min(startYr, endYr)) as NationalMapYear,
      (startYr === endYr ? 2025 : Math.max(startYr, endYr)) as NationalMapYear,
      explicitAssumption,
      direction
    );
  }

  // Causal-why question refusal (P0-E: never return ranking/comparison as a causal answer)
  if (
    matchedProvs.length === 1 &&
    /(kenapa|mengapa|apa penyebab|faktor penyebab|\bsebab\b)/i.test(q) &&
    /(miskin|kemiskinan|rls|pendidikan|uhh|kesehatan|rendah|tinggi|buruk|tertinggal)/i.test(q) &&
    !/(tidak memiliki|belum punya|tidak punya|memiliki data|punya data|tidak ada|kosong|null|hilang|belum tersedia|beda|berbeda|pemekaran|dob)/i.test(q)
  ) {
    const validYr = detectedYears.find(isNationalMapYear) ?? carriedYear ?? 2025;
    return buildCausalWhyRefusalResponse(
      matchedProvs[0]!,
      effectiveIndicators[0] ?? "kemiskinan",
      validYr
    );
  }

  // Decide if this query is national in scope
  const hasNonLampungProvince = matchedProvs.some((p) => p.bps_code !== "18");
  const isLampungProvinceQuery =
    matchedProvs.length === 1 &&
    matchedProvs[0]!.bps_code === "18" &&
    !/(kabupaten|kota|kab\.|regency)/i.test(q);
  const isLampungProvinceTrend =
    isLampungProvinceQuery &&
    (isTrendQuery || detectedYears.length >= 2) &&
    (indicators.length > 0 || detectedYears.length >= 2);
  const isLampungFullProfile =
    isLampungProvinceQuery &&
    /(analisis|profil|gambaran|evaluasi|ringkas|tiga indikator|3 indikator)/i.test(q) &&
    indicators.length === 0;
  const isNationalScope =
    mentionsIndonesia ||
    hasNonLampungProvince ||
    mentionsProvinceGeneric ||
    matchedIsland !== null ||
    isLampungProvinceQuery ||
    isLampungProvinceTrend ||
    isLampungFullProfile ||
    (isTrendQuery && effectiveIndicators.length > 0 && matchedProvs.length === 0) ||
    ((carriedYear !== null || (history.length > 0 && detectedYears.length > 0 && ctxState.lastIndicator !== null)) && effectiveIndicators.length > 0) ||
    (matchedProvs.length === 1 && matchedProvs[0]!.bps_code === "18" && /indonesia|nasional|pulau/i.test(q));

  if (!isNationalScope) {
    return null;
  }

  // 3. Guard strictly against truly unavailable years (< 2021 or > 2025)
  const unsupportedYears = detectedYears.filter((y) => !isNationalMapYear(y));
  if (unsupportedYears.length > 0 && !/(lampung.*kabupaten|kabupaten.*lampung)/i.test(q)) {
    return buildUnsupportedNationalYearResponse(unsupportedYears);
  }

  const validYears = detectedYears.filter(isNationalMapYear);

  // 3b. Missing DOB Papua explanation for 2021–2023 (or asked without year)
  if (matchedProvs.length === 1 && PAPUA_DOB_BPS_CODES.has(matchedProvs[0]!.bps_code)) {
    const dobYear = validYears.find((y) => y <= 2023);
    if (dobYear !== undefined || isMissingDataWhyQuery) {
      return buildPapuaDobMissingResponse(
        matchedProvs[0]!,
        dobYear ?? 2022,
        indicators[0] ?? "kemiskinan"
      );
    }
  }

  // 3c. Cross-year trend queries (e.g. 2021–2025) or mother-province pre/post expansion
  if (
    isTrendQuery ||
    validYears.length >= 2 ||
    (matchedProvs.length === 1 &&
      PAPUA_MOTHER_BPS_CODES.has(matchedProvs[0]!.bps_code) &&
      /pemekaran|sebelum|sesudah/i.test(q))
  ) {
    if (matchedProvs.length === 1 && validYears.length >= 2 && indicators.length === 0) {
      return buildProvinceCrossYearOverviewResponse(
        matchedProvs[0]!,
        validYears[0]!,
        validYears[validYears.length - 1]!
      );
    }
    const indId = indicators[0] ?? "kemiskinan";
    if (matchedProvs.length === 1) {
      return buildProvinceTrendResponse(matchedProvs[0]!, indId);
    }
    return buildNationalTrendResponse(indId);
  }

  // Resolve active single year (explicit year -> carried multi-turn year -> default 2025)
  const activeYear: NationalMapYear = validYears[0] ?? carriedYear ?? 2025;

  // 3d. Historical single-year routing (2021–2024)
  if (activeYear < 2025) {
    if (matchedProvs.length >= 2) {
      return buildHistoricalMultiProvinceResponse(activeYear, matchedProvs, effectiveIndicators);
    }
    if (matchedProvs.length === 1) {
      return buildHistoricalSingleProvinceResponse(activeYear, matchedProvs[0]!, effectiveIndicators);
    }
    return buildHistoricalRankingResponse(activeYear, effectiveIndicators[0] ?? "kemiskinan");
  }

  // 4. Multi-province comparison (2025 baseline)
  if (matchedProvs.length >= 2) {
    return buildMultiProvinceComparisonResponse(matchedProvs, indicators);
  }

  // 5. Single province compared against same-island peers (e.g. "posisi Lampung dibanding provinsi lain di pulaunya")
  if (
    matchedProvs.length === 1 &&
    /(di pulau|satu pulau|se-pulau|pulaunya|kelompok pulau)/i.test(q)
  ) {
    return buildProvinceSameIslandResponse(matchedProvs[0]!, indicators);
  }

  // 6. Single province vs Indonesia BPS benchmark
  if (matchedProvs.length === 1) {
    return buildProvinceVsIndonesiaResponse(matchedProvs[0]!, indicators);
  }

  // 7. Specific island-group query (or 2+ island-group comparison, e.g. "Sumatera dan Jawa")
  if (matchedIslands.length >= 2) {
    return buildIslandGroupComparisonResponse(matchedIslands, indicators[0] ?? "kemiskinan");
  }
  if (matchedIsland !== null) {
    return buildSpecificIslandResponse(matchedIsland, indicators[0] ?? "kemiskinan");
  }

  // 8. Cross-indicator descriptive correlation (national n=38)
  if (/(hubungan|korelasi|asosiasi|keterkaitan)/i.test(q) && indicators.length >= 2) {
    return buildCorrelationResponse(indicators[0]!, indicators[1]!);
  }

  // 9. Island group distribution (all 7 groups)
  if (/kelompok pulau|antar\s*pulau|distribusi.*pulau/i.test(q)) {
    return buildIslandDistributionResponse(indicators[0] ?? "kemiskinan");
  }

  // 10. Default national ranking / extremes / overview
  return buildNationalRankingResponse(indicators[0] ?? "kemiskinan");
}
