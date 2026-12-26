/**
 * ARUNIKA — Development Priority Simulator (Phase 7D)
 *
 * Pure deterministic, client-safe descriptive simulator exploring how varying
 * weights across 3 verified 2025 BPS indicators (Kemiskinan, RLS, UHH) alters
 * the relative priority ordering of all 38 Indonesian provinces.
 *
 * Methodological safeguards:
 * - Min-Max Normalization with explicit priority direction:
 *     - Kemiskinan (higher value = higher relative priority): (x - min) / (max - min)
 *     - RLS (lower value = higher relative priority):         (max - x) / (max - min)
 *     - UHH (lower value = higher relative priority):         (max - x) / (max - min)
 * - Zero-range safeguard: returns 0 deterministically when max === min.
 * - Weight validation: non-negative, finite, sum > 0 (target = 100%). Invalid
 *   inputs safely fall back to the balanced baseline (1/3, 1/3, 1/3).
 * - Standard competition ranking (1, 2, 2, 4) with deterministic tie-breaker
 *   by BPS code ascending (epsilon = 1e-9).
 * - Strictly descriptive simulation output ("Hasil Simulasi"), NEVER official
 *   policy priority decisions or causal predictions.
 */

import type { IndicatorId } from "@/types/data.types";
import { getNationalObservations2025, getNationalProvinces2025 } from "@/lib/data/national-dataset";

export type PriorityPresetId = "balanced" | "poverty_focus" | "human_dev_focus";
export type PriorityDirection = "higher_is_priority" | "lower_is_priority";

export interface PriorityWeightsPct {
  readonly kemiskinan: number;
  readonly rls: number;
  readonly uhh: number;
}

export interface PriorityPresetDefinition {
  readonly id: PriorityPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly weightsPct: PriorityWeightsPct;
}

export const INDICATOR_PRIORITY_DIRECTIONS: Readonly<Record<IndicatorId, PriorityDirection>> =
  Object.freeze({
    kemiskinan: "higher_is_priority",
    rls: "lower_is_priority",
    uhh: "lower_is_priority",
  });

export const BALANCED_WEIGHTS_PCT: PriorityWeightsPct = Object.freeze({
  kemiskinan: 100 / 3,
  rls: 100 / 3,
  uhh: 100 / 3,
});

export const PRIORITY_PRESETS: readonly PriorityPresetDefinition[] = Object.freeze([
  Object.freeze({
    id: "balanced",
    label: "Seimbang",
    shortLabel: "Seimbang",
    description: "Ketiga indikator memiliki bobot setara (masing-masing 1/3 atau 33,3%).",
    weightsPct: BALANCED_WEIGHTS_PCT,
  }),
  Object.freeze({
    id: "poverty_focus",
    label: "Fokus Kemiskinan",
    shortLabel: "Kemiskinan",
    description: "Menekankan tingkat kemiskinan (60%) dengan pendidikan dan kesehatan tetap positif (20% / 20%).",
    weightsPct: Object.freeze({ kemiskinan: 60, rls: 20, uhh: 20 }),
  }),
  Object.freeze({
    id: "human_dev_focus",
    label: "Fokus Pendidikan & Kesehatan",
    shortLabel: "RLS & UHH",
    description: "Menekankan RLS (40%) dan UHH (40%) dengan kemiskinan tetap diperhitungkan (20%).",
    weightsPct: Object.freeze({ kemiskinan: 20, rls: 40, uhh: 40 }),
  }),
]);

export interface PrioritySnapshotRow {
  readonly bpsCode: string;
  readonly name: string;
  readonly islandGroup: string;
  readonly kemiskinan: number | null;
  readonly rls: number | null;
  readonly uhh: number | null;
}

export interface ValidatedPriorityWeights {
  readonly normalized: Readonly<Record<IndicatorId, number>>;
  readonly weightsPct: PriorityWeightsPct;
  readonly rawSumPct: number;
  readonly isValid: boolean;
  readonly isExact100: boolean;
  readonly usedFallback: boolean;
  readonly validationNote: string | null;
}

