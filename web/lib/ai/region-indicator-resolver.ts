/**
 * ARUNIKA — Shared Region & Indicator Resolver (Tahap 1).
 *
 * Single source of truth for identifying Indonesian regions (38 provinces +
 * 514 kabupaten/kota), verified common aliases, supported BPS indicators
 * (Kemiskinan, RLS, UHH), requested years, and Papua DOB historical lineage.
 *
 * Runtime-agnostic: pure TypeScript importing compact derived catalog JSON
 * (`web/lib/data/generated/region-catalog.generated.json`) with zero `node:fs`
 * dependencies, so browser, Next.js SSG, Vitest, and Cloudflare Pages Functions
 * (`/api/ai`) all execute the exact same resolver logic.
 *
 * Strict guarantees:
 * - Never defaults to Lampung when a region is missing, unknown, or ambiguous.
 * - Never substitutes an unsupported indicator (e.g., pengangguran) with poverty.
 * - Never silently coerces an unavailable year (e.g., 2019) to 2025.
 * - Never treats Papua DOB null observations (2021–2023) as zero.
 */

import catalogRaw from "@/lib/data/generated/region-catalog.generated.json";
import type { IndicatorId } from "@/types/data.types";

export type RegionEntityKind = "province" | "regency" | "city";

export type ResolverStatus =
  | "resolved"
  | "ambiguous"
  | "not_found"
  | "unsupported_indicator"
  | "unknown_indicator"
  | "missing_year"
  | "unavailable_data"
  | "needs_clarification";

export interface ResolvedRegion {
  readonly bpsCode: string;
  readonly officialName: string;
  readonly kind: RegionEntityKind;
  readonly parentProvinceBpsCode: string | null;
  readonly parentProvinceName: string | null;
  readonly isPapuaDob: boolean;
  readonly isPapuaRegion: boolean;
  readonly reparented: boolean;
  readonly historicalParentBpsCode: string | null;
  readonly matchedAlias: string;
}

export interface ResolvedIndicator {
  readonly id: IndicatorId;
  readonly label: string;
  readonly matchedTerm: string;
  readonly explicitAssumption: string | null;
}

export type UnavailableDataReason =
  | "unsupported_year"
  | "papua_dob_null"
  | "reparented_parent_source";

export interface ResolveOptions {
  /** Optional explicit context year when the UI already pins a valid year. */
  readonly defaultYear?: number;
  /** Optional explicit province BPS code scope (e.g., active province tab). */
  readonly scopedProvinceBpsCode?: string;
}

export type ResolverResult =
  | {
      readonly status: "resolved";
      readonly region: ResolvedRegion;
      readonly indicator: ResolvedIndicator;
      readonly year: number;
      readonly availability: "direct_available" | "reparented_historical";
    }
  | {
      readonly status: "ambiguous";
      readonly rawQuery: string;
      readonly matchedTerm: string;
      readonly candidates: readonly ResolvedRegion[];
      readonly indicator: ResolvedIndicator | null;
      readonly year: number | null;
    }
  | {
      readonly status: "not_found";
      readonly rawQuery: string;
      readonly unmatchedTerm: string | null;
      readonly indicator: ResolvedIndicator | null;
      readonly year: number | null;
    }
  | {
      readonly status: "unsupported_indicator";
      readonly rawQuery: string;
      readonly unsupportedTerm: string;
      readonly region: ResolvedRegion | null;
      readonly year: number | null;
    }
  | {
      readonly status: "unknown_indicator";
      readonly rawQuery: string;
      readonly region: ResolvedRegion;
      readonly year: number | null;
    }
  | {
      readonly status: "missing_year";
      readonly rawQuery: string;
      readonly region: ResolvedRegion;
      readonly indicator: ResolvedIndicator;
      readonly availableYears: readonly number[];
    }
  | {
      readonly status: "unavailable_data";
      readonly rawQuery: string;
      readonly reason: UnavailableDataReason;
      readonly region: ResolvedRegion;
      readonly indicator: ResolvedIndicator | null;
      readonly requestedYear: number;
      readonly availableYears: readonly number[];
    }
  | {
      readonly status: "needs_clarification";
      readonly rawQuery: string;
      readonly reason: "missing_region" | "missing_region_and_indicator";
      readonly indicator: ResolvedIndicator | null;
      readonly year: number | null;
    };

interface CatalogProvince {
  readonly bpsCode: string;
  readonly name: string;
  readonly kemendagriCode: string;
  readonly isPapuaRegion: boolean;
  readonly isPapuaDob: boolean;
  readonly regencyCount: number;
}

interface CatalogRegency {
  readonly bpsCode: string;
  readonly name: string;
  readonly type: "kabupaten" | "kota";
  readonly parentProvinceBpsCode: string;
  readonly parentProvinceName: string;
  readonly historicalParentBpsCode: string;
  readonly reparented: boolean;
  readonly isPapuaDob: boolean;
}

interface RegionCatalog {
  readonly years: readonly number[];
  readonly provinces: readonly CatalogProvince[];
  readonly regencies: readonly CatalogRegency[];
}

const CATALOG = catalogRaw as RegionCatalog;
const AVAILABLE_YEARS: readonly number[] = CATALOG.years;
const AVAILABLE_YEAR_SET = new Set<number>(AVAILABLE_YEARS);
const PAPUA_DOB_PROVINCE_CODES = new Set<string>(
  CATALOG.provinces.filter((p) => p.isPapuaDob).map((p) => p.bpsCode)
);

