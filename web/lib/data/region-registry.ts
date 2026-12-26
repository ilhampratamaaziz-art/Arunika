/**
 * ARUNIKA — National Region Registry (Phase 2 Verified 38 Provinces)
 *
 * Design rules:
 * - Decouples the application from the legacy 15 Lampung regencies/cities.
 * - All 38 Indonesian provinces carry officially verified 2-digit BPS codes
 *   (`kode_bps`) and Kemendagri PUM codes (`kode_pum`), cross-checked against:
 *     1. BPS SIG Kode Relasi API (`periode_bps=2025_1`, `periode_pum=2025`,
 *        stored verbatim in `data/raw/national/bps_kode_relasi_provinces_2025_1.json`)
 *     2. BPS SIRUSA Variabel Provinsi (`b3cc6636-8cf9-9c1c-6be4-d37e22fc02f0`)
 * - Stable internal `regionId` keys remain decoupled from external BPS codes.
 * - Notice BPS vs Kemendagri code differences in Papua (verified verbatim):
 *     Papua Barat: BPS 91 / Kemendagri 92
 *     Papua Barat Daya: BPS 92 / Kemendagri 96
 *     Papua: BPS 94 / Kemendagri 91
 *     Papua Selatan: BPS 95 / Kemendagri 93
 *     Papua Tengah: BPS 96 / Kemendagri 94
 *     Papua Pegunungan: BPS 97 / Kemendagri 95
 * - Historical pre-2022 Papua & Papua Barat entities remain separated with
 *   `codeStatus: "historical"` and `autoAggregateAllowed: false`.
 */

import type {
  AdministrativeRegion,
  DatasetMetadataContract,
  HistoricalRegionRelation,
  RegionDataAvailability,
  RegionRegistrySnapshot,
  RequiredReferenceSource,
} from "@/types/national-data.types";
import { REGION_DEFINITIONS } from "@/lib/data/constants";

export const REGION_REGISTRY_VERSION = "arunika-region-registry-v2.0.0" as const;
export const NATIONAL_REGION_ID = "id-national" as const;
export const LAMPUNG_PROVINCE_REGION_ID = "id-prov-lampung" as const;

const PROVINCE_VERIFICATION_SOURCE =
  "Terverifikasi silang dari BPS SIG API (kode-relasi/provinces?periode_bps=2025_1, periode_bps=2024_1/periode_pum=2025) dan BPS SIRUSA variabel Provinsi (b3cc6636-8cf9-9c1c-6be4-d37e22fc02f0) pada 2026-12-26." as const;

export const REQUIRED_REGION_REFERENCE_SOURCES: readonly RequiredReferenceSource[] =
  Object.freeze([
    {
      id: "bps-kode-relasi-nasional",
      name: "BPS Kode Relasi Provinsi (38 Provinsi, BPS + Kemendagri)",
      organization: "Badan Pusat Statistik Republik Indonesia",
      purpose:
        "Verifikasi kode BPS 2 digit dan kode PUM Kemendagri seluruh 38 provinsi Indonesia (termasuk 6 provinsi wilayah Papua).",
      url: "https://sig.bps.go.id/api/v1/kode-relasi/provinces?periode_bps=2025_1",
      status: "verified",
    },
    {
      id: "bps-sirusa-variabel-provinsi",
      name: "BPS SIRUSA Metadata Variabel: Provinsi",
      organization: "Badan Pusat Statistik Republik Indonesia",
      purpose:
        "Verifikasi silang nama kategori dan 38 kode BPS provinsi terhadap kamus metadata resmi SIRUSA.",
      url: "https://sirusa.bps.go.id/metadata/variabel/b3cc6636-8cf9-9c1c-6be4-d37e22fc02f0",
      status: "verified",
    },
    {
      id: "bps-kode-relasi-kabkota-nasional",
      name: "BPS Kode Relasi Kabupaten/Kota Nasional (selain Lampung)",
      organization: "Badan Pusat Statistik Republik Indonesia",
      purpose:
        "Diperlukan bila cakupan diperluas ke tingkat kabupaten/kota seluruh Indonesia.",
      url: "https://sig.bps.go.id/peta-wilkerstat",
      status: "partially_present",
    },
    {
      id: "papua-pemekaran-crosswalk-2022",
      name: "Crosswalk Resmi Wilayah Historis Papua & Papua Barat (Pra/Pasca 2022)",
      organization: "BPS RI & Kementerian Dalam Negeri",
      purpose:
        "Memverifikasi kode wilayah historis, tanggal efektif regulasi, dan aturan keterbandingan seri data sebelum/sesudah pemekaran 4 DOB Papua.",
      url: null,
      status: "needed",
    },
    {
      id: "lampung-bps-crosswalk-2025",
      name: "BPS Kode Relasi Kabupaten/Kota Lampung 2025 Periode 1",
      organization: "BPS RI / Repositori Lokal ARUNIKA",
      purpose:
        "Crosswalk terverifikasi untuk Provinsi Lampung (kdprov 18) dan 15 kabupaten/kota (1801–1813, 1871, 1872).",
      url: null,
      status: "verified",
    },
  ]);

