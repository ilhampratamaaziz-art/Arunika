"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJsonObject } from "geojson";
import type { ApprovedYear, IndicatorId } from "@/types/data.types";
import type { ProvinceChunkPayload } from "@/components/regional/NationalRegionalExplorer";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import { calculateAverageRanks } from "@/lib/data/statistics";
import { Card } from "@/components/ui";

export interface ProvinceRegencyMapProps {
  readonly chunk: ProvinceChunkPayload;
  readonly indicatorId: IndicatorId;
  readonly selectedYear: ApprovedYear;
  readonly selectedRegencies: readonly string[];
  readonly onToggleRegency?: (bpsCode: string) => void;
}

interface RegencyFeatureProps {
  readonly bps_code: string;
  readonly kdprov: string;
  readonly kdkab: string;
  readonly kemendagri_code: string | null;
  readonly name: string;
  readonly administrative_type: "kabupaten" | "kota";
}

// Module-level geometry cache so switching back to a province is instant (zero refetch)
const GEOJSON_CACHE = new Map<string, GeoJsonObject>();

const PALETTE_RAMPS: Readonly<Record<IndicatorId, readonly string[]>> = {
  kemiskinan: ["#D6E8F8", "#93C3EB", "#4393D1", "#1963A8", "#0B2D5B"],
  rls: ["#D3EEE4", "#8ED0BA", "#3BA385", "#0F766E", "#08443F"],
  uhh: ["#F7E7C1", "#EBC26A", "#D9A82E", "#A46B0E", "#633B06"],
};

function fmtDisplayName(raw: string): string {
  return raw
    .replace(/^KAB\.\s*/i, "")
    .replace(/^KOTA\s+ADM\.\s*/i, "Kota Adm. ")
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function buildClassBreaks(values: readonly number[], indicatorId: IndicatorId) {
  const colors = PALETTE_RAMPS[indicatorId];
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0]!;
  const max = sorted[sorted.length - 1]!;
  if (max === min) {
    return [{ max, color: colors[2]!, label: formatIndicatorNumeric(min, indicatorId) }];
  }
  // 5 equal-interval breaks for crisp visual differentiation inside each province
  const step = (max - min) / 5;
  return colors.map((color, idx) => {
    const lo = min + step * idx;
    const hi = idx === 4 ? max : min + step * (idx + 1);
    return {
      max: hi,
      color,
      label: `${formatIndicatorNumeric(lo, indicatorId)}–${formatIndicatorNumeric(hi, indicatorId)}`,
    };
  });
}

function pickColor(
  value: number | null,
  breaks: readonly { readonly max: number; readonly color: string }[]
): string {
  if (value === null || !Number.isFinite(value) || breaks.length === 0) return "#CBD5E1";
  for (const b of breaks) {
    if (value <= b.max) return b.color;
  }
  return breaks[breaks.length - 1]!.color;
}

