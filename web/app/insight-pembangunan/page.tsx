import type { Metadata } from "next";
import Link from "next/link";
import { Container, Section } from "@/components/layout";
import { DevelopmentPrioritySimulator } from "@/components/national/DevelopmentPrioritySimulator";
import { NationalDistributionChart } from "@/components/national/NationalDistributionChart";
import { NationalHeroBanner } from "@/components/national/NationalHeroBanner";
import { NationalInsightEngineView } from "@/components/national/NationalInsightEngineView";
import { Alert, Card, ScrollReveal } from "@/components/ui";
import {
  generateNationalInsights,
  getNationalIndicatorProfileBundle,
  getNationalMissingDataReport,
  getNationalPairwiseCorrelation,
  getNationalPrioritySnapshotRows,
  getNationalReferenceBenchmark,
  getNationalRegionalDistribution,
} from "@/lib/data";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Insight Pembangunan Nasional (2025)",
  description:
    "National Development Insight Engine ARUNIKA: statistik deskriptif lengkap (mean, median, SD, varians, IQR, CV), histogram distribusi, box plot pencilan Tukey, benchmark resmi BPS vs rata-rata 38 provinsi, serta 8 temuan otomatis deterministik.",
  pathname: "/insight-pembangunan/",
  keywords: [
    "insight pembangunan",
    "kesenjangan provinsi",
    "box plot BPS 2025",
    "analisis deskriptif BPS",
  ],
});

export default function InsightPembangunanPage() {
  const bundlesByIndicator = {
    kemiskinan: getNationalIndicatorProfileBundle("kemiskinan"),
    rls: getNationalIndicatorProfileBundle("rls"),
    uhh: getNationalIndicatorProfileBundle("uhh"),
  };

  const insightsByIndicator = {
    kemiskinan: generateNationalInsights("kemiskinan"),
    rls: generateNationalInsights("rls"),
    uhh: generateNationalInsights("uhh"),
  };

  const correlations = [
    getNationalPairwiseCorrelation("kemiskinan", "uhh"),
    getNationalPairwiseCorrelation("rls", "uhh"),
    getNationalPairwiseCorrelation("kemiskinan", "rls"),
  ];

  const distributionsByIndicator = {
    kemiskinan: getNationalRegionalDistribution("kemiskinan"),
    rls: getNationalRegionalDistribution("rls"),
    uhh: getNationalRegionalDistribution("uhh"),
  };

  const benchmarksByIndicator = {
    kemiskinan: getNationalReferenceBenchmark("kemiskinan"),
    rls: getNationalReferenceBenchmark("rls"),
    uhh: getNationalReferenceBenchmark("uhh"),
  };

  const missingReport = getNationalMissingDataReport();
  const prioritySnapshotRows = getNationalPrioritySnapshotRows();

  return (
    <>
      <NationalHeroBanner
        breadcrumb={[
          { label: "Beranda", href: "/" },
          { label: "Insight Pembangunan" },
        ]}
        kicker="National Development Insight Engine"
        title="Insight Pembangunan"
        accentWord="Nasional"
        description="Analisis statistik otomatis berbasis aturan deterministik dari 114 observasi resmi BPS 2025: sebaran kuartil, dispersi, nilai ekstrem Tukey, pemisahan benchmark resmi vs rata-rata 38 provinsi, serta korelasi deskriptif non-kausal."
        imageSrc="/images/arunika-bright-civic.webp"
        imageAlt="Panorama pembangunan dan ruang publik cerah di Indonesia sebagai latar halaman Insight Pembangunan."
        meta="100% deterministik berbasis BPS 2025 · Tanpa klaim sebab-akibat"
        primaryCta={{ label: "Buka Peta & Peringkat", href: "/eksplorasi-nasional/" }}
        secondaryCta={{ label: "Periksa Metodologi", href: "/metodologi-nasional/" }}
      />

      <Section spacing="md" className="bg-li-canvas">
        <Container className="flex flex-col gap-10">
          {/* Interactive National Development Insight Engine */}
          <NationalInsightEngineView
            bundlesByIndicator={bundlesByIndicator}
            insightsByIndicator={insightsByIndicator}
          />

          {/* Island-Group Distribution Chart */}
          <ScrollReveal variant="chart" durationMs={700}>
            <NationalDistributionChart
              distributionsByIndicator={distributionsByIndicator}
              benchmarksByIndicator={benchmarksByIndicator}
            />
          </ScrollReveal>

          {/* Phase 7D — Interactive Development Priority Simulator */}
          <ScrollReveal variant="fade">
            <DevelopmentPrioritySimulator snapshotRows={prioritySnapshotRows} />
          </ScrollReveal>

          {/* Cross-Indicator Descriptive Correlation */}
          <ScrollReveal variant="card">
            <Card className="p-6">
              <h2 className="font-heading text-lg font-bold text-li-navy">
                Asosiasi Deskriptif Antarindikator (n = 38 Provinsi, 2025)
              </h2>
              <p className="mt-1 text-xs text-li-secondary">
                Dihitung menggunakan korelasi linier Pearson pada snapshot provinsi tahun 2025. Asosiasi statistik tidak membuktikan hubungan sebab-akibat.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {correlations.map((c) => (
                  <div
                    key={c.label}
                    className="rounded-xl border border-li-border bg-li-canvas p-4"
                  >
                    <p className="font-heading text-sm font-bold text-li-navy">
                      {c.label}
                    </p>
                    <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-li-blue-text">
                      {c.pearsonR !== null
                        ? `r = ${c.pearsonR.toFixed(4).replace(".", ",").replace("-", "\u2212")}`
                        : "N/A"}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-li-secondary">
                      {c.summaryText}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          </ScrollReveal>

          {/* Completeness Disclosure */}
          <ScrollReveal variant="fade">
            <Alert
              variant={missingReport.missingCount === 0 ? "success" : "warning"}
              title={`Kelengkapan Data Snapshot 2025: ${missingReport.verifiedCount}/${missingReport.totalSlots} Observasi Terverifikasi`}
            >
              {missingReport.missingCount === 0 ? (
                <>
                  Tidak terdapat nilai hilang pada snapshot nasional 2025 (38 provinsi × 3 indikator). Seluruh angka resmi, formula, dan keterbatasan data dapat diverifikasi pada{" "}
                  <Link
                    href="/metodologi-nasional/"
                    prefetch={false}
                    className="font-semibold underline underline-offset-2"
                  >
                    halaman Metodologi Nasional
                  </Link>
                  .
                </>
              ) : (
                <>
                  Terdapat {missingReport.missingCount} observasi kosong yang dipertahankan sebagai null (tidak diisi angka nol atau interpolasi).
                </>
              )}
            </Alert>
          </ScrollReveal>
        </Container>
      </Section>
    </>
  );
}