const NATIONAL_ROOT_REGION: AdministrativeRegion = Object.freeze({
  regionId: NATIONAL_REGION_ID,
  bpsCode: null,
  codeStatus: "current",
  kemendagriCode: null,
  name: "Indonesia",
  officialName: "Negara Kesatuan Republik Indonesia",
  adminLevel: "national",
  parentRegionId: null,
  islandGroup: null,
  validFromYear: null,
  validToYear: null,
  temporalStatus: "active",
  verificationStatus: "pending_bps_verification",
  verificationSource: null,
  historicalNotes:
    "Root agregasi nasional. Kode agregat level nasional pada tabel BPS bervariasi per variabel (mis. 0000/9999) sehingga dibiarkan null di registry wilayah.",
});

interface ProvinceSeed {
  readonly regionId: string;
  readonly name: string;
  readonly officialName: string;
  readonly islandGroup: string;
  readonly bpsCode: string;
  readonly kemendagriCode: string;
  readonly validFromYear: number | null;
  readonly historicalNotes?: string;
}

const PROVINCE_SEEDS: readonly ProvinceSeed[] = [
  // Sumatera (10)
  { regionId: "id-prov-aceh", name: "Aceh", officialName: "Provinsi Aceh", islandGroup: "Sumatera", bpsCode: "11", kemendagriCode: "11", validFromYear: null },
  { regionId: "id-prov-sumatera-utara", name: "Sumatera Utara", officialName: "Provinsi Sumatera Utara", islandGroup: "Sumatera", bpsCode: "12", kemendagriCode: "12", validFromYear: null },
  { regionId: "id-prov-sumatera-barat", name: "Sumatera Barat", officialName: "Provinsi Sumatera Barat", islandGroup: "Sumatera", bpsCode: "13", kemendagriCode: "13", validFromYear: null },
  { regionId: "id-prov-riau", name: "Riau", officialName: "Provinsi Riau", islandGroup: "Sumatera", bpsCode: "14", kemendagriCode: "14", validFromYear: null },
  { regionId: "id-prov-jambi", name: "Jambi", officialName: "Provinsi Jambi", islandGroup: "Sumatera", bpsCode: "15", kemendagriCode: "15", validFromYear: null },
  { regionId: "id-prov-sumatera-selatan", name: "Sumatera Selatan", officialName: "Provinsi Sumatera Selatan", islandGroup: "Sumatera", bpsCode: "16", kemendagriCode: "16", validFromYear: null },
  { regionId: "id-prov-bengkulu", name: "Bengkulu", officialName: "Provinsi Bengkulu", islandGroup: "Sumatera", bpsCode: "17", kemendagriCode: "17", validFromYear: null },
  { regionId: LAMPUNG_PROVINCE_REGION_ID, name: "Lampung", officialName: "Provinsi Lampung", islandGroup: "Sumatera", bpsCode: "18", kemendagriCode: "18", validFromYear: null },
  { regionId: "id-prov-kepulauan-bangka-belitung", name: "Kepulauan Bangka Belitung", officialName: "Provinsi Kepulauan Bangka Belitung", islandGroup: "Sumatera", bpsCode: "19", kemendagriCode: "19", validFromYear: null },
  { regionId: "id-prov-kepulauan-riau", name: "Kepulauan Riau", officialName: "Provinsi Kepulauan Riau", islandGroup: "Sumatera", bpsCode: "21", kemendagriCode: "21", validFromYear: null },

  // Jawa (6)
  { regionId: "id-prov-dki-jakarta", name: "DKI Jakarta", officialName: "Provinsi Daerah Khusus Ibukota Jakarta", islandGroup: "Jawa", bpsCode: "31", kemendagriCode: "31", validFromYear: null },
  { regionId: "id-prov-jawa-barat", name: "Jawa Barat", officialName: "Provinsi Jawa Barat", islandGroup: "Jawa", bpsCode: "32", kemendagriCode: "32", validFromYear: null },
  { regionId: "id-prov-jawa-tengah", name: "Jawa Tengah", officialName: "Provinsi Jawa Tengah", islandGroup: "Jawa", bpsCode: "33", kemendagriCode: "33", validFromYear: null },
  { regionId: "id-prov-di-yogyakarta", name: "DI Yogyakarta", officialName: "Provinsi Daerah Istimewa Yogyakarta", islandGroup: "Jawa", bpsCode: "34", kemendagriCode: "34", validFromYear: null },
  { regionId: "id-prov-jawa-timur", name: "Jawa Timur", officialName: "Provinsi Jawa Timur", islandGroup: "Jawa", bpsCode: "35", kemendagriCode: "35", validFromYear: null },
  { regionId: "id-prov-banten", name: "Banten", officialName: "Provinsi Banten", islandGroup: "Jawa", bpsCode: "36", kemendagriCode: "36", validFromYear: null },

  // Bali & Nusa Tenggara (3)
  { regionId: "id-prov-bali", name: "Bali", officialName: "Provinsi Bali", islandGroup: "Bali dan Nusa Tenggara", bpsCode: "51", kemendagriCode: "51", validFromYear: null },
  { regionId: "id-prov-nusa-tenggara-barat", name: "Nusa Tenggara Barat", officialName: "Provinsi Nusa Tenggara Barat", islandGroup: "Bali dan Nusa Tenggara", bpsCode: "52", kemendagriCode: "52", validFromYear: null },
  { regionId: "id-prov-nusa-tenggara-timur", name: "Nusa Tenggara Timur", officialName: "Provinsi Nusa Tenggara Timur", islandGroup: "Bali dan Nusa Tenggara", bpsCode: "53", kemendagriCode: "53", validFromYear: null },

  // Kalimantan (5)
  { regionId: "id-prov-kalimantan-barat", name: "Kalimantan Barat", officialName: "Provinsi Kalimantan Barat", islandGroup: "Kalimantan", bpsCode: "61", kemendagriCode: "61", validFromYear: null },
  { regionId: "id-prov-kalimantan-tengah", name: "Kalimantan Tengah", officialName: "Provinsi Kalimantan Tengah", islandGroup: "Kalimantan", bpsCode: "62", kemendagriCode: "62", validFromYear: null },
  { regionId: "id-prov-kalimantan-selatan", name: "Kalimantan Selatan", officialName: "Provinsi Kalimantan Selatan", islandGroup: "Kalimantan", bpsCode: "63", kemendagriCode: "63", validFromYear: null },
  { regionId: "id-prov-kalimantan-timur", name: "Kalimantan Timur", officialName: "Provinsi Kalimantan Timur", islandGroup: "Kalimantan", bpsCode: "64", kemendagriCode: "64", validFromYear: null },
  { regionId: "id-prov-kalimantan-utara", name: "Kalimantan Utara", officialName: "Provinsi Kalimantan Utara", islandGroup: "Kalimantan", bpsCode: "65", kemendagriCode: "65", validFromYear: null },

  // Sulawesi (6)
  { regionId: "id-prov-sulawesi-utara", name: "Sulawesi Utara", officialName: "Provinsi Sulawesi Utara", islandGroup: "Sulawesi", bpsCode: "71", kemendagriCode: "71", validFromYear: null },
  { regionId: "id-prov-sulawesi-tengah", name: "Sulawesi Tengah", officialName: "Provinsi Sulawesi Tengah", islandGroup: "Sulawesi", bpsCode: "72", kemendagriCode: "72", validFromYear: null },
  { regionId: "id-prov-sulawesi-selatan", name: "Sulawesi Selatan", officialName: "Provinsi Sulawesi Selatan", islandGroup: "Sulawesi", bpsCode: "73", kemendagriCode: "73", validFromYear: null },
  { regionId: "id-prov-sulawesi-tenggara", name: "Sulawesi Tenggara", officialName: "Provinsi Sulawesi Tenggara", islandGroup: "Sulawesi", bpsCode: "74", kemendagriCode: "74", validFromYear: null },
  { regionId: "id-prov-gorontalo", name: "Gorontalo", officialName: "Provinsi Gorontalo", islandGroup: "Sulawesi", bpsCode: "75", kemendagriCode: "75", validFromYear: null },
  { regionId: "id-prov-sulawesi-barat", name: "Sulawesi Barat", officialName: "Provinsi Sulawesi Barat", islandGroup: "Sulawesi", bpsCode: "76", kemendagriCode: "76", validFromYear: null },

  // Maluku (2)
  { regionId: "id-prov-maluku", name: "Maluku", officialName: "Provinsi Maluku", islandGroup: "Maluku", bpsCode: "81", kemendagriCode: "81", validFromYear: null },
  { regionId: "id-prov-maluku-utara", name: "Maluku Utara", officialName: "Provinsi Maluku Utara", islandGroup: "Maluku", bpsCode: "82", kemendagriCode: "82", validFromYear: null },

  // Papua (6 — post-2022 configuration; note BPS kode_bps !== Kemendagri kode_pum)
  {
    regionId: "id-prov-papua-barat",
    name: "Papua Barat",
    officialName: "Provinsi Papua Barat",
    islandGroup: "Papua",
    bpsCode: "91",
    kemendagriCode: "92",
    validFromYear: 2022,
    historicalNotes:
      "Wilayah cakupan Papua Barat berubah setelah pemekaran tahun 2022 membentuk Papua Barat Daya. Kode BPS 91 berbeda dengan kode Kemendagri PUM 92. Seri pra-2022 tidak otomatis sebanding dengan pasca-2022.",
  },
  {
    regionId: "id-prov-papua-barat-daya",
    name: "Papua Barat Daya",
    officialName: "Provinsi Papua Barat Daya",
    islandGroup: "Papua",
    bpsCode: "92",
    kemendagriCode: "96",
    validFromYear: 2022,
    historicalNotes:
      "Provinsi hasil pemekaran wilayah Papua Barat tahun 2022. Kode BPS 92 berbeda dengan kode Kemendagri PUM 96.",
  },
  {
    regionId: "id-prov-papua",
    name: "Papua",
    officialName: "Provinsi Papua",
    islandGroup: "Papua",
    bpsCode: "94",
    kemendagriCode: "91",
    validFromYear: 2022,
    historicalNotes:
      "Wilayah cakupan Papua berubah setelah pemekaran tahun 2022 menjadi Papua, Papua Selatan, Papua Tengah, dan Papua Pegunungan. Kode BPS 94 berbeda dengan kode Kemendagri PUM 91. Jangan membandingkan seri pra-2022 dan pasca-2022 tanpa crosswalk resmi.",
  },
  {
    regionId: "id-prov-papua-selatan",
    name: "Papua Selatan",
    officialName: "Provinsi Papua Selatan",
    islandGroup: "Papua",
    bpsCode: "95",
    kemendagriCode: "93",
    validFromYear: 2022,
    historicalNotes:
      "Provinsi hasil pemekaran wilayah Papua tahun 2022. Kode BPS 95 berbeda dengan kode Kemendagri PUM 93.",
  },
  {
    regionId: "id-prov-papua-tengah",
    name: "Papua Tengah",
    officialName: "Provinsi Papua Tengah",
    islandGroup: "Papua",
    bpsCode: "96",
    kemendagriCode: "94",
    validFromYear: 2022,
    historicalNotes:
      "Provinsi hasil pemekaran wilayah Papua tahun 2022. Kode BPS 96 berbeda dengan kode Kemendagri PUM 94.",
  },
  {
    regionId: "id-prov-papua-pegunungan",
    name: "Papua Pegunungan",
    officialName: "Provinsi Papua Pegunungan",
    islandGroup: "Papua",
    bpsCode: "97",
    kemendagriCode: "95",
    validFromYear: 2022,
    historicalNotes:
      "Provinsi hasil pemekaran wilayah Papua tahun 2022. Kode BPS 97 berbeda dengan kode Kemendagri PUM 95.",
  },
];

