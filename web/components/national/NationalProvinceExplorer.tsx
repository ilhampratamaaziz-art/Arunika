"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { IndicatorId } from "@/types/data.types";
import type {
  NationalBenchmarkEntry,
  NationalRankingEntry,
} from "@/lib/data/national-dataset";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { EChartsRenderer } from "@/components/charts/EChartsRenderer";
import { Badge, Card, EmptyState, SearchField, SelectField, Tabs } from "@/components/ui";
import type { LampungChartOption } from "@/lib/charts/echarts-core";

export interface NationalProvinceExplorerProps {
  readonly rankingsByIndicator: Readonly<Record<IndicatorId, readonly NationalRankingEntry[]>>;
  readonly benchmarksByIndicator: Readonly<Record<IndicatorId, NationalBenchmarkEntry | null>>;
  readonly islandGroups: readonly string[];
  readonly simpleMeansByIndicator: Readonly<Record<IndicatorId, number | null>>;
}

const INDICATOR_TABS = [
  { id: "kemiskinan", label: "Kemiskinan (Maret 2025)" },
  { id: "rls", label: "RLS Metode Baru (2025)" },
  { id: "uhh", label: "UHH LF SP2020 (2025)" },
] as const;

const INDICATOR_COLOR: Readonly<Record<IndicatorId, string>> = {
  kemiskinan: "#1976D2",
  rls: "#0F766E",
  uhh: "#D9A82E",
};

