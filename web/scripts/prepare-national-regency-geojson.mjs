import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..");
const OUT_DIR = path.join(process.cwd(), "public/geojson/regencies");
const RAW_DIR = path.join(ROOT, "data/raw/geospatial/wilkerstat_2025_1");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(RAW_DIR, { recursive: true });

const registry = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/registry/canonical_regencies_514_2025.json"), "utf8")
);
const nat2025 = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "lib/data/generated/national-2025.generated.json"), "utf8")
);
const regByCode = new Map(registry.records.map((r) => [r.regency_bps_code, r]));

// Lightweight perpendicular-distance ring simplifier + 4-decimal rounding (~11m precision)
function sqDist(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}
function sqSegDist(p, a, b) {
  let x = a[0], y = a[1];
  let dx = b[0] - x, dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) { x = b[0]; y = b[1]; }
    else if (t > 0) { x += dx * t; y += dy * t; }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}
function simplifyDPStep(pts, first, last, sqTol, out) {
  let maxSq = sqTol;
  let index = -1;
  for (let i = first + 1; i < last; i += 1) {
    const d = sqSegDist(pts[i], pts[first], pts[last]);
    if (d > maxSq) {
      index = i;
      maxSq = d;
    }
  }
  if (index !== -1) {
    if (index - first > 1) simplifyDPStep(pts, first, index, sqTol, out);
    out.push(pts[index]);
    if (last - index > 1) simplifyDPStep(pts, index, last, sqTol, out);
  }
}
function simplifyRing(ring, tolDeg = 0.002) {
  if (!Array.isArray(ring) || ring.length <= 6) {
    return ring.map((c) => [Number(c[0].toFixed(4)), Number(c[1].toFixed(4))]);
  }
  const sqTol = tolDeg * tolDeg;
  const out = [ring[0]];
  simplifyDPStep(ring, 0, ring.length - 1, sqTol, out);
  out.push(ring[ring.length - 1]);
  const rounded = out.map((c) => [Number(c[0].toFixed(4)), Number(c[1].toFixed(4))]);
  // Ensure closed ring with >= 4 points
  const dedup = [];
  for (const pt of rounded) {
    const prev = dedup[dedup.length - 1];
    if (!prev || sqDist(prev, pt) > 0) dedup.push(pt);
  }
  if (dedup.length < 4) {
    // Fallback: keep rounded unsimplified ring so polygon never becomes degenerate
    return ring.map((c) => [Number(c[0].toFixed(4)), Number(c[1].toFixed(4))]);
  }
  const first = dedup[0];
  const last = dedup[dedup.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    dedup.push([first[0], first[1]]);
  }
  return dedup;
}
function simplifyGeometry(geom) {
  if (!geom || !geom.coordinates) return geom;
  if (geom.type === "Polygon") {
    return { type: "Polygon", coordinates: geom.coordinates.map((r) => simplifyRing(r)) };
  }
  if (geom.type === "MultiPolygon") {
    return {
      type: "MultiPolygon",
      coordinates: geom.coordinates.map((poly) => poly.map((r) => simplifyRing(r))),
    };
  }
  return geom;
}

const API_URL = "https://sig.bps.go.id/api/v1/wilkerstat/child-regions/kabupaten/2025_1?kodeInduk=";
const manifestProvinces = [];
let totalMatched = 0;
let totalMissing = 0;
let totalInvalid = 0;
let totalBytes = 0;
const mismatches = [];