export function ProvinceRegencyMap({
  chunk,
  indicatorId,
  selectedYear,
  selectedRegencies,
  onToggleRegency,
}: ProvinceRegencyMapProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const layerRef = useRef<import("leaflet").GeoJSON | null>(null);
  const lastFittedProvRef = useRef<string | null>(null);

  const [geoState, setGeoState] = useState<{
    readonly provCode: string;
    readonly status: "loading" | "ready" | "error";
    readonly data: GeoJsonObject | null;
  }>(() => {
    const hit = GEOJSON_CACHE.get(chunk.provinceBpsCode);
    return hit
      ? { provCode: chunk.provinceBpsCode, status: "ready", data: hit }
      : { provCode: chunk.provinceBpsCode, status: "loading", data: null };
  });

  const [hovered, setHovered] = useState<{
    readonly bpsCode: string;
    readonly name: string;
    readonly value: number | null;
    readonly rank: number | null;
    readonly lineage: "d" | "p" | "g" | "u";
  } | null>(null);

  const provCode = chunk.provinceBpsCode;
  const yrKey = String(selectedYear);
  const def = INDICATOR_DEFINITIONS[indicatorId];
  const unitShort = indicatorId === "kemiskinan" ? "pp" : "Thn";

  // Lazy-fetch province GeoJSON once and cache in memory
  useEffect(() => {
    const cached = GEOJSON_CACHE.get(provCode);
    if (cached) {
      return;
    }
    let active = true;
    fetch(`/geojson/regencies/${provCode}.geojson`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: GeoJsonObject) => {
        GEOJSON_CACHE.set(provCode, json);
        if (active) {
          setGeoState({ provCode, status: "ready", data: json });
        }
      })
      .catch(() => {
        if (active) {
          setGeoState({ provCode, status: "error", data: null });
        }
      });
    return () => {
      active = false;
    };
  }, [provCode]);

  const effectiveGeo = GEOJSON_CACHE.get(provCode) ?? (geoState.provCode === provCode ? geoState.data : null);
  const effectiveStatus: "loading" | "ready" | "error" = GEOJSON_CACHE.get(provCode)
    ? "ready"
    : geoState.provCode === provCode
      ? geoState.status
      : "loading";

  const { rankMap, directValues, benchValue } = useMemo(() => {
    const rows = chunk.regencies.map((r) => ({
      key: r.bpsCode,
      value: chunk.values[r.bpsCode]?.[indicatorId]?.[yrKey] ?? null,
      lineage: chunk.lineage[r.bpsCode]?.[indicatorId]?.[yrKey] ?? "u",
    }));
    // Legend ramp reflects direct current-identity observations when present, else all valid
    const direct = rows
      .filter((r) => r.lineage === "d" && r.value !== null && Number.isFinite(r.value))
      .map((r) => r.value!);
    const fallbackValid = rows
      .map((r) => r.value)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    return {
      rankMap: calculateAverageRanks(rows, def.preferredDirection),
      directValues: direct.length > 0 ? direct : fallbackValid,
      benchValue: chunk.benchmarks[indicatorId]?.[yrKey]?.value ?? null,
    };
  }, [chunk, indicatorId, yrKey, def.preferredDirection]);

  const breaks = useMemo(
    () => buildClassBreaks(directValues, indicatorId),
    [directValues, indicatorId]
  );

  // Render & restyle Leaflet layer whenever province, geo, indicator, year, or selection changes
  useEffect(() => {
    if (effectiveStatus !== "ready" || !effectiveGeo || !hostRef.current) return undefined;
    let disposed = false;
    let ro: ResizeObserver | null = null;

    import("leaflet").then((L) => {
      if (disposed || !hostRef.current) return;

      if (!mapRef.current) {
        mapRef.current = L.map(hostRef.current, {
          zoomControl: true,
          scrollWheelZoom: false,
          attributionControl: false,
          zoomSnap: 0.1,
          zoomDelta: 0.5,
          minZoom: 4,
          maxZoom: 13,
        });
      }

      const map = mapRef.current;
      if (layerRef.current) {
        layerRef.current.remove();
        layerRef.current = null;
      }

      const regMetaMap = new Map(chunk.regencies.map((r) => [r.bpsCode, r]));
      const geoLayer = L.geoJSON(effectiveGeo, {
        style: (feature) => {
          const props = feature?.properties as RegencyFeatureProps | undefined;
          const code = props?.bps_code ?? "";
          const val = chunk.values[code]?.[indicatorId]?.[yrKey] ?? null;
          const lin = chunk.lineage[code]?.[indicatorId]?.[yrKey] ?? "u";
          const isSelected = selectedRegencies.includes(code);
          const isNonDirectOrNull = val === null || lin === "p" || lin === "g";
          return {
            fillColor: isNonDirectOrNull ? "#CBD5E1" : pickColor(val, breaks),
            weight: isSelected ? 2.6 : 1.0,
            color: isSelected ? "#0B2D5B" : "#FFFFFF",
            fillOpacity: isNonDirectOrNull ? 0.85 : 0.94,
          };
        },
        onEachFeature: (feature, layer) => {
          const props = feature.properties as RegencyFeatureProps;
          const code = props.bps_code;
          const regMeta = regMetaMap.get(code);
          const displayName = fmtDisplayName(props.name);
          const val = chunk.values[code]?.[indicatorId]?.[yrKey] ?? null;
          const lin = chunk.lineage[code]?.[indicatorId]?.[yrKey] ?? "u";
          const rank = rankMap.get(code) ?? null;
          const delta =
            val !== null && benchValue !== null
              ? Number((val - benchValue).toFixed(4))
              : null;
          const deltaStr =
            delta !== null
              ? `${delta > 0 ? "+" : delta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(delta), indicatorId)} ${unitShort}`
              : "—";
          const linNote =
            val === null
              ? `<div style="font-size:10.5px;color:#475569;font-weight:700;margin-top:3px">Data BPS tidak tersedia.</div>
                 ${
                   chunk.isPapuaDob && selectedYear <= 2023
                     ? `<div style="font-size:10px;color:#92400E;margin-top:2px">Wilayah ini belum menjadi provinsi tersendiri pada periode tersebut (pra-pemekaran DOB Papua).</div>`
                     : `<div style="font-size:10px;color:#516278;margin-top:2px">Nilai tidak tersedia dan tidak dianggap nol.</div>`
                 }`
              : lin === "p"
                ? `<div style="font-size:10px;color:#92400E;margin-top:3px;font-weight:600">Data historis berasal dari provinsi induk. Bukan pengukuran langsung provinsi DOB.</div>
                   <div style="font-size:10px;color:#516278;margin-top:1px">Asal kode: BPS ${regMeta?.historicalParentBpsCode ?? ""} / ${regMeta?.historicalRegencyBpsCode ?? ""}</div>`
                : lin === "g"
                  ? `<div style="font-size:10px;color:#92400E;margin-top:3px;font-weight:600">Data historis dikelompokkan ulang oleh BPS. Bukan pengukuran langsung provinsi DOB.</div>
                     <div style="font-size:10px;color:#516278;margin-top:1px">Asal kode: BPS ${regMeta?.historicalParentBpsCode ?? ""} / ${regMeta?.historicalRegencyBpsCode ?? ""}</div>`
                  : "";

          const valueBlock =
            val === null
              ? `<div style="margin-top:4px;padding-top:4px;border-top:1px solid #E2EAF4;font-size:11px;color:#475569">${def.shortLabel} · ${selectedYear}</div>${linNote}`
              : `<div style="margin-top:4px;padding-top:4px;border-top:1px solid #E2EAF4;display:flex;justify-content:space-between;gap:8px;align-items:baseline">
                  <span style="font-weight:800;font-size:13px;color:#12345A">${formatIndicatorValue(val, indicatorId)}</span>
                  <span style="font-size:10.5px;font-weight:600;color:#1976D2">${rank !== null ? `#${rank}/${chunk.regencies.length}` : "—"}</span>
                </div>
                <div style="font-size:10.5px;color:#516278;margin-top:2px">${def.shortLabel} · ${selectedYear} · Δ Provinsi: ${deltaStr}</div>
                ${linNote}
                <div style="font-size:10px;color:#0F766E;margin-top:2px">Klik untuk bandingkan di grafik</div>`;

          layer.bindTooltip(
            `<div style="font-family:var(--font-sans);min-width:180px;line-height:1.4">
              <div style="font-weight:700;color:#12345A;font-size:12.5px">${displayName}</div>
              <div style="font-size:10.5px;color:#516278">BPS ${code}${props.kemendagri_code ? ` · PUM ${props.kemendagri_code}` : ""}</div>
              ${valueBlock}
            </div>`,
            { sticky: true, opacity: 0.98 }
          );

          layer.on({
            mouseover: (e) => {
              const target = e.target as import("leaflet").Path;
              target.setStyle({ weight: 2.3, color: "#12345A" });
              setHovered({ bpsCode: code, name: displayName, value: val, rank, lineage: lin });
            },
            mouseout: (e) => {
              geoLayer.resetStyle(e.target as import("leaflet").Path);
              setHovered(null);
            },
            click: () => {
              onToggleRegency?.(code);
            },
          });
        },
      }).addTo(map);

      layerRef.current = geoLayer;

      const fitProv = () => {
        if (!mapRef.current || !hostRef.current) return;
        const w = hostRef.current.clientWidth;
        if (w < 50) return;
        mapRef.current.invalidateSize({ animate: false });
        const bounds = geoLayer.getBounds();
        if (bounds.isValid()) {
          mapRef.current.fitBounds(bounds, { padding: [18, 18], animate: false });
        }
      };

      if (lastFittedProvRef.current !== provCode) {
        lastFittedProvRef.current = provCode;
        requestAnimationFrame(fitProv);
      }

      ro = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      ro.observe(hostRef.current);
    });

    return () => {
      disposed = true;
      ro?.disconnect();
    };
  }, [
    effectiveStatus,
    effectiveGeo,
    provCode,
    chunk,
    indicatorId,
    yrKey,
    selectedYear,
    breaks,
    rankMap,
    benchValue,
    selectedRegencies,
    unitShort,
    def.shortLabel,
    onToggleRegency,
  ]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <Card className="overflow-hidden border-li-border bg-white shadow-li-1 p-0 sm:p-0">
      <div className="flex flex-col gap-1 border-b border-li-divider bg-[#FAFBFD] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-heading text-base font-extrabold text-li-navy">
            Peta Kabupaten/Kota — {chunk.provinceName} ({selectedYear})
          </h3>
          <p className="text-xs text-li-secondary">
            {chunk.regencies.length} wilayah · {def.officialName} · Klik poligon untuk membandingkan pada grafik tren 2021–2025.
          </p>
        </div>
        {hovered && (
          <div className="rounded-lg border border-li-border bg-white px-2.5 py-1 text-xs font-semibold text-li-navy">
            {hovered.name}:{" "}
            <span className="font-mono text-[#1976D2]">
              {hovered.value !== null ? formatIndicatorValue(hovered.value, indicatorId) : "null"}
            </span>
          </div>
        )}
      </div>

      <div className="relative bg-[#E9F2FA]">
        {effectiveStatus === "loading" && (
          <div className="flex h-[320px] items-center justify-center text-sm text-li-secondary sm:h-[400px]">
            Memuat geometri {chunk.provinceName} ({chunk.regencies.length} kab/kota)…
          </div>
        )}
        {effectiveStatus === "error" && (
          <div className="flex h-[240px] items-center justify-center px-6 text-center text-sm text-li-secondary">
            Geometri peta {chunk.provinceName} gagal dimuat. Seluruh data tetap tersedia pada tabel di bawah.
          </div>
        )}
        <div
          ref={hostRef}
          data-testid="province-regency-map"
          aria-label={`Peta ${chunk.regencies.length} kabupaten/kota Provinsi ${chunk.provinceName} untuk ${def.officialName} tahun ${selectedYear}`}
          className="li-leaflet-map h-[280px] w-full sm:h-[380px] lg:h-[440px]"
          style={{ display: effectiveStatus === "ready" ? "block" : "none" }}
        />
      </div>

      <div className="flex flex-col gap-1.5 border-t border-li-divider bg-white px-4 py-2.5 text-[11px] text-li-secondary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="font-bold uppercase tracking-wider">Data langsung ({def.displayUnit}):</span>
            {breaks.map((b) => (
              <span key={b.label} className="inline-flex items-center gap-1 text-li-text">
                <span
                  aria-hidden="true"
                  className="inline-block size-3 rounded border border-black/15"
                  style={{ backgroundColor: b.color }}
                />
                {b.label}
              </span>
            ))}
            <span className="inline-flex items-center gap-1 font-medium text-[#92400E]">
              <span aria-hidden="true" className="inline-block size-3 rounded border border-black/15 bg-[#CBD5E1]" />
              Data historis non-langsung
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-li-navy">
              <span aria-hidden="true" className="inline-block size-3 rounded border border-dashed border-slate-500 bg-[#CBD5E1]" />
              Data tidak tersedia
            </span>
          </div>
          <span>Sumber batas: BPS Wilkerstat 2025 Periode 1</span>
        </div>
        <p data-testid="regional-map-legend-direction" className="text-[10.5px] text-li-secondary">
          {indicatorId === "kemiskinan"
            ? "Arti warna: lebih terang = persentase kemiskinan lebih rendah (lebih baik); lebih gelap = lebih tinggi (beban lebih berat)."
            : indicatorId === "rls"
              ? "Arti warna: lebih terang = rata-rata lama sekolah lebih pendek; lebih gelap = lebih panjang (lebih baik)."
              : "Arti warna: lebih terang = umur harapan hidup lebih pendek; lebih gelap = lebih panjang (lebih baik)."}
        </p>
        {chunk.isPapuaDob && selectedYear <= 2023 && (
          <p className="text-[10.5px] text-[#92400E]">
            Catatan {selectedYear}: benchmark provinsi <strong>{chunk.provinceName}</strong> bernilai <strong>null</strong>. Poligon berwarna abu-abu (#CBD5E1) karena berisi data historis non-langsung (provinsi induk / dikelompokkan ulang BPS) — bukan pengukuran langsung provinsi DOB.
          </p>
        )}
      </div>
    </Card>
  );
}
