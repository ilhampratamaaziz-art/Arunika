/**
 * ARUNIKA — National Development Insight Engine (Phase 7B)
 *
 * Pure deterministic statistical engine over the verified 2025 national BPS dataset
 * (38 provinces × 3 indicators = 114 observations + 3 official BPS Indonesia benchmarks).
 *
 * Methodological Standards:
 * - Population variance & standard deviation (divisor N) because all 38/38 provinces
 *   of Indonesia are observed completely (matches existing Lampung N = 15 convention).
 * - Linear-interpolation quantiles (R-7 / Excel PERCENTILE.INC: pos = p * (n - 1)).
 * - Tukey 1.5×IQR outlier fences for statistically unusual values (valid BPS data,
 *   never flagged as erroneous).
 * - Strict separation between Official BPS Indonesia Benchmark and Simple Mean of
 *   38 Provinces.
 * - Strict separation between structured numeric `metrics` (AI-ready) and `narrative`.
 * - Zero causal claims (`containsCausalClaim: false`), zero missing-to-zero coercion.
 */

import type { IndicatorId } from "@/types/data.types";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import {
  getNationalIndicatorRanking,
  getNationalObservations2025,
  getNationalReferenceBenchmark,
  getNationalRegionalDistribution,
} from "@/lib/data/national-dataset";
import { getNationalPairwiseCorrelation } from "@/lib/data/national-insights";

const INDICATOR_IDS: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];

function filterFinite(values: readonly (number | null | undefined)[]): number[] {
  const out: number[] = [];
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) out.push(v);
  }
  return out;
}

/**
 * Linear interpolation quantile (R-7 / PERCENTILE.INC).
 * Returns null if input array is empty.
 */
export function calculateQuantileLinear(
  sortedAsc: readonly number[],
  p: number
): number | null {
  const n = sortedAsc.length;
  if (n === 0) return null;
  if (n === 1) return sortedAsc[0]!;
  const clamped = Math.max(0, Math.min(1, p));
  const pos = clamped * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return Number((sortedAsc[lo]! + (sortedAsc[hi]! - sortedAsc[lo]!) * frac).toFixed(6));
}

export interface IndicatorDistributionStats {
  readonly count: number;
  readonly validCount: number;
  readonly missingCount: number;
  readonly mean: number | null;
  readonly median: number | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly range: number | null;
  readonly q1: number | null;
  readonly q2: number | null;
  readonly q3: number | null;
  readonly iqr: number | null;
  /** Population variance (divisor N). */
  readonly variancePop: number | null;
  /** Population standard deviation (sqrt(variancePop)). */
  readonly sdPop: number | null;
  /** Coefficient of variation (%) = (sdPop / |mean|) * 100. */
  readonly cvPct: number | null;
  /** Tukey lower outlier fence: Q1 - 1.5 * IQR. */
  readonly lowerFence: number | null;
  /** Tukey upper outlier fence: Q3 + 1.5 * IQR. */
  readonly upperFence: number | null;
}

/**
 * Computes full descriptive central tendency, dispersion, quartile, and Tukey fence
 * statistics for any numeric array without mutating input or coercing nulls to zero.
 */
