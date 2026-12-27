"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { IndicatorId } from "@/types/data.types";
import {
  BALANCED_WEIGHTS_PCT,
  PRIORITY_PRESETS,
  formatWeightPct,
  rebalanceWeightsPct,
  runPrioritySimulation,
  type PriorityPresetId,
  type PrioritySnapshotRow,
  type PriorityWeightsPct,
} from "@/lib/data/priority-simulator";
import { EChartsRenderer } from "@/components/charts/EChartsRenderer";
import { Badge, Card, SearchField } from "@/components/ui";
import type { LampungChartOption } from "@/lib/charts/echarts-core";

export interface DevelopmentPrioritySimulatorProps {
  readonly snapshotRows: readonly PrioritySnapshotRow[];
}

const SLIDER_META: readonly {
  readonly id: IndicatorId;
  readonly label: string;
  readonly directionNote: string;
  readonly accentClass: string;
  readonly barColor: string;
}[] = [
  {
    id: "kemiskinan",
    label: "Kemiskinan (Maret 2025)",
    directionNote: "Nilai lebih tinggi → prioritas relatif lebih tinggi",
    accentClass: "accent-[#1976D2]",
    barColor: "#1976D2",
  },
  {
    id: "rls",
    label: "Rata-rata Lama Sekolah / RLS (2025)",
    directionNote: "Nilai lebih rendah → prioritas relatif lebih tinggi",
    accentClass: "accent-[#0F766E]",
    barColor: "#0F766E",
  },
  {
    id: "uhh",
    label: "Umur Harapan Hidup / UHH (2025)",
    directionNote: "Nilai lebih rendah → prioritas relatif lebih tinggi",
    accentClass: "accent-[#D9A82E]",
    barColor: "#D9A82E",
  },
];

function fmtScore(score100: number | null): string {
  if (score100 === null) return "N/A";
  return score100.toFixed(2).replace(".", ",");
}

function fmtSignedScore(delta100: number | null): string {
  if (delta100 === null) return "—";
  if (Math.abs(delta100) < 0.005) return "0,00";
  const sign = delta100 > 0 ? "+" : "\u2212";
  return `${sign}${Math.abs(delta100).toFixed(2).replace(".", ",")}`;
}

