import { describe, expect, it } from "vitest";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import { runClientDeterministicFallback } from "@/lib/ai-client/deterministic-fallback";
import {
  getNationalBenchmarkSeries,
  getNationalHistoricalRankings,
  getNationalObservationForYear,
  getPovertyChangeCheck2021To2025,
} from "@/lib/data/national-map-helpers";

describe("ARUNIKA AI — National Historical Intelligence (2021–2025)", () => {
  // A. Dataset Coverage (34 vs 38 provinces)
  describe("A. Dataset coverage across 2021–2025", () => {
    it.each([
      [2021, "34", "10,14%"],
      [2022, "34", "9,54%"],
      [2023, "34", "9,36%"],
      [2024, "38", "9,03%"],
      [2025, "38", "8,47%"],
    ] as const)(
      "recognizes %i national poverty coverage (%s provinces, BPS RI %s)",
      (year, expectedCount, expectedBench) => {
        const res = tryHandleNationalQuery(`Bagaimana kemiskinan nasional tahun ${year}?`);
        expect(res).not.toBeNull();
        expect(res?.status).toBe("ok");
        expect(res?.summary).toContain(expectedCount);
        expect(res?.summary).toContain(expectedBench);
      }
    );

    it("answers highest RLS province in 2022 using 34-province coverage", () => {
      const res = tryHandleNationalQuery("Provinsi mana yang memiliki RLS tertinggi pada 2022?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("2022");
      expect(res?.summary).toContain("34 provinsi");
      expect(res?.summary).toContain("DKI Jakarta");
      expect(res?.summary).toContain("11,31");
      expect(res?.summary).toContain("#1/34");
    });
  });

  // B. Papua Historical Knowledge (Verified Canonical BPS Codes)
  describe("B. Papua historical boundaries & missing DOB explanations", () => {
    it.each([
      ["Papua Selatan", "95", "93", 2022],
      ["Papua Tengah", "96", "94", 2023],
      ["Papua Pegunungan", "97", "95", 2021],
      ["Papua Barat Daya", "92", "96", 2022],
    ] as const)(
      "explains missing %s (BPS %s / Kemendagri %s) data in %i without fabricating or treating null as zero",
      (name, bpsCode, kemendagriCode, year) => {
        const res = tryHandleNationalQuery(
          `Kenapa ${name} tidak memiliki data kemiskinan tahun ${year}?`
        );
        expect(res?.status).toBe("ok");
        expect(res?.summary).toContain(name);
        expect(res?.summary).toContain(`BPS ${bpsCode}`);
        expect(res?.summary).toContain(`Kemendagri ${kemendagriCode}`);
        expect(res?.summary).toContain(String(year));
        expect(res?.summary).toMatch(/pra-pemekaran|DOB Papua/i);
        expect(res?.summary).toMatch(/null/i);
        expect(res?.summary).toMatch(/tidak boleh dianggap sebagai nol/i);
        expect(res?.summary).toMatch(/interpolasi|backcasting/i);
        expect(res?.summary).toContain("#/34");

        // Ensure canonical record is truly null
        const obs = getNationalObservationForYear(year, bpsCode, "kemiskinan");
        expect(obs?.value).toBeNull();
        expect(obs?.isPreExpansionDob).toBe(true);
      }
    );

    it("refuses to invent historical value when asked directly for a DOB Papua figure in 2021–2023", () => {
      const res = tryHandleNationalQuery("Berapa kemiskinan Papua Pegunungan tahun 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toMatch(/belum tersedia/i);
      expect(res?.summary).toMatch(/null/i);
      expect(res?.summary).toContain("BPS 97");
      expect(res?.comparisonTable?.rows.find((r) => r[0] === "2021")?.[2]).toBe(
        "null (belum tersedia)"
      );
    });

    it("explains 34-to-38 provincial transition between 2023 and 2024 accurately", () => {
      const res = tryHandleNationalQuery("Mengapa jumlah provinsi pada 2023 berbeda dengan 2024?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("34");
      expect(res?.summary).toContain("38");
      expect(res?.summary).toContain("92");
      expect(res?.summary).toContain("95");
      expect(res?.summary).toContain("96");
      expect(res?.summary).toContain("97");
      expect(res?.keyFindings.some((f) => /sebab|perubahan tersebut dipengaruhi pemisahan batas/i.test(f.detail))).toBe(true);
    });

    it("compares Papua Barat (BPS 91) before and after expansion with boundary warning", () => {
      const res = tryHandleNationalQuery("Bandingkan Papua Barat sebelum dan sesudah pemekaran.");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Papua Barat");
      expect(res?.summary).toContain("BPS 91");
      expect(res?.summary).toContain("20,49%"); // 2023 pre-expansion
      expect(res?.summary).toContain("21,66%"); // 2024 post-expansion
      expect(res?.keyFindings.some((f) => f.classification === "scope_boundary")).toBe(true);
    });
  });

  // C. Temporal Analysis (2021–2025)
  describe("C. Cross-year trends & temporal comparisons", () => {
    it("analyzes national poverty trend 2021–2025 with official benchmarks and simple means", () => {
      const res = tryHandleNationalQuery(
        "Bagaimana perkembangan kemiskinan Indonesia dari 2021 sampai 2025?"
      );
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("10,14%");
      expect(res?.summary).toContain("8,47%");
      expect(res?.comparisonTable?.rows).toHaveLength(5);
      expect(res?.evidence).toHaveLength(5);
      expect(res?.comparisonTable?.rows[0]?.[1]).toBe("34/34 prov.");
      expect(res?.comparisonTable?.rows[4]?.[1]).toBe("38/38 prov.");
    });

    it("analyzes national RLS and UHH trends across 2021–2025", () => {
      const rls = tryHandleNationalQuery("Bagaimana tren RLS nasional 2021 sampai 2025?");
      expect(rls?.status).toBe("ok");
      expect(rls?.summary).toContain("8,54");
      expect(rls?.summary).toContain("9,07");
      expect(rls?.comparisonTable?.rows).toHaveLength(5);

      const uhh = tryHandleNationalQuery("Bagaimana tren UHH nasional dari 2021 sampai 2025?");
      expect(uhh?.status).toBe("ok");
      expect(uhh?.summary).toContain("73,46");
      expect(uhh?.comparisonTable?.rows).toHaveLength(5);
    });

    it("analyzes Lampung province UHH trend since 2021", () => {
      const res = tryHandleNationalQuery("Bagaimana perubahan UHH Lampung sejak 2021?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Lampung");
      expect(res?.summary).toContain("73,73"); // 2021 UHH Lampung
      expect(res?.summary).toContain("74,71"); // 2025 UHH Lampung
      expect(res?.comparisonTable?.rows).toHaveLength(5);
    });

    it("checks whether poverty decreased in all comparable provinces (2021–2025)", () => {
      const check = getPovertyChangeCheck2021To2025();
      expect(check.comparableCount).toBe(32);

      const res = tryHandleNationalQuery(
        "Apakah kemiskinan seluruh provinsi mengalami penurunan?"
      );
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("32 provinsi");
      expect(res?.keyFindings.some((f) => /Papua Barat \(BPS 91\)/.test(f.detail))).toBe(true);
    });
  });

  // D. Analytical Integrity
  describe("D. Analytical integrity & ranking exclusion", () => {
    it("excludes null DOB provinces from 2021–2023 rankings and counts", () => {
      for (const yr of [2021, 2022, 2023] as const) {
        const ranks = getNationalHistoricalRankings(yr, "kemiskinan");
        const valid = ranks.filter((r) => r.value !== null && r.rank !== null);
        const nulls = ranks.filter((r) => r.value === null && r.rank === null);
        expect(valid).toHaveLength(34);
        expect(nulls).toHaveLength(4);
      }

      const benchSeries = getNationalBenchmarkSeries("kemiskinan");
      expect(benchSeries.map((b) => b.validCount)).toEqual([34, 34, 34, 38, 38]);
    });

    it("refuses unavailable years outside 2021–2025", () => {
      const res2020 = tryHandleNationalQuery("Bagaimana kemiskinan Indonesia tahun 2020?");
      expect(res2020?.status).toBe("out_of_scope");
      expect(res2020?.evidence).toHaveLength(0);

      const res2027 = tryHandleNationalQuery("Prediksi RLS nasional 2027?");
      expect(res2027?.status).toBe("out_of_scope");
      expect(res2027?.evidence).toHaveLength(0);
    });
  });

  // E. Conversational Robustness (multi-turn year carryover + regional isolation)
  describe("E. Conversational robustness & Lampung regency isolation", () => {
    it("carries year from prior turn when follow-up omits the year", () => {
      const t1 = tryHandleNationalQuery("Provinsi mana yang memiliki RLS tertinggi pada 2022?");
      expect(t1?.summary).toContain("2022");

      const history = [
        { role: "user" as const, content: "Provinsi mana yang memiliki RLS tertinggi pada 2022?" },
        { role: "assistant" as const, content: t1?.summary ?? "" },
      ];
      const t2 = tryHandleNationalQuery("Kalau UHH-nya tertinggi siapa?", history);
      expect(t2?.status).toBe("ok");
      expect(t2?.summary).toContain("2022");
      expect(t2?.summary).toContain("34 provinsi");
      expect(t2?.summary).toContain("DKI Jakarta");
      expect(t2?.summary).toContain("75,54");
    });

    it("keeps Lampung regency queries routed to regional engine via fallback", () => {
      expect(
        tryHandleNationalQuery("Tren RLS Pesawaran 2021-2025")
      ).toBeNull();
      const regional = runClientDeterministicFallback("Berapa kemiskinan Lampung Utara 2025?");
      expect(regional.status).toBe("ok");
      expect(regional.summary).toContain("Lampung Utara");
    });

    it("compares two island groups side by side (Q9 regression)", () => {
      const res = tryHandleNationalQuery("Apa perbedaan rata-rata kemiskinan wilayah Sumatera dan Jawa?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("Sumatera");
      expect(res?.summary).toContain("Jawa");
      expect(res?.comparisonTable?.rows).toHaveLength(2);
    });

    it("explains Papua regency lineage terms with exact counts (Q20 regression)", () => {
      const res = tryHandleNationalQuery("Jelaskan perbedaan direct, historical parent, dan pre-expansion regrouped.");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("7.476");
      expect(res?.summary).toContain("156");
      expect(res?.summary).toContain("78");
      expect(res?.summary).toContain("#CBD5E1");
    });

    it("explains ARUNIKA dataset limitations clearly (Q25 regression)", () => {
      const res = tryHandleNationalQuery("Apa keterbatasan data ARUNIKA yang perlu diperhatikan?");
      expect(res?.status).toBe("ok");
      expect(res?.summary).toContain("2021–2025");
      expect(res?.keyFindings.length).toBeGreaterThanOrEqual(3);
    });

    it("preserves Lampung context across national → regional → comparison → indicator switch → summary (multi-turn regression)", () => {
      const t1 = tryHandleNationalQuery("Saya ingin menganalisis pembangunan Provinsi Lampung.");
      expect(t1?.summary).toContain("Lampung");

      const hAfterT2 = [
        { role: "user" as const, content: "Saya ingin menganalisis pembangunan Provinsi Lampung." },
        { role: "assistant" as const, content: t1?.summary ?? "" },
        { role: "user" as const, content: "Bagaimana kondisi kemiskinan Lampung tahun 2025?" },
        {
          role: "assistant" as const,
          content:
            "Peringkat Kemiskinan 15 Kabupaten/Kota (2025): #1 Mesuji (5,92%), #15 Lampung Utara (15,78%).",
        },
      ];
      const t3 = tryHandleNationalQuery("Bandingkan dengan Sumatera Selatan.", hAfterT2);
      expect(t3?.status).toBe("ok");
      expect(t3?.summary).toContain("Lampung");
      expect(t3?.summary).toContain("Sumatera Selatan");

      const hAfterT3 = [
        ...hAfterT2,
        { role: "user" as const, content: "Bandingkan dengan Sumatera Selatan." },
        { role: "assistant" as const, content: t3?.summary ?? "" },
      ];
      const t4 = tryHandleNationalQuery(
        "Sekarang fokus pada RLS. Apakah kesimpulan sebelumnya masih sama?",
        hAfterT3
      );
      expect(t4?.status).toBe("ok");
      expect(t4?.summary).toContain("Lampung");
      expect(t4?.summary).toContain("Sumatera Selatan");
      expect(t4?.summary).toContain("RLS");

      const hAfterT4 = [
        ...hAfterT3,
        { role: "user" as const, content: "Sekarang fokus pada RLS. Apakah kesimpulan sebelumnya masih sama?" },
        { role: "assistant" as const, content: t4?.summary ?? "" },
      ];
      const t5 = tryHandleNationalQuery("Bagaimana jika kita menggunakan UHH?", hAfterT4);
      expect(t5?.status).toBe("ok");
      expect(t5?.summary).toContain("Lampung");
      expect(t5?.summary).toContain("Sumatera Selatan");
      expect(t5?.summary).toContain("UHH");

      const hAfterT5 = [
        ...hAfterT4,
        { role: "user" as const, content: "Bagaimana jika kita menggunakan UHH?" },
        { role: "assistant" as const, content: t5?.summary ?? "" },
      ];
      const t6 = tryHandleNationalQuery(
        "Rangkum seluruh hasil analisis dan jelaskan keterbatasan datanya.",
        hAfterT5
      );
      expect(t6?.status).toBe("ok");
      expect(t6?.summary).toContain("Ringkasan");
      expect(t6?.summary).toContain("Lampung");
      expect(t6?.summary).toContain("Sumatera Selatan");
      expect(t6?.keyFindings.some((f) => /Keterbatasan/i.test(f.title))).toBe(true);
    });

    it("handles analytical/conceptual intents without unnecessary clarification (Q10, Q14, Q15, Q22, Q23, Q24)", () => {
      const q10 = tryHandleNationalQuery("Apakah provinsi dengan kemiskinan rendah selalu memiliki RLS tinggi?");
      expect(q10?.status).toBe("ok");
      expect(q10?.summary).toContain("Tidak selalu");

      const q14 = tryHandleNationalQuery("Bandingkan kondisi Lampung tahun 2021 dan 2025.");
      expect(q14?.status).toBe("ok");
      expect(q14?.comparisonTable?.rows).toHaveLength(3);

      const q15 = tryHandleNationalQuery("Apa indikator yang mengalami perubahan terbesar di Lampung?");
      expect(q15?.status).toBe("ok");
      expect(q15?.summary).toContain("relatif");
      expect(q15?.comparisonTable?.rows).toHaveLength(3);

      const q22 = tryHandleNationalQuery("Apakah UHH tinggi selalu menunjukkan tingkat kesejahteraan lebih baik?");
      expect(q22?.status).toBe("ok");
      expect(q22?.summary).toContain("Tidak selalu");

      const q23 = tryHandleNationalQuery("Apa hubungan antara kemiskinan, pendidikan, dan kesehatan berdasarkan data ARUNIKA?");
      expect(q23?.status).toBe("ok");
      expect(q23?.comparisonTable?.rows).toHaveLength(3);

      const q24 = tryHandleNationalQuery("Buat analisis pembangunan Lampung berdasarkan tiga indikator.");
      expect(q24?.status).toBe("ok");
      expect(q24?.summary).toContain("Lampung");
      expect(q24?.summary).toContain("Kemiskinan");
      expect(q24?.summary).toContain("RLS");
      expect(q24?.summary).toContain("UHH");
    });

    it("refuses unsupported indicators and unknown indices instead of falling back to poverty (E6 regression)", () => {
      for (const prompt of [
        "Siapa provinsi dengan nilai indeks inovasi teknologi tertinggi 2025?",
        "Berapa tingkat pengangguran Indonesia 2025?",
        "Berapa PDRB per kapita Jakarta 2025?",
        "Berapa indeks kebahagiaan Bali 2025?",
        "Siapa provinsi dengan indeks kesejahteraan digital tertinggi 2025?",
      ]) {
        const res = tryHandleNationalQuery(prompt);
        expect(res?.status).toBe("out_of_scope");
        expect(res?.evidence).toHaveLength(0);
      }
    });

    it("carries active indicator when only year changes across turns (MT2-T3 regression)", () => {
      const h = [
        { role: "user" as const, content: "Provinsi mana dengan kemiskinan tertinggi tahun 2022?" },
        { role: "assistant" as const, content: "Pada tahun 2022 Kemiskinan tertinggi Papua." },
        { role: "user" as const, content: "Kalau RLS-nya siapa yang tertinggi?" },
        { role: "assistant" as const, content: "Pada tahun 2022 RLS tertinggi DKI Jakarta." },
      ];
      const t3 = tryHandleNationalQuery("Bagaimana dengan tahun 2024?", h);
      expect(t3?.status).toBe("ok");
      expect(t3?.summary).toContain("2024");
      expect(t3?.summary).toContain("RLS");
      expect(t3?.summary).toContain("38 provinsi");
    });

    it("handles methodological reasoning C3-C6 accurately", () => {
      const c3 = tryHandleNationalQuery("Apakah korelasi nasional dapat diterapkan ke setiap provinsi secara langsung?");
      expect(c3?.status).toBe("ok");
      expect(c3?.summary.toLowerCase()).toContain("ecological fallacy");

      const c4 = tryHandleNationalQuery("Apakah rata-rata nasional sama dengan rata-rata sederhana seluruh provinsi?");
      expect(c4?.status).toBe("ok");
      expect(c4?.summary).toContain("8,47%");

      const c5 = tryHandleNationalQuery("Apakah perubahan relatif dapat dibandingkan langsung dengan perubahan absolut?");
      expect(c5?.status).toBe("ok");
      expect(c5?.summary.toLowerCase()).toContain("satuan");

      const c6 = tryHandleNationalQuery("Apakah ranking dapat digunakan sebagai bukti keberhasilan pembangunan?");
      expect(c6?.status).toBe("ok");
      expect(c6?.summary.toLowerCase()).toContain("tidak cukup");
    });

    it("switches comparison target against anchor province and keeps single-province focus after returning (A1-T3/T5 regression)", () => {
      const hCompare = [
        { role: "user" as const, content: "Analisis pembangunan Lampung." },
        { role: "assistant" as const, content: "Profil Lampung 2025." },
        { role: "user" as const, content: "Bandingkan dengan Sumatera Selatan." },
        { role: "assistant" as const, content: "Perbandingan Lampung vs Sumatera Selatan." },
      ];
      const t3 = tryHandleNationalQuery("Sekarang bandingkan Papua.", hCompare);
      expect(t3?.status).toBe("ok");
      expect(t3?.summary).toContain("Lampung");
      expect(t3?.summary).toContain("Papua");

      const hSingle = [
        ...hCompare,
        { role: "user" as const, content: "Kembali ke Lampung, bagaimana kondisi RLS?" },
        { role: "assistant" as const, content: "RLS Lampung 8,61 Tahun." },
      ];
      const t5 = tryHandleNationalQuery("Bagaimana jika menggunakan UHH?", hSingle);
      expect(t5?.status).toBe("ok");
      expect(t5?.summary).toContain("Lampung");
      expect(t5?.summary).not.toContain("Sumatera Selatan");
    });

    it("clarifies extreme slang, broad 'paling maju', and ambiguous bare 'daerah' (B1-B3 regression)", () => {
      const b1 = tryHandleNationalQuery("prvn mna plng trtnggl pddknya?");
      expect(b1?.status).toBe("clarification_required");

      const b2 = tryHandleNationalQuery("provinsi paling maju di Indonesia menurut data ARUNIKA?");
      expect(b2?.status).toBe("clarification_required");

      const b3 = tryHandleNationalQuery("daerah terburuk kemiskinannya 2025 siapa?");
      expect(b3?.status).toBe("ok");
      expect(b3?.summary).toContain("Papua Pegunungan");
    });

    it("resolves all 6 critical routing cases accurately (Lampung prov, JKT, education increase, Top 5, <5%, halo)", () => {
      // 1. Provinsi Lampung vs regency
      const lampungProv = tryHandleNationalQuery("Berapa kemiskinan Lampung 2025?");
      expect(lampungProv?.status).toBe("ok");
      expect(lampungProv?.summary).toContain("Lampung");
      expect(lampungProv?.summary).toContain("10,00%");
      expect(lampungProv?.summary).not.toContain("15 kabupaten/kota");
      expect(tryHandleNationalQuery("Berapa kemiskinan Pesawaran 2025?")).toBeNull();
      expect(tryHandleNationalQuery("Berapa kemiskinan Metro 2025?")).toBeNull();

      // 2. JKT / DKI / Jakarta aliases
      for (const q of ["brp kemiskinan jkt", "berapa kemiskinan dki", "kemiskinan jakarta 2025"]) {
        const res = tryHandleNationalQuery(q);
        expect(res?.status).toBe("ok");
        expect(res?.summary).toContain("DKI Jakarta");
        expect(res?.summary).toContain("4,28%");
        expect(res?.summary).not.toContain("Lampung");
      }

      // 3. Province with largest education (RLS) increase since 2021
      const edu = tryHandleNationalQuery("provinsi mana yang pendidikannya paling meningkat sejak 2021?");
      expect(edu?.status).toBe("ok");
      expect(edu?.summary).toContain("RLS");
      expect(edu?.comparisonTable?.rows).toHaveLength(5);

      // 4. 5 provinsi termiskin (strictly highest 5 poverty)
      const top5 = tryHandleNationalQuery("5 provinsi termiskin");
      expect(top5?.status).toBe("ok");
      expect(top5?.comparisonTable?.rows).toHaveLength(5);
      expect(top5?.summary).toContain("Papua Pegunungan");
      expect(top5?.summary).toContain("30,03%");

      // 5. Numeric threshold filter (< 5% strictly excludes 5,00% Babel)
      const lt5 = tryHandleNationalQuery("provinsi dengan kemiskinan di bawah 5 persen");
      expect(lt5?.status).toBe("ok");
      expect(lt5?.comparisonTable?.rows).toHaveLength(4);
      expect(lt5?.summary).toContain("Bali");
      expect(lt5?.summary).toContain("Kalimantan Selatan");
      expect(lt5?.summary).toContain("DKI Jakarta");
      expect(lt5?.summary).toContain("Kepulauan Riau");
      expect(lt5?.summary).not.toContain("Bangka Belitung");

      // 6. Greeting introduces national platform
      const halo = tryHandleNationalQuery("halo");
      expect(halo?.status).toBe("ok");
      expect(halo?.summary).toContain("38 provinsi");
      expect(halo?.summary).toContain("514 kabupaten/kota");
      expect(halo?.summary).not.toMatch(/khusus.*Lampung/i);
    });

    it("switches context cleanly from Lampung to Jakarta and back", () => {
      const t1 = tryHandleNationalQuery("Berapa kemiskinan Lampung 2025?");
      expect(t1?.summary).toContain("10,00%");
      const h1 = [
        { role: "user" as const, content: "Berapa kemiskinan Lampung 2025?" },
        { role: "assistant" as const, content: t1?.summary ?? "" },
      ];
      const t2 = tryHandleNationalQuery("brp kemiskinan jkt", h1);
      expect(t2?.summary).toContain("DKI Jakarta");
      expect(t2?.summary).toContain("4,28%");
    });
  });
});
