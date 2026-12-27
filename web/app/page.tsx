import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Container, Section } from "@/components/layout";
import { NationalIndonesiaMap } from "@/components/national/NationalIndonesiaMap";
import { Badge, ScrollReveal, StaggerGroup, StaggerItem } from "@/components/ui";
import {
  formatIndicatorNumeric,
  formatIndicatorValue,
  getNationalIndicatorInsight,
  getNationalIndicatorRanking,
  getNationalObservation2025,
  getNationalProvinces2025,
  getNationalReferenceBenchmark,
  loadNational2025Payload,
} from "@/lib/data";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "ARUNIKA — Understanding Indonesia Through Data",
  description:
    "Jelajahi, bandingkan, dan pahami perkembangan pembangunan 38 provinsi Indonesia (2021–2025) melalui data resmi Badan Pusat Statistik yang terstruktur, transparan, dan dapat ditelusuri.",
  pathname: "/",
  keywords: [
    "ARUNIKA",
    "Understanding Indonesia Through Data",
    "National Development Intelligence Platform",
    "38 provinsi Indonesia",
    "data pembangunan BPS 2021–2025",
  ],
});

const INDICATOR_READING_GUIDES = {
  kemiskinan: {
    accentTop: "border-t-[3px] border-t-[#1976D2]",
    dot: "bg-[#1976D2]",
    readingHint: "Nilai lebih rendah menunjukkan persentase penduduk miskin yang lebih kecil.",
  },
  rls: {
    accentTop: "border-t-[3px] border-t-[#0F766E]",
    dot: "bg-[#0F766E]",
    readingHint: "Nilai lebih tinggi menunjukkan rata-rata durasi sekolah penduduk 25+ lebih panjang.",
  },
  uhh: {
    accentTop: "border-t-[3px] border-t-[#D9A82E]",
    dot: "bg-[#D9A82E]",
    readingHint: "Nilai lebih tinggi menunjukkan estimasi rata-rata tahun hidup sejak lahir lebih panjang.",
  },
} as const;

const FEATURED_PROVINCE_CODES = [
  "11", // Aceh (Sumatera)
  "18", // Lampung (Sumatera — studi regional)
  "31", // DKI Jakarta (Jawa)
  "51", // Bali (Bali dan Nusa Tenggara)
  "64", // Kalimantan Timur (Kalimantan)
  "73", // Sulawesi Selatan (Sulawesi)
  "81", // Maluku (Maluku)
  "97", // Papua Pegunungan (Papua)
] as const;

const ANALYTICAL_QUESTIONS = [
  {
    step: "01",
    question: "Bagaimana distribusi kemiskinan di 38 provinsi Indonesia?",
    answer:
      "Jelajahi peta sebaran, filter per kelompok pulau, dan urutkan peringkat persentase penduduk miskin Maret 2025 dari terendah hingga tertinggi.",
    href: "/eksplorasi-nasional/",
    cta: "Buka Eksplorasi Nasional",
  },
  {
    step: "02",
    question: "Bagaimana kondisi di tingkat kabupaten dan kota?",
    answer:
      "Telusuri peta interaktif Wilkerstat 2025 dan tren historis 2021–2025 untuk seluruh 514 kabupaten/kota di 38 provinsi Indonesia.",
    href: "/peta-interaktif/",
    cta: "Jelajahi 514 Kab/Kota",
  },
  {
    step: "03",
    question: "Bagaimana posisi satu provinsi dibandingkan provinsi lain?",
    answer:
      "Bandingkan hingga tiga provinsi sekaligus berdampingan dengan selisih angka, peringkat nasional, dan tautan perbandingan yang dapat dibagikan.",
    href: "/perbandingan-wilayah/",
    cta: "Bandingkan Provinsi",
  },
  {
    step: "04",
    question: "Dari mana seluruh angka ini berasal dan apa batasannya?",
    answer:
      "Periksa tautan langsung tabel resmi BPS RI, catatan metodologi, pemisahan kode BPS vs Kemendagri Papua, dan peringatan era 34 vs 38 provinsi.",
    href: "/metodologi-nasional/",
    cta: "Verifikasi Sumber Data",
  },
] as const;

