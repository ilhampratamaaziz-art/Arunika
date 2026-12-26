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
  });
});