const CURRENT_PROVINCES: readonly AdministrativeRegion[] = Object.freeze(
  PROVINCE_SEEDS.map((p) =>
    Object.freeze({
      regionId: p.regionId,
      bpsCode: p.bpsCode,
      codeStatus: "current" as const,
      kemendagriCode: p.kemendagriCode,
      name: p.name,
      officialName: p.officialName,
      adminLevel: "province" as const,
      parentRegionId: NATIONAL_REGION_ID,
      islandGroup: p.islandGroup,
      validFromYear: p.validFromYear,
      validToYear: null,
      temporalStatus: "active" as const,
      verificationStatus: "verified_bps_code" as const,
      verificationSource: PROVINCE_VERIFICATION_SOURCE,
      ...(p.historicalNotes ? { historicalNotes: p.historicalNotes } : {}),
    })
  )
);

/**
 * Historical pre-split entities separated strictly from active/current regions
 * so pre-2022 records never collide with post-2022 province boundaries.
 * Historical `bpsCode` remains null until pre-split BPS master archive is imported separately.
 */
const HISTORICAL_ENTITIES: readonly AdministrativeRegion[] = Object.freeze([
  Object.freeze({
    regionId: "id-prov-papua-pre2022",
    bpsCode: null,
    codeStatus: "historical",
    kemendagriCode: null,
    name: "Papua (Pra-Pemekaran 2022)",
    officialName: "Provinsi Papua (batas wilayah sebelum pemekaran 2022)",
    adminLevel: "province",
    parentRegionId: NATIONAL_REGION_ID,
    islandGroup: "Papua",
    validFromYear: null,
    validToYear: 2022,
    temporalStatus: "split_source",
    verificationStatus: "historical_deprecated",
    verificationSource: null,
    historicalNotes:
      "Representasi historis Provinsi Papua sebelum pemekaran menjadi Papua (BPS 94), Papua Selatan (BPS 95), Papua Tengah (BPS 96), dan Papua Pegunungan (BPS 97). Arsip kode historis disimpan terpisah dari entitas aktif.",
  }),
  Object.freeze({
    regionId: "id-prov-papua-barat-pre2022",
    bpsCode: null,
    codeStatus: "historical",
    kemendagriCode: null,
    name: "Papua Barat (Pra-Pemekaran 2022)",
    officialName: "Provinsi Papua Barat (batas wilayah sebelum pemekaran 2022)",
    adminLevel: "province",
    parentRegionId: NATIONAL_REGION_ID,
    islandGroup: "Papua",
    validFromYear: null,
    validToYear: 2022,
    temporalStatus: "split_source",
    verificationStatus: "historical_deprecated",
    verificationSource: null,
    historicalNotes:
      "Representasi historis Provinsi Papua Barat sebelum pemekaran membentuk Papua Barat Daya (BPS 92). Arsip kode historis disimpan terpisah dari entitas aktif.",
  }),
]);

