/**
 * ARUNIKA — Deterministic National Insight Engine (Phase 3)
 *
 * Generates transparent, reproducible, strictly data-grounded analytical
 * observations from the verified 38-province 2025 BPS national dataset.
 *
 * Safety & Integrity Guarantees:
 * - Every observation references actual dataset values, unit, period, and source URL.
 * - Strictly descriptive: NEVER asserts causation (`containsCausalClaim: false`).
 * - Never fabricates policy prescriptions (`containsPolicyRecommendation: false`).
 * - Clearly distinguishes factual observations from methodological caveats.
 * - Handles missing values explicitly (never replaces null with 0).
 */

import type { IndicatorId } from "@/types/data.types";
import { INDICATOR_DEFINITIONS } from "@/lib/data/constants";
import { formatIndicatorNumeric, formatIndicatorValue } from "@/lib/data/formatters";
import {
  getNationalIndicatorRanking,
  getNationalObservation2025,
  getNationalObservations2025,
  getNationalReferenceBenchmark,
  compareNationalProvinces,
  type NationalObservationEntry,
  type NationalRankingEntry,
} from "@/lib/data/national-dataset";
import { calculateMax, calculateMean, calculateMin, calculateRange } from "@/lib/data/statistics";

export const PAPUA_EXPANSION_BPS_CODES = new Set([
  "91", // Papua Barat
  "92", // Papua Barat Daya
  "94", // Papua
  "95", // Papua Selatan
  "96", // Papua Tengah
  "97", // Papua Pegunungan
]);

export interface NationalIndicatorInsight {
  readonly indicatorId: IndicatorId;
  readonly officialName: string;
  readonly shortLabel: string;
  readonly unit: "persen" | "tahun";
  readonly displayUnit: "%" | "Tahun";
  readonly referencePeriod: string;
  readonly sourceTableName: string;
  readonly sourceUrl: string;
  readonly lastUpdated: string;
  readonly retrievalDate: string;
  readonly validProvinceCount: number;
  readonly missingProvinceCount: number;
  readonly officialIndonesiaValue: number | null;
  readonly officialIndonesiaFormatted: string;
  readonly simpleMean38: number | null;
  readonly simpleMean38Formatted: string;
  readonly minValue: number | null;
  readonly maxValue: number | null;
  readonly gapMaxMin: number | null;
  readonly highestEntry: NationalRankingEntry | null;
  readonly lowestEntry: NationalRankingEntry | null;
  readonly bestRankedEntry: NationalRankingEntry | null;
  readonly lowestRankedEntry: NationalRankingEntry | null;
  readonly factualObservation: string;
  readonly benchmarkNote: string;
  readonly methodologicalCaveats: readonly string[];
  readonly containsCausalClaim: false;
}

