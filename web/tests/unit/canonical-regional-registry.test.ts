import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..");
const REGISTRY_PATH = path.join(ROOT, "data/registry/canonical_regencies_514_2025.json");
const CROSSWALK_PATH = path.join(ROOT, "data/registry/papua_regency_crosswalk_2021_2025.json");
const LAMPUNG_CROSSWALK_PATH = path.join(
  ROOT,
  "data/raw/geospatial/bps_kode_relasi_regencies_18_2025_1.json"
);

interface RegistryRecord {
  province_bps_code: string;
  province_name: string;
  regency_bps_code: string;
  regency_name: string;
  administrative_type: "kabupaten" | "kota";
  kemendagri_code: string | null;
  valid_from: string;
  valid_to: string;
  historical_parent_province: string;
  current_parent_province: string;
  source_url: string;
  verification_status: string;
}

describe("ARUNIKA Phase 1 — Canonical Regional Registry (514 Regencies/Cities)", () => {
  const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8")) as {
    province_count: number;
    total_regencies_cities: number;
    kabupaten_count: number;
    kota_count: number;
    unique_bps_codes: number;
    unique_kemendagri_codes: number;
    province_summary: { bps_code: string; name: string; count: number; kabupaten: number; kota: number }[];
    records: RegistryRecord[];
  };
  const crosswalk = JSON.parse(fs.readFileSync(CROSSWALK_PATH, "utf8")) as {
    total_papua_units: number;
    reparented_count: number;
    bps_code_changed_count: number;
    kemendagri_code_changed_count: number;
    unresolved_count: number;
    mappings: {
      historical_province_bps_code: string;
      historical_regency_bps_code: string;
      current_province_bps_code: string;
      current_regency_bps_code: string;
      reparented: boolean;
      bps_code_changed: boolean;
      kemendagri_code_changed: boolean;
      administrative_type: string;
    }[];
  };

  it("contains exactly 38 provinces and 514 unique regencies/cities (416 kabupaten + 98 kota)", () => {
    expect(registry.province_count).toBe(38);
    expect(registry.records).toHaveLength(514);
    expect(registry.total_regencies_cities).toBe(514);
    expect(registry.kabupaten_count).toBe(416);
    expect(registry.kota_count).toBe(98);

    const bpsSet = new Set(registry.records.map((r) => r.regency_bps_code));
    const pumSet = new Set(registry.records.map((r) => r.kemendagri_code).filter(Boolean));
    expect(bpsSet.size).toBe(514);
    expect(pumSet.size).toBe(514);
    expect(registry.records.filter((r) => r.administrative_type === "kabupaten")).toHaveLength(416);
    expect(registry.records.filter((r) => r.administrative_type === "kota")).toHaveLength(98);
  });

  it("populates every required contract field with verified source URLs", () => {
    for (const r of registry.records) {
      expect(r.province_bps_code).toMatch(/^\d{2}$/);
      expect(r.regency_bps_code).toMatch(/^\d{4}$/);
      expect(r.regency_bps_code.startsWith(r.province_bps_code)).toBe(true);
      expect(r.regency_name.length).toBeGreaterThan(2);
      expect(["kabupaten", "kota"]).toContain(r.administrative_type);
      expect(r.valid_from).toBeTruthy();
      expect(r.valid_to).toBe("2025");
      expect(r.historical_parent_province).toMatch(/^\d{2}$/);
      expect(r.current_parent_province).toBe(r.province_bps_code);
      expect(r.source_url).toContain("https://sig.bps.go.id/api/v1/kode-relasi/regencies/");
      expect(r.verification_status).toBe("verified_bps_sig_api");
    }
  });

  it("matches all 15 existing Lampung regencies/cities exactly", () => {
    const localLampung = JSON.parse(fs.readFileSync(LAMPUNG_CROSSWALK_PATH, "utf8")) as {
      kode_bps: string;
      kode_pum: string;
    }[];
    const regLampung = registry.records.filter((r) => r.province_bps_code === "18");
    expect(localLampung).toHaveLength(15);
    expect(regLampung).toHaveLength(15);
    expect(regLampung.filter((r) => r.administrative_type === "kabupaten")).toHaveLength(13);
    expect(regLampung.filter((r) => r.administrative_type === "kota")).toHaveLength(2);

    const byCode = new Map(regLampung.map((r) => [r.regency_bps_code, r]));
    for (const local of localLampung) {
      const match = byCode.get(local.kode_bps);
      expect(match).toBeDefined();
      expect(match?.kemendagri_code).toBe(local.kode_pum);
    }
  });

  it("maps all 42 Papua-region regencies/cities across 2021–2023 and 2024–2025 with 0 unresolved", () => {
    expect(crosswalk.total_papua_units).toBe(42);
    expect(crosswalk.unresolved_count).toBe(0);
    expect(crosswalk.reparented_count).toBe(26);
    expect(crosswalk.mappings).toHaveLength(42);

    const histUnique = new Set(crosswalk.mappings.map((m) => m.historical_regency_bps_code));
    const currUnique = new Set(crosswalk.mappings.map((m) => m.current_regency_bps_code));
    expect(histUnique.size).toBe(42);
    expect(currUnique.size).toBe(42);

    // Sum per-province in Papua region matches 13 (pre-91) + 29 (pre-94)
    const countByCurr = new Map<string, number>();
    for (const m of crosswalk.mappings) {
      countByCurr.set(m.current_province_bps_code, (countByCurr.get(m.current_province_bps_code) ?? 0) + 1);
    }
    expect(countByCurr.get("91")).toBe(7);  // Papua Barat
    expect(countByCurr.get("92")).toBe(6);  // Papua Barat Daya (DOB)
    expect(countByCurr.get("94")).toBe(9);  // Papua
    expect(countByCurr.get("95")).toBe(4);  // Papua Selatan (DOB)
    expect(countByCurr.get("96")).toBe(8);  // Papua Tengah (DOB)
    expect(countByCurr.get("97")).toBe(8);  // Papua Pegunungan (DOB)
  });
});