export const HISTORICAL_REGION_RELATIONS: readonly HistoricalRegionRelation[] =
  Object.freeze([
    Object.freeze({
      relationId: "rel-pemekaran-papua-2022",
      eventType: "pemekaran",
      sourceRegionId: "id-prov-papua-pre2022",
      targetRegionIds: Object.freeze([
        "id-prov-papua",
        "id-prov-papua-selatan",
        "id-prov-papua-tengah",
        "id-prov-papua-pegunungan",
      ]),
      effectiveYear: 2022,
      effectiveDate: null,
      legalBasisRef: null,
      legalBasisStatus: "pending_official_verification",
      autoAggregateAllowed: false,
      comparabilityNote:
        "Pemekaran Provinsi Papua memutus keterbandingan langsung seri waktu sebelum dan sesudah 2022. Agregasi otomatis dinonaktifkan sampai crosswalk kabupaten/kota dan dasar hukum resmi terverifikasi.",
    }),
    Object.freeze({
      relationId: "rel-pemekaran-papua-barat-2022",
      eventType: "pemekaran",
      sourceRegionId: "id-prov-papua-barat-pre2022",
      targetRegionIds: Object.freeze([
        "id-prov-papua-barat",
        "id-prov-papua-barat-daya",
      ]),
      effectiveYear: 2022,
      effectiveDate: null,
      legalBasisRef: null,
      legalBasisStatus: "pending_official_verification",
      autoAggregateAllowed: false,
      comparabilityNote:
        "Pemekaran Provinsi Papua Barat membentuk Papua Barat Daya memutus keterbandingan langsung seri waktu sebelum dan sesudah 2022. Agregasi otomatis dinonaktifkan sampai crosswalk resmi terverifikasi.",
    }),
  ]);

