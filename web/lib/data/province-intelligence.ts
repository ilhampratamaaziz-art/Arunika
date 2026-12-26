/**
 * ARUNIKA — Province Intelligence Profile Engine (Phase 7C)
 *
 * Pure deterministic aggregation over the verified 2025 national BPS dataset
 * (38 provinces × 3 indicators = 114 observations) reusing Phase 7B statistics.
 *
 * Guarantees:
 * - Zero fabricated historical trends for non-Lampung provinces.
 * - Explicit separation between Official BPS Indonesia Benchmark and Simple Mean 38.
 * - Descriptive quartile-based position labels only (never subjective "maju"/"tertinggal").
 * - Exact BPS vs Kemendagri code separation (especially the 6 Papua provinces).
 * - Zero causal claims.
 */

import type { IndicatorId } from "@/types/data.types";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import {
  getNationalIndicatorRanking,
  getNationalObservation2025,
  getNationalProvinces2025,
  getNationalReferenceBenchmark,
} from "@/lib/data/national-dataset";
import {
  computeIndicatorDistributionStats,
  getNationalIndicatorProfileBundle,
  type IndicatorDistributionStats,
} from "@/lib/data/national-insight-engine";
import { PAPUA_EXPANSION_BPS_CODES } from "@/lib/data/national-insights";

const INDICATOR_IDS: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];

export interface CompactProvinceRef {
  readonly bpsCode: string;
  readonly kemendagriCode: string;
  readonly name: string;
  readonly islandGroup: string;
}

export interface IslandPeerRow {
  readonly bpsCode: string;
  readonly name: string;
  readonly value: number | null;
  readonly formattedValue: string;
  readonly nationalRank: number | null;
  readonly islandRank: number | null;
  readonly isCurrent: boolean;
}

export interface ProvinceIndicatorIntelligence {
  readonly indicatorId: IndicatorId;
  readonly officialName: string;
  readonly shortLabel: string;
  readonly displayUnit: "%" | "Tahun";
  readonly unitShort: "pp" | "Tahun";
  readonly referencePeriod: string;
  readonly value: number | null;
  readonly rawPrecision: string | null;
  readonly formattedValue: string;
  readonly methodology: string;
  readonly sourceTableName: string;
  readonly sourceUrl: string;
  readonly lastUpdated: string;
  readonly retrievalDate: string;
  readonly rank: number | null;
  readonly totalRanked: number;
  readonly rankDirectionNote: string;
  readonly officialIndonesiaValue: number | null;
  readonly officialIndonesiaFormatted: string;
  readonly deltaFromOfficial: number | null;
  readonly simpleMean38: number | null;
  readonly simpleMean38Formatted: string;
  readonly deltaFromSimpleMean: number | null;
  readonly nationalStats: IndicatorDistributionStats;
  readonly deltaFromMedian: number | null;
  readonly positionLabel: string;
  readonly isOutlier: boolean;
  readonly islandGroupName: string;
  readonly islandCount: number;
  readonly islandRank: number | null;
  readonly islandSimpleMean: number | null;
  readonly islandMin: number | null;
  readonly islandMax: number | null;
  readonly deltaFromIslandMean: number | null;
  readonly islandPeers: readonly IslandPeerRow[];
  readonly highestProvince: { readonly bpsCode: string; readonly name: string; readonly value: number; readonly formatted: string } | null;
  readonly lowestProvince: { readonly bpsCode: string; readonly name: string; readonly value: number; readonly formatted: string } | null;
  readonly deltaFromHighest: number | null;
  readonly deltaFromLowest: number | null;
  readonly insights: readonly { readonly title: string; readonly text: string }[];
}

export interface ProvinceIntelligenceProfile {
  readonly province: CompactProvinceRef & {
    readonly officialBpsName: string;
    readonly isPapuaExpansion: boolean;
    readonly isLampung: boolean;
  };
  readonly allProvinces: readonly CompactProvinceRef[];
  readonly indicators: readonly ProvinceIndicatorIntelligence[];
}

function fmtSignedDelta(val: number | null, indId: IndicatorId): string {
  if (val === null) return "N/A";
  const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
  const sign = val > 0 ? "+" : val < 0 ? "\u2212" : "";
  return `${sign}${formatIndicatorNumeric(Math.abs(val), indId)} ${unitShort}`;
}

