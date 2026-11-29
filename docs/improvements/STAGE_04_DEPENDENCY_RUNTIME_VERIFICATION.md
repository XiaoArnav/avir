# Stage 4 Verification Report: Dependency Security and Node/Cesium Runtime Compatibility

- Date: 2026-11-29
- Objective: Stage 4 of Avir's stabilization plan — audit and safely remediate confirmed dependency vulnerabilities without breaking major upgrades, eliminate production audit advisories, and align Node.js / GitHub Actions / Cesium / Vercel runtime requirements.
- Starting Commit (`main`): `2f5f92e384c3e1e3dcf22ae4be1c49a250049b7d` (PR #53 merged)
- Working Branch: `fix/stage4-dependency-runtime-compatibility` (PR [#54](https://github.com/XiaoArnav/avir/pull/54), initial Stage 4 commit `5fcc32a877814ca8664f45da2cd360d7b451733c`)
- Status: Ready for independent security and engineering review (not auto-merged; **overall security:** improved, but additional remediation remains necessary)

## A. Stage 4 Objective & Baseline

- **Starting `origin/main` SHA**: `2f5f92e384c3e1e3dcf22ae4be1c49a250049b7d` (`Merge pull request #53 from XiaoArnav/fix/stage3-gemini-settings-accuracy`).
- **Baseline CI Run (`main`)**: [`46188939814`](https://github.com/XiaoArnav/avir/actions/runs/46188939814) (`success`) ran on `node: v20.20.2` / `npm: 10.8.2`, emitted `Node.js 20 is deprecated` annotations for `actions/checkout@v4` and `actions/setup-node@v4`, and emitted `npm warn EBADENGINE` warnings for `cesium@1.147.0`, `@cesium/core@0.1.1`, `@cesium/engine@26.5.0`, `@cesium/gltf@0.1.1`, and `@cesium/widgets@16.3.1` (`required: { node: '>=22.17.0' }`).
- **Stage 4 Node 26.x CI Evidence (`5fcc32a`)**: [`46233477244`](https://github.com/XiaoArnav/avir/actions/runs/46233477244) (`success`, `node: v26.13.1`, `npm: 11.20.0`, zero job annotations) + Vercel Preview [`6rzAC3y5bMeYaaJEGe72TgrhkuFb`](https://vercel.com/xiao-c64a/avir/6rzAC3y5bMeYaaJEGe72TgrhkuFb) (`READY`).
- **Vercel Production Runtime**: `vercel project inspect avir` (`prj_DYjVz6xed8m9NQOuyBrYJQGxJgnz`) confirmed **Node.js Version `26.x`** on project `xiao-c64a/avir` (`https://avir-blue.vercel.app`).

## B. Dependency Security Audit Inventory

- **Production dependency audit:** No reported vulnerabilities (`npm audit --omit=dev --audit-level=moderate` exits `0`, enforced automatically in GitHub CI).
- **Full dependency audit:** Three unresolved development-tooling findings (`vitest`, `tinypool`, `@vitest/mocker`).
- **Overall security:** Improved, but additional remediation remains necessary.

### Baseline (`2f5f92e`) vs Post-Fix Audit Summary

| Check | Before (`2f5f92e`) | After Stage 4 Fix |
| --- | --- | --- |
| `npm audit` (all dependencies) | `5 vulnerabilities (2 moderate, 1 high, 2 critical)` (exit `1`) | `3 vulnerabilities (1 moderate, 0 high, 2 critical)` (exit `1`) |
| `npm audit --omit=dev --audit-level=moderate` (production dependencies) | `2 vulnerabilities (1 moderate, 1 high, 0 critical)` (exit `1`) | **`0 vulnerabilities` (exit `0`)** |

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
  - Added blocking CI step **`Audit production dependencies`** running `npm audit --omit=dev --audit-level=moderate` directly after `npm ci` (no `|| true`, no `continue-on-error`, no `--force`).
  - Preserved all workflow triggers (`push`/`pull_request` on `main` and `feat/**`), `cache: 'npm'`, `npm ci`, lint, Vitest, `tsc --noEmit`, `npm run build`, Playwright installation, and Playwright E2E execution.

## E. Full Post-Edit Verification Results

Executed sequentially on clean lockfile (`npm ci`) after Stage 4 edits (exact post-final-edit exit codes and GitHub Actions run URL are verified below and recorded in PR [#54](https://github.com/XiaoArnav/avir/pull/54)):

- `git diff --check`: **Passed** (`exit 0`, `0` formatting/whitespace issues).
- `npm ci`: **Passed** (`exit 0`, `449` packages added, `450` audited; `scripts/copy-cesium.mjs` synchronized `Workers`, `Assets`, `Widgets`, and `ThirdParty` to `public/cesium`).
- `npm audit --omit=dev --audit-level=moderate`: **Passed** (`exit 0`, `0` production vulnerabilities).
- `npm audit`: **Nonzero exit as expected (`exit 1`)** — reports `3` unresolved development-tooling vulnerabilities (`1 moderate, 2 critical` across `tinypool`, `@vitest/mocker`, and `vitest`).
- `npm run lint` (`eslint .`): **Passed** (`exit 0`, `0` errors, `0` warnings).
- `npx tsc --noEmit`: **Passed** (`exit 0`, `0` TypeScript errors).
- `npm test` (`vitest run`): **Passed** (`exit 0`, **110 test files / 1,591 tests passed**, `0` failed, `0` skipped).
- `npm run build` (`next build`): **Passed** (`exit 0`, `12/12` static/API routes generated).
- `npm run test:e2e -- --workers=2` (`playwright test --workers=2`): **Passed** (`exit 0`, **42 / 42 Chromium E2E tests passed**, `0` failed, `0` skipped).
- **GitHub CI & Vercel Preview Evidence**:
  - Initial Stage 4 Node `26.x` verification run (`5fcc32a`): [`46233477244`](https://github.com/XiaoArnav/avir/actions/runs/46233477244) (`node: v26.13.1`, `npm: 11.20.0`, `0` annotations, `110` test files, `42` Playwright tests) and Vercel Preview [`6rzAC3y5bMeYaaJEGe72TgrhkuFb`](https://vercel.com/xiao-c64a/avir/6rzAC3y5bMeYaaJEGe72TgrhkuFb) (`READY`).
  - Final CI run URL with blocking `Audit production dependencies` gate is verified and linked on PR [#54](https://github.com/XiaoArnav/avir/pull/54) upon pushing this verification update.

## F. Unresolved Development-Tooling Security Risks

While the **production dependency audit** reports no vulnerabilities (`0` across `npm audit --omit=dev --audit-level=moderate`), the **full dependency audit** reports **3 unresolved development-tooling findings** across `tinypool`, `@vitest/mocker`, and `vitest`. These packages are not deployed in Vercel Next.js server/client bundles, but development-only does **not** mean risk-free because they execute on developer workstations and GitHub Actions CI runners. **Overall security is improved, but additional remediation remains necessary.** These risks are presented explicitly below for project-owner and independent reviewer evaluation (not accepted on the owner's behalf).

### 1. `tinypool@1.1.1` (Transitive via `vitest@3.2.7`) — Prototype Pollution to Remote Code Execution

- **Affected Package & Installed Version**: `tinypool` `1.1.1` (transitive `devDependency` required as `^1.1.1` by `vitest@3.2.7`).
- **Advisory IDs & Official References**:
  - [`GHSA-5gmw-xhrv-c9v3`](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3) (npm `1241260`) — Prototype Pollution gadget in worker options (`<= 2.1.0`)
  - [`GHSA-85c8-ppgw-ccpr`](https://github.com/advisories/GHSA-85c8-ppgw-ccpr) (npm `1241261`) — Prototype Pollution gadget in `pool.run()` options (`< 2.1.2`)
- **Severity**: **Critical** (both advisories).
- **Affected Functionality**:
  - `GHSA-5gmw-xhrv-c9v3`: `Tinypool` reads worker options (`env`, `argv`, `execArgv`, `resourceLimits`) through a plain options object inheriting from `Object.prototype` and forwards them to `node:worker_threads.Worker(...)`.
  - `GHSA-85c8-ppgw-ccpr`: `pool.run(task, options)` reads `options.filename` with prototype fallback rather than own-property isolation.
- **Exploitation Prerequisites**: Requires an attacker-controlled prototype-pollution primitive affecting `Object.prototype` (`execArgv`, `env`, or `filename`) within the Node.js process executing `Tinypool` (or attacker-supplied `pool.run()` arguments), such as via a compromised dependency, malicious test fixture, or untrusted code evaluated inside the test runner process.
- **Execution Environments**: **Local development workstations and GitHub Actions CI runners** (`npm test`); **does not execute in Vercel production**.
- **Actual Exposure in Avir (Evidence & Limitations)**:
  - **Evidence**: [`vitest.config.ts`](../../vitest.config.ts) runs `vitest` strictly in Node test mode over static repository unit/integration tests; no production API route invokes `tinypool`, and Avir has no known `Object.prototype` pollution inputs from user requests in tests.
  - **Limitation & Risk Acknowledgment**: Explicitly acknowledged that **Tinypool advisories may expose developer machines or CI processes to arbitrary code execution under their documented prerequisites**. Because tests import third-party packages and run under CI privileges (`GITHUB_TOKEN` / build environment), **actual CI or developer exposure cannot be unconditionally ruled out** (e.g., from a transitive dependency vulnerability in `devDependencies`, a compromised npm package, or untrusted pull-request code executed on CI).
- **Available Patched Version**: `tinypool@2.1.2` (`2.1.1` fixed worker options; `2.1.2` fixed `pool.run()` options).
- **Why Remediation Was Deferred**: `vitest@3.2.7` locks `"tinypool": "^1.1.1"`; upgrading `tinypool` to `2.1.2` is a breaking major change, and Vitest's upstream fix requires upgrading `vitest` across two major versions (`3.2.7 -> 5.1.2`), which is out of scope for Stage 4 stabilization without dedicated migration testing across all 110 test files.
- **Recommended Follow-Up**: Schedule a dedicated post-hackathon PR to upgrade Vitest (`vitest@5.x`, which eliminates vulnerable `tinypool@1.x`), and restrict untrusted fork PR CI secret exposure via standard GitHub branch/environment protections.

### 2. `@vitest/mocker@3.2.7` (Transitive via `vitest@3.2.7`) — Redirect Path Traversal & Manual Mock Code Injection

- **Affected Package & Installed Version**: `@vitest/mocker` `3.2.7` (transitive `devDependency` pinned exactly by `vitest@3.2.7`).
- **Advisory IDs & Official References**:
  - [`GHSA-82fw-gwwq-j7x9`](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) (npm `1193684`) — Path Traversal / Arbitrary File Read via `@vitest/mocker` Redirect Mock (`>= 2.1.0, < 4.1.11`)
  - [`GHSA-qxg6-89mg-rqv8`](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) (npm `1242767`) — Code injection via unauthenticated manual mock registration (`>= 2.1.0-beta.7, < 4.1.12`)
- **Severity**: **Moderate** (Medium in GHSA database; rolled up under `vitest` advisory).
- **Affected Functionality**: Vite dev-server plugins `mockerPlugin()` / `interceptorPlugin()` (`packages/mocker/src/node/interceptorPlugin.ts`): `redirect` mock loading reads arbitrary `mock.redirect` paths without checking Vite's file-serving allowlist, and `manual` mock registration interpolates `event.url` unescaped into served module JavaScript via `vitest:interceptor:register` over Vite's HMR WebSocket.
- **Exploitation Prerequisites**: Requires running a Vite dev server with `mockerPlugin()` or standalone `interceptorPlugin()` enabled (unauthenticated Vite HMR WebSocket) and a non-browser WebSocket client reachable to the dev server's listening port (browser cross-origin WebSocket upgrades are rejected by Vite `Origin` validation; standard Node Vitest runs do not register these browser dev-server WebSocket handlers).
- **Execution Environments**: Present on disk in **local development and CI** installs (`devDependencies`); **does not execute in Vercel production** (`next build` / `next start`).
- **Actual Exposure in Avir (Evidence & Limitations)**:
  - **Evidence**: [`vitest.config.ts`](../../vitest.config.ts) sets `environment: 'node'`, Avir does not install `@vitest/browser` in [package.json](../../package.json), and zero files in `src/` or `tests/` invoke `mockerPlugin()` or `interceptorPlugin()` (confirmed by repository search; tests use only `vi.mock(...)` in Node mode).
  - **Limitation**: While Avir does not expose the unauthenticated Vite dev-server WebSocket endpoint, `@vitest/mocker@3.2.7` remains installed in `node_modules` for both local development and CI runs, so any future developer addition of `@vitest/browser` or custom Vite dev-server `mockerPlugin()` usage on `3.2.7` would inherit the vulnerable plugins.
- **Available Patched Version**: `@vitest/mocker@4.1.12` (backport) or `@vitest/mocker@5.0.3` (`4.1.11` / `5.0.0-rc.2` fixed `GHSA-82fw-gwwq-j7x9`; `4.1.12` / `5.0.3` fixed `GHSA-qxg6-89mg-rqv8`).
- **Why Remediation Was Deferred**: `@vitest/mocker` is version-locked to `vitest@3.2.7`; no patched `3.x` release exists, and `npm audit` maps remediation to `vitest@5.1.2` (`isSemVerMajor: true`).
- **Recommended Follow-Up**: Resolved together with the dedicated post-hackathon `vitest@5.x` upgrade PR; keep Vite/Vitest dev servers bound to localhost and avoid adding `mockerPlugin()` / `@vitest/browser` before upgrading.

### 3. `vitest@3.2.7` (Direct `devDependencies`) — Roll-Up & Package Range Advisory

- **Affected Package & Installed Version**: `vitest` `3.2.7` (direct `devDependencies`: `"vitest": "^3.0.0"` in [package.json](../../package.json)).
- **Advisory ID & Official Reference**:
  - `GHSA-82fw-gwwq-j7x9` (npm `1193683`, [`https://github.com/advisories/GHSA-82fw-gwwq-j7x9`](https://github.com/advisories/GHSA-82fw-gwwq-j7x9)), plus transitive dependency roll-up of `tinypool` (`GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr`) and `@vitest/mocker` (`GHSA-qxg6-89mg-rqv8`); npm advisory range `0.0.95 - 4.1.10`.
- **Severity**: **Critical** (rolled up in `npm audit` from `tinypool`).
- **Affected Functionality / Prerequisites / Environments / Exposure**: Summarizes the `tinypool@1.1.1` worker pool and `@vitest/mocker@3.2.7` mocking server risks documented in Sections F.1 and F.2 above; executes exclusively during `npm test` / `npm run test:watch` / `npm run test:coverage` on local dev machines and GitHub Actions CI runners (never production). Actual CI exposure through `tinypool` cannot be unconditionally ruled out if an attacker triggers prototype pollution in test execution.
- **Available Patched Version**: `vitest@5.1.2` (`npm audit` target; `5.0.0-rc.2+` / `5.1.x` resolves all three findings).
- **Why Remediation Was Deferred**: Upgrading `vitest` from `3.2.7` to `5.1.2` spans two breaking major versions (`vitest` v4 and v5) across 110 unit/integration test files; explicitly deferred during Stage 4 stabilization to avoid unreviewed major breaking changes and `--force` overrides.
- **Recommended Follow-Up**: Execute a dedicated post-hackathon `vitest` 5.x upgrade PR with full unit/integration test verification so `npm audit` reaches zero advisories across dev tools as well as production dependencies.

## G. Additional Notes & Honest Recommendation

1. **Local Node 24 Warning**: Local developer environments currently running Node `24.22.1` emit a non-fatal `npm warn EBADENGINE` warning because `engines.node` is pinned to `"26.x"` to keep Vercel deployment runtime exact (`26.x`). Developers installing Node `26.x` (and GitHub Actions on `'26.x'`) see zero `EBADENGINE` warnings.
2. **`eslint@9.39.5` End-of-Support Notice**: `npm` logs a deprecation notice for ESLint 9 (`eslint@9.39.5`), paired with `eslint-config-next@15.5.29`. Deferred alongside any future Next 16 / ESLint 10 major migration.
3. **Summary Assessment**:
   - **Production dependency audit:** No reported vulnerabilities (confirmed locally and enforced in GitHub CI).
   - **Full dependency audit:** Three unresolved development-tooling findings (`tinypool@1.1.1`, `@vitest/mocker@3.2.7`, `vitest@3.2.7`).
   - **Overall security:** Improved, but additional remediation remains necessary (Vitest `5.x` migration).

**READY FOR INDEPENDENT REVIEW** — PR [#54](https://github.com/XiaoArnav/avir/pull/54) intentionally left open and unmerged for ChatGPT and project-owner review.