export interface ProvinceSimulationEntry {
  readonly bpsCode: string;
  readonly name: string;
  readonly islandGroup: string;
  readonly rawValues: Readonly<Record<IndicatorId, number | null>>;
  readonly normalizedValues: Readonly<Record<IndicatorId, number | null>>;
  readonly priorityScore: number | null;
  readonly priorityScore100: number | null;
  readonly rank: number | null;
  readonly baselineScore: number | null;
  readonly baselineScore100: number | null;
  readonly baselineRank: number | null;
  /** Positive = moved UP toward rank #1 relative to Balanced baseline. */
  readonly rankDelta: number | null;
  readonly scoreDelta: number | null;
  readonly scoreDelta100: number | null;
}

export interface IndicatorBounds {
  readonly min: number;
  readonly max: number;
  readonly range: number;
}

export interface PrioritySensitivityInsight {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly metrics: Readonly<Record<string, number | string | null>>;
}

export interface PrioritySimulationResult {
  readonly activeWeights: ValidatedPriorityWeights;
  readonly matchedPresetId: PriorityPresetId | null;
  readonly bounds: Readonly<Record<IndicatorId, IndicatorBounds | null>>;
  readonly rows: readonly ProvinceSimulationEntry[];
  readonly top5: readonly ProvinceSimulationEntry[];
  readonly baselineTop5: readonly ProvinceSimulationEntry[];
  readonly largestRise: ProvinceSimulationEntry | null;
  readonly largestDrop: ProvinceSimulationEntry | null;
  readonly smallestChange: ProvinceSimulationEntry | null;
  readonly changedProvinceCount: number;
  readonly spearmanVsBaseline: number | null;
  readonly insights: readonly PrioritySensitivityInsight[];
}

const EPSILON = 1e-9;

/**
 * Min-Max normalization respecting priority direction.
 * - `higher_is_priority`: (x - min) / (max - min)
 * - `lower_is_priority`:  (max - x) / (max - min)
 * Returns `0` deterministically when `max === min`. Returns `null` for non-finite inputs.
 */
export function normalizeMinMax(
  value: number | null | undefined,
  min: number,
  max: number,
  direction: PriorityDirection
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  const range = max - min;
  if (range <= 0) return 0;
  const raw =
    direction === "higher_is_priority" ? (value - min) / range : (max - value) / range;
  const clamped = Math.max(0, Math.min(1, raw));
  return Number(clamped.toFixed(8));
}

/**
 * Validates and normalizes priority weights so they are non-negative and sum strictly to 1.
 * Any negative, non-finite, or zero-sum input safely falls back to the Balanced baseline.
 */
export function validatePriorityWeights(
  input: Partial<PriorityWeightsPct> | null | undefined
): ValidatedPriorityWeights {
  const k = Number(input?.kemiskinan);
  const r = Number(input?.rls);
  const u = Number(input?.uhh);

  const allFinite = Number.isFinite(k) && Number.isFinite(r) && Number.isFinite(u);
  const allNonNeg = allFinite && k >= 0 && r >= 0 && u >= 0;
  const rawSumPct = allFinite ? k + r + u : NaN;

  if (!allNonNeg || rawSumPct <= 0) {
    return Object.freeze({
      normalized: Object.freeze({
        kemiskinan: 1 / 3,
        rls: 1 / 3,
        uhh: 1 / 3,
      }),
      weightsPct: BALANCED_WEIGHTS_PCT,
      rawSumPct: Number.isFinite(rawSumPct) ? Number(rawSumPct.toFixed(4)) : 0,
      isValid: false,
      isExact100: false,
      usedFallback: true,
      validationNote:
        "Bobot harus berupa angka non-negatif dengan total lebih dari 0%. Sistem menggunakan fallback skenario Seimbang (1/3 masing-masing).",
    });
  }

  const isExact100 = Math.abs(rawSumPct - 100) <= 0.01;
  const normK = k / rawSumPct;
  const normR = r / rawSumPct;
  const normU = u / rawSumPct;

  return Object.freeze({
    normalized: Object.freeze({
      kemiskinan: normK,
      rls: normR,
      uhh: normU,
    }),
    weightsPct: Object.freeze({
      kemiskinan: Number((normK * 100).toFixed(4)),
      rls: Number((normR * 100).toFixed(4)),
      uhh: Number((normU * 100).toFixed(4)),
    }),
    rawSumPct: Number(rawSumPct.toFixed(4)),
    isValid: true,
    isExact100,
    usedFallback: false,
    validationNote: isExact100
      ? null
      : `Total bobot input (${rawSumPct.toFixed(1)}%) dinormalisasi secara proporsional menjadi tepat 100%.`,
  });
}