export function NationalProvinceExplorer({
  rankingsByIndicator,
  benchmarksByIndicator,
  islandGroups,
  simpleMeansByIndicator,
}: NationalProvinceExplorerProps) {
  const [indicatorId, setIndicatorId] = useState<IndicatorId>("kemiskinan");
  const [searchQuery, setSearchQuery] = useState("");
  const [islandFilter, setIslandFilter] = useState("ALL");
  const [sortMode, setSortMode] = useState<"best" | "worst" | "name">("best");

  const def = INDICATOR_DEFINITIONS[indicatorId];
  const benchmark = benchmarksByIndicator[indicatorId];
  const simpleMean = simpleMeansByIndicator[indicatorId];
  const unitShort = indicatorId === "kemiskinan" ? "pp" : "Tahun";

  const filteredRows = useMemo(() => {
    const base = rankingsByIndicator[indicatorId];
    const q = searchQuery.trim().toLowerCase();

    const matched = base.filter((row) => {
      if (islandFilter !== "ALL" && row.islandGroup !== islandFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.provinceName.toLowerCase().includes(q) ||
        row.provinceBpsCode.includes(q) ||
        row.islandGroup.toLowerCase().includes(q)
      );
    });

    const sorted = [...matched];
    if (sortMode === "name") {
      sorted.sort((a, b) => a.provinceName.localeCompare(b.provinceName, "id-ID"));
    } else if (sortMode === "worst") {
      sorted.sort((a, b) => {
        if (a.rank === null && b.rank === null) return 0;
        if (a.rank === null) return 1;
        if (b.rank === null) return -1;
        return b.rank - a.rank || a.provinceBpsCode.localeCompare(b.provinceBpsCode);
      });
    } else {
      sorted.sort((a, b) => {
        if (a.rank === null && b.rank === null) return 0;
        if (a.rank === null) return 1;
        if (b.rank === null) return -1;
        return a.rank - b.rank || a.provinceBpsCode.localeCompare(b.provinceBpsCode);
      });
    }
    return sorted;
  }, [rankingsByIndicator, indicatorId, searchQuery, islandFilter, sortMode]);

  const chartOption = useMemo<LampungChartOption>(() => {
    const valid = filteredRows.filter((r) => r.value !== null).slice(0, 15);
    const reversed = [...valid].reverse();
    const benchVal = benchmark?.value ?? null;

    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#0B2D5B",
        borderColor: "#0B2D5B",
        textStyle: { color: "#FFFFFF", fontSize: 12 },
      },
      grid: { top: 28, right: 56, bottom: 28, left: 158, containLabel: false },
      xAxis: {
        type: "value",
        name: def.displayUnit,
        nameLocation: "end",
        axisLabel: { color: "#4C6078", fontSize: 11 },
        splitLine: { lineStyle: { color: "#E6ECF5" } },
      },
      yAxis: {
        type: "category",
        data: reversed.map((r) => r.provinceName),
        axisLabel: { color: "#142744", fontSize: 11, width: 145, overflow: "truncate" },
        axisLine: { lineStyle: { color: "#DCE3EE" } },
      },
      series: [
        {
          name: def.shortLabel,
          type: "bar",
          data: reversed.map((r) => r.value),
          barMaxWidth: 18,
          itemStyle: {
            color: INDICATOR_COLOR[indicatorId],
            borderRadius: [0, 4, 4, 0],
          },
          label: {
            show: true,
            position: "right",
            color: "#142744",
            fontSize: 11,
            formatter: (params) => {
              const v = typeof params.value === "number" ? params.value : null;
              return v !== null
                ? formatIndicatorNumeric(v, indicatorId)
                : "N/A";
            },
          },
          ...(benchVal !== null
            ? {
                markLine: {
                  symbol: ["none", "none"],
                  silent: true,
                  lineStyle: { color: "#D69A37", type: "dashed", width: 2 },
                  label: {
                    color: "#7A4E08",
                    fontSize: 11,
                    fontWeight: "bold",
                    formatter: `Indonesia: ${formatIndicatorNumeric(benchVal, indicatorId, benchmark?.raw_value_precision)}`,
                  },
                  data: [{ xAxis: benchVal }],
                },
              }
            : {}),
        },
      ],
    };
  }, [filteredRows, benchmark, def, indicatorId]);

  const handleReset = () => {
    setSearchQuery("");
    setIslandFilter("ALL");
    setSortMode("best");
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Indicator Tabs */}
      <Tabs
        items={INDICATOR_TABS.map((t) => ({ id: t.id, label: t.label }))}
        activeTabId={indicatorId}
        onTabChange={(id) => setIndicatorId(id as IndicatorId)}
        ariaLabel="Pilih indikator nasional 2025"
        renderPanel={() => null}
      />

      {/* Official Benchmark Summary Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-li-muted">
            Referensi Resmi BPS Indonesia
          </p>
          <p className="mt-2 font-heading text-2xl font-extrabold tabular-nums text-li-navy">
            {formatIndicatorValue(benchmark?.value ?? null, indicatorId, benchmark?.raw_value_precision)}
          </p>
          <p className="mt-1 text-xs text-li-secondary">
            Periode {benchmark?.reference_period ?? "2025"} · angka nasional resmi (berbobot)
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-li-muted">
            Rata-rata Sederhana 38 Provinsi
          </p>
          <p className="mt-2 font-heading text-2xl font-extrabold tabular-nums text-li-navy">
            {formatIndicatorValue(simpleMean, indicatorId)}
          </p>
          <p className="mt-1 text-xs text-li-secondary">
            Rata-rata aritmetika tanpa pembobotan jumlah penduduk
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-li-muted">
            Arah Peringkat Indikator
          </p>
          <p className="mt-2 font-heading text-base font-bold text-li-navy">
            {def.preferredDirection === "lower"
              ? "Peringkat #1 = persentase terendah"
              : "Peringkat #1 = nilai tertinggi"}
          </p>
          <p className="mt-1 text-xs text-li-secondary">
            Menampilkan {filteredRows.length} dari 38 provinsi Indonesia
          </p>
        </Card>
      </div>

      {/* Filter Toolbar */}
      <Card className="p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-5">
            <SearchField
              label="Cari Provinsi atau Kode BPS"
              placeholder="Contoh: Lampung, Papua, 31..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="md:col-span-3">
            <SelectField
              label="Kelompok Pulau"
              value={islandFilter}
              onChange={(e) => setIslandFilter(e.target.value)}
              options={[
                { value: "ALL", label: "Semua Kelompok Pulau (38)" },
                ...islandGroups.map((g) => ({ value: g, label: g })),
              ]}
            />
          </div>
          <div className="md:col-span-3">
            <SelectField
              label="Urutan"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as "best" | "worst" | "name")}
              options={[
                { value: "best", label: "Peringkat #1 → #38" },
                { value: "worst", label: "Peringkat #38 → #1" },
                { value: "name", label: "Nama Provinsi (A–Z)" },
              ]}
            />
          </div>
          <div className="md:col-span-1">
            <button
              type="button"
              onClick={handleReset}
              className="li-pressable inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-li-border bg-li-canvas px-3 text-xs font-semibold text-li-navy hover:bg-li-surface-muted"
            >
              Reset
            </button>
          </div>
        </div>
      </Card>

      {/* Visualization + Table */}
      {filteredRows.length === 0 ? (
        <EmptyState
          title="Tidak ada provinsi yang cocok"
          description="Ubah kata kunci pencarian atau pilih semua kelompok pulau untuk menampilkan kembali 38 provinsi Indonesia."
          action={
            <button
              type="button"
              onClick={handleReset}
              className="li-pressable inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-li-navy px-4 text-xs font-semibold text-white hover:bg-li-navy-hover"
            >
              Tampilkan Semua Provinsi
            </button>
          }
        />
      ) : (
        <>
          <Card className="p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-bold text-li-navy">
                  Distribusi {def.shortLabel} ({benchmark?.reference_period ?? "2025"})
                </h2>
                <p className="text-xs text-li-secondary">
                  Menampilkan hingga 15 provinsi teratas sesuai filter saat ini. Garis putus-putus emas menunjukkan angka referensi resmi BPS Indonesia.
                </p>
              </div>
              <Badge variant="primary">
                {filteredRows.length} provinsi cocok
              </Badge>
            </div>
            <EChartsRenderer
              option={chartOption}
              ariaLabel={`Grafik batang horizontal ${def.officialName} tahun 2025`}
              height={Math.max(260, Math.min(filteredRows.length, 15) * 28 + 64)}
            />
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <caption className="sr-only">
                  Tabel peringkat nasional {def.officialName} ({benchmark?.reference_period ?? "2025"}) untuk {filteredRows.length} provinsi
                </caption>
                <thead>
                  <tr className="border-b border-li-divider bg-li-canvas text-xs font-semibold uppercase tracking-wide text-li-secondary">
                    <th scope="col" className="px-4 py-3 text-center">Peringkat</th>
                    <th scope="col" className="px-4 py-3">Kode BPS</th>
                    <th scope="col" className="px-4 py-3">Provinsi</th>
                    <th scope="col" className="px-4 py-3">Kelompok Pulau</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Nilai ({def.displayUnit})
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Δ vs Indonesia ({unitShort})
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">Profil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-li-border-soft">
                  {filteredRows.map((row) => {
                    const delta = row.deltaFromOfficialIndonesia;
                    const deltaText =
                      delta === null
                        ? "Tidak tersedia"
                        : `${delta > 0 ? "+" : delta < 0 ? "\u2212" : ""}${formatIndicatorNumeric(Math.abs(delta), indicatorId)} ${unitShort}`;
                    return (
                      <tr
                        key={row.provinceBpsCode}
                        className="transition-colors hover:bg-li-soft-blue/45"
                      >
                        <td className="px-4 py-3 text-center font-mono text-xs font-semibold text-li-navy tabular-nums">
                          {row.rank !== null ? `#${row.rank}` : "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-li-secondary tabular-nums">
                          {row.provinceBpsCode}
                        </td>
                        <td className="px-4 py-3 font-semibold text-li-navy">
                          {row.provinceName}
                        </td>
                        <td className="px-4 py-3 text-xs text-li-secondary">
                          {row.islandGroup}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-sm font-bold text-li-navy tabular-nums">
                          {row.value !== null
                            ? formatIndicatorValue(row.value, indicatorId, row.rawValuePrecision)
                            : "Data tidak tersedia"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-li-secondary tabular-nums">
                          {deltaText}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/provinsi/${row.provinceBpsCode}/`}
                            prefetch={false}
                            className="inline-flex min-h-9 items-center rounded-lg border border-li-border bg-white px-3 text-xs font-semibold text-li-navy transition-colors hover:border-li-blue hover:bg-li-soft-blue"
                          >
                            Lihat Profil →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {benchmark && (
              <div className="border-t border-li-divider bg-li-canvas px-4 py-3 text-xs text-li-secondary">
                Sumber resmi:{" "}
                <a
                  href={benchmark.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-li-navy"
                >
                  {benchmark.source_table_name} ↗
                </a>{" "}
                · Diperbarui BPS: {benchmark.last_updated} · Diakses: {benchmark.retrieval_date}.
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
