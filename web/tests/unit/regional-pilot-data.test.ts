import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..");
const REGISTRY_PATH = path.join(ROOT, "data/registry/canonical_regencies_514_2025.json");
const PILOT_DIR = path.join(ROOT, "data/regional_pilot");
const NAT_2025_PATH = path.join(ROOT, "web/lib/data/generated/national-2025.generated.json");
const NAT_HIST_PATH = path.join(ROOT, "web/lib/data/generated/national-historical-2021-2024.json");

interface PilotObs {
  province_bps_code: string;
  province_name: string;
  regency_bps_code: string;
  regency_name: string;
  administrative_type: "kabupaten" | "kota";
  kemendagri_code: string | null;
  indicator_id: "kemiskinan" | "rls" | "uhh";
  year: number;
  reference_period: string;
  value: number | null;
  raw_value_precision: string;
  unit: "persen" | "tahun";
  display_unit: "%" | "Tahun";
  source_url: string;
  source_table_title: string;
  last_updated: string;
  methodology: string;
  verification_status: string;
  is_authoritative_benchmark: boolean;
}

interface PilotBenchmark {
  province_bps_code: string;
  indicator_id: "kemiskinan" | "rls" | "uhh";
  year: number;
  value: number;
  source_url: string;
  is_authoritative_benchmark: boolean;
}

interface PilotDataset {
  dataset_id: string;
  province_bps_code: string;
  province_name: string;
  regency_count: number;
  years: number[];
  expected_observations: number;
  verified_observations: number;
  missing_observations: number;
  provincial_benchmarks: PilotBenchmark[];
  observations: PilotObs[];
}

const PILOT_SPECS = [
  { file: "regencies_12_sumut_2021_2025.json", code: "12", name: "Sumatera Utara", regencies: 33, expectedObs: 495 },
  { file: "regencies_32_jabar_2021_2025.json", code: "32", name: "Jawa Barat", regencies: 27, expectedObs: 405 },
  { file: "regencies_35_jatim_2021_2025.json", code: "35", name: "Jawa Timur", regencies: 38, expectedObs: 570 },
] as const;

describe("ARUNIKA Phase 2 — Regional Data Acquisition Pilot (Sumut, Jabar, Jatim 2021–2025)", () => {
  const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8")) as {
    records: { province_bps_code: string; regency_bps_code: string; kemendagri_code: string | null }[];
  };
  const nat2025 = JSON.parse(fs.readFileSync(NAT_2025_PATH, "utf8")) as {
    observations: { province_bps_code: string; indicator_id: string; value: number }[];
  };
  const natHist = JSON.parse(fs.readFileSync(NAT_HIST_PATH, "utf8")) as {
    years: Record<string, { values: Record<string, Record<string, number | null>> }>;
  };

  for (const spec of PILOT_SPECS) {
    describe(`${spec.name} (BPS ${spec.code})`, () => {
      const ds = JSON.parse(fs.readFileSync(path.join(PILOT_DIR, spec.file), "utf8")) as PilotDataset;
      const validRegencies = new Map(
        registry.records
          .filter((r) => r.province_bps_code === spec.code)
          .map((r) => [r.regency_bps_code, r])
      );

      it(`has complete 2021–2025 coverage (${spec.regencies} regencies × 3 indicators × 5 years = ${spec.expectedObs} obs)`, () => {
        expect(ds.province_bps_code).toBe(spec.code);
        expect(ds.regency_count).toBe(spec.regencies);
        expect(ds.years).toEqual([2021, 2022, 2023, 2024, 2025]);
        expect(ds.observations).toHaveLength(spec.expectedObs);
        expect(ds.verified_observations).toBe(spec.expectedObs);
        expect(ds.missing_observations).toBe(0);
        expect(ds.provincial_benchmarks).toHaveLength(15);
      });

      it("has unique keys, valid canonical registry references, valid ranges, and complete source metadata", () => {
        const seenKeys = new Set<string>();
        const coveredRegs = new Set<string>();

        for (const o of ds.observations) {
          expect(o.province_bps_code).toBe(spec.code);
          expect(o.regency_bps_code.startsWith(spec.code)).toBe(true);
          const regRef = validRegencies.get(o.regency_bps_code);
          expect(regRef).toBeDefined();
          expect(o.kemendagri_code).toBe(regRef?.kemendagri_code);
          coveredRegs.add(o.regency_bps_code);

          const key = `${o.province_bps_code}:${o.regency_bps_code}:${o.indicator_id}:${o.year}`;
          expect(seenKeys.has(key)).toBe(false);
          seenKeys.add(key);

          expect(o.value).not.toBeNull();
          expect(Number.isFinite(o.value)).toBe(true);
          expect(o.raw_value_precision).toMatch(/^\d+\.\d{2}$/);
          expect(o.is_authoritative_benchmark).toBe(false);
          expect(o.verification_status).toBe("verified_bps_official");
          expect(o.source_url).toMatch(/^https:\/\/(sumut|jabar|jatim|www)\.bps\.go\.id\//);
          expect(o.source_table_title.length).toBeGreaterThan(10);
          expect(o.methodology.length).toBeGreaterThan(10);

          if (o.indicator_id === "kemiskinan") {
            expect(o.unit).toBe("persen");
            expect(o.reference_period).toBe(`Maret ${o.year}`);
            expect(o.value!).toBeGreaterThanOrEqual(0);
            expect(o.value!).toBeLessThanOrEqual(60);
          } else if (o.indicator_id === "rls") {
            expect(o.unit).toBe("tahun");
            expect(o.value!).toBeGreaterThanOrEqual(3);
            expect(o.value!).toBeLessThanOrEqual(16);
          } else {
            expect(o.unit).toBe("tahun");
            expect(o.value!).toBeGreaterThanOrEqual(55);
            expect(o.value!).toBeLessThanOrEqual(85);
          }
        }
        expect(coveredRegs.size).toBe(spec.regencies);
      });

      it("matches all 15 official provincial benchmarks against national 2021–2025 baseline verbatim", () => {
        expect(ds.provincial_benchmarks).toHaveLength(15);
        for (const b of ds.provincial_benchmarks) {
          expect(b.is_authoritative_benchmark).toBe(true);
          let expected: number | null = null;
          if (b.year < 2025) {
            expected = natHist.years[String(b.year)]?.values?.[spec.code]?.[b.indicator_id] ?? null;
          } else {
            expected =
              nat2025.observations.find(
                (o) => o.province_bps_code === spec.code && o.indicator_id === b.indicator_id
              )?.value ?? null;
          }
          expect(expected).not.toBeNull();
          expect(b.value).toBe(expected);
        }
      });
    });
  }
});
