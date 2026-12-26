import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..");
const REGISTRY_PATH = path.join(ROOT, "data/registry/canonical_regencies_514_2025.json");
const NAT_DIR = path.join(ROOT, "data/regional_national");
const MANIFEST_PATH = path.join(NAT_DIR, "manifest_38_provinces.json");
const NAT_2025_PATH = path.join(ROOT, "web/lib/data/generated/national-2025.generated.json");
const NAT_HIST_PATH = path.join(ROOT, "web/lib/data/generated/national-historical-2021-2024.json");

interface RegObs {
  province_bps_code: string;
  regency_bps_code: string;
  kemendagri_code: string | null;
  source_section_province_bps_code: string;
  historical_regency_bps_code?: string;
  indicator_id: "kemiskinan" | "rls" | "uhh";
  year: number;
  reference_period: string;
  value: number | null;
  raw_value_precision: string | null;
  unit: "persen" | "tahun";
  source_url: string;
  source_table_title: string;
  methodology: string;
  verification_status: string;
  is_authoritative_benchmark: boolean;
}

interface ProvBench {
  province_bps_code: string;
  indicator_id: "kemiskinan" | "rls" | "uhh";
  year: number;
  value: number | null;
  is_authoritative_benchmark: boolean;
}

interface ProvDataset {
  province_bps_code: string;
  province_name: string;
  regency_count: number;
  expected_observations: number;
  verified_observations: number;
  missing_observations: number;
  provincial_benchmarks: ProvBench[];
  observations: RegObs[];
}

