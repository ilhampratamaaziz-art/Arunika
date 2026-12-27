import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import {
  tryAnswerNationalRegencyQueryAsync,
  type ProvinceRegencyFile,
} from "@/lib/ai/national-regency-retrieval";

const regencyDir = path.resolve(process.cwd(), "public/data/regencies");

async function diskLoader(provCode: string): Promise<ProvinceRegencyFile | null> {
  const filePath = path.join(regencyDir, `${provCode}.json`);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as ProvinceRegencyFile;
}

describe("National regency data retrieval (source-backed 38 provinces)", () => {
  it("retrieves Kota Surabaya 2025 poverty from public/data/regencies/35.json", async () => {
    const res = await tryAnswerNationalRegencyQueryAsync(
      "Berapa kemiskinan Kota Surabaya 2025?",
      [],
      { loader: diskLoader }
    );
    expect(res).not.toBeNull();
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("KOTA SURABAYA");
    expect(res?.summary).toContain("3578");
    expect(res?.summary).toContain("3,56%");
    expect(res?.summary).toContain("2025");
  });

  it("distinguishes Kabupaten Bogor vs Kota Bogor 2025 poverty", async () => {
    const kab = await tryAnswerNationalRegencyQueryAsync(
      "Berapa kemiskinan Kabupaten Bogor 2025?",
      [],
      { loader: diskLoader }
    );
    const kota = await tryAnswerNationalRegencyQueryAsync(
      "Berapa kemiskinan Kota Bogor 2025?",
      [],
      { loader: diskLoader }
    );
    expect(kab?.status).toBe("ok");
    expect(kab?.summary).toContain("KAB. BOGOR");
    expect(kab?.summary).toContain("3201");
    expect(kab?.summary).toContain("6,26%");

    expect(kota?.status).toBe("ok");
    expect(kota?.summary).toContain("KOTA BOGOR");
    expect(kota?.summary).toContain("3271");
    expect(kota?.summary).toContain("5,89%");
  });

  it("retrieves Kabupaten Nduga 2022 RLS, UHH, and Kemiskinan with non-direct lineage explanation", async () => {
    const rls = await tryAnswerNationalRegencyQueryAsync(
      "Berapa RLS Kabupaten Nduga 2022?",
      [],
      { loader: diskLoader }
    );
    expect(rls?.status).toBe("ok");
    expect(rls?.summary).toContain("KAB. NDUGA");
    expect(rls?.summary).toContain("1,58");
    expect(rls?.summary.toLowerCase()).toMatch(/historis|induk/);
    expect(rls?.summary.toLowerCase()).toMatch(/tidak setara|bukan pengukuran langsung/);

    const uhh = await tryAnswerNationalRegencyQueryAsync(
      "Berapa UHH Kabupaten Nduga 2022?",
      [],
      { loader: diskLoader }
    );
    expect(uhh?.status).toBe("ok");
    expect(uhh?.summary).toContain("KAB. NDUGA");
    expect(uhh?.summary).toContain("63,84");
    expect(uhh?.summary.toLowerCase()).toMatch(/historis|induk/);
    expect(uhh?.summary.toLowerCase()).toMatch(/tidak setara|bukan pengukuran langsung/);

    const kem = await tryAnswerNationalRegencyQueryAsync(
      "Berapa kemiskinan Kabupaten Nduga 2022?",
      [],
      { loader: diskLoader }
    );
    expect(kem?.status).toBe("ok");
    expect(kem?.summary).toContain("KAB. NDUGA");
    expect(kem?.summary).toContain("36,73%");
    expect(kem?.summary.toLowerCase()).toMatch(/historis|regrouped|pengelompokan ulang/);
    expect(kem?.summary.toLowerCase()).toMatch(/tidak setara|bukan pengukuran langsung/);
  });

  it("asks for year clarification on 'brp kemiskinan sby' when no year context exists", async () => {
    const res = await tryAnswerNationalRegencyQueryAsync(
      "brp kemiskinan sby",
      [],
      { loader: diskLoader }
    );
    expect(res).not.toBeNull();
    expect(res?.status).toBe("clarification_required");
    expect(res?.summary).toContain("KOTA SURABAYA");
    expect(res?.summary).toContain("tahun");
    expect(res?.summary).toContain("2021–2025");
  });

  it("keeps 'kemiskinan Bandung' ambiguous and leaves Lampung queries to Lampung engine", () => {
    const bandung = tryHandleNationalQuery("kemiskinan Bandung");
    expect(bandung?.status).toBe("clarification_required");

    const pesawaran = tryHandleNationalQuery("Berapa kemiskinan Pesawaran 2025?");
    // Pesawaran is Lampung (18) — should NOT be blocked as non-Lampung out_of_scope
    expect(pesawaran).toBeNull();
  });

  it("rejects out-of-range year honestly for non-Lampung regency", async () => {
    const res = await tryAnswerNationalRegencyQueryAsync(
      "Berapa kemiskinan Kota Surabaya 2019?",
      [],
      { loader: diskLoader }
    );
    expect(res).not.toBeNull();
    expect(res?.status).toBe("out_of_scope");
    expect(res?.summary).toContain("2019");
    expect(res?.summary).toContain("2021–2025");
  });

  it("handles unavailable null value without converting to zero", async () => {
    const mockLoader = async (): Promise<ProvinceRegencyFile> => ({
      provinceBpsCode: "35",
      provinceName: "Jawa Timur",
      kemendagriCode: "35",
      islandGroup: "Jawa",
      hasVerifiedRegencyGeoJson: true,
      isPapuaRegion: false,
      isPapuaDob: false,
      years: [2021, 2022, 2023, 2024, 2025],
      regencies: [
        {
          bpsCode: "3578",
          name: "KOTA SURABAYA",
          type: "kota",
          kemendagriCode: "35.78",
          historicalParentBpsCode: "35",
          historicalRegencyBpsCode: "3578",
          reparented: false,
        },
      ],
      benchmarks: {
        kemiskinan: {},
        rls: {},
        uhh: {},
      },
      sources: {
        kemiskinan: { url: "https://example.invalid", title: "BPS Mock" },
        rls: { url: "https://example.invalid", title: "BPS Mock" },
        uhh: { url: "https://example.invalid", title: "BPS Mock" },
      },
      values: {
        "3578": {
          kemiskinan: { "2025": null },
          rls: {},
          uhh: {},
        },
      },
      lineage: {
        "3578": {
          kemiskinan: { "2025": "u" },
          rls: {},
          uhh: {},
        },
      },
    });
    const res = await tryAnswerNationalRegencyQueryAsync(
      "Berapa kemiskinan Kota Surabaya 2025?",
      [],
      { loader: mockLoader }
    );
    expect(res?.status).toBe("out_of_scope");
    expect(res?.summary.toLowerCase()).toContain("tidak tersedia");
    expect(res?.summary).not.toContain("0,00%");
    expect(res?.summary).not.toContain(" 0%");
  });
});
