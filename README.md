# ARUNIKA

**Understanding Indonesia Through Data.**

ARUNIKA is a National Development Intelligence Platform built with Next.js, TypeScript, Apache ECharts, and Leaflet to make official regional development statistics from **Badan Pusat Statistik (BPS)** easier to explore, compare, understand, and trace back to their authoritative sources.

---

## Project Overview

ARUNIKA presents verified **2021–2025 national development indicators across Indonesia's 38 provinces** (`534` valid province-indicator observations + `36` explicitly `null` post-2022 Papua DOB entries for `2021–2023` + `15` official BPS Indonesia benchmarks), **514 regencies/cities across all 38 provinces (2021–2025, `7,710` observations)**, and the preserved historical regional case study for **15 regencies/cities in Lampung Province (2021–2025, `225` observations)**.

ARUNIKA is an independent public-information literacy platform and is **not** an official BPS website or a government policy-making system.

---

## Problem Statement

Regional development data in Indonesia is published across separate statistical tables and methodological series. Citizens, students, researchers, and public-service stakeholders commonly face three challenges:

1. **Fragmented access** — comparing poverty, education, and health indicators across 38 provinces requires cross-referencing multiple tables.
2. **Methodological confusion** — incompatible definitions (e.g., March vs. September poverty, RLS 15+ vs. New Method 25+, UHH SP2010 vs. Long Form SP2020, and BPS vs. Kemendagri codes for post-2022 Papua provinces) are easily mixed.
3. **Weak source traceability** — secondary summaries often omit direct links to official BPS tables, retrieval dates, and analytical limitations.

---

## Proposed Solution

ARUNIKA centralizes verified BPS statistics into an accessible, interactive web platform that:

- Separates **official BPS national benchmarks** (population-weighted) from **simple unweighted arithmetic means** across 38 provinces.
- Keeps **BPS codes** and **Kemendagri codes** distinct (particularly for the six post-2022 Papua provinces).
- Labels **official data**, **derived descriptive statistics**, and **simulation outputs** explicitly.
- Links every indicator back to its official BPS source table and methodology notes.

---

## Key Features

- **National Homepage (`/`)** — Overview of ARUNIKA with 3 official BPS Indonesia 2025 reference KPIs (`8.47%`, `9.07 Years`, `74.47 Years`).
- **National Explorer (`/eksplorasi-nasional/`)** — Interactive 38-province explorer with **2021–2025 year selector**, indicator tabs, search, island-group filtering, tie-safe ranking, ECharts bar visualization, and community MIT choropleth map (showing 34 pre-expansion provinces for `2021–2023` with DOB Papua in neutral gray `#CBD5E1`).
- **Interactive Regional Map (`/peta-interaktif/`)** — Unified **38-province, 514-regency/city explorer (2021–2025)** with searchable province combobox, verified BPS Wilkerstat 2025 Periode 1 choropleth maps for every province, Papua historical lineage coloring (`d` choropleth; `p`/`g`/`null` neutral gray `#CBD5E1`), 2021–2025 ECharts trends, CSV/JSON/GeoJSON downloads, and context-aware Regional AI.
- **Regional Comparison (`/perbandingan-wilayah/`)** — Side-by-side comparison of 2–3 provinces with URL-synced shareable links (`?a=&b=&c=`), swap/reset controls, differences, and horizontal ECharts comparisons.
- **Province Intelligence Profiles (`/provinsi/[kode]/`)** — 38 statically generated profile pages featuring dual benchmarks (official BPS vs. simple 38-province mean), ECharts position box plot, same-island peer comparison, and Papua expansion notices.
- **National Development Insight Engine (`/insight-pembangunan/`)** — Descriptive distribution statistics (mean, median, population SD/variance, IQR, CV%), histogram, Tukey `1.5×IQR` outlier box plot, 8 rule-based deterministic insights, and island-group distributions.
- **Development Priority Simulator (`/insight-pembangunan/#priority-simulator`)** — Client-side descriptive min-max priority simulator with 3 presets (`Seimbang`, `Fokus Kemiskinan`, `Fokus Pendidikan & Kesehatan`), manual weight sliders locked to `100%`, Top-5 comparison chart, ranking movement deltas, and tie-safe Spearman ρ (Pearson correlation of average ranks).
- **National Methodology & Sources (`/metodologi-nasional/`)** — Official BPS URLs, retrieval dates, excluded mismatched URLs, 34-vs-38-province boundary strategy, and BPS-vs-Kemendagri Papua code table.
- **ARUNIKA AI (Global Dialog)** — Evidence-grounded Indonesian Q&A powered by a client-side deterministic query engine covering **2021–2025** national series (`34` vs `38` provinces, Papua DOB missing-data explanations, multi-turn year carryover, typo tolerance), same-island comparisons, dispersion/CV/IQR, benchmark explanations, priority simulation, and regional Lampung 2021–2025 fallback.
- **Lampung Regional Case Study (`/kemiskinan/`, `/pendidikan/`, `/kesehatan/`, `/analisis-data/`, `/metodologi/`)** — Preserved historical 2021–2025 panel across 15 regencies/cities with Wilkerstat 2025 choropleth map.

