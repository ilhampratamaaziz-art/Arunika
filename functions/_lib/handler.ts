/**
 * Core HTTP request orchestrator for Lampung Insight AI (/api/ai — Phase 2B).
 *
 * Execution pipeline (Compute-Before-Narrate):
 * 1. HTTP method guard (POST only).
 * 2. Strict same-origin guard (no wildcard CORS).
 * 3. Rate limit check (Cloudflare per-PoP binding when configured; local dev safeguard otherwise).
 * 4. Input & closed-enum validation (max 8 KB body, max 600 chars message, max 4 history turns).
 * 5. Phase 2A `routeUserQuery` -> immediate refusal/clarification with 0 LLM calls.
 * 6. Phase 2A `executeRoutedAnalysis` -> deterministic `AiAnalysisBundle` from 225 BPS records.
 * 7. Tier 1: Gemini Primary -> Phase 2A `verifyNarrativeOrFallback`.
 * 8. Tier 2: Groq Fallback (only if Gemini failed or failed verification) -> Phase 2A `verifyNarrativeOrFallback`.
 * 9. Tier 3: Deterministic Narrator fallback (guaranteed verified Indonesian response).
 */

import { routeUserQuery } from "../../web/lib/ai/intent-router";
import {
  buildResolverClarificationMessage,
  resolveRegionAndIndicator,
} from "../../web/lib/ai/region-indicator-resolver";
import { executeRoutedAnalysis } from "../../web/lib/ai/statistical-engine";
import {
  narrateAnalysisBundle,
  narrateRouteBoundary,
} from "../../web/lib/ai/deterministic-narrator";
import { verifyNarrativeOrFallback } from "../../web/lib/ai/numeric-verifier";
import type { ClaimVerificationIssue } from "../../web/lib/ai/types";
import {
  callGeminiNarrator,
  callGroqNarrator,
  type FetchLike,
  type ProviderCallResult,
} from "./providers";
import {
  checkRateLimit,
  errorResponse,
  jsonResponse,
  parseAndValidateRequestBody,
  validateSameOrigin,
  type AiFunctionEnv,
} from "./security";

export interface AiHandlerDependencies {
  readonly fetchImpl?: FetchLike;
  readonly geminiTimeoutMs?: number;
  readonly groqTimeoutMs?: number;
  readonly nowMs?: () => number;
}

type ProviderDiagnosticCategory =
  | Extract<ProviderCallResult, { readonly ok: false }>["errorCode"]
  | "VERIFICATION_REJECTED";

/**
 * Emits a strictly allowlisted diagnostic log entry when a provider fails or
 * its narrative is rejected by the numeric verifier. Never logs API keys,
 * auth headers, request bodies, user prompts, or raw model responses.
 */
function logProviderDiagnostic(entry: {
  readonly provider: "gemini" | "groq";
  readonly model: string;
  readonly httpStatus: number | null;
  readonly errorCategory: ProviderDiagnosticCategory;
  readonly finishReason?: string;
  readonly outputTokenCount?: number;
  readonly thoughtTokenCount?: number;
  readonly verificationIssueCodes?: readonly ClaimVerificationIssue["code"][];
}): void {
  const payload = {
    event: "lampung_ai_provider_fallback",
    provider: entry.provider,
    model: entry.model,
    httpStatus: entry.httpStatus,
    errorCategory: entry.errorCategory,
    ...(entry.finishReason !== undefined
      ? { finishReason: entry.finishReason }
      : {}),
    ...(entry.outputTokenCount !== undefined
      ? { outputTokenCount: entry.outputTokenCount }
      : {}),
    ...(entry.thoughtTokenCount !== undefined
      ? { thoughtTokenCount: entry.thoughtTokenCount }
      : {}),
    ...(entry.verificationIssueCodes && entry.verificationIssueCodes.length > 0
      ? { verificationIssueCodes: [...new Set(entry.verificationIssueCodes)] }
      : {}),
  };
  console.warn(JSON.stringify(payload));
}

/**
 * Detects national or cross-region aggregate intents when the shared resolver
 * did not identify an explicit Lampung province/regency/city.
 * Prevents `/api/ai` (Lampung regional endpoint) from answering national
 * rankings, filters, or bare cross-region queries using Lampung data.
 */