export function computeIndicatorDistributionStats(
  values: readonly (number | null | undefined)[]
): IndicatorDistributionStats {
  const valid = filterFinite(values);
  const count = values.length;
  const validCount = valid.length;
  const missingCount = count - validCount;

  if (validCount === 0) {
    return Object.freeze({
      count,
      validCount: 0,
      missingCount,
      mean: null,
      median: null,
      min: null,
      max: null,
      range: null,
      q1: null,
      q2: null,
      q3: null,
      iqr: null,
      variancePop: null,
      sdPop: null,
      cvPct: null,
      lowerFence: null,
      upperFence: null,
    });
  }

  const sorted = [...valid].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const meanRaw = sum / validCount;
  const minVal = sorted[0]!;
  const maxVal = sorted[validCount - 1]!;
  const q1 = calculateQuantileLinear(sorted, 0.25);
  const q2 = calculateQuantileLinear(sorted, 0.5);
  const q3 = calculateQuantileLinear(sorted, 0.75);
  const iqr = q1 !== null && q3 !== null ? Number((q3 - q1).toFixed(6)) : null;

  const varianceRaw =
    sorted.reduce((acc, v) => acc + (v - meanRaw) ** 2, 0) / validCount;
  const sdRaw = Math.sqrt(varianceRaw);
  const cvRaw = meanRaw !== 0 ? (sdRaw / Math.abs(meanRaw)) * 100 : null;

  const lowerFence =
    q1 !== null && iqr !== null ? Number((q1 - 1.5 * iqr).toFixed(6)) : null;
  const upperFence =
    q3 !== null && iqr !== null ? Number((q3 + 1.5 * iqr).toFixed(6)) : null;

  return Object.freeze({
    count,
    validCount,
    missingCount,
    mean: Number(meanRaw.toFixed(6)),
    median: q2,
    min: minVal,
    max: maxVal,
    range: Number((maxVal - minVal).toFixed(6)),
    q1,
    q2,
    q3,
    iqr,
    variancePop: Number(varianceRaw.toFixed(6)),
    sdPop: Number(sdRaw.toFixed(6)),
    cvPct: cvRaw !== null ? Number(cvRaw.toFixed(4)) : null,
    lowerFence,
    upperFence,
  });
}

export interface NationalHistogramBin {
  readonly label: string;
  readonly start: number;
  readonly end: number;
  readonly count: number;
  readonly provinces: readonly string[];
}

export function buildNationalHistogramBins(
  indicatorId: IndicatorId,
  binCount = 6
): readonly NationalHistogramBin[] {
  const obs = getNationalObservations2025(indicatorId).filter(
    (o): o is typeof o & { readonly value: number } =>
      o.value !== null && Number.isFinite(o.value)
  );
  if (obs.length === 0 || binCount < 1) return [];

  const vals = obs.map((o) => o.value);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = maxVal - minVal;

  if (span === 0) {
    return Object.freeze([
      Object.freeze({
        label: formatIndicatorNumeric(minVal, indicatorId),
        start: minVal,
        end: maxVal,
        count: obs.length,
        provinces: Object.freeze(obs.map((o) => o.province_name)),
      }),
    ]);
  }

  const step = span / binCount;
  const bins: {
    start: number;
    end: number;
    provinces: string[];
  }[] = Array.from({ length: binCount }, (_, i) => ({
    start: minVal + i * step,
    end: i === binCount - 1 ? maxVal : minVal + (i + 1) * step,
    provinces: [],
  }));

  for (const row of obs) {
    const rawIdx = Math.floor((row.value - minVal) / step);
    const idx = Math.min(binCount - 1, Math.max(0, rawIdx));
    bins[idx]!.provinces.push(row.province_name);
  }

  return Object.freeze(
    bins.map((b) =>
      Object.freeze({
        label: `${formatIndicatorNumeric(b.start, indicatorId)}–${formatIndicatorNumeric(b.end, indicatorId)}`,
        start: Number(b.start.toFixed(4)),
        end: Number(b.end.toFixed(4)),
        count: b.provinces.length,
        provinces: Object.freeze(b.provinces.sort((a, c) => a.localeCompare(c, "id-ID"))),
      })
    )
  );
}

export interface BenchmarkSplitSummary {
  readonly indicatorId: IndicatorId;
  readonly officialIndonesiaValue: number | null;
  readonly simpleMean38: number | null;
  readonly diffSimpleMinusOfficial: number | null;
  readonly aboveOfficialCount: number;
  readonly equalOfficialCount: number;
  readonly belowOfficialCount: number;
  readonly aboveSimpleMeanCount: number;
  readonly belowSimpleMeanCount: number;
}

