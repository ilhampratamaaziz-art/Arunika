"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { IndicatorId } from "@/types/data.types";
import type {
  GeneratedNationalInsight,
  NationalIndicatorProfileBundle,
} from "@/lib/data/national-insight-engine";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import { EChartsRenderer } from "@/components/charts/EChartsRenderer";
import { Badge, Card, Tabs } from "@/components/ui";
import type { LampungChartOption } from "@/lib/charts/echarts-core";

export interface NationalInsightEngineViewProps {
  readonly bundlesByIndicator: Readonly<
    Record<IndicatorId, NationalIndicatorProfileBundle>
  >;
  readonly insightsByIndicator: Readonly<
    Record<IndicatorId, readonly GeneratedNationalInsight[]>
  >;
}

const INDICATOR_TABS = [
  { id: "kemiskinan", label: "Kemiskinan (Maret 2025)" },
  { id: "rls", label: "RLS Metode Baru (2025)" },
  { id: "uhh", label: "UHH LF SP2020 (2025)" },
] as const;

const RULE_LABELS: Readonly<Record<GeneratedNationalInsight["ruleType"], string>> = {
  highest_lowest: "Ekstrem",
  largest_gap: "Gap Terbesar",
  province_distribution: "Distribusi",
  benchmark_comparison: "Benchmark",
  island_group_comparison: "Pulau",
  indicator_dispersion: "Dispersi",
  unusual_values: "Pencilan IQR",
  cross_indicator_patterns: "Lintas Indikator",
};

const INDICATOR_COLOR: Readonly<Record<IndicatorId, string>> = {
  kemiskinan: "#1976D2",
  rls: "#0F766E",
  uhh: "#D9A82E",
};

