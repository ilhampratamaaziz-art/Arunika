/**
 * ARUNIKA — Extensible Indicator Registry (Phase 1 Foundation)
 *
 * Preserves exact official BPS definitions, names, units, and methodologies
 * for the three initial indicators sourced from the validated Lampung dataset
 * (`kemiskinan`, `rls`, `uhh`) while allowing new national indicators and
 * methodology-break records to be registered without altering core UI logic.
 */

import type {
  ExtensibleIndicatorDefinition,
  IndicatorAvailabilityCoverage,
  IndicatorDataDomain,
  IndicatorRegistrySnapshot,
  MethodologyChangeRecord,
} from "@/types/national-data.types";
import { INDICATOR_DEFINITIONS, INDICATOR_IDS } from "@/lib/data/constants";
import { LAMPUNG_PROVINCE_REGION_ID } from "@/lib/data/region-registry";

export const INDICATOR_REGISTRY_VERSION =
  "arunika-indicator-registry-v1.0.0" as const;

const LAMPUNG_INITIAL_DEFINITIONS: Readonly<
  Record<"kemiskinan" | "rls" | "uhh", string>
> = Object.freeze({
  kemiskinan:
    "Persentase penduduk yang berada di bawah garis kemiskinan terhadap total penduduk di wilayah referensi, mengacu pada seri resmi BPS (pembanding periode Maret pada dataset Lampung).",
  rls: "Rata-rata jumlah tahun yang telah ditempuh oleh penduduk usia 25 tahun ke atas dalam pendidikan formal (Metode Baru penghitungan IPM BPS).",
  uhh: "Rata-rata perkiraan banyak tahun yang dapat ditempuh seseorang sejak lahir (Umur Harapan Hidup Saat Lahir) dengan metodologi Long Form Sensus Penduduk 2020 (LF SP2020).",
});

const INITIAL_METHODOLOGY_CHANGES: Readonly<
  Record<"kemiskinan" | "rls" | "uhh", readonly MethodologyChangeRecord[]>
> = Object.freeze({
  kemiskinan: Object.freeze([]),
  rls: Object.freeze([
    Object.freeze({
      effectiveYear: null,
      previousMethod: "Rata-rata Lama Sekolah Metode Lama (var_id=44)",
      currentMethod: "Rata-rata Lama Sekolah (Metode Baru) (var_id=243)",
      bpsVariableIdBefore: 44,
      bpsVariableIdAfter: 243,
      comparableAcrossBreak: false,
      note: "Seri Metode Baru tidak dicampur atau dibandingkan langsung dengan seri Metode Lama (var_id=44) maupun Harapan Lama Sekolah (HLS).",
    }),
  ]),
  uhh: Object.freeze([
    Object.freeze({
      effectiveYear: null,
      previousMethod: "UHH berbasis SP2010 (var_id=43)",
      currentMethod: "UHH berbasis LF SP2020 (Metode Baru) (var_id=241)",
      bpsVariableIdBefore: 43,
      bpsVariableIdAfter: 241,
      comparableAcrossBreak: false,
      note: "Dataset menggunakan metodologi LF SP2020 (var_id=241). Dilarang mengganti atau menggabungkan seri ini dengan seri historis SP2010 (var_id=43).",
    }),
  ]),
});

const INITIAL_DOMAIN_MAP: Readonly<
  Record<"kemiskinan" | "rls" | "uhh", IndicatorDataDomain>
> = Object.freeze({
  kemiskinan: "kemiskinan",
  rls: "pendidikan",
  uhh: "kesehatan",
});

const INITIAL_AVAILABILITY_TABLE_NAMES: Readonly<
  Record<"kemiskinan" | "rls" | "uhh", string>
> = Object.freeze({
  kemiskinan:
    "Jumlah dan Persentase Penduduk Miskin Menurut Kabupaten/Kota di Provinsi Lampung, 2025",
  rls: "Rata-rata Lama Sekolah (Metode Baru)",
  uhh: "Umur Harapan Hidup Saat Lahir (UHH) (LF SP2020)",
});

