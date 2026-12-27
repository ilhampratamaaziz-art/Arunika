import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { Container, Section } from "@/components/layout";
import {
  NationalRegionalExplorer,
  type ProvinceChunkPayload,
  type RegionalIndexPayload,
} from "@/components/regional/NationalRegionalExplorer";
import { DataSourceNote, PageIntro } from "@/components/pages";
import { getGeographic2025Summary, getGeographicProvenance } from "@/lib/data";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Peta & Data Kabupaten/Kota — 38 Provinsi & 514 Wilayah (2021–2025)",
  description:
    "Eksplorasi peta choropleth interaktif Wilkerstat 2025 dan tabel peringkat kabupaten/kota ARUNIKA untuk seluruh 38 provinsi dan 514 kabupaten/kota Indonesia (2021–2025) bersumber dari BPS RI.",
  pathname: "/peta-interaktif/",
  keywords: [
    "studi regional Indonesia",
    "data kabupaten kota BPS 2021–2025",
    "peta interaktif 38 provinsi",
    "Wilkerstat 2025",
    "ARUNIKA regional explorer",
  ],
});

export default function PetaInteraktifPage() {
  const geoProvenance = getGeographicProvenance();
  const geoSummary = getGeographic2025Summary();
  const regionalIndex = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "public/data/regencies/index.json"), "utf8")
  ) as RegionalIndexPayload;
  const initialLampungChunk = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "public/data/regencies/18.json"), "utf8")
  ) as ProvinceChunkPayload;

  return (
    <>
      <PageIntro
        title="Peta & Data Kabupaten/Kota (38 Provinsi · 514 Wilayah)"
        description="Eksplorasi tingkat kabupaten/kota terpadu periode 2021–2025 berbasis data resmi BPS RI untuk Kemiskinan, Pendidikan (RLS), dan Kesehatan (UHH LF SP2020). Peta choropleth interaktif Wilkerstat 2025 dan tabel peringkat terverifikasi tersedia untuk seluruh 38 provinsi dan 514 kabupaten/kota."
        accent="navy"
        showYearBadge={false}
        heroArtwork={{
          src: "/images/arunika-bright-archipelago.webp",
          alt: "Latar visual kepulauan Indonesia untuk eksplorasi pembangunan regional ARUNIKA.",
          layout: "backdrop",
          objectPosition: "object-[right_72%]",
          mobileObjectPosition: "object-[76%_72%]",
          mobileBlend: "top-aperture",
        }}
        breadcrumb={[
          { label: "Beranda", href: "/" },
          { label: "Kabupaten/Kota (38 Provinsi)" },
        ]}
      />

      {/* Primary Unified National Regional Explorer Workspace */}
      <Container>
        <section
          id="kanvas-peta"
          aria-labelledby="kanvas-peta-heading"
          className="li-hero-enter py-4 md:py-5"
        >
          <h2 id="kanvas-peta-heading" className="sr-only">
            Eksplorasi Regional 38 Provinsi dan 514 Kabupaten/Kota (2021–2025)
          </h2>
          <NationalRegionalExplorer
            initialIndex={regionalIndex}
            initialLampungChunk={initialLampungChunk}
            lampungGeoMeta={{
              featureCount: geoSummary.featureCount,
              matchedRegionCount: geoSummary.matchedRegionCount,
              unmatchedRegionCount: geoSummary.unmatchedRegionCount,
              sourceOrganization: geoProvenance.sourceOrganization,
              crs: geoProvenance.crs,
              geometryType: geoProvenance.geometryType,
            }}
          />
        </section>

        <Section spacing="sm">
          <DataSourceNote includeWilkerstatDisclaimer />
        </Section>
      </Container>
    </>
  );
}
