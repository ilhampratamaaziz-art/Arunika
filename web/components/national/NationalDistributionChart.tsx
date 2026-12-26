"use client";

import { useMemo, useState } from "react";
import type { IndicatorId } from "@/types/data.types";
import type {
  NationalBenchmarkEntry,
  RegionalDistributionRow,
} from "@/lib/data/national-dataset";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric } from "@/lib/data/formatters";
import { EChartsRenderer } from "@/components/charts/EChartsRenderer";
import { Card, Tabs } from "@/components/ui";
import type { LampungChartOption } from "@/lib/charts/echarts-core";

export interface NationalDistributionChartProps {
  readonly distributionsByIndicator: Readonly<
    Record<IndicatorId, readonly RegionalDistributionRow[]>
  >;
  readonly benchmarksByIndicator: Readonly<
    Record<IndicatorId, NationalBenchmarkEntry | null>
  >;
}

const INDICATOR_TABS = [
  { id: "kemiskinan", label: "Kemiskinan (%)" },
  { id: "rls", label: "RLS (Tahun)" },
  { id: "uhh", label: "UHH (Tahun)" },
] as const;

export function NationalDistributionChart({
  distributionsByIndicator,
  benchmarksByIndicator,
}: NationalDistributionChartProps) {
  const [indicatorId, setIndicatorId] = useState<IndicatorId>("kemiskinan");
  const rows = distributionsByIndicator[indicatorId];
  const bench = benchmarksByIndicator[indicatorId];
  const def = INDICATOR_DEFINITIONS[indicatorId];

  const option = useMemo<LampungChartOption>(() => {
    const sorted = [...rows].sort((a, b) => (b.simpleMean ?? 0) - (a.simpleMean ?? 0));
    const barColor =
      indicatorId === "kemiskinan"
        ? "#1976D2"
        : indicatorId === "rls"
          ? "#0F766E"
          : "#D9A82E";
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#12345A",
        textStyle: { color: "#FFFFFF", fontSize: 12 },
      },
      grid: { top: 32, right: 44, bottom: 32, left: 156 },
      xAxis: {
        type: "value",
        name: def.displayUnit,
        axisLabel: { color: "#516278", fontSize: 11 },
        splitLine: { lineStyle: { color: "#E9EFF7" } },
      },
      yAxis: {
        type: "category",
        data: sorted.map((r) => `${r.islandGroup} (${r.provinceCount})`),
        axisLabel: { color: "#1B2F4A", fontSize: 11 },
      },
      series: [
        {
          name: "Rata-rata Sederhana",
          type: "bar",
          barMaxWidth: 22,
          data: sorted.map((r) => r.simpleMean),
          itemStyle: { color: barColor, borderRadius: [0, 5, 5, 0] },
          label: {
            show: true,
            position: "right",
            fontSize: 11,
            color: "#1B2F4A",
            formatter: (params) =>
              typeof params.value === "number"
                ? formatIndicatorNumeric(params.value, indicatorId)
                : "N/A",
          },
          ...(bench?.value !== null && bench?.value !== undefined
            ? {
                markLine: {
                  symbol: ["none", "none"],
                  silent: true,
                  lineStyle: { color: "#12345A", type: "dashed", width: 2 },
                  label: {
                    color: "#12345A",
                    fontSize: 11,
                    fontWeight: "bold",
                    formatter: `Indonesia: ${formatIndicatorNumeric(bench.value, indicatorId, bench.raw_value_precision)}`,
                  },
                  data: [{ xAxis: bench.value }],
                },
              }
            : {}),
        },
      ],
    };
  }, [rows, bench, def, indicatorId]);

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-heading text-lg font-bold text-li-navy">
            Distribusi Antar Kelompok Pulau (2025)
          </h2>
          <p className="text-xs text-li-secondary">
            Rata-rata aritmetika sederhana provinsi per kelompok pulau (bukan rata-rata berbobot penduduk). Garis emas = angka resmi BPS Indonesia.
          </p>
        </div>
        <Tabs
          items={INDICATOR_TABS.map((t) => ({ id: t.id, label: t.label }))}
          activeTabId={indicatorId}
          onTabChange={(id) => setIndicatorId(id as IndicatorId)}
          ariaLabel="Pilih indikator distribusi wilayah"
          renderPanel={() => null}
        />
      </div>
      <EChartsRenderer
        option={option}
        ariaLabel={`Grafik distribusi ${def.officialName} menurut kelompok pulau`}
        height={320}
      />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-li-divider text-li-secondary">
              <th scope="col" className="py-2 pr-3 font-semibold">Kelompok Pulau</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Provinsi</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Min</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Maks</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Rentang</th>
              <th scope="col" className="py-2 pl-3 text-right font-semibold">Rata-rata Sederhana</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-li-border-soft font-mono tabular-nums">
            {rows.map((r) => (
              <tr key={r.islandGroup}>
                <td className="py-2 pr-3 font-sans font-semibold text-li-navy">{r.islandGroup}</td>
                <td className="px-3 py-2 text-right text-li-secondary">{r.validCount}/{r.provinceCount}</td>
                <td className="px-3 py-2 text-right text-li-text">{formatIndicatorNumeric(r.min, indicatorId)}</td>
                <td className="px-3 py-2 text-right text-li-text">{formatIndicatorNumeric(r.max, indicatorId)}</td>
                <td className="px-3 py-2 text-right text-li-secondary">{formatIndicatorNumeric(r.range, indicatorId)}</td>
                <td className="py-2 pl-3 text-right font-bold text-li-navy">{formatIndicatorNumeric(r.simpleMean, indicatorId)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