export function computeBenchmarkSplit(
  indicatorId: IndicatorId
): BenchmarkSplitSummary {
  const obs = getNationalObservations2025(indicatorId).filter(
    (o): o is typeof o & { readonly value: number } =>
      o.value !== null && Number.isFinite(o.value)
  );
  const benchVal = getNationalReferenceBenchmark(indicatorId)?.value ?? null;
  const stats = computeIndicatorDistributionStats(obs.map((o) => o.value));

  let aboveOfficial = 0;
  let equalOfficial = 0;
  let belowOfficial = 0;
  let aboveMean = 0;
  let belowMean = 0;

  for (const row of obs) {
    if (benchVal !== null) {
      if (row.value > benchVal) aboveOfficial += 1;
      else if (row.value < benchVal) belowOfficial += 1;
      else equalOfficial += 1;
    }
    if (stats.mean !== null) {
      if (row.value > stats.mean) aboveMean += 1;
      else if (row.value < stats.mean) belowMean += 1;
    }
  }

  return Object.freeze({
    indicatorId,
    officialIndonesiaValue: benchVal,
    simpleMean38: stats.mean,
    diffSimpleMinusOfficial:
      stats.mean !== null && benchVal !== null
        ? Number((stats.mean - benchVal).toFixed(6))
        : null,
    aboveOfficialCount: aboveOfficial,
    equalOfficialCount: equalOfficial,
    belowOfficialCount: belowOfficial,
    aboveSimpleMeanCount: aboveMean,
    belowSimpleMeanCount: belowMean,
  });
}

export interface NationalOutlierEntry {
  readonly provinceBpsCode: string;
  readonly provinceName: string;
  readonly value: number;
  readonly side: "low" | "high";
  readonly fenceValue: number;
}

export function detectNationalOutliers(
  indicatorId: IndicatorId
): {
  readonly stats: IndicatorDistributionStats;
  readonly outliers: readonly NationalOutlierEntry[];
} {
  const obs = getNationalObservations2025(indicatorId).filter(
    (o): o is typeof o & { readonly value: number } =>
      o.value !== null && Number.isFinite(o.value)
  );
  const stats = computeIndicatorDistributionStats(obs.map((o) => o.value));
  const outliers: NationalOutlierEntry[] = [];

  if (stats.lowerFence !== null && stats.upperFence !== null) {
    for (const row of obs) {
      if (row.value < stats.lowerFence) {
        outliers.push(
          Object.freeze({
            provinceBpsCode: row.province_bps_code,
            provinceName: row.province_name,
            value: row.value,
            side: "low",
            fenceValue: stats.lowerFence,
          })
        );
      } else if (row.value > stats.upperFence) {
        outliers.push(
          Object.freeze({
            provinceBpsCode: row.province_bps_code,
            provinceName: row.province_name,
            value: row.value,
            side: "high",
            fenceValue: stats.upperFence,
          })
        );
      }
    }
  }

  return Object.freeze({
    stats,
    outliers: Object.freeze(outliers.sort((a, b) => b.value - a.value)),
  });
}

export type NationalInsightRuleType =
  | "highest_lowest"
  | "largest_gap"
  | "province_distribution"
  | "benchmark_comparison"
  | "island_group_comparison"
  | "indicator_dispersion"
  | "unusual_values"
  | "cross_indicator_patterns";

export interface StructuredInsightProvinceRef {
  readonly bpsCode: string;
  readonly name: string;
  readonly value: number;
  readonly formattedValue: string;
}

/**
 * AI-ready deterministic insight record separating structured numeric `metrics`
 * from generated `narrative` copy.
 */
export interface GeneratedNationalInsight {
  readonly id: string;
  readonly ruleType: NationalInsightRuleType;
  readonly indicatorId: IndicatorId | "all";
  readonly title: string;
  readonly narrative: string;
  readonly referencePeriod: string;
  readonly relatedProvinces: readonly StructuredInsightProvinceRef[];
  readonly metrics: Readonly<Record<string, number | string | null>>;
  readonly calculationMethod: string;
  readonly sourceTableName: string;
  readonly sourceUrl: string;
  readonly containsCausalClaim: false;
}

export interface NationalIndicatorProfileBundle {
  readonly indicatorId: IndicatorId;
  readonly officialName: string;
  readonly shortLabel: string;
  readonly displayUnit: "%" | "Tahun";
  readonly referencePeriod: string;
  readonly sourceTableName: string;
  readonly sourceUrl: string;
  readonly stats: IndicatorDistributionStats;
  readonly benchmark: BenchmarkSplitSummary;
  readonly histogram: readonly NationalHistogramBin[];
  readonly outliers: readonly NationalOutlierEntry[];
  readonly top5: readonly {
    readonly bpsCode: string;
    readonly name: string;
    readonly rank: number | null;
    readonly value: number | null;
    readonly formatted: string;
  }[];
  readonly bottom5: readonly {
    readonly bpsCode: string;
    readonly name: string;
    readonly rank: number | null;
    readonly value: number | null;
    readonly formatted: string;
  }[];
}