---

## Technology Stack

- **Framework:** Next.js `16.4.6` (App Router, `output: "export"`, `trailingSlash: true`)
- **Language & UI:** React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS `4.3.5`
- **Data Visualization:** Apache ECharts `6.1.0`, Leaflet `1.9.4`
- **Serverless (Optional AI Narration):** Cloudflare Pages Functions (`functions/api/ai.ts`)
- **Testing & Quality:** Vitest `5.1.2`, Playwright `1.65.1`, `@axe-core/playwright`, ESLint `9.39.5`

---

## Application Architecture

ARUNIKA uses a static-first architecture with strict separation between raw data, compiled read-only access layers, deterministic analytics, and presentation components:

- **Static Frontend (`web/out/`):** 55 prerendered HTML pages (`output: "export"`, `images: { unoptimized: true }`).
- **Deterministic Data & Analytics (`web/lib/data/`):** Frozen national 2025 baseline (`national-2025.generated.json`), historical 2021–2024 panel (`national-historical-2021-2024.json`), unified 514-regency engine (`unified-regional-engine.ts`), 6-layer dataset contract, Insight Engine (R-7 quantiles, population variance/SD, Tukey fences), Province Intelligence Engine, and Priority Simulator.
- **Hybrid AI Pipeline:**
  - National 2021–2025, methodology, simulation, and out-of-scope queries run **deterministically in the browser** (`web/lib/ai/national-query-engine.ts`) with zero external API cost and zero fabricated numbers.
  - Regional Lampung 2021–2025 queries can optionally call `POST /api/ai` (Cloudflare Pages Function in `functions/api/ai.ts` using Gemini primary + Groq fallback + numeric verifier), automatically falling back to the client-side deterministic engine when API keys are not configured.

---

## Project Structure

```text
.
├── data/
│   ├── raw/national/          # Official 2025 BPS snapshots & GeoJSON MIT license
│   ├── raw/national_regencies/# Official BPS 514-regency raw snapshots (2021–2025)
│   ├── processed/national/    # Compiled national 2025 dataset
│   ├── registry/              # Canonical 514-regency registry & Papua crosswalk
│   ├── regional_pilot/        # Pilot regency datasets (12, 32, 35)
│   ├── regional_national/     # Remaining 34-province regency datasets (2021–2025)
│   ├── raw/                   # Historical Lampung BPS sources (read-only)
│   └── processed/             # Validated Lampung 2021–2025 dataset (225 obs)
├── functions/                 # Optional Cloudflare Pages Functions (/api/ai)
│   ├── api/ai.ts
│   └── _lib/
├── web/
│   ├── app/                   # Next.js App Router pages (55 SSG routes)
│   ├── components/            # Modular UI, brand, charts, maps, national, AI
│   ├── config/                # Site identity & navigation config
│   ├── lib/                   # Data access, analytics, AI engines, SEO, charts
│   ├── public/                # Static brand SVGs, images, GeoJSON, public CSVs
│   ├── scripts/               # Data preparation, validation & audit scripts
│   ├── tests/                 # Unit, integration, E2E, and WCAG a11y suites
│   └── next.config.ts
├── wrangler.local.example.jsonc
├── LICENSE
└── README.md
```

---

## Data Sources

### National Snapshot (2025 — 38 Provinces, 114 Observations)