/**
 * Rebalances integer percentage sliders when one indicator weight changes so
 * the three weights always remain non-negative integers summing strictly to 100.
 */
export function rebalanceWeightsPct(
  current: PriorityWeightsPct,
  changedKey: IndicatorId,
  nextRawValue: number
): PriorityWeightsPct {
  const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(nextRawValue) ? nextRawValue : 0)));
  const remainder = 100 - clamped;
  const keys: IndicatorId[] = ["kemiskinan", "rls", "uhh"];
  const others = keys.filter((k) => k !== changedKey) as [IndicatorId, IndicatorId];

  const o0 = Math.max(0, current[others[0]]);
  const o1 = Math.max(0, current[others[1]]);
  const otherSum = o0 + o1;

  let next0: number;
  let next1: number;

  if (otherSum <= 0) {
    next0 = Math.floor(remainder / 2);
    next1 = remainder - next0;
  } else {
    next0 = Math.round((remainder * o0) / otherSum);
    next1 = remainder - next0;
  }

  const out: Record<IndicatorId, number> = {
    kemiskinan: 0,
    rls: 0,
    uhh: 0,
  };
  out[changedKey] = clamped;
  out[others[0]] = next0;
  out[others[1]] = next1;

  return Object.freeze(out);
}

/**
 * Extracts the immutable 38-province 2025 snapshot rows from the verified national dataset.
 */
export function getNationalPrioritySnapshotRows(): readonly PrioritySnapshotRow[] {
  const provinces = getNationalProvinces2025();
  const obs = getNationalObservations2025();
  const byProv = new Map<string, Partial<Record<IndicatorId, number | null>>>();

  for (const o of obs) {
    const bucket = byProv.get(o.province_bps_code) ?? {};
    bucket[o.indicator_id] = o.value;
    byProv.set(o.province_bps_code, bucket);
  }

  return Object.freeze(
    provinces.map((p) => {
      const vals = byProv.get(p.bps_code);
      return Object.freeze({
        bpsCode: p.bps_code,
        name: p.name,
        islandGroup: p.island_group,
        kemiskinan: vals?.kemiskinan ?? null,
        rls: vals?.rls ?? null,
        uhh: vals?.uhh ?? null,
      });
    })
  );
}

function computeIndicatorBounds(
  rows: readonly PrioritySnapshotRow[],
  indicatorId: IndicatorId
): IndicatorBounds | null {
  const valid: number[] = [];
  for (const r of rows) {
    const v = r[indicatorId];
    if (typeof v === "number" && Number.isFinite(v)) valid.push(v);
  }
  if (valid.length === 0) return null;
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  return Object.freeze({
    min,
    max,
    range: Number((max - min).toFixed(6)),
  });
}

function assignCompetitionRanks<T extends { readonly bpsCode: string; readonly score: number | null }>(
  items: readonly T[]
): { sorted: T[]; rankByCode: Map<string, number | null> } {
  const sorted = [...items].sort((a, b) => {
    if (a.score === null && b.score === null) return a.bpsCode.localeCompare(b.bpsCode);
    if (a.score === null) return 1;
    if (b.score === null) return -1;
    if (Math.abs(b.score - a.score) <= EPSILON) {
      return a.bpsCode.localeCompare(b.bpsCode);
    }
    return b.score - a.score;
  });

  const rankByCode = new Map<string, number | null>();
  let currentRank = 0;
  let prevScore: number | null = null;

  for (let i = 0; i < sorted.length; i += 1) {
    const item = sorted[i]!;
    if (item.score === null) {
      rankByCode.set(item.bpsCode, null);
      continue;
    }
    if (prevScore === null || Math.abs(prevScore - item.score) > EPSILON) {
      currentRank = i + 1;
      prevScore = item.score;
    }
    rankByCode.set(item.bpsCode, currentRank);
  }

  return { sorted, rankByCode };
}

