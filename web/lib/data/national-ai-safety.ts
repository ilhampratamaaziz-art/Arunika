/**
 * ARUNIKA — Strict Data-Grounded AI Safety Contract (Phase 2 Foundation)
 *
 * Defines the non-negotiable grounding envelope that any future national AI
 * narrator or assistant must satisfy BEFORE producing output.
 *
 * Rules:
 * - Only verified dataset values may be cited (`verificationStatus === "verified"`).
 * - Every factual numeric claim requires a complete citation:
 *   indicator, province (or Indonesia), year/period, and source URL/table.
 * - Explicitly distinguishes correlation from causation (`isCausalClaim: false`).
 * - Missing/unverified values must trigger an explicit "unavailable" response
 *   rather than speculation, invented causes, or fabricated policy recommendations.
 */

export interface GroundedFactCitation {
  readonly provinceBpsCode: string | null;
  readonly provinceName: string;
  readonly indicatorId: string;
  readonly indicatorOfficialName: string;
  readonly referenceYear: number;
  readonly referencePeriod: string;
  readonly value: number | null;
  readonly rawValuePrecision: string | null;
  readonly unit: string;
  readonly sourceTableName: string;
  readonly sourceUrl: string;
  readonly verificationStatus: "verified" | "missing_unverified";
}

export interface GroundedAiResponseEnvelope {
  readonly status: "grounded_ok" | "unavailable_data" | "rejected_policy_violation";
  readonly statement: string;
  readonly citations: readonly GroundedFactCitation[];
  readonly containsCausalClaim: false;
  readonly containsPolicyRecommendation: false;
  readonly missingDataDisclosed: boolean;
  readonly methodologicalCaveats: readonly string[];
  readonly disclaimer: string;
}

export interface AiGroundingValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

const CAUSAL_CLAIM_PATTERNS: readonly RegExp[] = [
  /\b(menyebabkan|disebabkan oleh|memicu|mengakibatkan|terbukti menyebabkan|causes?|caused by|proves that)\b/i,
];

const POLICY_FABRICATION_PATTERNS: readonly RegExp[] = [
  /\b(pemerintah harus|wajib mengalokasikan|sebaiknya menaikkan anggaran|rekomendasi kebijakan:|government must|should allocate)\b/i,
];

/**
 * Validates that a candidate AI response envelope strictly obeys ARUNIKA
 * grounding rules: verified citations only, explicit unavailable-data handling,
 * zero fabricated causal claims, and zero unsupported policy prescriptions.
 */
export function validateGroundedAiEnvelope(
  envelope: GroundedAiResponseEnvelope
): AiGroundingValidationResult {
  const violations: string[] = [];

  if (envelope.status === "grounded_ok" && envelope.citations.length === 0) {
    violations.push(
      "AI_MISSING_CITATION: Jawaban berstatus grounded_ok wajib memiliki minimal 1 sitasi observasi terverifikasi."
    );
  }

  for (const cite of envelope.citations) {
    if (cite.verificationStatus !== "verified" || cite.value === null) {
      if (!envelope.missingDataDisclosed || envelope.status === "grounded_ok") {
        violations.push(
          `AI_UNVERIFIED_OR_MISSING_VALUE: Observasi (${cite.provinceName}, ${cite.indicatorId}, ${cite.referenceYear}) tidak terverifikasi atau bernilai null dan tidak boleh disajikan sebagai fakta lengkap.`
        );
      }
    }
    if (!cite.sourceUrl.trim() || !cite.sourceTableName.trim()) {
      violations.push(
        `AI_INCOMPLETE_SOURCE_PROVENANCE: Sitasi (${cite.provinceName}, ${cite.indicatorId}, ${cite.referenceYear}) wajib mencantumkan nama tabel dan URL sumber resmi.`
      );
    }
    if (!cite.referencePeriod.trim() || !Number.isInteger(cite.referenceYear)) {
      violations.push(
        `AI_INCOMPLETE_PERIOD_REFERENCE: Sitasi (${cite.provinceName}, ${cite.indicatorId}) wajib mencantumkan tahun dan periode referensi.`
      );
    }
  }

  for (const pat of CAUSAL_CLAIM_PATTERNS) {
    if (pat.test(envelope.statement)) {
      violations.push(
        `AI_CAUSAL_CLAIM_FORBIDDEN: Pernyataan memuat klaim sebab-akibat (${pat.source}); data deskriptif hanya menunjukkan hubungan/korelasi, bukan kausalitas.`
      );
    }
  }

  for (const pat of POLICY_FABRICATION_PATTERNS) {
    if (pat.test(envelope.statement)) {
      violations.push(
        `AI_POLICY_PRESCRIPTION_FORBIDDEN: Pernyataan memuat rekomendasi kebijakan preskriptif (${pat.source}) tanpa dasar kajian eksternal terverifikasi.`
      );
    }
  }

  return Object.freeze({
    valid: violations.length === 0,
    violations: Object.freeze(violations),
  });
}

/**
 * Helper to construct a safe, explicit unavailable-data AI response when an
 * observation or indicator is missing or pending verification.
 */
export function buildUnavailableDataResponse(
  subjectDescription: string,
  reason: string
): GroundedAiResponseEnvelope {
  return Object.freeze({
    status: "unavailable_data",
    statement: `Data terverifikasi untuk ${subjectDescription} belum tersedia. Alasan: ${reason}`,
    citations: Object.freeze([]),
    containsCausalClaim: false,
    containsPolicyRecommendation: false,
    missingDataDisclosed: true,
    methodologicalCaveats: Object.freeze([
      "ARUNIKA tidak melakukan interpolasi, backcasting, atau pembuatan angka oleh AI untuk data yang belum terverifikasi dari BPS.",
    ]),
    disclaimer:
      "Berdasarkan prinsip akurasi ARUNIKA, informasi yang tidak tersedia dinyatakan secara eksplisit.",
  });
}