export function getNationalIndicatorInsight(
  indicatorId: IndicatorId
): NationalIndicatorInsight {
  const def = INDICATOR_DEFINITIONS[indicatorId];
  const obs = getNationalObservations2025(indicatorId);
  const ranking = getNationalIndicatorRanking(indicatorId);
  const benchmark = getNationalReferenceBenchmark(indicatorId);

  const validVals = obs
    .map((o) => o.value)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const missingCount = obs.length - validVals.length;
  const meanVal = calculateMean(validVals);
  const minVal = calculateMin(validVals);
  const maxVal = calculateMax(validVals);
  const gapVal = calculateRange(validVals);

  const rankedValid = ranking.filter((r) => r.value !== null && r.rank !== null);
  const bestRankedEntry = rankedValid[0] ?? null;
  const lowestRankedEntry = rankedValid[rankedValid.length - 1] ?? null;

  const sortedByValueDesc = [...rankedValid].sort(
    (a, b) => (b.value ?? 0) - (a.value ?? 0)
  );
  const highestEntry = sortedByValueDesc[0] ?? null;
  const lowestEntry = sortedByValueDesc[sortedByValueDesc.length - 1] ?? null;

  const officialIndonesiaValue = benchmark?.value ?? null;
  const officialIndonesiaFormatted = formatIndicatorValue(
    officialIndonesiaValue,
    indicatorId,
    benchmark?.raw_value_precision
  );
  const simpleMean38 =
    meanVal !== null ? Number(meanVal.toFixed(6)) : null;
  const simpleMean38Formatted = formatIndicatorValue(simpleMean38, indicatorId);

  const highTxt = highestEntry
    ? `${highestEntry.provinceName} (${formatIndicatorValue(highestEntry.value, indicatorId, highestEntry.rawValuePrecision)})`
    : "Tidak tersedia";
  const lowTxt = lowestEntry
    ? `${lowestEntry.provinceName} (${formatIndicatorValue(lowestEntry.value, indicatorId, lowestEntry.rawValuePrecision)})`
    : "Tidak tersedia";
  const gapTxt =
    gapVal !== null
      ? `${formatIndicatorNumeric(gapVal, indicatorId)} ${indicatorId === "kemiskinan" ? "pp" : "Tahun"}`
      : "Tidak tersedia";

  const factualObservation = `Pada periode ${benchmark?.reference_period ?? "2025"}, nilai ${def.shortLabel} tertinggi tercatat di ${highTxt} dan terendah di ${lowTxt}, dengan rentang (selisih maksimum–minimum) sebesar ${gapTxt}. Angka referensi resmi Indonesia BPS adalah ${officialIndonesiaFormatted}.`;

  const benchmarkNote =
    "Angka nasional resmi BPS dihitung berbobot penduduk/metode nasional, berbeda dari rata-rata aritmetika sederhana 38 provinsi yang ditampilkan sebagai konteks distribusi.";

  const caveats: string[] = [
    "Observasi bersifat deskriptif pada satu titik waktu (2025) dan tidak menunjukkan hubungan sebab-akibat.",
    "Perbandingan langsung ke tahun pra-2022 tidak valid secara otomatis akibat pemekaran wilayah Papua.",
  ];
  if (indicatorId === "kemiskinan") {
    caveats.push(
      "Menggunakan seri Susenas Maret 2025 secara eksklusif; tidak dicampur dengan seri September 2025."
    );
  } else if (indicatorId === "rls") {
    caveats.push(
      "Menggunakan Metode Baru IPM (penduduk usia 25 tahun ke atas); tidak dicampur dengan seri RLS usia 15+."
    );
  } else if (indicatorId === "uhh") {
    caveats.push(
      "Menggunakan metodologi Long Form SP2020 gabungan total; tidak dicampur dengan seri SP2010 maupun seri terpisah jenis kelamin."
    );
  }

  return Object.freeze({
    indicatorId,
    officialName: def.officialName,
    shortLabel: def.shortLabel,
    unit: def.sourceUnit,
    displayUnit: def.displayUnit,
    referencePeriod: benchmark?.reference_period ?? "2025",
    sourceTableName: benchmark?.source_table_name ?? "",
    sourceUrl: benchmark?.source_url ?? "",
    lastUpdated: benchmark?.last_updated ?? "",
    retrievalDate: benchmark?.retrieval_date ?? "",
    validProvinceCount: validVals.length,
    missingProvinceCount: missingCount,
    officialIndonesiaValue,
    officialIndonesiaFormatted,
    simpleMean38,
    simpleMean38Formatted,
    minValue: minVal,
    maxValue: maxVal,
    gapMaxMin: gapVal,
    highestEntry,
    lowestEntry,
    bestRankedEntry,
    lowestRankedEntry,
    factualObservation,
    benchmarkNote,
    methodologicalCaveats: Object.freeze(caveats),
    containsCausalClaim: false,
  });
}

export interface ProvinceIndicatorProfileRow {
  readonly indicatorId: IndicatorId;
  readonly shortLabel: string;
  readonly officialName: string;
  readonly observation: NationalObservationEntry | null;
  readonly rank: number | null;
  readonly totalRanked: number;
  readonly rankDirectionNote: string;
  readonly officialIndonesiaValue: number | null;
  readonly officialIndonesiaRaw: string | null;
  readonly deltaFromIndonesia: number | null;
  readonly relativePositionText: string;
}