function getQuartilePositionLabel(
  value: number | null,
  stats: IndicatorDistributionStats
): { readonly label: string; readonly isOutlier: boolean } {
  if (value === null || stats.q1 === null || stats.q2 === null || stats.q3 === null) {
    return { label: "Tidak tersedia", isOutlier: false };
  }
  const isOutlier =
    (stats.lowerFence !== null && value < stats.lowerFence) ||
    (stats.upperFence !== null && value > stats.upperFence);

  let label: string;
  if (value < stats.q1) label = "Kuartil 1 (< Q1)";
  else if (value <= stats.q2) label = "Kuartil 2 (Q1–Median)";
  else if (value <= stats.q3) label = "Kuartil 3 (Median–Q3)";
  else label = "Kuartil 4 (> Q3)";

  if (isOutlier) label = `${label} · Pencilan 1,5×IQR`;
  return { label, isOutlier };
}

export function buildProvinceIntelligenceProfile(
  bpsCode: string
): ProvinceIntelligenceProfile | null {
  const provinces = getNationalProvinces2025();
  const province = provinces.find((p) => p.bps_code === bpsCode);
  if (!province) return null;

  const allProvinces: readonly CompactProvinceRef[] = Object.freeze(
    provinces.map((p) =>
      Object.freeze({
        bpsCode: p.bps_code,
        kemendagriCode: p.kemendagri_code,
        name: p.name,
        islandGroup: p.island_group,
      })
    )
  );

  const sameIslandProvs = provinces.filter(
    (p) => p.island_group === province.island_group
  );
  const sameIslandSet = new Set(sameIslandProvs.map((p) => p.bps_code));

  const indicators: ProvinceIndicatorIntelligence[] = INDICATOR_IDS.map((indId) => {
    const def = INDICATOR_DEFINITIONS[indId];
    const unitShort = indId === "kemiskinan" ? "pp" : "Tahun";
    const obs = getNationalObservation2025(bpsCode, indId);
    const bench = getNationalReferenceBenchmark(indId);
    const ranking = getNationalIndicatorRanking(indId);
    const bundle = getNationalIndicatorProfileBundle(indId);
    const stats = bundle.stats;

    const rankEntry = ranking.find((r) => r.provinceBpsCode === bpsCode) ?? null;
    const totalRanked = ranking.filter((r) => r.rank !== null).length;
    const val = obs?.value ?? null;
    const formattedValue = formatIndicatorValue(val, indId, obs?.raw_value_precision);

    const officialVal = bench?.value ?? null;
    const officialFormatted = formatIndicatorValue(officialVal, indId, bench?.raw_value_precision);
    const deltaFromOfficial =
      val !== null && officialVal !== null ? Number((val - officialVal).toFixed(6)) : null;

    const simpleMean = stats.mean;
    const simpleMeanFormatted = formatIndicatorValue(simpleMean, indId);
    const deltaFromSimpleMean =
      val !== null && simpleMean !== null ? Number((val - simpleMean).toFixed(6)) : null;

    const deltaFromMedian =
      val !== null && stats.median !== null ? Number((val - stats.median).toFixed(6)) : null;

    const { label: positionLabel, isOutlier } = getQuartilePositionLabel(val, stats);

    // Same-island group stats & ranking (reuses national ranking order!)
    const islandRanking = ranking.filter((r) => sameIslandSet.has(r.provinceBpsCode));
    const islandValidVals = islandRanking
      .map((r) => r.value)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const islandStats = computeIndicatorDistributionStats(islandValidVals);

    const islandPeers: IslandPeerRow[] = islandRanking.map((r, idx) => ({
      bpsCode: r.provinceBpsCode,
      name: r.provinceName,
      value: r.value,
      formattedValue: formatIndicatorValue(r.value, indId, r.rawValuePrecision),
      nationalRank: r.rank,
      islandRank: r.value !== null ? idx + 1 : null,
      isCurrent: r.provinceBpsCode === bpsCode,
    }));

    const currentIslandRank =
      islandPeers.find((r) => r.isCurrent)?.islandRank ?? null;
    const deltaFromIslandMean =
      val !== null && islandStats.mean !== null
        ? Number((val - islandStats.mean).toFixed(6))
        : null;

    // National highest & lowest value provinces
    const validDesc = [...ranking]
      .filter((r): r is typeof r & { readonly value: number } => r.value !== null)
      .sort((a, b) => b.value - a.value);
    const hi = validDesc[0] ?? null;
    const lo = validDesc[validDesc.length - 1] ?? null;

    const highestProvince = hi
      ? {
          bpsCode: hi.provinceBpsCode,
          name: hi.provinceName,
          value: hi.value,
          formatted: formatIndicatorValue(hi.value, indId, hi.rawValuePrecision),
        }
      : null;
    const lowestProvince = lo
      ? {
          bpsCode: lo.provinceBpsCode,
          name: lo.provinceName,
          value: lo.value,
          formatted: formatIndicatorValue(lo.value, indId, lo.rawValuePrecision),
        }
      : null;

    const deltaFromHighest =
      val !== null && highestProvince !== null
        ? Number((val - highestProvince.value).toFixed(6))
        : null;
    const deltaFromLowest =
      val !== null && lowestProvince !== null
        ? Number((val - lowestProvince.value).toFixed(6))
        : null;

    const rankDirectionNote =
      indId === "kemiskinan"
        ? "Peringkat #1 = persentase kemiskinan terendah (paling favorable)."
        : "Peringkat #1 = capaian tertinggi (paling favorable).";

    const insights: { readonly title: string; readonly text: string }[] = [
      {
        title: `Posisi vs Benchmark Nasional (${bench?.reference_period ?? "2025"})`,
        text: `${province.name} mencatat ${formattedValue} (peringkat #${rankEntry?.rank ?? "—"}/${totalRanked}). Nilai ini berselisih ${fmtSignedDelta(deltaFromOfficial, indId)} dari angka resmi BPS Indonesia (${officialFormatted}) dan ${fmtSignedDelta(deltaFromSimpleMean, indId)} dari rata-rata sederhana 38 provinsi (${simpleMeanFormatted}).`,
      },
      {
        title: "Posisi Kuartil & Median Nasional",
        text: `Pada distribusi 38 provinsi (Q1–Q3: ${formatIndicatorValue(stats.q1, indId)}–${formatIndicatorValue(stats.q3, indId)}), ${province.name} berada pada ${positionLabel}, dengan selisih ${fmtSignedDelta(deltaFromMedian, indId)} terhadap median nasional (${formatIndicatorValue(stats.median, indId)}).`,
      },
      {
        title: `Posisi dalam Kelompok Pulau ${province.island_group}`,
        text: `Di antara ${islandPeers.length} provinsi di ${province.island_group}, ${province.name} menempati peringkat #${currentIslandRank ?? "—"}/${islandPeers.length} (rata-rata sederhana pulau: ${formatIndicatorValue(islandStats.mean, indId)}, selisih ${fmtSignedDelta(deltaFromIslandMean, indId)}).`,
      },
    ];

    return Object.freeze({
      indicatorId: indId,
      officialName: def.officialName,
      shortLabel: def.shortLabel,
      displayUnit: def.displayUnit,
      unitShort,
      referencePeriod: obs?.reference_period ?? bench?.reference_period ?? "2025",
      value: val,
      rawPrecision: obs?.raw_value_precision ?? null,
      formattedValue,
      methodology: obs?.methodology ?? "",
      sourceTableName: obs?.source_table_name ?? bench?.source_table_name ?? "",
      sourceUrl: obs?.source_url ?? bench?.source_url ?? "",
      lastUpdated: obs?.last_updated ?? bench?.last_updated ?? "",
      retrievalDate: obs?.retrieval_date ?? bench?.retrieval_date ?? "",
      rank: rankEntry?.rank ?? null,
      totalRanked,
      rankDirectionNote,
      officialIndonesiaValue: officialVal,
      officialIndonesiaFormatted: officialFormatted,
      deltaFromOfficial,
      simpleMean38: simpleMean,
      simpleMean38Formatted: simpleMeanFormatted,
      deltaFromSimpleMean,
      nationalStats: stats,
      deltaFromMedian,
      positionLabel,
      isOutlier,
      islandGroupName: province.island_group,
      islandCount: islandPeers.length,
      islandRank: currentIslandRank,
      islandSimpleMean: islandStats.mean,
      islandMin: islandStats.min,
      islandMax: islandStats.max,
      deltaFromIslandMean,
      islandPeers: Object.freeze(islandPeers),
      highestProvince,
      lowestProvince,
      deltaFromHighest,
      deltaFromLowest,
      insights: Object.freeze(insights),
    });
  });

  return Object.freeze({
    province: Object.freeze({
      bpsCode: province.bps_code,
      kemendagriCode: province.kemendagri_code,
      name: province.name,
      officialBpsName: province.official_bps_name,
      islandGroup: province.island_group,
      isPapuaExpansion: PAPUA_EXPANSION_BPS_CODES.has(province.bps_code),
      isLampung: province.bps_code === "18",
    }),
    allProvinces,
    indicators: Object.freeze(indicators),
  });
}
