import { describe, expect, it } from "vitest";
import { handleAiRequest } from "../../../functions/_lib/handler";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import { routeUserQuery } from "@/lib/ai/intent-router";
import { narrateRouteBoundary } from "@/lib/ai/deterministic-narrator";

const EXPECTED_REFUSAL =
  "Maaf, pertanyaan tersebut berada di luar cakupan analisis ARUNIKA. ARUNIKA berfokus pada data pembangunan Indonesia, termasuk kemiskinan, pendidikan, kesehatan, serta perbandingan antarprovinsi dan kabupaten/kota berdasarkan dataset yang tersedia.";

const TEST_ENV = {
  AI_ALLOWED_ORIGINS: "https://arunika-id.pages.dev",
  GEMINI_API_KEY: "unused-test-key",
  GROQ_API_KEY: "unused-test-key",
};

function makeApiRequest(message: string, pathname = "/") {
  return new Request("https://arunika-id.pages.dev/api/ai", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://arunika-id.pages.dev",
    },
    body: JSON.stringify({ message, pageContext: { pathname } }),
  });
}

describe("Final National Scope Consistency Copy", () => {
  it("refuses non-dataset general knowledge queries with national ARUNIKA positioning (0 LLM calls)", async () => {
    const fetchSpy = () => {
      throw new Error("LLM provider MUST NOT be called for out-of-scope query");
    };

    for (const q of ["Siapa menteri keuangan?", "Apa ibu kota Indonesia?"]) {
      const route = routeUserQuery(q, { pathname: "/" });
      if (route.status !== "routed") {
        const narrated = narrateRouteBoundary(route);
        expect(narrated.summary).not.toMatch(/khusus.*lampung|data pembangunan provinsi lampung/i);
        if (route.status === "out_of_scope") {
          expect(narrated.summary).toBe(EXPECTED_REFUSAL);
        }
      }

      const apiRes = await handleAiRequest(makeApiRequest(q, "/"), TEST_ENV, {
        fetchImpl: fetchSpy,
      });
      const body = (await apiRes.json()) as {
        status: string;
        mode: string;
        summary: string;
      };
      expect(body.summary).not.toMatch(/khusus.*lampung|data pembangunan provinsi lampung/i);
      expect(["out_of_scope", "clarification_required"]).toContain(body.status);
      if (body.status === "out_of_scope") {
        expect(body.mode).toBe("scope_refusal");
        expect(body.summary).toBe(EXPECTED_REFUSAL);
      }
    }
  });

  it("asks for clarification for 'Kemiskinan Hogwarts.' without Lampung data or LLM calls", async () => {
    const fetchSpy = () => {
      throw new Error("LLM provider MUST NOT be called for unknown region query");
    };

    const nat = tryHandleNationalQuery("Kemiskinan Hogwarts.");
    expect(nat?.status).toBe("clarification_required");
    expect(nat?.mode).toBe("clarification");
    expect(nat?.summary).not.toMatch(/10,00%|10,93%|khusus.*lampung/i);

    const apiRes = await handleAiRequest(makeApiRequest("Kemiskinan Hogwarts.", "/"), TEST_ENV, {
      fetchImpl: fetchSpy,
    });
    const body = (await apiRes.json()) as { status: string; mode: string; summary: string };
    expect(body.status).toBe("clarification_required");
    expect(body.mode).toBe("clarification");
    expect(body.summary).not.toMatch(/10,00%|10,93%|khusus.*lampung/i);
  });

  it("keeps valid Lampung regency query 'Kemiskinan di Pesawaran.' working", async () => {
    const apiRes = await handleAiRequest(
      makeApiRequest("Kemiskinan di Pesawaran.", "/"),
      { AI_ALLOWED_ORIGINS: "https://arunika-id.pages.dev" }
    );
    const body = (await apiRes.json()) as { status: string; summary: string };
    expect(body.status).toBe("ok");
    expect(body.summary).toContain("Pesawaran");
    expect(body.summary).toContain("10,93");
  });

  it("keeps supported national queries working ('Bandingkan Jawa Barat dan Jawa Tengah.', 'Berapa RLS Indonesia?')", () => {
    const cmp = tryHandleNationalQuery("Bandingkan Jawa Barat dan Jawa Tengah.");
    expect(cmp?.status).toBe("ok");
    expect(cmp?.summary).toContain("Jawa Barat");
    expect(cmp?.summary).toContain("Jawa Tengah");

    const rls = tryHandleNationalQuery("Berapa RLS Indonesia?");
    expect(rls?.status).toBe("ok");
    expect(rls?.summary.toLowerCase()).toContain("rls");
    expect(rls?.summary.toLowerCase()).toContain("indonesia");
  });
});
