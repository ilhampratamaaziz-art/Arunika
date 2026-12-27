import { describe, expect, it } from "vitest";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import { handleAiRequest } from "../../../functions/_lib/handler";
import type { AiFunctionEnv } from "../../../functions/_lib/security";

const TEST_ENV: AiFunctionEnv = {
  AI_ALLOWED_ORIGINS: "https://arunika-id.pages.dev",
};

describe("Tahap 2 — AI Answer Engine Correction (TDD)", () => {
  describe("P0-A — Arah Tren (12+ skenario)", () => {
    it("1. Kemiskinan paling turun sejak 2021 -> Bengkulu, turun 3,14 pp (bukan 'peningkatan')", () => {
      const res = tryHandleNationalQuery("provinsi mana yang kemiskinannya paling turun sejak 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Bengkulu");
      expect(res?.summary).toContain("3,14");
      expect(res?.summary.toLowerCase()).toContain("penurunan");
      expect(res?.summary.toLowerCase()).not.toContain("peningkatan absolut kemiskinan terbesar");
    });

    it("2. Pendidikan (RLS) paling meningkat sejak 2021 -> Nusa Tenggara Barat, naik 0,83 tahun", () => {
      const res = tryHandleNationalQuery("provinsi mana yang pendidikannya paling meningkat sejak 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Nusa Tenggara Barat");
      expect(res?.summary).toContain("0,83");
      expect(res?.summary.toLowerCase()).toContain("peningkatan");
    });

    it("3. Nasional: Kemiskinan naik sejak 2021 -> mengembalikan Kepulauan Bangka Belitung (+0,10 pp), bukan wilayah penurunan", () => {
      const res = tryHandleNationalQuery("provinsi mana yang kemiskinannya naik sejak 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Kepulauan Bangka Belitung");
      expect(res?.summary).toContain("0,10");
      expect(res?.summary.toLowerCase()).toContain("peningkatan");
      expect(res?.summary).not.toContain("Bengkulu");
    });

    it("4. Nasional: RLS turun sejak 2021 -> tidak mengambil wilayah peningkatan", () => {
      const res = tryHandleNationalQuery("provinsi mana yang rls turun sejak 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary.toLowerCase()).toMatch(/tidak ditemukan|tidak ada|0 dari 32/);
      expect(res?.summary).not.toContain("Nusa Tenggara Barat");
    });

    it("5. Nasional: UHH naik sejak 2021", () => {
      const res = tryHandleNationalQuery("provinsi mana yang uhh paling naik sejak 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary.toLowerCase()).toMatch(/peningkatan|naik/);
    });

    it("6. Nasional: UHH turun sejak 2021 -> tidak mengambil wilayah peningkatan", () => {
      const res = tryHandleNationalQuery("provinsi mana yang uhh turun sejak 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary.toLowerCase()).toMatch(/tidak ditemukan|tidak ada|0 dari 32|penurunan/);
    });

    it("7. Provinsi Lampung: tren kemiskinan, RLS, dan UHH 2021-2025 sesuai tanda delta", () => {
      const pov = tryHandleNationalQuery("tren kemiskinan Lampung 2021 sampai 2025");
      expect(pov?.status).toBe("ok");
      expect(pov?.summary.toLowerCase()).toMatch(/turun|menurun|penurunan/);

      const rls = tryHandleNationalQuery("tren RLS Lampung 2021 sampai 2025");
      expect(rls?.status).toBe("ok");
      expect(rls?.summary.toLowerCase()).toMatch(/naik|meningkat|peningkatan/);

      const uhh = tryHandleNationalQuery("tren UHH Lampung 2021 sampai 2025");
      expect(uhh?.status).toBe("ok");
      expect(uhh?.summary.toLowerCase()).toMatch(/naik|meningkat|peningkatan/);
    });

    it("8. Nasional: apakah pendidikan membaik sejak 2021?", () => {
      const res = tryHandleNationalQuery("apakah pendidikan membaik sejak 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("RLS");
      expect(res?.summary).toContain("2021");
    });

    it("9. Adversarial: provinsi yang kemiskinannya tidak turun -> Kepulauan Bangka Belitung (+0,10 pp)", () => {
      const res = tryHandleNationalQuery("provinsi yang kemiskinannya tidak turun sejak 2021");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Kepulauan Bangka Belitung");
      expect(res?.summary).toContain("+0,10");
      expect(res?.summary).not.toContain("Bengkulu");
    });
  });

  describe("P0-C — Ranking, Jumlah, Level Wilayah & Threshold", () => {
    it("3 provinsi dengan pendidikan tertinggi -> tepat 3 provinsi diurutkan turun", () => {
      const res = tryHandleNationalQuery("3 provinsi dengan pendidikan tertinggi");
      expect(res?.status).toBe("ok");
      expect(res?.comparisonTable?.rows).toHaveLength(3);
      expect(res?.summary).toContain("RLS");
      expect(res?.comparisonTable?.rows[0]?.[1]).toBe("DKI Jakarta");
    });

    it("10 kabupaten termiskin di Indonesia -> tepat 10 kabupaten (tanpa kota/provinsi)", () => {
      const res = tryHandleNationalQuery("10 kabupaten termiskin di Indonesia");
      expect(res?.status).toBe("ok");
      expect(res?.comparisonTable?.rows).toHaveLength(10);
      for (const row of res?.comparisonTable?.rows ?? []) {
        const name = row[1] ?? "";
        expect(name.toUpperCase()).toMatch(/^KAB/);
        expect(name.toUpperCase()).not.toMatch(/^KOTA\b/);
      }
    });

    it("3 kabupaten dengan RLS tertinggi -> tepat 3 kabupaten", () => {
      const res = tryHandleNationalQuery("3 kabupaten dengan RLS tertinggi");
      expect(res?.status).toBe("ok");
      expect(res?.comparisonTable?.rows).toHaveLength(3);
      for (const row of res?.comparisonTable?.rows ?? []) {
        expect((row[1] ?? "").toUpperCase()).toMatch(/^KAB/);
      }
    });

    it("10 kota dengan kemiskinan terendah -> tepat 10 kota terurut ascending (nilai terkecil dulu)", () => {
      const res = tryHandleNationalQuery("10 kota dengan kemiskinan terendah");
      expect(res?.status).toBe("ok");
      expect(res?.summary.toLowerCase()).toContain("terendah");
      const rows = res?.comparisonTable?.rows ?? [];
      expect(rows).toHaveLength(10);
      for (const row of rows) {
        expect((row[1] ?? "").toUpperCase()).toMatch(/^KOTA\b/);
      }
      const parsePct = (s: string) => Number(s.replace(/[^\d,]/g, "").replace(",", "."));
      expect(parsePct(rows[0]?.[4] ?? "99")).toBeLessThanOrEqual(parsePct(rows[9]?.[4] ?? "0"));
      expect(parsePct(rows[0]?.[4] ?? "99")).toBeLessThan(5);
    });

    it("10 kabupaten termiskin tahun 2022 -> ditolak (tidak substitusi snapshot 2025)", () => {
      const res = tryHandleNationalQuery("10 kabupaten termiskin di Indonesia tahun 2022");
      expect(res?.status).toBe("out_of_scope");
      expect(res?.summary).toContain("2022");
      expect(res?.summary).toContain("2025");
      expect(res?.comparisonTable).toBeUndefined();
    });

    it("5 provinsi termiskin -> tepat 5 provinsi", () => {
      const res = tryHandleNationalQuery("5 provinsi termiskin");
      expect(res?.status).toBe("ok");
      expect(res?.comparisonTable?.rows).toHaveLength(5);
    });

    it("provinsi dengan kemiskinan di bawah 5 persen -> tepat 4 provinsi", () => {
      const res = tryHandleNationalQuery("provinsi dengan kemiskinan di bawah 5 persen");
      expect(res?.status).toBe("ok");
      expect(res?.comparisonTable?.rows).toHaveLength(4);
    });

    it("semua provinsi dengan RLS di atas 10 tahun -> seluruh hasil memenuhi > 10", () => {
      const res = tryHandleNationalQuery("semua provinsi dengan RLS di atas 10 tahun");
      expect(res?.status).toBe("ok");
      expect((res?.comparisonTable?.rows.length ?? 0)).toBeGreaterThan(0);
      for (const row of res?.comparisonTable?.rows ?? []) {
        const val = Number((row[3] ?? "").replace(/[^\d,]/g, "").replace(",", "."));
        expect(val).toBeGreaterThan(10);
      }
    });

    it("provinsi dengan UHH tertinggi -> DKI Jakarta", () => {
      const res = tryHandleNationalQuery("provinsi dengan UHH tertinggi");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("DKI Jakarta");
    });

    it("filter ambang kosong: provinsi dengan kemiskinan di bawah 1 persen", () => {
      const res = tryHandleNationalQuery("provinsi dengan kemiskinan di bawah 1 persen");
      expect(res?.status).toBe("ok");
      expect(res?.summary.toLowerCase()).toMatch(/tidak ada|0/);
    });
  });

  describe("P0-E — Pertanyaan Sebab (Non-Kausal)", () => {
    it("kenapa Papua Pegunungan miskin? -> menjelaskan batas deskriptif + angka aktual 30,03%", () => {
      const res = tryHandleNationalQuery("kenapa Papua Pegunungan miskin?");
      expect(res?.status).toBe("ok");
      expect(res?.summary.toLowerCase()).toMatch(/penyebab|sebab/);
      expect(res?.summary.toLowerCase()).toContain("deskriptif");
      expect(res?.summary).toContain("Papua Pegunungan");
      expect(res?.summary).toContain("30,03");
      expect(res?.summary).toContain("2025");
    });
  });

  describe("Regression Mandatory 8–16", () => {
    it("Lampung 2025 = 10,00%; JKT = 4,28%; Pesawaran via /api/ai = 10,93%", async () => {
      expect(tryHandleNationalQuery("Berapa kemiskinan Lampung 2025?")?.summary).toContain("10,00%");
      const jkt = tryHandleNationalQuery("brp kemiskinan jkt");
      expect(jkt?.summary).toContain("DKI Jakarta");
      expect(jkt?.summary).toContain("4,28%");

      const req = new Request("https://arunika-id.pages.dev/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://arunika-id.pages.dev" },
        body: JSON.stringify({ message: "Berapa kemiskinan Pesawaran 2025?", pageContext: { pathname: "/" } }),
      });
      const resp = await handleAiRequest(req, TEST_ENV);
      const body = (await resp.json()) as { status: string; summary: string };
      expect(body.status).toBe("ok");
      expect(body.summary).toContain("10,93");
    });

    it("pengangguran jkt, tahun 2019, halo, Bandung/Bogor ambigu, Surabaya isolation, Papua null", () => {
      expect(tryHandleNationalQuery("berapa pengangguran di jkt")?.status).toBe("out_of_scope");
      expect(tryHandleNationalQuery("kemiskinan Jawa Barat 2019")?.status).toBe("out_of_scope");
      expect(tryHandleNationalQuery("halo")?.summary).toContain("38 provinsi");
      expect(tryHandleNationalQuery("kemiskinan Bandung 2025")?.status).toBe("clarification_required");
      expect(tryHandleNationalQuery("kemiskinan Bogor 2025")?.status).toBe("clarification_required");
      expect(tryHandleNationalQuery("kemiskinan Kota Surabaya 2025")?.summary).not.toContain("10,00%");
      expect(tryHandleNationalQuery("kemiskinan Papua Pegunungan 2022")?.summary.toLowerCase()).toContain("null");
    });
  });

  describe("P0 Trend Change Ranking Intent (noun & verb forms)", () => {
    it("routes 'Provinsi dengan penurunan kemiskinan terbesar 2021-2025?' to Bengkulu (-3,14 pp), not national aggregate", () => {
      const res = tryHandleNationalQuery("Provinsi dengan penurunan kemiskinan terbesar 2021-2025?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Bengkulu");
      expect(res?.summary).toContain("3,14 pp");
      expect(res?.summary).not.toContain("1,67 pp");
    });

    it("routes 'Provinsi dengan peningkatan kemiskinan terbesar 2021-2025?' strictly by increase direction", () => {
      const res = tryHandleNationalQuery("Provinsi dengan peningkatan kemiskinan terbesar 2021-2025?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Kepulauan Bangka Belitung");
      expect(res?.summary).toContain("0,10 pp");
    });

    it("routes 'Provinsi dengan peningkatan RLS terbesar 2021-2025?' to NTB (+0,83 Tahun), not national aggregate", () => {
      const res = tryHandleNationalQuery("Provinsi dengan peningkatan RLS terbesar 2021-2025?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Nusa Tenggara Barat");
      expect(res?.summary).toContain("0,83 Tahun");
      expect(res?.summary).not.toContain("+0,53 Tahun");
    });

    it("handles RLS decrease, UHH increase, and UHH decrease without substituting opposite direction", () => {
      const rlsDec = tryHandleNationalQuery("Provinsi dengan penurunan RLS terbesar 2021–2025?");
      expect(rlsDec?.status).toBe("ok");
      expect(rlsDec?.summary).toMatch(/tidak ditemukan|0 dari|penurunan absolut/i);

      const uhhInc = tryHandleNationalQuery("Provinsi dengan peningkatan UHH terbesar 2021–2025?");
      expect(uhhInc?.status).toBe("ok");
      expect(uhhInc?.summary).toContain("peningkatan absolut");
      expect(uhhInc?.summary).toContain("Umur Harapan Hidup");

      const uhhDec = tryHandleNationalQuery("Provinsi dengan penurunan UHH terbesar 2021–2025?");
      expect(uhhDec?.status).toBe("ok");
      expect(uhhDec?.summary).toMatch(/tidak ditemukan|0 dari|penurunan absolut/i);
    });

    it("handles variations with 'paling', 'tertinggi', and without 'mana', while keeping national aggregate trend separate", () => {
      const v1 = tryHandleNationalQuery("provinsi penurunan kemiskinan paling besar 2021-2025");
      expect(v1?.summary).toContain("Bengkulu");

      const v2 = tryHandleNationalQuery("provinsi dengan kenaikan RLS tertinggi 2021-2025");
      expect(v2?.summary).toContain("Nusa Tenggara Barat");

      const agg = tryHandleNationalQuery("Bagaimana tren rata-rata nasional kemiskinan Indonesia 2021-2025?");
      expect(agg?.status).toBe("ok");
      expect(agg?.summary).toContain("1,67 pp");
      expect(agg?.summary).toContain("Indonesia");
    });
  });
});