export function getProvinceProfileRows(
  bpsCode: string
): readonly ProvinceIndicatorProfileRow[] {
  const code = bpsCode.trim();
  const ids: readonly IndicatorId[] = ["kemiskinan", "rls", "uhh"];

  return Object.freeze(
    ids.map((indicatorId) => {
      const def = INDICATOR_DEFINITIONS[indicatorId];
      const obs = getNationalObservation2025(code, indicatorId);
      const ranking = getNationalIndicatorRanking(indicatorId);
      const totalRanked = ranking.filter((r) => r.rank !== null).length;
      const rankEntry = ranking.find((r) => r.provinceBpsCode === code) ?? null;
      const bench = getNationalReferenceBenchmark(indicatorId);
      const delta =
        obs?.value !== null &&
        obs?.value !== undefined &&
        bench?.value !== null &&
        bench?.value !== undefined
          ? Number((obs.value - bench.value).toFixed(6))
          : null;

      let relativePositionText = "Data belum tersedia untuk dibandingkan.";
      if (delta !== null && bench?.value !== null && bench?.value !== undefined) {
        const unitShort = indicatorId === "kemiskinan" ? "pp" : "Tahun";
        const absTxt = `${formatIndicatorNumeric(Math.abs(delta), indicatorId)} ${unitShort}`;
        if (Math.abs(delta) < 1e-9) {
          relativePositionText = "Sama dengan angka referensi resmi Indonesia.";
        } else if (delta > 0) {
          relativePositionText = `${absTxt} di atas angka referensi resmi Indonesia.`;
        } else {
          relativePositionText = `${absTxt} di bawah angka referensi resmi Indonesia.`;
        }
      }

      return Object.freeze({
        indicatorId,
        shortLabel: def.shortLabel,
        officialName: def.officialName,
        observation: obs,
        rank: rankEntry?.rank ?? null,
        totalRanked,
        rankDirectionNote:
          def.preferredDirection === "lower"
            ? "Peringkat #1 = persentase terendah"
            : "Peringkat #1 = nilai tertinggi",
        officialIndonesiaValue: bench?.value ?? null,
        officialIndonesiaRaw: bench?.raw_value_precision ?? null,
        deltaFromIndonesia: delta,
        relativePositionText,
      });
    })
  );
}

export interface ComparisonInterpretation {
  readonly indicatorId: IndicatorId;
  readonly shortLabel: string;
  readonly referencePeriod: string;
  readonly unitShort: "pp" | "Tahun";
  readonly statement: string;
  readonly containsCausalClaim: false;
}

