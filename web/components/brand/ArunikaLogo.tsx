import { useId } from "react";
import { cn } from "@/lib/cn";
import { INDONESIA_SILHOUETTE_PATH } from "@/components/brand/indonesia-silhouette-path";

export type ArunikaLogoVariant = "default" | "light" | "white" | "dark" | "mono";

export interface ArunikaMarkProps {
  readonly className?: string;
  readonly size?: number;
  readonly variant?: ArunikaLogoVariant;
  readonly title?: string;
}

/**
 * ARUNIKA — Official "Growth Horizon" Brand Mark (Phase 6 Final).
 *
 * Faithful pure-vector realization of the Growth Horizon emblem:
 * 1. Geographically accurate Indonesian archipelago silhouette (74 simplified islands
 *    derived from `indonesia_38_provinces_2025.geojson`, MIT License).
 * 2. Tapered golden horizon arch & rising dawn sun behind Kalimantan/Sulawesi.
 * 3. Sweeping deep-blue-to-teal ocean wave ribbons & golden accent arc.
 * 4. Three ascending chamfered growth bars tucked cleanly above the lower horizon.
 *
 * Pure vector SVG, transparent background, zero embedded raster, zero text inside symbol.
 * Uses `useId()` so multiple instances on one page never collide on gradient IDs.
 */
export function ArunikaMark({
  className,
  size = 36,
  variant = "default",
  title,
}: ArunikaMarkProps) {
  const uid = useId().replace(/:/g, "");
  const isWhite = variant === "white" || variant === "light";
  const isMono = variant === "mono" || variant === "dark";

  const gGold = `gh-gold-${uid}`;
  const gSun = `gh-sun-${uid}`;
  const gMap = `gh-map-${uid}`;
  const gWave1 = `gh-w1-${uid}`;
  const gWave2 = `gh-w2-${uid}`;
  const gBar = `gh-bar-${uid}`;

  const mapFill = isWhite ? "#FFFFFF" : isMono ? "#12345A" : `url(#${gMap})`;
  const waveTopFill = isWhite ? "#FFFFFF" : isMono ? "#12345A" : `url(#${gWave1})`;
  const waveBotFill = isWhite ? "#FFFFFF" : isMono ? "#12345A" : `url(#${gWave2})`;
  const goldArcFill = isWhite ? "#FFFFFF" : isMono ? "#12345A" : `url(#${gGold})`;
  const barFill = isWhite ? "#FFFFFF" : isMono ? "#12345A" : `url(#${gBar})`;
  const sunFill = isWhite
    ? "rgba(255,255,255,0.38)"
    : isMono
      ? "rgba(18,52,90,0.22)"
      : `url(#${gSun})`;

  const width = Math.round(size * (240 / 212));

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 240 212"
      width={width}
      height={size}
      fill="none"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("shrink-0", className)}
    >
      {!isMono && !isWhite && (
        <defs>
          <linearGradient id={gGold} x1="40" y1="22" x2="208" y2="108" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F6C438" />
            <stop offset="55%" stopColor="#E5A21A" />
            <stop offset="100%" stopColor="#C8820E" />
          </linearGradient>
          <linearGradient id={gSun} x1="120" y1="36" x2="120" y2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8C846" stopOpacity="0.95" />
            <stop offset="72%" stopColor="#F5D376" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={gMap} x1="24" y1="74" x2="216" y2="146" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0A3B6E" />
            <stop offset="58%" stopColor="#124A7E" />
            <stop offset="100%" stopColor="#0E6F8E" />
          </linearGradient>
          <linearGradient id={gWave1} x1="42" y1="142" x2="198" y2="196" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0A3564" />
            <stop offset="100%" stopColor="#0F766E" />
          </linearGradient>
          <linearGradient id={gWave2} x1="62" y1="158" x2="190" y2="202" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0E5A8A" />
            <stop offset="100%" stopColor="#0891B2" />
          </linearGradient>
          <linearGradient id={gBar} x1="138" y1="176" x2="184" y2="136" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0E5B8E" />
            <stop offset="100%" stopColor="#0891B2" />
          </linearGradient>
        </defs>
      )}

      {/* Rising Golden Sun behind Kalimantan & Sulawesi */}
      <circle cx="120" cy="78" r="34" fill={sunFill} />

      {/* Sweeping Tapered Golden Horizon Arch */}
      <path
        d="M56 96C58 46 86 14 126 14C172 14 202 52 197 102C194 60 166 24 125 22C90 20 62 50 56 96Z"
        fill={goldArcFill}
      />

      {/* Ascending Slanted Growth Bars */}
      <g fill={barFill}>
        <path d="M138 171L138 156L149 152L149 169Z" />
        <path d="M153 168L153 148L164 144L164 166Z" />
        <path d="M168 164L168 139L179 135L179 161Z" />
      </g>

      {/* Accurate Indonesian Archipelago Silhouette */}
      <path d={INDONESIA_SILHOUETTE_PATH} fill={mapFill} fillRule="evenodd" />

      {/* Sweeping Ocean Waves & Golden Horizon Ribbon */}
      <path
        d="M40 132C58 178 96 196 138 190C114 184 98 168 78 164C62 161 48 148 40 132Z"
        fill={waveTopFill}
        opacity={isWhite ? 0.95 : 1}
      />
      <path
        d="M88 158C124 176 168 174 196 140C178 172 138 186 88 158Z"
        fill={goldArcFill}
      />
      <path
        d="M56 174C88 150 116 172 146 176C166 179 186 170 200 150C186 186 152 204 118 202C92 200 72 188 56 174Z"
        fill={waveBotFill}
        opacity={isWhite ? 0.95 : 1}
      />
    </svg>
  );
}

export const ArunikaLogo = ArunikaMark;
export type ArunikaLogoProps = ArunikaMarkProps;

export interface ArunikaWordmarkLogoProps {
  readonly className?: string;
  readonly size?: number;
  readonly variant?: ArunikaLogoVariant;
  readonly subtitle?: string;
}

/**
 * Primary horizontal logo lockup: Growth Horizon symbol + ARUNIKA wordmark outside symbol.
 */
export function ArunikaWordmarkLogo({
  className,
  size = 34,
  variant = "default",
  subtitle,
}: ArunikaWordmarkLogoProps) {
  const isWhite = variant === "white" || variant === "light";
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <ArunikaMark size={size} variant={variant} />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-heading text-[1.0625rem] font-extrabold tracking-tight",
            isWhite ? "text-white" : "text-li-navy"
          )}
        >
          ARUNIKA
        </span>
        {subtitle && (
          <span
            className={cn(
              "mt-1 text-[10px] font-medium tracking-[0.04em]",
              isWhite ? "text-li-inverse-muted" : "text-li-secondary"
            )}
          >
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * Stacked logo lockup for splash screens, brand sheets, and editorial headers.
 */
export function ArunikaStackedLogo({
  className,
  size = 72,
  variant = "default",
  subtitle = "Growth Horizon",
}: ArunikaWordmarkLogoProps) {
  const isWhite = variant === "white" || variant === "light";
  return (
    <span className={cn("inline-flex flex-col items-center text-center", className)}>
      <ArunikaMark size={size} variant={variant} />
      <span
        className={cn(
          "mt-2 font-heading text-xl font-extrabold tracking-[0.08em]",
          isWhite ? "text-white" : "text-li-navy"
        )}
      >
        ARUNIKA
      </span>
      {subtitle && (
        <span
          className={cn(
            "mt-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em]",
            isWhite ? "text-li-gold-on-dark" : "text-li-green-text"
          )}
        >
          {subtitle}
        </span>
      )}
    </span>
  );
}