/** Converts a verified 4-digit Lampung BPS code into the stable internal regionId. */
export function toRegencyRegionId(bpsCode: string): string {
  return `id-kabkota-${bpsCode.trim()}`;
}

/**
 * Verified Lampung 15 regencies/cities adapted directly from the existing
 * authoritative `REGION_DEFINITIONS` crosswalk (zero data duplication).
 */
const LAMPUNG_REGENCIES: readonly AdministrativeRegion[] = Object.freeze(
  REGION_DEFINITIONS.map((def) =>
    Object.freeze({
      regionId: toRegencyRegionId(def.bpsCode),
      bpsCode: def.bpsCode,
      codeStatus: "current" as const,
      kemendagriCode: def.kemendagriPumCode,
      name: def.canonicalName,
      officialName: def.administrativeName,
      adminLevel: def.category === "Kota" ? ("city" as const) : ("regency" as const),
      parentRegionId: LAMPUNG_PROVINCE_REGION_ID,
      islandGroup: "Sumatera",
      validFromYear: null,
      validToYear: null,
      temporalStatus: "active" as const,
      verificationStatus: "verified_bps_code" as const,
      verificationSource:
        "Terverifikasi dari region_name_mapping.csv dan bps_kode_relasi_regencies_18_2025_1.json (BPS Wilkerstat 2025 Periode 1).",
    })
  )
);