export function getNationalComparisonInterpretation(
  bpsCodeA: string,
  bpsCodeB: string,
  indicatorId: IndicatorId
): ComparisonInterpretation {
  const def = INDICATOR_DEFINITIONS[indicatorId];
  const cmp = compareNationalProvinces(bpsCodeA, bpsCodeB, indicatorId);
  const unitShort = indicatorId === "kemiskinan" ? "pp" : "Tahun";
  const period =
    cmp.provinceA?.reference_period ?? cmp.provinceB?.reference_period ?? "2025";

  if (
    !cmp.provinceA ||
    !cmp.provinceB ||
    cmp.provinceA.value === null ||
    cmp.provinceB.value === null ||
    cmp.differenceAMinusB === null
  ) {
    return Object.freeze({
      indicatorId,
      shortLabel: def.shortLabel,
      referencePeriod: period,
      unitShort,
      statement: `Perbandingan ${def.shortLabel} (${period}) belum dapat dihitung karena salah satu atau kedua nilai provinsi tidak tersedia.`,
      containsCausalClaim: false,
    });
  }

  const valA = formatIndicatorValue(
    cmp.provinceA.value,
    indicatorId,
    cmp.provinceA.raw_value_precision
  );
  const valB = formatIndicatorValue(
    cmp.provinceB.value,
    indicatorId,
    cmp.provinceB.raw_value_precision
  );
  const diffAbs = `${formatIndicatorNumeric(Math.abs(cmp.differenceAMinusB), indicatorId)} ${unitShort}`;

  let statement: string;
  if (Math.abs(cmp.differenceAMinusB) < 1e-9) {
    statement = `Pada ${period}, ${cmp.provinceA.province_name} (${valA}) dan ${cmp.provinceB.province_name} (${valB}) mencatat nilai ${def.shortLabel} yang sama.`;
  } else {
    const higher =
      cmp.differenceAMinusB > 0 ? cmp.provinceA.province_name : cmp.provinceB.province_name;
    const lower =
      cmp.differenceAMinusB > 0 ? cmp.provinceB.province_name : cmp.provinceA.province_name;
    statement = `Pada ${period}, nilai ${def.shortLabel} di ${higher} lebih tinggi ${diffAbs} dibandingkan ${lower} (${cmp.provinceA.province_name}: ${valA}; ${cmp.provinceB.province_name}: ${valB}). Perbedaan ini bersifat deskriptif dan tidak menjelaskan faktor penyebabnya.`;
  }

  return Object.freeze({
    indicatorId,
    shortLabel: def.shortLabel,
    referencePeriod: period,
    unitShort,
    statement,
    containsCausalClaim: false,
  });
}

export interface NationalDescriptiveCorrelation {
  readonly indicatorA: IndicatorId;
  readonly indicatorB: IndicatorId;
  readonly label: string;
  readonly n: number;
  readonly pearsonR: number | null;
  readonly summaryText: string;
  readonly containsCausalClaim: false;
}

/**
 * Computes descriptive Pearson r across valid province pairs in the 2025
 * national snapshot. Never asserts causality.
 */
export function getNationalPairwiseCorrelation(
  indicatorA: IndicatorId,
  indicatorB: IndicatorId
): NationalDescriptiveCorrelation {
  const obsA = getNationalObservations2025(indicatorA);
  const mapB = new Map(
    getNationalObservations2025(indicatorB).map((o) => [o.province_bps_code, o.value])
  );

  const xs: number[] = [];
  const ys: number[] = [];
  for (const a of obsA) {
    const bVal = mapB.get(a.province_bps_code);
    if (
      a.value !== null &&
      Number.isFinite(a.value) &&
      bVal !== null &&
      bVal !== undefined &&
      Number.isFinite(bVal)
    ) {
      xs.push(a.value);
      ys.push(bVal);
    }
  }

  const label = `${INDICATOR_DEFINITIONS[indicatorA].shortLabel} – ${INDICATOR_DEFINITIONS[indicatorB].shortLabel}`;

  if (xs.length < 3) {
    return Object.freeze({
      indicatorA,
      indicatorB,
      label,
      n: xs.length,
      pearsonR: null,
      summaryText: `Pasangan data valid (n=${xs.length}) tidak mencukupi untuk menghitung korelasi deskriptif ${label}.`,
      containsCausalClaim: false,
    });
  }

  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }

  const r = vx > 0 && vy > 0 ? Number((cov / Math.sqrt(vx * vy)).toFixed(4)) : null;
  const directionWord =
    r === null
      ? "tidak terdefinisi"
      : Math.abs(r) < 0.2
        ? "sangat lemah"
        : r > 0
          ? "searah (positif)"
          : "berlawanan arah (negatif)";

  return Object.freeze({
    indicatorA,
    indicatorB,
    label,
    n: xs.length,
    pearsonR: r,
    summaryText:
      r !== null
        ? `Pada snapshot 2025 (n=${xs.length} provinsi), korelasi linier deskriptif Pearson ${label} adalah r = ${r.toFixed(4).replace(".", ",").replace("-", "\u2212")} (asosiasi ${directionWord}; bukan bukti hubungan sebab-akibat).`
        : `Korelasi deskriptif ${label} tidak terdefinisi karena varians nol.`,
    containsCausalClaim: false,
  });
}