describe("ARUNIKA Phase 3 — National Regional Data Expansion (All 38 Provinces / 514 Regencies, 2021–2025)", () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as {
    total_provinces: number;
    total_regencies: number;
    expected_national_observations: number;
    new_phase3_provinces: number;
    new_phase3_verified_observations: number;
    new_phase3_missing_observations: number;
    unmatched_label_count: number;
    benchmark_discrepancy_count: number;
    provinces: {
      province_bps_code: string;
      province_name: string;
      regency_count: number;
      expected_observations: number;
      verified_observations: number;
      missing_observations: number;
      status: string;
      file: string;
    }[];
  };

  const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8")) as {
    records: { province_bps_code: string; regency_bps_code: string; kemendagri_code: string | null }[];
  };
  const nat2025 = JSON.parse(fs.readFileSync(NAT_2025_PATH, "utf8")) as {
    observations: { province_bps_code: string; indicator_id: string; value: number }[];
  };
  const natHist = JSON.parse(fs.readFileSync(NAT_HIST_PATH, "utf8")) as {
    years: Record<string, { values: Record<string, Record<string, number | null>> }>;
  };

  it("manifest covers all 38 provinces, 514 regencies, and 6,015 new Phase 3 observations with 0 missing/unmatched/diffs", () => {
    expect(manifest.total_provinces).toBe(38);
    expect(manifest.total_regencies).toBe(514);
    expect(manifest.expected_national_observations).toBe(7710);
    expect(manifest.new_phase3_provinces).toBe(34);
    expect(manifest.new_phase3_verified_observations).toBe(6015);
    expect(manifest.new_phase3_missing_observations).toBe(0);
    expect(manifest.unmatched_label_count).toBe(0);
    expect(manifest.benchmark_discrepancy_count).toBe(0);
    expect(manifest.provinces).toHaveLength(38);

    const totalRegs = manifest.provinces.reduce((s, p) => s + p.regency_count, 0);
    expect(totalRegs).toBe(514);
  });

  it("validates every single one of the 34 new province files (keys, registry codes, ranges, source metadata, benchmarks)", () => {
    const validByCode = new Map(registry.records.map((r) => [r.regency_bps_code, r]));
    const globalSeenKeys = new Set<string>();
    const phase3Entries = manifest.provinces.filter((p) => p.status === "verified_phase3_national");
    expect(phase3Entries).toHaveLength(34);

    let totalObsChecked = 0;
    let totalBenchChecked = 0;

    for (const entry of phase3Entries) {
      const ds = JSON.parse(fs.readFileSync(path.join(ROOT, entry.file), "utf8")) as ProvDataset;
      expect(ds.province_bps_code).toBe(entry.province_bps_code);
      expect(ds.observations).toHaveLength(ds.expected_observations);
      expect(ds.verified_observations).toBe(ds.expected_observations);
      expect(ds.missing_observations).toBe(0);

      for (const o of ds.observations) {
        expect(o.province_bps_code).toBe(ds.province_bps_code);
        const regRef = validByCode.get(o.regency_bps_code);
        expect(regRef).toBeDefined();
        expect(regRef?.province_bps_code).toBe(ds.province_bps_code);

        const key = `${o.province_bps_code}:${o.regency_bps_code}:${o.indicator_id}:${o.year}`;
        expect(globalSeenKeys.has(key)).toBe(false);
        globalSeenKeys.add(key);

        expect(o.value).not.toBeNull();
        expect(Number.isFinite(o.value)).toBe(true);
        expect(o.raw_value_precision).toMatch(/^\d+\.\d{2}$/);
        expect(o.is_authoritative_benchmark).toBe(false);
        expect(o.verification_status).toBe("verified_bps_official");
        expect(o.source_url).toMatch(/^https:\/\/www\.bps\.go\.id\/id\/statistics-table\/2\//);
        expect(o.source_table_title.length).toBeGreaterThan(10);
        expect(o.methodology.length).toBeGreaterThan(10);

        if (o.indicator_id === "kemiskinan") {
          expect(o.unit).toBe("persen");
          expect(o.reference_period).toBe(`Maret ${o.year}`);
          expect(o.value!).toBeGreaterThanOrEqual(0);
          expect(o.value!).toBeLessThanOrEqual(65);
        } else if (o.indicator_id === "rls") {
          expect(o.unit).toBe("tahun");
          expect(o.value!).toBeGreaterThanOrEqual(0.5);
          expect(o.value!).toBeLessThanOrEqual(16);
        } else {
          expect(o.unit).toBe("tahun");
          expect(o.value!).toBeGreaterThanOrEqual(50);
          expect(o.value!).toBeLessThanOrEqual(85);
        }
        totalObsChecked += 1;
      }

      // Cross-check every non-null provincial benchmark against existing national 2021–2025 baseline
      for (const b of ds.provincial_benchmarks) {
        expect(b.is_authoritative_benchmark).toBe(true);
        let refVal: number | null = null;
        if (b.year < 2025) {
          refVal = natHist.years[String(b.year)]?.values?.[ds.province_bps_code]?.[b.indicator_id] ?? null;
        } else {
          refVal =
            nat2025.observations.find(
              (x) => x.province_bps_code === ds.province_bps_code && x.indicator_id === b.indicator_id
            )?.value ?? null;
        }
        if (refVal !== null) {
          expect(b.value).toBe(refVal);
        }
        totalBenchChecked += 1;
      }
    }

    expect(totalObsChecked).toBe(6015);
    expect(totalBenchChecked).toBeGreaterThanOrEqual(34 * 15);
  });

  it("tracks historical parent province provenance for the 26 reparented Papua DOB regencies", () => {
    let historicalPlacedCount = 0;
    for (const dobCode of ["92", "95", "96", "97"]) {
      const entry = manifest.provinces.find((p) => p.province_bps_code === dobCode);
      expect(entry).toBeDefined();
      const ds = JSON.parse(fs.readFileSync(path.join(ROOT, entry!.file), "utf8")) as ProvDataset;
      for (const o of ds.observations) {
        if (o.source_section_province_bps_code !== dobCode) {
          expect(["91", "94"]).toContain(o.source_section_province_bps_code);
          expect(o.historical_regency_bps_code).toMatch(/^(91|94)\d{2}$/);
          historicalPlacedCount += 1;
        }
      }
    }
    // 26 DOB regencies × 2 indicators (RLS & UHH) × 3 pre-expansion years (2021–2023) = 156 tracked records
    expect(historicalPlacedCount).toBe(156);
  });
});
