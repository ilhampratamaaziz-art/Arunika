import { describe, expect, it, vi } from "vitest";
import { handleAiRequest } from "../../../functions/_lib/handler";
import type { AiFunctionEnv } from "../../../functions/_lib/security";

function makeRequest(message: string): Request {
  return new Request("https://arunika-id.pages.dev/api/ai", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://arunika-id.pages.dev",
    },
    body: JSON.stringify({ message, pageContext: { pathname: "/" } }),
  });
}

const TEST_ENV: AiFunctionEnv = {
  AI_ALLOWED_ORIGINS: "https://arunika-id.pages.dev",
  GEMINI_API_KEY: "test-gemini-key-unused",
  GROQ_API_KEY: "test-groq-key-unused",
};

describe("Tahap 2.1 — /api/ai National Intent Scope Guard (TDD)", () => {
  const nationalCases = [
    "10 kabupaten termiskin di Indonesia",
    "5 provinsi termiskin",
    "3 provinsi dengan pendidikan tertinggi",
    "10 kota dengan kemiskinan terendah",
    "provinsi dengan kemiskinan di bawah 5 persen",
    "ranking kemiskinan seluruh Indonesia",
    "daerah dengan RLS tertinggi",
    "Berapa kemiskinan Kota Surabaya 2025?",
  ];

  for (const q of nationalCases) {
    it(`blocks "${q}" deterministically with 0 LLM calls and zero Lampung leak`, async () => {
      const fetchSpy = vi.fn<typeof fetch>(() => {
        throw new Error("LLM provider MUST NOT be called for national/non-Lampung query");
      });
      const resp = await handleAiRequest(makeRequest(q), TEST_ENV, { fetchImpl: fetchSpy });
      expect(resp.status).toBe(200);
      expect(resp.headers.get("X-Lampung-AI-Provider")).toBe("deterministic");
      expect(fetchSpy).not.toHaveBeenCalled();

      const body = (await resp.json()) as { status: string; summary: string };
      expect(body.status).toBe("out_of_scope");
      expect(body.summary.toLowerCase()).not.toMatch(/pesawaran|tanggamus|bandar lampung|lampung selatan|10,93/);
    });
  }

  it("allows valid Lampung province query without blocking as national", async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ error: "mock_offline" }), { status: 503 });
    });
    const resp = await handleAiRequest(
      makeRequest("Berapa kemiskinan Lampung 2025?"),
      TEST_ENV,
      { fetchImpl: fetchSpy }
    );
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as { status: string; summary: string };
    expect(body.status).toBe("ok");
    expect(body.summary.toLowerCase()).toContain("lampung");
  });

  it("allows valid Lampung regency query (Pesawaran 2025) and returns 10,93%", async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ error: "mock_offline" }), { status: 503 });
    });
    const resp = await handleAiRequest(
      makeRequest("Berapa kemiskinan Pesawaran 2025?"),
      TEST_ENV,
      { fetchImpl: fetchSpy }
    );
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as { status: string; summary: string };
    expect(body.status).toBe("ok");
    expect(body.summary).toContain("Pesawaran");
    expect(body.summary).toContain("10,93");
  });

  const explicitLampungRankingCases = [
    "5 kabupaten termiskin di Lampung",
    "3 kota dengan kemiskinan terendah di Lampung",
  ];

  for (const q of explicitLampungRankingCases) {
    it(`lets explicit Lampung ranking "${q}" bypass the national scope guard into the Lampung engine`, async () => {
      const fetchSpy = vi.fn<typeof fetch>(async () => {
        return new Response(JSON.stringify({ error: "mock_offline" }), { status: 503 });
      });
      const resp = await handleAiRequest(makeRequest(q), TEST_ENV, { fetchImpl: fetchSpy });
      expect(resp.status).toBe(200);
      const body = (await resp.json()) as { status: string; summary: string };
      // Must NOT be blocked as national/cross-region scope refusal
      expect(body.summary).not.toContain("merupakan analisis atau peringkat tingkat nasional/lintas wilayah");
      expect(body.summary).not.toContain("di luar cakupan endpoint regional Lampung");
    });
  }
});
