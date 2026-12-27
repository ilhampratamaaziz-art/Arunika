"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { IndicatorId } from "@/types/data.types";
import type { ProvinceIntelligenceProfile } from "@/lib/data/province-intelligence";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import { EChartsRenderer } from "@/components/charts/EChartsRenderer";
import { Badge, Card, SearchField, Tabs } from "@/components/ui";
import type { LampungChartOption } from "@/lib/charts/echarts-core";

export interface ProvinceIntelligenceViewProps {
  readonly profile: ProvinceIntelligenceProfile;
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

const INDICATOR_PLAIN_EXPLANATION: Readonly<Record<IndicatorId, string>> = {
  kemiskinan:
    "Persentase penduduk dengan pengeluaran per kapita di bawah Garis Kemiskinan BPS. Angka lebih rendah berarti proporsi penduduk miskin lebih kecil.",
  rls:
    "Rata-rata jumlah tahun pendidikan yang diselesaikan penduduk usia 25 tahun ke atas. RLS bukan persentase penduduk yang lulus sekolah.",
  uhh:
    "Perkiraan rata-rata lama hidup seseorang sejak lahir pada kondisi tingkat kematian tahun berjalan. Angka lebih tinggi berarti rata-rata usia hidup lebih panjang.",
};

function fmtSigned(val: number | null, indId: IndicatorId): string {
  if (val === null) return "N/A";
  const unitShort = indId === "kemiskinan" ? "poin persentase (pp)" : "Tahun";
  const sign = val > 0 ? "+" : val < 0 ? "\u2212" : "";
  return `${sign}${formatIndicatorNumeric(Math.abs(val), indId)} ${unitShort}`;
}

function buildPublicSummaryText(profile: ProvinceIntelligenceProfile): string {
  const p = profile.province;
  const lines: string[] = [
    `RINGKASAN KONDISI PEMBANGUNAN — PROVINSI ${p.name.toUpperCase()} (2025)`,
    `Kode BPS: ${p.bpsCode} | Kode Kemendagri (PUM): ${p.kemendagriCode} | Kelompok Pulau: ${p.islandGroup}`,
    "",
    "TIGA INDIKATOR UTAMA (DATA RESMI BPS RI):",
  ];

  for (const ind of profile.indicators) {
    const rankStr = ind.rank !== null ? `Peringkat #${ind.rank}/${ind.totalRanked} nasional` : "Belum diperingkat";
    lines.push(
      `- ${ind.shortLabel} (${ind.referencePeriod}): ${ind.formattedValue} | ${rankStr}`,
      `  Dibandingkan angka resmi Indonesia (${ind.officialIndonesiaFormatted}): ${fmtSigned(ind.deltaFromOfficial, ind.indicatorId)}`,
      `  Sumber: ${ind.sourceTableName} (${ind.sourceUrl})`
    );
  }

  lines.push(
    "",
    "CATATAN PEMAHAMAN & KETERBATASAN:",
    "- Data bersifat deskriptif pada tahun referensi 2025 (kemiskinan mengacu pada Maret 2025).",
    "- Rata-rata Lama Sekolah (RLS) mengukur rata-rata durasi sekolah penduduk usia 25+, bukan persentase kelulusan.",
    "- Perbandingan antarwilayah tidak membuktikan hubungan sebab-akibat maupun kinerja kebijakan.",
  );

  if (p.isPapuaExpansion) {
    lines.push(
      `- Wilayah pemekaran Papua: kode BPS (${p.bpsCode}) berbeda dengan Kemendagri (${p.kemendagriCode}). Data 2025 tidak dapat digabung otomatis dengan seri 34 provinsi sebelum pemekaran 2022.`
    );
  }

  lines.push(
    "",
    "PENYANGKALAN:",
    "Ringkasan informasi ini disusun oleh ARUNIKA dari data resmi BPS RI untuk literasi dan diskusi publik (termasuk bahan awal Musrenbang). Dokumen ini bukan dokumen resmi pemerintah dan bukan rekomendasi kebijakan."
  );

  return lines.join("\n");
}

export function ProvinceIntelligenceView({ profile }: ProvinceIntelligenceViewProps) {
  const router = useRouter();
  const [indicatorId, setIndicatorId] = useState<IndicatorId>("kemiskinan");
  const [query, setQuery] = useState("");
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const publicSummaryText = useMemo(() => buildPublicSummaryText(profile), [profile]);

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(label);
      window.setTimeout(() => setCopyStatus(null), 2600);
    } catch {
      setCopyStatus("Gagal menyalin otomatis. Silakan salin teks dari kotak ringkasan.");
    }
  };

  const handleDownloadSummary = () => {
    const slug = profile.province.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const blob = new Blob([publicSummaryText + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `arunika_ringkasan_${profile.province.bpsCode}_${slug}_2025.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setCopyStatus("Ringkasan (.txt) berhasil diunduh.");
    window.setTimeout(() => setCopyStatus(null), 2600);
  };

  const active =
    profile.indicators.find((i) => i.indicatorId === indicatorId) ??
    profile.indicators[0]!;
  const accentColor = INDICATOR_COLOR[indicatorId];

  const filteredProvinces = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return profile.allProvinces;
    return profile.allProvinces.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.bpsCode.includes(q) ||
        p.islandGroup.toLowerCase().includes(q)
    );
  }, [profile.allProvinces, query]);

  // Horizontal National Box Plot with selected province marked clearly
  const positionBoxOption = useMemo<LampungChartOption>(() => {
    const s = active.nationalStats;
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
          const p = params as { seriesType?: string; data?: unknown };
          if (p.seriesType === "scatter") {
            const d = p.data as { name?: string; value?: [number, number] };
            const v = Array.isArray(d.value) ? d.value[0] : null;
            return `<strong>${d.name ?? ""}</strong><br/>${v !== null ? formatIndicatorValue(v, indicatorId) : "N/A"}`;
          }
          return [
            `<strong>Distribusi Nasional ${active.shortLabel}</strong>`,
            `Min: ${formatIndicatorValue(min, indicatorId)}`,
            `Q1: ${formatIndicatorValue(q1, indicatorId)}`,
            `Median: ${formatIndicatorValue(med, indicatorId)}`,
            `Q3: ${formatIndicatorValue(q3, indicatorId)}`,
            `Maks: ${formatIndicatorValue(max, indicatorId)}`,
          ].join("<br/>");
        },
      },
      grid: { top: 24, right: 32, bottom: 38, left: 20, containLabel: true },
      xAxis: {
        type: "value",
        scale: true,
        name: active.displayUnit,
        axisLabel: { color: "#516278", fontSize: 11 },
        splitLine: { lineStyle: { color: "#E2EAF4" } },
      },
      yAxis: {
        type: "category",
        data: ["38 Provinsi"],
        axisLabel: { color: "#12345A", fontWeight: 600, fontSize: 11.5 },
        axisLine: { lineStyle: { color: "#CBD7E6" } },
      },
      series: [
        {
          name: "Distribusi Nasional",
          type: "boxplot",
          boxWidth: ["40%", "58%"],
          itemStyle: {
            color: "#E6F0FA",
            borderColor: accentColor,
            borderWidth: 2,
          },
          data: [[min, q1, med, q3, max]],
        },
        ...(active.officialIndonesiaValue !== null
          ? [
              {
                name: "Indonesia (BPS)",
                type: "scatter" as const,
                symbol: "diamond",
                symbolSize: 13,
                itemStyle: { color: "#D9A82E", borderColor: "#12345A", borderWidth: 1.5 },
                data: [
                  {
                    name: "Indonesia (BPS Resmi)",
                    value: [active.officialIndonesiaValue, 0] as [number, number],
                  },
                ],
              },
            ]
          : []),
        ...(active.value !== null
          ? [
              {
                name: profile.province.name,
                type: "scatter" as const,
                symbol: "circle",
                symbolSize: 15,
                itemStyle: { color: "#12345A", borderColor: "#FFFFFF", borderWidth: 2 },
                data: [
                  {
                    name: `${profile.province.name} (Terpilih)`,
                    value: [active.value, 0] as [number, number],
                  },
                ],
              },
            ]
          : []),
      ],
    };
  }, [active, accentColor, indicatorId, profile.province.name]);

  return (
    <div className="flex flex-col gap-7">
      {/* A. Searchable Province Switcher */}
      <Card className="p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
          <div className="md:col-span-5">
            <SearchField
              label="Cari Provinsi Lain (38 Provinsi)"
              placeholder="Ketik nama provinsi, kode BPS, atau pulau…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="md:col-span-5">
            <label
              htmlFor="province-switcher-select"
              className="mb-1.5 block text-xs font-semibold text-li-navy"
            >
              Pindah ke Profil Provinsi ({filteredProvinces.length} cocok)
            </label>
            <select
              id="province-switcher-select"
              value={profile.province.bpsCode}
              onChange={(e) => router.push(`/provinsi/${e.target.value}/`)}
              className="min-h-11 w-full rounded-xl border border-li-border bg-white px-3 text-sm font-medium text-li-navy focus:border-li-blue focus:outline-none focus:ring-2 focus:ring-li-blue/20"
            >
              {filteredProvinces.map((p) => (
                <option key={p.bpsCode} value={p.bpsCode}>
                  {p.name} (BPS {p.bpsCode} · {p.islandGroup})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <Link
              href={`/perbandingan-wilayah/?a=${profile.province.bpsCode}&b=31`}
              prefetch={false}
              className="li-pressable inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-li-navy px-3 text-xs font-semibold text-white hover:bg-li-navy-hover"
            >
              Bandingkan →
            </Link>
          </div>
        </div>
      </Card>

      {/* B. 3-Indicator Province Overview with Dual National Benchmarks */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {profile.indicators.map((ind) => {
          const topRule =
            ind.indicatorId === "kemiskinan"
              ? "border-t-[3px] border-t-[#1976D2]"
              : ind.indicatorId === "rls"
                ? "border-t-[3px] border-t-[#0F766E]"
                : "border-t-[3px] border-t-[#D9A82E]";
          return (
            <Card key={ind.indicatorId} className={`flex flex-col p-6 ${topRule}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-li-secondary">
                  {ind.shortLabel}
                </p>
                <Badge variant="neutral">{ind.referencePeriod}</Badge>
              </div>
              <p className="mt-2 font-heading text-3xl font-extrabold tabular-nums text-li-navy">
                {ind.formattedValue}
              </p>

              <p className="mt-2.5 text-xs leading-relaxed text-li-secondary">
                {INDICATOR_PLAIN_EXPLANATION[ind.indicatorId]}
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge variant="primary">
                  {ind.rank !== null
                    ? `Peringkat #${ind.rank}/${ind.totalRanked}`
                    : "Belum diperingkat"}
                </Badge>
                <Badge variant={ind.isOutlier ? "warning" : "neutral"}>
                  {ind.positionLabel}
                </Badge>
              </div>

              {/* Dual Benchmarks Separated Explicitly */}
              <div className="mt-4 rounded-xl border border-li-border-soft bg-li-canvas p-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-li-secondary">BPS Indonesia (Resmi)</span>
                  <span className="font-mono font-bold text-li-navy tabular-nums">
                    {ind.officialIndonesiaFormatted} ({fmtSigned(ind.deltaFromOfficial, ind.indicatorId)})
                  </span>
                </div>
                <div className="mt-1.5 flex justify-between gap-2 border-t border-li-border-soft pt-1.5">
                  <span className="text-li-secondary">Rata-rata 38 Provinsi</span>
                  <span className="font-mono font-semibold text-li-secondary tabular-nums">
                    {ind.simpleMean38Formatted} ({fmtSigned(ind.deltaFromSimpleMean, ind.indicatorId)})
                  </span>
                </div>
              </div>

              <dl className="mt-4 flex flex-col gap-2 border-t border-li-divider pt-3 text-xs text-li-secondary">
                <div>
                  <dt className="font-semibold text-li-navy">Arah Peringkat</dt>
                  <dd className="mt-0.5">{ind.rankDirectionNote}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-li-navy">Sumber Resmi BPS</dt>
                  <dd className="mt-0.5">
                    <a
                      href={ind.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-li-navy"
                    >
                      {ind.sourceTableName} ↗
                    </a>
                    <span className="block text-[11px] text-li-muted">
                      Diperbarui: {ind.lastUpdated} · Diakses: {ind.retrievalDate}
                    </span>
                  </dd>
                </div>
              </dl>
            </Card>
          );
        })}
      </div>

      {/* B2. Public Discussion Summary (shareable / downloadable plain text, zero PDF bloat) */}
      <Card className="border-li-info-border bg-white p-5 sm:p-6" data-testid="public-summary-card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Badge variant="primary">Bahan Diskusi Publik</Badge>
            <h2 className="mt-2 font-heading text-lg font-bold text-li-navy">
              Ringkasan Wilayah Provinsi {profile.province.name} (2025)
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-li-secondary">
              Format ringkas siap dibagikan untuk literasi warga atau bahan awal diskusi publik (termasuk Musrenbang). Ringkasan ini berbasis data resmi BPS RI, <strong>bukan dokumen resmi pemerintah</strong> maupun rekomendasi kebijakan.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="copy-public-summary"
              onClick={() => handleCopyText(publicSummaryText, "Ringkasan wilayah berhasil disalin.")}
              className="li-pressable inline-flex min-h-10 cursor-pointer items-center rounded-xl bg-li-navy px-4 text-xs font-semibold text-white hover:bg-li-navy-hover"
            >
              Salin Ringkasan
            </button>
            <button
              type="button"
              data-testid="download-public-summary"
              onClick={handleDownloadSummary}
              className="li-pressable inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-li-border-strong bg-white px-4 text-xs font-semibold text-li-navy hover:bg-li-soft-blue"
            >
              Unduh (.txt)
            </button>
            <button
              type="button"
              data-testid="copy-profile-url"
              onClick={() =>
                handleCopyText(
                  typeof window !== "undefined" ? window.location.href : "",
                  "Tautan profil wilayah berhasil disalin."
                )
              }
              className="li-pressable inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-li-border bg-li-canvas px-4 text-xs font-semibold text-li-navy hover:bg-li-surface-muted"
            >
              Salin Tautan
            </button>
          </div>
        </div>
        {copyStatus && (
          <p role="status" className="mt-3 text-xs font-semibold text-[#0F766E]">
            {copyStatus}
          </p>
        )}
        <details className="mt-4 rounded-xl border border-li-border bg-li-canvas p-3.5">
          <summary className="cursor-pointer text-xs font-semibold text-li-navy">
            Lihat teks lengkap ringkasan ({profile.province.name})
          </summary>
          <pre className="mt-3 overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-li-text">
            {publicSummaryText}
          </pre>
        </details>
      </Card>

      {/* Indicator Selector for Distribution, Same-Island & Descriptive Intelligence */}
      <div className="flex min-w-0 flex-col gap-3 border-t border-li-divider pt-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="li-kicker">Analisis Posisi Relatif · 2025</p>
          <h2 className="li-h2 mt-1">
            Posisi Nasional &amp; Kelompok Pulau {profile.province.islandGroup}
          </h2>
        </div>
        <Tabs
          className="min-w-0 max-w-full lg:w-auto lg:shrink-0"
          items={INDICATOR_TABS.map((t) => ({ id: t.id, label: t.label }))}
          activeTabId={indicatorId}
          onTabChange={(id) => setIndicatorId(id as IndicatorId)}
          ariaLabel="Pilih indikator analisis profil provinsi"
          renderPanel={() => null}
        />
      </div>

      {/* C. National Distribution Box Plot with Selected Province Marker */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-bold text-li-navy">
              Posisi {profile.province.name} pada Distribusi 38 Provinsi — {active.shortLabel}
            </h3>
            <p className="mt-0.5 text-xs text-li-secondary">
              Titik biru gelap = {profile.province.name} ({active.formattedValue}) · Berlian emas = Indonesia BPS resmi ({active.officialIndonesiaFormatted}).
            </p>
          </div>
          <div className="flex gap-3 text-xs text-li-secondary">
            <span>
              Min:{" "}
              <strong className="font-mono text-li-navy">
                {formatIndicatorValue(active.nationalStats.min, indicatorId)}
              </strong>
            </span>
            <span>
              Median:{" "}
              <strong className="font-mono text-li-navy">
                {formatIndicatorValue(active.nationalStats.median, indicatorId)}
              </strong>
            </span>
            <span>
              Maks:{" "}
              <strong className="font-mono text-li-navy">
                {formatIndicatorValue(active.nationalStats.max, indicatorId)}
              </strong>
            </span>
          </div>
        </div>
        <div className="mt-3">
          <EChartsRenderer
            option={positionBoxOption}
            ariaLabel={`Box plot posisi ${profile.province.name} pada distribusi nasional ${active.officialName}`}
            height={220}
          />
        </div>
      </Card>

      {/* D. Same-Island Group Comparison Table */}
      <Card className="overflow-hidden">
        <div className="border-b border-li-divider bg-li-surface-muted/80 px-5 py-4">
          <h3 className="font-heading text-base font-bold text-li-navy">
            Perbandingan Kelompok Pulau {active.islandGroupName} ({active.islandCount} Provinsi)
          </h3>
          <p className="mt-0.5 text-xs text-li-secondary">
            Rata-rata sederhana pulau: <strong>{formatIndicatorValue(active.islandSimpleMean, indicatorId)}</strong> · Rentang pulau: {formatIndicatorValue(active.islandMin, indicatorId)}–{formatIndicatorValue(active.islandMax, indicatorId)}.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-li-divider text-xs font-semibold uppercase tracking-wide text-li-secondary">
                <th scope="col" className="px-5 py-3">Peringkat Pulau</th>
                <th scope="col" className="px-5 py-3">Provinsi</th>
                <th scope="col" className="px-5 py-3 text-right">Nilai {active.shortLabel}</th>
                <th scope="col" className="px-5 py-3 text-right">Peringkat Nasional</th>
                <th scope="col" className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-li-border-soft">
              {active.islandPeers.map((peer) => (
                <tr
                  key={peer.bpsCode}
                  className={peer.isCurrent ? "bg-li-soft-blue/70 font-semibold" : "hover:bg-li-canvas/70"}
                >
                  <td className="px-5 py-3 font-mono text-xs text-li-navy tabular-nums">
                    #{peer.islandRank ?? "—"}/{active.islandCount}
                  </td>
                  <td className="px-5 py-3">
                    {peer.isCurrent ? (
                      <span className="text-li-navy">
                        {peer.name} <Badge variant="primary" className="ml-1.5">Terpilih</Badge>
                      </span>
                    ) : (
                      <Link
                        href={`/provinsi/${peer.bpsCode}/`}
                        prefetch={false}
                        className="text-li-navy underline-offset-2 hover:text-li-blue-text hover:underline"
                      >
                        {peer.name}
                      </Link>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-sm font-bold text-li-navy tabular-nums">
                    {peer.formattedValue}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs text-li-secondary tabular-nums">
                    #{peer.nationalRank ?? "—"}/38
                  </td>
                  <td className="px-5 py-3 text-right">
                    {peer.isCurrent ? (
                      <span className="text-xs text-li-muted">—</span>
                    ) : (
                      <Link
                        href={`/perbandingan-wilayah/?a=${profile.province.bpsCode}&b=${peer.bpsCode}`}
                        prefetch={false}
                        className="text-xs font-semibold text-li-blue-text underline-offset-2 hover:text-li-navy hover:underline"
                      >
                        Bandingkan →
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* E. Deterministic Descriptive Intelligence */}
      <Card className="p-5 sm:p-6">
        <h3 className="font-heading text-base font-bold text-li-navy">
          Ringkasan Intelijen Deskriptif — {profile.province.name} ({active.shortLabel})
        </h3>
        <p className="mt-0.5 text-xs text-li-secondary">
          Dihitung secara deterministik dari snapshot BPS 2025 tanpa klaim sebab-akibat maupun prediksi tren.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {active.insights.map((ins) => (
            <div
              key={ins.title}
              className="rounded-xl border border-li-border bg-li-canvas p-4"
            >
              <h4 className="font-heading text-xs font-bold uppercase tracking-wide text-li-navy">
                {ins.title}
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-li-text">
                {ins.text}
              </p>
            </div>
          ))}
        </div>
        {(active.highestProvince || active.lowestProvince) && (
          <p className="mt-3 text-xs text-li-secondary">
            Perbandingan ekstrem nasional:{" "}
            {active.highestProvince && (
              <>
                Tertinggi <strong>{active.highestProvince.name}</strong> ({active.highestProvince.formatted}, Δ {fmtSigned(active.deltaFromHighest, indicatorId)})
              </>
            )}
            {active.lowestProvince && (
              <>
                {" "}· Terendah <strong>{active.lowestProvince.name}</strong> ({active.lowestProvince.formatted}, Δ {fmtSigned(active.deltaFromLowest, indicatorId)}).
              </>
            )}
          </p>
        )}
      </Card>
    </div>
  );
}