| Indicator | Period | Official BPS Indonesia | Source |
|---|---|---:|---|
| Poverty Percentage (`%`) | March 2025 (Susenas) | `8.47%` | [BPS Poverty Table (2025)](https://www.bps.go.id/id/statistics-table/3/UkVkWGJVZFNWakl6VWxKVFQwWjVWeTlSZDNabVFUMDkjMyMwMDAw/jumlah-dan-persentase-penduduk-miskin-menurut-provinsi.html?year=2025) |
| Average Years of Schooling / RLS (New Method) | Annual 2025 (IPM) | `9.07 Years` | [BPS RLS New Method Table](https://www.bps.go.id/id/statistics-table/2/NDE1IzI=/metode-baru-rata-lama-sekolah-tahun.html) |
| Life Expectancy / UHH (Long Form SP2020) | Annual 2025 (Combined) | `74.47 Years` | [BPS UHH LF SP2020 Table](https://www.bps.go.id/id/statistics-table/2/MjIwNiMy/metode-baru-umur-harapan-hidup-saat-lahir-uhh-hasil-long-form-sp2020-tahun.html) |

- **Province Code Relation (BPS + Kemendagri):** `https://sig.bps.go.id/api/v1/kode-relasi/provinces?periode_bps=2025_1`
- **Province Variable Metadata (SIRUSA BPS):** `https://sirusa.bps.go.id/metadata/variabel/b3cc6636-8cf9-9c1c-6be4-d37e22fc02f0`
- **National 38-Province GeoJSON (MIT License):** Community indicative geometry from [`denyherianto/indonesia-geojson-topojson-maps-with-38-provinces`](https://github.com/denyherianto/indonesia-geojson-topojson-maps-with-38-provinces) (license stored in `data/raw/national/indonesia_38_provinces_LICENSE.txt`). **Not** an official legal boundary decree.

### National Coverage (2021–2025)

- **Provincial series:** `534` valid province-indicator observations across `2021–2025` (`34` provinces in `2021–2023`, `38` provinces in `2024–2025`), `36` explicit `null` entries for the 4 new Papua DOB provinces in `2021–2023`, and `15` official BPS Indonesia benchmarks.
- **Regency/city series:** `7,710` observations across **514 regencies/cities in all 38 provinces (`2021–2025`)** — `7,476` direct current-identity observations (`d`), `156` historical parent-province observations (`p`), `78` pre-expansion regrouped observations (`g`), and `0` unavailable.
- **Verified regency boundaries:** Per-province simplified GeoJSON files (`web/public/geojson/regencies/{bps}.geojson`) sourced from BPS Wilkerstat 2025 Periode 1.

### Regional Case Study (Lampung — 15 Regencies/Cities, 2021–2025, 225 Observations)

Official BPS Provinsi Lampung tables (Poverty `var_id=36`, RLS `var_id=243`, UHH LF SP2020 `var_id=241`) and Wilkerstat 2025 Periode 1 boundaries.

---

## Data Methodology

- **Dual Benchmarks:** Official BPS Indonesia reference values (population-weighted) are always displayed separately from unweighted simple arithmetic means across 38 provinces.
- **Dispersion & Quantiles:** Linear-interpolation quantiles (R-7 / `PERCENTILE.INC`), population variance/standard deviation (`N = 38` national, `N = 15` Lampung), Coefficient of Variation (`CV%`), and Tukey `1.5×IQR` outlier fences.
- **Correlation vs. Causality:** Pearson correlation values are strictly descriptive associations and do **not** establish causal relationships.
- **Priority Simulator:** Uses directional min-max normalization and user-selected weights summing to `100%` (competition ranking for display; Spearman ρ computed as Pearson correlation of average ranks). Simulation results are descriptive mathematical orderings, **not** official policy or budget recommendations.
- **Zero Imputation:** Missing values are preserved as `null` and never coerced to `0` or interpolated.

---

## Data Limitations

- **Papua boundary transition (2021–2023 vs. 2024–2025):** Indonesia expanded from `34` to `38` provinces following the 2022 Papua reorganization. For `2021–2023`, the 4 DOB provinces (BPS `92`, `95`, `96`, `97`) have `null` provincial observations (`36` cells) and non-direct regency lineage (`p` historical parent, `g` pre-expansion regrouped), rendered in neutral gray (`#CBD5E1`) on maps and never compared blindly against `2024–2025`.
- **Year bounds:** Data covers **2021–2025 only**. Years `<2021` or `>2025` are explicitly refused without extrapolation.
- **Indicative map geometry:** The 38-province GeoJSON is community-maintained (MIT) and the 514-regency GeoJSON files are simplified BPS Wilkerstat 2025 Periode 1 geometries for visualization only, not official legal boundary decrees.
- **Automated sync:** Live `BPS_API_KEY` ingestion is not configured.
- **Decorative imagery:** Three active editorial hero WebP images (derived from `.jpg` originals carrying `C2PA`/`JUMBF`/`Google` metadata) are AI-generated illustrations, never statistical evidence.

---

## AI Assistant Scope and Limitations

- Answers factual questions strictly from ARUNIKA's verified evidence layers (`national-2025.generated.json`, `national-historical-2021-2024.json`, and Lampung 2021–2025).
- Refuses unsupported indicators (e.g., GDP/PDRB, unemployment, inflation, infrastructure) and unsupported years (`<2021` or `>2025`) without fabricating figures.
- Clearly labels simulation responses as **non-official**, distinguishes official BPS benchmarks from simple unweighted means, and explains Papua DOB pre-expansion lineage explicitly.
- Optional generative narration on `/api/ai` (Cloudflare Pages Functions) requires server-side `GEMINI_API_KEY` (and optional `GROQ_API_KEY`). Without them (including in local static verification), ARUNIKA AI operates reliably in deterministic mode.

---

## Installation Requirements

- **Node.js** `>= 20.9.0` (Node `22` recommended; see `web/.nvmrc`)
- **npm** (uses `web/package-lock.json` via `npm ci`)

---

## Local Development Setup

```bash
cd web
npm ci
npm run dev
```

Open `http://localhost:3000`.

---

## Environment Variables

All environment variables are **optional** for local development and static deployment. Copy `web/.env.example` only when needed and never commit real secrets.

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Client build-time (optional) | Canonical site URL for SEO/Open Graph/sitemap (e.g., `https://your-project.pages.dev`) |
| `GEMINI_API_KEY` | Server-only (Cloudflare Pages Functions) | Primary LLM narration for optional `/api/ai` endpoint |
| `GROQ_API_KEY` | Server-only (Cloudflare Pages Functions) | Optional fallback LLM provider for `/api/ai` |
| `AI_RATE_LIMITER` | Server binding (optional) | Cloudflare rate-limiting binding for `/api/ai` |

---

## Development Commands

Run inside `web/`:

```bash
npm run dev                 # Start local Next.js development server
npm run typecheck           # TypeScript check (web)
npm run typecheck:functions # TypeScript check (Cloudflare Pages Functions)
npm run lint                # ESLint check
npm run test:unit           # Run Vitest unit & integration suites
npm run test:a11y           # Run Playwright WCAG 2.2 AA accessibility tests
npm run data:validate       # Run 8 fail-closed Lampung data validation gates
npm run audit:consistency   # Cross-page HTML numeric consistency audit
```

---

## Production Build

Run inside `web/`:

```bash
npm run build
```

This runs `data:prepare` → `analytics:compute` → `data:validate` → `next build` (55 static pages into `web/out/`) → `audit:consistency`.

---

## Deployment Information

ARUNIKA is designed for **Cloudflare Pages** (supporting both static export and `/api/ai` Pages Functions in a single deployment):

- **Root directory:** *(repository root)*
- **Build command:** `cd web && npm ci && npm run build`
- **Build output directory:** `web/out`
- **Functions directory:** `functions/` (at repository root)
- **Optional server secrets:** Configure `GEMINI_API_KEY` and `GROQ_API_KEY` as Encrypted Secrets in the Cloudflare Pages Dashboard — never in client env vars (`NEXT_PUBLIC_*`).
- **Template reference:** See `wrangler.local.example.jsonc` (do not rename to `wrangler.jsonc` until project settings are finalized).

Static-only hosts can serve `web/out/` directly; `/api/ai` requires Cloudflare Pages Functions, and the client automatically falls back to deterministic local engines if `/api/ai` is unavailable.

---

## License

- **Source code:** ARUNIKA's original source code is licensed under the **MIT License** — see [`LICENSE`](LICENSE) (`Copyright (c) 2026 Tim baru ngerjain h-2, Universitas Teknokrat Indonesia`).
- **Statistical data (NOT covered by MIT):** All statistical observations remain the property of **Badan Pusat Statistik (BPS) RI** and **BPS Provinsi Lampung** and are subject to BPS terms of use (`https://www.bps.go.id/id/term-of-use`).
- **Community GeoJSON (separate MIT license):** `web/public/geojson/indonesia_38_provinces_2025.geojson` originates from [`denyherianto/indonesia-geojson-topojson-maps-with-38-provinces`](https://github.com/denyherianto/indonesia-geojson-topojson-maps-with-38-provinces) under its own upstream MIT license (`data/raw/national/indonesia_38_provinces_LICENSE.txt`).
- **Decorative AI imagery (NOT covered by MIT):** The three active editorial hero images (`arunika-bright-archipelago.webp`, `arunika-bright-civic.webp`, `arunika-hero-indonesia.webp`, and their `.jpg` originals carrying `C2PA`/`JUMBF`/`Google` metadata) are AI-generated illustrations subject to the generator's terms of service, used solely as non-evidentiary visual backdrops.
