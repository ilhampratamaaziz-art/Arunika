import type { Metadata } from "next";
import Link from "next/link";
import { Container, Section } from "@/components/layout";
import { NationalHeroBanner } from "@/components/national/NationalHeroBanner";
import { NationalIndonesiaMap } from "@/components/national/NationalIndonesiaMap";
import { NationalProvinceExplorer } from "@/components/national/NationalProvinceExplorer";
import { ScrollReveal } from "@/components/ui";
import {
  getNationalIndicatorInsight,
  getNationalIndicatorRanking,
  getNationalProvinces2025,
  getNationalReferenceBenchmark,
} from "@/lib/data";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Eksplorasi Nasional 38 Provinsi (2025)",
  description:
    "Jelajahi peta choropleth Indonesia, cari, filter kelompok pulau, dan urutkan peringkat Kemiskinan (Maret 2025), RLS Metode Baru (2025), dan UHH LF SP2020 (2025) untuk seluruh 38 provinsi Indonesia dari BPS RI.",
  pathname: "/eksplorasi-nasional/",
  keywords: ["eksplorasi nasional", "peta Indonesia 38 provinsi", "peringkat provinsi BPS 2025"],
});

export default function EksplorasiNasionalPage() {
  const provinces = getNationalProvinces2025();
  const islandGroups = [...new Set(provinces.map((p) => p.island_group))];

  const rankingsByIndicator = {
    kemiskinan: getNationalIndicatorRanking("kemiskinan"),
    rls: getNationalIndicatorRanking("rls"),
    uhh: getNationalIndicatorRanking("uhh"),
  };

  const benchmarksByIndicator = {
    kemiskinan: getNationalReferenceBenchmark("kemiskinan"),
    rls: getNationalReferenceBenchmark("rls"),
    uhh: getNationalReferenceBenchmark("uhh"),
  };

  const simpleMeansByIndicator = {
    kemiskinan: getNationalIndicatorInsight("kemiskinan").simpleMean38,
    rls: getNationalIndicatorInsight("rls").simpleMean38,
    uhh: getNationalIndicatorInsight("uhh").simpleMean38,
  };

  return (
    <>
      <NationalHeroBanner
        breadcrumb={[
          { label: "Beranda", href: "/" },
          { label: "Eksplorasi Nasional" },
        ]}
        kicker="Eksplorasi 38 Provinsi Indonesia"
        title="Eksplorasi Nasional"
        accentWord="38 Provinsi"
        description="Peta sebaran interaktif, peringkat nasional, dan filter kelompok pulau berbasis data resmi BPS tahun 2025 untuk Kemiskinan (Maret 2025), RLS (Metode Baru), dan UHH (LF SP2020)."
        imageSrc="/images/arunika-bright-civic.webp"
        imageAlt="Panorama siang hari infrastruktur transportasi dan ruang publik modern Indonesia yang cerah sebagai latar Eksplorasi Nasional."
        meta="114/114 observasi terverifikasi · 0 nilai hilang · Sumber: BPS RI (2025)"
        primaryCta={{ label: "Bandingkan Provinsi →", href: "/perbandingan-wilayah/" }}
        secondaryCta={{ label: "Metodologi & Sumber", href: "/metodologi-nasional/" }}
      />

      <Section spacing="md" className="bg-li-canvas">
        <Container className="flex flex-col gap-8">
          <ScrollReveal variant="map">
            <NationalIndonesiaMap
              rankingsByIndicator={rankingsByIndicator}
              benchmarksByIndicator={benchmarksByIndicator}
            />
          </ScrollReveal>

          <ScrollReveal variant="card">
            <NationalProvinceExplorer
              rankingsByIndicator={rankingsByIndicator}
              benchmarksByIndicator={benchmarksByIndicator}
              islandGroups={islandGroups}
              simpleMeansByIndicator={simpleMeansByIndicator}
            />
          </ScrollReveal>

          <ScrollReveal variant="fade">
            <div className="flex flex-col gap-2 rounded-xl border border-li-border bg-white p-5 text-xs leading-relaxed text-li-secondary shadow-li-0 sm:flex-row sm:items-center sm:justify-between">
              <p>
                Ingin menelaah data historis tingkat kabupaten/kota? Buka{" "}
                <Link
                  href="/peta-interaktif/"
                  prefetch={false}
                  className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-li-navy"
                >
                  Peta &amp; Data Kabupaten/Kota: 38 Provinsi &amp; 514 Wilayah (2021–2025) →
                </Link>
              </p>
              <Link
                href="/analisis-data/"
                prefetch={false}
                className="shrink-0 font-semibold text-li-secondary underline underline-offset-2 hover:text-li-navy"
              >
                Studi kasus regional Lampung →
              </Link>
            </div>
          </ScrollReveal>
        </Container>
      </Section>
    </>
  );
}
