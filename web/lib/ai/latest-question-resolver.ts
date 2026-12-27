/**
 * ARUNIKA — Latest Valid Question Resolver (Multiline Query Isolation).
 *
 * Pure deterministic parser (zero `node:fs`, zero LLM calls) that isolates the
 * bottom-most valid ARUNIKA data question from a multiline user message so
 * irrelevant text, chatter, or equation fragments (e.g., `x=87>9`) placed above
 * the actual question can never hijack intent detection or pollute AI history.
 */

import { resolveRegionAndIndicator } from "@/lib/ai/region-indicator-resolver";
import type { AiVerifiedResponse } from "@/lib/ai/types";

export interface LatestQuestionResolution {
  /** Original trimmed message with normalized LF line endings (shown in chat UI). */
  readonly rawMessage: string;
  /** Isolated bottom-most valid question (sent to retrieval, engines, API, history). */
  readonly effectiveQuery: string;
  /** True if at least one block looks like a supported ARUNIKA question or follow-up. */
  readonly hasValidQuestion: boolean;
  /** True when one or more upper blocks were discarded in favor of a lower valid block. */
  readonly wasIsolated: boolean;
  /** Number of non-empty blocks ignored above the selected question (or all blocks if invalid). */
  readonly ignoredBlockCount: number;
  /** True when the original message contained at least one line break. */
  readonly isMultiline: boolean;
}

const ANALYTICAL_INTENT_RE =
  /\b(kemiskinan|miskin|rls|rata-rata lama sekolah|pendidikan|sekolah|uhh|umur harapan hidup|harapan hidup|kesehatan|peringkat|ranking|rank|tertinggi|terendah|termiskin|terbaik|terburuk|terbesar|terkecil|top\s+\d+|di\s+(?:atas|bawah)|lebih\s+dari|kurang\s+dari|persen|banding|bandingkan|perbandingan|selisih|tren|perkembangan|perubahan|naik|turun|menurun|meningkat|penurunan|peningkatan|kenaikan|korelasi|hubungan|anomali|pencilan|outlier|rekomendasi|prioritas|rangkum|ringkas|ringkasan|kesimpulan|metodologi|sumber|definisi|disclaimer|indonesia|nasional|provinsi|kabupaten|kota|pulau|sumatera|jawa|bali|nusa tenggara|kalimantan|sulawesi|maluku|papua|pengangguran|inflasi|pdrb|pdb|stunting|ipm|gini|kriminalitas|daya beli|indeks)\b/i;

const FOLLOW_UP_OR_GREETING_RE =
  /^(halo|hai|hi|hello|selamat\s+(?:pagi|siang|sore|malam)|apa\s+yang\s+bisa|bisa\s+apa|bantuan|help|terima\s+kasih|makasih|ok|oke)\b|\b(apakah\s+kesimpulan|masih\s+sama|bagaimana\s+jika|bagaimana\s+kalau|fokus\s+pada|lanjutkan|sekarang\s+fokus|keterbatasan\s+datanya)\b/i;

const YEAR_2021_2025_RE = /\b202[1-5]\b/;

/**
 * Evaluates whether a normalized single-line candidate block contains a genuine
 * ARUNIKA region, indicator, analytical intent, or supported follow-up/greeting.
 */
export function isRelevantAiSegment(candidate: string): boolean {
  const cleaned = candidate.trim();
  if (!cleaned) return false;

  if (FOLLOW_UP_OR_GREETING_RE.test(cleaned)) {
    return true;
  }

  const resolved = resolveRegionAndIndicator(cleaned);
  if (
    resolved.status === "resolved" ||
    resolved.status === "ambiguous" ||
    resolved.status === "missing_year" ||
    resolved.status === "unavailable_data" ||
    resolved.status === "unsupported_indicator" ||
    resolved.status === "unknown_indicator"
  ) {
    return true;
  }

  if (resolved.status === "needs_clarification" && resolved.indicator !== null) {
    return true;
  }

  if (ANALYTICAL_INTENT_RE.test(cleaned)) {
    return true;
  }

  // Standalone valid year combined with question phrasing counts as follow-up context
  if (YEAR_2021_2025_RE.test(cleaned) && /\b(tahun|bagaimana|berapa|data|banding|lihat|untuk|di)\b/i.test(cleaned)) {
    return true;
  }

  return false;
}