export function getNationalIndicatorProfileBundle(
  indicatorId: IndicatorId
): NationalIndicatorProfileBundle {
  const def = INDICATOR_DEFINITIONS[indicatorId];
  const bench = getNationalReferenceBenchmark(indicatorId);
  const ranking = getNationalIndicatorRanking(indicatorId);
  const { stats, outliers } = detectNationalOutliers(indicatorId);
  const benchmark = computeBenchmarkSplit(indicatorId);
  const histogram = buildNationalHistogramBins(indicatorId, 6);

  const mapRow = (r: (typeof ranking)[number]) =>
    Object.freeze({
      bpsCode: r.provinceBpsCode,
      name: r.provinceName,
      rank: r.rank,
      value: r.value,
      formatted: formatIndicatorValue(r.value, indicatorId, r.rawValuePrecision),
    });

  return Object.freeze({
    indicatorId,
    officialName: def.officialName,
    shortLabel: def.shortLabel,
    displayUnit: def.displayUnit,
    referencePeriod: bench?.reference_period ?? "2025",
    sourceTableName: bench?.source_table_name ?? "",
    sourceUrl: bench?.source_url ?? "",
    stats,
    benchmark,
    histogram,
    outliers,
    top5: Object.freeze(ranking.slice(0, 5).map(mapRow)),
    bottom5: Object.freeze(ranking.slice(-5).reverse().map(mapRow)),
  });
}

function fmtSigned(val: number | null, indId: IndicatorId): string {
  if (val === null) return "N/A";
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
  const sign = val > 0 ? "+" : val < 0 ? "\u2212" : "";
  return `${sign}${formatIndicatorNumeric(Math.abs(val), indId)} ${unitShort}`;
}

/**
 * Generates all 8 rule-based deterministic insights across the 2025 national dataset.
 */