const BASE_INDICATORS: readonly ExtensibleIndicatorDefinition[] = Object.freeze(
  INDICATOR_IDS.map((id) => {
    const legacy = INDICATOR_DEFINITIONS[id];
    const availability: readonly IndicatorAvailabilityCoverage[] = Object.freeze([
      Object.freeze({
        scopeId: "lampung-regency-2021-2025",
        scopeLevel: "regency_subset",
        regionIds: Object.freeze([LAMPUNG_PROVINCE_REGION_ID]),
        yearsAvailable: Object.freeze([2021, 2022, 2023, 2024, 2025]),
        referencePeriod: legacy.referencePeriod,
        expectedObservations: legacy.expectedObservations,
        status: "available",
        missingDataPolicy: "preserve_null_no_interpolation",
        note: "Dataset historis Lampung terverifikasi (15 kabupaten/kota × 5 tahun = 75 observasi).",
      }),
      Object.freeze({
        scopeId: "indonesia-provinces-pending",
        scopeLevel: "national",
        regionIds: Object.freeze([]),
        yearsAvailable: Object.freeze([]),
        referencePeriod: legacy.referencePeriod,
        expectedObservations: null,
        status: "unavailable",
        missingDataPolicy: "preserve_null_no_interpolation",
        note: "Data nasional 38 provinsi belum dikumpulkan dan belum diverifikasi pada Fase 1.",
      }),
    ]);

    return Object.freeze({
      id: legacy.id,
      name: legacy.shortLabel,
      shortLabel: legacy.shortLabel,
      officialName: legacy.officialName,
      domain: INITIAL_DOMAIN_MAP[id],
      definition: LAMPUNG_INITIAL_DEFINITIONS[id],
      unit: legacy.sourceUnit,
      displayUnit: legacy.displayUnit,
      changeUnit: legacy.changeUnit,
      decimalPrecision: legacy.decimalPrecision,
      preferredDirection: legacy.preferredDirection,
      methodology: legacy.methodology,
      sourceOrganization: "Badan Pusat Statistik Republik Indonesia",
      sourceVariableRefs: Object.freeze([
        Object.freeze({
          domainId: legacy.bpsDomainId,
          variableId: legacy.bpsVariableId,
          scope: "Provinsi Lampung (domain 1800)",
          verified: true,
          officialTableName: INITIAL_AVAILABILITY_TABLE_NAMES[id],
        }),
      ]),
      referencePeriod: legacy.referencePeriod,
      availability,
      methodologyChanges: INITIAL_METHODOLOGY_CHANGES[id],
      prohibitedSubstitutions: Object.freeze([...legacy.prohibitedSubstitutions]),
      routeSlug: legacy.routeSlug,
      legacyIndicatorId: legacy.id,
      verificationStatus: "verified",
    });
  })
);

const INDICATOR_BY_ID: ReadonlyMap<string, ExtensibleIndicatorDefinition> =
  new Map(BASE_INDICATORS.map((ind) => [ind.id, ind]));

export function getIndicatorRegistrySnapshot(): IndicatorRegistrySnapshot {
  return Object.freeze({
    registryVersion: INDICATOR_REGISTRY_VERSION,
    indicators: BASE_INDICATORS,
  });
}

export function getRegisteredIndicators(): readonly ExtensibleIndicatorDefinition[] {
  return BASE_INDICATORS;
}

export function getRegisteredIndicatorById(
  indicatorId: string
): ExtensibleIndicatorDefinition | null {
  return INDICATOR_BY_ID.get(indicatorId.trim()) ?? null;
}

export function getIndicatorsByDomain(
  domain: IndicatorDataDomain
): readonly ExtensibleIndicatorDefinition[] {
  return Object.freeze(BASE_INDICATORS.filter((ind) => ind.domain === domain));
}

export function getIndicatorAvailabilityForScope(
  indicatorId: string,
  scopeLevel: IndicatorAvailabilityCoverage["scopeLevel"]
): readonly IndicatorAvailabilityCoverage[] {
  const indicator = getRegisteredIndicatorById(indicatorId);
  if (!indicator) return Object.freeze([]);
  return Object.freeze(
    indicator.availability.filter((cov) => cov.scopeLevel === scopeLevel)
  );
}

export function getIndicatorMethodologyChanges(
  indicatorId: string
): readonly MethodologyChangeRecord[] {
  const indicator = getRegisteredIndicatorById(indicatorId);
  if (!indicator) return Object.freeze([]);
  return indicator.methodologyChanges;
}

/**
 * Pure immutable extension helper: returns a new IndicatorRegistrySnapshot with
 * an additional indicator definition without mutating the base singleton registry.
 */
export function registerIndicatorDefinition(
  snapshot: IndicatorRegistrySnapshot,
  indicator: ExtensibleIndicatorDefinition
): IndicatorRegistrySnapshot {
  const trimmedId = indicator.id.trim();
  if (!trimmedId) {
    throw new Error("Indicator id must be a non-empty string.");
  }
  if (snapshot.indicators.some((existing) => existing.id === trimmedId)) {
    throw new Error(
      `Indicator id '${trimmedId}' is already registered in ${snapshot.registryVersion}.`
    );
  }
  return Object.freeze({
    registryVersion: snapshot.registryVersion,
    indicators: Object.freeze([...snapshot.indicators, Object.freeze({ ...indicator, id: trimmedId })]),
  });
}
