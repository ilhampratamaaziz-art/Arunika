"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { IndicatorId } from "@/types/data.types";
import type {
  NationalBenchmarkEntry,
  NationalObservationEntry,
  NationalProvinceEntry,
  NationalRankingEntry,
} from "@/lib/data/national-dataset";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { EChartsRenderer } from "@/components/charts/EChartsRenderer";
import { Alert, Badge, Card, SelectField } from "@/components/ui";
import type { LampungChartOption } from "@/lib/charts/echarts-core";

export interface NationalProvinceComparatorProps {
  readonly provinces: readonly NationalProvinceEntry[];
  readonly observations: readonly NationalObservationEntry[];
  readonly rankingsByIndicator: Readonly<Record<IndicatorId, readonly NationalRankingEntry[]>>;
  readonly benchmarksByIndicator: Readonly<Record<IndicatorId, NationalBenchmarkEntry | null>>;
}

const INDICATORS: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];

function buildFactualNarrative(
  obsA: NationalObservationEntry | undefined,
  obsB: NationalObservationEntry | undefined,
  indicatorId: IndicatorId
): string {
  const def = INDICATOR_DEFINITIONS[indicatorId];
  const unitShort = indicatorId === "kemiskinan" ? "pp" : "Tahun";
  if (!obsA || !obsB || obsA.value === null || obsB.value === null) {
    return `Perbandingan ${def.shortLabel} belum dapat dihitung karena salah satu nilai tidak tersedia.`;
  }
  const diff = Number((obsA.value - obsB.value).toFixed(6));
  const vA = formatIndicatorValue(obsA.value, indicatorId, obsA.raw_value_precision);
  const vB = formatIndicatorValue(obsB.value, indicatorId, obsB.raw_value_precision);
  if (Math.abs(diff) < 1e-9) {
    return `${obsA.province_name} (${vA}) dan ${obsB.province_name} (${vB}) mencatat nilai ${def.shortLabel} yang sama pada ${obsA.reference_period}.`;
  }
  const higher = diff > 0 ? obsA.province_name : obsB.province_name;
  const lower = diff > 0 ? obsB.province_name : obsA.province_name;
  return `Pada ${obsA.reference_period}, ${higher} lebih tinggi ${formatIndicatorNumeric(Math.abs(diff), indicatorId)} ${unitShort} daripada ${lower} (${obsA.province_name}: ${vA}; ${obsB.province_name}: ${vB}). Perbedaan ini bersifat deskriptif dan tidak menjelaskan faktor penyebab.`;
}

