import type { Metadata } from "next";
import Link from "next/link";
import { Container, Section } from "@/components/layout";
import { NationalHeroBanner } from "@/components/national/NationalHeroBanner";
import { Alert, Badge, Card, ScrollReveal, StaggerGroup, StaggerItem } from "@/components/ui";
import {
  getAllProvinces,
  getNationalSourceAttributions,
  loadNational2025Payload,
  NATIONAL_GEOGRAPHY_ERAS,
  PAPUA_EXPANSION_BPS_CODES,
} from "@/lib/data";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Metodologi & Sumber Data Nasional",
  description:
    "Alur pengolahan data, sumber resmi BPS RI, definisi indikator, URL yang dikecualikan karena perbedaan metodologi, strategi batas historis 34 vs 38 provinsi, serta pemetaan kode BPS vs Kemendagri wilayah Papua.",
  pathname: "/metodologi-nasional/",
  keywords: ["metodologi ARUNIKA", "sumber BPS nasional", "kode BPS Papua"],
});

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Sumber Resmi BPS",
    detail:
      "Pengambilan langsung tabel resmi www.bps.go.id, master kode BPS SIG API, dan verifikasi silang metadata SIRUSA.",
  },
  {
    step: "02",
    title: "Normalisasi Kode Wilayah",
    detail:
      "Pemisahan tegas antara kode BPS (2 digit) dan kode Kemendagri PUM, khususnya 6 provinsi Papua pasca-pemekaran 2022.",
  },
  {
    step: "03",
    title: "8 Gate Validasi Fail-Closed",
    detail:
      "Pemeriksaan NG1–NG8: integritas file, 38 kode unik, anti-duplikat, satuan baku, konsistensi metodologi, dan provenance.",
  },
  {
    step: "04",
    title: "Visualisasi & Insight Terbuka",
    detail:
      "Peta interaktif 38 provinsi, peringkat, perbandingan URL berbagi, dan insight deterministik tanpa klaim sebab-akibat.",
  },
] as const;