const PROVINCE_BY_CODE = new Map<string, CatalogProvince>(
  CATALOG.provinces.map((p) => [p.bpsCode, p])
);
const REGENCY_BY_CODE = new Map<string, CatalogRegency>(
  CATALOG.regencies.map((r) => [r.bpsCode, r])
);

const INDICATOR_LABELS: Readonly<Record<IndicatorId, string>> = {
  kemiskinan: "Kemiskinan (Persentase Penduduk Miskin)",
  rls: "Rata-rata Lama Sekolah (RLS Metode Baru)",
  uhh: "Umur Harapan Hidup (UHH LF SP2020)",
};

/** Verified common aliases mapped strictly to official BPS codes from repository data. */
const VERIFIED_ALIASES: readonly { readonly alias: string; readonly bpsCode: string }[] = [
  // Multi-word provinces (matched longest-first)
  { alias: "papua barat daya", bpsCode: "92" },
  { alias: "papua pegunungan", bpsCode: "97" },
  { alias: "papua selatan", bpsCode: "95" },
  { alias: "papua tengah", bpsCode: "96" },
  { alias: "papua barat", bpsCode: "91" },
  { alias: "kepulauan bangka belitung", bpsCode: "19" },
  { alias: "bangka belitung", bpsCode: "19" },
  { alias: "kepulauan riau", bpsCode: "21" },
  { alias: "daerah istimewa yogyakarta", bpsCode: "34" },
  { alias: "di yogyakarta", bpsCode: "34" },
  { alias: "dki jakarta", bpsCode: "31" },
  { alias: "sumatera utara", bpsCode: "12" },
  { alias: "sumatera barat", bpsCode: "13" },
  { alias: "sumatera selatan", bpsCode: "16" },
  { alias: "jawa barat", bpsCode: "32" },
  { alias: "jawa tengah", bpsCode: "33" },
  { alias: "jawa timur", bpsCode: "35" },
  { alias: "nusa tenggara barat", bpsCode: "52" },
  { alias: "nusa tenggara timur", bpsCode: "53" },
  { alias: "kalimantan barat", bpsCode: "61" },
  { alias: "kalimantan tengah", bpsCode: "62" },
  { alias: "kalimantan selatan", bpsCode: "63" },
  { alias: "kalimantan timur", bpsCode: "64" },
  { alias: "kalimantan utara", bpsCode: "65" },
  { alias: "sulawesi utara", bpsCode: "71" },
  { alias: "sulawesi tengah", bpsCode: "72" },
  { alias: "sulawesi selatan", bpsCode: "73" },
  { alias: "sulawesi tenggara", bpsCode: "74" },
  { alias: "sulawesi barat", bpsCode: "76" },
  { alias: "maluku utara", bpsCode: "82" },
  // Explicit city aliases before bare province aliases
  { alias: "kota jogja", bpsCode: "3471" },
  { alias: "kota yogyakarta", bpsCode: "3471" },
  { alias: "sby", bpsCode: "3578" },
  // Unambiguous province abbreviations (consistent with national-query-engine.ts)
  { alias: "babel", bpsCode: "19" },
  { alias: "kepri", bpsCode: "21" },
  { alias: "jogja", bpsCode: "34" },
  { alias: "yogyakarta", bpsCode: "34" },
  { alias: "diy", bpsCode: "34" },
  { alias: "jakarta", bpsCode: "31" },
  { alias: "jkt", bpsCode: "31" },
  { alias: "dki", bpsCode: "31" },
  { alias: "sumut", bpsCode: "12" },
  { alias: "sumbar", bpsCode: "13" },
  { alias: "sumsel", bpsCode: "16" },
  { alias: "jabar", bpsCode: "32" },
  { alias: "jateng", bpsCode: "33" },
  { alias: "jatim", bpsCode: "35" },
  { alias: "ntb", bpsCode: "52" },
  { alias: "ntt", bpsCode: "53" },
  { alias: "kalbar", bpsCode: "61" },
  { alias: "kalteng", bpsCode: "62" },
  { alias: "kalsel", bpsCode: "63" },
  { alias: "kaltim", bpsCode: "64" },
  { alias: "kaltara", bpsCode: "65" },
  { alias: "sulut", bpsCode: "71" },
  { alias: "sulteng", bpsCode: "72" },
  { alias: "sulsel", bpsCode: "73" },
  { alias: "sultra", bpsCode: "74" },
  { alias: "sulbar", bpsCode: "76" },
  { alias: "malut", bpsCode: "82" },
  { alias: "banten", bpsCode: "36" },
];

