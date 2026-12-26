import type { Metadata } from "next";
import { Container, Section } from "@/components/layout";
import { NationalHeroBanner } from "@/components/national/NationalHeroBanner";
import { NationalProvinceComparator } from "@/components/national/NationalProvinceComparator";
import { Alert, ScrollReveal } from "@/components/ui";
import {
  getNationalIndicatorRanking,
  getNationalObservations2025,
  getNationalProvinces2025,
  getNationalReferenceBenchmark,
} from "@/lib/data";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Perbandingan Antarprovinsi Indonesia (2025)",
  description:
    "Bandingkan hingga tiga provinsi Indonesia pada indikator Kemiskinan (Maret 2025), RLS Metode Baru (2025), dan UHH LF SP2020 (2025) beserta selisih angka dan posisi terhadap referensi BPS Indonesia.",
  pathname: "/perbandingan-wilayah/",
  keywords: ["perbandingan provinsi", "gap pembangunan Indonesia", "BPS 2025"],
});

export default function PerbandinganWilayahPage() {
  const provinces = getNationalProvinces2025();
  const observations = getNationalObservations2025();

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

  return (
    <>
      <NationalHeroBanner
        breadcrumb={[
          { label: "Beranda", href: "/" },
          { label: "Perbandingan Wilayah" },
        ]}
        kicker="Komparasi Antarprovinsi"
        title="Perbandingan Provinsi"
        accentWord="Indonesia"
        description="Pilih dua atau tiga provinsi untuk membandingkan Kemiskinan (Maret 2025), Rata-rata Lama Sekolah (Metode Baru), dan Umur Harapan Hidup (LF SP2020) berdampingan dengan angka resmi Indonesia BPS."
        imageSrc="/images/arunika-bright-archipelago.webp"
        imageAlt="Panorama pagi kepulauan Indonesia dari udara sebagai latar halaman Perbandingan Wilayah."
        meta="Satuan & periode eksplisit · URL perbandingan dapat dibagikan (?a=&b=&c=)"
        primaryCta={{ label: "Jelajahi 38 Provinsi", href: "/eksplorasi-nasional/" }}
        secondaryCta={{ label: "Insight Pembangunan", href: "/insight-pembangunan/" }}
      />

      <Section spacing="md" className="bg-li-canvas">
        <Container>
          <ScrollReveal variant="card">
            <NationalProvinceComparator
              provinces={provinces}
              observations={observations}
              rankingsByIndicator={rankingsByIndicator}
              benchmarksByIndicator={benchmarksByIndicator}
            />
          </ScrollReveal>

          <ScrollReveal variant="fade" className="mt-8">
            <Alert variant="info" title="Batas Interpretasi Perbandingan">
              Selisih angka menunjukkan perbedaan kondisi deskriptif antarprovinsi pada tahun referensi 2025, bukan ukuran kinerja pemerintahan daerah maupun hubungan sebab-akibat. Periode referensi kemiskinan mengacu pada Maret 2025 (bukan September 2025).
            </Alert>
          </ScrollReveal>
        </Container>
      </Section>
    </>
  );
}