export default function MetodologiNasionalPage() {
  const payload = loadNational2025Payload();
  const attributions = getNationalSourceAttributions();
  const papuaProvinces = getAllProvinces().filter(
    (p) => p.bpsCode !== null && PAPUA_EXPANSION_BPS_CODES.has(p.bpsCode)
  );

  return (
    <>
      <NationalHeroBanner
        breadcrumb={[
          { label: "Beranda", href: "/" },
          { label: "Metodologi & Sumber Data Nasional" },
        ]}
        kicker="Transparansi & Keterlacakan"
        title="Metodologi dan Sumber"
        accentWord="Data Nasional"
        description={`Seluruh angka nasional ARUNIKA berasal dari tabel statistik resmi BPS RI tahun 2025 yang diverifikasi langsung (diakses ${payload.retrieval_date}).`}
        imageSrc="/images/arunika-bright-archipelago.webp"
        imageAlt="Panorama pagi kepulauan Indonesia sebagai latar halaman Metodologi dan Sumber Data."
        meta={`Versi dataset: ${payload.dataset_version} · 8/8 gate validasi NG1–NG8 LOLOS`}
      />

      <Section spacing="md" className="bg-li-canvas">
        <Container className="flex flex-col gap-8">
          {/* Editorial Data Pipeline Flow */}
          <ScrollReveal variant="card">
            <Card className="p-5 sm:p-6">
              <h2 className="font-heading text-lg font-bold text-li-navy">
                Alur Pengolahan Data: Dari Sumber Resmi Menuju Insight
              </h2>
              <p className="mt-1 text-xs text-li-secondary">
                Setiap angka melalui empat tahapan deterministik sebelum ditampilkan di antarmuka ARUNIKA.
              </p>
              <StaggerGroup className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {PIPELINE_STEPS.map((st, idx) => (
                  <StaggerItem key={st.step} index={idx} stepMs={70}>
                    <div className="h-full rounded-xl border border-li-border bg-li-canvas p-4 transition-colors hover:border-li-border-strong">
                      <span className="font-mono text-xs font-bold text-[#92400E]">
                        TAHAP {st.step}
                      </span>
                      <h3 className="mt-1 font-heading text-sm font-bold text-li-navy">
                        {st.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-li-secondary">
                        {st.detail}
                      </p>
                    </div>
                  </StaggerItem>
                ))}
              </StaggerGroup>
            </Card>
          </ScrollReveal>

          {/* Official BPS Sources Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-li-divider bg-li-canvas px-5 py-4">
              <h2 className="font-heading text-lg font-bold text-li-navy">
                1. Sumber Resmi BPS RI (Snapshot 2025)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-li-divider text-xs font-semibold uppercase tracking-wide text-li-secondary">
                    <th scope="col" className="px-5 py-3">Indikator</th>
                    <th scope="col" className="px-5 py-3">Tabel Resmi BPS</th>
                    <th scope="col" className="px-5 py-3">Periode</th>
                    <th scope="col" className="px-5 py-3">Diperbarui BPS</th>
                    <th scope="col" className="px-5 py-3">Diakses</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-li-border-soft">
                  {attributions.map((a) => (
                    <tr key={a.indicatorId}>
                      <td className="px-5 py-4 font-semibold text-li-navy">
                        {a.officialName}
                      </td>
                      <td className="px-5 py-4">
                        <a
                          href={a.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-li-blue-text underline underline-offset-2 hover:text-li-navy"
                        >
                          {a.sourceTableName} ↗
                        </a>
                      </td>
                      <td className="px-5 py-4 text-xs text-li-secondary">
                        {a.referencePeriod}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-li-secondary">
                        {a.lastUpdated}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-li-secondary">
                        {a.retrievalDate}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Excluded Non-Matching Sources */}
          <Card className="p-5 sm:p-6">
            <h2 className="font-heading text-lg font-bold text-li-navy">
              2. Audit Metodologi: Tautan yang Dikecualikan
            </h2>
            <p className="mt-1 text-xs text-li-secondary">
              Selama verifikasi langsung terhadap portal BPS, beberapa tautan awal tidak digunakan untuk menjaga konsistensi metodologi dengan indikator IPM Metode Baru dan Kemiskinan Maret.
            </p>
            <ul className="mt-4 flex flex-col gap-3">
              {payload.excluded_non_matching_urls.map((ex) => (
                <li
                  key={ex.url}
                  className="rounded-xl border border-li-border bg-li-canvas p-4 text-xs leading-relaxed text-li-text"
                >
                  <p className="font-semibold text-li-navy break-all">{ex.url}</p>
                  <p className="mt-1">
                    <strong>Alasan pengecualian:</strong> {ex.reason}
                  </p>
                  <p className="mt-1 break-all text-li-secondary">
                    <strong>Diganti dengan:</strong> {ex.replaced_with}
                  </p>
                </li>
              ))}
            </ul>
          </Card>

          {/* Historical Boundary Comparability Warning */}
          <Card className="p-5 sm:p-6">
            <h2 className="font-heading text-lg font-bold text-li-navy">
              3. Komparabilitas Geografi Historis (34 vs 38 Provinsi)
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {Object.values(NATIONAL_GEOGRAPHY_ERAS).map((era) => (
                <div
                  key={era.eraId}
                  className="rounded-xl border border-li-border bg-li-canvas p-4"
                >
                  <Badge variant="neutral">{era.provinceCount} Provinsi</Badge>
                  <h3 className="mt-2 font-heading text-sm font-bold text-li-navy">
                    {era.label}
                  </h3>
                  <p className="mt-1 text-xs text-li-secondary">
                    {era.validYearsNote}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-li-text">
                    {era.notes}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          {/* BPS vs Kemendagri Papua Code Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-li-divider bg-li-canvas px-5 py-4">
              <h2 className="font-heading text-lg font-bold text-li-navy">
                4. Pemetaan Resmi Kode BPS vs Kemendagri (Wilayah Papua)
              </h2>
              <p className="mt-1 text-xs text-li-secondary">
                Diverifikasi silang dari BPS SIG API (kode-relasi/provinces) dan BPS SIRUSA variabel Provinsi.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-li-divider text-xs font-semibold uppercase tracking-wide text-li-secondary">
                    <th scope="col" className="px-5 py-3">Provinsi</th>
                    <th scope="col" className="px-5 py-3">Kode BPS</th>
                    <th scope="col" className="px-5 py-3">Kode Kemendagri (PUM)</th>
                    <th scope="col" className="px-5 py-3">Internal Region ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-li-border-soft font-mono text-xs tabular-nums">
                  {papuaProvinces.map((p) => (
                    <tr key={p.regionId}>
                      <td className="px-5 py-3 font-sans text-sm font-semibold text-li-navy">
                        {p.name}
                      </td>
                      <td className="px-5 py-3 font-bold text-li-navy">{p.bpsCode}</td>
                      <td className="px-5 py-3 text-li-secondary">{p.kemendagriCode}</td>
                      <td className="px-5 py-3 text-li-secondary">{p.regionId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Alert variant="warning" title="Keterbatasan & Sumber Batas Peta">
            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed">
              <li>
                Peta nasional 38 provinsi menggunakan geometri indikatif berlisensi MIT (
                <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[11px]">
                  denyherianto/indonesia-geojson-topojson-maps-with-38-provinces
                </code>
                ) yang kode BPS/Kemendagri wilayah Papua-nya telah dinormalisasi terhadap BPS SIG API. Bukan penetapan batas hukum definitif pemerintah.
              </li>
              <li>
                Data historis nasional mencakup <strong>2021–2025</strong> (<strong>534</strong> observasi provinsi + <strong>15</strong> benchmark resmi BPS RI): <strong>2021–2023</strong> memuat 34 provinsi pra-pemekaran (4 DOB Papua bernilai <code>null</code>, total 36 sel), sedangkan <strong>2024–2025</strong> memuat 38 provinsi penuh. Data tingkat kabupaten/kota mencakup <strong>514 wilayah</strong> (<strong>7.710</strong> observasi: 7.476 langsung, 156 sumber provinsi induk, dan 78 dikelompokkan ulang BPS).
              </li>
              <li>
                Pengambilan data otomatis via BPS Web API belum dikonfigurasi (
                <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[11px]">
                  BPS_API_KEY
                </code>{" "}
                tidak dipasang).
              </li>
              <li>
                <strong>ARUNIKA AI</strong> melayani tanya-jawab deterministik untuk <strong>seri historis nasional 2021–2025</strong> (34 provinsi untuk 2021–2023; 38 provinsi untuk 2024–2025), <strong>konteks kabupaten/kota pada Studi Regional (514 wilayah)</strong>, serta <strong>Studi Regional Lampung (15 kabupaten/kota, 2021–2025)</strong>. Pertanyaan indikator di luar Kemiskinan/RLS/UHH atau tahun di luar 2021–2025 ditolak secara jujur tanpa interpolasi.
              </li>
              <li>
                <strong>Pengungkapan gambar dekoratif AI:</strong> empat aset latar hero editorial (memuat metadata C2PA/JUMBF Google) dihasilkan dengan AI semata-mata sebagai ilustrasi visual, bukan data statistik, peta, atau bukti empiris:{" "}
                <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[11px]">arunika-bright-archipelago.jpg</code>,{" "}
                <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[11px]">arunika-bright-civic.jpg</code>, dan{" "}
                <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[11px]">arunika-hero-indonesia.jpg</code> (beserta derivatif WebP aktifnya).
              </li>
              <li>
                Untuk metodologi dan unduhan dataset historis Lampung, rujuk{" "}
                <Link
                  href="/metodologi/"
                  prefetch={false}
                  className="font-semibold underline underline-offset-2"
                >
                  halaman Metodologi Studi Regional Lampung →
                </Link>
              </li>
            </ul>
          </Alert>
        </Container>
      </Section>
    </>
  );
}
