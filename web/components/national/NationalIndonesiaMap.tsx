"use client";

import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJsonObject } from "geojson";
import type { IndicatorId } from "@/types/data.types";
import type {
  NationalBenchmarkEntry,
  NationalRankingEntry,
} from "@/lib/data/national-dataset";
import {
  NATIONAL_MAP_YEARS,
  PAPUA_DOB_BPS_CODES,
  computeNationalMapSummaryStats,
  getNationalHistoricalBenchmark,
  getNationalHistoricalRankings,
  getNationalYearCoverageInfo,
  type NationalMapYear,
} from "@/lib/data/national-map-helpers";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import { Badge, Card, Tabs } from "@/components/ui";

export interface NationalIndonesiaMapProps {
  readonly rankingsByIndicator: Readonly<Record<IndicatorId, readonly NationalRankingEntry[]>>;
  readonly benchmarksByIndicator: Readonly<Record<IndicatorId, NationalBenchmarkEntry | null>>;
  readonly defaultIndicator?: IndicatorId;
  readonly showIndicatorTabs?: boolean;
  readonly compact?: boolean;
}

interface GeoFeatureProps {
  readonly bps_code: string;
  readonly kemendagri_code: string;
  readonly province_name: string;
  readonly island_group: string;
  readonly kemiskinan_2025: number | null;
  readonly kemiskinan_2025_raw: string | null;
  readonly rls_2025: number | null;
  readonly rls_2025_raw: string | null;
  readonly uhh_2025: number | null;
  readonly uhh_2025_raw: string | null;
}

interface ClassBreak {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly color: string;
}

// High-contrast sequential palettes aligned with ARUNIKA Bright Light Editorial
const INDICATOR_PALETTES: Readonly<Record<IndicatorId, readonly ClassBreak[]>> = {
  kemiskinan: [
    { label: "≤ 6,00%", min: 0, max: 6.0, color: "#D6E8F8" },
    { label: "6,01% – 9,00%", min: 6.0001, max: 9.0, color: "#93C3EB" },
    { label: "9,01% – 12,00%", min: 9.0001, max: 12.0, color: "#4393D1" },
    { label: "12,01% – 18,00%", min: 12.0001, max: 18.0, color: "#1963A8" },
    { label: "> 18,00%", min: 18.0001, max: 100, color: "#0B2D5B" },
  ],
  rls: [
    { label: "≤ 8,00 Thn", min: 0, max: 8.0, color: "#D3EEE4" },
    { label: "8,01 – 8,80 Thn", min: 8.0001, max: 8.8, color: "#8ED0BA" },
    { label: "8,81 – 9,50 Thn", min: 8.8001, max: 9.5, color: "#3BA385" },
    { label: "9,51 – 10,20 Thn", min: 9.5001, max: 10.2, color: "#0F766E" },
    { label: "> 10,20 Thn", min: 10.2001, max: 30, color: "#08443F" },
  ],
  uhh: [
    { label: "≤ 70,50 Thn", min: 0, max: 70.5, color: "#F7E7C1" },
    { label: "70,51 – 72,50 Thn", min: 70.5001, max: 72.5, color: "#EBC26A" },
    { label: "72,51 – 74,20 Thn", min: 72.5001, max: 74.2, color: "#D9A82E" },
    { label: "74,21 – 75,20 Thn", min: 74.2001, max: 75.2, color: "#A46B0E" },
    { label: "> 75,20 Thn", min: 75.2001, max: 120, color: "#633B06" },
  ],
};

const LEGEND_DIRECTION_HINT: Readonly<Record<IndicatorId, string>> = {
  kemiskinan:
    "Arti warna: lebih terang = persentase kemiskinan lebih rendah (kondisi lebih baik); lebih gelap = beban kemiskinan lebih tinggi (kondisi lebih berat).",
  rls:
    "Arti warna: lebih terang = rata-rata lama sekolah lebih pendek; lebih gelap = rata-rata lama sekolah lebih panjang (kondisi lebih baik).",
  uhh:
    "Arti warna: lebih terang = umur harapan hidup lebih pendek; lebih gelap = umur harapan hidup lebih panjang (kondisi lebih baik).",
};

const INDICATOR_TABS = [
  { id: "kemiskinan", label: "Kemiskinan" },
  { id: "rls", label: "RLS" },
  { id: "uhh", label: "UHH" },
] as const;

