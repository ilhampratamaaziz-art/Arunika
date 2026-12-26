import { describe, expect, it } from "vitest";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import { runClientDeterministicFallback } from "@/lib/ai-client/deterministic-fallback";

describe("ARUNIKA National AI Query Engine (Phase 6)", () => {
  it("answers full national poverty ranking with official BPS Indonesia benchmark", () => {
    const res = tryHandleNationalQuery("Bandingkan tingkat kemiskinan seluruh provinsi.");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("8,47%");
    expect(res?.summary).toContain("Bali");
    expect(res?.summary).toContain("Papua Pegunungan");
    expect(res?.comparisonTable?.rows.length).toBeGreaterThanOrEqual(10);
    expect(res?.evidence.length).toBeGreaterThan(0);
    expect(res?.evidence[0]?.source).toContain("bps.go.id");
  });

  it("answers highest RLS province accurately", () => {
    const res = tryHandleNationalQuery("Provinsi mana yang memiliki RLS tertinggi?");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("DKI Jakarta");
    expect(res?.summary).toContain("11,59");
    expect(res?.summary).toContain("9,07");
  });

  it("compares Lampung province against official BPS Indonesia across all 3 indicators", () => {
    const res = tryHandleNationalQuery("Bagaimana posisi Lampung dibandingkan Indonesia?");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.capability).toBe("regional_comparison");
    expect(res?.summary).toContain("10,00%");
    expect(res?.summary).toContain("8,61");
    expect(res?.summary).toContain("74,71");
    expect(res?.summary).toContain("8,47%");
    expect(res?.comparisonTable?.rows).toHaveLength(3);
  });

  it("compares two provinces (DKI Jakarta vs Lampung) on UHH with exact numeric values", () => {
    const res = tryHandleNationalQuery("Bandingkan UHH DKI Jakarta dan Lampung.");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("76,27");
    expect(res?.summary).toContain("74,71");
    expect(res?.keyFindings[0]?.detail).toContain("Selisih");
  });

  it("disambiguates Papua Pegunungan (BPS 97) from Papua (BPS 94)", () => {
    const res = tryHandleNationalQuery("Berapa kemiskinan Provinsi Papua Pegunungan?");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("Papua Pegunungan");
    expect(res?.summary).toContain("Kode BPS 97");
    expect(res?.summary).toContain("30,03%");
  });

  it("answers national descriptive correlation with explicit non-causal warning", () => {
    const res = tryHandleNationalQuery("Bagaimana hubungan kemiskinan dan UHH di Indonesia?");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.capability).toBe("relationship_analysis");
    expect(res?.keyFindings[0]?.classification).toBe("correlation_only");
    expect(res?.keyFindings[1]?.detail).toMatch(/sebab-akibat/i);
  });

  it("answers island-group distribution query with all 7 groups", () => {
    const res = tryHandleNationalQuery("Bagaimana distribusi kemiskinan antar kelompok pulau?");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.comparisonTable?.rows).toHaveLength(7);
  });

  it("delegates Lampung regency/city queries to regional engine (returns null)", () => {
    expect(
      tryHandleNationalQuery("Bagaimana perkembangan kemiskinan kabupaten/kota di Lampung?")
    ).toBeNull();
    expect(
      tryHandleNationalQuery("Tren RLS Pesawaran 2021-2025")
    ).toBeNull();
    expect(
      tryHandleNationalQuery("Bandingkan Metro dan Lampung Utara")
    ).toBeNull();

    // End-to-end deterministic fallback still answers Lampung regency query accurately
    const regional = runClientDeterministicFallback("Berapa kemiskinan Lampung Utara 2025?");
    expect(regional.status).toBe("ok");
    expect(regional.summary).toContain("Lampung Utara");
  });

  it("refuses unsupported indicators transparently without fabricating values", () => {
    const res = tryHandleNationalQuery("Berapa tingkat pengangguran di Indonesia?");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("out_of_scope");
    expect(res?.mode).toBe("scope_refusal");
    expect(res?.summary).toMatch(/belum tersedia/i);
  });

  it("refuses truly unavailable years outside 2021–2025 without interpolation", () => {
    const res2019 = tryHandleNationalQuery("Bagaimana kemiskinan nasional tahun 2019?");
    expect(res2019).not.toBeNull();
    expect(res2019?.status).toBe("out_of_scope");
    expect(res2019?.summary).toContain("2021–2025");
    expect(res2019?.summary).toMatch(/interpolasi|ekstrapolasi/i);

    const res2026 = tryHandleNationalQuery("Berapa kemiskinan Indonesia tahun 2026?");
    expect(res2026?.status).toBe("out_of_scope");
    expect(res2026?.evidence).toHaveLength(0);
  });

  // Phase 7E — New Intents & Evidence Integrity Tests
  it("handles casual Indonesian phrasing for national ranking and comparison", () => {
    const r1 = tryHandleNationalQuery("Provinsi termiskin?");
    expect(r1?.status).toBe("ok");
    expect(r1?.summary).toContain("Papua Pegunungan");

    const r2 = tryHandleNationalQuery("Daerah mana yang kemiskinannya paling tinggi?");
    expect(r2?.status).toBe("ok");
    expect(r2?.summary).toContain("Papua Pegunungan");
    expect(r2?.evidence.length).toBeGreaterThan(0);

    const r3 = tryHandleNationalQuery("Bandingin Lampung sama Jatim.");
    expect(r3?.status).toBe("ok");
    expect(r3?.summary).toContain("Lampung");
    expect(r3?.summary).toContain("Jawa Timur");
  });

  it("answers specific island-group queries (Sumatera / Sumatra) with exact province rows", () => {
    const res = tryHandleNationalQuery("Gimana kondisi pendidikan di Sumatera?");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("Sumatera");
    expect(res?.comparisonTable?.rows).toHaveLength(10);
    expect(res?.evidence).toHaveLength(10);

    const res2 = tryHandleNationalQuery("Apa kesenjangan pembangunan antara provinsi di Sumatra?");
    expect(res2?.status).toBe("ok");
    expect(res2?.comparisonTable?.rows).toHaveLength(10);
  });

  it("answers priority simulation intent with mandatory non-policy label and tie-safe Spearman", () => {
    const res = tryHandleNationalQuery(
      "Bagaimana perubahan ranking jika fokus simulasi diarahkan ke pendidikan dan kesehatan?"
    );
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("HASIL SIMULASI");
    expect(res?.summary).toContain("Fokus Pendidikan & Kesehatan");
    expect(res?.summary).toContain("Spearman ρ");
    expect(res?.comparisonTable?.rows).toHaveLength(5);
    expect(res?.keyFindings[1]?.detail).toMatch(/BUKAN prediksi dampak kebijakan/i);
  });

  it("answers national dispersion / largest variation intent using CV and Tukey outliers", () => {
    const res = tryHandleNationalQuery("Apa indikator dengan variasi terbesar di tingkat nasional?");
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("Kemiskinan");
    expect(res?.summary).toContain("CV");
    expect(res?.comparisonTable?.rows).toHaveLength(3);
  });

  it("explains why simple mean of 38 provinces differs from official BPS Indonesia benchmark", () => {
    const res = tryHandleNationalQuery(
      "Mengapa rata-rata kemiskinan 38 provinsi berbeda dari angka resmi BPS?"
    );
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("10,61%");
    expect(res?.summary).toContain("8,47%");
    expect(res?.summary).toMatch(/berbobot penduduk/i);
    expect(res?.comparisonTable?.rows).toHaveLength(3);
  });

  it("refuses additional unsupported indicators (PDRB, infrastruktur) without fabricating values", () => {
    const pdrb = tryHandleNationalQuery("Berapa PDRB nasional tahun 2025?");
    expect(pdrb?.status).toBe("out_of_scope");
    expect(pdrb?.evidence).toHaveLength(0);

    const infra = tryHandleNationalQuery("Bagaimana indeks infrastruktur di Indonesia?");
    expect(infra?.status).toBe("out_of_scope");
    expect(infra?.evidence).toHaveLength(0);
  });

  // Regression tests for Full Website Audit bugs (B4, D5, E1, E2, E6, F8, G2, G3)
  it("compares a province against peers in its own island group (B4)", () => {
    const res = tryHandleNationalQuery("Bagaimana posisi Lampung dibandingkan provinsi lain di pulaunya?");
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("Sumatera");
    expect(res?.summary).toContain("Lampung");
    expect(res?.comparisonTable?.rows).toHaveLength(10);
  });

  it("explains methodology questions (Spearman, simulator score, mean vs median, CV, IQR)", () => {
    const spearman = tryHandleNationalQuery("Apa arti nilai Spearman correlation pada simulator?");
    expect(spearman?.status).toBe("ok");
    expect(spearman?.summary).toMatch(/Spearman/i);
    expect(spearman?.summary).toMatch(/average.*ranks/i);

    const simFormula = tryHandleNationalQuery("Bagaimana simulator menghitung skor prioritas?");
    expect(simFormula?.status).toBe("ok");
    expect(simFormula?.summary).toMatch(/min-max/i);

    const meanMed = tryHandleNationalQuery("Apa perbedaan mean dan median?");
    expect(meanMed?.status).toBe("ok");
    expect(meanMed?.summary).toContain("10,61%");
    expect(meanMed?.summary).toContain("9,49%");

    const cv = tryHandleNationalQuery("Apa arti coefficient of variation?");
    expect(cv?.status).toBe("ok");
    expect(cv?.summary).toMatch(/SD populasi/i);
  });

  it("tolerates common Indonesian spelling typos for provinces and indicators (F8)", () => {
    const typo = tryHandleNationalQuery("kemisknan jwa timr brp?");
    expect(typo?.status).toBe("ok");
    expect(typo?.summary).toContain("Jawa Timur");
    expect(typo?.summary).toContain("9,50%");
  });

  it("preserves multi-turn conversational context across follow-up indicator and comparison turns (G2, G3)", () => {
    const t1 = tryHandleNationalQuery("Berapa kemiskinan Provinsi Bali?");
    expect(t1?.summary).toContain("Bali");
    expect(t1?.summary).toContain("3,72%");

    const history1 = [
      { role: "user" as const, content: "Berapa kemiskinan Provinsi Bali?" },
      { role: "assistant" as const, content: t1?.summary ?? "" },
    ];
    const t2 = tryHandleNationalQuery("Kalau RLS-nya berapa?", history1);
    expect(t2?.status).toBe("ok");
    expect(t2?.summary).toContain("Bali");
    expect(t2?.summary).toContain("9,75");

    const history2 = [
      ...history1,
      { role: "user" as const, content: "Kalau RLS-nya berapa?" },
      { role: "assistant" as const, content: t2?.summary ?? "" },
    ];
    const t3 = tryHandleNationalQuery("Bagaimana kalau dibandingkan dengan DKI Jakarta?", history2);
    expect(t3?.status).toBe("ok");
    expect(t3?.summary).toContain("Bali");
    expect(t3?.summary).toContain("DKI Jakarta");
  });
});