const ALL_REGISTERED_REGIONS: readonly AdministrativeRegion[] = Object.freeze([
  NATIONAL_ROOT_REGION,
  ...CURRENT_PROVINCES,
  ...HISTORICAL_ENTITIES,
  ...LAMPUNG_REGENCIES,
]);

const REGION_BY_ID: ReadonlyMap<string, AdministrativeRegion> = new Map(
  ALL_REGISTERED_REGIONS.map((r) => [r.regionId, r])
);

const CURRENT_REGION_BY_BPS_CODE: ReadonlyMap<string, AdministrativeRegion> =
  new Map(
    ALL_REGISTERED_REGIONS.filter(
      (r) => r.bpsCode !== null && r.codeStatus === "current"
    ).map((r) => [r.bpsCode as string, r])
  );

const ALL_REGIONS_BY_BPS_CODE: ReadonlyMap<
  string,
  readonly AdministrativeRegion[]
> = (() => {
  const map = new Map<string, AdministrativeRegion[]>();
  for (const reg of ALL_REGISTERED_REGIONS) {
    if (reg.bpsCode === null) continue;
    const list = map.get(reg.bpsCode) ?? [];
    list.push(reg);
    map.set(reg.bpsCode, list);
  }
  return new Map(
    Array.from(map.entries()).map(([code, items]) => [code, Object.freeze(items)])
  );
})();