function isNationalAggregateIntent(
  message: string,
  pagePathname?: string
): boolean {
  const q = message.toLowerCase();
  // Explicit Lampung mention keeps the query eligible for the Lampung engine
  if (/\blampung\b/i.test(q)) {
    return false;
  }

  // 1. Explicit national / multi-province scope
  if (
    /\b(indonesia|nasional|se-indonesia|seluruh\s+provinsi|38\s+provinsi|34\s+provinsi|514\s+kab(?:upaten)?|antar\s*provinsi|antarprovinsi)\b/i.test(
      q
    )
  ) {
    return true;
  }

  // 2. Province-level query (any ranking, filter, or comparison without naming Lampung)
  if (/\bprovinsi\b/i.test(q)) {
    return true;
  }

  // 3. Explicit count + kabupaten/kota/daerah ranking or aggregate threshold
  const isLampungDedicatedPage = Boolean(
    pagePathname &&
      /^\/(kemiskinan|pendidikan|kesehatan|analisis-data|metodologi)\/?$/i.test(
        pagePathname
      )
  );
  if (isLampungDedicatedPage) {
    return false;
  }

  const hasCountOrRanking =
    /\b(?:top\s*\d+|\d+\s+(?:kabupaten\/kota|kab\/kota|kabupaten|kota|daerah|wilayah))\b/i.test(
      q
    ) || /\b(ranking|peringkat|urutan|daftar)\b/i.test(q);
  const hasRegionLevelWord =
    /\b(kabupaten\/kota|kab\/kota|kabupaten|kota)\b/i.test(q);
  const hasExtremeOrThreshold =
    /\b(termiskin|tertinggi|terendah|terbaik|terburuk|paling\s+(?:miskin|tinggi|rendah|baik|buruk)|di\s+bawah|di\s+atas|kurang\s+dari|lebih\s+dari)\b/i.test(
      q
    );
  const hasNationalDaerahRanking =
    /\bdaerah\s+dengan\b/i.test(q) && hasExtremeOrThreshold;

  if (hasCountOrRanking && (hasRegionLevelWord || hasExtremeOrThreshold)) {
    return true;
  }
  if (hasRegionLevelWord && hasExtremeOrThreshold) {
    return true;
  }
  if (hasNationalDaerahRanking) {
    return true;
  }

  return false;
}

