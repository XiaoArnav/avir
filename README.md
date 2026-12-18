<div align="center">

<img src="public/logo.svg" alt="Avir logo" width="108" />

# Avir

**Turning Atmospheric Intelligence Into Everyday Action.**

Avir is an open-source atmospheric intelligence web application combining interactive 3D Earth visualization, multi-source air quality telemetry, deterministic exposure physics, and optional AI-assisted routine explanations.

[![CI Release Gate](https://github.com/XiaoArnav/avir/actions/workflows/ci.yml/badge.svg)](https://github.com/XiaoArnav/avir/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000.svg?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178c6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![CesiumJS + Three.js](https://img.shields.io/badge/CesiumJS_%2B_Three.js-06b6d4.svg)](https://cesium.com/)
[![PromptWars Top 400 — Rank #248](https://img.shields.io/badge/PromptWars-Top_400_%7C_Rank_%23248-f59e0b.svg)](#recognition--attributions)

**[Live App](https://avir-blue.vercel.app)** · **[Video Walkthrough](https://youtu.be/ESzoRPWU7CU)** · **[Quick Start](#local-development)** · **[API Reference](#api-reference)**

</div>

---

## Overview

Open **[avir-blue.vercel.app](https://avir-blue.vercel.app)** to access the Earth Command Center directly in your browser without an account or API key. Navigation is structured around a dual-engine planetary globe paired with a 5-workspace dock (`FloatingDock` on desktop/tablet, `SegmentedTabs` on mobile): **Air Quality**, **World Data** (`35` global metros), **Daily Plan**, **Clean Home**, and **Community**.

## Capabilities

| Module | Implemented Functionality | Scope & Constraints |
| :--- | :--- | :--- |
| **Planetary Visualization** | **CesiumJS** default satellite Earth (`Esri World Imagery` + `OpenStreetMap` fallback), toggleable **Three.js** WebGL globe (`three-camera-controller.ts` isolated zoom/pinch), and an accessible **2D Station Map & Ledger** (`10` quick metros + global city search). | 3D views require WebGL; selected location, telemetry, and active overlays persist across `CESIUM` ↔ `THREE` ↔ `2D MAP` switches. |
| **Global Wind Engine** | GPU-animated streamlines from **NOAA GFS `0.25°`** (`00/06/12/18z`) and **ECMWF IFS `0.25°`** (`00/12z` & `06/18z`) decoded via a pure-TS GRIB2 pipeline, plus `Speed`, `2 m Air Temperature`, and `MSL Pressure` overlays (`km/h`, `m/s`, `mph`) and point inspection. | Supports `-24h` historical cycle matching up to `+384h` (GFS) / `+360h` (IFS `00/12z`; `+144h` on `06/18z`); degrades explicitly to regional Open-Meteo `best_match` probes or `unavailable` states on upstream errors. |
| **Air Quality & Source Control** | Live toggle between **Indian CPCB NAQI** and **2024 US EPA PM2.5 NAAQS** (`40 CFR Part 58 App G`), multi-source inspector, **5 Source Control modes** (`automatic`, `official_ground`, `openaq`, `atmospheric_model`, `specific_station`), freshness indicators, and BYOD `WebSerial`/Wi-Fi hardware (**AirGradient ONE / Open Air**, **Project Vaayu**, **CanAirIO**, `Generic Serial`) with Barkjohn RH calibration. | Ground feeds (`CPCB`, `OpenAQ v3`) activate when optional server keys are configured; keyless deployments run on **Open-Meteo (ECMWF CAMS/IFS)** without fabricating station readings. `WebSerial` requires Chrome/Edge/Opera. |
| **Satellite & Fire Overlays** | **NASA FIRMS** `VIIRS NOAA-20` 375 m trailing-24h thermal anomalies (`1–1,000 km`), **NASA GIBS** Before/After imagery slider (`VIIRS NOAA-21` True Color & `HLS Sentinel-2` 30 m NBAR), and **Re:Earth / Mapterhorn** quantized-mesh 3D terrain. | FIRMS runs keyless via regional 24h CSV archives or with optional `FIRMS_MAP_KEY`. Optical imagery visualizes surface smoke/reflectance rather than direct ground PM2.5. |
| **Exposure & Schedule Planner** | Discrete-time inhaled PM2.5 dose engine, **Daily Schedule Builder** (`≤ 15` activities), forecast-driven **Routine Shifter** (auto-invalidating stale shifts on profile or source changes), **Diurnal BLH Scrubber**, **City Smog Shootout**, **Commute Calculator**, and **Mask & HEPA Lifespan Checker**. | Ventilation rates (`0.008–0.045 m³/min`) use US EPA Exposure Factors Handbook (2011) ~70 kg adult baselines alongside editable microenvironment assumptions. |
| **Indoor Air Engineering** | **IAQ Studio** sizing residential **Air Changes per Hour (`ACH`)**, well-mixed exponential clearance half-life, metric/imperial rooms, 5 purifier presets (**4- & 5-Filter Corsi-Rosenthal Boxes**, commercial HEPA), and customizable INR Bill of Materials. | Models well-mixed enclosed room volumes without continuous unmodeled infiltration leaks. |
| **AI Explanations & Advisories** | `POST /api/ai/plan` pairs deterministic schedule optimization with optional **Gemini 2.5 Flash** qualitative explanations; Community workspace provides jurisdiction-gated **CAQM GRAP** status (`Delhi-NCR`) and RWA/School bulletins. | Gemini is optional and strictly decoupled from arithmetic; deterministic structured explanations run automatically when `GEMINI_API_KEY` is unset, timed out (`8s`), or rejected by validation guardrails. |

---

## Architecture & Data Integrity

Avir enforces strict separation between measured physical data, numerical weather/chemistry models, and explanatory AI:

```mermaid
flowchart LR
  UI["Client App (CesiumJS / Three.js / 2D + Workspace Dock)"] --> WindAPI["/api/environment/wind/global (+ /grid)"]
  UI --> EnvAPI["/api/environment/fires & /wind"]
  UI --> TeleAPI["/api/telemetry/cpcb & /sources + Open-Meteo"]
  UI --> AIAPI["/api/ai/plan"]

  WindAPI --> Grib["grib2-decoder.ts + global-wind-service.ts"]
  Grib --> NWP["NOAA GFS & ECMWF IFS Open Data"]
  EnvAPI --> FIRMS["firms-service.ts (NASA FIRMS)"]
  TeleAPI --> Ground["CPCB / OpenAQ v3 / Open-Meteo"]
  AIAPI --> Det["Deterministic Optimizer + plan-validator.ts"]
  Det --> Gemini["Gemini 2.5 Flash (Optional Qualitative Summary)"]
```

- **Dual-Engine Fallbacks:** `AvirGlobe` cascades from CesiumJS -> Three.js -> `AccessibleEarthFallback` 2D map when WebGL capabilities are unavailable.
- **Zero-Native Serverless GRIB2 Pipeline:** `grib2-decoder.ts` decodes NOAA GFS (`Template 5.3` complex packing & spatial differencing) and ECMWF IFS (`Template 5.42` CCSDS 121.0-B-3 AEC lossless coding) in pure TypeScript with binary IEEE-754 `Float32Array` grid transport.
- **Explicit Source Provenance:** Physical monitor observations (`observedAt`) and gridded forecasts (`modelValidAt`) remain strictly typed (`isForecast`, `CityShootout` comparability checks against `atmospheric_model` vs `ground_station`).
- **Zero Fabricated Fallbacks:** Stale (`> 24h`), out-of-range (`> 25 km` OpenAQ cap), or unconfigured feeds report `unavailable`, `stale`, or `not_configured` states while preserving genuine `0 µg/m³` clean-air readings.
- **Resilience & Safety Guardrails:** Upstream calls are guarded by `CircuitBreaker`, bounded `MemoryCache` (`150`-entry cap), IP rate limits, prompt-injection sanitization, and output digit/claim checks (`plan-validator.ts`). Calculations follow CPCB, 2024 US EPA PM NAAQS, and WHO 2021 guidelines for informational planning only, not clinical care.

---

## API Reference

All Route Handlers under `src/app/api/` run server-side with strict numeric, coordinate, and error validation:

| Endpoint | Purpose, Validation & Caching |
| :--- | :--- |
| **`POST`** `/api/ai/plan` | Deterministic routine optimization + optional **Gemini 2.5 Flash** summary. IP rate limiter (`15 req/min`), `100 KB` max JSON body, prompt-injection sanitization, output guardrails (`plan-validator.ts`), deterministic fallback. |
| **`GET`** `/api/environment/fires` | **NASA FIRMS** thermal anomalies near `lat`, `lng`, `radiusKm` (`1–1,000`, default `500`). Float/bounds validation, `30 req/min` limiter, 30 min memory cache (`s-maxage=900`), keyless `VIIRS_NOAA20_C2_24H` CSV archive or optional `FIRMS_MAP_KEY`. |
| **`GET`** `/api/environment/wind` | Regional 3×3 & city 10 m wind vectors from Open-Meteo (`best_match`) for `lat`, `lng`, `hour`, `validTimeUtc`. Coordinate/UTC validation, `≤ 1.0°` snap guard, 30 min memory cache. |
| **`GET`** `/api/environment/wind/global` | Global Wind V2 JSON manifest (`schemaVersion: 2`) for `model` (`gfs` or `ifs`), `overlay`, `validTimeUtc`. Cycle matching via `cycleAtOrBefore` (`-24h` to `+384h` GFS / `+360h` IFS), `s-maxage=900`, bounded LRU cache. |
| **`GET`** `/api/environment/wind/global/grid` | `Float32Array` binary wind grid (`application/octet-stream`) for `model`, `overlay`, `date`, `hour`, `step`. Cycle/step validation, server GRIB2 decoding, `s-maxage=3600` / `stale-while-revalidate=7200`. |
| **`GET`** `/api/geo/reverse` | Reverse geocoding for `lat`, `lon` via **OpenStreetMap Nominatim** with predefined fallback. Rounds coordinates to **3 decimals (`~110 m` privacy)**, 24h in-memory cache. |
| **`GET`** `/api/telemetry/cpcb` | Server proxy for India OGD **CPCB / CAAQMS** ground observations (`data.gov.in`). Server-only `DATA_GOV_IN_API_KEY`, strict IST (`UTC+05:30`) timestamp parser. |
| **`GET`** `/api/telemetry/sources` | Server proxy for **OpenAQ v3** monitoring stations within `1–25 km`. Server-only `OPENAQ_API_KEY`, preserves native measurement timestamps. |

---

## Tech Stack

| Layer | Technologies (`package.json`) |
| :--- | :--- |
| **Framework & Language** | Next.js `15.5` (`^15.1.0`, App Router), React `19` (`^19.0.0`), TypeScript `5.9` (`^5.7.2`) |
| **3D Geospatial & WebGL** | CesiumJS `^1.147.0` (assets synced via `scripts/copy-cesium.mjs`), Three.js `^0.187.0` |
| **UI & Styling** | Tailwind CSS `^3.4.17`, Motion `^14.14.0`, Lucide React `^1.16.0`, `@vercel/analytics` `^2.0.1` |
| **Atmospheric Data & Protocols** | Pure-TS GRIB2 (`Template 5.0/5.2/5.3/5.42`), Float32Array binary grids, NOAA GFS, ECMWF IFS & CAMS, NASA FIRMS, NASA GIBS, Re:Earth Terrain, Open-Meteo, OpenAQ v3, India OGD CPCB |
| **Testing & CI** | Vitest `3.2` (`^3.0.0`), Playwright Test `^1.65.1`, ESLint `9` (`^9.39.5`), GitHub Actions |

---

## Local Development

### Prerequisites
- **Node.js 26.x** (`package.json` `"engines": { "node": "26.x" }`) and `npm`

### Quick Start

```bash
git clone https://github.com/XiaoArnav/avir.git
cd avir
npm install          # Installs dependencies and syncs Cesium assets -> public/cesium/
cp .env.example .env.local
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)**.

### Environment Variables

All external keys are **server-only** and **optional**. `.env.example` ships with empty values so copying it directly to `.env.local` runs Avir in keyless mode using Open-Meteo atmospheric models, NOAA GFS / ECMWF IFS global wind, Re:Earth terrain, NASA GIBS imagery, keyless NASA FIRMS archives, and deterministic routine optimization without synthetic station fallbacks:

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `OPENAQ_API_KEY` | Optional | Queries authenticated **OpenAQ v3** ground stations (`1–25 km`) in `/api/telemetry/sources` |
| `DATA_GOV_IN_API_KEY` | Optional | Queries India OGD (**CPCB / CAAQMS**) regulatory monitors in `/api/telemetry/cpcb` |
| `GEMINI_API_KEY` | Optional | Enables **Gemini 2.5 Flash** qualitative summaries in `POST /api/ai/plan` (deterministic math does not use Gemini) |
| `FIRMS_MAP_KEY` | Optional | Queries **NASA FIRMS** `VIIRS_NOAA20_NRT` Area API directly; falls back to keyless regional 24h CSV archives when blank |

### Testing & Verification

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) gates pushes and PRs on **Node.js 26.x**:

```bash
npm audit --omit=dev --audit-level=moderate
npm run lint              # ESLint check
npm test                  # Vitest suite (111 files, 1,608 unit, integration, security & a11y tests)
npx tsc --noEmit          # TypeScript compiler check
npm run build             # Cesium asset check + Next.js production build
npx playwright install --with-deps chromium && npm run test:e2e
                          # Chromium E2E suite (7 specs across e2e/*.spec.ts on :3000)
```

> Run `npm run test:coverage` for Vitest coverage reports, or `npm run test:e2e -- --workers=2` under constrained local WebGL CPU environments.

---

## Security & Privacy

- **HTTP Security Headers & CSP** (`next.config.ts`): Enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS (`max-age=63072000; preload`), `Permissions-Policy` (`geolocation=(self)`), `poweredByHeader: false`, and an allowlisted `Content-Security-Policy`.
- **Geolocation & Storage Validation**: `Locate Me` resolves session coordinates ephemerally without writing raw GPS coordinates to `localStorage`; saved manual city selections are validated against finite Earth coordinate bounds before restoring, and `/api/geo/reverse` rounds coordinates to 3 decimals (`~110 m`).
- **Server-Only Credentials**: Keys stay on the server (`x-goog-api-key` headers for Gemini), are scrubbed from error responses, and any client-supplied keys in `/api/ai/plan` payloads are ignored.

---

## Project Structure

```text
.
├── .github/workflows/ci.yml      # GitHub Actions CI pipeline (Node 26.x)
├── .env.example                  # Optional server-side API key template
├── GLOSSARY.md                   # Canonical atmospheric & domain definitions
├── LICENSE                       # MIT License
├── next.config.ts                # Security headers, CSP & Cesium webpack config
├── playwright.config.ts          # Chromium E2E test configuration (:3000)
├── scripts/copy-cesium.mjs       # Postinstall Cesium static assets sync -> public/cesium/
├── public/                       # favicon.svg, logo.svg, robots.txt, cesium/, textures/
├── src/
│   ├── app/                      # 8 Next.js API Route Handlers, layout.tsx, globals.css & page.tsx
│   ├── components/               # Globe engines (Cesium/Three/2D), Command Center, IAQ, Routine & UI primitives
│   ├── config/                   # environmental-sources.ts (eligibility & freshness rules)
│   ├── domain/                   # US EPA / CPCB NAQI, calibration, exposure & wind types
│   ├── lib/                      # Cache, circuit breaker, rate limiter, request coordinator, sanitizer & timezones
│   └── services/                 # GRIB2 global wind, FIRMS, GIBS, CPCB, OpenAQ, BYOD devices, AI, IAQ & GRAP
├── tests/                        # unit/, integration/, security/, a11y/ & browser/ helpers (111 test files)
└── e2e/                          # 7 Playwright Chromium E2E specs
```

---

## Recognition & Attributions

Built by **Arnav Patel ([XiaoArnav](https://github.com/XiaoArnav))** — originally created during **PromptWars**, earning a **Top 400** finish (**Rank #248** nationwide), and maintained as an open-source atmospheric intelligence platform.

- **Wind Shaders & Quantized-Mesh Terrain:** Streamline shader and terrain retry concepts adapted with attribution from the MIT-licensed [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) by Bilawal Sidhu.
- **Map Tiles & 3D Terrain:** © Esri, Maxar, Earthstar Geographics; © OpenStreetMap contributors; Re:Earth / Mapterhorn (`CC BY 4.0`).
- **Atmospheric, Satellite & Ground Feeds:** NOAA NCEP GFS (`Public Domain`), ECMWF IFS & CAMS (`Open Data`), NASA FIRMS & EOSDIS GIBS, Open-Meteo, OpenAQ v3, India OGD / CPCB CAAQMS, Sensor.Community.
- **License:** [MIT License](LICENSE).