const UNSUPPORTED_INDICATOR_TERMS: readonly string[] = [
  "tingkat pengangguran",
  "pengangguran",
  "tpt",
  "inflasi",
  "ihk",
  "pdrb per kapita",
  "pdrb",
  "pdb",
  "gdp",
  "pertumbuhan ekonomi",
  "stunting",
  "gizi buruk",
  "indeks pembangunan manusia",
  "ipm",
  "hdi",
  "rasio gini",
  "gini ratio",
  "indeks gini",
  "kriminalitas",
  "suku bunga",
  "kurs rupiah",
  "apbd",
  "belanja daerah",
  "pendapatan asli daerah",
  "indeks inovasi teknologi",
  "indeks inovasi",
  "inovasi teknologi",
  "indeks kebahagiaan",
  "kebahagiaan",
  "kualitas udara",
  "literasi digital",
  "umk",
  "umr",
  "ump",
  "upah minimum",
  "harapan lama sekolah",
  "hls",
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.,;:!?()[\]{}"']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsWholePhrase(text: string, phrase: string): boolean {
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(phrase)}([^a-z0-9]|$)`, "i");
  return re.test(text);
}

function toProvinceEntity(prov: CatalogProvince, matchedAlias: string): ResolvedRegion {
  return {
    bpsCode: prov.bpsCode,
    officialName: prov.name,
    kind: "province",
    parentProvinceBpsCode: null,
    parentProvinceName: null,
    isPapuaDob: prov.isPapuaDob,
    isPapuaRegion: prov.isPapuaRegion,
    reparented: false,
    historicalParentBpsCode: null,
    matchedAlias,
  };
}

function toRegencyEntity(reg: CatalogRegency, matchedAlias: string): ResolvedRegion {
  const parent = PROVINCE_BY_CODE.get(reg.parentProvinceBpsCode);
  return {
    bpsCode: reg.bpsCode,
    officialName: reg.name,
    kind: reg.type === "kota" ? "city" : "regency",
    parentProvinceBpsCode: reg.parentProvinceBpsCode,
    parentProvinceName: reg.parentProvinceName,
    isPapuaDob: reg.isPapuaDob,
    isPapuaRegion: Boolean(parent?.isPapuaRegion),
    reparented: reg.reparented,
    historicalParentBpsCode: reg.historicalParentBpsCode,
    matchedAlias,
  };
}

function buildBareRegencyIndex(): Map<string, CatalogRegency[]> {
  const map = new Map<string, CatalogRegency[]>();
  for (const reg of CATALOG.regencies) {
    const bare = reg.name
      .replace(/^(KAB\.?|KABUPATEN|KOTA(?:\s+ADM\.|\s+ADMINISTRASI)?)\s+/i, "")
      .trim()
      .toLowerCase();
    const list = map.get(bare) ?? [];
    list.push(reg);
    map.set(bare, list);
  }
  return map;
}

const BARE_REGENCY_INDEX = buildBareRegencyIndex();
const SORTED_BARE_NAMES = [...BARE_REGENCY_INDEX.keys()].sort((a, b) => b.length - a.length);
const SORTED_PROVINCE_NAMES = [...CATALOG.provinces]
  .map((p) => ({ name: p.name.toLowerCase(), prov: p }))
  .sort((a, b) => b.name.length - a.name.length);
const SORTED_ALIASES = [...VERIFIED_ALIASES].sort((a, b) => b.alias.length - a.alias.length);

function detectUnsupportedIndicator(q: string): string | null {
  for (const term of UNSUPPORTED_INDICATOR_TERMS) {
    if (containsWholePhrase(q, term)) return term;
  }
  return null;
}

function detectSupportedIndicator(q: string): ResolvedIndicator | null {
  if (/(kemiskinan|kemiskn|kmiskinan|miskin|miskn|poverty)/i.test(q)) {
    const match = q.match(/(kemiskinan|kemiskn|kmiskinan|miskin|miskn|poverty)/i);
    return {
      id: "kemiskinan",
      label: INDICATOR_LABELS.kemiskinan,
      matchedTerm: match?.[0] ?? "kemiskinan",
      explicitAssumption: null,
    };
  }
  if (/\brls\b|rata[\s-]+rata\s+lama\s+sekolah|lama\s+sekolah/i.test(q)) {
    const match = q.match(/\brls\b|rata[\s-]+rata\s+lama\s+sekolah|lama\s+sekolah/i);
    return {
      id: "rls",
      label: INDICATOR_LABELS.rls,
      matchedTerm: match?.[0] ?? "rls",
      explicitAssumption: null,
    };
  }
  if (/\b(?:pendidikan|penddik|pndidikan)\b/i.test(q)) {
    const match = q.match(/\b(?:pendidikan|penddik|pndidikan)\b/i);
    return {
      id: "rls",
      label: INDICATOR_LABELS.rls,
      matchedTerm: match?.[0] ?? "pendidikan",
      explicitAssumption:
        "Istilah 'pendidikan' dipetakan secara eksplisit ke indikator Rata-rata Lama Sekolah (RLS Metode Baru, usia 25+).",
    };
  }
  if (/\buhh\b|umur\s+harapan\s+hidup|harapan\s+hidup|\bahh\b/i.test(q)) {
    const match = q.match(/\buhh\b|umur\s+harapan\s+hidup|harapan\s+hidup|\bahh\b/i);
    return {
      id: "uhh",
      label: INDICATOR_LABELS.uhh,
      matchedTerm: match?.[0] ?? "uhh",
      explicitAssumption: null,
    };
  }
  if (/\b(?:kesehatan|keshatan|kshatan)\b/i.test(q)) {
    const match = q.match(/\b(?:kesehatan|keshatan|kshatan)\b/i);
    return {
      id: "uhh",
      label: INDICATOR_LABELS.uhh,
      matchedTerm: match?.[0] ?? "kesehatan",
      explicitAssumption:
        "Istilah 'kesehatan' dipetakan secara eksplisit ke indikator Umur Harapan Hidup (UHH LF SP2020).",
    };
  }
  return null;
}

function detectYears(q: string): number[] {
  const matches = q.match(/\b(199\d|20[0-3]\d)\b/g);
  if (!matches) return [];
  return [...new Set(matches.map(Number))];
}

const NON_PLACE_WORDS = new Set<string>([
  "apa",
  "mana",
  "siapa",
  "berapa",
  "bagaimana",
  "kenapa",
  "mengapa",
  "kapan",
  "yang",
  "yg",
  "di",
  "ke",
  "dari",
  "pada",
  "dalam",
  "dan",
  "atau",
  "dengan",
  "dgn",
  "tanpa",
  "untuk",
  "oleh",
  "sebagai",
  "secara",
  "karena",
  "jika",
  "kalau",
  "bila",
  "apakah",
  "adalah",
  "merupakan",
  "ini",
  "itu",
  "tersebut",
  "lain",
  "lainnya",
  "seluruh",
  "semua",
  "tiap",
  "setiap",
  "masing",
  "beberapa",
  "banyak",
  "sedikit",
  "paling",
  "lebih",
  "kurang",
  "sangat",
  "cukup",
  "juga",
  "pun",
  "tidak",
  "bukan",
  "belum",
  "sudah",
  "telah",
  "akan",
  "bisa",
  "dapat",
  "harus",
  "perlu",
  "mau",
  "ingin",
  "ada",
  "tertinggi",
  "terendah",
  "termiskin",
  "terbaik",
  "terburuk",
  "tertingginya",
  "terendahnya",
  "termiskinnya",
  "terbaiknya",
  "terburuknya",
  "terbesarnya",
  "terkecilnya",
  "termaju",
  "maju",
  "terkaya",
  "terbesar",
  "terkecil",
  "mengalami",
  "memiliki",
  "mempunyai",
  "mencatat",
  "menunjukkan",
  "mencapai",
  "turun",
  "naik",
  "menurun",
  "meningkat",
  "penurunan",
  "peningkatan",
  "perbandingan",
  "dibanding",
  "dibandingkan",
  "berbeda",
  "beda",
  "sama",
  "setara",
  "resmi",
  "sederhana",
  "rerata",
  "sebanding",
  "nasional",
  "indonesia",
  "se",
  "induk",
  "baru",
  "lama",
  "dob",
  "pemekaran",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "tahun",
  "data",
  "angka",
  "nilai",
  "rata",
  "persen",
  "bawah",
  "atas",
  "provinsi",
  "kabupaten",
  "kab",
  "kota",
  "daerah",
  "wilayah",
]);

function extractExplicitUnknownCue(q: string): string | null {
  const match = q.match(/\b(kota|kabupaten|kab|provinsi)\s+([a-z]+(?:\s+[a-z]+)?)/i);
  if (!match?.[1] || !match[2]) return null;
  const words = match[2].toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  // Reject if the first word after kota/kabupaten/provinsi is a common Indonesian grammar/analytical word
  if (NON_PLACE_WORDS.has(words[0]!)) return null;
  // Reject if all words are non-place words or years
  const validPlaceWords = words.filter((w) => !NON_PLACE_WORDS.has(w) && !/^(19|20)\d{2}$/.test(w));
  if (validPlaceWords.length === 0) return null;
  return `${match[1]} ${validPlaceWords.join(" ")}`.trim();
}

function extractBareUnknownAfterIndicator(q: string): string | null {
  const extraNonPlace = new Set([
    "tahun", "persen", "berapa", "mana", "yang", "dan", "atau", "dengan", "tanpa",
    "dari", "untuk", "pada", "dalam", "sejak", "hingga", "sampai", "antara",
    "indonesia", "nasional", "provinsi", "kabupaten", "kota", "daerah", "wilayah",
    "pulau", "sumatera", "jawa", "bali", "kalimantan", "sulawesi", "maluku", "papua",
    "tertinggi", "terendah", "terbesar", "terkecil", "termiskin", "terbaik", "terburuk",
    "rendah", "tinggi", "baik", "buruk", "besar", "kecil", "menurut", "antarwilayah",
    "antarprovinsi", "antardaerah", "lintas", "paling", "lebih", "kurang", "bawah", "atas",
    "sama", "beda", "berbeda", "naik", "turun", "meningkat", "menurun", "peningkatan",
    "penurunan", "kenaikan", "perubahan", "berubah", "tren", "rata", "median", "nilai",
    "angka", "data", "ranking", "peringkat", "daftar", "banding", "bandingkan",
    "prediksi", "proyeksi", "estimasi",
    "perbandingan", "saya", "kami", "kita", "anda", "tidak", "bukan", "belum", "sudah",
    "akan", "adalah", "yaitu", "memiliki", "punya", "mencapai", "sebesar", "sekitar",
    "seluruh", "semua", "masing", "setiap", "korelasi", "hubungan", "pengaruh",
    "sebaran", "distribusi", "statistik", "indikator", "metode", "sumber", "dong",
    "maret", "september", "januari", "desember", "periode", "seri", "historis",
    "bagaimana", "apakah", "mengapa", "kenapa", "siapa", "kapan", "dimana",
    "tolong", "coba", "mohon", "kalau", "jika", "bila", "saat", "ketika",
    "perkotaan", "perdesaan", "masyarakat", "penduduk", "rumah", "tangga", "warga",
  ]);
  const isValidUnknown = (w: string | undefined): string | null => {
    if (!w) return null;
    const candidate = w.toLowerCase();
    if (
      candidate.length < 4 ||
      NON_PLACE_WORDS.has(candidate) ||
      extraNonPlace.has(candidate) ||
      /^(19|20)\d{2}$/.test(candidate)
    ) {
      return null;
    }
    return candidate;
  };

  // Pattern 1: standalone "<opt-wh> <indicator> [di] <place> [tahun <yr>]"
  const p1 = q.match(
    /^\s*(?:(?:berapa|bagaimana|apa|cek|tampilkan|lihat)\s+)?(?:kemiskinan|rls|uhh)\s+(?:di\s+)?([a-z]{4,})(?:\s+(?:tahun\s+)?(?:19|20)\d{2})?[?.!\s]*$/i
  );
  const c1 = isValidUnknown(p1?.[1]);
  if (c1) return c1;

  // Pattern 2: "<indicator/pendidikan/kesehatan> (di|untuk) <place>" (e.g. "kemiskinan untuk Atlantis dong", "cek pendidikan di Gotham")
  const p2 = q.match(
    /\b(?:kemiskinan|miskin|rls|rata-rata\s+lama\s+sekolah|pendidikan|uhh|umur\s+harapan\s+hidup|kesehatan)\s+(?:di|untuk)\s+([a-z]{4,})\b/i
  );
  const c2 = isValidUnknown(p2?.[1]);
  if (c2) return c2;

  // Pattern 3: leading "<place> <indicator-nya>" (e.g. "Foo kemiskinannya berapa?")
  const p3 = q.match(
    /^\s*([a-z]{4,})\s+(?:kemiskinan(?:nya)?|pendidikan(?:nya)?|kesehatan(?:nya)?|rls(?:nya)?|uhh(?:nya)?)\b/i
  );
  const c3 = isValidUnknown(p3?.[1]);
  if (c3) return c3;

  // Pattern 4: general grammatical "di <place>" combined with a statistical indicator word
  // (catches natural-language phrasings like "di <place> orang miskinnya banyak gak?" with zero blocklists)
  if (/\b(?:kemiskinan(?:nya)?|miskin(?:nya)?|rls(?:nya)?|uhh(?:nya)?|pendidikan(?:nya)?|harapan\s+hidup(?:nya)?|kesehatan(?:nya)?)\b/i.test(q)) {
    const p4 = q.match(/\bdi\s+([a-z]{4,})\b/i);
    const c4 = isValidUnknown(p4?.[1]);
    if (c4) return c4;
  }

  return null;
}

type RegionDetection =
  | { readonly kind: "resolved"; readonly region: ResolvedRegion }
  | { readonly kind: "ambiguous"; readonly matchedTerm: string; readonly candidates: readonly ResolvedRegion[] }
  | { readonly kind: "not_found"; readonly unmatchedTerm: string }
  | { readonly kind: "none" };

function resolveByPrefixKind(
  q: string,
  scopedProvinceBpsCode?: string
): RegionDetection | null {
  // Check explicit "kota <name>" or "kabupaten/kab <name>" longest-first
  for (const bare of SORTED_BARE_NAMES) {
    if (bare.length < 3) continue;
    const cityRe = new RegExp(`(^|[^a-z0-9])kota(?:\\s+adm|\\s+administrasi)?\\s+${escapeRegex(bare)}([^a-z0-9]|$)`, "i");
    const regRe = new RegExp(`(^|[^a-z0-9])(?:kabupaten|kab)\\s+${escapeRegex(bare)}([^a-z0-9]|$)`, "i");

    const matches = BARE_REGENCY_INDEX.get(bare) ?? [];
    const scoped = scopedProvinceBpsCode
      ? matches.filter((m) => m.parentProvinceBpsCode === scopedProvinceBpsCode)
      : matches;
    const pool = scoped.length > 0 ? scoped : matches;

    if (cityRe.test(q)) {
      const cities = pool.filter((m) => m.type === "kota");
      if (cities.length === 1) {
        return { kind: "resolved", region: toRegencyEntity(cities[0]!, `kota ${bare}`) };
      }
      if (cities.length > 1) {
        return {
          kind: "ambiguous",
          matchedTerm: `kota ${bare}`,
          candidates: cities.map((c) => toRegencyEntity(c, `kota ${bare}`)),
        };
      }
      return { kind: "not_found", unmatchedTerm: `kota ${bare}` };
    }

    if (regRe.test(q)) {
      const regs = pool.filter((m) => m.type === "kabupaten");
      if (regs.length === 1) {
        return { kind: "resolved", region: toRegencyEntity(regs[0]!, `kabupaten ${bare}`) };
      }
      if (regs.length > 1) {
        return {
          kind: "ambiguous",
          matchedTerm: `kabupaten ${bare}`,
          candidates: regs.map((r) => toRegencyEntity(r, `kabupaten ${bare}`)),
        };
      }
      return { kind: "not_found", unmatchedTerm: `kabupaten ${bare}` };
    }
  }
  return null;
}

function extractUnknownRegionInCompoundQuery(q: string): string | null {
  const compoundNonPlace = new Set([
    "tahun", "persen", "berapa", "mana", "yang", "dan", "atau", "dengan", "tanpa",
    "dari", "untuk", "pada", "dalam", "sejak", "hingga", "sampai", "antara",
    "indonesia", "nasional", "provinsi", "kabupaten", "kab", "kota", "daerah", "wilayah",
    "pulau", "sumatera", "jawa", "bali", "kalimantan", "sulawesi", "maluku", "papua",
    "tertinggi", "terendah", "terbesar", "terkecil", "termiskin", "terbaik", "terburuk",
    "rendah", "tinggi", "baik", "buruk", "besar", "kecil", "menurut", "antarwilayah",
    "antarprovinsi", "antardaerah", "lintas", "paling", "lebih", "kurang", "bawah", "atas",
    "sama", "beda", "berbeda", "naik", "turun", "meningkat", "menurun", "peningkatan",
    "penurunan", "kenaikan", "perubahan", "berubah", "tren", "rata", "median", "nilai",
    "angka", "data", "ranking", "peringkat", "daftar", "banding", "bandingkan",
    "prediksi", "proyeksi", "estimasi", "perbandingan", "selisih", "gap",
    "saya", "kami", "kita", "anda", "tidak", "bukan", "belum", "sudah",
    "akan", "adalah", "yaitu", "memiliki", "punya", "mencapai", "sebesar", "sekitar",
    "seluruh", "semua", "masing", "setiap", "korelasi", "hubungan", "pengaruh",
    "sebaran", "distribusi", "statistik", "indikator", "metode", "sumber", "dong",
    "maret", "september", "januari", "desember", "periode", "seri", "historis",
    "bagaimana", "apakah", "mengapa", "kenapa", "siapa", "kapan", "dimana",
    "tolong", "coba", "mohon", "kalau", "jika", "bila", "saat", "ketika",
    "kemiskinan", "miskin", "rls", "uhh", "pendidikan", "kesehatan", "sekolah", "hidup",
    "umur", "harapan", "lama", "penduduk", "masyarakat", "warga", "perkotaan", "perdesaan",
    "sebab", "akibat", "faktor", "alasan", "dampak", "cara", "solusi", "kebijakan",
    "fokus", "detail", "lengkap", "rinci", "ringkasan", "grafik", "peta", "tabel",
    "tingkat", "status", "kondisi", "posisi", "perkembangan", "pertumbuhan",
    "sekarang", "terbaru", "awal", "akhir", "sebelumnya", "terakhir", "lain", "lainnya",
    "sebelum", "sesudah", "setelah", "pemekaran", "ekspansi", "lalu", "berikut",
    "termiskinnya", "tertingginya", "terendahnya", "terbesarnya", "terkecilnya",
    "kesalahan", "outlier", "pencilan", "iqr", "valid", "invalid", "bps", "salah", "benar", "anomali", "error",
    "versus", "serta", "maupun", "seperti", "misalnya", "dibanding", "dibandingkan",
  ]);

  const isKnownPlacePhrase = (phrase: string): boolean => {
    const clean = phrase.trim().toLowerCase();
    if (!clean) return false;
    if (BARE_REGENCY_INDEX.has(clean)) return true;
    if (SORTED_PROVINCE_NAMES.some((p) => p.name === clean)) return true;
    if (SORTED_ALIASES.some((a) => a.alias === clean)) return true;
    // Allow trailing non-place word trimmed (e.g. "surabaya tahun" -> "surabaya")
    const parts = clean.split(/\s+/);
    if (parts.length > 1) {
      const first = parts[0]!;
      if (BARE_REGENCY_INDEX.has(first)) return true;
      if (SORTED_PROVINCE_NAMES.some((p) => p.name === first)) return true;
      if (SORTED_ALIASES.some((a) => a.alias === first)) return true;
      const firstTwo = parts.slice(0, 2).join(" ");
      if (BARE_REGENCY_INDEX.has(firstTwo)) return true;
      if (SORTED_PROVINCE_NAMES.some((p) => p.name === firstTwo)) return true;
      if (SORTED_ALIASES.some((a) => a.alias === firstTwo)) return true;
    }
    return false;
  };

  // 1. Scan ALL explicit prefixed region cues ("kota X", "kabupaten X", "kab X", "provinsi X")
  // Stop before delimiters or another region prefix so "Kota Metro dibandingkan Kabupaten Fiktif"
  // produces two separate matches instead of swallowing the second cue into match 1.
  const explicitCueRe =
    /\b(kota|kabupaten|kab|provinsi)\s+([a-z]+(?:\s+(?!(?:kota|kabupaten|kab|provinsi|dan|dengan|vs|versus|dibanding|dibandingkan|serta|maupun)\b)[a-z]+){0,2})\b/gi;
  for (const m of q.matchAll(explicitCueRe)) {
    const prefix = m[1]?.toLowerCase() ?? "";
    const rawWords = (m[2] ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const placeWords: string[] = [];
    for (const w of rawWords) {
      if (NON_PLACE_WORDS.has(w) || compoundNonPlace.has(w) || /^(19|20)\d{2}$/.test(w)) {
        break;
      }
      placeWords.push(w);
    }
    if (placeWords.length === 0) continue;
    const candidate = placeWords.join(" ");
    if (!isKnownPlacePhrase(candidate)) {
      return `${prefix} ${candidate}`;
    }
  }

  // 2. Scan comparison/conjunction targets ("bandingkan A dengan B", "A vs B", "A dan B")
  const hasComparisonCue =
    /\b(banding|bandingkan|perbandingan|dibanding|dibandingkan|vs\.?|versus|selisih)\b/i.test(q);
  if (hasComparisonCue) {
    const conjRe = /\b(?:dengan|dan|vs\.?|versus|serta|maupun)\s+(?:(?:kota|kabupaten|kab|provinsi)\s+)?([a-z]{4,}(?:\s+[a-z]{4,})?)\b/gi;
    for (const m of q.matchAll(conjRe)) {
      const rawWords = (m[1] ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const placeWords: string[] = [];
      for (const w of rawWords) {
        if (NON_PLACE_WORDS.has(w) || compoundNonPlace.has(w) || /^(19|20)\d{2}$/.test(w)) {
          break;
        }
        placeWords.push(w);
      }
      if (placeWords.length === 0) continue;
      const candidate = placeWords.join(" ");
      if (!isKnownPlacePhrase(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

function detectRegion(rawNormalized: string, options: ResolveOptions): RegionDetection {
  const finalizeResolved = (det: RegionDetection): RegionDetection => {
    if (det.kind === "resolved") {
      const mixedUnknown = extractUnknownRegionInCompoundQuery(rawNormalized);
      if (mixedUnknown) {
        return { kind: "not_found", unmatchedTerm: mixedUnknown };
      }
    }
    return det;
  };

  // 1. Explicit "kota X" / "kabupaten X" / "kab X"
  const prefixed = resolveByPrefixKind(rawNormalized, options.scopedProvinceBpsCode);
  if (prefixed) return finalizeResolved(prefixed);

  // 2. Verified aliases (longest-first so "kota jogja" beats "jogja", "papua pegunungan" beats "papua")
  for (const { alias, bpsCode } of SORTED_ALIASES) {
    if (!containsWholePhrase(rawNormalized, alias)) continue;
    const prov = PROVINCE_BY_CODE.get(bpsCode);
    if (prov) {
      return finalizeResolved({ kind: "resolved", region: toProvinceEntity(prov, alias) });
    }
    const reg = REGENCY_BY_CODE.get(bpsCode);
    if (reg) {
      return finalizeResolved({ kind: "resolved", region: toRegencyEntity(reg, alias) });
    }
  }

  // 3. Bare regency/city name (detects ambiguity when ≥2 entries share the bare name!)
  for (const bare of SORTED_BARE_NAMES) {
    if (bare.length < 4) continue;
    if (!containsWholePhrase(rawNormalized, bare)) continue;

    // Avoid collision when a province has the exact same bare name and user wrote "provinsi <name>"
    if (containsWholePhrase(rawNormalized, `provinsi ${bare}`)) {
      const provMatch = CATALOG.provinces.find((p) => p.name.toLowerCase() === bare);
      if (provMatch) {
        return finalizeResolved({ kind: "resolved", region: toProvinceEntity(provMatch, `provinsi ${bare}`) });
      }
    }

    const matches = BARE_REGENCY_INDEX.get(bare) ?? [];
    const scoped = options.scopedProvinceBpsCode
      ? matches.filter((m) => m.parentProvinceBpsCode === options.scopedProvinceBpsCode)
      : matches;
    const pool = scoped.length > 0 ? scoped : matches;

    if (pool.length === 1) {
      return finalizeResolved({ kind: "resolved", region: toRegencyEntity(pool[0]!, bare) });
    }
    if (pool.length > 1) {
      return {
        kind: "ambiguous",
        matchedTerm: bare,
        candidates: pool.map((m) => toRegencyEntity(m, bare)),
      };
    }
  }

  // 4. Official province names (longest-first)
  for (const { name, prov } of SORTED_PROVINCE_NAMES) {
    if (containsWholePhrase(rawNormalized, name)) {
      return finalizeResolved({ kind: "resolved", region: toProvinceEntity(prov, name) });
    }
  }

  // 5. Explicit unknown place cue (e.g., "Kota Atlantis", "Kabupaten Fiktif") or comparison unknown
  const unknownCue =
    extractExplicitUnknownCue(rawNormalized) ??
    extractUnknownRegionInCompoundQuery(rawNormalized) ??
    extractBareUnknownAfterIndicator(rawNormalized);
  if (unknownCue) {
    return { kind: "not_found", unmatchedTerm: unknownCue };
  }

  return { kind: "none" };
}

/**
 * Resolves region, indicator, year, and data-availability status from natural-language
 * Indonesian text using a single canonical catalog (38 provinces + 514 regencies/cities).
 */
export function resolveRegionAndIndicator(
  query: string,
  options: ResolveOptions = {}
): ResolverResult {
  const normalized = normalizeText(query);
  const years = detectYears(normalized);
  const explicitYear = years.length > 0 ? years[0]! : null;
  const effectiveYear = explicitYear ?? options.defaultYear ?? null;

  const unsupportedTerm = detectUnsupportedIndicator(normalized);
  const indicator = detectSupportedIndicator(normalized);
  const regionDet = detectRegion(normalized, options);

  // Unsupported indicator fails closed immediately (never substituted with poverty)
  if (unsupportedTerm && !indicator) {
    return {
      status: "unsupported_indicator",
      rawQuery: query,
      unsupportedTerm,
      region: regionDet.kind === "resolved" ? regionDet.region : null,
      year: explicitYear,
    };
  }

  // Ambiguous region name must NEVER auto-pick one entity or fall back to Lampung
  if (regionDet.kind === "ambiguous") {
    return {
      status: "ambiguous",
      rawQuery: query,
      matchedTerm: regionDet.matchedTerm,
      candidates: regionDet.candidates,
      indicator,
      year: explicitYear,
    };
  }

  // Explicit unknown region must NEVER fall back to Lampung
  if (regionDet.kind === "not_found") {
    return {
      status: "not_found",
      rawQuery: query,
      unmatchedTerm: regionDet.unmatchedTerm,
      indicator,
      year: explicitYear,
    };
  }

  // No region identified
  if (regionDet.kind === "none") {
    return {
      status: "needs_clarification",
      rawQuery: query,
      reason: indicator ? "missing_region" : "missing_region_and_indicator",
      indicator,
      year: explicitYear,
    };
  }

  const region = regionDet.region;

  // Check unsupported year BEFORE missing indicator so "kemiskinan X 2019" is caught cleanly
  if (explicitYear !== null && !AVAILABLE_YEAR_SET.has(explicitYear)) {
    return {
      status: "unavailable_data",
      rawQuery: query,
      reason: "unsupported_year",
      region,
      indicator,
      requestedYear: explicitYear,
      availableYears: AVAILABLE_YEARS,
    };
  }

  // Check Papua DOB null years (2021–2023) without converting null to 0
  if (
    effectiveYear !== null &&
    effectiveYear <= 2023 &&
    (region.isPapuaDob || PAPUA_DOB_PROVINCE_CODES.has(region.bpsCode))
  ) {
    return {
      status: "unavailable_data",
      rawQuery: query,
      reason: region.kind === "province" ? "papua_dob_null" : "reparented_parent_source",
      region,
      indicator,
      requestedYear: effectiveYear,
      availableYears: AVAILABLE_YEARS,
    };
  }

  // Region found, but no supported indicator identified (never default to poverty)
  if (!indicator) {
    return {
      status: "unknown_indicator",
      rawQuery: query,
      region,
      year: effectiveYear,
    };
  }

  // Region + indicator found, but no year provided
  if (effectiveYear === null) {
    return {
      status: "missing_year",
      rawQuery: query,
      region,
      indicator,
      availableYears: AVAILABLE_YEARS,
    };
  }

  return {
    status: "resolved",
    region,
    indicator,
    year: effectiveYear,
    availability:
      region.reparented && effectiveYear <= 2023
        ? "reparented_historical"
        : "direct_available",
  };
}

/**
 * Generates clear, neutral Indonesian clarification messages without fabricating
 * regions, numbers, or falling back to Lampung.
 */
export function buildResolverClarificationMessage(result: ResolverResult): string {
  switch (result.status) {
    case "ambiguous": {
      const options = result.candidates
        .map((c) => `${c.officialName} (BPS ${c.bpsCode}${c.parentProvinceName ? `, ${c.parentProvinceName}` : ""})`)
        .join(" atau ");
      return `Nama "${result.matchedTerm}" bersifat ambigu karena merujuk ke lebih dari satu wilayah: ${options}. Mohon sebutkan jenis wilayah secara spesifik (misalnya Kabupaten atau Kota).`;
    }
    case "not_found":
      return `Wilayah "${result.unmatchedTerm ?? result.rawQuery}" tidak ditemukan dalam basis data resmi ARUNIKA (38 provinsi dan 514 kabupaten/kota). Mohon sebutkan nama provinsi atau kabupaten/kota yang dimaksud dengan ejaan yang benar.`;
    case "unsupported_indicator":
      return `Dataset ARUNIKA belum menyediakan indikator "${result.unsupportedTerm}". Indikator yang tersedia saat ini hanya Kemiskinan, Rata-rata Lama Sekolah (RLS), dan Umur Harapan Hidup (UHH).`;
    case "unknown_indicator":
      return `Mohon sebutkan indikator yang ingin diperiksa untuk ${result.region.officialName}: Kemiskinan, Rata-rata Lama Sekolah (RLS), atau Umur Harapan Hidup (UHH).`;
    case "missing_year":
      return `Mohon sebutkan tahun data untuk ${result.indicator.label} di ${result.region.officialName}. Tahun yang tersedia: ${result.availableYears.join("–")}.`;
    case "unavailable_data":
      if (result.reason === "unsupported_year") {
        return `Data tahun ${result.requestedYear} tidak tersedia dalam ARUNIKA. Rentang tahun resmi yang didukung adalah ${result.availableYears.join("–")}.`;
      }
      if (result.reason === "papua_dob_null") {
        return `Data tingkat provinsi untuk ${result.region.officialName} (BPS ${result.region.bpsCode}) pada tahun ${result.requestedYear} bernilai null karena belum dimekarkan pada era 34 provinsi (2021–2023).`;
      }
      return `Data ${result.region.officialName} (BPS ${result.region.bpsCode}) pada tahun ${result.requestedYear} berasal dari catatan historis provinsi induk (${result.region.historicalParentBpsCode ?? "pra-pemekaran"}) dan tidak setara langsung dengan seri pasca-pemekaran.`;
    case "needs_clarification":
      return "Mohon sebutkan nama provinsi atau kabupaten/kota yang ingin dianalisis (dari 38 provinsi dan 514 kabupaten/kota Indonesia).";
    case "resolved":
      return "";
  }
}