export async function handleAiRequest(
  request: Request,
  env: AiFunctionEnv,
  deps: AiHandlerDependencies = {}
): Promise<Response> {
  try {
    // 1. Strict HTTP method guard
    if (request.method !== "POST") {
      return errorResponse(
        405,
        "METHOD_NOT_ALLOWED",
        "Endpoint /api/ai hanya menerima permintaan HTTP POST.",
        env,
        { Allow: "POST" }
      );
    }

    // 2. Same-origin & cross-site guard
    const originCheck = validateSameOrigin(request, env);
    if (!originCheck.ok) {
      return errorResponse(403, "FORBIDDEN_ORIGIN", originCheck.message, env);
    }

    // 3. Rate limiting
    const rateCheck = await checkRateLimit(
      request,
      env,
      deps.nowMs ? deps.nowMs() : Date.now()
    );
    if (!rateCheck.allowed) {
      return errorResponse(
        429,
        "RATE_LIMITED",
        "Terlalu banyak permintaan ke ARUNIKA AI. Mohon tunggu sebentar sebelum mencoba lagi.",
        env,
        {
          "Retry-After": String(rateCheck.retryAfterSeconds),
          "X-Lampung-AI-RateLimit-Strategy": rateCheck.strategy,
        }
      );
    }

    // 4. Payload & closed-enum validation
    const validated = await parseAndValidateRequestBody(request);
    if (!validated.ok) {
      return errorResponse(validated.status, validated.code, validated.message, env);
    }
    const { message, history, pageContext } = validated.payload;

    // 4b. Shared Tahap 1 resolver guard (prevents Lampung fallback for non-Lampung, ambiguous, unknown, unsupported, or unavailable requests)
    const sharedResolved = resolveRegionAndIndicator(message);
    const isLampungResolved =
      (sharedResolved.status === "resolved" ||
        sharedResolved.status === "unknown_indicator" ||
        sharedResolved.status === "missing_year") &&
      (sharedResolved.region.kind === "province"
        ? sharedResolved.region.bpsCode === "18"
        : sharedResolved.region.parentProvinceBpsCode === "18");
    const isNonLampungResolved =
      (sharedResolved.status === "resolved" ||
        sharedResolved.status === "unknown_indicator" ||
        sharedResolved.status === "missing_year") &&
      !isLampungResolved;

    const isLampungDedicatedPage = Boolean(
      pageContext?.pathname &&
        /^\/(kemiskinan|pendidikan|kesehatan|analisis-data|metodologi)\/?$/i.test(
          pageContext.pathname
        )
    );
    const hasExplicitLampungMention = /\blampung\b/i.test(message);

    // Fail-closed regional scope provenance: Lampung is ONLY allowed when the user
    // explicitly mentions Lampung, the resolver matches Provinsi Lampung (18) or one
    // of its 15 kabupaten/kota, or pageContext.pathname explicitly identifies a
    // dedicated Lampung page. Missing pathname is NEVER treated as a Lampung page.
    const hasLampungScope =
      hasExplicitLampungMention || isLampungResolved || isLampungDedicatedPage;

    const isNationalAggregate =
      sharedResolved.status === "needs_clarification" &&
      isNationalAggregateIntent(message, pageContext?.pathname);

    const isUnscopedMissingRegion =
      sharedResolved.status === "needs_clarification" &&
      !hasLampungScope &&
      !isNationalAggregate;

    if (isUnscopedMissingRegion || isNationalAggregate) {
      const preRoute = routeUserQuery(message, pageContext);
      if (
        preRoute.status === "greeting" ||
        (preRoute.status === "out_of_scope" &&
          (isUnscopedMissingRegion || preRoute.reason === "out_of_domain_topic"))
      ) {
        const boundaryResponse = narrateRouteBoundary(preRoute);
        return jsonResponse(boundaryResponse, 200, env, {
          "X-Lampung-AI-Mode": boundaryResponse.mode,
          "X-Lampung-AI-Provider": "deterministic",
        });
      }
    }

    if (
      sharedResolved.status === "ambiguous" ||
      sharedResolved.status === "not_found" ||
      sharedResolved.status === "unsupported_indicator" ||
      sharedResolved.status === "unavailable_data" ||
      isNonLampungResolved ||
      isNationalAggregate ||
      isUnscopedMissingRegion
    ) {
      const isAmbiguous = sharedResolved.status === "ambiguous";
      const isNotFound = sharedResolved.status === "not_found";
      const needsClarification =
        isAmbiguous || isNotFound || isUnscopedMissingRegion;
      const summaryText = isNationalAggregate
        ? "Pertanyaan ini merupakan analisis atau peringkat tingkat nasional/lintas wilayah. Endpoint /api/ai hanya melayani data regional Provinsi Lampung (15 kabupaten/kota). Silakan gunakan asisten utama ARUNIKA untuk pertanyaan nasional (38 provinsi dan 514 kabupaten/kota)."
        : isNonLampungResolved
          ? `Wilayah ${sharedResolved.region.officialName} (BPS ${sharedResolved.region.bpsCode}${sharedResolved.region.parentProvinceName ? `, ${sharedResolved.region.parentProvinceName}` : ""}) berada di luar cakupan endpoint regional Lampung (/api/ai). Gunakan halaman Peta & Data Kabupaten/Kota untuk melihat data provinsi tersebut.`
          : isUnscopedMissingRegion
            ? "Nama wilayah belum disebutkan. Silakan sebutkan kabupaten/kota atau provinsi yang dimaksud (beserta indikator Kemiskinan, RLS, atau UHH) agar ARUNIKA tidak menggunakan wilayah default."
            : buildResolverClarificationMessage(sharedResolved);
      const responseBody = {
        status: needsClarification ? "clarification_required" : "out_of_scope",
        capability: null,
        mode: needsClarification ? "clarification" : "scope_refusal",
        summary: summaryText,
        keyFindings: [],
        evidence: [],
        provenance: null,
        followUpSuggestions: [],
      };
      return jsonResponse(responseBody as never, 200, env, {
        "X-Lampung-AI-Mode": responseBody.mode,
        "X-Lampung-AI-Provider": "deterministic",
      });
    }

    // 5. Phase 2A Deterministic Intent Router & Fail-Closed Scope Guard (0 LLM calls on refusal/clarification)
    const route = routeUserQuery(message, pageContext);
    if (route.status !== "routed") {
      const boundaryResponse = narrateRouteBoundary(route);
      return jsonResponse(boundaryResponse, 200, env, {
        "X-Lampung-AI-Mode": boundaryResponse.mode,
        "X-Lampung-AI-Provider": "deterministic",
      });
    }

    // 6. Phase 2A Deterministic Statistical Engine (Authoritative Source of Truth)
    const bundle = executeRoutedAnalysis(route);
    if (bundle.result.status !== "ok") {
      const deterministicResponse = narrateAnalysisBundle(
        bundle,
        "deterministic_primary"
      );
      return jsonResponse(deterministicResponse, 200, env, {
        "X-Lampung-AI-Mode": deterministicResponse.mode,
        "X-Lampung-AI-Provider": "deterministic",
      });
    }

    const geminiKey = env.GEMINI_API_KEY?.trim();
    const groqKey = env.GROQ_API_KEY?.trim();

    // 7. Tier 1 — Gemini Primary + Phase 2A Structured Numeric Verification
    if (geminiKey) {
      const geminiResult = await callGeminiNarrator({
        apiKey: geminiKey,
        env,
        userMessage: message,
        bundle,
        history,
        route,
        fetchImpl: deps.fetchImpl,
        timeoutMs: deps.geminiTimeoutMs,
      });

      if (geminiResult.ok) {
        const verification = verifyNarrativeOrFallback(
          geminiResult.candidate,
          bundle
        );
        if (verification.verified) {
          return jsonResponse(verification.finalResponse, 200, env, {
            "X-Lampung-AI-Mode": verification.mode,
            "X-Lampung-AI-Provider": "gemini",
            "X-Lampung-AI-Verified": "true",
          });
        }
        logProviderDiagnostic({
          provider: geminiResult.provider,
          model: geminiResult.model,
          httpStatus: 200,
          errorCategory: "VERIFICATION_REJECTED",
          verificationIssueCodes: verification.issues.map((i) => i.code),
        });
      } else {
        logProviderDiagnostic({
          provider: geminiResult.provider,
          model: geminiResult.model,
          httpStatus: geminiResult.httpStatus ?? null,
          errorCategory: geminiResult.errorCode,
          finishReason: geminiResult.finishReason,
          outputTokenCount: geminiResult.outputTokenCount,
          thoughtTokenCount: geminiResult.thoughtTokenCount,
        });
      }
    }

    // 8. Tier 2 — Groq Fallback (only when Gemini unavailable/failed/rejected) + Phase 2A Verification
    if (groqKey) {
      const groqResult = await callGroqNarrator({
        apiKey: groqKey,
        env,
        userMessage: message,
        bundle,
        history,
        route,
        fetchImpl: deps.fetchImpl,
        timeoutMs: deps.groqTimeoutMs,
      });

      if (groqResult.ok) {
        const verification = verifyNarrativeOrFallback(
          groqResult.candidate,
          bundle
        );
        if (verification.verified) {
          return jsonResponse(verification.finalResponse, 200, env, {
            "X-Lampung-AI-Mode": verification.mode,
            "X-Lampung-AI-Provider": "groq",
            "X-Lampung-AI-Verified": "true",
          });
        }
        logProviderDiagnostic({
          provider: groqResult.provider,
          model: groqResult.model,
          httpStatus: 200,
          errorCategory: "VERIFICATION_REJECTED",
          verificationIssueCodes: verification.issues.map((i) => i.code),
        });
      } else {
        logProviderDiagnostic({
          provider: groqResult.provider,
          model: groqResult.model,
          httpStatus: groqResult.httpStatus ?? null,
          errorCategory: groqResult.errorCode,
        });
      }
    }

    // 9. Tier 3 — Guaranteed Deterministic Fallback (never invents numbers, never breaks UI)
    const fallbackResponse = narrateAnalysisBundle(
      bundle,
      "deterministic_fallback"
    );
    return jsonResponse(fallbackResponse, 200, env, {
      "X-Lampung-AI-Mode": fallbackResponse.mode,
      "X-Lampung-AI-Provider": "deterministic",
      "X-Lampung-AI-Verified": "fallback",
    });
  } catch {
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "Terjadi gangguan internal saat memproses permintaan AI. Silakan coba kembali.",
      env
    );
  }
}