/**
 * Normalizes line endings, splits a message into paragraph blocks separated by blank
 * lines, and selects the bottom-most valid question while keeping multi-line questions
 * within the same block joined cleanly as a single query.
 */
export function resolveLatestValidQuestion(rawInput: string): LatestQuestionResolution {
  const normalized = rawInput.replace(/\r\n?/g, "\n").trim();
  const isMultiline = normalized.includes("\n");

  if (!normalized) {
    return {
      rawMessage: "",
      effectiveQuery: "",
      hasValidQuestion: false,
      wasIsolated: false,
      ignoredBlockCount: 0,
      isMultiline: false,
    };
  }

  const blocks = normalized
    .split(/\n\s*\n+/)
    .map((b) => b.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim())
    .filter((b) => b.length > 0);

  if (blocks.length === 1) {
    const single = blocks[0]!;
    const valid = isRelevantAiSegment(single);
    return {
      rawMessage: normalized,
      effectiveQuery: single,
      hasValidQuestion: valid,
      wasIsolated: false,
      ignoredBlockCount: valid ? 0 : 1,
      isMultiline,
    };
  }

  // Evaluate paragraph blocks from bottom to top (highest priority = lowest valid block)
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i]!;
    if (isRelevantAiSegment(block)) {
      return {
        rawMessage: normalized,
        effectiveQuery: block,
        hasValidQuestion: true,
        wasIsolated: i > 0 || i < blocks.length - 1,
        ignoredBlockCount: blocks.length - 1,
        isMultiline: true,
      };
    }
  }

  // No block matched any valid ARUNIKA signal
  return {
    rawMessage: normalized,
    effectiveQuery: blocks[blocks.length - 1] ?? normalized,
    hasValidQuestion: false,
    wasIsolated: false,
    ignoredBlockCount: blocks.length,
    isMultiline: true,
  };
}

/**
 * Deterministic clarification when a multiline input contains no recognizable
 * region, indicator, or analytical intent (never guesses or fabricates numbers).
 */
export function buildUnrecognizedMultilineClarification(): AiVerifiedResponse {
  return {
    status: "clarification_required",
    capability: null,
    mode: "clarification",
    summary:
      "Belum ditemukan pertanyaan data pembangunan yang dapat diproses dari pesan tersebut. Silakan tuliskan nama wilayah dan indikator yang ingin ditanyakan (Kemiskinan, RLS, atau UHH) beserta tahun referensi 2021–2025.",
    keyFindings: [
      {
        title: "Cakupan Pertanyaan yang Didukung",
        detail:
          "ARUNIKA dapat menjawab data 38 provinsi (2021–2025), 514 kabupaten/kota (2021–2025), perbandingan antarwilayah, serta peringkat dan tren perubahan.",
        classification: "scope_boundary",
      },
    ],
    evidence: [],
    provenance: {
      datasetVersion: "arunika-latest-question-resolver",
      sourceCsvSha256: "deterministic-input-guard",
      sourceInstitution: "Badan Pusat Statistik (BPS) RI",
      coveragePeriod: "2021–2025",
      regionCount: 15,
      methodologyNotes: [
        "Teks yang tidak relevan atau persamaan bebas tidak digunakan untuk menebak statistik maupun filter ambang batas.",
      ],
      limitations: [
        "Hanya mendukung indikator Kemiskinan, RLS, dan UHH pada periode 2021–2025.",
      ],
    },
    followUpSuggestions: [
      "Berapa kemiskinan Provinsi Lampung tahun 2025?",
      "Berapa kemiskinan Kota Surabaya tahun 2025?",
      "Provinsi dengan penurunan kemiskinan terbesar 2021–2025?",
    ],
  };
}