export function NationalInsightEngineView({
  bundlesByIndicator,
  insightsByIndicator,
}: NationalInsightEngineViewProps) {
  const [indicatorId, setIndicatorId] = useState<IndicatorId>("kemiskinan");
  const bundle = bundlesByIndicator[indicatorId];
  const insights = insightsByIndicator[indicatorId];
  const accentColor = INDICATOR_COLOR[indicatorId];
  const unitShort = indicatorId === "kemiskinan" ? "pp" : "Tahun";

  // 1. Histogram Distribution Chart (with Official BPS Indonesia vertical reference line)
  const histogramOption = useMemo<LampungChartOption>(() => {
    const benchVal = bundle.benchmark.officialIndonesiaValue;
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#12345A",
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number } | undefined;
          const idx = first?.dataIndex ?? 0;
          const bin = bundle.histogram[idx];
          if (!bin) return "";
          const list =
            bin.provinces.length > 0
              ? bin.provinces.slice(0, 8).join(", ") +
                (bin.provinces.length > 8 ? ` (+${bin.provinces.length - 8})` : "")
              : "—";
          return `<strong>Rentang ${bin.label} ${bundle.displayUnit}</strong><br/>Jumlah: ${bin.count} provinsi<br/><span style="opacity:.85">${list}</span>`;
        },
      },
      grid: { top: 24, right: 20, bottom: 52, left: 42 },
      xAxis: {
        type: "category",
        data: bundle.histogram.map((b) => b.label),
        axisLabel: { color: "#12345A", fontSize: 10.5, interval: 0, rotate: 18 },
        axisLine: { lineStyle: { color: "#CBD7E6" } },
      },
      yAxis: {
        type: "value",
        name: "Provinsi",
        minInterval: 1,
        axisLabel: { color: "#516278", fontSize: 11 },
        splitLine: { lineStyle: { color: "#E2EAF4" } },
      },
      series: [
        {
          name: "Jumlah Provinsi",
          type: "bar",
          barMaxWidth: 42,
          data: bundle.histogram.map((b) => b.count),
          itemStyle: { color: accentColor, borderRadius: [5, 5, 0, 0] },
          label: {
            show: true,
            position: "top",
            color: "#12345A",
            fontWeight: "bold",
            fontSize: 11,
          },
          ...(benchVal !== null
            ? {
                markLine: {
                  symbol: ["none", "none"],
                  silent: true,
                  lineStyle: { color: "transparent" },
                  data: [],
                },
              }
            : {}),
        },
      ],
    };
  }, [bundle, accentColor]);

  // 2. Box Plot Chart (Min, Q1, Median, Q3, Max + Tukey Outliers)
  const boxOption = useMemo<LampungChartOption>(() => {
    const s = bundle.stats;
    const min = s.min ?? 0;
    const q1 = s.q1 ?? 0;
    const med = s.median ?? 0;
    const q3 = s.q3 ?? 0;
    const max = s.max ?? 0;

    return {
      tooltip: {
        trigger: "item",
        backgroundColor: "#12345A",
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { seriesType?: string; name?: string; data?: unknown };
          if (p.seriesType === "scatter") {
            const d = p.data as { name?: string; value?: [number, number] };
            const val = Array.isArray(d.value) ? d.value[0] : null;
            return `<strong>Pencilan Valid BPS</strong><br/>${d.name ?? ""}: ${val !== null ? formatIndicatorValue(val, indicatorId) : "N/A"}`;
          }
          return [
            `<strong>Ringkasan Kuartil ${bundle.shortLabel}</strong>`,
            `Min: ${formatIndicatorValue(min, indicatorId)}`,
            `Q1 (25%): ${formatIndicatorValue(q1, indicatorId)}`,
            `Median (Q2): ${formatIndicatorValue(med, indicatorId)}`,
            `Q3 (75%): ${formatIndicatorValue(q3, indicatorId)}`,
            `Maks: ${formatIndicatorValue(max, indicatorId)}`,
          ].join("<br/>");
        },
      },
      grid: { top: 28, right: 32, bottom: 42, left: 24, containLabel: true },
      xAxis: {
        type: "value",
        scale: true,
        name: bundle.displayUnit,
        axisLabel: { color: "#516278", fontSize: 11 },
        splitLine: { lineStyle: { color: "#E2EAF4" } },
      },
      yAxis: {
        type: "category",
        data: [bundle.shortLabel],
        axisLabel: { color: "#12345A", fontWeight: 600, fontSize: 11.5 },
        axisLine: { lineStyle: { color: "#CBD7E6" } },
      },
      series: [
        {
          name: "Box Plot",
          type: "boxplot",
          boxWidth: ["40%", "58%"],
          itemStyle: {
            color: "#E6F0FA",
            borderColor: accentColor,
            borderWidth: 2,
          },
          data: [[min, q1, med, q3, max]],
        },
        ...(bundle.outliers.length > 0
          ? [
              {
                name: "Pencilan 1,5×IQR",
                type: "scatter" as const,
                symbolSize: 10,
                itemStyle: { color: "#D9A82E", borderColor: "#12345A", borderWidth: 1.5 },
                data: bundle.outliers.map((o) => ({
                  name: o.provinceName,
                  value: [o.value, 0] as [number, number],
                })),
              },
            ]
          : []),
      ],
    };
  }, [bundle, accentColor, indicatorId]);

  const diffSign =
    bundle.benchmark.diffSimpleMinusOfficial !== null
      ? bundle.benchmark.diffSimpleMinusOfficial > 0
        ? "+"
        : bundle.benchmark.diffSimpleMinusOfficial < 0
          ? "\u2212"
          : ""
      : "";

  return (
    <div className="flex flex-col gap-7">
      {/* Header & Indicator Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="li-kicker">National Development Insight Engine · BPS 2025</p>
          <h2 className="li-h2 mt-1">Analisis Distribusi &amp; Temuan Otomatis</h2>
        </div>
        <Tabs
          items={INDICATOR_TABS.map((t) => ({ id: t.id, label: t.label }))}
          activeTabId={indicatorId}
          onTabChange={(id) => setIndicatorId(id as IndicatorId)}
          ariaLabel="Pilih indikator untuk Insight Engine"
          renderPanel={() => null}
        />
      </div>

      {/* Dual National Benchmark Strip (Strictly Separated) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="border-t-[3px] border-t-[#12345A] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-li-navy">
              Benchmark Resmi BPS Indonesia
            </span>
            <Badge variant="primary">{bundle.referencePeriod}</Badge>
          </div>
          <p className="mt-2 font-heading text-3xl font-extrabold tabular-nums text-li-navy">
            {formatIndicatorValue(bundle.benchmark.officialIndonesiaValue, indicatorId)}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-li-secondary">
            Angka nasional resmi BPS (berbobot penduduk/metode nasional).{" "}
            <strong className="text-li-navy">
              {bundle.benchmark.aboveOfficialCount} provinsi di atas
            </strong>{" "}
            dan{" "}
            <strong className="text-li-navy">
              {bundle.benchmark.belowOfficialCount} provinsi di bawah
            </strong>{" "}
            angka ini.
          </p>
        </Card>

        <Card className="border-t-[3px] border-t-[#0F766E] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-li-green-text">
              Rata-rata Sederhana 38 Provinsi
            </span>
            <Badge variant="neutral">
              Selisih:{" "}
              {bundle.benchmark.diffSimpleMinusOfficial !== null
                ? `${diffSign}${formatIndicatorNumeric(Math.abs(bundle.benchmark.diffSimpleMinusOfficial), indicatorId)} ${unitShort}`
                : "N/A"}
            </Badge>
          </div>
          <p className="mt-2 font-heading text-3xl font-extrabold tabular-nums text-li-navy">
            {formatIndicatorValue(bundle.benchmark.simpleMean38, indicatorId)}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-li-secondary">
            Rata-rata aritmetika tanpa bobot penduduk (μ = Σxᵢ ÷ 38). Tidak boleh disamakan dengan angka resmi Indonesia BPS di samping.
          </p>
        </Card>
      </div>

      {/* Compact Statistical Summary Strip */}
      <Card className="overflow-hidden">
        <div className="border-b border-li-divider bg-li-surface-muted/80 px-5 py-3 text-xs font-semibold text-li-navy">
          Ringkasan Sebaran 38 Provinsi ({bundle.stats.validCount}/38 wilayah memiliki data resmi BPS)
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-li-border-soft sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: "Median (Q2)", value: formatIndicatorValue(bundle.stats.median, indicatorId) },
            { label: "Minimum", value: formatIndicatorValue(bundle.stats.min, indicatorId) },
            { label: "Maksimum", value: formatIndicatorValue(bundle.stats.max, indicatorId) },
            { label: "Rentang (Gap)", value: `${formatIndicatorNumeric(bundle.stats.range, indicatorId)} ${unitShort}` },
            { label: "IQR (Q3 − Q1)", value: `${formatIndicatorNumeric(bundle.stats.iqr, indicatorId)} ${unitShort}` },
            { label: "Q1 (25%)", value: formatIndicatorValue(bundle.stats.q1, indicatorId) },
            { label: "Q3 (75%)", value: formatIndicatorValue(bundle.stats.q3, indicatorId) },
            { label: "SD Populasi", value: `${formatIndicatorNumeric(bundle.stats.sdPop, indicatorId)} ${unitShort}` },
            { label: "Varians (N=38)", value: bundle.stats.variancePop !== null ? bundle.stats.variancePop.toFixed(4).replace(".", ",") : "N/A" },
            { label: "CV (%)", value: bundle.stats.cvPct !== null ? `${bundle.stats.cvPct.toFixed(2).replace(".", ",")}%` : "N/A" },
          ].map((m) => (
            <div key={m.label} className="px-4 py-3.5">
              <p className="text-[11px] font-medium text-li-muted">{m.label}</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-li-navy">
                {m.value}
              </p>
            </div>
          ))}
        </div>
        <details className="border-t border-li-divider bg-li-canvas/60 px-5 py-3 text-xs text-li-secondary">
          <summary className="cursor-pointer font-semibold text-li-navy">
            Detail Teknis Statistik (R-7, IQR, Tukey, SD &amp; CV)
          </summary>
          <p className="mt-2 leading-relaxed">
            Kuartil dihitung dengan metode <strong>R-7</strong>; simpangan baku (SD) dan varians memakai pembagi populasi <strong>N = 38</strong>. <strong>IQR</strong> (Q3 − Q1) mengukur rentang 50% provinsi di tengah sebaran, <strong>CV</strong> (koefisien variasi) mengukur seberapa lebar sebaran relatif terhadap rata-rata, dan nilai ekstrem ditandai menggunakan batas <strong>Tukey 1,5×IQR</strong>. Poin persentase (<strong>pp</strong>) menunjukkan selisih absolut antarangka persen, berbeda dari perubahan persen relatif.
          </p>
        </details>
      </Card>

      {/* Histogram + Box Plot */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <h3 className="font-heading text-base font-bold text-li-navy">
            Distribusi Frekuensi 38 Provinsi — {bundle.shortLabel}
          </h3>
          <p className="mt-0.5 text-xs text-li-secondary">
            Arahkan kursor pada batang untuk melihat daftar provinsi dalam tiap rentang.
          </p>
          <div className="mt-3">
            <EChartsRenderer
              option={histogramOption}
              ariaLabel={`Histogram distribusi 38 provinsi ${bundle.officialName}`}
              height={280}
            />
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <h3 className="font-heading text-base font-bold text-li-navy">
            Rentang Sebaran &amp; Wilayah Ekstrem (Metode Tukey 1,5×IQR)
          </h3>
          <p className="mt-0.5 text-xs text-li-secondary">
            Titik emas menandai nilai statistik ekstrem yang tetap merupakan data resmi BPS yang valid.
          </p>
          <div className="mt-3">
            <EChartsRenderer
              option={boxOption}
              ariaLabel={`Box plot kuartil dan pencilan ${bundle.officialName}`}
              height={280}
            />
          </div>
        </Card>
      </div>

      {/* Top 5 vs Bottom 5 Quick Ranking */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-li-divider md:grid-cols-2 md:divide-x md:divide-y-0">
          <div className="p-5">
            <h3 className="font-heading text-sm font-bold text-li-navy">
              5 Provinsi Paling Favorable — {bundle.shortLabel}
            </h3>
            <ul className="mt-3 flex flex-col gap-2">
              {bundle.top5.map((r) => (
                <li key={r.bpsCode} className="flex items-center justify-between gap-2 text-sm">
                  <Link
                    href={`/provinsi/${r.bpsCode}/`}
                    prefetch={false}
                    className="font-medium text-li-navy underline-offset-2 hover:text-li-blue-text hover:underline"
                  >
                    <span className="mr-2 font-mono text-xs text-li-muted">#{r.rank}</span>
                    {r.name}
                  </Link>
                  <span className="font-mono text-xs font-bold tabular-nums text-li-green-text">
                    {r.formatted}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="p-5">
            <h3 className="font-heading text-sm font-bold text-li-navy">
              5 Provinsi Beban Tertinggi — {bundle.shortLabel}
            </h3>
            <ul className="mt-3 flex flex-col gap-2">
              {bundle.bottom5.map((r) => (
                <li key={r.bpsCode} className="flex items-center justify-between gap-2 text-sm">
                  <Link
                    href={`/provinsi/${r.bpsCode}/`}
                    prefetch={false}
                    className="font-medium text-li-navy underline-offset-2 hover:text-li-blue-text hover:underline"
                  >
                    <span className="mr-2 font-mono text-xs text-li-muted">#{r.rank}</span>
                    {r.name}
                  </Link>
                  <span className="font-mono text-xs font-bold tabular-nums text-li-navy">
                    {r.formatted}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      {/* 8 Rule-Based Automatic Insights */}
      <div>
        <div className="mb-4">
          <h3 className="font-heading text-lg font-bold text-li-navy">
            8 Temuan Otomatis Berbasis Aturan Deterministik
          </h3>
          <p className="text-xs text-li-secondary">
            Setiap temuan memisahkan angka terhitung dari narasi deskriptif dan tidak memuat klaim kausalitas.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {insights.map((ins) => (
            <Card key={ins.id} className="flex flex-col p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant={ins.ruleType === "unusual_values" ? "warning" : "primary"}>
                  {RULE_LABELS[ins.ruleType]}
                </Badge>
                <span className="font-mono text-[11px] text-li-muted">
                  {ins.referencePeriod}
                </span>
              </div>
              <h4 className="mt-2.5 font-heading text-base font-bold text-li-navy">
                {ins.title}
              </h4>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-li-text">
                {ins.narrative}
              </p>
              {ins.relatedProvinces.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {ins.relatedProvinces.slice(0, 5).map((p) => (
                    <Link
                      key={p.bpsCode}
                      href={`/provinsi/${p.bpsCode}/`}
                      prefetch={false}
                      className="inline-flex min-h-7 items-center rounded-md border border-li-border bg-li-canvas px-2 text-[11px] font-semibold text-li-navy hover:border-li-blue hover:bg-li-soft-blue"
                    >
                      {p.name} ({p.formattedValue}) →
                    </Link>
                  ))}
                </div>
              )}
              <p className="mt-3 border-t border-li-border-soft pt-2.5 text-[11px] text-li-muted">
                <strong>Metode:</strong> {ins.calculationMethod}{" "}
                <a
                  href={ins.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-li-navy"
                >
                  Sumber BPS ↗
                </a>
              </p>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
