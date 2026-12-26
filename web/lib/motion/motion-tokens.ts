/**
 * ARUNIKA — Centralized Motion Tokens
 *
 * Calibrated directly against live inspection of the primary motion reference:
 * `https://lampung-insight.pages.dev/` (CSS custom properties, keyframes, and computed timings).
 * Prefer transform & opacity only; always honor `prefers-reduced-motion: reduce`.
 */
export const ARUNIKA_MOTION_TOKENS = {
  easing: {
    /** Smooth exponential deceleration matching Lampung Insight (`--li-ease-out`) */
    out: "cubic-bezier(0.16, 1, 0.3, 1)",
    /** Balanced symmetric easing for hover/color/opacity shifts */
    inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
  },
  durationMs: {
    fast: 170,
    base: 240,
    navEnter: 220,
    pageEnter: 260,
    welcomeOverlayIn: 420,
    welcomeBgReveal: 700,
    welcomeExit: 460,
    heroEyebrow: 440,
    heroHeading: 520,
    heroDesc: 480,
    heroActions: 460,
    heroMeta: 440,
    heroBackdrop: 620,
    heroCard: 480,
    revealText: 520,
    revealCard: 520,
    revealChart: 700,
    revealMap: 440,
    revealMedia: 580,
    hoverLift: 200,
    hoverBar: 280,
    drawerSlide: 200,
  },
  delayMs: {
    heroEyebrow: 40,
    heroHeading: 80,
    heroDesc: 140,
    heroActions: 200,
    heroMeta: 260,
    heroCardDelays: [180, 240, 300, 360] as const,
    staggerStep: 75,
    staggerStepWide: 90,
  },
  distancePx: {
    navEnter: 6,
    pageEnter: 8,
    revealText: 22,
    revealCard: 28,
    heroRise: 26,
    welcomeRise: 14,
  },
  scrollReveal: {
    /** One-shot IntersectionObserver margin matching Lampung Insight (`ScrollReveal.tsx`) */
    rootMargin: "0px 0px -8% 0px",
    threshold: 0,
    initialViewportRatio: 0.94,
    replay: false,
  },
} as const;
