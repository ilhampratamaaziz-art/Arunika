import type { NavItem } from "@/types/ui.types";

export const SITE_IDENTITY = {
  name: "ARUNIKA",
  tagline: "Understanding Indonesia Through Data.",
  headline: "Understanding Indonesia Through Data.",
  problemSubtitle:
    "Informasi pembangunan daerah tersebar di berbagai tabel statistik. ARUNIKA membantu warga, mahasiswa, dan peneliti mengeksplorasi, membandingkan, dan menelusuri sumber resmi BPS 38 provinsi.",
  category: "National Development Intelligence Platform",
  subtitle: "National Development Intelligence Platform",
  mandatoryFooterDescription:
    "Platform intelijen pembangunan nasional independen untuk mengeksplorasi, membandingkan, dan memahami indikator kesejahteraan 38 provinsi Indonesia (kemiskinan, pendidikan, dan kesehatan) bersumber dari Badan Pusat Statistik (BPS).",
  nonAffiliationNotice:
    "Platform ini bukan situs web resmi dan tidak berafiliasi maupun mendapat dukungan kelembagaan dari Badan Pusat Statistik (BPS) atau instansi pemerintah.",
  copyrightNotice:
    "© 2026 ARUNIKA — National Development Intelligence Platform.",
  platformScopeNotice:
    "ARUNIKA menyajikan informasi dan analisis deskriptif sebagai dukungan literasi data publik, bukan pengganti sistem pengambilan keputusan resmi pemerintah. Untuk konfirmasi data resmi, rujuk langsung portal BPS RI.",
  dataContextSummary:
    "Sumber data utama: Badan Pusat Statistik (BPS) RI · 38 provinsi (2021–2023: 34 prov; 2024–2025: 38 prov) & 514 kabupaten/kota (2021–2025).",
} as const;

export const OFFICIAL_BPS_SOURCES = {
  bpsLampung: {
    label: "BPS Provinsi Lampung",
    href: "https://lampung.bps.go.id",
  },
  bpsMain: {
    label: "Badan Pusat Statistik RI",
    href: "https://www.bps.go.id",
  },
  bpsTerms: {
    label: "Ketentuan Penggunaan BPS",
    href: "https://www.bps.go.id/id/term-of-use",
  },
  bpsWilkerstat: {
    label: "Peta Wilkerstat BPS RI",
    href: "https://sig.bps.go.id/peta-wilkerstat",
  },
} as const;

export const WILKERSTAT_DISCLAIMER =
  "Geometri peta kabupaten/kota (38 provinsi, 514 wilayah) menggunakan batas pemetaan statistik BPS Wilkerstat 2025 Periode 1 dan bukan penetapan batas wilayah administratif hukum definitif." as const;

/**
 * Phase 5.1 ARUNIKA primary navigation architecture (6 clean sections):
 * Beranda · Eksplorasi Nasional · Perbandingan · Insight · Metodologi · Studi Regional
 */
export const SITE_NAVIGATION: readonly NavItem[] = [
  { id: "beranda", label: "Beranda", href: "/", status: "ready" },
  {
    id: "eksplorasi-nasional",
    label: "Eksplorasi Nasional",
    href: "/eksplorasi-nasional/",
    status: "ready",
  },
  {
    id: "perbandingan-wilayah",
    label: "Perbandingan",
    href: "/perbandingan-wilayah/",
    status: "ready",
  },
  {
    id: "insight-pembangunan",
    label: "Insight",
    href: "/insight-pembangunan/",
    status: "ready",
  },
  {
    id: "metodologi-nasional",
    label: "Metodologi",
    href: "/metodologi-nasional/",
    status: "ready",
  },
  {
    id: "studi-regional",
    label: "Studi Regional",
    href: "/peta-interaktif/",
    status: "ready",
  },
] as const;
