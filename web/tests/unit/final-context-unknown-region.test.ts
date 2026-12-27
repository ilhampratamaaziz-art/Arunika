import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AiClientHistoryTurn } from "@/lib/ai-client/api-client";
import { resolveLatestValidQuestion } from "@/lib/ai/latest-question-resolver";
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

async function simulatePipelineTurn(
  rawMessage: string,
  history: AiClientHistoryTurn[]
) {
  const iso = resolveLatestValidQuestion(rawMessage);
  const effectiveQuery = iso.effectiveQuery;
  const regHit = await tryAnswerNationalRegencyQueryAsync(effectiveQuery, history, {
    loader: diskLoader,
  });
  const response = regHit ?? tryHandleNationalQuery(effectiveQuery, history);
  history.push({ role: "user", content: effectiveQuery });
  if (response) {
    history.push({ role: "assistant", content: response.summary });
  }
  return { effectiveQuery, response };
}

describe("Final Context & Unknown-Region Verification", () => {
  it("Skenario A (Lampung 3-turn): Pesawaran -> kalau pendidikannya? -> bandingkan dengan Metro", async () => {
    const history: AiClientHistoryTurn[] = [];

    // Turn 1: Pesawaran kemiskinan (resolved to Kab. Pesawaran 1809)
    const r1 = resolveRegionAndIndicator("berapa kemiskinan di Pesawaran?", { defaultYear: 2025 });
    expect(r1.status).toBe("resolved");
    if (r1.status === "resolved") {
      expect(r1.region.bpsCode).toBe("1809");
      expect(r1.indicator.id).toBe("kemiskinan");
    }
    history.push({ role: "user", content: "berapa kemiskinan di Pesawaran?" });
    history.push({ role: "assistant", content: "Kemiskinan Kab. Pesawaran 2025 sebesar 10,93%." });

    // Turn 2: kalau pendidikannya? -> keeps Pesawaran, switches to RLS (8,01 Tahun), NOT poverty
    const t2 = await simulatePipelineTurn("kalau pendidikannya?", history);
    expect(t2.response?.status).toBe("ok");
    expect(t2.response?.summary).toContain("PESAWARAN");
    expect(t2.response?.summary).toContain("8,01");
    expect(t2.response?.summary).not.toContain("10,93%");

    // Turn 3: bandingkan dengan Metro -> Pesawaran vs Kota Metro on RLS
    const t3 = await simulatePipelineTurn("bandingkan dengan Metro", history);
    expect(t3.response?.status).toBe("ok");
    expect(t3.response?.summary).toContain("PESAWARAN");
    expect(t3.response?.summary).toContain("8,01");
    expect(t3.response?.summary).toContain("KOTA METRO");
    expect(t3.response?.summary).toContain("11,19");
    expect(t3.response?.summary).toContain("RLS");
  });

  it("Skenario B (Non-Lampung 3-turn): Kota Bandung -> kalau pendidikannya? -> bandingkan dengan Kota Surabaya", async () => {
    const history: AiClientHistoryTurn[] = [];

    // Turn 1: Kota Bandung kemiskinan (asks year or uses explicit 2025)
    const t1 = await simulatePipelineTurn("berapa kemiskinan di Kota Bandung 2025?", history);
    expect(t1.response?.status).toBe("ok");
    expect(t1.response?.summary).toContain("KOTA BANDUNG");
    expect(t1.response?.summary).toContain("3,78%");

    // Turn 2: kalau pendidikannya? -> keeps Kota Bandung, switches to RLS
    const t2 = await simulatePipelineTurn("kalau pendidikannya?", history);
    expect(t2.response?.status).toBe("ok");
    expect(t2.response?.summary).toContain("KOTA BANDUNG");
    expect(t2.response?.summary).toContain("RLS");
    expect(t2.response?.summary).not.toContain("3,78%");
    expect(t2.response?.summary).not.toContain("10,00%");

    // Turn 3: bandingkan dengan Kota Surabaya -> Kota Bandung vs Kota Surabaya on RLS
    const t3 = await simulatePipelineTurn("bandingkan dengan Kota Surabaya", history);
    expect(t3.response?.status).toBe("ok");
    expect(t3.response?.summary).toContain("KOTA BANDUNG");
    expect(t3.response?.summary).toContain("KOTA SURABAYA");
    expect(t3.response?.summary).toContain("RLS");
    expect(t3.response?.summary).not.toContain("10,00%");
    expect(t3.response?.summary).not.toContain("KAB. BANDUNG");
  });

  it("rejects all 3 fictitious unknown regions with varied phrasing (never falls back to Lampung)", () => {
    const cases = [
      "berapa angka kemiskinan untuk Atlantis dong",
      "Wakanda kemiskinannya berapa?",
      "tolong cek pendidikan di Gotham",
    ];
    for (const q of cases) {
      const resolved = resolveRegionAndIndicator(q);
      expect(resolved.status, `Expected not_found for "${q}"`).toBe("not_found");

      const nat = tryHandleNationalQuery(q);
      expect(nat?.status, `Expected clarification_required for "${q}"`).toBe("clarification_required");
      expect(nat?.mode, `Expected clarification mode for "${q}"`).toBe("clarification");
      expect(nat?.summary).not.toContain("10,00%");
      expect(nat?.summary).not.toContain("10,93%");
    }
  });

  it("preserves exact resolution for real comparator regions (zero false positives)", () => {
    const p1 = resolveRegionAndIndicator("berapa angka kemiskinan untuk Pesawaran dong", { defaultYear: 2025 });
    expect(p1.status).toBe("resolved");
    if (p1.status === "resolved") {
      expect(p1.region.bpsCode).toBe("1809");
      expect(p1.indicator.id).toBe("kemiskinan");
    }

    const p2 = resolveRegionAndIndicator("Kota Metro kemiskinannya berapa?", { defaultYear: 2025 });
    expect(p2.status).toBe("resolved");
    if (p2.status === "resolved") {
      expect(p2.region.bpsCode).toBe("1872");
      expect(p2.indicator.id).toBe("kemiskinan");
    }

    const p3 = resolveRegionAndIndicator("tolong cek pendidikan di Depok", { defaultYear: 2025 });
    expect(p3.status).toBe("resolved");
    if (p3.status === "resolved") {
      expect(p3.region.bpsCode).toBe("3276");
      expect(p3.indicator.id).toBe("rls");
    }
  });
});
