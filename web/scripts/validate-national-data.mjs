#!/usr/bin/env node
/**
 * ARUNIKA — Fail-Closed National Dataset Validation Gates (Phase 2)
 * Validates the 2025 38-province national snapshot against:
 *   NG1: Master province reference & source file integrity
 *   NG2: 38 unique verified BPS province codes (cross-checked against bps_kode_relasi_provinces_2025_1.json)
 *   NG3: Uniqueness — zero duplicate (province_bps_code, indicator_id, reference_year, reference_period)
 *   NG4: Numeric ranges & explicit missing-value handling (null preserved, never 0)
 *   NG5: Correct units per indicator (persen / tahun)
 *   NG6: Methodology consistency (March poverty, RLS 25+ Metode Baru, UHH LF SP2020 combined)
 *   NG7: Complete source provenance per observation
 *   NG8: Observation count reconciliation (verified + missing === expected 114)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_WEB_ROOT = path.resolve(__dirname, "..");
const DEFAULT_DATA_ROOT = path.resolve(DEFAULT_WEB_ROOT, "..", "data");

const EXPECTED_INDICATORS = {
  kemiskinan: {
    unit: "persen",
    requiredPeriodToken: "Maret",
    forbiddenPeriodTokens: ["September"],
    requiredMethodToken: "Susenas",
    forbiddenMethodTokens: [],
  },
  rls: {
    unit: "tahun",
    requiredPeriodToken: "2025",
    forbiddenPeriodTokens: [],
    requiredMethodToken: "Metode Baru",
    forbiddenMethodTokens: ["15 Tahun ke Atas", "Metode Lama", "var_id=44"],
  },
  uhh: {
    unit: "tahun",
    requiredPeriodToken: "2025",
    forbiddenPeriodTokens: [],
    requiredMethodToken: "SP2020",
    forbiddenMethodTokens: ["SP2010", "var_id=43", "Laki-laki saja", "Perempuan saja"],
  },
};

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function validateNationalDataset(options = {}) {
  const dataRoot = options.dataRoot ?? DEFAULT_DATA_ROOT;
  const masterPath = path.join(
    dataRoot,
    "raw",
    "national",
    "bps_kode_relasi_provinces_2025_1.json"
  );
  const datasetPath =
    options.datasetPath ??
    path.join(
      dataRoot,
      "processed",
      "national",
      "indonesia_provinces_2025.json"
    );

  const gates = [];
  const pushGate = (gate, name, issues, summary) => {
    gates.push({
      gate,
      name,
      passed: issues.length === 0,
      issues,
      summary: issues.length === 0 ? summary : `${name} GAGAL (${issues.length} temuan).`,
    });
  };

  // NG1: File & Master Reference Integrity
  const ng1 = [];
  let masterProvinces = [];
  let dataset = null;
  let datasetSha256 = null;
  if (!fs.existsSync(masterPath)) {
    ng1.push({ code: "NG1_MASTER_MISSING", message: `Master kode provinsi tidak ditemukan: ${masterPath}` });
  } else {
    try {
      masterProvinces = JSON.parse(fs.readFileSync(masterPath, "utf8"));
      if (!Array.isArray(masterProvinces) || masterProvinces.length !== 38) {
        ng1.push({ code: "NG1_MASTER_COUNT", message: `Master provinsi harus memuat tepat 38 entri.` });
      }
    } catch (e) {
      ng1.push({ code: "NG1_MASTER_INVALID_JSON", message: e.message });
    }
  }
  if (!fs.existsSync(datasetPath)) {
    ng1.push({ code: "NG1_DATASET_MISSING", message: `Dataset nasional tidak ditemukan: ${datasetPath}` });
  } else {
    try {
      datasetSha256 = sha256File(datasetPath);
      dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8"));
    } catch (e) {
      ng1.push({ code: "NG1_DATASET_INVALID_JSON", message: e.message });
    }
  }
  pushGate(
    "NG1",
    "Gate NG1 — File & Master Reference Integrity",
    ng1,
    `Master 38 provinsi dan dataset nasional terbaca (sha256=${datasetSha256?.slice(0, 16)}...).`
  );

  const masterCodes = new Map(masterProvinces.map((p) => [p.kode_bps, p]));
  const observations = Array.isArray(dataset?.observations) ? dataset.observations : [];
  const provincesInDataset = Array.isArray(dataset?.provinces) ? dataset.provinces : [];

  // NG2: 38 Unique Verified BPS Province Codes
  const ng2 = [];
  const seenProvCodes = new Set();
  for (const p of provincesInDataset) {
    const code = String(p.bps_code ?? "").trim();
    if (!code || !masterCodes.has(code)) {
      ng2.push({ code: "NG2_UNVERIFIED_PROVINCE_CODE", message: `Kode provinsi tidak ada di master BPS SIG: '${code}' (${p.name})` });
    } else if (seenProvCodes.has(code)) {
      ng2.push({ code: "NG2_DUPLICATE_PROVINCE_CODE", message: `Duplikasi kode provinsi di daftar provinsi: '${code}'` });
    } else {
      seenProvCodes.add(code);
      const ref = masterCodes.get(code);
      if (String(p.kemendagri_code ?? "").trim() !== ref.kode_pum) {
        ng2.push({ code: "NG2_KEMENDAGRI_MISMATCH", message: `Kode PUM ${p.name} (${p.kemendagri_code}) tidak cocok dengan master (${ref.kode_pum}).` });
      }
    }
  }
  if (seenProvCodes.size !== 38) {
    ng2.push({ code: "NG2_PROVINCE_COUNT_MISMATCH", message: `Jumlah provinsi unik = ${seenProvCodes.size}, seharusnya 38.` });
  }
  for (const obs of observations) {
    if (!masterCodes.has(String(obs.province_bps_code ?? ""))) {
      ng2.push({ code: "NG2_OBS_INVALID_BPS_CODE", message: `Observasi memuat kode BPS tidak valid: '${obs.province_bps_code}'` });
    }
  }
  pushGate("NG2", "Gate NG2 — 38 Unique Verified BPS Province Codes", ng2, "38/38 kode BPS & Kemendagri PUM unik dan cocok dengan master resmi BPS SIG.");

  // NG3: No Duplicate (province_bps_code, indicator_id, reference_year, reference_period)
  const ng3 = [];
  const seenKeys = new Set();
  for (const obs of observations) {
    const key = `${obs.province_bps_code}||${obs.indicator_id}||${obs.reference_year}||${obs.reference_period}`;
    if (seenKeys.has(key)) {
      ng3.push({ code: "NG3_DUPLICATE_OBSERVATION", message: `Duplikasi observasi: ${key}` });
    } else {
      seenKeys.add(key);
    }
  }
  pushGate("NG3", "Gate NG3 — Observation Uniqueness", ng3, `Seluruh ${seenKeys.size} kombinasi (provinsi, indikator, tahun, periode) unik.`);

  // NG4: Valid Numeric Ranges & Explicit Missing-Value Handling
  const ng4 = [];
  let verifiedCount = 0;
  let missingCount = 0;
  for (const obs of observations) {
    const ref = `${obs.province_bps_code}/${obs.indicator_id}/${obs.reference_year}`;
    if (obs.value === null) {
      if (obs.verification_status === "verified") {
        ng4.push({ code: "NG4_NULL_MARKED_VERIFIED", message: `Nilai null tidak boleh berstatus verified (${ref}).` });
      }
      if (!obs.missing_reason || String(obs.missing_reason).trim().length === 0) {
        ng4.push({ code: "NG4_MISSING_REASON_REQUIRED", message: `Nilai null wajib mencantumkan missing_reason (${ref}).` });
      }
      missingCount += 1;
      continue;
    }
    if (typeof obs.value !== "number" || !Number.isFinite(obs.value)) {
      ng4.push({ code: "NG4_NON_FINITE_VALUE", message: `Nilai bukan numerik terhingga pada ${ref}: '${obs.value}'.` });
      continue;
    }
    if (obs.indicator_id === "kemiskinan" && (obs.value < 0 || obs.value > 100)) {
      ng4.push({ code: "NG4_POVERTY_OUT_OF_RANGE", message: `Persentase kemiskinan di luar 0–100 pada ${ref}: ${obs.value}.` });
    }
    if (obs.indicator_id === "rls" && obs.value < 0) {
      ng4.push({ code: "NG4_NEGATIVE_RLS", message: `Nilai RLS negatif pada ${ref}: ${obs.value}.` });
    }
    if (obs.indicator_id === "uhh" && obs.value <= 0) {
      ng4.push({ code: "NG4_NON_POSITIVE_UHH", message: `Nilai UHH harus > 0 pada ${ref}: ${obs.value}.` });
    }
    if (obs.verification_status === "verified") {
      verifiedCount += 1;
    } else {
      ng4.push({ code: "NG4_NON_NULL_NOT_VERIFIED", message: `Nilai numerik terisi harus berstatus verified atau dibiarkan null (${ref}, status=${obs.verification_status}).` });
    }
  }
  pushGate("NG4", "Gate NG4 — Numeric Ranges & Missing-Value Integrity", ng4, `${verifiedCount} nilai numerik terverifikasi valid, ${missingCount} nilai null eksplisit beralasan.`);

  // NG5: Correct Units
  const ng5 = [];
  for (const obs of observations) {
    const spec = EXPECTED_INDICATORS[obs.indicator_id];
    if (!spec) {
      ng5.push({ code: "NG5_UNKNOWN_INDICATOR", message: `Indikator tidak dikenal: '${obs.indicator_id}'.` });
      continue;
    }
    if (obs.unit !== spec.unit) {
      ng5.push({ code: "NG5_UNIT_MISMATCH", message: `Satuan '${obs.unit}' tidak cocok untuk '${obs.indicator_id}' (seharusnya '${spec.unit}').` });
    }
  }
  pushGate("NG5", "Gate NG5 — Unit Integrity", ng5, `Seluruh ${observations.length} observasi memakai satuan baku (persen / tahun).`);

  // NG6: Methodology Consistency
  const ng6 = [];
  for (const obs of observations) {
    const spec = EXPECTED_INDICATORS[obs.indicator_id];
    if (!spec) continue;
    const period = String(obs.reference_period ?? "");
    const meth = String(obs.methodology ?? "");
    if (obs.value !== null) {
      if (spec.requiredPeriodToken && !period.includes(spec.requiredPeriodToken)) {
        ng6.push({ code: "NG6_PERIOD_TOKEN_MISSING", message: `Periode '${period}' tidak memuat '${spec.requiredPeriodToken}' untuk ${obs.indicator_id} (${obs.province_bps_code}).` });
      }
      for (const bad of spec.forbiddenPeriodTokens) {
        if (period.includes(bad)) {
          ng6.push({ code: "NG6_FORBIDDEN_PERIOD", message: `Periode terlarang '${bad}' terdeteksi untuk ${obs.indicator_id} (${obs.province_bps_code}).` });
        }
      }
      if (spec.requiredMethodToken && !meth.includes(spec.requiredMethodToken)) {
        ng6.push({ code: "NG6_METHOD_TOKEN_MISSING", message: `Metodologi '${meth}' tidak memuat '${spec.requiredMethodToken}' untuk ${obs.indicator_id} (${obs.province_bps_code}).` });
      }
      for (const bad of spec.forbiddenMethodTokens) {
        if (meth.includes(bad)) {
          ng6.push({ code: "NG6_FORBIDDEN_METHOD", message: `Metodologi terlarang '${bad}' terdeteksi untuk ${obs.indicator_id} (${obs.province_bps_code}).` });
        }
      }
    }
  }
  pushGate("NG6", "Gate NG6 — Methodology Consistency", ng6, "Metodologi seluruh nilai terverifikasi konsisten (Kemiskinan Maret, RLS Metode Baru 25+, UHH LF SP2020 gabungan).");

  // NG7: Source Provenance per Observation
  const ng7 = [];
  for (const obs of observations) {
    const ref = `${obs.province_bps_code}/${obs.indicator_id}/${obs.reference_year}`;
    if (obs.value !== null) {
      if (!obs.source_url || !String(obs.source_url).startsWith("https://")) {
        ng7.push({ code: "NG7_SOURCE_URL_MISSING", message: `source_url HTTPS wajib ada pada ${ref}.` });
      }
      if (!obs.source_table_name || String(obs.source_table_name).trim().length === 0) {
        ng7.push({ code: "NG7_SOURCE_TABLE_MISSING", message: `source_table_name wajib ada pada ${ref}.` });
      }
      if (!obs.retrieval_date || !/^\d{4}-\d{2}-\d{2}$/.test(String(obs.retrieval_date))) {
        ng7.push({ code: "NG7_RETRIEVAL_DATE_INVALID", message: `retrieval_date ISO (YYYY-MM-DD) wajib valid pada ${ref}.` });
      }
    }
  }
  pushGate("NG7", "Gate NG7 — Source Provenance Integrity", ng7, `Seluruh observasi terverifikasi memiliki URL resmi, nama tabel, dan tanggal pengambilan ISO.`);

  // NG8: Observation Count Reconciliation
  const ng8 = [];
  const expectedTotal = 38 * 3;
  if (observations.length !== expectedTotal) {
    ng8.push({ code: "NG8_EXPECTED_SLOTS_MISMATCH", message: `Total slot observasi = ${observations.length}, seharusnya ${expectedTotal} (38 provinsi × 3 indikator).` });
  }
  if (verifiedCount + missingCount !== observations.length) {
    ng8.push({ code: "NG8_COUNT_RECONCILIATION_MISMATCH", message: `verified (${verifiedCount}) + missing (${missingCount}) != total (${observations.length}).` });
  }
  if (
    dataset?.summary &&
    (dataset.summary.verified_observations !== verifiedCount ||
      dataset.summary.missing_observations !== missingCount)
  ) {
    ng8.push({ code: "NG8_SUMMARY_COUNT_MISMATCH", message: `Ringkasan summary tidak cocok dengan hitungan aktual (verified=${verifiedCount}, missing=${missingCount}).` });
  }
  pushGate(
    "NG8",
    "Gate NG8 — Observation Count Reconciliation",
    ng8,
    `Rekonsiliasi tepat: ${verifiedCount} terverifikasi + ${missingCount} null eksplisit = ${observations.length}/${expectedTotal} slot.`
  );

  const passedGates = gates.filter((g) => g.passed).length;
  return {
    passed: passedGates === gates.length,
    gateCount: gates.length,
    passedGates,
    failedGates: gates.length - passedGates,
    datasetSha256,
    metrics: {
      provinceCount: seenProvCodes.size,
      totalSlots: observations.length,
      verifiedObservations: verifiedCount,
      missingObservations: missingCount,
      expectedMax: expectedTotal,
    },
    gates,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const jsonMode = process.argv.includes("--json");
  const report = validateNationalDataset();
  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("============================================================");
    console.log("ARUNIKA — NATIONAL 2025 DATASET VALIDATION GATES (NG1–NG8)");
    console.log("============================================================");
    for (const g of report.gates) {
      console.log(`[${g.passed ? "PASS" : "FAIL"}] ${g.name}`);
      console.log(`       ${g.summary}`);
      for (const issue of g.issues.slice(0, 5)) {
        console.log(`       - ${issue.code}: ${issue.message}`);
      }
      if (g.issues.length > 5) {
        console.log(`       ... (+${g.issues.length - 5} temuan lainnya)`);
      }
    }
    console.log("------------------------------------------------------------");
    console.log(
      `RESULT: ${report.passed ? "LOLOS" : "GAGAL"} (${report.passedGates}/${report.gateCount} gates passed; verified=${report.metrics.verifiedObservations}, missing=${report.metrics.missingObservations})`
    );
    console.log("============================================================");
  }
  process.exitCode = report.passed ? 0 : 1;
}