export function getNationalRegistrySnapshot(): RegionRegistrySnapshot {
  const verifiedProvinceCount = CURRENT_PROVINCES.filter(
    (p) => p.verificationStatus === "verified_bps_code"
  ).length;
  const pendingProvinceCount = CURRENT_PROVINCES.length - verifiedProvinceCount;

  return Object.freeze({
    registryVersion: REGION_REGISTRY_VERSION,
    expectedProvinceCount: 38,
    currentProvinceCount: CURRENT_PROVINCES.length,
    verifiedProvinceCount,
    pendingProvinceCount,
    historicalEntityCount: HISTORICAL_ENTITIES.length,
    unverifiedNotice: `Seluruh ${verifiedProvinceCount}/${CURRENT_PROVINCES.length} provinsi telah diverifikasi silang terhadap BPS SIG API (kode-relasi/provinces) dan BPS SIRUSA variabel Provinsi (${pendingProvinceCount} pending). Crosswalk kode historis pra-2022 Papua masih menunggu arsip resmi.`,
    requiredReferenceSources: REQUIRED_REGION_REFERENCE_SOURCES,
    regions: ALL_REGISTERED_REGIONS,
    historicalRelations: HISTORICAL_REGION_RELATIONS,
  });
}

export function getAllRegisteredRegions(): readonly AdministrativeRegion[] {
  return ALL_REGISTERED_REGIONS;
}

export function getAllProvinces(): readonly AdministrativeRegion[] {
  return CURRENT_PROVINCES;
}

export function getHistoricalRegions(): readonly AdministrativeRegion[] {
  return HISTORICAL_ENTITIES;
}

export function getVerifiedProvinces(): readonly AdministrativeRegion[] {
  return Object.freeze(
    CURRENT_PROVINCES.filter((p) => p.verificationStatus === "verified_bps_code")
  );
}

export function getPendingVerificationProvinces(): readonly AdministrativeRegion[] {
  return Object.freeze(
    CURRENT_PROVINCES.filter(
      (p) => p.verificationStatus === "pending_bps_verification"
    )
  );
}

export function getRegisteredRegionById(
  regionId: string
): AdministrativeRegion | null {
  return REGION_BY_ID.get(regionId.trim()) ?? null;
}

/**
 * Looks up a region by verified BPS code.
 * By default only matches `codeStatus === "current"`; pass
 * `{ includeHistorical: true }` to inspect historical codes explicitly.
 */
export function getRegisteredRegionByBpsCode(
  bpsCode: string,
  options?: { readonly includeHistorical?: boolean }
): AdministrativeRegion | null {
  const trimmed = bpsCode.trim();
  if (!trimmed) return null;
  if (!options?.includeHistorical) {
    return CURRENT_REGION_BY_BPS_CODE.get(trimmed) ?? null;
  }
  const matches = ALL_REGIONS_BY_BPS_CODE.get(trimmed);
  return matches?.[0] ?? null;
}

export function getChildRegions(
  parentRegionId: string
): readonly AdministrativeRegion[] {
  const trimmed = parentRegionId.trim();
  return Object.freeze(
    ALL_REGISTERED_REGIONS.filter(
      (r) => r.parentRegionId === trimmed && r.codeStatus === "current"
    )
  );
}

export function getHistoricalRelationsForRegion(
  regionId: string
): readonly HistoricalRegionRelation[] {
  const trimmed = regionId.trim();
  return Object.freeze(
    HISTORICAL_REGION_RELATIONS.filter(
      (rel) =>
        rel.sourceRegionId === trimmed || rel.targetRegionIds.includes(trimmed)
    )
  );
}