export function DevelopmentPrioritySimulator({
  snapshotRows,
}: DevelopmentPrioritySimulatorProps) {
  const [weights, setWeights] = useState<PriorityWeightsPct>(BALANCED_WEIGHTS_PCT);
  const [searchQuery, setSearchQuery] = useState("");
  const [showAllRows, setShowAllRows] = useState(false);

  const result = useMemo(
    () => runPrioritySimulation(weights, snapshotRows),
    [weights, snapshotRows]
  );

  const handleSelectPreset = (presetId: PriorityPresetId) => {
    const preset = PRIORITY_PRESETS.find((p) => p.id === presetId);
    if (preset) setWeights(preset.weightsPct);
  };

  const handleSliderChange = (key: IndicatorId, nextVal: number) => {
    const baseIntWeights: PriorityWeightsPct = {
      kemiskinan: Math.round(weights.kemiskinan),
      rls: Math.round(weights.rls),
      uhh: 100 - Math.round(weights.kemiskinan) - Math.round(weights.rls),
    };
    setWeights(rebalanceWeightsPct(baseIntWeights, key, nextVal));
  };

  const totalPctDisplay =
    result.matchedPresetId === "balanced"
      ? 100
      : Math.round(
          result.activeWeights.weightsPct.kemiskinan +
            result.activeWeights.weightsPct.rls +
            result.activeWeights.weightsPct.uhh
        );

  const top5ChartOption = useMemo<LampungChartOption>(() => {
    const items = [...result.top5].reverse();
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#12345A",
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number } | undefined;
          const row = items[first?.dataIndex ?? 0];
          if (!row) return "";
          return `<strong>${row.name}</strong><br/>Skenario Aktif: <b>${fmtScore(row.priorityScore100)}</b> (#${row.rank})<br/>Baseline Seimbang: ${fmtScore(row.baselineScore100)} (#${row.baselineRank})`;
        },
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: "#516278", fontSize: 11 },
      },
      grid: { top: 32, right: 44, bottom: 24, left: 138 },
      xAxis: {
        type: "value",
        min: 0,
        max: 100,
        axisLabel: { color: "#516278", fontSize: 11 },
        splitLine: { lineStyle: { color: "#E2EAF4" } },
      },
      yAxis: {
        type: "category",
        data: items.map((r) => `#${r.rank} ${r.name}`),
        axisLabel: { color: "#12345A", fontSize: 11, fontWeight: "bold" },
        axisLine: { lineStyle: { color: "#CBD7E6" } },
      },
      series: [
        {
          name: "Baseline Seimbang",
          type: "bar",
          barMaxWidth: 14,
          data: items.map((r) => r.baselineScore100 ?? 0),
          itemStyle: { color: "#CBD7E6", borderRadius: [0, 4, 4, 0] },
        },
        {
          name: "Skenario Aktif",
          type: "bar",
          barMaxWidth: 14,
          data: items.map((r) => r.priorityScore100 ?? 0),
          itemStyle: { color: "#12345A", borderRadius: [0, 4, 4, 0] },
          label: {
            show: true,
            position: "right",
            color: "#12345A",
            fontSize: 10.5,
            fontWeight: "bold",
            formatter: (p: unknown) => {
              const v = (p as { value?: number }).value ?? 0;
              return v.toFixed(1).replace(".", ",");
            },
          },
        },
      ],
    };
  }, [result.top5]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = q
      ? result.rows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.islandGroup.toLowerCase().includes(q) ||
            r.bpsCode.includes(q)
        )
      : result.rows;
    if (q || showAllRows) return matched;
    return matched.slice(0, 12);
  }, [result.rows, searchQuery, showAllRows]);

  return (
    <section
      id="priority-simulator"
      aria-labelledby="priority-simulator-heading"
      className="flex flex-col gap-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="warning">Hasil Simulasi · Bukan Data Resmi</Badge>
            <Badge variant="neutral">Basis: Data Resmi BPS 2025 (38 Provinsi)</Badge>
          </div>
          <h2
            id="priority-simulator-heading"
            className="font-heading text-2xl font-bold tracking-tight text-li-navy md:text-3xl"
          >
            Simulator Prioritas Pembangunan
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-li-secondary">
            Ubah bobot ketiga indikator untuk mengeksplorasi sensitivitas urutan prioritas relatif 38 provinsi. Perhitungan dilakukan langsung di peramban menggunakan normalisasi min-max — bukan prediksi kebijakan maupun keputusan resmi pemerintah.
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleSelectPreset("balanced")}
          className="self-start rounded-lg border border-li-border bg-white px-3.5 py-2 text-xs font-semibold text-li-navy transition-colors hover:border-li-navy/40 hover:bg-li-canvas md:self-auto"
        >
          Reset ke Seimbang
        </button>
      </div>

      {/* Controls & Top 5 Chart Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls Card */}
        <Card className="flex flex-col gap-5 p-6 lg:col-span-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-li-secondary">
              Pilih Skenario Preset
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {PRIORITY_PRESETS.map((preset) => {
                const isActive = result.matchedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      isActive
                        ? "border-[#12345A] bg-[#12345A] text-white"
                        : "border-li-border bg-white text-li-navy hover:border-[#12345A]/40 hover:bg-li-canvas"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-px bg-li-border" />

          {/* Manual Sliders */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-li-secondary">
                Atur Bobot Manual
              </p>
              <span className="rounded-md bg-[#EEF4FA] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#12345A]">
                Total: {totalPctDisplay}%
              </span>
            </div>

            {SLIDER_META.map((item) => {
              const currentPct = result.activeWeights.weightsPct[item.id];
              const sliderVal = Math.round(currentPct);
              return (
                <div key={item.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`sim-weight-${item.id}`}
                      className="flex items-center gap-2 text-sm font-semibold text-li-navy"
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.barColor }}
                        aria-hidden="true"
                      />
                      {item.label}
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id={`sim-num-${item.id}`}
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        aria-label={`Bobot numerik ${item.label}`}
                        value={sliderVal}
                        onChange={(e) =>
                          handleSliderChange(item.id, Number(e.target.value))
                        }
                        className="w-14 rounded-md border border-li-border bg-white px-2 py-1 text-right font-mono text-xs font-bold tabular-nums text-li-navy focus:border-[#1976D2] focus:outline-none"
                      />
                      <span className="font-mono text-xs text-li-secondary">
                        %
                      </span>
                    </div>
                  </div>
                  <input
                    id={`sim-weight-${item.id}`}
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={sliderVal}
                    onChange={(e) =>
                      handleSliderChange(item.id, Number(e.target.value))
                    }
                    className={`h-2 w-full cursor-pointer rounded-lg bg-[#E2EAF4] ${item.accentClass}`}
                  />
                  <div className="flex items-center justify-between text-[11px] text-li-secondary">
                    <span>{item.directionNote}</span>
                    <span className="font-mono tabular-nums">
                      Aktual: {formatWeightPct(currentPct)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Top 5 Horizontal Comparison Chart */}
        <Card className="flex flex-col gap-3 p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-heading text-lg font-bold text-li-navy">
                Lima Besar Prioritas Relatif (Skor 0–100)
              </h3>
              <p className="text-xs text-li-secondary">
                Perbandingan skor skenario aktif terhadap baseline Seimbang (masing-masing 1/3).
              </p>
            </div>
            <Badge variant="primary">
              {result.matchedPresetId
                ? PRIORITY_PRESETS.find((p) => p.id === result.matchedPresetId)?.label
                : "Kustom"}
            </Badge>
          </div>
          <EChartsRenderer
            option={top5ChartOption}
            height={250}
            ariaLabel="Grafik batang horizontal lima besar provinsi menurut skor simulasi prioritas relatif dibanding baseline seimbang."
          />
          <p className="rounded-lg border border-li-border bg-li-canvas px-3 py-2 text-[11px] leading-relaxed text-li-secondary">
            <strong>Catatan interpretasi:</strong> Urutan di atas merupakan keluaran matematis dari bobot yang dipilih pengguna — bukan penetapan daerah prioritas resmi pemerintah.
          </p>
        </Card>
      </div>

      {/* Ranking Movement Summary Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border-l-4 border-l-[#0F766E] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-li-secondary">
            Kenaikan Peringkat Terbesar
          </p>
          {result.largestRise ? (
            <>
              <p className="mt-1 font-heading text-base font-bold text-li-navy">
                {result.largestRise.name}
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#0F766E]">
                +{result.largestRise.rankDelta} posisi (#{result.largestRise.baselineRank} → #{result.largestRise.rank})
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-li-secondary">
              Identik dengan baseline Seimbang.
            </p>
          )}
        </Card>

        <Card className="border-l-4 border-l-[#B45309] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-li-secondary">
            Penurunan Peringkat Terbesar
          </p>
          {result.largestDrop ? (
            <>
              <p className="mt-1 font-heading text-base font-bold text-li-navy">
                {result.largestDrop.name}
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#B45309]">
                {result.largestDrop.rankDelta} posisi (#{result.largestDrop.baselineRank} → #{result.largestDrop.rank})
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-li-secondary">
              Identik dengan baseline Seimbang.
            </p>
          )}
        </Card>

        <Card className="border-l-4 border-l-[#12345A] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-li-secondary">
            Stabilitas &amp; Perubahan Terkecil
          </p>
          <p className="mt-1 font-mono text-base font-bold tabular-nums text-li-navy">
            ρ ={" "}
            {result.spearmanVsBaseline !== null
              ? result.spearmanVsBaseline.toFixed(4).replace(".", ",")
              : "N/A"}
          </p>
          <p className="mt-0.5 text-xs text-li-secondary">
            {result.changedProvinceCount}/38 berubah · Paling stabil:{" "}
            <strong className="text-li-navy">
              {result.smallestChange?.name ?? "—"}
            </strong>
          </p>
        </Card>
      </div>

      {/* Deterministic Sensitivity Insights */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {result.insights.map((ins) => (
          <Card key={ins.id} className="bg-white p-4">
            <p className="font-heading text-sm font-bold text-li-navy">
              {ins.title}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-li-secondary">
              {ins.body}
            </p>
          </Card>
        ))}
      </div>

      {/* Full 38-Province Ranking Table */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-li-border bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-heading text-lg font-bold text-li-navy">
              Peringkat Simulasi Seluruh 38 Provinsi
            </h3>
            <p className="text-xs text-li-secondary">
              Kolom Skor adalah <strong>Hasil Simulasi</strong>. Kolom Kemiskinan, RLS, dan UHH adalah <strong>Data Resmi BPS 2025</strong>.
            </p>
          </div>
          <div className="w-full sm:w-64">
            <SearchField
              id="sim-province-search"
              label="Cari provinsi di tabel simulasi"
              placeholder="Cari provinsi atau pulau..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-li-border bg-[#F2F6FA] text-[11px] font-semibold uppercase tracking-wide text-li-secondary">
                <th className="px-4 py-3 text-center">Rank</th>
                <th className="px-3 py-3 text-center">Δ Rank</th>
                <th className="px-4 py-3">Provinsi (Data Resmi BPS)</th>
                <th className="px-3 py-3 text-right">Skor Simulasi</th>
                <th className="px-3 py-3 text-right">Δ Skor</th>
                <th className="px-3 py-3 text-right">Kemiskinan (%)</th>
                <th className="px-3 py-3 text-right">RLS (Thn)</th>
                <th className="px-3 py-3 text-right">UHH (Thn)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-li-border/70 bg-white">
              {filteredRows.map((row) => {
                const delta = row.rankDelta ?? 0;
                const deltaBadgeClass =
                  delta > 0
                    ? "bg-[#E6F4F1] text-[#0F766E]"
                    : delta < 0
                    ? "bg-[#FEF3C7] text-[#B45309]"
                    : "bg-[#F2F6FA] text-[#516278]";
                const deltaLabel =
                  delta > 0 ? `↑ +${delta}` : delta < 0 ? `↓ ${delta}` : "— 0";
                return (
                  <tr
                    key={row.bpsCode}
                    className="transition-colors hover:bg-[#FAFBFD]"
                  >
                    <td className="px-4 py-2.5 text-center font-mono font-bold tabular-nums text-[#12345A]">
                      #{row.rank}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums ${deltaBadgeClass}`}
                      >
                        {deltaLabel}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/provinsi/${row.bpsCode}/`}
                        prefetch={false}
                        className="font-semibold text-[#12345A] hover:text-[#1976D2] hover:underline"
                      >
                        {row.name}
                      </Link>
                      <span className="ml-2 text-[10.5px] text-li-secondary">
                        {row.islandGroup}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-[#12345A]">
                      {fmtScore(row.priorityScore100)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-li-secondary">
                      {fmtSignedScore(row.scoreDelta100)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-li-navy">
                      {row.rawValues.kemiskinan !== null
                        ? row.rawValues.kemiskinan.toFixed(2).replace(".", ",")
                        : "N/A"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-li-navy">
                      {row.rawValues.rls !== null
                        ? row.rawValues.rls.toFixed(2).replace(".", ",")
                        : "N/A"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-li-navy">
                      {row.rawValues.uhh !== null
                        ? row.rawValues.uhh.toFixed(2).replace(".", ",")
                        : "N/A"}
                    </td>
                  </tr>
                );
              })}
              {filteredRows.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-6 text-center text-sm text-li-secondary"
                  >
                    Tidak ada provinsi yang cocok dengan pencarian &ldquo;{searchQuery}&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {!searchQuery.trim() && result.rows.length > 12 && (
          <div className="border-t border-li-border bg-[#FAFBFD] px-5 py-3 text-center">
            <button
              type="button"
              onClick={() => setShowAllRows((prev) => !prev)}
              className="text-xs font-semibold text-[#1976D2] hover:underline"
            >
              {showAllRows
                ? "Tampilkan 12 provinsi teratas"
                : `Tampilkan seluruh ${result.rows.length} provinsi`}
            </button>
          </div>
        )}
      </Card>

      {/* Methodology & Limitations */}
      <details className="rounded-xl border border-li-border bg-white p-5">
        <summary className="cursor-pointer font-heading text-sm font-bold text-li-navy">
          Metodologi Normalisasi, Rumus Bobot &amp; Batasan Interpretasi
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-4 text-xs leading-relaxed text-li-secondary md:grid-cols-2">
          <div>
            <p className="font-semibold text-li-navy">1. Penyetaraan Skala 0–1 (Normalisasi Min-Max)</p>
            <p className="mt-1">
              Kemiskinan (lebih tinggi = prioritas relatif lebih tinggi):{" "}
              <code className="rounded bg-[#F2F6FA] px-1.5 py-0.5 font-mono text-[11px] text-[#12345A]">
                (x − min) / (max − min)
              </code>
              . RLS dan UHH (lebih rendah = prioritas relatif lebih tinggi):{" "}
              <code className="rounded bg-[#F2F6FA] px-1.5 py-0.5 font-mono text-[11px] text-[#12345A]">
                (max − x) / (max − min)
              </code>
              . Bila rentang bernilai nol, hasil normalisasi ditetapkan 0.
            </p>
          </div>
          <div>
            <p className="font-semibold text-li-navy">2. Skor Terbobot &amp; Ranking</p>
            <p className="mt-1">
              <code className="rounded bg-[#F2F6FA] px-1.5 py-0.5 font-mono text-[11px] text-[#12345A]">
                Skor = W₁·Kemiskinan + W₂·RLS + W₃·UHH
              </code>{" "}
              dengan total bobot 100% (dikonversi ke skala 0–100). Peringkat menggunakan competition ranking (seri diberi angka sama) dengan pengurutan kode BPS naik agar deterministik.
            </p>
          </div>
          <div className="md:col-span-2">
            <p className="font-semibold text-li-navy">3. Batasan Interpretasi</p>
            <p className="mt-1">
              Normalisasi min-max sensitif terhadap nilai ekstrem (misalnya Papua Pegunungan berada pada ekstrem ketiga indikator tahun 2025). Skor ini hanya menggambarkan urutan relatif matematis antarprovinsi berdasarkan tiga indikator dan bobot yang dipilih — bukan ukuran objektif kebutuhan pembangunan secara menyeluruh, bukan prediksi dampak kebijakan, dan tidak menggantikan analisis ahli.
            </p>
          </div>
        </div>
      </details>
    </section>
  );
}
