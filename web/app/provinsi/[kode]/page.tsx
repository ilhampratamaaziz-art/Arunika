import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container, Section } from "@/components/layout";
import { ProvinceIntelligenceView } from "@/components/national/ProvinceIntelligenceView";
import { PageIntro } from "@/components/pages";
import { Alert, Badge } from "@/components/ui";
import {
  buildProvinceIntelligenceProfile,
  getNationalProvinces2025,
} from "@/lib/data";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-static";

export function generateStaticParams(): { kode: string }[] {
  return getNationalProvinces2025().map((p) => ({ kode: p.bps_code }));
}

interface ProvincePageProps {
  readonly params: Promise<{ readonly kode: string }>;
}

export async function generateMetadata({
  params,
}: ProvincePageProps): Promise<Metadata> {
  const { kode } = await params;
  const province = getNationalProvinces2025().find((p) => p.bps_code === kode);
  if (!province) {
    return buildPageMetadata({
      title: "Provinsi Tidak Ditemukan",
      description: "Kode provinsi tidak tersedia di registry nasional ARUNIKA.",
      noIndex: true,
    });
  }
  return buildPageMetadata({
    title: `Profil Intelijen Provinsi ${province.name} (2025)`,
    description: `Profil intelijen pembangunan Provinsi ${province.name} (BPS ${province.bps_code}): Kemiskinan (Maret 2025), RLS Metode Baru (2025), UHH LF SP2020 (2025), posisi distribusi nasional, dan perbandingan kelompok pulau ${province.island_group}.`,
    pathname: `/provinsi/${province.bps_code}/`,
  });
}

export default async function ProvinceProfilePage({ params }: ProvincePageProps) {
  const { kode } = await params;
  const profile = buildProvinceIntelligenceProfile(kode);
  if (!profile) {
    notFound();
  }

  const p = profile.province;

  return (
    <>
      <PageIntro
        breadcrumb={[
          { label: "Beranda", href: "/" },
          { label: "Eksplorasi Nasional", href: "/eksplorasi-nasional/" },
          { label: p.name },
        ]}
        contextLabel={`Profil Intelijen Provinsi · ${p.islandGroup}`}
        title={`Provinsi ${p.name}`}
        description={`Snapshot terverifikasi tahun 2025 untuk ${p.officialBpsName} (Kode BPS: ${p.bpsCode}, Kode Kemendagri PUM: ${p.kemendagriCode}). Posisi pada distribusi 38 provinsi, benchmark resmi BPS vs rata-rata sederhana, serta perbandingan kelompok pulau ${p.islandGroup}.`}
        heroArtwork={{
          src: "/images/arunika-bright-archipelago.webp",
          alt: `Latar panorama kepulauan Indonesia pada profil Provinsi ${p.name}.`,
          objectPosition: "object-right",
          mobileBlend: "top-aperture",
        }}
      />

      <Section spacing="md" className="bg-li-canvas">
        <Container className="flex flex-col gap-6">
          {/* Code identity strip */}
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary">Kode BPS: {p.bpsCode}</Badge>
            <Badge variant="neutral">Kode Kemendagri (PUM): {p.kemendagriCode}</Badge>
            <Badge variant="neutral">Kelompok Pulau: {p.islandGroup}</Badge>
            <Badge variant="success">Terverifikasi BPS 2025</Badge>
          </div>

          {p.isPapuaExpansion && (
            <Alert
              variant="warning"
              title="Catatan Pemekaran Wilayah Papua (Kode BPS ≠ Kode Kemendagri)"
            >
              Provinsi {p.name} memiliki kode BPS <strong>{p.bpsCode}</strong> yang berbeda dari kode administrasi Kemendagri PUM <strong>{p.kemendagriCode}</strong>. Karena pemekaran wilayah Papua tahun 2022, data 2025 tidak boleh dibandingkan langsung atau diagregasikan otomatis dengan seri historis 34 provinsi pra-2022 tanpa crosswalk resmi BPS.
            </Alert>
          )}

          {p.isLampung && (
            <Alert
              variant="info"
              title="Tersedia Studi Regional Kabupaten/Kota Provinsi Lampung (2021–2025)"
            >
              Selain snapshot tingkat provinsi 2025 di halaman ini (angka resmi provinsi berbobot penduduk: Kemiskinan 10,00%, RLS 8,61 Tahun, UHH 74,71 Tahun), ARUNIKA menyediakan dataset historis 15 kabupaten/kota Lampung tahun 2021–2025.{" "}
              <Link
                href="/peta-interaktif/?prov=18"
                prefetch={false}
                className="font-semibold underline underline-offset-2 hover:text-li-navy"
              >
                Buka Peta Kab/Kota Lampung →
              </Link>
              {" · "}
              <Link
                href="/analisis-data/"
                prefetch={false}
                className="font-semibold underline underline-offset-2 hover:text-li-navy"
              >
                Analisis Mendalam Lampung →
              </Link>
            </Alert>
          )}

          <ProvinceIntelligenceView profile={profile} />

          {/* Navigation Actions */}
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/eksplorasi-nasional/"
              prefetch={false}
              className="li-pressable inline-flex min-h-11 items-center rounded-xl border border-li-border bg-white px-5 text-sm font-semibold text-li-navy hover:bg-li-soft-blue"
            >
              ← Kembali ke Eksplorasi 38 Provinsi
            </Link>
            <Link
              href={`/peta-interaktif/?prov=${p.bpsCode}`}
              prefetch={false}
              className="li-pressable inline-flex min-h-11 items-center rounded-xl border border-li-info-border bg-li-soft-blue px-5 text-sm font-semibold text-li-navy hover:bg-white"
            >
              Lihat Kab/Kota {p.name}
            </Link>
            <Link
              href="/insight-pembangunan/"
              prefetch={false}
              className="li-pressable inline-flex min-h-11 items-center rounded-xl border border-li-border bg-white px-5 text-sm font-semibold text-li-navy hover:bg-li-soft-blue"
            >
              Lihat Insight Nasional
            </Link>
            <Link
              href="/metodologi-nasional/"
              prefetch={false}
              className="li-pressable inline-flex min-h-11 items-center rounded-xl border border-li-border bg-li-canvas px-5 text-sm font-semibold text-li-navy hover:bg-li-surface-muted"
            >
              Verifikasi Metodologi &amp; Sumber
            </Link>
          </div>
        </Container>
      </Section>
    </>
  );
}