export function generateNationalInsights(
  focusIndicator: IndicatorId = "kemiskinan"
): readonly GeneratedNationalInsight[] {
  const bundle = getNationalIndicatorProfileBundle(focusIndicator);
  const allBundles = INDICATOR_IDS.map((id) => getNationalIndicatorProfileBundle(id));
  const unitShort = focusIndicator === "kemiskinan" ? "pp" : "Tahun";
  const ranking = getNationalIndicatorRanking(focusIndicator);
  const sortedDesc = [...ranking]
    .filter((r): r is typeof r & { readonly value: number } => r.value !== null)
    .sort((a, b) => b.value - a.value);
  const highest = sortedDesc[0] ?? null;
  const lowest = sortedDesc[sortedDesc.length - 1] ?? null;

  // Rule 2: Widest relative dispersion across all 3 indicators (by CV %)
  const byCvDesc = [...allBundles].sort(
    (a, b) => (b.stats.cvPct ?? 0) - (a.stats.cvPct ?? 0)
  );
  const widestInd = byCvDesc[0]!;
  const narrowestInd = byCvDesc[byCvDesc.length - 1]!;

  // Rule 5: Island-group extremes
  const islandRows = [...getNationalRegionalDistribution(focusIndicator)]
    .filter((r) => r.simpleMean !== null)
    .sort((a, b) => (b.simpleMean ?? 0) - (a.simpleMean ?? 0));
  const topIsland = islandRows[0] ?? null;
  const lowIsland = islandRows[islandRows.length - 1] ?? null;
  const islandGap =
    topIsland?.simpleMean !== null &&
    topIsland?.simpleMean !== undefined &&
    lowIsland?.simpleMean !== null &&
    lowIsland?.simpleMean !== undefined
      ? Number((topIsland.simpleMean - lowIsland.simpleMean).toFixed(4))
      : null;

  // Rule 8: Strongest descriptive correlation pair
  const corrs = [
    getNationalPairwiseCorrelation("kemiskinan", "uhh"),
    getNationalPairwiseCorrelation("rls", "uhh"),
    getNationalPairwiseCorrelation("kemiskinan", "rls"),
  ].sort((a, b) => Math.abs(b.pearsonR ?? 0) - Math.abs(a.pearsonR ?? 0));
  const strongestCorr = corrs[0]!;

  const insights: GeneratedNationalInsight[] = [
    {
      id: `nat-hl-${focusIndicator}`,
      ruleType: "highest_lowest",
      indicatorId: focusIndicator,
      title: `Ekstrem Tertinggi & Terendah ${bundle.shortLabel}`,
      narrative:
        highest && lowest && bundle.stats.range !== null
          ? `${highest.provinceName} mencatat nilai tertinggi (${formatIndicatorValue(highest.value, focusIndicator, highest.rawValuePrecision)}), sedangkan ${lowest.provinceName} terendah (${formatIndicatorValue(lowest.value, focusIndicator, lowest.rawValuePrecision)}) — selisih ${formatIndicatorNumeric(bundle.stats.range, focusIndicator)} ${unitShort}.`
          : "Data ekstrem tidak tersedia.",
      referencePeriod: bundle.referencePeriod,
      relatedProvinces: [
        ...(highest
          ? [
              {
                bpsCode: highest.provinceBpsCode,
                name: highest.provinceName,
                value: highest.value,
                formattedValue: formatIndicatorValue(
                  highest.value,
                  focusIndicator,
                  highest.rawValuePrecision
                ),
              },
            ]
          : []),
        ...(lowest
          ? [
              {
                bpsCode: lowest.provinceBpsCode,
                name: lowest.provinceName,
                value: lowest.value,
                formattedValue: formatIndicatorValue(
                  lowest.value,
                  focusIndicator,
                  lowest.rawValuePrecision
                ),
              },
            ]
          : []),
      ],
      metrics: {
        max: bundle.stats.max,
        min: bundle.stats.min,
        range: bundle.stats.range,
      },
      calculationMethod: "Selisih maksimum dikurangi minimum dari 38 observasi terverifikasi.",
      sourceTableName: bundle.sourceTableName,
      sourceUrl: bundle.sourceUrl,
      containsCausalClaim: false,
    },
    {
      id: "nat-largest-gap",
      ruleType: "largest_gap",
      indicatorId: "all",
      title: "Kesenjangan Relatif Terbesar Lintas 3 Indikator",
      narrative: `${widestInd.shortLabel} memiliki dispersi relatif tertinggi (CV ${widestInd.stats.cvPct !== null ? `${widestInd.stats.cvPct.toFixed(2).replace(".", ",")}%` : "N/A"}, rentang ${widestInd.stats.range !== null ? formatIndicatorNumeric(widestInd.stats.range, widestInd.indicatorId) : "N/A"} ${widestInd.indicatorId === "kemiskinan" ? "pp" : "Tahun"}), jauh di atas ${narrowestInd.shortLabel} (CV ${narrowestInd.stats.cvPct !== null ? `${narrowestInd.stats.cvPct.toFixed(2).replace(".", ",")}%` : "N/A"}).`,
      referencePeriod: "2025",
      relatedProvinces: [],
      metrics: {
        widestIndicator: widestInd.indicatorId,
        widestCvPct: widestInd.stats.cvPct,
        narrowestIndicator: narrowestInd.indicatorId,
        narrowestCvPct: narrowestInd.stats.cvPct,
      },
      calculationMethod: "Perbandingan Coefficient of Variation (CV = SD populasi ÷ rata-rata × 100%).",
      sourceTableName: "BPS RI — Kemiskinan Maret 2025, RLS 2025, UHH LF SP2020 2025",
      sourceUrl: widestInd.sourceUrl,
      containsCausalClaim: false,
    },
    {
      id: `nat-dist-${focusIndicator}`,
      ruleType: "province_distribution",
      indicatorId: focusIndicator,
      title: `Sebaran Kuartil ${bundle.shortLabel} (Q1–Q3)`,
      narrative: `Separuh tengah provinsi (Q1–Q3) berada pada rentang ${bundle.stats.q1 !== null ? formatIndicatorValue(bundle.stats.q1, focusIndicator) : "N/A"} hingga ${bundle.stats.q3 !== null ? formatIndicatorValue(bundle.stats.q3, focusIndicator) : "N/A"} (median ${bundle.stats.median !== null ? formatIndicatorValue(bundle.stats.median, focusIndicator) : "N/A"}, IQR ${bundle.stats.iqr !== null ? formatIndicatorNumeric(bundle.stats.iqr, focusIndicator) : "N/A"} ${unitShort}).`,
      referencePeriod: bundle.referencePeriod,
      relatedProvinces: [],
      metrics: {
        q1: bundle.stats.q1,
        q2: bundle.stats.q2,
        q3: bundle.stats.q3,
        iqr: bundle.stats.iqr,
      },
      calculationMethod: "Interpolasi linier kuartil R-7 (PERCENTILE.INC) pada 38 provinsi terurut.",
      sourceTableName: bundle.sourceTableName,
      sourceUrl: bundle.sourceUrl,
      containsCausalClaim: false,
    },
    {
      id: `nat-bench-${focusIndicator}`,
      ruleType: "benchmark_comparison",
      indicatorId: focusIndicator,
      title: `Posisi Provinsi terhadap Benchmark Resmi BPS vs Rata-rata 38`,
      narrative: `Dibandingkan angka resmi Indonesia BPS (${bundle.benchmark.officialIndonesiaValue !== null ? formatIndicatorValue(bundle.benchmark.officialIndonesiaValue, focusIndicator) : "N/A"}), sebanyak ${bundle.benchmark.aboveOfficialCount} provinsi berada di atas dan ${bundle.benchmark.belowOfficialCount} di bawah. Rata-rata sederhana 38 provinsi adalah ${bundle.benchmark.simpleMean38 !== null ? formatIndicatorValue(bundle.benchmark.simpleMean38, focusIndicator) : "N/A"} (selisih ${fmtSigned(bundle.benchmark.diffSimpleMinusOfficial, focusIndicator)} dari angka resmi berbobot penduduk).`,
      referencePeriod: bundle.referencePeriod,
      relatedProvinces: [],
      metrics: {
        officialIndonesia: bundle.benchmark.officialIndonesiaValue,
        simpleMean38: bundle.benchmark.simpleMean38,
        diffSimpleMinusOfficial: bundle.benchmark.diffSimpleMinusOfficial,
        aboveOfficialCount: bundle.benchmark.aboveOfficialCount,
        belowOfficialCount: bundle.benchmark.belowOfficialCount,
      },
      calculationMethod: "Perhitungan jumlah absolut provinsi terhadap nilai resmi BPS Indonesia dan rata-rata aritmetika N = 38.",
      sourceTableName: bundle.sourceTableName,
      sourceUrl: bundle.sourceUrl,
      containsCausalClaim: false,
    },
    {
      id: `nat-island-${focusIndicator}`,
      ruleType: "island_group_comparison",
      indicatorId: focusIndicator,
      title: `Perbandingan Kelompok Pulau — ${bundle.shortLabel}`,
      narrative:
        topIsland && lowIsland && islandGap !== null
          ? `Rata-rata sederhana tertinggi tercatat di ${topIsland.islandGroup} (${formatIndicatorValue(topIsland.simpleMean, focusIndicator)}, ${topIsland.provinceCount} provinsi), sedangkan terendah di ${lowIsland.islandGroup} (${formatIndicatorValue(lowIsland.simpleMean, focusIndicator)}, ${lowIsland.provinceCount} provinsi) — selisih ${formatIndicatorNumeric(islandGap, focusIndicator)} ${unitShort}.`
          : "Data kelompok pulau tidak tersedia.",
      referencePeriod: bundle.referencePeriod,
      relatedProvinces: [],
      metrics: {
        highestIsland: topIsland?.islandGroup ?? null,
        highestIslandMean: topIsland?.simpleMean ?? null,
        lowestIsland: lowIsland?.islandGroup ?? null,
        lowestIslandMean: lowIsland?.simpleMean ?? null,
        islandGap,
      },
      calculationMethod: "Rata-rata aritmetika sederhana provinsi per kelompok pulau (bukan berbobot penduduk).",
      sourceTableName: bundle.sourceTableName,
      sourceUrl: bundle.sourceUrl,
      containsCausalClaim: false,
    },
    {
      id: `nat-disp-${focusIndicator}`,
      ruleType: "indicator_dispersion",
      indicatorId: focusIndicator,
      title: `Dispersi Statistik ${bundle.shortLabel} (SD, Varians, CV)`,
      narrative: `Simpangan baku populasi (pembagi N = 38) sebesar ${bundle.stats.sdPop !== null ? formatIndicatorNumeric(bundle.stats.sdPop, focusIndicator) : "N/A"} ${unitShort} (varians ${bundle.stats.variancePop !== null ? bundle.stats.variancePop.toFixed(4).replace(".", ",") : "N/A"}) menghasilkan koefisien variasi ${bundle.stats.cvPct !== null ? `${bundle.stats.cvPct.toFixed(2).replace(".", ",")}%` : "N/A"}.`,
      referencePeriod: bundle.referencePeriod,
      relatedProvinces: [],
      metrics: {
        sdPop: bundle.stats.sdPop,
        variancePop: bundle.stats.variancePop,
        cvPct: bundle.stats.cvPct,
      },
      calculationMethod: "Varians populasi Σ(xᵢ − μ)² ÷ N dan SD populasi √varians (N = 38 cakupan lengkap).",
      sourceTableName: bundle.sourceTableName,
      sourceUrl: bundle.sourceUrl,
      containsCausalClaim: false,
    },
    {
      id: `nat-outlier-${focusIndicator}`,
      ruleType: "unusual_values",
      indicatorId: focusIndicator,
      title: `Deteksi Nilai Statistik Ekstrem (Batas Tukey 1,5×IQR)`,
      narrative:
        bundle.outliers.length > 0
          ? `Terdeteksi ${bundle.outliers.length} provinsi di luar pagar Tukey 1,5×IQR (${bundle.stats.lowerFence !== null ? formatIndicatorNumeric(bundle.stats.lowerFence, focusIndicator) : "N/A"} s.d. ${bundle.stats.upperFence !== null ? formatIndicatorNumeric(bundle.stats.upperFence, focusIndicator) : "N/A"}): ${bundle.outliers.map((o) => `${o.provinceName} (${formatIndicatorValue(o.value, focusIndicator)})`).join(", ")}. Seluruh nilai ini adalah observasi resmi BPS yang valid, bukan kesalahan data.`
          : `Tidak ditemukan provinsi di luar pagar Tukey 1,5×IQR (${bundle.stats.lowerFence !== null ? formatIndicatorNumeric(bundle.stats.lowerFence, focusIndicator) : "N/A"} s.d. ${bundle.stats.upperFence !== null ? formatIndicatorNumeric(bundle.stats.upperFence, focusIndicator) : "N/A"}) untuk ${bundle.shortLabel}.`,
      referencePeriod: bundle.referencePeriod,
      relatedProvinces: bundle.outliers.map((o) => ({
        bpsCode: o.provinceBpsCode,
        name: o.provinceName,
        value: o.value,
        formattedValue: formatIndicatorValue(o.value, focusIndicator),
      })),
      metrics: {
        outlierCount: bundle.outliers.length,
        lowerFence: bundle.stats.lowerFence,
        upperFence: bundle.stats.upperFence,
      },
      calculationMethod: "Pagar Tukey standar: batas bawah Q1 − 1,5×IQR dan batas atas Q3 + 1,5×IQR.",
      sourceTableName: bundle.sourceTableName,
      sourceUrl: bundle.sourceUrl,
      containsCausalClaim: false,
    },
    {
      id: "nat-cross-pattern",
      ruleType: "cross_indicator_patterns",
      indicatorId: "all",
      title: "Pola Statistik Lintas Tiga Indikator",
      narrative: `Asosiasi linier terkuat di antara tiga pasangan indikator tahun 2025 adalah ${strongestCorr.label} (Pearson r = ${strongestCorr.pearsonR !== null ? strongestCorr.pearsonR.toFixed(4).replace(".", ",").replace("-", "\u2212") : "N/A"}, n = 38 provinsi). Pola ini bersifat deskriptif dan tidak membuktikan hubungan sebab-akibat.`,
      referencePeriod: "2025",
      relatedProvinces: [],
      metrics: {
        strongestPair: strongestCorr.label,
        pearsonR: strongestCorr.pearsonR,
        n: strongestCorr.n,
      },
      calculationMethod: "Korelasi linier Pearson antar nilai provinsi berpasangan (n = 38, snapshot 2025).",
      sourceTableName: "BPS RI — Dataset Gabungan 3 Indikator Nasional 2025",
      sourceUrl: bundle.sourceUrl,
      containsCausalClaim: false,
    },
  ];

  return Object.freeze(insights);
}
