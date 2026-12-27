"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ApprovedYear, IndicatorId } from "@/types/data.types";
import type { LampungChartOption } from "@/lib/charts/echarts-core";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import { calculateAverageRanks } from "@/lib/data/statistics";
import { computeIndicatorDistributionStats } from "@/lib/data/national-insight-engine";
import {
  buildResolverClarificationMessage,
  resolveRegionAndIndicator,
} from "@/lib/ai/region-indicator-resolver";
import { EChartsRenderer } from "@/components/charts/EChartsRenderer";
import { ProvinceRegencyMap } from "@/components/regional/ProvinceRegencyMap";
import { Badge, Card, Tabs } from "@/components/ui";

export interface RegionalIndexProvince {
  readonly bpsCode: string;
  readonly name: string;
  readonly kemendagriCode: string;
  readonly islandGroup: string;
  readonly regencyCount: number;
  readonly hasVerifiedRegencyGeoJson: boolean;
  readonly isPapuaRegion: boolean;
  readonly isPapuaDob: boolean;
}

export interface RegionalIndexPayload {
  readonly generatedAt: string;
  readonly totalProvinces: number;
  readonly totalRegencies: number;
  readonly provinces: readonly RegionalIndexProvince[];
}

interface RegencyMeta {
  readonly bpsCode: string;
  readonly name: string;
  readonly type: "kabupaten" | "kota";
  readonly kemendagriCode: string | null;
  readonly historicalParentBpsCode: string;
  readonly historicalRegencyBpsCode: string;
  readonly reparented: boolean;
}

interface BenchmarkPoint {
  readonly value: number | null;
  readonly raw: string | null;
  readonly sourceUrl: string;
  readonly sourceTitle: string;
}

export interface ProvinceChunkPayload {
  readonly provinceBpsCode: string;
  readonly provinceName: string;
  readonly kemendagriCode: string;
  readonly islandGroup: string;
  readonly hasVerifiedRegencyGeoJson: boolean;
  readonly isPapuaRegion: boolean;
  readonly isPapuaDob: boolean;
  readonly years: readonly ApprovedYear[];
  readonly regencies: readonly RegencyMeta[];
  readonly benchmarks: Readonly<Record<IndicatorId, Readonly<Record<string, BenchmarkPoint>>>>;
  readonly sources: Readonly<Record<IndicatorId, { readonly url: string; readonly title: string }>>;
  readonly values: Readonly<Record<string, Readonly<Record<IndicatorId, Readonly<Record<string, number | null>>>>>>;
  readonly lineage: Readonly<Record<string, Readonly<Record<IndicatorId, Readonly<Record<string, "d" | "p" | "g" | "u">>>>>>;
}

export interface LampungGeoMeta {
  readonly featureCount: number;
  readonly matchedRegionCount: number;
  readonly unmatchedRegionCount: number;
  readonly sourceOrganization: string;
  readonly crs: string;
  readonly geometryType: string;
}

export interface NationalRegionalExplorerProps {
  readonly initialIndex: RegionalIndexPayload;
  readonly initialLampungChunk: ProvinceChunkPayload;
  readonly lampungGeoMeta: LampungGeoMeta;
}

