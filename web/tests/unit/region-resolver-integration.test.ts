import { describe, expect, it } from "vitest";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import { resolveRegionAndIndicator } from "@/lib/ai/region-indicator-resolver";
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
};

describe("Tahap 1.1 — Cross-Path Resolver Integration Regression", () => {
  it("handles non-standard BPS prefix 'KAB TIMOR TENGAH SELATAN' (BPS 5304)", () => {
    const res = resolveRegionAndIndicator("kemiskinan Kabupaten Timor Tengah Selatan 2025");
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.region.bpsCode).toBe("5304");
      expect(res.region.kind).toBe("regency");
    }
  });

  describe("1. Main Assistant (tryHandleNationalQuery)", () => {
    it("never answers Kota Surabaya (with or without year, or alias 'sby') with Lampung data", () => {
      for (const q of ["Berapa kemiskinan Kota Surabaya 2025?", "brp kemiskinan sby"]) {
        const res = tryHandleNationalQuery(q);
        expect(res).not.toBeNull();
        expect(res?.status).toBe("out_of_scope");
        expect(res?.summary).toContain("KOTA SURABAYA");
        expect(res?.summary).toContain("3578");
        expect(res?.summary).toContain("Jawa Timur");
        expect(res?.summary).toContain("/peta-interaktif/?prov=35");
      }
    });

    it("never answers DKI Jakarta with Lampung data", () => {
      const res = tryHandleNationalQuery("brp kemiskinan jkt");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("DKI Jakarta");
      expect(res?.summary).toContain("4,28%");
    });

    it("asks clarification for ambiguous Bandung and Bogor without Lampung fallback", () => {
      for (const name of ["Bandung", "Bogor"]) {
        const res = tryHandleNationalQuery(`kemiskinan ${name} 2025`);
        expect(res?.status).toBe("clarification_required");
        expect(res?.summary.toLowerCase()).toMatch(/kabupaten|kota/);
        expect(res?.summary.toLowerCase()).not.toContain("lampung");
      }
    });

    it("asks clarification for unknown region Kota Atlantis without Lampung fallback", () => {
      const res = tryHandleNationalQuery("kemiskinan Kota Atlantis 2025");
      expect(res?.status).toBe("clarification_required");
      expect(res?.mode).toBe("clarification");
      expect(res?.summary.toLowerCase()).not.toContain("lampung");
    });

    it("rejects unsupported indicator pengangguran without substituting poverty", () => {
      const res = tryHandleNationalQuery("pengangguran di Kota Bogor 2025");
      expect(res?.status).toBe("out_of_scope");
      expect(res?.summary.toLowerCase()).toContain("pengangguran");
    });

    it("does not default indicator-less Surabaya query to poverty", () => {
      const res = tryHandleNationalQuery("bagaimana kondisi Kota Surabaya 2025?");
      expect(res?.status).toBe("clarification_required");
      expect(res?.summary).toContain("KOTA SURABAYA");
      expect(res?.summary).toMatch(/Kemiskinan.*RLS.*UHH/i);
    });
  });

  describe("2. Cloudflare Pages Function /api/ai (handleAiRequest)", () => {
    it("blocks non-Lampung resolved Kota Surabaya from falling into Lampung engine", async () => {
      const resp = await handleAiRequest(
        makeRequest("Berapa kemiskinan Kota Surabaya 2025?"),
        TEST_ENV
      );
      expect(resp.status).toBe(200);
      expect(resp.headers.get("X-Lampung-AI-Provider")).toBe("deterministic");
      const json = (await resp.json()) as { status: string; summary: string };
      expect(json.status).toBe("out_of_scope");
      expect(json.summary).toContain("KOTA SURABAYA");
      expect(json.summary).toContain("3578");
    });

    it("returns clarification_required for ambiguous Bogor on /api/ai", async () => {
      const resp = await handleAiRequest(
        makeRequest("kemiskinan Bogor 2025"),
        TEST_ENV
      );
      const json = (await resp.json()) as { status: string; summary: string };
      expect(json.status).toBe("clarification_required");
      expect(json.summary.toLowerCase()).not.toContain("lampung");
    });

    it("asks clarification for unknown region Kota Atlantis on /api/ai", async () => {
      const resp = await handleAiRequest(
        makeRequest("kemiskinan Kota Atlantis 2025"),
        TEST_ENV
      );
      const json = (await resp.json()) as { status: string; mode: string; summary: string };
      expect(json.status).toBe("clarification_required");
      expect(json.mode).toBe("clarification");
      expect(json.summary.toLowerCase()).not.toContain("lampung");
    });

    it("rejects unsupported indicator pengangguran on /api/ai", async () => {
      const resp = await handleAiRequest(
        makeRequest("pengangguran di Kota Bogor 2025"),
        TEST_ENV
      );
      const json = (await resp.json()) as { status: string; summary: string };
      expect(json.status).toBe("out_of_scope");
      expect(json.summary.toLowerCase()).toContain("pengangguran");
    });

    it("refuses unavailable Papua Pegunungan 2022 without substitute numbers on /api/ai", async () => {
      const resp = await handleAiRequest(
        makeRequest("kemiskinan Papua Pegunungan 2022"),
        TEST_ENV
      );
      const json = (await resp.json()) as { status: string; summary: string };
      expect(json.status).toBe("out_of_scope");
      expect(json.summary.toLowerCase()).toContain("null");
    });

    it("keeps valid Lampung regency Pesawaran 2025 routed to Lampung engine", async () => {
      const resp = await handleAiRequest(
        makeRequest("Berapa kemiskinan Pesawaran 2025?"),
        TEST_ENV
      );
      expect(resp.status).toBe(200);
      const json = (await resp.json()) as { status: string; summary: string };
      expect(json.status).toBe("ok");
      expect(json.summary).toContain("Pesawaran");
    });

    it("never leaks non-Lampung unknown_indicator / ambiguous / unsupported / not_found into Lampung engine (Final 5 cases)", async () => {
      const cases = [
        { q: "Kondisi Kota Surabaya 2025?", expectStatus: "out_of_scope" },
        { q: "Bagaimana kondisi Kabupaten Bogor?", expectStatus: "out_of_scope" },
        { q: "Kondisi wilayah Bandung?", expectStatus: "clarification_required" },
        { q: "Pengangguran Kota Surabaya 2025?", expectStatus: "out_of_scope" },
        { q: "Kemiskinan Kota Atlantis 2025?", expectStatus: "clarification_required" },
      ] as const;

      for (const c of cases) {
        const nat = tryHandleNationalQuery(c.q);
        expect(nat).not.toBeNull();
        expect(["clarification_required", "out_of_scope"]).toContain(nat?.status);
        expect(nat?.summary.toLowerCase()).not.toMatch(/pesawaran|lampung selatan|tanggamus|bandar lampung/);

        const resp = await handleAiRequest(makeRequest(c.q), TEST_ENV);
        expect(resp.status).toBe(200);
        expect(resp.headers.get("X-Lampung-AI-Provider")).toBe("deterministic");
        const json = (await resp.json()) as { status: string; summary: string };
        expect(json.status).toBe(c.expectStatus);
        expect(json.summary.toLowerCase()).not.toMatch(/pesawaran|lampung selatan|tanggamus|bandar lampung/);
      }
    });
  });
});
