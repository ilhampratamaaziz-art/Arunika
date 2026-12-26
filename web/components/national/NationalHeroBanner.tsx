import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/layout";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import type { BreadcrumbItem } from "@/types/ui.types";

export interface NationalHeroBannerProps {
  readonly breadcrumb: readonly BreadcrumbItem[];
  readonly kicker?: string;
  readonly title: string;
  readonly accentWord?: string;
  readonly description: string;
  readonly imageSrc: string;
  readonly imageAlt: string;
  readonly meta?: string;
  readonly primaryCta?: { readonly label: string; readonly href: string };
  readonly secondaryCta?: { readonly label: string; readonly href: string };
}

/**
 * Bright editorial right-bleed hero banner matching ARUNIKA Phase 5.1 visual direction
 * and replicating Lampung Insight's exact entrance choreography (`li-hero-*`).
 */
export function NationalHeroBanner({
  breadcrumb,
  kicker,
  title,
  accentWord,
  description,
  imageSrc,
  imageAlt,
  meta,
  primaryCta,
  secondaryCta,
}: NationalHeroBannerProps) {
  return (
    <section className="li-editorial-hero-bg relative overflow-hidden border-b border-li-divider bg-li-canvas text-li-navy md:flex md:min-h-[20rem] md:items-center">
      {/* Right-bleed daylight photography fading seamlessly into warm white (#FAFBFD) */}
      <div
        aria-hidden="true"
        className="li-hero-backdrop pointer-events-none absolute inset-x-0 top-0 h-52 sm:h-56 md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-[60%] lg:w-[62%]"
      >
        <Image
          src={imageSrc}
          alt=""
          fill
          priority
          sizes="(max-width: 768px) 100vw, 62vw"
          className="object-cover object-center md:object-right"
        />
        <div className="absolute inset-0 bg-[linear-gradient(to_top,#FAFBFD_0%,rgba(250,251,253,0.72)_42%,rgba(250,251,253,0.12)_100%)] md:hidden" />
        <div className="hidden md:block md:absolute md:inset-0 md:bg-[linear-gradient(92deg,#FAFBFD_0%,rgba(250,251,253,0.92)_18%,rgba(250,251,253,0.34)_44%,rgba(250,251,253,0)_70%)]" />
      </div>

      <span className="sr-only">{imageAlt}</span>

      <Container className="relative z-10 pb-8 pt-28 sm:pb-10 sm:pt-32 md:py-11 lg:py-12">
        <div className="max-w-2xl">
          <div className="li-hero-eyebrow mb-3">
            <Breadcrumb items={breadcrumb} />
          </div>

          {kicker && (
            <p className="li-hero-eyebrow li-kicker mb-2 text-li-blue-text">
              {kicker}
            </p>
          )}

          <h1 className="li-hero-heading font-heading text-[1.75rem] font-extrabold leading-[1.14] tracking-tight text-li-navy text-balance sm:text-[2.125rem] lg:text-[2.375rem]">
            {title}
            {accentWord && (
              <>
                {" "}
                <span className="font-display font-semibold italic text-li-navy decoration-li-gold decoration-2 underline-offset-8 underline">
                  {accentWord}
                </span>
              </>
            )}
          </h1>

          <p className="li-hero-desc mt-3 max-w-xl text-sm leading-relaxed text-li-secondary sm:text-[0.9375rem]">
            {description}
          </p>

          {(primaryCta || secondaryCta) && (
            <div className="li-hero-actions mt-5 flex flex-wrap gap-2.5">
              {primaryCta && (
                <Link
                  href={primaryCta.href}
                  prefetch={false}
                  className="li-pressable inline-flex min-h-11 items-center gap-2 rounded-xl bg-li-navy px-5 text-sm font-semibold text-white shadow-li-1 hover:bg-li-navy-hover"
                >
                  <span>{primaryCta.label}</span>
                </Link>
              )}
              {secondaryCta && (
                <Link
                  href={secondaryCta.href}
                  prefetch={false}
                  className="li-pressable inline-flex min-h-11 items-center rounded-xl border border-li-border-strong bg-white/95 px-5 text-sm font-semibold text-li-navy shadow-li-0 hover:border-li-navy hover:bg-li-surface-muted"
                >
                  {secondaryCta.label}
                </Link>
              )}
            </div>
          )}

          {meta && (
            <p className="li-hero-meta mt-4 font-mono text-[11px] font-medium text-li-muted">
              {meta}
            </p>
          )}
        </div>
      </Container>
    </section>
  );
}