// Full Indonesian archipelago bounds fallback (Sabang to Merauke, Miangas to Rote)
const INDONESIA_BOUNDS: [[number, number], [number, number]] = [
  [-11.2, 94.8],
  [6.3, 141.2],
];

function getColorForValue(indicatorId: IndicatorId, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "#CBD5E1";
  const breaks = INDICATOR_PALETTES[indicatorId];
  for (const b of breaks) {
    if (value <= b.max) return b.color;
  }
  return breaks[breaks.length - 1]!.color;
}

function fmtSignedDelta(val: number | null, indId: IndicatorId): string {
  if (val === null) return "—";
  const unit = indId === "kemiskinan" ? "pp" : "Thn";
  const sign = val > 0 ? "+" : val < 0 ? "\u2212" : "";
  return `${sign}${formatIndicatorNumeric(Math.abs(val), indId)} ${unit}`;
}

export function NationalIndonesiaMap({
  rankingsByIndicator,
  benchmarksByIndicator,
  defaultIndicator = "kemiskinan",
  showIndicatorTabs = true,
  compact = false,
}: NationalIndonesiaMapProps) {
  const router = useRouter();
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const layerRef = useRef<import("leaflet").GeoJSON | null>(null);
  const userInteractedRef = useRef(false);
  const dataBoundsRef = useRef<import("leaflet").LatLngBounds | null>(null);
  const [indicatorId, setIndicatorId] = useState<IndicatorId>(defaultIndicator);
  const [selectedYear, setSelectedYear] = useState<NationalMapYear>(2025);
  const [geoData, setGeoData] = useState<GeoJsonObject | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [hovered, setHovered] = useState<{
    readonly code: string;
    readonly name: string;
    readonly island: string;
    readonly kemendagri: string;
    readonly value: number | null;
    readonly raw: string | null;
    readonly rank: number | null;
    readonly deltaFromOfficial: number | null;
  } | null>(null);

  const coverage = useMemo(
    () => getNationalYearCoverageInfo(selectedYear),
    [selectedYear]
  );

  const activeRows = useMemo(() => {
    if (!coverage.isAvailable) return [];
    if (selectedYear === 2025) return rankingsByIndicator[indicatorId];
    return getNationalHistoricalRankings(selectedYear, indicatorId);
  }, [coverage.isAvailable, selectedYear, rankingsByIndicator, indicatorId]);

  const rankLookup = useMemo(() => {
    const map = new Map<string, NationalRankingEntry>();
    for (const r of activeRows) {
      map.set(r.provinceBpsCode, r);
    }
    return map;
  }, [activeRows]);

  const def = INDICATOR_DEFINITIONS[indicatorId];
  const benchmark = useMemo(() => {
    if (!coverage.isAvailable) return null;
    if (selectedYear === 2025) return benchmarksByIndicator[indicatorId];
    return getNationalHistoricalBenchmark(selectedYear, indicatorId);
  }, [coverage.isAvailable, selectedYear, benchmarksByIndicator, indicatorId]);
  const legend = INDICATOR_PALETTES[indicatorId];
  const unitShort = indicatorId === "kemiskinan" ? "pp" : "Tahun";
  const denom = coverage.expectedProvinceCount;

  const summaryStats = useMemo(
    () =>
      computeNationalMapSummaryStats(
        activeRows,
        benchmark?.value ?? null,
        coverage.expectedProvinceCount
      ),
    [activeRows, benchmark, coverage.expectedProvinceCount]
  );

  // Fetch normalized 38-province GeoJSON once (cached in state across year/indicator switches)
  useEffect(() => {
    let active = true;
    fetch("/geojson/indonesia_38_provinces_2025.geojson")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: GeoJsonObject) => {
        if (active) {
          setGeoData(json);
          setLoadState("ready");
        }
      })
      .catch(() => {
        if (active) setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, []);

  // Render / restyle Leaflet layer whenever indicator or year availability changes
  useEffect(() => {
    if (loadState !== "ready" || !geoData || !mapHostRef.current || !coverage.isAvailable) {
      return undefined;
    }
    let disposed = false;
    let ro: ResizeObserver | null = null;

    import("leaflet").then((L) => {
      if (disposed || !mapHostRef.current) return;

      if (!mapRef.current) {
        const map = L.map(mapHostRef.current, {
          zoomControl: true,
          scrollWheelZoom: false,
          attributionControl: false,
          // Fractional zoom enables tight framing across desktop (~4.9), tablet (~4.1), and mobile (~3.1)
          zoomSnap: 0.1,
          zoomDelta: 0.5,
          minZoom: 2.5,
          maxZoom: 8,
          maxBounds: [
            [-18, 86],
            [14, 150],
          ],
          maxBoundsViscosity: 0.85,
        });
        map.on("dragstart", () => {
          userInteractedRef.current = true;
        });
        map.on("zoomstart", (ev) => {
          // Ignore programmatic fitBounds zoom calls; mark only genuine user gestures
          if ((ev as unknown as { source?: string }).source !== "fit") {
            const container = map.getContainer();
            if (container.matches(":hover") || document.activeElement === container) {
              userInteractedRef.current = true;
            }
          }
        });
        map.fitBounds(INDONESIA_BOUNDS, { padding: [10, 10], animate: false });
        mapRef.current = map;
      }

      const map = mapRef.current;
      if (layerRef.current) {
        layerRef.current.remove();
        layerRef.current = null;
      }

      const geoLayer = L.geoJSON(geoData, {
        style: (feature) => {
          const props = feature?.properties as GeoFeatureProps | undefined;
          const rankEntry = props ? rankLookup.get(props.bps_code) : undefined;
          const val = rankEntry?.value ?? null;
          return {
            fillColor: getColorForValue(indicatorId, val),
            weight: 1.15,
            color: "#FFFFFF",
            fillOpacity: val === null ? 0.8 : 0.95,
          };
        },
        onEachFeature: (feature, layer) => {
          const props = feature.properties as GeoFeatureProps;
          const rankEntry = rankLookup.get(props.bps_code);
          const val = rankEntry?.value ?? null;
          const raw = rankEntry?.rawValuePrecision ?? null;
          const isPreExpansionDob =
            val === null &&
            coverage.isPreExpansionPapua &&
            PAPUA_DOB_BPS_CODES.has(props.bps_code);
          const deltaStr = fmtSignedDelta(
            rankEntry?.deltaFromOfficialIndonesia ?? null,
            indicatorId
          );

          const tooltipBody =
            val === null
              ? `<div style="margin-top:5px;padding-top:4px;border-top:1px solid #E2EAF4;font-size:11px;font-weight:700;color:#64748B">${
                  isPreExpansionDob
                    ? "Belum tersedia (pra-pemekaran / belum diterbitkan BPS)"
                    : "Data tidak tersedia"
                }</div>
                <div style="font-size:10px;color:#516278;margin-top:2px">Tahun ${selectedYear} · Nilai disimpan null (tidak diestimasi)</div>`
              : `<div style="margin-top:5px;padding-top:4px;border-top:1px solid #E2EAF4;display:flex;justify-content:space-between;align-items:baseline;gap:8px">
                  <span style="font-weight:800;font-size:13.5px;color:#12345A">${formatIndicatorValue(val, indicatorId, raw)}</span>
                  <span style="font-size:10.5px;font-weight:600;color:#1976D2">#${rankEntry?.rank ?? "—"}/${denom}</span>
                </div>
                <div style="font-size:10.5px;color:#516278;margin-top:2px">Tahun ${selectedYear} · Δ BPS RI: ${deltaStr}</div>
                <div style="font-size:10px;color:#0F766E;margin-top:2px;font-weight:600">Status: Terverifikasi BPS · Klik untuk profil</div>`;

          layer.bindTooltip(
            `<div style="font-family:var(--font-sans);min-width:176px;line-height:1.4">
              <div style="font-weight:700;color:#12345A;font-size:12.5px">${props.province_name}</div>
              <div style="font-size:10.5px;color:#516278">BPS ${props.bps_code} · Kemendagri ${props.kemendagri_code} · ${props.island_group}</div>
              ${tooltipBody}
            </div>`,
            { sticky: true, opacity: 0.98 }
          );

          layer.on({
            mouseover: (e) => {
              const target = e.target as import("leaflet").Path;
              target.setStyle({ weight: 2.3, color: "#12345A" });
              setHovered({
                code: props.bps_code,
                name: props.province_name,
                island: props.island_group,
                kemendagri: props.kemendagri_code,
                value: val,
                raw,
                rank: rankEntry?.rank ?? null,
                deltaFromOfficial: rankEntry?.deltaFromOfficialIndonesia ?? null,
              });
            },
            mouseout: (e) => {
              geoLayer.resetStyle(e.target as import("leaflet").Path);
              setHovered(null);
            },
            click: () => {
              router.push(`/provinsi/${props.bps_code}/`);
            },
          });
        },
      }).addTo(map);

      layerRef.current = geoLayer;
      const bounds = geoLayer.getBounds();
      dataBoundsRef.current = bounds.isValid() ? bounds : L.latLngBounds(INDONESIA_BOUNDS);

      const fitIndonesia = () => {
        if (!mapRef.current || !mapHostRef.current) return;
        const w = mapHostRef.current.clientWidth;
        const h = mapHostRef.current.clientHeight;
        if (w < 50 || h < 50) return;
        mapRef.current.invalidateSize({ animate: false });
        const targetBounds = dataBoundsRef.current ?? L.latLngBounds(INDONESIA_BOUNDS);
        const padX = w < 640 ? 8 : 16;
        const padY = w < 640 ? 10 : 12;
        mapRef.current.fitBounds(targetBounds, {
          paddingTopLeft: [padX, padY],
          paddingBottomRight: [padX, padY],
          animate: false,
        });
      };

      // Always ensure crisp initial framing when data first loads or returns from unavailable year
      if (!userInteractedRef.current) {
        requestAnimationFrame(fitIndonesia);
      }

      // Reset camera gently on viewport/container resize if user hasn't manually explored
      const host = mapHostRef.current;
      ro = new ResizeObserver(() => {
        if (!userInteractedRef.current) {
          fitIndonesia();
        } else {
          map.invalidateSize({ animate: false });
        }
      });
      ro.observe(host);
    });

    return () => {
      disposed = true;
      ro?.disconnect();
    };
  }, [loadState, geoData, indicatorId, rankLookup, router, coverage.isAvailable, coverage.isPreExpansionPapua, denom, selectedYear]);

  // Clean up Leaflet instance on unmount
  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  const validRankedRows = useMemo(
    () =>
      activeRows.filter(
        (r): r is NationalRankingEntry & { readonly value: number; readonly rank: number } =>
          r.value !== null && Number.isFinite(r.value) && r.rank !== null
      ),
    [activeRows]
  );
  const top3 = validRankedRows.slice(0, 3);
  const bottom3 = [...validRankedRows].slice(-3).reverse();

  return (
    <Card className="overflow-hidden border-li-border bg-white shadow-li-1">
      {/* 1. Title, Description & Indicator/Year Selectors */}
      <div className="flex flex-col gap-3 border-b border-li-divider bg-[#FAFBFD] px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={coverage.isAvailable ? "primary" : "warning"}>
                {coverage.statusLabel} · {coverage.expectedProvinceCount} Provinsi
              </Badge>
              <Badge variant="neutral">
                {coverage.eraId === "indonesia-38-post2022"
                  ? "Pasca-Pemekaran Papua (2022+)"
                  : "Pra-Pemekaran Papua (34 Prov.)"}
              </Badge>
            </div>
            <h2 className="mt-2 font-heading text-lg font-extrabold text-li-navy sm:text-xl">
              Peta Sebaran {def.shortLabel} Indonesia ({selectedYear})
            </h2>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-li-secondary">
              {def.officialName} — satuan {def.displayUnit}. Arahkan kursor atau ketuk provinsi untuk melihat detail nilai, peringkat, dan perbandingan terhadap referensi resmi BPS Indonesia.
            </p>
          </div>

          {showIndicatorTabs && (
            <Tabs
              className="w-full shrink-0 sm:w-auto"
              items={INDICATOR_TABS.map((t) => ({ id: t.id, label: t.label }))}
              activeTabId={indicatorId}
              onTabChange={(id) => setIndicatorId(id as IndicatorId)}
              ariaLabel="Pilih indikator peta nasional Indonesia"
              renderPanel={() => null}
            />
          )}
        </div>

        {/* 2. Accessible Year Selector (2021 | 2022 | 2023 | 2024 | 2025) */}
        <div className="flex flex-col gap-2 border-t border-li-border-soft pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Pilih tahun data peta nasional"
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-li-secondary">
              Tahun Data:
            </span>
            {NATIONAL_MAP_YEARS.map((yr) => {
              const yrInfo = getNationalYearCoverageInfo(yr);
              const isActive = selectedYear === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setSelectedYear(yr);
                    setHovered(null);
                  }}
                  className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-li-blue ${
                    isActive
                      ? yrInfo.isAvailable
                        ? "border-[#12345A] bg-[#12345A] text-white"
                        : "border-[#B45309] bg-[#FEF3C7] text-[#92400E]"
                      : yrInfo.isAvailable
                        ? "border-li-border bg-white text-li-navy hover:border-[#12345A]/40 hover:bg-[#E9F2FA]"
                        : "border-dashed border-li-border bg-li-canvas text-li-muted hover:border-[#B45309]/50 hover:text-li-navy"
                  }`}
                >
                  <span>{yr}</span>
                  {!yrInfo.isAvailable && (
                    <span className="sr-only">(belum tersedia)</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-li-secondary">
            Ingin melihat seri historis lengkap 2021–2025?{" "}
            <Link
              href="/peta-interaktif/"
              prefetch={false}
              className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-[#12345A]"
            >
              Peta Lampung 2021–2025 →
            </Link>
          </p>
        </div>
      </div>

      {/* 2b. Pre-expansion Papua boundary caveat (2021–2023) */}
      {coverage.isPreExpansionPapua && (
        <div
          role="note"
          data-testid="map-papua-boundary-caveat"
          className="border-b border-[#F59E0B]/40 bg-[#FFFBEB] px-4 py-2.5 text-xs leading-relaxed text-[#92400E] sm:px-6"
        >
          <strong className="font-bold">Catatan Batas Wilayah Pra-Pemekaran ({selectedYear}):</strong>{" "}
          Seri resmi BPS {selectedYear} melaporkan <strong>34 provinsi</strong>. Empat provinsi DOB Papua (92, 95, 96, 97) ditampilkan abu-abu netral (<em>belum diterbitkan BPS / null</em>). Angka <strong>Papua (94)</strong> dan <strong>Papua Barat (91)</strong> mencakup wilayah induk pra-pemekaran sehingga <strong>tidak dapat dibandingkan langsung</strong> dengan seri 2024–2025 (38 provinsi).
        </div>
      )}

      {/* 3. Interactive Map Canvas (or Honest Unavailable Year Explanation) */}
      <div className="relative bg-[#E9F2FA]">
        {!coverage.isAvailable ? (
          <div
            role="status"
            data-testid="map-year-unavailable"
            className="flex min-h-[340px] flex-col items-center justify-center gap-3 px-6 py-10 text-center sm:min-h-[420px]"
          >
            <span className="inline-flex rounded-full border border-[#F59E0B]/40 bg-[#FEF3C7] px-3 py-1 text-xs font-bold text-[#92400E]">
              Cakupan: 0/{coverage.expectedProvinceCount} Provinsi · {selectedYear}
            </span>
            <h3 className="max-w-xl font-heading text-lg font-extrabold text-li-navy">
              {coverage.reasonTitle}
            </h3>
            <p className="max-w-2xl text-xs leading-relaxed text-li-secondary sm:text-sm">
              {coverage.reasonDetail}
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedYear(2025)}
                className="min-h-10 cursor-pointer rounded-lg bg-[#12345A] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B2D5B]"
              >
                Kembali ke Snapshot 2025 (38/38 Provinsi)
              </button>
              <Link
                href="/peta-interaktif/"
                prefetch={false}
                className="inline-flex min-h-10 items-center rounded-lg border border-li-border bg-white px-4 py-2 text-xs font-semibold text-li-navy hover:border-[#12345A]/40"
              >
                Lihat Tren 2021–2025 di Lampung →
              </Link>
            </div>
          </div>
        ) : (
          <>
            {loadState === "loading" && (
              <div className="flex h-[380px] items-center justify-center text-sm font-medium text-li-secondary sm:h-[460px]">
                Memuat peta 38 provinsi Indonesia…
              </div>
            )}
            {loadState === "error" && (
              <div className="flex h-[300px] flex-col items-center justify-center gap-2 p-6 text-center">
                <p className="font-heading text-sm font-bold text-li-navy">
                  Peta interaktif belum dapat dimuat
                </p>
                <p className="max-w-md text-xs text-li-secondary">
                  Seluruh angka 38 provinsi tetap tersedia pada tabel peringkat dan halaman eksplorasi nasional.
                </p>
              </div>
            )}
          </>
        )}

        <div
          ref={mapHostRef}
          aria-label={`Peta koroplet 38 provinsi Indonesia untuk ${def.officialName} tahun ${selectedYear}`}
          className={
            compact
              ? "li-leaflet-map h-[220px] w-full sm:h-[340px] lg:h-[410px]"
              : "li-leaflet-map h-[240px] w-full sm:h-[380px] lg:h-[490px]"
          }
          style={{
            display: coverage.isAvailable && loadState === "ready" ? "block" : "none",
          }}
        />

        {/* Floating Province Inspector Pill (Desktop) */}
        {coverage.isAvailable && hovered && (
          <div className="pointer-events-none absolute top-3 left-3 z-[400] hidden rounded-xl border border-li-border bg-white/95 px-3.5 py-2.5 shadow-li-2 backdrop-blur-sm sm:block">
            <p className="font-heading text-sm font-extrabold text-li-navy">
              {hovered.name}
            </p>
            <p className="text-[11px] text-li-secondary">
              BPS {hovered.code} · Kemendagri {hovered.kemendagri} · {hovered.island}
            </p>
            <p className="mt-1 font-mono text-base font-extrabold text-li-navy tabular-nums">
              {hovered.value !== null ? (
                <>
                  {formatIndicatorValue(hovered.value, indicatorId, hovered.raw)}{" "}
                  <span className="font-sans text-xs font-semibold text-[#1976D2]">
                    (#{hovered.rank ?? "—"}/{denom})
                  </span>
                </>
              ) : (
                <span className="font-sans text-xs font-semibold text-li-secondary">
                  {coverage.isPreExpansionPapua && PAPUA_DOB_BPS_CODES.has(hovered.code)
                    ? "Belum tersedia (pra-pemekaran)"
                    : "Data tidak tersedia"}
                </span>
              )}
            </p>
            <p className="text-[10.5px] text-li-secondary">
              {hovered.value !== null
                ? `Δ BPS RI: ${fmtSignedDelta(hovered.deltaFromOfficial, indicatorId)} · ${selectedYear}`
                : `Tahun ${selectedYear} · Nilai disimpan null`}
            </p>
          </div>
        )}
      </div>

      {/* 4. Legend, Live Statistical Summary & Interpretation */}
      <div className="flex flex-col gap-4 border-t border-li-divider bg-white px-4 py-4 sm:px-6">
        {/* Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-li-secondary">
              Legenda ({def.displayUnit}):
            </span>
            {legend.map((cls) => (
              <span key={cls.label} className="inline-flex items-center gap-1.5 text-xs text-li-text">
                <span
                  aria-hidden="true"
                  className="inline-block size-3.5 rounded border border-black/15"
                  style={{ backgroundColor: cls.color }}
                />
                <span>{cls.label}</span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-xs text-li-secondary">
              <span
                aria-hidden="true"
                className="inline-block size-3.5 rounded border border-black/15 bg-[#CBD5E1]"
              />
              <span>Data tidak tersedia</span>
            </span>
          </div>
          {benchmark && (
            <span className="text-xs font-semibold text-li-navy">
              Benchmark Resmi BPS RI:{" "}
              <span className="font-mono text-[#1976D2]">
                {formatIndicatorValue(benchmark.value, indicatorId, benchmark.raw_value_precision)}
              </span>
            </span>
          )}
        </div>
        <p data-testid="national-map-legend-direction" className="text-[11.5px] leading-relaxed text-li-secondary">
          {LEGEND_DIRECTION_HINT[indicatorId]}
        </p>

        {/* Live Statistical Summary Strip */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-li-border bg-[#FAFBFD] p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Tertinggi
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-li-navy">
              {summaryStats.highest
                ? formatIndicatorValue(summaryStats.highest.value, indicatorId, summaryStats.highest.raw)
                : "—"}
            </p>
            <p className="truncate text-[10.5px] text-li-secondary">
              {summaryStats.highest?.name ?? "Belum tersedia"}
            </p>
          </div>
          <div className="rounded-lg border border-li-border bg-[#FAFBFD] p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Terendah
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-li-navy">
              {summaryStats.lowest
                ? formatIndicatorValue(summaryStats.lowest.value, indicatorId, summaryStats.lowest.raw)
                : "—"}
            </p>
            <p className="truncate text-[10.5px] text-li-secondary">
              {summaryStats.lowest?.name ?? "Belum tersedia"}
            </p>
          </div>
          <div className="rounded-lg border border-li-border bg-[#FAFBFD] p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Rata-rata Sederhana
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-li-navy">
              {summaryStats.simpleMean !== null
                ? formatIndicatorValue(summaryStats.simpleMean, indicatorId)
                : "—"}
            </p>
            <p className="text-[10.5px] text-li-secondary">
              Tanpa bobot penduduk
            </p>
          </div>
          <div className="rounded-lg border border-li-border bg-[#FAFBFD] p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Median
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-li-navy">
              {summaryStats.median !== null
                ? formatIndicatorValue(summaryStats.median, indicatorId)
                : "—"}
            </p>
            <p className="text-[10.5px] text-li-secondary">
              Kuartil tengah (R-7)
            </p>
          </div>
          <div className="rounded-lg border border-li-border bg-[#FAFBFD] p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Wilayah Valid
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-li-navy">
              {summaryStats.validCount}/{summaryStats.expectedCount}
            </p>
            <p className="text-[10.5px] text-li-secondary">
              Tahun {selectedYear}
            </p>
          </div>
          <div className="rounded-lg border border-li-border bg-[#FAFBFD] p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-li-secondary">
              Δ Mean vs BPS RI
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-li-navy">
              {fmtSignedDelta(summaryStats.diffMeanVsOfficial, indicatorId)}
            </p>
            <p className="text-[10.5px] text-li-secondary">
              Satuan {unitShort}
            </p>
          </div>
        </div>

        {/* Quick-jump extreme pills (accessible click/tap alternative for small provinces) */}
        {coverage.isAvailable && (
          <div className="grid grid-cols-1 gap-3 border-t border-li-border-soft pt-3 md:grid-cols-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-li-green-text">
                3 Teratas:
              </span>
              {top3.map((r) => (
                <Link
                  key={r.provinceBpsCode}
                  href={`/provinsi/${r.provinceBpsCode}/`}
                  prefetch={false}
                  className="inline-flex min-h-8 items-center rounded-full border border-li-success-border bg-li-success-bg px-2.5 text-xs font-semibold text-li-success-fg hover:underline"
                >
                  #{r.rank} {r.provinceName} ({formatIndicatorValue(r.value, indicatorId, r.rawValuePrecision)})
                </Link>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-li-amber-dark">
                3 Terbawah:
              </span>
              {bottom3.map((r) => (
                <Link
                  key={r.provinceBpsCode}
                  href={`/provinsi/${r.provinceBpsCode}/`}
                  prefetch={false}
                  className="inline-flex min-h-8 items-center rounded-full border border-li-warning-border bg-li-warning-bg px-2.5 text-xs font-semibold text-li-warning-fg hover:underline"
                >
                  #{r.rank} {r.provinceName} ({formatIndicatorValue(r.value, indicatorId, r.rawValuePrecision)})
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Interpretation & Methodology Note */}
        <div className="rounded-lg border border-li-border-soft bg-[#FAFBFD] p-3 text-[11px] leading-relaxed text-li-secondary">
          <strong className="text-li-navy">Cara membaca &amp; keterbatasan:</strong>{" "}
          Warna semakin gelap menunjukkan nilai {def.shortLabel} yang semakin tinggi (untuk Kemiskinan berarti beban kemiskinan relatif lebih tinggi; untuk RLS &amp; UHH berarti capaian relatif lebih tinggi). Visualisasi bersifat deskriptif pada satu tahun referensi — tidak membuktikan hubungan sebab-akibat.{" "}
          {benchmark && (
            <>
              Sumber resmi:{" "}
              <a
                href={benchmark.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-li-blue-text underline underline-offset-2"
              >
                {benchmark.source_table_name}
              </a>
              .{" "}
            </>
          )}
          Geometri indikatif 38 provinsi berlisensi MIT (
          <code className="font-mono text-[10.5px]">denyherianto/indonesia-geojson-topojson-maps-with-38-provinces</code>
          ), bukan penetapan batas hukum resmi pemerintah.
        </div>
      </div>
    </Card>
  );
}