export interface HistoricalRegionResolution {
  readonly status:
    | "active_for_year"
    | "split_caution_before_effective_year"
    | "historical_entity_after_split"
    | "unknown_region";
  readonly region: AdministrativeRegion | null;
  readonly relatedHistoricalRegions: readonly string[];
  readonly note: string;
}

/**
 * Resolves how a region relates to a requested observation year without
 * silently collapsing pre-2022 and post-2022 Papua boundaries.
 */
export function resolveHistoricalRegionAtYear(
  regionId: string,
  year: number
): HistoricalRegionResolution {
  const region = getRegisteredRegionById(regionId);
  if (!region) {
    return Object.freeze({
      status: "unknown_region",
      region: null,
      relatedHistoricalRegions: Object.freeze([]),
      note: `Wilayah '${regionId}' tidak terdaftar di registry.`,
    });
  }

  const relations = getHistoricalRelationsForRegion(region.regionId);
  for (const rel of relations) {
    if (
      rel.targetRegionIds.includes(region.regionId) &&
      year < rel.effectiveYear
    ) {
      return Object.freeze({
        status: "split_caution_before_effective_year",
        region,
        relatedHistoricalRegions: Object.freeze([rel.sourceRegionId]),
        note: `Tahun ${year} mendahului pemekaran efektif ${rel.effectiveYear} (${rel.relationId}). Data wilayah ini belum tentu tersedia secara terpisah; rujuk wilayah historis '${rel.sourceRegionId}'.`,
      });
    }
    if (
      rel.sourceRegionId === region.regionId &&
      year >= rel.effectiveYear
    ) {
      return Object.freeze({
        status: "historical_entity_after_split",
        region,
        relatedHistoricalRegions: rel.targetRegionIds,
        note: `Wilayah historis '${region.regionId}' mengalami ${rel.eventType} pada tahun ${rel.effectiveYear}. Gunakan wilayah penerus (${rel.targetRegionIds.join(", ")}) untuk observasi tahun ${year}.`,
      });
    }
  }

  return Object.freeze({
    status: "active_for_year",
    region,
    relatedHistoricalRegions: Object.freeze([]),
    note:
      region.verificationStatus === "verified_bps_code"
        ? "Wilayah aktif dengan kode BPS terverifikasi."
        : "Wilayah terdaftar; kode BPS masih menunggu verifikasi referensi resmi.",
  });
}

/**
 * Reports whether a region has dataset coverage under a given dataset contract.
 * Never assumes every province has complete data for every period.
 */
export function getRegionDataAvailability(
  regionId: string,
  datasetMetadata?: DatasetMetadataContract | null
): RegionDataAvailability {
  const trimmed = regionId.trim();
  if (!datasetMetadata) {
    return Object.freeze({
      regionId: trimmed,
      hasDataset: false,
      coverageLevel: "none",
      availableYears: Object.freeze([]),
      availableIndicatorIds: Object.freeze([]),
      note: "Belum ada dataset aktif yang dimuat untuk wilayah ini.",
    });
  }

  const covered = datasetMetadata.coveredRegionIds.includes(trimmed);
  if (!covered) {
    return Object.freeze({
      regionId: trimmed,
      hasDataset: false,
      coverageLevel: "none",
      availableYears: Object.freeze([]),
      availableIndicatorIds: Object.freeze([]),
      note: `Dataset '${datasetMetadata.datasetId}' tidak mencakup wilayah '${trimmed}'.`,
    });
  }

  return Object.freeze({
    regionId: trimmed,
    hasDataset: true,
    coverageLevel: datasetMetadata.isCompletePanel ? "complete" : "partial",
    availableYears: datasetMetadata.yearsCovered,
    availableIndicatorIds: datasetMetadata.indicatorIds,
    note: datasetMetadata.isCompletePanel
      ? `Tercakup penuh pada '${datasetMetadata.datasetId}' (${datasetMetadata.yearsCovered.join(", ")}).`
      : `Tercakup sebagian pada '${datasetMetadata.datasetId}'; periksa nilai kosong secara eksplisit.`,
  });
}