function toAverageRanks(values: readonly number[]): number[] {
  const n = values.length;
  const order = values
    .map((value, idx) => ({ value, idx }))
    .sort((a, b) => b.value - a.value || a.idx - b.idx);

  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && Math.abs(order[j + 1]!.value - order[i]!.value) <= EPSILON) {
      j += 1;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) {
      ranks[order[k]!.idx] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

/**
 * Computes Spearman's rank correlation (ρ) as the Pearson correlation of
 * average (fractional) ranks — exact with and without tied values.
 * Returns `null` when n < 2 or either series has zero variance (all tied).
 */
export function computeSpearman(
  valuesA: readonly number[],
  valuesB: readonly number[]
): number | null {
  const n = valuesA.length;
  if (n < 2 || n !== valuesB.length) return null;

  const ranksA = toAverageRanks(valuesA);
  const ranksB = toAverageRanks(valuesB);

  const meanA = ranksA.reduce((acc, v) => acc + v, 0) / n;
  const meanB = ranksB.reduce((acc, v) => acc + v, 0) / n;

  let sumXY = 0;
  let sumX2 = 0;
  let sumY2 = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = ranksA[i]! - meanA;
    const dy = ranksB[i]! - meanB;
    sumXY += dx * dy;
    sumX2 += dx * dx;
    sumY2 += dy * dy;
  }

  const denom = Math.sqrt(sumX2 * sumY2);
  if (denom === 0) return null;
  return Number((sumXY / denom).toFixed(4));
}

function detectMatchingPreset(weights: ValidatedPriorityWeights): PriorityPresetId | null {
  for (const preset of PRIORITY_PRESETS) {
    const dK = Math.abs(weights.weightsPct.kemiskinan - preset.weightsPct.kemiskinan);
    const dR = Math.abs(weights.weightsPct.rls - preset.weightsPct.rls);
    const dU = Math.abs(weights.weightsPct.uhh - preset.weightsPct.uhh);
    if (dK <= 0.05 && dR <= 0.05 && dU <= 0.05) {
      return preset.id;
    }
  }
  return null;
}

/**
 * Formats a weight percentage cleanly for Indonesian prose (e.g. `33,3%` or `60%`).
 */
export function formatWeightPct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.05) {
    return `${Math.round(rounded)}%`;
  }
  return `${rounded.toFixed(1).replace(".", ",")}%`;
}

/**
 * Executes the full deterministic Development Priority Simulator over the provided
 * snapshot rows (defaults to the verified 38-province 2025 BPS dataset).
 */
