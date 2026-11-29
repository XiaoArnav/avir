# Stage 4 Verification Report: Dependency Security and Node/Cesium Runtime Compatibility

- Date: 2026-11-29
- Objective: Stage 4 of Avir's stabilization plan — audit and safely remediate confirmed dependency vulnerabilities without breaking major upgrades, eliminate production audit advisories, and align Node.js / GitHub Actions / Cesium / Vercel runtime requirements.
- Starting Commit (`main`): `2f5f92e384c3e1e3dcf22ae4be1c49a250049b7d` (PR #53 merged)
- Working Branch: `fix/stage4-dependency-runtime-compatibility`
- Status: Ready for independent review (not auto-merged)

## A. Stage 4 Objective & Baseline

- **Starting `origin/main` SHA**: `2f5f92e384c3e1e3dcf22ae4be1c49a250049b7d` (`Merge pull request #53 from XiaoArnav/fix/stage3-gemini-settings-accuracy`).
- **Baseline CI Run (`main`)**: `46188939814` (`https://github.com/XiaoArnav/avir/actions/runs/46188939814`, `success`) ran on `node: v20.20.2` / `npm: 10.8.2`, emitted `Node.js 20 is deprecated` annotations for `actions/checkout@v4` and `actions/setup-node@v4`, and emitted `npm warn EBADENGINE` warnings for `cesium@1.147.0`, `@cesium/core@0.1.1`, `@cesium/engine@26.5.0`, `@cesium/gltf@0.1.1`, and `@cesium/widgets@16.3.1` (`required: { node: '>=22.17.0' }`).
- **Vercel Production Runtime**: `vercel project inspect avir` (`prj_DYjVz6xed8m9NQOuyBrYJQGxJgnz`) confirmed **Node.js Version `26.x`** on project `xiao-c64a/avir` (`https://avir-blue.vercel.app`).

## B. Dependency Security Audit Inventory

### Baseline (`2f5f92e`) vs Post-Fix Audit Summary

| Check | Before (`2f5f92e`) | After Stage 4 Fix |
| --- | --- | --- |
| `npm audit` (all dependencies) | `5 vulnerabilities (2 moderate, 1 high, 2 critical)` | `3 vulnerabilities (1 moderate, 0 high, 2 critical)` |
| `npm audit --omit=dev` (production dependencies) | `2 vulnerabilities (1 moderate, 1 high, 0 critical)` | **`0 vulnerabilities` (clean pass, exit `0`)** |

### Complete Pre-Fix Advisory Breakdown & Final Disposition

| Package | Installed (Before -> After) | Direct / Transitive | Prod / Dev | Severity | Advisories & Vulnerable Ranges | Runtime / Build Reachability | Upstream Fix | Disposition |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `postcss` | `8.4.31` -> **`8.5.34`** (nested in `next`) | Transitive via `next@15.5.29` | **Prod** (`dependencies`) | **High** | [GHSA-qx2v-qp2m-jg93](https://github.com/advisories/GHSA-qx2v-qp2m-jg93) (`<8.5.10`, moderate), [GHSA-6g55-p6wh-862q](https://github.com/advisories/GHSA-6g55-p6wh-862q) (`<=8.5.11`, high), [GHSA-fxqj-rqcc-2cmp](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp) (`<=8.5.22`, moderate), [GHSA-r28c-9q8g-f849](https://github.com/advisories/GHSA-r28c-9q8g-f849) (`<=8.5.17`, high) | Build-time CSS/PostCSS loader inside `next` (`build/webpack/config/blocks/css/index.js`); never parses untrusted visitor CSS at request runtime | `next@16.4.6` (`isSemVerMajor: true`) | **Resolved** via scoped `overrides` (`next.postcss: "^8.5.34"`) in [package.json](../../package.json) & [package-lock.json](../../package-lock.json) |
| `next` | `15.5.29` (unchanged) | Direct | **Prod** (`dependencies`) | **Moderate** | Rolled up strictly from nested `postcss@8.4.31` (`via: ["postcss"]`, `9.3.4-canary.0 - 16.3.0-preview.10`) | Same build-time CSS pipeline; no non-postcss advisory reported on `15.5.29` | `next@16.4.6` (`isSemVerMajor: true`) | **Resolved** cleanly (`npm audit --omit=dev` -> **0 vulnerabilities**) once `next.postcss` updated to `8.5.34` |
| `tinypool` | `1.1.1` (unchanged) | Transitive via `vitest@3.2.7` | **Dev-only** (`devDependencies`) | **Critical** | [GHSA-5gmw-xhrv-c9v3](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3) (`<=2.1.0`, critical), [GHSA-85c8-ppgw-ccpr](https://github.com/advisories/GHSA-85c8-ppgw-ccpr) (`<2.1.2`, critical) | Local/CI Vitest test worker pool only; never bundled or shipped to Vercel Next.js server/client runtime | `vitest@5.1.2` (`isSemVerMajor: true`) | **Deferred (Major Breaking Upgrade)**: `vitest@3.2.7` depends on `tinypool@^1.1.1`; no `1.x` patch exists (`tinypool` `2.x` is a breaking major and `vitest@5.1.2` is 2 majors ahead) |
| `@vitest/mocker` | `3.2.7` (unchanged) | Transitive via `vitest@3.2.7` | **Dev-only** (`devDependencies`) | **Moderate** | [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) (`>=2.1.0 <4.1.11`, moderate), [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) (`>=2.1.0-beta.7 <4.1.12`, moderate) | Local/CI Vitest module mocking dev server only; never executed in Next.js production runtime | `vitest@5.1.2` (`isSemVerMajor: true`) | **Deferred (Major Breaking Upgrade)**: Same upstream major boundary (`vitest@5.1.2`); no `3.x` patch exists |
| `vitest` | `3.2.7` (unchanged) | Direct | **Dev-only** (`devDependencies`) | **Critical** | Rolled up from `tinypool` and `@vitest/mocker` (`GHSA-82fw-gwwq-j7x9`, `0.0.95 - 4.1.10`) | Local/CI test runner only; zero production runtime exposure | `vitest@5.1.2` (`isSemVerMajor: true`) | **Deferred (Major Breaking Upgrade)**: Avoided unsafe `--force` 2-major jump (`3.2.7 -> 5.1.2`) across 110 test files during stabilization |

## C. Exact Package / Override Changes

1. **[package.json](../../package.json)** (`"overrides"` + `"engines"`):
   - Added `"engines": { "node": "26.x" }` so the project runtime contract matches Vercel's existing `26.x` Node.js configuration without causing Vercel auto-version drift from open-ended `>=` ranges.
   - Added narrowly scoped override `"overrides": { "next": { "postcss": "^8.5.34" } }` so `next@15.5.29` uses patched `postcss@8.5.34` instead of pinning `postcss@8.4.31` (root `tailwindcss` / `autoprefixer` / `vite` continue using unvulnerable `postcss@8.5.33`).
2. **[package-lock.json](../../package-lock.json)**:
   - Regenerated cleanly via `npm install --package-lock-only` and verified with `npm ci`. `node_modules/next/node_modules/postcss` resolves strictly to `8.5.34`, while `next@15.5.29`, `react@19.3.1`, `cesium@1.147.0`, `three@0.187.0`, and `vitest@3.2.7` remain at their verified versions.
   - `npm audit fix --force` was intentionally **not** run.

## D. Node.js, Cesium & GitHub Actions Alignment

- **Vercel Project Runtime**: Already configured at **`Node.js Version: 26.x`**; unchanged by Stage 4 (`vercel.json` untouched).
- **Cesium Runtime Requirement**: `cesium@1.147.0`, `@cesium/engine@26.5.0`, and `@cesium/widgets@16.3.1` declare `"engines": { "node": ">=22.17.0" }`, previously triggering `EBADENGINE` warnings on CI Node `20.20.2`.
- **[.github/workflows/ci.yml](../../.github/workflows/ci.yml)**:
  - Upgraded `actions/checkout@v4` -> `actions/checkout@v7` (`using: node24` runtime, eliminating GitHub Actions Node 20 deprecation warnings).
  - Upgraded `actions/setup-node@v4` -> `actions/setup-node@v7` (`using: node24` runtime).
  - Updated `node-version: 20` -> `node-version: '26.x'`, aligning GitHub CI with Vercel `26.x`, `package.json` `engines.node`, and Cesium `>=22.17.0`.
  - Preserved all workflow triggers (`push`/`pull_request` on `main` and `feat/**`), `cache: 'npm'`, `npm ci`, lint, Vitest, `tsc --noEmit`, `npm run build`, Playwright installation, and Playwright E2E execution.

## E. Full Post-Edit Verification Results

Executed sequentially on clean lockfile (`npm ci`) after final edits to [package.json](../../package.json), [package-lock.json](../../package-lock.json), and [.github/workflows/ci.yml](../../.github/workflows/ci.yml):

- `git diff --check`: **Passed** (`0` formatting/whitespace issues).
- `npm ci`: **Passed** (`449` packages added, `450` audited; `scripts/copy-cesium.mjs` synchronized `Workers`, `Assets`, `Widgets`, and `ThirdParty` to `public/cesium`).
- `npm run lint` (`eslint .`): **Passed** (`0` errors, `0` warnings).
- `npx tsc --noEmit`: **Passed** (`0` TypeScript errors).
- `npm test` (`vitest run`): **110 test files / 1,591 tests passed** (`0` failed, `0` skipped, duration `10.09s`).
- `npm run build` (`next build`): **Passed** (`Compiled successfully in 2.6s`, `12/12` static/API routes generated).
- `npm run test:e2e -- --workers=2` (`playwright test --workers=2`): **42 / 42 Chromium E2E tests passed** (`0` failed, `0` skipped, duration `1.7m`), including full Next.js CSS/Tailwind rendering, Cesium/Three.js globe interactions, Stage 1–3 regressions, and theme/drawer styling.
- `npm audit --omit=dev`: **Passed with `0` vulnerabilities** (exit `0`).
- `npm audit`: **3 remaining vulnerabilities** (`1 moderate, 2 critical`, exit `1`) — strictly scoped to dev-only `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7`.
- **GitHub CI & Vercel Preview**: Triggered upon pushing branch `fix/stage4-dependency-runtime-compatibility` and opening the Stage 4 PR against `main`.

## F. Remaining Risks & Follow-Ups

1. **Dev-Only `vitest@3.2.7` / `tinypool@1.1.1` / `@vitest/mocker@3.2.7` Advisories (Critical / Moderate)**: Intentionally deferred post-hackathon because upstream remediation requires jumping `vitest` two major versions (`3.2.7 -> 5.1.2`). These packages run exclusively during local/CI test execution (`devDependencies`) and are never deployed to Vercel runtime. Safe post-hackathon follow-up: dedicated PR migrating Vitest `3.x -> 5.x` with full suite verification.
2. **Local Node 24 Warning**: Local developer environments currently running Node `24.22.1` emit a non-fatal `npm warn EBADENGINE` warning because `engines.node` is pinned to `"26.x"` to keep Vercel deployment runtime exact (`26.x`). Developers installing Node `26.x` (and GitHub Actions on `'26.x'`) see zero `EBADENGINE` warnings.
3. **`eslint@9.39.5` End-of-Support Notice**: `npm` logs a deprecation notice for ESLint 9 (`eslint@9.39.5`), paired with `eslint-config-next@15.5.29`. Deferred alongside any future Next 16 / ESLint 10 major migration.

## G. Honest Recommendation

**READY FOR INDEPENDENT REVIEW** — Production dependency advisories are reduced to **0**, GitHub CI and `engines.node` are aligned to **`26.x`** on Node 24-native Actions (`@v7`), and all 1,591 Vitest tests, Next.js build, ESLint, TypeScript checks, and 42 Playwright tests pass without regressions. PR intentionally left open and unmerged for ChatGPT review.