export default function HomePage() {
  const payload = loadNational2025Payload();
  const provinces = getNationalProvinces2025();
  const provinceMap = new Map(provinces.map((p) => [p.bps_code, p]));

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

  const insights = [
    getNationalIndicatorInsight("kemiskinan"),
    getNationalIndicatorInsight("rls"),
    getNationalIndicatorInsight("uhh"),
  ];

  const featuredProvinces = FEATURED_PROVINCE_CODES.map((code) => {
    const p = provinceMap.get(code)!;
    const pov = getNationalObservation2025(code, "kemiskinan");
    const rls = getNationalObservation2025(code, "rls");
    const uhh = getNationalObservation2025(code, "uhh");
    return {
      code,
      name: p.name,
      islandGroup: p.island_group,
      pov: formatIndicatorValue(pov?.value ?? null, "kemiskinan", pov?.raw_value_precision),
      rls: formatIndicatorValue(rls?.value ?? null, "rls", rls?.raw_value_precision),
      uhh: formatIndicatorValue(uhh?.value ?? null, "uhh", uhh?.raw_value_precision),
    };
  });

  const kpiItems = [
    { value: String(payload.summary.province_count), label: "Provinsi", note: "Kode BPS terverifikasi" },
    { value: "514", label: "Kab/Kota", note: "Peta Wilkerstat 2025" },
    { value: String(payload.summary.indicator_count), label: "Indikator", note: "Kemiskinan · RLS · UHH" },
    { value: "2021–2025", label: "Rentang Data", note: `Snapshot 2025: ${payload.summary.verified_observations} observasi` },
  ] as const;

  return (
    <>
      {/* ================================================================
          1. NATIONAL HERO — Full-Bleed Landscape Indonesian Archipelago
             + Deep Navy Left Gradient + Docked Translucent Stats Strip
         ================================================================ */}
      <section
        aria-labelledby="arunika-hero-title"
        className="relative flex min-h-145 flex-col justify-between overflow-hidden bg-[#0A2240] pt-24 text-white sm:min-h-160 lg:min-h-170"
      >
        <div
          aria-hidden="true"
          className="li-hero-backdrop pointer-events-none absolute inset-0"
        >
          <Image
            src="/images/arunika-hero-indonesia.webp"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-center"
          />
          {/* Deep Navy left gradient fading smoothly transparent to the right */}
          <div className="absolute inset-0 bg-[linear-gradient(96deg,rgba(10,34,64,0.92)_0%,rgba(18,52,90,0.78)_44%,rgba(18,52,90,0.28)_78%,rgba(10,34,64,0.12)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-[linear-gradient(to_top,rgba(10,34,64,0.78)_0%,transparent_100%)]" />
        </div>

        <span className="sr-only">
          Panorama udara kepulauan Indonesia dengan bentang laut dan pegunungan nusantara saat cahaya fajar.
        </span>

        <Container className="relative z-10 flex flex-1 items-center py-10 sm:py-14 lg:py-16">
          <div className="max-w-2xl">
            <p className="li-hero-eyebrow font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F2C14E] sm:text-xs">
              INTELIJEN PEMBANGUNAN NASIONAL · DATA 2021–2025
            </p>

            <h1
              id="arunika-hero-title"
              className="li-hero-heading mt-4 font-heading text-[2.25rem] font-extrabold leading-[1.06] tracking-tight text-white text-balance sm:text-5xl lg:text-[3.75rem]"
            >
              Understanding Indonesia
              <br />
              <span className="font-display font-semibold italic text-[#F2C14E]">
                Through Data.
              </span>
            </h1>

            <p className="li-hero-desc mt-5 max-w-xl text-[0.9375rem] leading-relaxed text-[#E2EDF8] sm:text-[1.0625rem]">
              Data pembangunan Indonesia tersebar di berbagai tabel dan publikasi,
              sehingga sulit ditelusuri dan dibandingkan. ARUNIKA membantu masyarakat
              mengeksplorasi sumber data, membandingkan kondisi antarwilayah, dan
              memahami indikator kemiskinan, pendidikan, serta kesehatan berdasarkan{" "}
              <strong className="font-semibold text-white">statistik BPS</strong>{" "}
              ({payload.summary.province_count} provinsi dan 514 kabupaten/kota)
              dengan metodologi yang transparan.
            </p>

            <div className="li-hero-actions mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/eksplorasi-nasional/"
                prefetch={false}
                className="li-pressable inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-[#12345A] shadow-li-2 hover:bg-[#F2C14E] hover:text-[#0A2240]"
              >
                <span>Jelajahi Nasional</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/peta-interaktif/"
                prefetch={false}
                className="li-pressable inline-flex min-h-12 items-center rounded-xl border border-white/40 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/20"
              >
                Peta 514 Kab/Kota
              </Link>
              <Link
                href="/perbandingan-wilayah/"
                prefetch={false}
                className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-[#E2EDF8] underline-offset-4 hover:text-[#F2C14E] hover:underline"
              >
                Bandingkan Provinsi →
              </Link>
            </div>
          </div>
        </Container>

        {/* Docked Deep Navy Translucent Hero Statistics Strip */}
        <div
          aria-label="Ringkasan Cakupan Data Nasional"
          className="relative z-20 border-t border-white/15 bg-[#0A2240]/86 backdrop-blur-md"
        >
          <Container>
            <div className="grid grid-cols-2 divide-y divide-white/10 sm:divide-y-0 lg:grid-cols-4 lg:divide-x lg:divide-white/15">
              {kpiItems.map((item, idx) => (
                <div
                  key={item.label}
                  className={`li-hero-card-${idx} flex flex-col justify-center px-3 py-4 sm:px-6 sm:py-5 ${idx % 2 === 1 ? "border-l border-white/10 lg:border-l-0" : ""}`}
                >
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-heading text-2xl font-extrabold leading-none tabular-nums text-white sm:text-3xl">
                      {item.value}
                    </span>
                    <span className="font-heading text-xs font-bold uppercase tracking-wide text-[#F2C14E] sm:text-[13px]">
                      {item.label}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#CBDDF0]">{item.note}</p>
                </div>
              ))}
            </div>
          </Container>
        </div>
      </section>

      {/* ================================================================
          3. NATIONAL DEVELOPMENT OVERVIEW — 3 Official BPS Benchmarks
         ================================================================ */}
      <Section spacing="md" className="bg-li-canvas">
        <Container>
          <ScrollReveal variant="text" className="mb-7 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="li-kicker">Ringkasan Indikator Pembangunan · BPS RI 2025</p>
              <h2 className="li-h2 mt-1">Tiga Indikator Kesejahteraan Utama Indonesia</h2>
            </div>
            <Link
              href="/metodologi-nasional/"
              prefetch={false}
              className="text-sm font-semibold text-li-blue-text underline-offset-4 transition-colors hover:text-li-navy hover:underline"
            >
              Verifikasi sumber resmi BPS →
            </Link>
          </ScrollReveal>

          <StaggerGroup className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {insights.map((ins, idx) => {
              const guide = INDICATOR_READING_GUIDES[ins.indicatorId];
              const unitShort = ins.indicatorId === "kemiskinan" ? "pp" : "Tahun";
              return (
                <StaggerItem key={ins.indicatorId} index={idx} stepMs={90}>
                  <article
                    className={`li-card-hover-bar flex h-full flex-col rounded-2xl border border-li-border bg-white p-6 shadow-li-1 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-li-border-strong hover:shadow-li-2 ${guide.accentTop}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-li-secondary">
                        <span aria-hidden="true" className={`size-2 rounded-full ${guide.dot}`} />
                        {ins.shortLabel}
                      </span>
                      <Badge variant="neutral">{ins.referencePeriod}</Badge>
                    </div>
                    <p className="mt-4 font-heading text-4xl font-extrabold tabular-nums text-li-navy">
                      {ins.officialIndonesiaFormatted}
                    </p>
                    <p className="mt-1 text-xs font-medium text-li-muted">
                      Angka referensi resmi Indonesia (BPS)
                    </p>
                    <p className="mt-3 text-xs leading-relaxed text-li-secondary">
                      {guide.readingHint}
                    </p>
                    <div className="mt-4 rounded-xl bg-li-surface-muted p-3.5 text-xs text-li-text">
                      <div className="flex justify-between gap-2">
                        <span className="text-li-secondary">Terendah</span>
                        <span className="font-semibold text-li-navy text-right">
                          {ins.lowestEntry?.provinceName} ({formatIndicatorValue(ins.lowestEntry?.value ?? null, ins.indicatorId, ins.lowestEntry?.rawValuePrecision)})
                        </span>
                      </div>
                      <div className="mt-1.5 flex justify-between gap-2">
                        <span className="text-li-secondary">Tertinggi</span>
                        <span className="font-semibold text-li-navy text-right">
                          {ins.highestEntry?.provinceName} ({formatIndicatorValue(ins.highestEntry?.value ?? null, ins.indicatorId, ins.highestEntry?.rawValuePrecision)})
                        </span>
                      </div>
                      <div className="mt-2 flex justify-between gap-2 border-t border-li-divider pt-2">
                        <span className="text-li-secondary">Rentang antardaerah</span>
                        <span className="font-mono font-bold text-li-blue-text">
                          {formatIndicatorNumeric(ins.gapMaxMin, ins.indicatorId)} {unitShort}
                        </span>
                      </div>
                    </div>
                    <p className="mt-auto pt-4 text-[11px] text-li-muted">
                      Sumber:{" "}
                      <a
                        href={ins.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-li-navy"
                      >
                        {ins.sourceTableName} ↗
                      </a>
                    </p>
                  </article>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </Container>
      </Section>

      {/* ================================================================
          4. INTERACTIVE NATIONAL CHOROPLETH MAP (38 PROVINCES)
         ================================================================ */}
      <Section spacing="md" className="border-y border-li-divider bg-li-surface-muted/75">
        <Container>
          <ScrollReveal variant="map">
            <NationalIndonesiaMap
              rankingsByIndicator={rankingsByIndicator}
              benchmarksByIndicator={benchmarksByIndicator}
              compact
            />
          </ScrollReveal>
        </Container>
      </Section>

      {/* ================================================================
          5. CROSS-PROVINCE INSIGHT HIGHLIGHTS
         ================================================================ */}
      <Section spacing="md" className="bg-li-canvas">
        <Container>
          <ScrollReveal variant="text" className="mb-7 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="li-kicker">Insight Lintas Provinsi</p>
              <h2 className="li-h2 mt-1">Kesenjangan yang Terlihat dari Data 2025</h2>
            </div>
            <Link
              href="/insight-pembangunan/"
              prefetch={false}
              className="text-sm font-semibold text-li-blue-text underline-offset-4 transition-colors hover:text-li-navy hover:underline"
            >
              Lihat seluruh insight &amp; distribusi pulau →
            </Link>
          </ScrollReveal>

          <StaggerGroup className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {insights.map((ins, idx) => (
              <StaggerItem key={ins.indicatorId} index={idx} stepMs={90}>
                <article className="li-card-hover-bar flex h-full flex-col rounded-2xl border border-li-border bg-white p-6 shadow-li-1 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-li-border-strong hover:shadow-li-2">
                  <h3 className="font-heading text-base font-bold text-li-navy">
                    {ins.officialName}
                  </h3>
                  <p className="mt-2.5 flex-1 text-sm leading-relaxed text-li-secondary">
                    {ins.factualObservation}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {ins.highestEntry && (
                      <Link
                        href={`/provinsi/${ins.highestEntry.provinceBpsCode}/`}
                        prefetch={false}
                        className="li-pressable inline-flex min-h-9 items-center rounded-lg border border-li-border bg-li-canvas px-3 text-xs font-semibold text-li-navy hover:border-li-blue hover:bg-li-soft-blue"
                      >
                        {ins.highestEntry.provinceName} →
                      </Link>
                    )}
                    {ins.lowestEntry && (
                      <Link
                        href={`/provinsi/${ins.lowestEntry.provinceBpsCode}/`}
                        prefetch={false}
                        className="li-pressable inline-flex min-h-9 items-center rounded-lg border border-li-border bg-li-canvas px-3 text-xs font-semibold text-li-navy hover:border-li-blue hover:bg-li-soft-blue"
                      >
                        {ins.lowestEntry.provinceName} →
                      </Link>
                    )}
                  </div>
                </article>
              </StaggerItem>
            ))}
          </StaggerGroup>
          <p className="mt-4 text-xs text-li-muted">
            Seluruh sorotan bersifat deskriptif pada tahun referensi 2025 dan tidak menyatakan hubungan sebab-akibat.
          </p>
        </Container>
      </Section>

      {/* ================================================================
          6. NATIONAL EXPLORATION — 7 Island Groups Directory Entry
         ================================================================ */}
      <Section spacing="md" className="border-t border-li-divider bg-white">
        <Container>
          <ScrollReveal variant="text" className="mb-7 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="li-kicker">Akses Eksplorasi Nasional</p>
              <h2 className="li-h2 mt-1">Profil Provinsi dari 7 Kelompok Pulau</h2>
              <p className="mt-1 text-sm text-li-secondary">
                Pilih provinsi perwakilan atau buka direktori lengkap 38 provinsi Indonesia.
              </p>
            </div>
            <Link
              href="/eksplorasi-nasional/"
              prefetch={false}
              className="li-pressable inline-flex min-h-11 items-center rounded-xl bg-li-navy px-5 text-xs font-semibold text-white shadow-li-1 hover:bg-li-navy-hover"
            >
              Lihat Semua 38 Provinsi →
            </Link>
          </ScrollReveal>

          <StaggerGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featuredProvinces.map((p, idx) => (
              <StaggerItem key={p.code} index={idx} stepMs={65}>
                <Link
                  href={`/provinsi/${p.code}/`}
                  prefetch={false}
                  className="group block h-full"
                >
                  <article className="li-card-hover-bar flex h-full flex-col rounded-2xl border border-li-border bg-li-canvas/60 p-5 shadow-li-0 transition-[transform,border-color,background-color,box-shadow] duration-200 group-hover:-translate-y-1 group-hover:border-li-blue/60 group-hover:bg-white group-hover:shadow-li-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-li-muted">
                        BPS {p.code}
                      </span>
                      <Badge variant="neutral">{p.islandGroup}</Badge>
                    </div>
                    <h3 className="mt-2.5 font-heading text-base font-extrabold text-li-navy transition-colors group-hover:text-li-blue-text">
                      {p.name}
                    </h3>
                    <dl className="mt-3 flex flex-col gap-1.5 border-t border-li-border-soft pt-3 text-xs">
                      <div className="flex justify-between">
                        <dt className="text-li-secondary">Kemiskinan</dt>
                        <dd className="font-mono font-bold text-li-navy tabular-nums">{p.pov}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-li-secondary">RLS (25+)</dt>
                        <dd className="font-mono font-bold text-li-navy tabular-nums">{p.rls}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-li-secondary">UHH</dt>
                        <dd className="font-mono font-bold text-li-navy tabular-nums">{p.uhh}</dd>
                      </div>
                    </dl>
                  </article>
                </Link>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </Container>
      </Section>

      {/* ================================================================
          7. GUIDED QUESTIONS — From Data to Insight
         ================================================================ */}
      <Section spacing="md" className="border-t border-li-divider bg-li-canvas">
        <Container>
          <ScrollReveal variant="text" className="mb-7 max-w-2xl">
            <p className="li-kicker">Dari Data ke Insight</p>
            <h2 className="li-h2 mt-1">Pertanyaan Kunci Pembangunan Indonesia</h2>
            <p className="mt-1 text-sm text-li-secondary">
              ARUNIKA memandu pengguna berpindah dari angka mentah menuju pemahaman lintas wilayah yang bertanggung jawab.
            </p>
          </ScrollReveal>
          <StaggerGroup className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {ANALYTICAL_QUESTIONS.map((item, idx) => (
              <StaggerItem key={item.step} index={idx} stepMs={75}>
                <article className="flex h-full flex-col rounded-2xl border border-li-border bg-white p-6 shadow-li-1 transition-[border-color,box-shadow] duration-200 hover:border-li-border-strong hover:shadow-li-2">
                  <span className="font-mono text-xs font-bold text-li-gold">
                    LANGKAH {item.step}
                  </span>
                  <h3 className="mt-2 font-heading text-lg font-bold text-li-navy">
                    {item.question}
                  </h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-li-secondary">
                    {item.answer}
                  </p>
                  <div className="mt-4">
                    <Link
                      href={item.href}
                      prefetch={false}
                      className="inline-flex min-h-10 items-center text-sm font-semibold text-li-blue-text underline-offset-4 transition-colors hover:text-li-navy hover:underline"
                    >
                      {item.cta} →
                    </Link>
                  </div>
                </article>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </Container>
      </Section>

      {/* ================================================================
          8. EKSPLORASI PEMBANGUNAN NASIONAL (38 Provinces · 2021–2025)
         ================================================================ */}
      <Section spacing="md" className="border-t border-li-divider bg-li-soft-blue/70">
        <Container>
          <ScrollReveal variant="card">
            <div className="overflow-hidden rounded-2xl border border-li-info-border bg-white shadow-li-1">
              <div className="grid grid-cols-1 lg:grid-cols-12">
                <div className="p-6 sm:p-8 lg:col-span-7">
                  <Badge variant="primary">EKSPLORASI DATA NASIONAL</Badge>
                  <h2 className="mt-3 font-heading text-2xl font-extrabold text-li-navy sm:text-[1.75rem]">
                    Eksplorasi Pembangunan Nasional
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-li-secondary">
                    Telusuri perkembangan pembangunan Indonesia hingga tingkat kabupaten/kota
                    melalui data kemiskinan, pendidikan, dan kesehatan. Bandingkan kondisi
                    antarprovinsi, pahami perbedaan wilayah, dan temukan insight berdasarkan
                    data resmi BPS.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-li-navy">
                    <span className="rounded-lg border border-li-border bg-li-canvas px-3 py-1.5">
                      Kemiskinan
                    </span>
                    <span className="rounded-lg border border-li-border bg-li-canvas px-3 py-1.5">
                      Rata-rata Lama Sekolah
                    </span>
                    <span className="rounded-lg border border-li-border bg-li-canvas px-3 py-1.5">
                      Umur Harapan Hidup
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-li-secondary">
                    <strong className="font-semibold text-li-navy">
                      38 provinsi · 514 kabupaten/kota · Data historis 2021–2025 · Snapshot nasional 2025: 114 observasi.
                    </strong>{" "}
                    Cakupan dan ketersediaan data berbeda menurut tahun; pemekaran wilayah
                    administratif Papua memengaruhi keterbandingan seri 2021–2023 (34 provinsi)
                    dengan 2024–2025 (38 provinsi).
                  </p>
                  <div className="mt-6 flex flex-wrap gap-2.5">
                    <Link
                      href="/eksplorasi-nasional/"
                      prefetch={false}
                      className="li-pressable inline-flex min-h-11 items-center rounded-xl bg-li-navy px-5 text-xs font-semibold text-white hover:bg-li-navy-hover"
                    >
                      Jelajahi Data Nasional →
                    </Link>
                    <Link
                      href="/peta-interaktif/"
                      prefetch={false}
                      className="li-pressable inline-flex min-h-11 items-center rounded-xl border border-li-border-strong bg-white px-5 text-xs font-semibold text-li-navy hover:bg-li-surface-muted"
                    >
                      Peta 514 Kab/Kota
                    </Link>
                    <Link
                      href="/perbandingan-wilayah/"
                      prefetch={false}
                      className="li-pressable inline-flex min-h-11 items-center rounded-xl border border-li-border bg-li-canvas px-4 text-xs font-semibold text-li-navy hover:bg-li-surface-muted"
                    >
                      Bandingkan Provinsi
                    </Link>
                  </div>
                  <p className="mt-4 text-xs text-li-secondary">
                    Studi kasus regional mendalam:{" "}
                    <Link
                      href="/analisis-data/"
                      prefetch={false}
                      className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-li-navy"
                    >
                      Analisis Provinsi Lampung (15 Kab/Kota, 2021–2025) →
                    </Link>
                  </p>
                </div>
                <div className="relative min-h-55 bg-li-surface-muted lg:col-span-5">
                  <Image
                    src="/images/arunika-bright-archipelago.webp"
                    alt="Ilustrasi kepulauan Indonesia untuk eksplorasi pembangunan nasional 38 provinsi"
                    fill
                    sizes="(max-width: 1024px) 100vw, 42vw"
                    className="object-cover"
                  />
                  <div className="hidden lg:block lg:absolute lg:inset-0 lg:bg-[linear-gradient(to_right,rgba(255,255,255,0.68)_0%,transparent_28%)]" />
                </div>
              </div>
            </div>
          </ScrollReveal>
        </Container>
      </Section>

      {/* ================================================================
          9. DATA TRANSPARENCY & SOURCE ATTRIBUTION
         ================================================================ */}
      <Section spacing="sm" className="border-t border-li-divider bg-white">
        <Container>
          <ScrollReveal variant="fade" className="flex flex-col gap-3 text-xs leading-relaxed text-li-secondary sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-3xl">
              <strong className="font-semibold text-li-navy">Transparansi Data:</strong>{" "}
              ARUNIKA merupakan platform literasi informasi publik independen (bukan situs resmi BPS atau pemerintah). Data nasional bersumber langsung dari tabel resmi Badan Pusat Statistik (BPS) RI periode 2021–2025 (34 provinsi pada 2021–2023 dan 38 provinsi pada 2024–2025; snapshot 2025 berisi 114 observasi) tanpa interpolasi maupun pengisian angka nol. Angka referensi nasional BPS berbeda dari rata-rata sederhana antarprovinsi karena dihitung pada populasi nasional, bukan rerata aritmetika provinsi.
            </p>
            <Link
              href="/metodologi-nasional/"
              prefetch={false}
              className="shrink-0 font-semibold text-li-blue-text underline underline-offset-4 hover:text-li-navy"
            >
              Lihat Metodologi &amp; Sumber →
            </Link>
          </ScrollReveal>
        </Container>
      </Section>
    </>
  );
}