export function runPrioritySimulation(
  weightsInput: Partial<PriorityWeightsPct> = BALANCED_WEIGHTS_PCT,
  snapshotRows?: readonly PrioritySnapshotRow[]
): PrioritySimulationResult {
  const data = snapshotRows ?? getNationalPrioritySnapshotRows();
  const activeWeights = validatePriorityWeights(weightsInput);
  const balancedWeights = validatePriorityWeights(BALANCED_WEIGHTS_PCT);

  const bounds: Record<IndicatorId, IndicatorBounds | null> = {
    kemiskinan: computeIndicatorBounds(data, "kemiskinan"),
    rls: computeIndicatorBounds(data, "rls"),
    uhh: computeIndicatorBounds(data, "uhh"),
  };

  const precomputed = data.map((row) => {
    const nK = bounds.kemiskinan
      ? normalizeMinMax(row.kemiskinan, bounds.kemiskinan.min, bounds.kemiskinan.max, INDICATOR_PRIORITY_DIRECTIONS.kemiskinan)
      : null;
    const nR = bounds.rls
      ? normalizeMinMax(row.rls, bounds.rls.min, bounds.rls.max, INDICATOR_PRIORITY_DIRECTIONS.rls)
      : null;
    const nU = bounds.uhh
      ? normalizeMinMax(row.uhh, bounds.uhh.min, bounds.uhh.max, INDICATOR_PRIORITY_DIRECTIONS.uhh)
      : null;

    const complete = nK !== null && nR !== null && nU !== null;
    const activeScore = complete
      ? Number(
          (
            activeWeights.normalized.kemiskinan * nK +
            activeWeights.normalized.rls * nR +
            activeWeights.normalized.uhh * nU
          ).toFixed(8)
        )
      : null;
    const baselineScore = complete
      ? Number(
          (
            balancedWeights.normalized.kemiskinan * nK +
            balancedWeights.normalized.rls * nR +
            balancedWeights.normalized.uhh * nU
          ).toFixed(8)
        )
      : null;

    return {
      row,
      normalizedValues: Object.freeze({ kemiskinan: nK, rls: nR, uhh: nU }),
      activeScore,
      baselineScore,
    };
  });

  const activeRanking = assignCompetitionRanks(
    precomputed.map((p) => ({ bpsCode: p.row.bpsCode, score: p.activeScore }))
  );
  const baselineRanking = assignCompetitionRanks(
    precomputed.map((p) => ({ bpsCode: p.row.bpsCode, score: p.baselineScore }))
  );

  const byCode = new Map(precomputed.map((p) => [p.row.bpsCode, p]));

  const rows: ProvinceSimulationEntry[] = activeRanking.sorted.map((s) => {
    const item = byCode.get(s.bpsCode)!;
    const rank = activeRanking.rankByCode.get(s.bpsCode) ?? null;
    const baselineRank = baselineRanking.rankByCode.get(s.bpsCode) ?? null;
    const rankDelta = rank !== null && baselineRank !== null ? baselineRank - rank : null;
    const scoreDelta =
      item.activeScore !== null && item.baselineScore !== null
        ? Number((item.activeScore - item.baselineScore).toFixed(8))
        : null;

    return Object.freeze({
      bpsCode: item.row.bpsCode,
      name: item.row.name,
      islandGroup: item.row.islandGroup,
      rawValues: Object.freeze({
        kemiskinan: item.row.kemiskinan,
        rls: item.row.rls,
        uhh: item.row.uhh,
      }),
      normalizedValues: item.normalizedValues,
      priorityScore: item.activeScore,
      priorityScore100: item.activeScore !== null ? Number((item.activeScore * 100).toFixed(2)) : null,
      rank,
      baselineScore: item.baselineScore,
      baselineScore100: item.baselineScore !== null ? Number((item.baselineScore * 100).toFixed(2)) : null,
      baselineRank,
      rankDelta,
      scoreDelta,
      scoreDelta100: scoreDelta !== null ? Number((scoreDelta * 100).toFixed(2)) : null,
    });
  });

  const baselineTop5: ProvinceSimulationEntry[] = baselineRanking.sorted
    .slice(0, 5)
    .map((s) => rows.find((r) => r.bpsCode === s.bpsCode)!)
    .filter(Boolean);

  const rankedRows = rows.filter(
    (r): r is ProvinceSimulationEntry & { readonly rank: number; readonly baselineRank: number; readonly rankDelta: number } =>
      r.rank !== null && r.baselineRank !== null && r.rankDelta !== null
  );

  const positiveMovers = [...rankedRows]
    .filter((r) => r.rankDelta > 0)
    .sort((a, b) => b.rankDelta - a.rankDelta || (b.scoreDelta ?? 0) - (a.scoreDelta ?? 0) || a.bpsCode.localeCompare(b.bpsCode));
  const negativeMovers = [...rankedRows]
    .filter((r) => r.rankDelta < 0)
    .sort((a, b) => a.rankDelta - b.rankDelta || (a.scoreDelta ?? 0) - (b.scoreDelta ?? 0) || a.bpsCode.localeCompare(b.bpsCode));

  const largestRise = positiveMovers[0] ?? null;
  const largestDrop = negativeMovers[0] ?? null;

  const smallestChange =
    rankedRows.length > 0
      ? [...rankedRows].sort(
          (a, b) =>
            Math.abs(a.rankDelta) - Math.abs(b.rankDelta) ||
            Math.abs(a.scoreDelta ?? 0) - Math.abs(b.scoreDelta ?? 0) ||
            a.rank - b.rank
        )[0]!
      : null;

  const changedProvinceCount = rankedRows.filter((r) => r.rankDelta !== 0).length;
  const spearmanVsBaseline = computeSpearman(
    rankedRows.map((r) => r.priorityScore as number),
    rankedRows.map((r) => r.baselineScore as number)
  );

  const top5 = rows.slice(0, 5);
  const top5NewEntrants = top5.filter(
    (r) => !baselineTop5.some((b) => b.bpsCode === r.bpsCode)
  );
  const matchedPresetId = detectMatchingPreset(activeWeights);

  const insights: PrioritySensitivityInsight[] = [
    {
      id: "sim-stability",
      title: "Stabilitas Urutan terhadap Skenario Seimbang",
      body:
        changedProvinceCount === 0
          ? `Seluruh ${rankedRows.length} provinsi berada pada urutan identik dengan baseline Seimbang (Spearman ρ = 1,0000).`
          : `Dengan bobot ${formatWeightPct(activeWeights.weightsPct.kemiskinan)} Kemiskinan, ${formatWeightPct(activeWeights.weightsPct.rls)} RLS, dan ${formatWeightPct(activeWeights.weightsPct.uhh)} UHH, sebanyak ${changedProvinceCount} dari ${rankedRows.length} provinsi berubah peringkat dibanding baseline Seimbang (korelasi urutan Spearman ρ = ${spearmanVsBaseline !== null ? spearmanVsBaseline.toFixed(4).replace(".", ",") : "N/A"}).`,
      metrics: {
        changedProvinceCount,
        totalProvinces: rankedRows.length,
        spearmanVsBaseline,
      },
    },
    {
      id: "sim-top5-shift",
      title: "Komposisi Lima Besar Prioritas Relatif",
      body:
        top5NewEntrants.length > 0
          ? `Lima besar skenario aktif dipimpin ${top5[0]?.name ?? "—"} (${top5[0]?.priorityScore100?.toFixed(2).replace(".", ",") ?? "—"} / 100). Provinsi yang masuk menggantikan posisi baseline Seimbang: ${top5NewEntrants.map((r) => `${r.name} (#${r.baselineRank} → #${r.rank})`).join(", ")}.`
          : `Komposisi lima besar skenario aktif tetap sama dengan baseline Seimbang, dipimpin ${top5[0]?.name ?? "—"} (${top5[0]?.priorityScore100?.toFixed(2).replace(".", ",") ?? "—"} / 100).`,
      metrics: {
        leaderName: top5[0]?.name ?? null,
        leaderScore100: top5[0]?.priorityScore100 ?? null,
        newEntrantCount: top5NewEntrants.length,
      },
    },
    {
      id: "sim-movers",
      title: "Pergerakan Peringkat Terbesar & Paling Stabil",
      body:
        largestRise && largestDrop
          ? `Kenaikan prioritas terbesar dialami ${largestRise.name} (+${largestRise.rankDelta} posisi, dari #${largestRise.baselineRank} ke #${largestRise.rank}), sedangkan penurunan terbesar dialami ${largestDrop.name} (${largestDrop.rankDelta} posisi, dari #${largestDrop.baselineRank} ke #${largestDrop.rank}). Hasil ini mencerminkan sensitivitas bobot matematis, bukan rekomendasi kebijakan resmi.`
          : `Tidak terdapat pergerakan peringkat antara skenario aktif dan baseline Seimbang. Geser bobot atau pilih preset lain untuk mengamati sensitivitas model.`,
      metrics: {
        largestRiseProvince: largestRise?.name ?? null,
        largestRiseDelta: largestRise?.rankDelta ?? 0,
        largestDropProvince: largestDrop?.name ?? null,
        largestDropDelta: largestDrop?.rankDelta ?? 0,
      },
    },
  ];

  return Object.freeze({
    activeWeights,
    matchedPresetId,
    bounds: Object.freeze(bounds),
    rows: Object.freeze(rows),
    top5: Object.freeze(top5),
    baselineTop5: Object.freeze(baselineTop5),
    largestRise,
    largestDrop,
    smallestChange,
    changedProvinceCount,
    spearmanVsBaseline,
    insights: Object.freeze(insights),
  });
}
