import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..");
const OUT_DIR = path.join(process.cwd(), "public/data/regencies");
fs.mkdirSync(OUT_DIR, { recursive: true });

const registry = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/registry/canonical_regencies_514_2025.json"), "utf8")
);
const crosswalk = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/registry/papua_regency_crosswalk_2021_2025.json"), "utf8")
);
const manifest = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/regional_national/manifest_38_provinces.json"), "utf8")
);
const nat2025 = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "lib/data/generated/national-2025.generated.json"), "utf8")
);
const natHist = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "lib/data/generated/national-historical-2021-2024.json"), "utf8")
);
const lampungData = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "lib/data/generated/dataset.generated.json"), "utf8")
);

const cwByCurr = new Map(crosswalk.mappings.map((m) => [m.current_regency_bps_code, m]));
const provMetaByCode = new Map(nat2025.provinces.map((p) => [p.bps_code, p]));
const YEARS = [2021, 2022, 2023, 2024, 2025];
const INDS = ["kemiskinan", "rls", "uhh"];

const indexProvinces = [];

for (const entry of manifest.provinces) {
  const code = entry.province_bps_code;
  const provMeta = provMetaByCode.get(code);
  const regencies = registry.records
    .filter((r) => r.province_bps_code === code)
    .map((r) => {
      const cw = cwByCurr.get(r.regency_bps_code);
      return {
        bpsCode: r.regency_bps_code,
        name: r.regency_name,
        type: r.administrative_type,
        kemendagriCode: r.kemendagri_code,
        historicalParentBpsCode: cw ? cw.historical_province_bps_code : code,
        historicalRegencyBpsCode: cw ? cw.historical_regency_bps_code : r.regency_bps_code,
        reparented: Boolean(cw?.reparented),
      };
    });

  // Authoritative provincial benchmarks (2021–2025)
  const benchmarks = {};
  for (const ind of INDS) {
    benchmarks[ind] = {};
    for (const yr of YEARS) {
      let val = null;
      let sourceUrl = "";
      let sourceTitle = "";
      if (yr < 2025) {
        val = natHist.years[String(yr)]?.values?.[code]?.[ind] ?? null;
        sourceUrl =
          ind === "kemiskinan"
            ? `${natHist.sources[ind].base_url}?year=${yr}`
            : natHist.sources[ind].base_url;
        sourceTitle = natHist.sources[ind].table_name;
      } else {
        const obs = nat2025.observations.find(
          (o) => o.province_bps_code === code && o.indicator_id === ind
        );
        val = obs?.value ?? null;
        sourceUrl = obs?.source_url ?? "";
        sourceTitle = obs?.source_table_name ?? "";
      }
      benchmarks[ind][String(yr)] = {
        value: val,
        raw: val !== null ? val.toFixed(2) : null,
        sourceUrl,
        sourceTitle,
      };
    }
  }

  // Compact matrix: values[regCode][ind][year] = number | null
  // Lineage: lineage[regCode][ind][year] = "d" (direct) | "p" (parent source) | "g" (regrouped) | "u" (unavailable)
  const values = {};
  const lineage = {};
  const sources = {};

  for (const r of regencies) {
    values[r.bpsCode] = { kemiskinan: {}, rls: {}, uhh: {} };
    lineage[r.bpsCode] = { kemiskinan: {}, rls: {}, uhh: {} };
  }

  if (code === "18") {
    sources.kemiskinan = {
      url: "https://lampung.bps.go.id",
      title: "Persentase Penduduk Miskin Menurut Kabupaten/Kota di Provinsi Lampung (Susenas Maret)",
    };
    sources.rls = {
      url: "https://lampung.bps.go.id",
      title: "Rata-rata Lama Sekolah (Metode Baru) Provinsi Lampung",
    };
    sources.uhh = {
      url: "https://lampung.bps.go.id",
      title: "Umur Harapan Hidup Saat Lahir (UHH) (LF SP2020) Provinsi Lampung",
    };
    for (const rec of lampungData.records) {
      if (!values[rec.regionCode]) continue;
      values[rec.regionCode][rec.indicatorId][String(rec.tahun)] = rec.nilai;
      lineage[rec.regionCode][rec.indicatorId][String(rec.tahun)] = rec.nilai !== null ? "d" : "u";
    }
  } else {
    const ds = JSON.parse(fs.readFileSync(path.join(ROOT, entry.file), "utf8"));
    for (const raw of ds.observations) {
      if (!sources[raw.indicator_id]) {
        sources[raw.indicator_id] = {
          url: raw.source_url,
          title: raw.source_table_title,
        };
      }
      const cw = cwByCurr.get(raw.regency_bps_code);
      values[raw.regency_bps_code][raw.indicator_id][String(raw.year)] = raw.value;
      if (raw.value === null) {
        lineage[raw.regency_bps_code][raw.indicator_id][String(raw.year)] = "u";
      } else if (cw?.reparented && raw.year <= 2023) {
        lineage[raw.regency_bps_code][raw.indicator_id][String(raw.year)] =
          raw.source_section_province_bps_code &&
          raw.source_section_province_bps_code !== raw.province_bps_code
            ? "p"
            : "g";
      } else {
        lineage[raw.regency_bps_code][raw.indicator_id][String(raw.year)] = "d";
      }
    }
  }

  const chunk = {
    provinceBpsCode: code,
    provinceName: provMeta.name,
    kemendagriCode: provMeta.kemendagri_code,
    islandGroup: provMeta.island_group,
    hasVerifiedRegencyGeoJson: true,
    isPapuaRegion: ["91", "92", "94", "95", "96", "97"].includes(code),
    isPapuaDob: ["92", "95", "96", "97"].includes(code),
    years: YEARS,
    regencies,
    benchmarks,
    sources,
    values,
    lineage,
  };

  fs.writeFileSync(path.join(OUT_DIR, `${code}.json`), JSON.stringify(chunk) + "\n", "utf8");

  indexProvinces.push({
    bpsCode: code,
    name: provMeta.name,
    kemendagriCode: provMeta.kemendagri_code,
    islandGroup: provMeta.island_group,
    regencyCount: regencies.length,
    hasVerifiedRegencyGeoJson: true,
    isPapuaRegion: ["91", "92", "94", "95", "96", "97"].includes(code),
    isPapuaDob: ["92", "95", "96", "97"].includes(code),
  });
}

fs.writeFileSync(
  path.join(OUT_DIR, "index.json"),
  JSON.stringify({ generatedAt: "2026-12-27", totalProvinces: 38, totalRegencies: 514, provinces: indexProvinces }, null, 2) + "\n",
  "utf8"
);
console.log(`Exported ${indexProvinces.length} chunked province JSON files + index.json to web/public/data/regencies/`);
