#!/usr/bin/env node
/**
 * ARUNIKA — Deterministic 38-Province National GeoJSON Compiler
 *
 * Joins `data/raw/national/indonesia_38_provinces_raw.geojson` (MIT license:
 * denyherianto/indonesia-geojson-topojson-maps-with-38-provinces) strictly by
 * normalized province name onto our verified BPS SIG province master
 * (`bps_kode_relasi_provinces_2025_1.json`) and 2025 dataset
 * (`indonesia_provinces_2025.json`).
 *
 * IMPORTANT: The raw third-party GeoJSON carries duplicated parent Kemendagri
 * codes (91/92) inside `KODE_PROV` for the 6 Papua provinces. This script
 * discards `KODE_PROV` and assigns unique, verified BPS codes (91, 92, 94, 95,
 * 96, 97) and Kemendagri PUM codes (92, 96, 91, 93, 94, 95) verified against
 * BPS SIG API + real-world geographic bounding boxes.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_WEB_ROOT = path.resolve(__dirname, "..");
const DEFAULT_DATA_ROOT = path.resolve(DEFAULT_WEB_ROOT, "..", "data");

const NAME_ALIASES = new Map([
  ["daerah istimewa yogyakarta", "DI Yogyakarta"],
  ["d i yogyakarta", "DI Yogyakarta"],
  ["kep. bangka belitung", "Kepulauan Bangka Belitung"],
  ["kep. riau", "Kepulauan Riau"],
]);

function normalizeName(raw) {
  const lower = String(raw ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return (NAME_ALIASES.get(lower) ?? raw.trim()).toLowerCase();
}

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function prepareNationalGeoJson(options = {}) {
  const dataRoot = options.dataRoot ?? DEFAULT_DATA_ROOT;
  const webRoot = options.webRoot ?? DEFAULT_WEB_ROOT;

  const rawGeoPath = path.join(dataRoot, "raw", "national", "indonesia_38_provinces_raw.geojson");
  const datasetPath = path.join(dataRoot, "processed", "national", "indonesia_provinces_2025.json");
  const outGeoPath = path.join(webRoot, "public", "geojson", "indonesia_38_provinces_2025.geojson");

  const rawGeoBuf = fs.readFileSync(rawGeoPath);
  const rawGeoSha = sha256Buffer(rawGeoBuf);
  const rawGeo = JSON.parse(rawGeoBuf.toString("utf8"));
  const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8"));

  const provByNormName = new Map(
    dataset.provinces.map((p) => [normalizeName(p.name), p])
  );
  const obsByCodeInd = new Map(
    dataset.observations.map((o) => [`${o.province_bps_code}||${o.indicator_id}`, o])
  );

  const seenBpsCodes = new Set();
  const features = rawGeo.features.map((ft) => {
    const rawName = String(ft.properties?.PROVINSI ?? "").trim();
    const prov = provByNormName.get(normalizeName(rawName));
    if (!prov) {
      throw new Error(`Unmatched province name in raw GeoJSON: '${rawName}'`);
    }
    if (seenBpsCodes.has(prov.bps_code)) {
      throw new Error(`Duplicate province mapping in raw GeoJSON: ${prov.bps_code} (${prov.name})`);
    }
    seenBpsCodes.add(prov.bps_code);

    const pov = obsByCodeInd.get(`${prov.bps_code}||kemiskinan`);
    const rls = obsByCodeInd.get(`${prov.bps_code}||rls`);
    const uhh = obsByCodeInd.get(`${prov.bps_code}||uhh`);

    return {
      type: "Feature",
      id: prov.bps_code,
      properties: {
        bps_code: prov.bps_code,
        kemendagri_code: prov.kemendagri_code,
        region_id: prov.region_id,
        province_name: prov.name,
        island_group: prov.island_group,
        reference_year: 2025,
        kemiskinan_2025: pov?.value ?? null,
        kemiskinan_2025_raw: pov?.raw_value_precision ?? null,
        rls_2025: rls?.value ?? null,
        rls_2025_raw: rls?.raw_value_precision ?? null,
        uhh_2025: uhh?.value ?? null,
        uhh_2025_raw: uhh?.raw_value_precision ?? null,
      },
      geometry: ft.geometry,
    };
  });

  if (features.length !== 38 || seenBpsCodes.size !== 38) {
    throw new Error(`Expected exactly 38 unique provinces, got ${features.length}/${seenBpsCodes.size}`);
  }

  features.sort((a, b) => a.id.localeCompare(b.id));

  const outCollection = {
    type: "FeatureCollection",
    name: "indonesia_38_provinces_2025",
    metadata: {
      dataset_version: dataset.dataset_version,
      reference_year: 2025,
      feature_count: 38,
      geometry_source:
        "denyherianto/indonesia-geojson-topojson-maps-with-38-provinces (MIT License), dinormalisasi kode wilayahnya terhadap BPS SIG API periode_bps=2025_1.",
      geometry_source_sha256: rawGeoSha,
      license: "MIT",
      legal_boundary_disclaimer:
        "Peta menggunakan geometri indikatif 38 provinsi berlisensi MIT (bukan penetapan batas wilayah hukum definitif pemerintah). Kode BPS & Kemendagri pada 6 provinsi Papua telah dikoreksi dan diverifikasi silang dengan BPS SIG API.",
    },
    features,
  };

  fs.mkdirSync(path.dirname(outGeoPath), { recursive: true });
  const jsonStr = JSON.stringify(outCollection);
  fs.writeFileSync(outGeoPath, jsonStr, "utf8");
  const outSha = sha256Buffer(Buffer.from(jsonStr, "utf8"));
  console.log(
    `[prepare-national-geojson] Built 38-province GeoJSON (${Buffer.byteLength(jsonStr)} B, sha256=${outSha.slice(0, 16)}...)`
  );
  return { outGeoPath, bytes: Buffer.byteLength(jsonStr), outSha };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  prepareNationalGeoJson();
}