const provs = nat2025.provinces;
// Fetch politely in batches of 4
for (let i = 0; i < provs.length; i += 4) {
  const batch = provs.slice(i, i + 4);
  const results = await Promise.all(
    batch.map(async (p) => {
      const url = `${API_URL}${p.bps_code}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const json = await res.json();
      return { prov: p, url, json };
    })
  );

  for (const { prov, url, json } of results) {
    const rawFeatures = Array.isArray(json.features) ? json.features : [];
    const expectedRegs = registry.records.filter((r) => r.province_bps_code === prov.bps_code);
    const seenCodes = new Set();
    const normFeatures = [];

    for (const f of rawFeatures) {
      const kp = String(f.properties?.kdprov ?? prov.bps_code).padStart(2, "0");
      const kk = String(f.properties?.kdkab ?? "").padStart(2, "0");
      const bpsCode = `${kp}${kk}`;
      const regRef = regByCode.get(bpsCode);

      if (!f.geometry || !f.geometry.coordinates || f.geometry.coordinates.length === 0) {
        totalInvalid += 1;
        mismatches.push({ prov: prov.bps_code, bpsCode, reason: "empty_geometry" });
        continue;
      }
      if (!regRef || regRef.province_bps_code !== prov.bps_code) {
        mismatches.push({ prov: prov.bps_code, bpsCode, reason: "registry_mismatch", rawName: f.properties?.nmkab });
        continue;
      }
      if (seenCodes.has(bpsCode)) {
        mismatches.push({ prov: prov.bps_code, bpsCode, reason: "duplicate_code" });
        continue;
      }
      seenCodes.add(bpsCode);

      normFeatures.push({
        type: "Feature",
        id: bpsCode,
        properties: {
          bps_code: bpsCode,
          kdprov: kp,
          kdkab: kk,
          kemendagri_code: regRef.kemendagri_code,
          name: regRef.regency_name,
          administrative_type: regRef.administrative_type,
          nm_wilkerstat: f.properties?.nmkab ?? "",
        },
        geometry: simplifyGeometry(f.geometry),
      });
    }

    const missingInProv = expectedRegs.filter((r) => !seenCodes.has(r.regency_bps_code));
    if (missingInProv.length > 0) {
      for (const m of missingInProv) {
        mismatches.push({ prov: prov.bps_code, bpsCode: m.regency_bps_code, reason: "missing_feature", name: m.regency_name });
      }
      totalMissing += missingInProv.length;
    }
    totalMatched += normFeatures.length;

    const outPayload = {
      type: "FeatureCollection",
      metadata: {
        province_bps_code: prov.bps_code,
        province_name: prov.name,
        feature_count: normFeatures.length,
        expected_count: expectedRegs.length,
        geometry_source: "BPS Wilkerstat 2025 Periode 1 (https://sig.bps.go.id/peta-wilkerstat)",
        source_url: url,
        geometry_period: "2025_1",
        simplified: "Douglas-Peucker 0.002 deg (~220m max tolerance), 4-decimal rounding",
        license_note: "Batas pemetaan statistik BPS Wilkerstat 2025 Periode 1 — bukan penetapan batas hukum definitif.",
      },
      features: normFeatures,
    };
    const outStr = JSON.stringify(outPayload);
    const outPath = path.join(OUT_DIR, `${prov.bps_code}.geojson`);
    fs.writeFileSync(outPath, outStr, "utf8");
    totalBytes += outStr.length;

    manifestProvinces.push({
      province_bps_code: prov.bps_code,
      province_name: prov.name,
      feature_count: normFeatures.length,
      expected_count: expectedRegs.length,
      matched: normFeatures.length === expectedRegs.length,
      size_kb: Number((outStr.length / 1024).toFixed(1)),
      file: `/geojson/regencies/${prov.bps_code}.geojson`,
    });
    console.log(`  [${prov.bps_code}] ${prov.name}: ${normFeatures.length}/${expectedRegs.length} features (${(outStr.length / 1024).toFixed(1)} KB)`);
  }
}

const manifest = {
  manifest_id: "arunika-wilkerstat-2025-1-all-38-provinces",
  generated_at: "2026-12-27",
  geometry_source: "BPS Wilkerstat 2025 Periode 1 (sig.bps.go.id)",
  total_provinces: manifestProvinces.length,
  provinces_complete: manifestProvinces.filter((p) => p.matched).length,
  total_features_matched: totalMatched,
  total_expected: registry.records.length,
  total_missing: totalMissing,
  total_invalid: totalInvalid,
  mismatch_count: mismatches.length,
  total_size_mb: Number((totalBytes / (1024 * 1024)).toFixed(2)),
  provinces: manifestProvinces,
};
fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log("\n=== PHASE 1+2 GEOSPATIAL SUMMARY ===");
console.log(JSON.stringify({
  provincesComplete: manifest.provinces_complete,
  totalProvinces: manifest.total_provinces,
  totalMatched,
  totalExpected: manifest.total_expected,
  totalMissing,
  totalInvalid,
  mismatchCount: mismatches.length,
  totalSizeMB: manifest.total_size_mb,
}, null, 2));
if (mismatches.length > 0) console.log("MISMATCHES:", mismatches.slice(0, 20));
