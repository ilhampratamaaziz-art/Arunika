import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..");
const GEO_DIR = path.join(process.cwd(), "public/geojson/regencies");
const MANIFEST_PATH = path.join(GEO_DIR, "manifest.json");
const REGISTRY_PATH = path.join(ROOT, "data/registry/canonical_regencies_514_2025.json");

describe("ARUNIKA Phase 6 — National Regency GeoJSON Validation (38 Provinces / 514 Kab-Kota)", () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as {
    total_provinces: number;
    provinces_complete: number;
    total_features_matched: number;
    total_expected: number;
    total_missing: number;
    total_invalid: number;
    mismatch_count: number;
    total_size_mb: number;
    provinces: {
      province_bps_code: string;
      province_name: string;
      feature_count: number;
      expected_count: number;
      matched: boolean;
      size_kb: number;
      file: string;
    }[];
  };

  const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8")) as {
    records: { province_bps_code: string; regency_bps_code: string }[];
  };

  it("manifest reports 38/38 complete provinces and 514/514 matched BPS features with 0 errors", () => {
    expect(manifest.total_provinces).toBe(38);
    expect(manifest.provinces_complete).toBe(38);
    expect(manifest.total_features_matched).toBe(514);
    expect(manifest.total_expected).toBe(514);
    expect(manifest.total_missing).toBe(0);
    expect(manifest.total_invalid).toBe(0);
    expect(manifest.mismatch_count).toBe(0);
    expect(manifest.total_size_mb).toBeLessThan(10);
  });

  it("every single GeoJSON file contains unique valid BPS codes matching canonical registry with non-empty geometry", () => {
    const validByCode = new Map(registry.records.map((r) => [r.regency_bps_code, r]));
    const globalSeen = new Set<string>();

    for (const p of manifest.provinces) {
      const geoPath = path.join(GEO_DIR, `${p.province_bps_code}.geojson`);
      expect(fs.existsSync(geoPath)).toBe(true);
      const geo = JSON.parse(fs.readFileSync(geoPath, "utf8")) as {
        type: string;
        features: {
          type: string;
          properties: { bps_code: string; kdprov: string; kdkab: string; name: string };
          geometry: { type: string; coordinates: unknown[] };
        }[];
      };
      expect(geo.type).toBe("FeatureCollection");
      expect(geo.features).toHaveLength(p.expected_count);

      for (const f of geo.features) {
        const code = f.properties.bps_code;
        expect(code).toMatch(/^\d{4}$/);
        expect(code.startsWith(p.province_bps_code)).toBe(true);
        expect(validByCode.get(code)?.province_bps_code).toBe(p.province_bps_code);
        expect(globalSeen.has(code)).toBe(false);
        globalSeen.add(code);
        expect(["Polygon", "MultiPolygon"]).toContain(f.geometry.type);
        expect(f.geometry.coordinates.length).toBeGreaterThan(0);
      }
    }

    expect(globalSeen.size).toBe(514);
  });
});
