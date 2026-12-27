import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import {
  tryAnswerNationalRegencyQueryAsync,
  type ProvinceRegencyFile,
} from "@/lib/ai/national-regency-retrieval";
import {
  answerScopedRegionalAi,
  type ProvinceChunkPayload,
} from "@/components/regional/NationalRegionalExplorer";
import { resolveLatestValidQuestion } from "@/lib/ai/latest-question-resolver";

const regencyDir = path.resolve(process.cwd(), "public/data/regencies");

async function diskLoader(provCode: string): Promise<ProvinceRegencyFile | null> {
  const filePath = path.join(regencyDir, `${provCode}.json`);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as ProvinceRegencyFile;
}

function loadChunk(provCode: string): ProvinceChunkPayload {
  const filePath = path.join(regencyDir, `${provCode}.json`);
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as ProvinceChunkPayload;
}

describe("Critical AI Bug Fix — Section H (15 Required Regression Cases)", () => {
  it("1. '5 kabupaten termiskin di Jawa Timur' -> exact 5 kabupaten from Jawa Timur", () => {
    const res = tryHandleNationalQuery("5 kabupaten termiskin di Jawa Timur");
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("Jawa Timur");
    expect(res?.comparisonTable?.rows).toHaveLength(5);
    for (const row of res?.comparisonTable?.rows ?? []) {
      expect(row[2]).toBe("Jawa Timur");
      expect(row[1]).toMatch(/^KAB\./);
    }
  });

  it("2. '3 kota termiskin di Jawa Barat' -> exact 3 kota from Jawa Barat", () => {
    const res = tryHandleNationalQuery("3 kota termiskin di Jawa Barat");
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("Jawa Barat");
    expect(res?.comparisonTable?.rows).toHaveLength(3);
    for (const row of res?.comparisonTable?.rows ?? []) {
      expect(row[2]).toBe("Jawa Barat");
      expect(row[1]).toMatch(/^KOTA /);
    }
  });

  it("Bonus B: 'kemiskinan Jawa Timur dan 5 kabupaten termiskinnya' includes Jatim + 5 kab Jatim", () => {
    const res = tryHandleNationalQuery("kemiskinan Jawa Timur dan 5 kabupaten termiskinnya");
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("Jawa Timur");
    expect(res?.summary).toContain("9,50%");
    expect(res?.comparisonTable?.rows).toHaveLength(5);
    for (const row of res?.comparisonTable?.rows ?? []) {
      expect(row[2]).toBe("Jawa Timur");
    }
  });

  it("Bonus B: 'kabupaten mana yang kemiskinannya paling turun sejak 2021?' refuses national substitute", () => {
    const res = tryHandleNationalQuery("kabupaten mana yang kemiskinannya paling turun sejak 2021?");
    expect(res?.status).toBe("out_of_scope");
    expect(res?.summary).not.toContain("Bengkulu");
    expect(res?.summary).not.toContain("1,67 pp");
  });

  it("3 & 4. Unknown places Atlantis & Wakanda -> not_found (clarification_required, never Lampung)", () => {
    const atl = tryHandleNationalQuery("kemiskinan Atlantis 2025");
    expect(atl?.status).toBe("clarification_required");
    expect(atl?.mode).toBe("clarification");
    expect(atl?.summary).not.toContain("10,00%");

    const wak = tryHandleNationalQuery("kemiskinan Wakanda");
    expect(wak?.status).toBe("clarification_required");
    expect(wak?.mode).toBe("clarification");
    expect(wak?.summary).not.toContain("10,00%");
  });

  it("5. 'daerah saya miskin tidak?' -> asks for region clarification", () => {
    const res = tryHandleNationalQuery("daerah saya miskin tidak?");
    expect(res?.status).toBe("clarification_required");
    expect(res?.summary.toLowerCase()).toContain("wilayah");
  });

  it("6 & 7. Non-statistical trivia -> out_of_scope (never Lampung default)", () => {
    const pres = tryHandleNationalQuery("siapa presiden Indonesia?");
    expect(pres?.status).toBe("out_of_scope");
    expect(pres?.summary).not.toContain("10,00%");

    const resep = tryHandleNationalQuery("resep nasi goreng");
    expect(resep?.status).toBe("out_of_scope");
    expect(resep?.summary).not.toContain("10,00%");
  });

  it("8. 'brp kemiskinan sby' -> defaults to 2025, follow-up '2025' still resolves to Kota Surabaya 2025 (3,56%)", async () => {
    const step1 = await tryAnswerNationalRegencyQueryAsync("brp kemiskinan sby", [], {
      loader: diskLoader,
    });
    expect(step1?.status).toBe("ok");
    expect(step1?.summary).toContain("KOTA SURABAYA");
    expect(step1?.summary).toContain("2025");
    expect(step1?.summary).toContain("3,56%");

    const step2 = await tryAnswerNationalRegencyQueryAsync(
      "2025",
      [
        { role: "user", content: "brp kemiskinan sby" },
        { role: "assistant", content: step1!.summary },
      ],
      { loader: diskLoader }
    );
    expect(step2?.status).toBe("ok");
    expect(step2?.summary).toContain("KOTA SURABAYA");
    expect(step2?.summary).toContain("3,56%");
    expect(step2?.summary).toContain("2025");
  });

  it("11. 'bandingkan kemiskinan Kota Bandung dan Kota Surabaya 2025' returns both exact values", async () => {
    const res = await tryAnswerNationalRegencyQueryAsync(
      "bandingkan kemiskinan Kota Bandung dan Kota Surabaya 2025",
      [],
      { loader: diskLoader }
    );
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("KOTA BANDUNG");
    expect(res?.summary).toContain("3,78%");
    expect(res?.summary).toContain("KOTA SURABAYA");
    expect(res?.summary).toContain("3,56%");
    expect(res?.summary).not.toContain("KAB. BANDUNG");
  });

  it("12. 'tren kemiskinan Surabaya' returns full 2021–2025 series", async () => {
    const res = await tryAnswerNationalRegencyQueryAsync(
      "tren kemiskinan Surabaya",
      [],
      { loader: diskLoader }
    );
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("KOTA SURABAYA");
    expect(res?.summary).toContain("5,23%");
    expect(res?.summary).toContain("3,56%");
    expect(res?.comparisonTable?.rows).toHaveLength(5);
  });

  it("13. Scoped regional AI: 'kemiskinan Depok 2021' overrides UI year 2025 -> 2,58%", () => {
    const jabar = loadChunk("32");
    const ans = answerScopedRegionalAi("kemiskinan Depok 2021", jabar, "kemiskinan", 2025, []);
    expect(ans).toContain("KOTA DEPOK");
    expect(ans).toContain("2021");
    expect(ans).toContain("2,58%");
  });

  it("14. Scoped regional AI: 'kalau pendidikan Pesawaran?' overrides UI indicator kemiskinan -> RLS 8,01", () => {
    const lpg = loadChunk("18");
    const ans = answerScopedRegionalAi("kalau pendidikan Pesawaran?", lpg, "kemiskinan", 2025, []);
    expect(ans).toContain("PESAWARAN");
    expect(ans).toContain("8,01");
    expect(ans).not.toContain("10,93%");
  });

  it("15. Scoped regional AI: '3 kabupaten termiskin' returns exact 3 kabupaten (no kota)", () => {
    const lpg = loadChunk("18");
    const ans = answerScopedRegionalAi("3 kabupaten termiskin", lpg, "kemiskinan", 2025, []);
    expect(ans).toContain("tepat 3 kabupaten");
    expect(ans).not.toContain("KOTA ");
  });

  it("Bug G: Bali UHH tied rank formats cleanly as 'peringkat bersama' (no raw #4.5/38)", () => {
    const res = tryHandleNationalQuery("Berapa UHH Provinsi Bali tahun 2025?");
    expect(res?.status).toBe("ok");
    expect(res?.summary).not.toMatch(/#\d+\.\d+\/38/);
    if (res?.summary.includes(",5/38")) {
      expect(res.summary).toContain("peringkat bersama");
    }
  });
});

describe("Section I — Existing Good Behavior Regression Guard", () => {
  it("keeps multiline junk + x=87>9 + kemiskinan lampung 2025 = 10,00%, jkt = 4,28%, Bengkulu -3,14 pp, pengangguran refusal, Papua causal refusal", () => {
    const multi = resolveLatestValidQuestion("aku belum makan\nx=87>9\n\nkemiskinan lampung tahun 2025");
    expect(tryHandleNationalQuery(multi.effectiveQuery)?.summary).toContain("10,00%");
    expect(tryHandleNationalQuery("brp kemiskinan jkt")?.summary).toContain("4,28%");
    expect(tryHandleNationalQuery("10 kabupaten termiskin di Indonesia")?.comparisonTable?.rows).toHaveLength(10);
    const bkl = tryHandleNationalQuery("provinsi mana yang kemiskinannya paling turun sejak 2021?");
    expect(bkl?.summary).toContain("Bengkulu");
    expect(bkl?.summary).toContain("3,14 pp");
    expect(tryHandleNationalQuery("berapa pengangguran di Bogor?")?.status).toBe("out_of_scope");
    expect(tryHandleNationalQuery("kenapa Papua Pegunungan miskin?")?.summary).toContain("deskriptif");
  });
});
