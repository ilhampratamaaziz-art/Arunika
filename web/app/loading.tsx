import { Container } from "@/components/layout";
import { ArunikaMark } from "@/components/brand/ArunikaLogo";

/**
 * Calm, brand-consistent route-level loading state featuring the Growth Horizon symbol.
 */
export default function LoadingPage() {
  return (
    <Container className="flex min-h-[50vh] items-center justify-center py-16">
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center gap-3 text-center"
      >
        <div className="inline-flex size-16 items-center justify-center rounded-2xl border border-li-border bg-white shadow-li-1">
          <ArunikaMark size={40} className="animate-pulse" />
        </div>
        <p className="font-heading text-sm font-semibold text-li-navy">
          Memuat data ARUNIKA…
        </p>
        <p className="text-xs text-li-muted">
          Menyiapkan visualisasi dan informasi terverifikasi BPS.
        </p>
      </div>
    </Container>
  );
}
