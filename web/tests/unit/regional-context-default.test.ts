import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { handleAiRequest } from "../../../functions/_lib/handler";
import type { AiClientHistoryTurn } from "@/lib/ai-client/api-client";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import {
  tryAnswerNationalRegencyQueryAsync,
  type ProvinceRegencyFile,
} from "@/lib/ai/national-regency-retrieval";
import { resolveRegionAndIndicator } from "@/lib/ai/region-indicator-resolver";

const regencyDir = path.resolve(process.cwd(), "public/data/regencies");

async function diskLoader(provCode: string): Promise<ProvinceRegencyFile | null> {
  const filePath = path.join(regencyDir, `${provCode}.json`);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as ProvinceRegencyFile;
}

const TEST_ENV = {
  AI_ALLOWED_ORIGINS: "https://arunika-id.pages.dev",
};

function makeApiRequest(message: string, pathname?: string) {
  return new Request("https://arunika-id.pages.dev/api/ai", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://arunika-id.pages.dev",
    },
    body: JSON.stringify(
      pathname === undefined ? { message } : { message, pageContext: { pathname } }
    ),
  });
}

describe("Regional Context Resolution & Follow-up Fix", () => {
  describe("A. Unknown regions & anti-Lampung fallback (client + /api/ai)", () => {
    it("asks for clarification for 'kemiskinan Hogwarts' and 'di Narnia orang miskinnya banyak gak?' without Lampung data or LLM calls", async () => {
      const fetchSpy = () => {
        throw new Error("LLM provider MUST NOT be called for unknown region clarification");
      };
      for (const q of ["kemiskinan Hogwarts", "di Narnia orang miskinnya banyak gak?"]) {
        const res = resolveRegionAndIndicator(q);
        expect(res.status, `resolver for "${q}"`).toBe("not_found");

        const nat = tryHandleNationalQuery(q);
        expect(nat?.status, `national engine status for "${q}"`).toBe("clarification_required");
        expect(nat?.mode, `national engine mode for "${q}"`).toBe("clarification");
        expect(nat?.summary.toLowerCase()).toMatch(/provinsi|kabupaten\/kota/);
        expect(nat?.summary).not.toContain("10,00%");
        expect(nat?.summary).not.toContain("Lampung");
        expect(nat?.evidence).toEqual([]);

        const apiResWithCtx = await handleAiRequest(
          makeApiRequest(q, "/"),
          { ...TEST_ENV, GEMINI_API_KEY: "unused-key", GROQ_API_KEY: "unused-key" },
          { fetchImpl: fetchSpy }
        );
        const bodyWithCtx = (await apiResWithCtx.json()) as {
          status: string;
          mode: string;
          summary: string;
          evidence: unknown[];
        };
        expect(bodyWithCtx.status).toBe("clarification_required");
        expect(bodyWithCtx.mode).toBe("clarification");
        expect(bodyWithCtx.summary.toLowerCase()).toMatch(/provinsi|kabupaten\/kota/);
        expect(bodyWithCtx.summary).not.toContain("10,00%");
        expect(bodyWithCtx.summary).not.toContain("10,93%");
        expect(bodyWithCtx.evidence).toEqual([]);
        expect(apiResWithCtx.headers.get("X-Lampung-AI-Provider")).toBe("deterministic");
        expect(apiResWithCtx.headers.get("X-Lampung-AI-Mode")).toBe("clarification");
      }
    });

    it("asks for a region on unscoped national page /api/ai instead of defaulting to Lampung", async () => {
      const apiRes = await handleAiRequest(
        makeApiRequest("berapa tingkat kemiskinan 2025?", "/"),
        TEST_ENV
      );
      const body = (await apiRes.json()) as { status: string; summary: string };
      expect(body.status).toBe("clarification_required");
      expect(body.summary.toLowerCase()).toContain("wilayah");
      expect(body.summary).not.toContain("10,00%");
    });

    it("fails closed when /api/ai is called without pageContext", async () => {
      // Unscoped indicator query without pageContext -> clarification_required
      const unscopedRes = await handleAiRequest(
        makeApiRequest("berapa tingkat kemiskinan 2025?"),
        TEST_ENV
      );
      const unscopedBody = (await unscopedRes.json()) as { status: string; summary: string };
      expect(unscopedBody.status).toBe("clarification_required");
      expect(unscopedBody.summary.toLowerCase()).toContain("wilayah");
      expect(unscopedBody.summary).not.toContain("10,00%");

      // Unknown regions (Hogwarts, Narnia) without pageContext -> clarification_required, 0 LLM, no Lampung data
      const fetchSpy = () => {
        throw new Error("LLM provider MUST NOT be called for unknown region clarification");
      };
      for (const q of ["kemiskinan Hogwarts", "di Narnia orang miskinnya banyak gak?"]) {
        const res = await handleAiRequest(
          makeApiRequest(q),
          { ...TEST_ENV, GEMINI_API_KEY: "unused-key", GROQ_API_KEY: "unused-key" },
          { fetchImpl: fetchSpy }
        );
        const body = (await res.json()) as {
          status: string;
          mode: string;
          summary: string;
          evidence: unknown[];
        };
        expect(body.status).toBe("clarification_required");
        expect(body.mode).toBe("clarification");
        expect(body.summary.toLowerCase()).toMatch(/provinsi|kabupaten\/kota/);
        expect(body.summary).not.toContain("10,00%");
        expect(body.summary).not.toContain("10,93%");
        expect(body.summary.toLowerCase()).not.toContain("lampung");
        expect(body.evidence).toEqual([]);
        expect(res.headers.get("X-Lampung-AI-Provider")).toBe("deterministic");
        expect(res.headers.get("X-Lampung-AI-Mode")).toBe("clarification");
      }

      // Explicit Lampung regency (Pesawaran) without pageContext -> still works
      const pswRes = await handleAiRequest(
        makeApiRequest("berapa kemiskinan di Pesawaran?"),
        TEST_ENV
      );
      const pswBody = (await pswRes.json()) as { status: string; summary: string };
      expect(pswBody.status).toBe("ok");
      expect(pswBody.summary).toContain("Pesawaran");
      expect(pswBody.summary).toContain("10,93");

      // Non-Lampung region without pageContext -> redirected to national scope, not Lampung data
      const sbyRes = await handleAiRequest(
        makeApiRequest("berapa kemiskinan di Kota Surabaya 2025?"),
        TEST_ENV
      );
      const sbyBody = (await sbyRes.json()) as { status: string; summary: string };
      expect(sbyBody.status).toBe("out_of_scope");
      expect(sbyBody.summary).toContain("KOTA SURABAYA");
      expect(sbyBody.summary).toContain("3578");
      expect(sbyBody.summary).not.toContain("10,00%");
      expect(sbyBody.summary).not.toContain("10,93%");
    });
  });

  describe("B. Explicit Lampung scope still works", () => {
    it("keeps 'kemiskinan Provinsi Lampung' and dedicated Lampung page scope working", async () => {
      const prov = tryHandleNationalQuery("kemiskinan Provinsi Lampung");
      expect(prov?.status).toBe("ok");
      expect(prov?.summary).toContain("Lampung");
      expect(prov?.summary).toContain("10,00%");

      const pswApi = await handleAiRequest(
        makeApiRequest("berapa kemiskinan di Pesawaran?", "/"),
        TEST_ENV
      );
      const pswBody = (await pswApi.json()) as { status: string; summary: string };
      expect(pswBody.status).toBe("ok");
      expect(pswBody.summary).toContain("Pesawaran");
      expect(pswBody.summary).toContain("10,93");

      const lpgPageApi = await handleAiRequest(
        makeApiRequest("Wilayah mana yang kemiskinannya tertinggi tahun 2025?", "/analisis-data/"),
        TEST_ENV
      );
      const lpgBody = (await lpgPageApi.json()) as { status: string; summary: string };
      expect(lpgBody.status).toBe("ok");
      expect(lpgBody.summary.toLowerCase()).toContain("lampung");
    });
  });

  describe("C. Non-Lampung multi-turn: Sleman -> harapan hidup -> Bantul", () => {
    it("switches indicator to UHH on Sleman and keeps UHH when comparing with Bantul", async () => {
      const history: AiClientHistoryTurn[] = [];

      const t1 = await tryAnswerNationalRegencyQueryAsync("berapa kemiskinan di Sleman?", history, {
        loader: diskLoader,
      });
      expect(t1?.status).toBe("ok");
      expect(t1?.summary).toContain("KAB. SLEMAN");
      expect(t1?.summary).toContain("2025");
      expect(t1?.summary).toContain("6,71%");
      history.push({ role: "user", content: "berapa kemiskinan di Sleman?" });
      history.push({ role: "assistant", content: t1!.summary });

      const t2 = await tryAnswerNationalRegencyQueryAsync("kalau harapan hidupnya?", history, {
        loader: diskLoader,
      });
      expect(t2?.status).toBe("ok");
      expect(t2?.summary).toContain("KAB. SLEMAN");
      expect(t2?.summary).toContain("UHH");
      expect(t2?.summary).toContain("75,81");
      expect(t2?.summary).not.toContain("6,71%");
      history.push({ role: "user", content: "kalau harapan hidupnya?" });
      history.push({ role: "assistant", content: t2!.summary });

      const t3 = await tryAnswerNationalRegencyQueryAsync("bandingkan dengan Bantul", history, {
        loader: diskLoader,
      });
      expect(t3?.status).toBe("ok");
      expect(t3?.summary).toContain("KAB. SLEMAN");
      expect(t3?.summary).toContain("75,81");
      expect(t3?.summary).toContain("KAB. BANTUL");
      expect(t3?.summary).toContain("75,04");
      expect(t3?.summary).toContain("UHH");
      expect(t3?.summary).not.toContain("6,71%");
      expect(t3?.summary).not.toContain("11,54%");
    });
  });

  describe("D. Default year 2025 for kabupaten/kota", () => {
    it("resolves 'kemiskinan di Sidoarjo' to 2025 (4,40%) without overriding explicit year 2024 (4,53%)", async () => {
      const def = await tryAnswerNationalRegencyQueryAsync("kemiskinan di Sidoarjo", [], {
        loader: diskLoader,
      });
      expect(def?.status).toBe("ok");
      expect(def?.summary).toContain("KAB. SIDOARJO");
      expect(def?.summary).toContain("2025");
      expect(def?.summary).toContain("4,40%");
      expect(def?.summary).not.toContain("10,00%");

      const exp24 = await tryAnswerNationalRegencyQueryAsync("kemiskinan di Sidoarjo 2024", [], {
        loader: diskLoader,
      });
      expect(exp24?.status).toBe("ok");
      expect(exp24?.summary).toContain("KAB. SIDOARJO");
      expect(exp24?.summary).toContain("2024");
      expect(exp24?.summary).toContain("4,53%");
    });
  });
});