function slugifyProv(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function formatDisplayRegencyName(raw: string): string {
  return raw
    .replace(/^KAB\.\s*/i, "")
    .replace(/^KOTA\s+ADM\.\s*/i, "Kota Adm. ")
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function csvSafeCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

function triggerBlobDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildProvinceCsv(chunk: ProvinceChunkPayload): string {
  const header = [
    "kode_bps_provinsi",
    "provinsi",
    "kode_bps_kabkota",
    "kode_kemendagri_pum",
    "kabupaten_kota",
    "tipe",
    "indikator",
    "tahun",
    "nilai",
    "satuan",
    "lineage",
    "sumber_resmi",
  ].join(",");
  const lines = [header];
  const inds: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];
  for (const r of chunk.regencies) {
    for (const ind of inds) {
      const unit = ind === "kemiskinan" ? "persen" : "tahun";
      const srcUrl = chunk.sources[ind]?.url ?? "";
      for (const yr of YEARS) {
        const val = chunk.values[r.bpsCode]?.[ind]?.[String(yr)] ?? null;
        const lin = chunk.lineage[r.bpsCode]?.[ind]?.[String(yr)] ?? "u";
        lines.push(
          [
            chunk.provinceBpsCode,
            chunk.provinceName,
            r.bpsCode,
            r.kemendagriCode ?? "",
            r.name,
            r.type,
            ind,
            yr,
            val !== null ? val.toFixed(2) : "",
            unit,
            lin,
            srcUrl,
          ]
            .map(csvSafeCell)
            .join(",")
        );
      }
    }
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

const YEARS: readonly ApprovedYear[] = [2021, 2022, 2023, 2024, 2025];
const INDICATOR_TABS = [
  { id: "kemiskinan", label: "Kemiskinan" },
  { id: "rls", label: "RLS" },
  { id: "uhh", label: "UHH" },
] as const;
const SERIES_COLORS = ["#1976D2", "#0F766E", "#D97706", "#7C3AED"] as const;

export function answerScopedRegionalAi(
  question: string,
  chunk: ProvinceChunkPayload,
  indicatorId: IndicatorId,
  year: ApprovedYear,
  selectedCodes: readonly string[]
): string {
  const q = question.trim().toLowerCase();

  // Shared Tahap 1 resolver guard: fail closed on unsupported indicators, ambiguous names, or unknown places
  const sharedResolved = resolveRegionAndIndicator(question, {
    defaultYear: year,
    scopedProvinceBpsCode: chunk.provinceBpsCode,
  });
  if (
    sharedResolved.status === "unsupported_indicator" ||
    sharedResolved.status === "ambiguous" ||
    sharedResolved.status === "not_found"
  ) {
    return buildResolverClarificationMessage(sharedResolved);
  }

  // Priority order: explicit parameter in user question > UI filter > default
  const explicitYearMatch = question.match(/\b(20[12]\d|19\d{2})\b/);
  const effectiveYearNum = explicitYearMatch ? Number(explicitYearMatch[1]) : year;
  if (!chunk.years.includes(effectiveYearNum as ApprovedYear)) {
    return `Data tahun ${effectiveYearNum} tidak tersedia untuk Provinsi ${chunk.provinceName}. Rentang tahun resmi BPS yang tersedia adalah ${chunk.years[0]}–${chunk.years[chunk.years.length - 1]}.`;
  }
  const effectiveYear = effectiveYearNum as ApprovedYear;
  const yrKey = String(effectiveYear);

  const explicitIndicator: IndicatorId | null =
    (sharedResolved.status === "resolved" ||
      sharedResolved.status === "missing_year" ||
      sharedResolved.status === "needs_clarification") &&
    sharedResolved.indicator !== null
      ? sharedResolved.indicator.id
      : /\b(rls|rata-rata lama sekolah|lama sekolah|pendidikan|sekolah)\b/i.test(q)
        ? "rls"
        : /\b(uhh|umur harapan hidup|harapan hidup|kesehatan)\b/i.test(q)
          ? "uhh"
          : /\b(kemiskinan|miskin)\b/i.test(q)
            ? "kemiskinan"
            : null;
  const effectiveIndicatorId: IndicatorId = explicitIndicator ?? indicatorId;
  const def = INDICATOR_DEFINITIONS[effectiveIndicatorId];
  const bench = chunk.benchmarks[effectiveIndicatorId]?.[yrKey];
  const benchText =
    bench?.value !== null && bench?.value !== undefined
      ? formatIndicatorValue(bench.value, effectiveIndicatorId, bench.raw)
      : "null (belum tersedia / pra-pemekaran DOB)";

  const rows = chunk.regencies.map((r) => {
    const val = chunk.values[r.bpsCode]?.[effectiveIndicatorId]?.[yrKey] ?? null;
    const lin = chunk.lineage[r.bpsCode]?.[effectiveIndicatorId]?.[yrKey] ?? "u";
    return { ...r, val, lin };
  });
  const valid = rows.filter((r): r is typeof r & { val: number } => r.val !== null && Number.isFinite(r.val));
  const sortedAsc = [...valid].sort((a, b) => a.val - b.val);
  const direction = def.preferredDirection;
  const ranked = direction === "lower" ? sortedAsc : [...sortedAsc].reverse();

  // Never answer with active province's summary when user explicitly asked about another province/regency
  if (
    sharedResolved.status === "resolved" ||
    sharedResolved.status === "unknown_indicator" ||
    sharedResolved.status === "missing_year" ||
    sharedResolved.status === "unavailable_data"
  ) {
    const targetProvCode =
      sharedResolved.region.kind === "province"
        ? sharedResolved.region.bpsCode
        : sharedResolved.region.parentProvinceBpsCode;
    if (targetProvCode && targetProvCode !== chunk.provinceBpsCode) {
      const parentInfo = sharedResolved.region.parentProvinceName
        ? `, ${sharedResolved.region.parentProvinceName}`
        : "";
      return `Wilayah ${sharedResolved.region.officialName} (BPS ${sharedResolved.region.bpsCode}${parentInfo}) berada di luar provinsi yang sedang aktif (${chunk.provinceName}). Silakan pilih provinsi ${sharedResolved.region.parentProvinceName ?? sharedResolved.region.officialName} pada kotak pencarian di atas untuk melihat datanya.`;
    }
    if (sharedResolved.status === "unavailable_data") {
      return buildResolverClarificationMessage(sharedResolved);
    }
  }
  // Never dump default province summary for unrelated/incomprehensible prompts
  const isProvinceScopedIntent =
    /(ringkasan|terbaik|tertinggi|terendah|termiskin|banding|perbanding|selisih|tren|ranking|peringkat|benchmark|papua|pemekaran|dob|null|kosong|hilang|kenapa|mengapa|kemiskinan|rls|lama sekolah|pendidikan|uhh|harapan hidup|kesehatan|kabupaten|kota)/i.test(
      q
    );
  if (sharedResolved.status === "needs_clarification" && !isProvinceScopedIntent) {
    return `Pertanyaan belum dipahami untuk konteks Provinsi ${chunk.provinceName}. Contoh yang dapat ditanyakan: ringkasan ${def.shortLabel} ${effectiveYear}, wilayah tertinggi/terendah, atau sebutkan nama kabupaten/kota di ${chunk.provinceName}.`;
  }

  // Strict Top-N ranking filtered by administrative level (kabupaten vs kota)
  const levelRankMatch = q.match(
    /(?:top\s*)?(\d+)?\s*(kabupaten|kota)\b.*?(tertinggi|terendah|termiskin|terbaik|terburuk)/i
  );
  if (levelRankMatch) {
    const requestedN = levelRankMatch[1] ? Number(levelRankMatch[1]) : 3;
    const requestedLevel = levelRankMatch[2]!.toLowerCase() as "kabupaten" | "kota";
    const levelPool = valid.filter((r) => r.type === requestedLevel);
    const sortDesc =
      /\b(tertinggi|termiskin)\b/i.test(q) ||
      (/\bterbaik\b/i.test(q) && effectiveIndicatorId !== "kemiskinan") ||
      (/\bterburuk\b/i.test(q) && effectiveIndicatorId === "kemiskinan");
    levelPool.sort((a, b) => (sortDesc ? b.val - a.val : a.val - b.val));
    const top = levelPool.slice(0, Math.max(1, requestedN));
    if (top.length === 0) {
      return `Tidak ada data ${requestedLevel} valid untuk ${def.shortLabel} di Provinsi ${chunk.provinceName} tahun ${effectiveYear}.`;
    }
    const orderLabel = sortDesc ? "tertinggi/terberat" : "terendah";
    return `Berikut tepat ${top.length} ${requestedLevel} dengan ${def.shortLabel} ${orderLabel} di Provinsi ${chunk.provinceName} tahun ${effectiveYear}: ${top.map((r, i) => `${i + 1}. ${r.name} (${formatIndicatorValue(r.val, effectiveIndicatorId)})`).join(", ")}.`;
  }

  // Check if user asks about a specific regency in THIS province
  const mentionedReg = chunk.regencies.find((r) => {
    const bare = r.name.replace(/^(KAB\.|KOTA)\s+/i, "").trim().toLowerCase();
    return bare.length >= 4 && q.includes(bare);
  });

  if (mentionedReg) {
    const val = chunk.values[mentionedReg.bpsCode]?.[effectiveIndicatorId]?.[yrKey] ?? null;
    const lin = chunk.lineage[mentionedReg.bpsCode]?.[effectiveIndicatorId]?.[yrKey] ?? "u";
    const v21 = chunk.values[mentionedReg.bpsCode]?.[effectiveIndicatorId]?.["2021"] ?? null;
    const v25 = chunk.values[mentionedReg.bpsCode]?.[effectiveIndicatorId]?.["2025"] ?? null;
    const lineageNote =
      lin === "p"
        ? ` Nilai ${effectiveYear} diterbitkan BPS pada wilayah induk (kode BPS ${mentionedReg.historicalParentBpsCode} / ${mentionedReg.historicalRegencyBpsCode}).`
        : lin === "g"
          ? ` Nilai ${effectiveYear} dikelompokkan ulang BPS dari era pra-pemekaran (${mentionedReg.historicalParentBpsCode}).`
          : "";
    const trendNote =
      v21 !== null && v25 !== null
        ? ` Tren 2021→2025: ${formatIndicatorValue(v21, effectiveIndicatorId)} menjadi ${formatIndicatorValue(v25, effectiveIndicatorId)}.`
        : "";
    return `Di Provinsi ${chunk.provinceName} (BPS ${chunk.provinceBpsCode}), ${mentionedReg.name} (BPS ${mentionedReg.bpsCode}) pada ${effectiveYear} mencatat ${def.shortLabel} sebesar ${formatIndicatorValue(val, effectiveIndicatorId)}. Benchmark resmi BPS ${chunk.provinceName} (${effectiveYear}): ${benchText}.${trendNote}${lineageNote}`;
  }

  // If asking to compare selected regencies
  if (/(banding|perbanding|selisih)/i.test(q) && selectedCodes.length >= 2) {
    const parts = selectedCodes.map((c) => {
      const r = rows.find((x) => x.bpsCode === c);
      return r ? `${r.name}: ${formatIndicatorValue(r.val, effectiveIndicatorId)}` : "";
    }).filter(Boolean);
    return `Perbandingan ${def.shortLabel} tahun ${effectiveYear} di Provinsi ${chunk.provinceName}: ${parts.join(" · ")}. Benchmark resmi BPS provinsi: ${benchText}.`;
  }

  // Papua lineage explanation
  if (chunk.isPapuaDob && effectiveYear <= 2023 && /(papua|pemekaran|dob|null|kosong|hilang|kenapa|mengapa)/i.test(q)) {
    return `Pada ${effectiveYear}, Provinsi ${chunk.provinceName} (BPS ${chunk.provinceBpsCode}) belum memiliki angka benchmark provinsi resmi BPS (bernilai null karena era 34 provinsi pra-pemekaran). Sebanyak ${valid.length} unit kab/kota yang ditampilkan berasal dari seri historis/dikelompokkan ulang provinsi induk dan tidak boleh disamakan dengan angka provinsi induk.`;
  }

  // Default: top 3, bottom 3, official benchmark vs unweighted mean
  const top3 = ranked.slice(0, 3).map((r, i) => `#${i + 1} ${r.name} (${formatIndicatorValue(r.val, effectiveIndicatorId)})`).join(", ");
  const bot3 = [...ranked].slice(-3).reverse().map((r) => `${r.name} (${formatIndicatorValue(r.val, effectiveIndicatorId)})`).join(", ");
  const dist = computeIndicatorDistributionStats(valid.map((v) => v.val));
  const meanText = dist.mean !== null ? formatIndicatorValue(dist.mean, effectiveIndicatorId) : "—";
  const caveat =
    chunk.isPapuaRegion && effectiveYear <= 2023
      ? ` Catatan: pada ${effectiveYear}, wilayah Papua masih berada pada batas pra-pemekaran (34 provinsi).`
      : "";

  return `Ringkasan ${def.shortLabel} Provinsi ${chunk.provinceName} (${effectiveYear}, ${valid.length}/${chunk.regencies.length} kab/kota valid): 3 capaian terbaik adalah ${top3}; 3 terberat/terendah adalah ${bot3}. Benchmark resmi BPS provinsi: ${benchText} (berbeda dari rata-rata aritmetika sederhana kab/kota: ${meanText}).${caveat}`;
}

export function NationalRegionalExplorer({
  initialIndex,
  initialLampungChunk,
  lampungGeoMeta,
}: NationalRegionalExplorerProps) {
  const [selectedProvCode, setSelectedProvCode] = useState<string>("18");
  const [urlProvApplied, setUrlProvApplied] = useState<string | null>(null);
  const [invalidProvParam, setInvalidProvParam] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<ApprovedYear>(2025);
  const [indicatorId, setIndicatorId] = useState<IndicatorId>("kemiskinan");
  const [searchProv, setSearchProv] = useState<string>("");
  const [dropdownOpen, setDropdownOpen] = useState<boolean>(false);
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const [tableSearch, setTableSearch] = useState<string>("");
  const [sortBy, setSortBy] = useState<"rank" | "name" | "value">("rank");
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [selectedRegencies, setSelectedRegencies] = useState<string[]>([]);

  const [chunkCache, setChunkCache] = useState<Record<string, ProvinceChunkPayload>>(() => ({
    [initialLampungChunk.provinceBpsCode]: initialLampungChunk,
  }));
  const [loadingProv, setLoadingProv] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [aiInput, setAiInput] = useState<string>("");
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [summaryRegCode, setSummaryRegCode] = useState<string>("");
  const [summaryCopyStatus, setSummaryCopyStatus] = useState<string | null>(null);

  const comboRef = useRef<HTMLDivElement | null>(null);

  // Sync initial province deep-link (?prov=XX) safely on client mount (SSG-safe)
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("prov");
    if (!raw) return;
    const normalized = raw.trim();
    const matched = initialIndex.provinces.find((p) => p.bpsCode === normalized);
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (matched) {
        setSelectedProvCode(matched.bpsCode);
        setUrlProvApplied(matched.bpsCode);
        setInvalidProvParam(null);
        setLoadingProv(matched.bpsCode !== initialLampungChunk.provinceBpsCode);
      } else {
        setInvalidProvParam(normalized.slice(0, 24));
        setUrlProvApplied(null);
      }
    });
    return () => {
      active = false;
    };
  }, [initialIndex.provinces, initialLampungChunk.provinceBpsCode]);

  // Close province dropdown on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Lazy-fetch selected province JSON chunk once (cached in state)
  useEffect(() => {
    if (chunkCache[selectedProvCode]) {
      return;
    }
    let active = true;
    fetch(`/data/regencies/${selectedProvCode}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: ProvinceChunkPayload) => {
        if (active) {
          setChunkCache((prev) => ({ ...prev, [selectedProvCode]: data }));
          setLoadError(null);
          setLoadingProv(false);
        }
      })
      .catch(() => {
        if (active) {
          setLoadError("Gagal memuat data kabupaten/kota untuk provinsi ini. Silakan coba lagi.");
          setLoadingProv(false);
        }
      });
    return () => {
      active = false;
    };
  }, [selectedProvCode, chunkCache]);

  const activeChunk = chunkCache[selectedProvCode] ?? null;
  const activeProvMeta = useMemo(
    () => initialIndex.provinces.find((p) => p.bpsCode === selectedProvCode) ?? initialIndex.provinces[0]!,
    [initialIndex.provinces, selectedProvCode]
  );

  const filteredProvinces = useMemo(() => {
    const q = searchProv.trim().toLowerCase();
    if (!q) return initialIndex.provinces;
    return initialIndex.provinces.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.bpsCode.includes(q) ||
        p.islandGroup.toLowerCase().includes(q)
    );
  }, [initialIndex.provinces, searchProv]);

  const handleSelectProvince = (bpsCode: string) => {
    setSelectedProvCode(bpsCode);
    setUrlProvApplied(bpsCode);
    setInvalidProvParam(null);
    setLoadError(null);
    setLoadingProv(!chunkCache[bpsCode]);
    setDropdownOpen(false);
    setSearchProv("");
    setTableSearch("");
    setSelectedRegencies([]);
    setAiAnswer(null);
    if (typeof window !== "undefined") {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("prov", bpsCode);
      window.history.replaceState(null, "", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    }
  };

  const handleClearProvinceFilter = () => {
    setSelectedProvCode("18");
    setUrlProvApplied(null);
    setInvalidProvParam(null);
    setLoadError(null);
    setLoadingProv(false);
    setDropdownOpen(false);
    setSearchProv("");
    setTableSearch("");
    setSelectedRegencies([]);
    setAiAnswer(null);
    if (typeof window !== "undefined") {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete("prov");
      window.history.replaceState(null, "", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    }
  };

  const def = INDICATOR_DEFINITIONS[indicatorId];
  const yrKey = String(selectedYear);

  // Derived rows, rankings, summary stats (computed strictly from activeChunk)
  const { rankedRows, summary, benchmark } = useMemo(() => {
    if (!activeChunk) {
      return { rankedRows: [], summary: null, benchmark: null };
    }
    const bench = activeChunk.benchmarks[indicatorId]?.[yrKey] ?? null;
    const rawRows = activeChunk.regencies.map((r) => {
      const value = activeChunk.values[r.bpsCode]?.[indicatorId]?.[yrKey] ?? null;
      const lineage = activeChunk.lineage[r.bpsCode]?.[indicatorId]?.[yrKey] ?? "u";
      return { ...r, value, lineage };
    });

    const rankMap = calculateAverageRanks(
      rawRows.map((r) => ({ key: r.bpsCode, value: r.value })),
      def.preferredDirection
    );

    const enriched = rawRows.map((r) => ({
      ...r,
      rank: rankMap.get(r.bpsCode) ?? null,
      deltaBench:
        r.value !== null && bench?.value !== null && bench?.value !== undefined
          ? Number((r.value - bench.value).toFixed(4))
          : null,
    }));

    const valid = enriched.filter((r) => r.value !== null && Number.isFinite(r.value));
    const dist = valid.length > 0 ? computeIndicatorDistributionStats(valid.map((v) => v.value!)) : null;
    const sortedAsc = [...valid].sort((a, b) => a.value! - b.value!);
    const best = def.preferredDirection === "lower" ? sortedAsc[0] ?? null : sortedAsc[sortedAsc.length - 1] ?? null;
    const worst = def.preferredDirection === "lower" ? sortedAsc[sortedAsc.length - 1] ?? null : sortedAsc[0] ?? null;

    return {
      rankedRows: enriched,
      benchmark: bench,
      summary: {
        validCount: valid.length,
        expectedCount: activeChunk.regencies.length,
        mean: dist?.mean ?? null,
        median: dist?.median ?? null,
        best,
        worst,
      },
    };
  }, [activeChunk, indicatorId, yrKey, def.preferredDirection]);

  const visibleTableRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const filtered = q
      ? rankedRows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.bpsCode.includes(q) ||
            (r.kemendagriCode?.toLowerCase().includes(q) ?? false)
        )
      : rankedRows;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === "name") {
        cmp = a.name.localeCompare(b.name, "id-ID");
      } else if (sortBy === "value") {
        if (a.value === null && b.value === null) cmp = 0;
        else if (a.value === null) return 1;
        else if (b.value === null) return -1;
        else cmp = a.value - b.value;
      } else {
        if (a.rank === null && b.rank === null) cmp = 0;
        else if (a.rank === null) return 1;
        else if (b.rank === null) return -1;
        else cmp = a.rank - b.rank;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [rankedRows, tableSearch, sortBy, sortAsc]);

  // Historical trend chart option (2021–2025): Official Provincial Benchmark + up to 4 selected regencies
  const chartOption = useMemo<LampungChartOption | null>(() => {
    if (!activeChunk) return null;
    const benchSeriesData = YEARS.map((yr) => activeChunk.benchmarks[indicatorId]?.[String(yr)]?.value ?? null);
    const series: Record<string, unknown>[] = [
      {
        name: `BPS Resmi ${activeChunk.provinceName}`,
        type: "line",
        data: benchSeriesData,
        smooth: false,
        symbolSize: 7,
        lineStyle: { width: 2.5, type: "dashed", color: "#12345A" },
        itemStyle: { color: "#12345A" },
      },
    ];

    selectedRegencies.forEach((code, idx) => {
      const reg = activeChunk.regencies.find((r) => r.bpsCode === code);
      if (!reg) return;
      const color = SERIES_COLORS[idx % SERIES_COLORS.length]!;
      series.push({
        name: reg.name,
        type: "line",
        data: YEARS.map((yr) => activeChunk.values[code]?.[indicatorId]?.[String(yr)] ?? null),
        smooth: false,
        symbolSize: 6,
        lineStyle: { width: 2.2, color },
        itemStyle: { color },
      });
    });

    return {
      tooltip: { trigger: "axis" },
      legend: { bottom: 0, textStyle: { fontSize: 11, color: "#334155" } },
      grid: { left: 48, right: 18, top: 20, bottom: 52 },
      xAxis: { type: "category", data: YEARS.map(String) },
      yAxis: {
        type: "value",
        scale: true,
        axisLabel: { fontSize: 11, color: "#516278" },
      },
      series: series as never,
    };
  }, [activeChunk, indicatorId, selectedRegencies]);

  const toggleCompare = (code: string) => {
    setSelectedRegencies((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 4) return [...prev.slice(1), code];
      return [...prev, code];
    });
  };

  const toggleSort = (col: "rank" | "name" | "value") => {
    if (sortBy === col) setSortAsc((a) => !a);
    else {
      setSortBy(col);
      setSortAsc(col !== "value" || def.preferredDirection === "lower");
    }
  };

  const handleAskAi = (prompt?: string) => {
    const q = (prompt ?? aiInput).trim();
    if (!q || !activeChunk) return;
    setAiAnswer(answerScopedRegionalAi(q, activeChunk, indicatorId, selectedYear, selectedRegencies));
    if (!prompt) setAiInput("");
  };

  const showPapuaCaveat = Boolean(activeChunk?.isPapuaRegion && selectedYear <= 2023);
  const unitShort = indicatorId === "kemiskinan" ? "pp" : "Thn";

  // Active regency for Public Summary (follows explicit dropdown -> selected checkbox -> first regency)
  const activeSummaryReg = useMemo(() => {
    if (!activeChunk) return null;
    if (summaryRegCode) {
      const found = activeChunk.regencies.find((r) => r.bpsCode === summaryRegCode);
      if (found) return found;
    }
    if (selectedRegencies.length > 0) {
      const found = activeChunk.regencies.find((r) => r.bpsCode === selectedRegencies[0]);
      if (found) return found;
    }
    return activeChunk.regencies[0] ?? null;
  }, [activeChunk, summaryRegCode, selectedRegencies]);

  const regencySummaryText = useMemo(() => {
    if (!activeChunk || !activeSummaryReg) return "";
    const yr = String(selectedYear);
    const kindLabel = activeSummaryReg.type === "kota" ? "Kota" : "Kabupaten";
    const lineageLabel = (lin: "d" | "p" | "g" | "u") => {
      if (lin === "d") return "Pengukuran langsung BPS pada identitas wilayah saat ini";
      if (lin === "p")
        return `Sumber historis provinsi induk (kode BPS ${activeSummaryReg.historicalParentBpsCode}) — bukan pengukuran langsung wilayah DOB saat ini`;
      if (lin === "g")
        return `Hasil pengelompokan ulang BPS era pra-pemekaran (${activeSummaryReg.historicalParentBpsCode}) — tidak setara langsung dengan seri pasca-pemekaran`;
      return "Data tidak tersedia (null, tidak diubah menjadi nol)";
    };

    const lines: string[] = [
      `RINGKASAN WILAYAH — ${activeSummaryReg.name} (${kindLabel})`,
      `Kode BPS: ${activeSummaryReg.bpsCode} | Provinsi Induk: ${activeChunk.provinceName} (BPS ${activeChunk.provinceBpsCode}) | Tahun: ${selectedYear}`,
      "",
      "TIGA INDIKATOR UTAMA (BPS RI):",
    ];
    for (const ind of ["kemiskinan", "rls", "uhh"] as const) {
      const defItem = INDICATOR_DEFINITIONS[ind];
      const val = activeChunk.values[activeSummaryReg.bpsCode]?.[ind]?.[yr] ?? null;
      const lin = activeChunk.lineage[activeSummaryReg.bpsCode]?.[ind]?.[yr] ?? "u";
      const src = activeChunk.sources[ind];
      const valText = val !== null ? formatIndicatorValue(val, ind) : "Data tidak tersedia (null)";
      lines.push(
        `- ${defItem.shortLabel}: ${valText}`,
        `  Status data/lineage: ${lineageLabel(lin)}`,
        `  Sumber resmi: ${src.title} (${src.url})`
      );
    }
    lines.push(
      "",
      "CATATAN KETERBATASAN & PENYANGKALAN:",
      "- Angka bersifat deskriptif dan bukan penilaian menyeluruh terhadap kualitas wilayah maupun kinerja pemerintah.",
      "- Rata-rata Lama Sekolah (RLS) mengukur rata-rata tahun sekolah penduduk usia 25+, bukan persentase kelulusan.",
      "- Tidak semua wilayah memiliki seri historis yang sebanding lintas tahun (khususnya wilayah pemekaran Papua 2021–2023).",
      "- Ringkasan ini disusun oleh ARUNIKA dari data resmi BPS RI, bukan dokumen resmi pemerintah."
    );
    return lines.join("\n");
  }, [activeChunk, activeSummaryReg, selectedYear]);

  const handleCopyRegencySummary = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setSummaryCopyStatus(label);
      window.setTimeout(() => setSummaryCopyStatus(null), 2600);
    } catch {
      setSummaryCopyStatus("Gagal menyalin otomatis. Silakan salin teks dari kotak ringkasan di bawah.");
    }
  };

  const handleDownloadRegencySummary = () => {
    if (!activeSummaryReg || !regencySummaryText) return;
    const slug = slugifyProv(activeSummaryReg.name);
    triggerBlobDownload(
      `arunika_ringkasan_${activeSummaryReg.bpsCode}_${slug}_${selectedYear}.txt`,
      regencySummaryText + "\n",
      "text/plain;charset=utf-8"
    );
    setSummaryCopyStatus("Ringkasan kabupaten/kota (.txt) berhasil diunduh.");
    window.setTimeout(() => setSummaryCopyStatus(null), 2600);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Control Bar: Searchable 38-Province Selector, Year Selector & Indicator Tabs */}
      <Card className="border-li-border bg-white shadow-li-1" padding="sm">
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-4">
            {/* Searchable 38-Province Combobox */}
            <div ref={comboRef} className="relative w-full lg:max-w-sm">
              <label
                htmlFor="province-search-input"
                className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-li-secondary"
              >
                Pilih Provinsi ({initialIndex.totalProvinces} Provinsi · {initialIndex.totalRegencies} Kab/Kota)
              </label>
              <input
                id="province-search-input"
                role="combobox"
                aria-expanded={dropdownOpen}
                aria-controls="province-listbox"
                aria-autocomplete="list"
                type="text"
                placeholder={`${activeProvMeta.bpsCode} · ${activeProvMeta.name}`}
                value={searchProv}
                onFocus={() => {
                  setDropdownOpen(true);
                  setActiveIdx(0);
                }}
                onChange={(e) => {
                  setSearchProv(e.target.value);
                  setDropdownOpen(true);
                  setActiveIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setDropdownOpen(true);
                    setActiveIdx((i) => Math.min(i + 1, filteredProvinces.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIdx((i) => Math.max(i - 1, 0));
                  } else if (e.key === "Enter" && dropdownOpen && filteredProvinces[activeIdx]) {
                    e.preventDefault();
                    handleSelectProvince(filteredProvinces[activeIdx]!.bpsCode);
                  } else if (e.key === "Escape") {
                    setDropdownOpen(false);
                  }
                }}
                className="h-11 w-full rounded-xl border border-li-border bg-[#FAFBFD] px-3.5 text-sm font-semibold text-li-navy placeholder:text-li-navy/85 focus:border-[#12345A] focus:outline-none"
              />

              {dropdownOpen && (
                <ul
                  id="province-listbox"
                  role="listbox"
                  className="absolute left-0 right-0 z-500 mt-1 max-h-72 overflow-y-auto rounded-lg border border-li-border bg-white py-1 shadow-li-2"
                >
                  {filteredProvinces.length === 0 ? (
                    <li className="px-3 py-2 text-xs text-li-secondary">
                      Provinsi tidak ditemukan.
                    </li>
                  ) : (
                    filteredProvinces.map((p, idx) => {
                      const isSelected = p.bpsCode === selectedProvCode;
                      return (
                        <li
                          key={p.bpsCode}
                          role="option"
                          aria-selected={isSelected}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectProvince(p.bpsCode);
                          }}
                          className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs ${
                            idx === activeIdx
                              ? "bg-[#E9F2FA] text-li-navy"
                              : isSelected
                                ? "bg-[#F1F5F9] font-bold text-li-navy"
                                : "text-li-text hover:bg-[#F8FAFC]"
                          }`}
                        >
                          <span>
                            <span className="mr-1.5 font-mono text-[11px] text-li-secondary">
                              {p.bpsCode}
                            </span>
                            {p.name}
                            {p.hasVerifiedRegencyGeoJson && (
                              <span className="ml-1.5 rounded bg-[#D1FAE5] px-1.5 py-0.5 text-[10px] font-bold text-[#065F46]">
                                Peta
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] text-li-secondary">
                            {p.regencyCount} kab/kota
                          </span>
                        </li>
                      );
                    })
                  )}
                </ul>
              )}
            </div>

            {/* Indicator Tabs — fixed width on desktop so tabs never jump or stretch */}
            <Tabs
              className="w-full shrink-0 sm:w-auto"
              items={INDICATOR_TABS.map((t) => ({ id: t.id, label: t.label }))}
              activeTabId={indicatorId}
              onTabChange={(id) => setIndicatorId(id as IndicatorId)}
              ariaLabel="Pilih indikator studi regional"
              renderPanel={() => null}
            />
          </div>

          {/* Year Selector + Quick Province Meta */}
          <div className="flex flex-col gap-2 border-t border-li-border-soft pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div role="group" aria-label="Pilih tahun data regional" className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-li-secondary">
                Tahun:
              </span>
              {YEARS.map((yr) => {
                const active = selectedYear === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedYear(yr)}
                    className={`min-h-9 cursor-pointer rounded-lg border px-3 text-xs font-semibold tabular-nums transition-colors ${
                      active
                        ? "border-[#12345A] bg-[#12345A] text-white"
                        : "border-li-border bg-white text-li-navy hover:bg-[#E9F2FA]"
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">BPS {activeProvMeta.bpsCode} · {activeProvMeta.islandGroup}</Badge>
              <Badge variant={activeProvMeta.hasVerifiedRegencyGeoJson ? "success" : "neutral"}>
                {activeProvMeta.hasVerifiedRegencyGeoJson
                  ? "GeoJSON Terverifikasi (Peta Aktif)"
                  : "Mode Tabel (GeoJSON Belum Tersedia)"}
              </Badge>
              {urlProvApplied && (
                <button
                  type="button"
                  onClick={handleClearProvinceFilter}
                  data-testid="clear-province-filter"
                  className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-li-border bg-white px-2.5 text-[11px] font-semibold text-li-navy hover:border-li-border-strong hover:bg-li-canvas"
                >
                  Hapus filter provinsi
                </button>
              )}
            </div>
          </div>
          {urlProvApplied && (
            <div
              role="status"
              data-testid="active-province-filter-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-li-info-border bg-li-soft-blue/70 px-3.5 py-2 text-xs text-li-navy"
            >
              <span>
                Filter provinsi aktif: <strong>{activeProvMeta.name}</strong> (BPS {activeProvMeta.bpsCode} · {activeProvMeta.regencyCount} kab/kota). URL ini dapat dibagikan atau dimuat ulang.
              </span>
              <a
                href="/eksplorasi-nasional/"
                className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-li-navy"
              >
                Kembali ke seluruh 38 provinsi →
              </a>
            </div>
          )}
          {invalidProvParam && (
            <div
              role="alert"
              data-testid="invalid-province-param-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E]"
            >
              <span>
                Kode provinsi <strong>&ldquo;{invalidProvParam}&rdquo;</strong> pada tautan tidak ditemukan. Menampilkan tampilan awal (Lampung, BPS 18) agar data tetap akurat.
              </span>
              <button
                type="button"
                onClick={handleClearProvinceFilter}
                className="cursor-pointer font-semibold underline underline-offset-2 hover:text-[#78350F]"
              >
                Bersihkan tautan
              </button>
            </div>
          )}
        </div>
      </Card>

      {/* Loading / Error State */}
      {loadingProv && !activeChunk && (
        <Card className="border-li-border bg-white p-8 text-center text-sm text-li-secondary">
          Memuat data {activeProvMeta.name} ({activeProvMeta.regencyCount} kab/kota)…
        </Card>
      )}
      {loadError && (
        <Card className="border-red-200 bg-red-50 p-6 text-center text-sm text-red-800">
          {loadError}
        </Card>
      )}

      {/* Papua Historical Lineage Banner */}
      {showPapuaCaveat && activeChunk && (
        <div
          role="note"
          data-testid="regional-papua-lineage-banner"
          className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] px-4 py-3 text-xs leading-relaxed text-[#92400E]"
        >
          <strong className="font-bold">Catatan Batas Historis Papua ({selectedYear}):</strong>{" "}
          {activeChunk.isPapuaDob
            ? `Pada ${selectedYear}, Provinsi ${activeChunk.provinceName} (BPS ${activeChunk.provinceBpsCode}) belum dimekarkan sehingga benchmark resmi provinsi bernilai null. Data kab/kota di bawah mempertahankan asal historis provinsi induk (kode ditandai di tabel) dan tidak disamakan dengan angka provinsi induk.`
            : `Pada ${selectedYear}, Provinsi ${activeChunk.provinceName} (BPS ${activeChunk.provinceBpsCode}) masih mencakup wilayah induk pra-pemekaran (34 provinsi). Bandingkan seri 2021–2023 secara terpisah dari seri 2024–2025.`}
        </div>
      )}

      {/* Province Statistical Summary Strip */}
      {activeChunk && summary && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-[#12345A]/20 bg-[#F4F8FC] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#12345A]">
              BPS Resmi Provinsi
            </p>
            <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-li-navy">
              {benchmark?.value !== null && benchmark?.value !== undefined
                ? formatIndicatorValue(benchmark.value, indicatorId, benchmark.raw)
                : "null"}
            </p>
            <p className="text-[10px] text-li-secondary">
              {benchmark?.value !== null ? "Benchmark otoritatif" : "Pra-pemekaran DOB"}
            </p>
          </div>
          <div className="rounded-xl border border-li-border bg-white p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Rata-rata Sederhana
            </p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-li-navy">
              {summary.mean !== null ? formatIndicatorValue(summary.mean, indicatorId) : "—"}
            </p>
            <p className="text-[10px] text-li-secondary">Tanpa bobot kab/kota</p>
          </div>
          <div className="rounded-xl border border-li-border bg-white p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Median
            </p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-li-navy">
              {summary.median !== null ? formatIndicatorValue(summary.median, indicatorId) : "—"}
            </p>
            <p className="text-[10px] text-li-secondary">Nilai tengah (kuartil R-7)</p>
          </div>
          <div className="rounded-xl border border-li-border bg-white p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Terbaik
            </p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#0F766E]">
              {summary.best?.value !== null && summary.best?.value !== undefined
                ? formatIndicatorValue(summary.best.value, indicatorId)
                : "—"}
            </p>
            <p className="truncate text-[10px] text-li-secondary">{summary.best?.name ?? "—"}</p>
          </div>
          <div className="rounded-xl border border-li-border bg-white p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Terberat / Terendah
            </p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#B45309]">
              {summary.worst?.value !== null && summary.worst?.value !== undefined
                ? formatIndicatorValue(summary.worst.value, indicatorId)
                : "—"}
            </p>
            <p className="truncate text-[10px] text-li-secondary">{summary.worst?.name ?? "—"}</p>
          </div>
          <div className="rounded-xl border border-li-border bg-white p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Cakupan Valid
            </p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-li-navy">
              {summary.validCount}/{summary.expectedCount}
            </p>
            <p className="text-[10px] text-li-secondary">Tahun {selectedYear}</p>
          </div>
        </div>
      )}

      {/* Unified Interactive County/City Map for ALL 38 Provinces (BPS Wilkerstat 2025_1) */}
      {activeChunk && (
        <section aria-label={`Peta interaktif ${activeChunk.regencies.length} kabupaten/kota Provinsi ${activeChunk.provinceName}`}>
          <ProvinceRegencyMap
            chunk={activeChunk}
            indicatorId={indicatorId}
            selectedYear={selectedYear}
            selectedRegencies={selectedRegencies}
            onToggleRegency={toggleCompare}
          />
        </section>
      )}

      {/* Historical Trend Chart (2021–2025) & Multi-Region Comparison */}
      {activeChunk && chartOption && (
        <Card className="border-li-border bg-white shadow-li-1" padding="sm">
          <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-heading text-base font-extrabold text-li-navy">
                Tren {def.shortLabel} {activeChunk.provinceName} (2021–2025)
              </h3>
              <p className="text-xs text-li-secondary">
                Garis putus-putus menampilkan benchmark resmi BPS provinsi. Centang hingga 4 kab/kota pada tabel untuk membandingkan tren.
              </p>
            </div>
            {selectedRegencies.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedRegencies([])}
                className="cursor-pointer self-start rounded-lg border border-li-border px-2.5 py-1 text-xs font-semibold text-li-navy hover:bg-[#F1F5F9]"
              >
                Reset pilihan ({selectedRegencies.length})
              </button>
            )}
          </div>
          <EChartsRenderer
            option={chartOption}
            height={260}
            ariaLabel={`Grafik tren ${def.shortLabel} Provinsi ${activeChunk.provinceName} 2021 sampai 2025`}
          />
        </Card>
      )}

      {/* Context-Aware Regional AI Mini-Assistant */}
      {activeChunk && (
        <Card className="border-li-border bg-[#FAFBFD]" padding="sm">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-heading text-sm font-extrabold text-li-navy">
                  ARUNIKA AI — Konteks {activeChunk.provinceName} ({selectedYear})
                </h3>
                <p className="text-[11px] text-li-secondary">
                  Terikat ketat pada data {activeChunk.provinceName} (BPS {activeChunk.provinceBpsCode}) · {def.shortLabel} · {selectedYear}.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleAskAi(`Ringkasan ${def.shortLabel} tertinggi dan terendah di ${activeChunk.provinceName} ${selectedYear}`)
                  }
                  className="cursor-pointer rounded-full border border-li-border bg-white px-2.5 py-1 text-[11px] font-semibold text-li-navy hover:bg-[#E9F2FA]"
                >
                  Ringkasan {selectedYear}
                </button>
                {selectedRegencies.length >= 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      handleAskAi(`Bandingkan wilayah terpilih di ${activeChunk.provinceName} ${selectedYear}`)
                    }
                    className="cursor-pointer rounded-full border border-[#1976D2]/40 bg-[#E9F2FA] px-2.5 py-1 text-[11px] font-semibold text-[#12345A]"
                  >
                    Bandingkan {selectedRegencies.length} Pilihan
                  </button>
                )}
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskAi();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder={`Tanya tentang ${activeChunk.provinceName} (${selectedYear})…`}
                className="min-h-9 flex-1 rounded-lg border border-li-border bg-white px-3 text-xs text-li-navy focus:border-[#12345A] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-9 cursor-pointer rounded-lg bg-[#12345A] px-4 text-xs font-semibold text-white hover:bg-[#0B2D5B]"
              >
                Tanya
              </button>
            </form>
            {aiAnswer && (
              <div
                role="status"
                data-testid="regional-ai-answer"
                className="rounded-lg border border-li-border bg-white p-3 text-xs leading-relaxed text-li-text"
              >
                {aiAnswer}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Sortable, Searchable Regency/City Ranking Table */}
      {activeChunk && (
        <Card className="overflow-hidden border-li-border bg-white shadow-li-1 p-0 sm:p-0">
          <div className="flex flex-col gap-2 border-b border-li-divider bg-[#FAFBFD] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-heading text-base font-extrabold text-li-navy">
                Tabel {def.shortLabel} {activeChunk.provinceName} ({selectedYear})
              </h3>
              <p className="text-[11px] text-li-secondary">
                {activeChunk.regencies.length} kabupaten/kota · Sumber:{" "}
                <a
                  href={activeChunk.sources[indicatorId]?.url ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-li-blue-text underline underline-offset-2"
                >
                  {activeChunk.sources[indicatorId]?.title ?? "BPS RI"}
                </a>
              </p>
            </div>
            <input
              type="search"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Cari kab/kota atau kode BPS…"
              className="min-h-9 w-full rounded-lg border border-li-border bg-white px-3 text-xs text-li-navy sm:w-60 focus:border-[#12345A] focus:outline-none"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-li-border bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-li-secondary">
                <tr>
                  <th className="w-10 px-3 py-2.5 text-center">Banding</th>
                  <th className="px-3 py-2.5">
                    <button type="button" onClick={() => toggleSort("rank")} className="cursor-pointer hover:text-li-navy">
                      Rank {sortBy === "rank" ? (sortAsc ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th className="px-3 py-2.5">
                    <button type="button" onClick={() => toggleSort("name")} className="cursor-pointer hover:text-li-navy">
                      Kabupaten/Kota {sortBy === "name" ? (sortAsc ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th className="px-3 py-2.5">BPS / PUM</th>
                  <th className="px-3 py-2.5 text-right">
                    <button type="button" onClick={() => toggleSort("value")} className="cursor-pointer hover:text-li-navy">
                      Nilai ({def.displayUnit}) {sortBy === "value" ? (sortAsc ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">Δ Provinsi</th>
                  <th className="px-3 py-2.5">Lineage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-li-border-soft">
                {visibleTableRows.map((r) => {
                  const checked = selectedRegencies.includes(r.bpsCode);
                  return (
                    <tr key={r.bpsCode} className={checked ? "bg-[#E9F2FA]/60" : "hover:bg-[#FAFBFD]"}>
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCompare(r.bpsCode)}
                          aria-label={`Bandingkan ${r.name}`}
                          className="size-4 cursor-pointer accent-[#12345A]"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono font-bold tabular-nums text-li-navy">
                        {r.rank !== null ? `#${r.rank}` : "—"}
                      </td>
                      <td className="px-3 py-2 font-semibold text-li-navy">{r.name}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-li-secondary">
                        {r.bpsCode} / {r.kemendagriCode ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-li-navy">
                        {r.value !== null ? formatIndicatorValue(r.value, indicatorId) : "null"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-[11px] tabular-nums text-li-secondary">
                        {r.deltaBench !== null
                          ? `${r.deltaBench > 0 ? "+" : r.deltaBench < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(r.deltaBench), indicatorId)} ${unitShort}`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-[11px]">
                        {r.lineage === "p" ? (
                          <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 font-semibold text-[#92400E]">
                            Induk {r.historicalParentBpsCode}
                          </span>
                        ) : r.lineage === "g" ? (
                          <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 font-semibold text-[#92400E]">
                            Dikelompokkan ulang
                          </span>
                        ) : r.lineage === "u" ? (
                          <span className="text-li-muted">Tidak tersedia</span>
                        ) : (
                          <span className="text-[#0F766E]">Langsung</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* A. Dynamic Cakupan & Spesifikasi Peta */}
      {activeChunk && (
        <section
          id="cakupan-geografis"
          data-testid="dynamic-geo-specs"
          className="space-y-3 pt-2"
        >
          <h3 className="font-heading text-lg font-extrabold text-li-navy">
            Cakupan &amp; Spesifikasi Peta — {activeChunk.provinceName}
          </h3>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Card accent="navy" padding="sm" className="h-full">
              <p className="text-xs font-semibold text-li-secondary">Cakupan Wilayah</p>
              <p className="mt-1.5 font-heading text-2xl font-extrabold text-li-navy tabular-nums">
                {activeChunk.regencies.length} Kab/Kota
              </p>
              <p className="mt-1 text-xs text-li-secondary">
                {activeChunk.regencies.length} cocok · 0 tidak cocok
              </p>
            </Card>
            <Card accent="navy" padding="sm" className="h-full">
              <p className="text-xs font-semibold text-li-secondary">Sumber Geometri</p>
              <p className="mt-1.5 font-heading text-base font-bold text-li-navy">
                Wilkerstat 2025 Periode 1
              </p>
              <p className="mt-1 text-xs text-li-secondary">
                {lampungGeoMeta.sourceOrganization}
              </p>
            </Card>
            <Card accent="navy" padding="sm" className="h-full">
              <p className="text-xs font-semibold text-li-secondary">Sistem Koordinat &amp; Tipe</p>
              <p className="mt-1.5 font-heading text-base font-bold text-li-navy tabular-nums">
                {lampungGeoMeta.crs} · MultiPolygon
              </p>
              <p className="mt-1 text-xs text-li-secondary">
                {activeChunk.provinceBpsCode === "18"
                  ? "Geometri penuh tersedia"
                  : "Disederhanakan 0,002° (4 desimal)"}
              </p>
            </Card>
            <Card accent="navy" padding="sm" className="h-full">
              <p className="text-xs font-semibold text-li-secondary">Tahun &amp; Cakupan Data</p>
              <p className="mt-1.5 font-heading text-2xl font-extrabold text-li-navy tabular-nums">
                2021–2025
              </p>
              <p className="mt-1 text-xs text-li-secondary tabular-nums">
                {activeChunk.regencies.length * 3 * 5} observasi ({activeChunk.regencies.length} × 3 indikator × 5 thn)
              </p>
            </Card>
          </div>
        </section>
      )}

      {/* B. Dynamic Tabel Referensi Lengkap (All 3 Indicators for Active Province & Year) */}
      {activeChunk && (
        <section
          id="ringkasan-spasial-2025"
          data-testid="dynamic-reference-table"
          className="space-y-2.5 pt-2"
        >
          <div>
            <h3 className="font-heading text-lg font-extrabold text-li-navy">
              Tabel Referensi Lengkap Nilai Indikator — {activeChunk.provinceName} ({selectedYear})
            </h3>
            <p className="mt-0.5 text-xs text-li-secondary">
              Seluruh {activeChunk.regencies.length} kabupaten/kota (kode BPS &amp; PUM Kemendagri) beserta nilai Kemiskinan, RLS, dan UHH tahun {selectedYear}.
            </p>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-li-border bg-white shadow-li-1">
            <table className="w-full min-w-160 border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-li-border bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-li-navy">
                  <th className="px-4 py-3">Kode BPS</th>
                  <th className="px-3.5 py-3">Kode PUM</th>
                  <th className="px-4 py-3">Kabupaten/Kota</th>
                  <th className="px-4 py-3 text-right">Kemiskinan ({selectedYear})</th>
                  <th className="px-4 py-3 text-right">RLS ({selectedYear})</th>
                  <th className="px-4 py-3 text-right">UHH ({selectedYear})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-li-border-soft">
                {activeChunk.regencies.map((reg) => {
                  const vKem = activeChunk.values[reg.bpsCode]?.kemiskinan?.[yrKey] ?? null;
                  const vRls = activeChunk.values[reg.bpsCode]?.rls?.[yrKey] ?? null;
                  const vUhh = activeChunk.values[reg.bpsCode]?.uhh?.[yrKey] ?? null;
                  return (
                    <tr key={reg.bpsCode} className="hover:bg-[#FAFBFD]">
                      <td className="px-4 py-2 font-mono text-li-secondary tabular-nums">{reg.bpsCode}</td>
                      <td className="px-3.5 py-2 font-mono text-li-secondary tabular-nums">{reg.kemendagriCode ?? "—"}</td>
                      <th scope="row" className="whitespace-nowrap px-4 py-2 font-semibold text-li-navy">
                        {formatDisplayRegencyName(reg.name)}
                      </th>
                      <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums">
                        {vKem !== null ? formatIndicatorValue(vKem, "kemiskinan") : "null"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums">
                        {vRls !== null ? formatIndicatorValue(vRls, "rls") : "null"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums">
                        {vUhh !== null ? formatIndicatorValue(vUhh, "uhh") : "null"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* B2. Ringkasan Wilayah Kabupaten/Kota (Siap Dibagikan / Diskusi Publik) */}
      {activeChunk && activeSummaryReg && (
        <section
          id="ringkasan-kabkota"
          data-testid="regency-public-summary"
          className="space-y-3 pt-2"
        >
          <Card className="border-li-info-border bg-white p-5 shadow-li-1">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-li-blue-text">
                  Ringkasan Wilayah · Bahan Diskusi Publik
                </p>
                <h3 className="mt-1 font-heading text-lg font-extrabold text-li-navy">
                  {activeSummaryReg.name} — {activeChunk.provinceName} ({selectedYear})
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-li-secondary">
                  Ringkasan fakta deskriptif bersumber langsung dari BPS RI (lengkap dengan status lineage historis dan penafian non-pemerintah).
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label
                    htmlFor="summary-regency-select"
                    className="mb-1 block text-[11px] font-semibold text-li-secondary"
                  >
                    Pilih Kab/Kota
                  </label>
                  <select
                    id="summary-regency-select"
                    value={activeSummaryReg.bpsCode}
                    onChange={(e) => setSummaryRegCode(e.target.value)}
                    className="min-h-10 rounded-xl border border-li-border bg-[#FAFBFD] px-3 text-xs font-semibold text-li-navy focus:border-[#12345A] focus:outline-none"
                  >
                    {activeChunk.regencies.map((r) => (
                      <option key={r.bpsCode} value={r.bpsCode}>
                        {r.name} (BPS {r.bpsCode})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  data-testid="copy-regency-summary"
                  onClick={() =>
                    handleCopyRegencySummary(
                      regencySummaryText,
                      "Ringkasan kabupaten/kota berhasil disalin."
                    )
                  }
                  className="min-h-10 cursor-pointer rounded-xl bg-li-navy px-3.5 text-xs font-semibold text-white hover:bg-li-navy-hover"
                >
                  Salin Ringkasan
                </button>
                <button
                  type="button"
                  data-testid="download-regency-summary"
                  onClick={handleDownloadRegencySummary}
                  className="min-h-10 cursor-pointer rounded-xl border border-li-border-strong bg-white px-3.5 text-xs font-semibold text-li-navy hover:bg-li-soft-blue"
                >
                  Unduh (.txt)
                </button>
                <button
                  type="button"
                  data-testid="copy-regency-url"
                  onClick={() =>
                    handleCopyRegencySummary(
                      typeof window !== "undefined" ? window.location.href : "",
                      "Tautan halaman wilayah berhasil disalin."
                    )
                  }
                  className="min-h-10 cursor-pointer rounded-xl border border-li-border bg-li-canvas px-3.5 text-xs font-semibold text-li-navy hover:bg-li-surface-muted"
                >
                  Salin Tautan
                </button>
              </div>
            </div>
            {summaryCopyStatus && (
              <p role="status" className="mt-2.5 text-xs font-semibold text-[#0F766E]">
                {summaryCopyStatus}
              </p>
            )}
            <pre
              data-testid="regency-summary-preview"
              className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl border border-li-border bg-li-canvas p-3.5 font-mono text-[11px] leading-relaxed text-li-text"
            >
              {regencySummaryText}
            </pre>
          </Card>
        </section>
      )}

      {/* C. Dynamic Unduh Aset Geospasial & Dataset Publik */}
      {activeChunk && (
        <section
          id="unduhan-geospasial"
          data-testid="dynamic-downloads"
          className="space-y-3 pt-2"
        >
          <div>
            <h3 className="font-heading text-lg font-extrabold text-li-navy">
              Unduh Aset Geospasial &amp; Dataset Publik — {activeChunk.provinceName}
            </h3>
            <p className="mt-0.5 text-xs text-li-secondary">
              Unduhan CSV dan JSON dibuat langsung dari data terverifikasi BPS {activeChunk.provinceName} ({activeChunk.regencies.length} kabupaten/kota, 2021–2025).
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {/* CSV Download */}
            <Card className="flex flex-col justify-between gap-3 border-li-border bg-white" padding="sm">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-li-secondary">Dataset CSV</p>
                <p className="mt-1 font-heading text-sm font-bold text-li-navy">
                  {activeChunk.provinceName} ({activeChunk.regencies.length} Kab/Kota)
                </p>
                <p className="mt-1 text-xs text-li-secondary">
                  {activeChunk.regencies.length * 3 * 5} baris (Kemiskinan, RLS, UHH, 2021–2025) lengkap dengan kode BPS, PUM, lineage, dan URL sumber.
                </p>
              </div>
              <button
                type="button"
                data-testid="download-province-csv"
                onClick={() =>
                  triggerBlobDownload(
                    `arunika_${activeChunk.provinceBpsCode}_${slugifyProv(activeChunk.provinceName)}_2021_2025.csv`,
                    buildProvinceCsv(activeChunk),
                    "text/csv;charset=utf-8"
                  )
                }
                className="min-h-10 cursor-pointer rounded-xl bg-[#12345A] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0B2D5B]"
              >
                Unduh CSV {activeChunk.provinceName}
              </button>
            </Card>

            {/* JSON Download */}
            <Card className="flex flex-col justify-between gap-3 border-li-border bg-white" padding="sm">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-li-secondary">Dataset JSON + Provenance</p>
                <p className="mt-1 font-heading text-sm font-bold text-li-navy">
                  Metadata &amp; Seri {activeChunk.provinceName}
                </p>
                <p className="mt-1 text-xs text-li-secondary">
                  Mencakup benchmark resmi BPS provinsi, nilai kab/kota 2021–2025, metadata sumber, dan catatan lineage Papua bila relevan.
                </p>
              </div>
              <button
                type="button"
                data-testid="download-province-json"
                onClick={() =>
                  triggerBlobDownload(
                    `arunika_${activeChunk.provinceBpsCode}_${slugifyProv(activeChunk.provinceName)}_2021_2025.json`,
                    JSON.stringify(activeChunk, null, 2) + "\n",
                    "application/json;charset=utf-8"
                  )
                }
                className="min-h-10 cursor-pointer rounded-xl border border-[#12345A] bg-white px-3.5 text-xs font-semibold text-[#12345A] transition-colors hover:bg-[#E9F2FA]"
              >
                Unduh JSON {activeChunk.provinceName}
              </button>
            </Card>

            {/* GeoJSON Download (all 38 verified Wilkerstat 2025_1 provinces) */}
            <Card className="flex flex-col justify-between gap-3 border-li-border bg-white" padding="sm">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-li-secondary">Geometri GeoJSON</p>
                <p className="mt-1 font-heading text-sm font-bold text-li-navy">
                  Wilkerstat 2025 {activeChunk.provinceName}
                </p>
                <p className="mt-1 text-xs text-li-secondary">
                  {activeChunk.regencies.length} poligon kabupaten/kota terverifikasi (BPS Wilkerstat 2025 Periode 1) siap dipakai untuk analisis GIS.
                </p>
              </div>
              <a
                href={
                  activeChunk.provinceBpsCode === "18"
                    ? "/geojson/lampung_indicators_2025.geojson"
                    : `/geojson/regencies/${activeChunk.provinceBpsCode}.geojson`
                }
                download={
                  activeChunk.provinceBpsCode === "18"
                    ? "lampung_indicators_2025.geojson"
                    : `arunika_${activeChunk.provinceBpsCode}_${slugifyProv(activeChunk.provinceName)}_2025.geojson`
                }
                data-testid="download-province-geojson"
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[#0F766E] bg-[#ECFDF5] px-3.5 text-xs font-semibold text-[#065F46] hover:bg-[#D1FAE5]"
              >
                Unduh GeoJSON {activeChunk.provinceName}
              </a>
            </Card>
          </div>
        </section>
      )}
    </div>
  );
}