export function NationalProvinceComparator({
  provinces,
  observations,
  rankingsByIndicator,
  benchmarksByIndicator,
}: NationalProvinceComparatorProps) {
  const [codeA, setCodeA] = useState("18"); // Lampung
  const [codeB, setCodeB] = useState("31"); // DKI Jakarta
  const [codeC, setCodeC] = useState("97"); // Papua Pegunungan (optional 3rd slot)
  const [copiedUrl, setCopiedUrl] = useState(false);

  const validCodes = useMemo(
    () => new Set(provinces.map((p) => p.bps_code)),
    [provinces]
  );

  // Hydrate initial shareable comparison params (?a=&b=&c=) cleanly without clobbering URL on mount
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const rafId = window.requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      const pa = params.get("a");
      const pb = params.get("b");
      const pc = params.get("c");
      if (pa && validCodes.has(pa)) setCodeA(pa);
      if (pb && validCodes.has(pb)) setCodeB(pb);
      if (pc === "NONE" || (pc && validCodes.has(pc))) setCodeC(pc);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [validCodes]);

  const syncCompareUrl = (nextA: string, nextB: string, nextC: string) => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    params.set("a", nextA);
    params.set("b", nextB);
    if (nextC && nextC !== "NONE") {
      params.set("c", nextC);
    } else {
      params.delete("c");
    }
    const nextUrl = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  };

  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2400);
    } catch {
      setCopiedUrl(false);
    }
  };

  const obsLookup = useMemo(() => {
    const map = new Map<string, NationalObservationEntry>();
    for (const o of observations) {
      map.set(`${o.province_bps_code}||${o.indicator_id}`, o);
    }
    return map;
  }, [observations]);

  const rankLookup = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const ind of INDICATORS) {
      for (const r of rankingsByIndicator[ind]) {
        map.set(`${r.provinceBpsCode}||${ind}`, r.rank);
      }
    }
    return map;
  }, [rankingsByIndicator]);

  const provOptions = useMemo(
    () =>
      provinces.map((p) => ({
        value: p.bps_code,
        label: `${p.name} (BPS ${p.bps_code})`,
      })),
    [provinces]
  );

  const selectedCodes = useMemo(() => {
    const arr = [codeA, codeB];
    if (codeC && codeC !== "NONE") arr.push(codeC);
    return arr;
  }, [codeA, codeB, codeC]);

  const provinceMap = useMemo(
    () => new Map(provinces.map((p) => [p.bps_code, p])),
    [provinces]
  );

  const buildSingleIndicatorChart = (indId: IndicatorId): LampungChartOption => {
    const def = INDICATOR_DEFINITIONS[indId];
    const bench = benchmarksByIndicator[indId];
    const unitSuffix = indId === "kemiskinan" ? "%" : " thn";
    const items: { label: string; value: number | null; color: string }[] = [];

    const palette = ["#12345A", "#1976D2", "#0F766E"];
    selectedCodes.forEach((code, idx) => {
      const p = provinceMap.get(code);
      const o = obsLookup.get(`${code}||${indId}`);
      items.push({
        label: p?.name ?? code,
        value: o?.value ?? null,
        color: palette[idx] ?? "#1976D2",
      });
    });
    if (bench?.value !== null && bench?.value !== undefined) {
      items.push({
        label: "Indonesia (BPS)",
        value: bench.value,
        color: "#D9A82E",
      });
    }

    // Reverse so top bar matches Provinsi A -> B -> C -> Indonesia (BPS) reading order
    const ordered = [...items].reverse();

    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#12345A",
        borderColor: "#12345A",
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { name?: string; value?: unknown } | undefined;
          if (!first) return "";
          const rawVal = typeof first.value === "number" ? first.value : null;
          const formatted =
            rawVal !== null
              ? formatIndicatorValue(rawVal, indId)
              : "Tidak tersedia";
          return `<strong>${first.name ?? ""}</strong><br/>${def.shortLabel}: ${formatted}`;
        },
      },
      grid: { top: 14, right: 64, bottom: 28, left: 10, containLabel: true },
      xAxis: {
        type: "value",
        axisLabel: { color: "#516278", fontSize: 11 },
        splitLine: { lineStyle: { color: "#E2EAF4" } },
      },
      yAxis: {
        type: "category",
        data: ordered.map((item) => item.label),
        axisLine: { lineStyle: { color: "#CBD7E6" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#12345A",
          fontSize: 11.5,
          fontWeight: 600,
          interval: 0,
        },
      },
      series: [
        {
          name: def.shortLabel,
          type: "bar",
          barMaxWidth: 26,
          data: ordered.map((item) => ({
            value: item.value,
            itemStyle: { color: item.color, borderRadius: [0, 5, 5, 0] },
          })),
          label: {
            show: true,
            position: "right",
            color: "#12345A",
            fontSize: 11,
            fontWeight: "bold",
            formatter: (params) =>
              typeof params.value === "number"
                ? `${formatIndicatorNumeric(params.value, indId)}${unitSuffix}`
                : "N/A",
          },
        },
      ],
    };
  };

  const handleSwap = () => {
    setCodeA(codeB);
    setCodeB(codeA);
    syncCompareUrl(codeB, codeA, codeC);
  };

  const handleReset = () => {
    setCodeA("18");
    setCodeB("31");
    setCodeC("97");
    syncCompareUrl("18", "31", "97");
  };

  const hasDuplicateSelection =
    codeA === codeB || (codeC !== "NONE" && (codeC === codeA || codeC === codeB));

  return (
    <div className="flex flex-col gap-6">
      <Card className="p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <SelectField
              label="Provinsi A"
              value={codeA}
              onChange={(e) => {
                setCodeA(e.target.value);
                syncCompareUrl(e.target.value, codeB, codeC);
              }}
              options={provOptions}
            />
          </div>
          <div className="md:col-span-3">
            <SelectField
              label="Provinsi B"
              value={codeB}
              onChange={(e) => {
                setCodeB(e.target.value);
                syncCompareUrl(codeA, e.target.value, codeC);
              }}
              options={provOptions}
            />
          </div>
          <div className="md:col-span-3">
            <SelectField
              label="Provinsi C (Opsional)"
              value={codeC}
              onChange={(e) => {
                setCodeC(e.target.value);
                syncCompareUrl(codeA, codeB, e.target.value);
              }}
              options={[{ value: "NONE", label: "— Tidak dipilih —" }, ...provOptions]}
            />
          </div>
          <div className="flex flex-wrap gap-2 md:col-span-3">
            <button
              type="button"
              onClick={handleSwap}
              className="li-pressable inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border border-li-border bg-white px-3 text-xs font-semibold text-li-navy hover:bg-li-soft-blue"
            >
              Tukar A/B
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="li-pressable inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border border-li-border bg-li-canvas px-3 text-xs font-semibold text-li-navy hover:bg-li-surface-muted"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              aria-live="polite"
              className="li-pressable inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-li-info-border bg-li-soft-blue px-3 text-xs font-semibold text-li-navy hover:bg-li-info-border/40"
            >
              {copiedUrl ? "Tautan Tersalin!" : "Salin Tautan Perbandingan"}
            </button>
          </div>
        </div>
        {hasDuplicateSelection && (
          <div className="mt-4">
            <Alert variant="warning" title="Provinsi duplikat dipilih">
              Pilih provinsi yang berbeda untuk perbandingan antarwilayah yang bermakna.
            </Alert>
          </div>
        )}
      </Card>

      {/* Side-by-side Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-170 border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-li-divider bg-li-canvas text-xs font-semibold uppercase tracking-wide text-li-secondary">
                <th scope="col" className="px-4 py-3">Indikator &amp; Periode</th>
                {selectedCodes.map((code) => {
                  const p = provinceMap.get(code);
                  return (
                    <th key={code} scope="col" className="px-4 py-3 text-right">
                      <Link
                        href={`/provinsi/${code}/`}
                        prefetch={false}
                        className="underline decoration-dotted underline-offset-2 hover:text-li-navy"
                      >
                        {p?.name ?? code}
                      </Link>
                    </th>
                  );
                })}
                <th scope="col" className="px-4 py-3 text-right">Selisih (A − B)</th>
                <th scope="col" className="px-4 py-3 text-right">Indonesia (BPS)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-li-border-soft">
              {INDICATORS.map((indId) => {
                const def = INDICATOR_DEFINITIONS[indId];
                const bench = benchmarksByIndicator[indId];
                const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
                const obsA = obsLookup.get(`${codeA}||${indId}`);
                const obsB = obsLookup.get(`${codeB}||${indId}`);
                const diff =
                  obsA?.value !== null &&
                  obsA?.value !== undefined &&
                  obsB?.value !== null &&
                  obsB?.value !== undefined
                    ? Number((obsA.value - obsB.value).toFixed(6))
                    : null;

                return (
                  <tr key={indId} className="align-top">
                    <td className="px-4 py-4">
                      <p className="font-semibold text-li-navy">{def.shortLabel}</p>
                      <p className="mt-0.5 text-xs text-li-secondary">
                        {bench?.reference_period ?? "2025"} · {def.displayUnit}
                      </p>
                    </td>
                    {selectedCodes.map((code) => {
                      const obs = obsLookup.get(`${code}||${indId}`);
                      const rank = rankLookup.get(`${code}||${indId}`);
                      return (
                        <td key={code} className="px-4 py-4 text-right">
                          <p className="font-mono text-sm font-bold text-li-navy tabular-nums">
                            {obs?.value !== null && obs?.value !== undefined
                              ? formatIndicatorValue(obs.value, indId, obs.raw_value_precision)
                              : "Tidak tersedia"}
                          </p>
                          <p className="mt-1 text-xs text-li-secondary">
                            {rank !== null && rank !== undefined ? `Peringkat #${rank}/38` : "—"}
                          </p>
                        </td>
                      );
                    })}
                    <td className="px-4 py-4 text-right font-mono text-sm font-semibold text-li-blue-text tabular-nums">
                      {diff !== null
                        ? `${diff > 0 ? "+" : diff < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(diff), indId)} ${unitShort}`
                        : "Tidak tersedia"}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-sm text-li-secondary tabular-nums">
                      {formatIndicatorValue(bench?.value ?? null, indId, bench?.raw_value_precision)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Three Indicator Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {INDICATORS.map((indId) => {
          const def = INDICATOR_DEFINITIONS[indId];
          const bench = benchmarksByIndicator[indId];
          return (
            <Card key={indId} className="p-4 sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="font-heading text-base font-bold text-li-navy">
                  {def.shortLabel}
                </h2>
                <Badge variant="neutral">{bench?.reference_period ?? "2025"}</Badge>
              </div>
              <EChartsRenderer
                option={buildSingleIndicatorChart(indId)}
                ariaLabel={`Grafik perbandingan ${def.officialName}`}
                height={260}
              />
            </Card>
          );
        })}
      </div>

      {/* Deterministic Non-Causal Interpretations */}
      <Card className="p-5 sm:p-6">
        <h2 className="font-heading text-lg font-bold text-li-navy">
          Interpretasi Deskriptif (Provinsi A vs Provinsi B)
        </h2>
        <p className="mt-1 text-xs text-li-secondary">
          Dihasilkan secara deterministik dari angka terverifikasi BPS 2025 tanpa klaim kausalitas atau rekomendasi kebijakan spekulatif.
        </p>
        <ul className="mt-4 flex flex-col gap-3">
          {INDICATORS.map((indId) => (
            <li
              key={indId}
              className="rounded-xl border border-li-border bg-li-canvas p-4 text-sm leading-relaxed text-li-text"
            >
              <strong className="font-heading text-li-navy">
                {INDICATOR_DEFINITIONS[indId].shortLabel}:{" "}
              </strong>
              {buildFactualNarrative(
                obsLookup.get(`${codeA}||${indId}`),
                obsLookup.get(`${codeB}||${indId}`),
                indId
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
