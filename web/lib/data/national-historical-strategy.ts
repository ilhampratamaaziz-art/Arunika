/**
 * ARUNIKA — National Historical Geography & Series Strategy (Phase 2)
 *
 * Enforces explicit separation between:
 *   - `indonesia-34-pre2022`: pre-expansion 34-province geography (through 2022)
 *   - `indonesia-38-post2022`: current 38-province geography (2022 onward, snapshot 2025)
 *
 * Rules:
 * - Never force 2021–2025 into a single naive 38-province panel.
 * - Never backcast or interpolate pre-2022 values onto new Papua provinces unless
 *   officially published by BPS.
 * - Always surface explicit boundary incompatibility warnings when comparing
 *   across the 2022 Papua expansion boundary.
 */

export type NationalGeographyEraId =
  | "indonesia-34-pre2022"
  | "indonesia-38-post2022";

export interface NationalGeographyEraSpec {
  readonly eraId: NationalGeographyEraId;
  readonly provinceCount: 34 | 38;
  readonly label: string;
  readonly validYearsNote: string;
  readonly boundaryVersion: string;
  readonly includesPapuaExpansion: boolean;
  readonly backcastingAllowed: false;
  readonly comparableDirectlyWith: readonly NationalGeographyEraId[];
  readonly notes: string;
}

export const NATIONAL_GEOGRAPHY_ERAS: Readonly<
  Record<NationalGeographyEraId, NationalGeographyEraSpec>
> = Object.freeze({
  "indonesia-34-pre2022": Object.freeze({
    eraId: "indonesia-34-pre2022",
    provinceCount: 34,
    label: "Geografi Historis 34 Provinsi (Pra-Pemekaran Papua 2022)",
    validYearsNote: "Seri historis sebelum pemekaran 4 DOB Papua (mis. <= 2021/2022 sesuai rilis BPS).",
    boundaryVersion: "bps-34-prov-pre2022",
    includesPapuaExpansion: false,
    backcastingAllowed: false,
    comparableDirectlyWith: Object.freeze(["indonesia-34-pre2022" as const]),
    notes:
      "Papua dan Papua Barat mencakup wilayah sebelum pemekaran. Jangan digabungkan langsung dengan seri 38 provinsi tanpa crosswalk resmi BPS.",
  }),
  "indonesia-38-post2022": Object.freeze({
    eraId: "indonesia-38-post2022",
    provinceCount: 38,
    label: "Geografi Aktif 38 Provinsi (Pasca-Pemekaran Papua 2022)",
    validYearsNote: "Snapshot nasional awal ARUNIKA menggunakan tahun referensi 2025.",
    boundaryVersion: "bps-38-prov-2025_1",
    includesPapuaExpansion: true,
    backcastingAllowed: false,
    comparableDirectlyWith: Object.freeze(["indonesia-38-post2022" as const]),
    notes:
      "Mencakup Papua Barat (BPS 91), Papua Barat Daya (BPS 92), Papua (BPS 94), Papua Selatan (BPS 95), Papua Tengah (BPS 96), dan Papua Pegunungan (BPS 97). Tidak melakukan backcasting otomatis ke tahun pra-pemekaran.",
  }),
});

export interface NationalSeriesComparisonCheck {
  readonly comparable: boolean;
  readonly status:
    | "compatible_same_era"
    | "incompatible_boundary_era"
    | "blocked_backcasting_policy";
  readonly fromEra: NationalGeographyEraId;
  readonly toEra: NationalGeographyEraId;
  readonly message: string;
}

/**
 * Explicitly evaluates whether two national datasets/years may be compared
 * side-by-side without introducing false boundary comparisons.
 */
export function evaluateNationalEraComparability(
  fromEra: NationalGeographyEraId,
  toEra: NationalGeographyEraId
): NationalSeriesComparisonCheck {
  if (fromEra === toEra) {
    return Object.freeze({
      comparable: true,
      status: "compatible_same_era",
      fromEra,
      toEra,
      message: `Kedua seri menggunakan geografi batas yang sama (${NATIONAL_GEOGRAPHY_ERAS[fromEra].boundaryVersion}).`,
    });
  }
  return Object.freeze({
    comparable: false,
    status: "incompatible_boundary_era",
    fromEra,
    toEra,
    message: `Perbandingan langsung antara ${fromEra} (${NATIONAL_GEOGRAPHY_ERAS[fromEra].provinceCount} provinsi) dan ${toEra} (${NATIONAL_GEOGRAPHY_ERAS[toEra].provinceCount} provinsi) tidak valid karena pemekaran wilayah Papua. Tidak dilakukan backcasting atau agregasi otomatis.`,
  });
}

/**
 * Evaluates a historical series strategy recommendation for a requested year
 * without silently coercing pre-2022 years into 38-province geography.
 */
export function getRecommendedGeographyEra(year: number): {
  readonly eraId: NationalGeographyEraId;
  readonly provinceCount: 34 | 38;
  readonly warning: string | null;
} {
  if (year < 2022) {
    return Object.freeze({
      eraId: "indonesia-34-pre2022",
      provinceCount: 34,
      warning:
        "Tahun ini mendahului pemekaran 4 provinsi baru di Papua (2022). Gunakan seri 34 provinsi bila rilis resmi BPS tersedia; jangan memaksa ke panel 38 provinsi.",
    });
  }
  if (year === 2022) {
    return Object.freeze({
      eraId: "indonesia-34-pre2022",
      provinceCount: 34,
      warning:
        "Tahun transisi pemekaran Papua (2022). Periksa catatan tabel resmi BPS untuk memastikan apakah rilis masih memakai 34 provinsi atau sudah 38 provinsi.",
    });
  }
  return Object.freeze({
    eraId: "indonesia-38-post2022",
    provinceCount: 38,
    warning: null,
  });
}
