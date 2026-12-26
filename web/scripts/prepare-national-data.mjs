#!/usr/bin/env node
/**
 * ARUNIKA — Deterministic National 2025 Dataset Compiler (Phase 2)
 *
 * Reads ONLY verified raw BPS files in `data/raw/national/`:
 *   - `bps_kode_relasi_provinces_2025_1.json` (38 provinces BPS + Kemendagri)
 *   - `bps_national_2025_verified_sources.json` (114 verified province-indicator values + 3 Indonesia benchmarks)
 *
 * Outputs:
 *   - `data/processed/national/indonesia_provinces_2025.json`
 *   - `data/processed/national/indonesia_provinces_2025.csv`
 *   - `web/lib/data/generated/national-2025.generated.json`
 *
 * Strictly read-only against legacy Lampung files in `data/`.
 * Never interpolates, rounds, or fabricates missing observations.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_WEB_ROOT = path.resolve(__dirname, "..");
const DEFAULT_DATA_ROOT = path.resolve(DEFAULT_WEB_ROOT, "..", "data");

const PROVINCE_ID_BY_BPS = {
  "11": { regionId: "id-prov-aceh", name: "Aceh", islandGroup: "Sumatera" },
  "12": { regionId: "id-prov-sumatera-utara", name: "Sumatera Utara", islandGroup: "Sumatera" },
  "13": { regionId: "id-prov-sumatera-barat", name: "Sumatera Barat", islandGroup: "Sumatera" },
  "14": { regionId: "id-prov-riau", name: "Riau", islandGroup: "Sumatera" },
  "15": { regionId: "id-prov-jambi", name: "Jambi", islandGroup: "Sumatera" },
  "16": { regionId: "id-prov-sumatera-selatan", name: "Sumatera Selatan", islandGroup: "Sumatera" },
  "17": { regionId: "id-prov-bengkulu", name: "Bengkulu", islandGroup: "Sumatera" },
  "18": { regionId: "id-prov-lampung", name: "Lampung", islandGroup: "Sumatera" },
  "19": { regionId: "id-prov-kepulauan-bangka-belitung", name: "Kepulauan Bangka Belitung", islandGroup: "Sumatera" },
  "21": { regionId: "id-prov-kepulauan-riau", name: "Kepulauan Riau", islandGroup: "Sumatera" },
  "31": { regionId: "id-prov-dki-jakarta", name: "DKI Jakarta", islandGroup: "Jawa" },
  "32": { regionId: "id-prov-jawa-barat", name: "Jawa Barat", islandGroup: "Jawa" },
  "33": { regionId: "id-prov-jawa-tengah", name: "Jawa Tengah", islandGroup: "Jawa" },
  "34": { regionId: "id-prov-di-yogyakarta", name: "DI Yogyakarta", islandGroup: "Jawa" },
  "35": { regionId: "id-prov-jawa-timur", name: "Jawa Timur", islandGroup: "Jawa" },
  "36": { regionId: "id-prov-banten", name: "Banten", islandGroup: "Jawa" },
  "51": { regionId: "id-prov-bali", name: "Bali", islandGroup: "Bali dan Nusa Tenggara" },
  "52": { regionId: "id-prov-nusa-tenggara-barat", name: "Nusa Tenggara Barat", islandGroup: "Bali dan Nusa Tenggara" },
  "53": { regionId: "id-prov-nusa-tenggara-timur", name: "Nusa Tenggara Timur", islandGroup: "Bali dan Nusa Tenggara" },
  "61": { regionId: "id-prov-kalimantan-barat", name: "Kalimantan Barat", islandGroup: "Kalimantan" },
  "62": { regionId: "id-prov-kalimantan-tengah", name: "Kalimantan Tengah", islandGroup: "Kalimantan" },
  "63": { regionId: "id-prov-kalimantan-selatan", name: "Kalimantan Selatan", islandGroup: "Kalimantan" },
  "64": { regionId: "id-prov-kalimantan-timur", name: "Kalimantan Timur", islandGroup: "Kalimantan" },
  "65": { regionId: "id-prov-kalimantan-utara", name: "Kalimantan Utara", islandGroup: "Kalimantan" },
  "71": { regionId: "id-prov-sulawesi-utara", name: "Sulawesi Utara", islandGroup: "Sulawesi" },
  "72": { regionId: "id-prov-sulawesi-tengah", name: "Sulawesi Tengah", islandGroup: "Sulawesi" },
  "73": { regionId: "id-prov-sulawesi-selatan", name: "Sulawesi Selatan", islandGroup: "Sulawesi" },
  "74": { regionId: "id-prov-sulawesi-tenggara", name: "Sulawesi Tenggara", islandGroup: "Sulawesi" },
  "75": { regionId: "id-prov-gorontalo", name: "Gorontalo", islandGroup: "Sulawesi" },
  "76": { regionId: "id-prov-sulawesi-barat", name: "Sulawesi Barat", islandGroup: "Sulawesi" },
  "81": { regionId: "id-prov-maluku", name: "Maluku", islandGroup: "Maluku" },
  "82": { regionId: "id-prov-maluku-utara", name: "Maluku Utara", islandGroup: "Maluku" },
  "91": { regionId: "id-prov-papua-barat", name: "Papua Barat", islandGroup: "Papua" },
  "92": { regionId: "id-prov-papua-barat-daya", name: "Papua Barat Daya", islandGroup: "Papua" },
  "94": { regionId: "id-prov-papua", name: "Papua", islandGroup: "Papua" },
  "95": { regionId: "id-prov-papua-selatan", name: "Papua Selatan", islandGroup: "Papua" },
  "96": { regionId: "id-prov-papua-tengah", name: "Papua Tengah", islandGroup: "Papua" },
  "97": { regionId: "id-prov-papua-pegunungan", name: "Papua Pegunungan", islandGroup: "Papua" },
};

const INDICATOR_ORDER = ["kemiskinan", "rls", "uhh"];

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function csvCell(val) {
  const s = val === null || val === undefined ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function prepareNationalData(options = {}) {
  const dataRoot = options.dataRoot ?? DEFAULT_DATA_ROOT;
  const webRoot = options.webRoot ?? DEFAULT_WEB_ROOT;

  const masterPath = path.join(dataRoot, "raw", "national", "bps_kode_relasi_provinces_2025_1.json");
  const rawValuesPath = path.join(dataRoot, "raw", "national", "bps_national_2025_verified_sources.json");

  const masterBuf = fs.readFileSync(masterPath);
  const rawValuesBuf = fs.readFileSync(rawValuesPath);
  const masterSha256 = sha256Buffer(masterBuf);
  const rawValuesSha256 = sha256Buffer(rawValuesBuf);

  const master = JSON.parse(masterBuf.toString("utf8"));
  const rawValues = JSON.parse(rawValuesBuf.toString("utf8"));

  if (!Array.isArray(master) || master.length !== 38) {
    throw new Error(`Expected 38 provinces in master file, got ${master?.length}`);
  }

  const provinces = master
    .map((m) => {
      const meta = PROVINCE_ID_BY_BPS[m.kode_bps];
      if (!meta) {
        throw new Error(`Unmapped BPS province code in master file: ${m.kode_bps}`);
      }
      return {
        region_id: meta.regionId,
        bps_code: m.kode_bps,
        kemendagri_code: m.kode_pum,
        name: meta.name,
        official_bps_name: m.nama_bps,
        island_group: meta.islandGroup,
        periode_bps: m.periode_bps,
        periode_pum: m.periode_pum,
      };
    })
    .sort((a, b) => a.bps_code.localeCompare(b.bps_code));

  const observations = [];
  const nationalBenchmarks = [];
  let verifiedCount = 0;
  let missingCount = 0;

  for (const indId of INDICATOR_ORDER) {
    const ind = rawValues.indicators[indId];
    if (!ind) {
      throw new Error(`Missing indicator block in raw national snapshot: ${indId}`);
    }

    const refRaw = ind.national_reference_raw;
    const refVal = refRaw !== null && refRaw !== undefined ? Number(refRaw) : null;
    if (refVal !== null && !Number.isFinite(refVal)) {
      throw new Error(`Invalid national reference value for ${indId}: ${refRaw}`);
    }

    nationalBenchmarks.push({
      indicator_id: ind.indicator_id,
      official_name: ind.official_name,
      reference_year: ind.reference_year,
      reference_period: ind.reference_period,
      value: refVal,
      raw_value_precision: refRaw ?? null,
      unit: ind.unit,
      display_unit: ind.display_unit,
      methodology: ind.methodology,
      source_url: ind.source_url,
      source_table_name: ind.source_table_name,
      last_updated: ind.last_updated,
      retrieval_date: rawValues.retrieval_date,
    });

    for (const prov of provinces) {
      const rawStr = Object.prototype.hasOwnProperty.call(
        ind.values_by_bps_code,
        prov.bps_code
      )
        ? ind.values_by_bps_code[prov.bps_code]
        : null;

      let value = null;
      let verificationStatus = "missing_unverified";
      let missingReason = null;

      if (rawStr !== null && rawStr !== undefined && String(rawStr).trim() !== "") {
        const parsed = Number(String(rawStr).trim());
        if (!Number.isFinite(parsed)) {
          throw new Error(
            `Non-finite numeric value for ${indId}/${prov.bps_code}: ${rawStr}`
          );
        }
        value = parsed;
        verificationStatus = "verified";
        verifiedCount += 1;
      } else {
        missingReason = `Observasi ${indId} untuk ${prov.name} (BPS ${prov.bps_code}) belum tersedia/terverifikasi pada sumber BPS.`;
        missingCount += 1;
      }

      observations.push({
        region_id: prov.region_id,
        province_bps_code: prov.bps_code,
        province_kemendagri_code: prov.kemendagri_code,
        province_name: prov.name,
        island_group: prov.island_group,
        indicator_id: ind.indicator_id,
        indicator_official_name: ind.official_name,
        reference_year: ind.reference_year,
        reference_period: ind.reference_period,
        value,
        raw_value_precision: value !== null ? String(rawStr).trim() : null,
        value_state: value !== null ? "present" : "missing",
        unit: ind.unit,
        display_unit: ind.display_unit,
        methodology: ind.methodology,
        source_url: ind.source_url,
        source_table_name: ind.source_table_name,
        last_updated: ind.last_updated,
        retrieval_date: rawValues.retrieval_date,
        verification_status: verificationStatus,
        missing_reason: missingReason,
      });
    }
  }

  const datasetVersion = "v1.0.0-national2025-bps";
  const outputPayload = {
    dataset_id: "arunika-indonesia-provinces-2025",
    dataset_version: datasetVersion,
    schema_version: "1.0.0-arunika-phase2",
    geography_era: rawValues.geography_era,
    boundary_version: "bps-38-prov-2025_1",
    reference_year: 2025,
    retrieval_date: rawValues.retrieval_date,
    source_checksums_sha256: {
      bps_kode_relasi_provinces_2025_1: masterSha256,
      bps_national_2025_verified_sources: rawValuesSha256,
    },
    excluded_non_matching_urls: rawValues.excluded_non_matching_urls,
    summary: {
      province_count: provinces.length,
      indicator_count: INDICATOR_ORDER.length,
      expected_max_observations: provinces.length * INDICATOR_ORDER.length,
      verified_observations: verifiedCount,
      missing_observations: missingCount,
      is_complete_panel: missingCount === 0,
    },
    provinces,
    national_benchmarks: nationalBenchmarks,
    observations,
  };

  const outProcessedDir = path.join(dataRoot, "processed", "national");
  const outGenDir = path.join(webRoot, "lib", "data", "generated");
  fs.mkdirSync(outProcessedDir, { recursive: true });
  fs.mkdirSync(outGenDir, { recursive: true });

  const jsonString = JSON.stringify(outputPayload, null, 2) + "\n";
  const processedJsonPath = path.join(outProcessedDir, "indonesia_provinces_2025.json");
  const genJsonPath = path.join(outGenDir, "national-2025.generated.json");
  fs.writeFileSync(processedJsonPath, jsonString, "utf8");
  fs.writeFileSync(genJsonPath, JSON.stringify(outputPayload) + "\n", "utf8");

  const csvHeaders = [
    "province_bps_code",
    "province_kemendagri_code",
    "province_name",
    "indicator_id",
    "reference_year",
    "reference_period",
    "value",
    "unit",
    "source_url",
    "source_table_name",
    "retrieval_date",
    "methodology",
    "verification_status",
  ];
  const csvLines = [csvHeaders.join(",")];
  for (const obs of observations) {
    csvLines.push(
      [
        obs.province_bps_code,
        obs.province_kemendagri_code,
        obs.province_name,
        obs.indicator_id,
        obs.reference_year,
        obs.reference_period,
        obs.raw_value_precision ?? "",
        obs.unit,
        obs.source_url,
        obs.source_table_name,
        obs.retrieval_date,
        obs.methodology,
        obs.verification_status,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  const processedCsvPath = path.join(outProcessedDir, "indonesia_provinces_2025.csv");
  fs.writeFileSync(processedCsvPath, csvLines.join("\n") + "\n", "utf8");

  const outputSha = sha256Buffer(Buffer.from(jsonString, "utf8"));
  console.log(
    `[prepare-national-data] Built ${datasetVersion}: ${provinces.length} provinces, ${verifiedCount} verified + ${missingCount} missing = ${observations.length} slots (sha256=${outputSha.slice(0, 16)}...).`
  );
  return {
    processedJsonPath,
    processedCsvPath,
    genJsonPath,
    outputSha,
    summary: outputPayload.summary,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  prepareNationalData();
}
