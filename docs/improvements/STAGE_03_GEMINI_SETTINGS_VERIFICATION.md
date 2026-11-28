# Stage 3 Verification Report: Gemini Settings Accuracy & Deterministic Fallback Verification

- Date: 2026-11-29
- Objective: Stage 3 of Avir's stabilization plan — align Gemini settings UI, client state, and planner attribution with the existing server-only `GEMINI_API_KEY` credential model and deterministic fallback engine.
- Starting Commit (`main`): `00d8776a14a75a5b2cdf93c931739905e31f3909` (PR #52 merged)
- Working Branch: `fix/stage3-gemini-settings-accuracy`
- Status: Ready for independent review (not auto-merged)

## 1. Stage 3 Objective

Ensure Avir never presents a misleading browser Gemini API-key workflow, removes dead client-side Gemini credential state (`geminiApiKey`, `hasCustomKey`, `onSaveKey`), maintains server-side `GEMINI_API_KEY` isolation, displays actual `/api/ai/plan` response provenance (`AI-Assisted` vs `Deterministic Fallback`), and preserves location/privacy reset and deterministic planning behavior.

## 2. Starting Commit and Branch

- Verified `origin/main` at merge commit `00d8776a14a75a5b2cdf93c931739905e31f3909` (`Merge pull request #52 from XiaoArnav/fix/stage2-source-distance-integrity`).
- Branched `fix/stage3-gemini-settings-accuracy` directly from `main` with a clean working tree.

## 3. Confirmed Issues Investigated

1. **Misleading Browser API-Key Input ([`SettingsModal.tsx`](../../src/components/SettingsModal.tsx))**: Accepted `geminiApiKey` / `onSaveKey` props, rendered a password `<input id="gemini-key">` (`Google Gemini API Key (Optional)`), claimed browser keys enabled cloud reasoning, and rendered `Save Settings` / `Saved` controls even though `/api/ai/plan` exclusively reads server-side `process.env.GEMINI_API_KEY`.
2. **Unused Key State & Fake Indicator ([`page.tsx`](../../src/app/page.tsx), [`TopNav.tsx`](../../src/components/TopNav.tsx))**: Maintained `geminiApiKey` / `setGeminiApiKey`, computed `hasCustomKey={Boolean(geminiApiKey)}`, passed it to `<TopNav>` (which showed `'Gemini Active'` only when a browser key was entered), and forwarded `geminiApiKey` into `prepareCurrentSourcePlanInput`.
3. **Dead Key Field in AI Service ([`ai-assistant-service.ts`](../../src/services/ai-assistant-service.ts))**: Declared optional `geminiApiKey` in `PlanGenerationRequest` and `prepareCurrentSourcePlanInput` even though browser `fetch('/api/ai/plan')` omitted it and server `/api/ai/plan` discarded any client-supplied key (`B-010`).
4. **Truthful Response Attribution ([`RoutineBuilder.tsx`](../../src/components/RoutineBuilder.tsx), [`page.tsx`](../../src/app/page.tsx), [`types.ts`](../../src/domain/types.ts))**: `RoutineBuilder` showed only `aiExplanation.modelAttribution` and `generateLocalHeuristicPlan()` lacked explicit `isAiGenerated: false` / `explanationSource: 'deterministic_fallback'` fields on client offline fallbacks.

## 4. Root Causes

Early prototyping stored a client-entered Gemini API key in UI state; Stage 16/22 server hardening rightly moved Gemini calls server-side (`process.env.GEMINI_API_KEY` via `x-goog-api-key` header) and discarded client keys (`B-010`), leaving `SettingsModal`, `TopNav`, `page.tsx`, and `ai-assistant-service.ts` with obsolete browser key state and misleading labels.

## 5. Exact Files Changed

- [src/components/SettingsModal.tsx](../../src/components/SettingsModal.tsx) — Removed `geminiApiKey`/`onSaveKey` props, `<input type="password">`, and `Save Settings`/`Cancel` workflow; replaced with an accurate **Gemini AI explanations** explanation of server-side `GEMINI_API_KEY` + deterministic fallback; preserved WAI-ARIA dialog semantics, keyboard navigation (`Escape` + `Close`), and `Reset Location & Privacy State` (`avir_selected_city_v1`, `avir_location_onboarded_v1`).
- [src/components/TopNav.tsx](../../src/components/TopNav.tsx) — Removed `hasCustomKey` prop and `'Gemini Active'` indicator; displays stable `'AI Engine'` trigger (`aria-label="Open AI and Sensor Settings"`).
- [src/app/page.tsx](../../src/app/page.tsx) — Removed `geminiApiKey` / `setGeminiApiKey` state and key plumbing; tracked `aiExplanationSource` strictly from actual `/api/ai/plan` responses (`data.explanationSource === 'llm_generated' && data.isAiGenerated === true`), resetting on city switch / schedule edit / re-optimization.
- [src/services/ai-assistant-service.ts](../../src/services/ai-assistant-service.ts) & [src/domain/types.ts](../../src/domain/types.ts) — Removed obsolete `geminiApiKey` from `PlanGenerationRequest` and `prepareCurrentSourcePlanInput`; tagged deterministic local plans with `isAiGenerated: false` and `explanationSource: 'deterministic_fallback'`.
- [src/components/RoutineBuilder.tsx](../../src/components/RoutineBuilder.tsx) — Added `explanationSource` prop to display an explicit `AI-Assisted` vs `Deterministic Fallback` badge strictly from server response metadata alongside `aiExplanation.modelAttribution`.
- [tests/integration/stage3-gemini-settings-fallback.test.tsx](../../tests/integration/stage3-gemini-settings-fallback.test.tsx) — Added 12 Stage 3 tests across Groups A–D (Settings UI accuracy, frontend key removal, credential injection protection, and all 6 controlled fallback/success scenarios).
- [tests/integration/workspaces-redesign.test.tsx](../../tests/integration/workspaces-redesign.test.tsx), [tests/integration/phase-c-accessibility.test.tsx](../../tests/integration/phase-c-accessibility.test.tsx), [tests/integration/hero-navigation-motion.test.tsx](../../tests/integration/hero-navigation-motion.test.tsx), [tests/integration/earth-command-center.test.tsx](../../tests/integration/earth-command-center.test.tsx), [tests/integration/critical-data-integrity-hotfix.test.ts](../../tests/integration/critical-data-integrity-hotfix.test.ts) — Updated `<SettingsModal>` / `<TopNav>` test invocations for removed obsolete props while retaining all negative B-010 security tests.
- [e2e/settings-ai-fallback.spec.ts](../../e2e/settings-ai-fallback.spec.ts) — Added 3 Chromium E2E tests covering Settings UI accuracy, storage key absence, `Escape`/`Close` accessibility, `/api/ai/plan` deterministic fallback without browser keys, and `Reset Location & Privacy State` (clearing `avir_selected_city_v1` & `avir_location_onboarded_v1`, reloading to first-visit onboarding using one-time `sessionStorage` seeding, and preserving unrelated `avir_source_preference_v1` & `avir_theme_mode_v1` keys).

## 6. Before / After Behavior

- **Before**: Clicking `AI Engine` opened a modal with a password input (`Google Gemini API Key (Optional)`), `"Save Settings"` / `"Saved"` toast, and toggled `TopNav` to `"Gemini Active"` based solely on local input state — even though `/api/ai/plan` ignored client keys.
- **After**: `TopNav` consistently shows `"AI Engine"`, `SettingsModal` accurately explains that Gemini uses server-side `GEMINI_API_KEY` with automatic deterministic fallback and requires zero visitor keys, and `RoutineBuilder` reflects actual per-response attribution (`AI-Assisted` only when `isAiGenerated && explanationSource === 'llm_generated'`, otherwise `Deterministic Fallback`).

## 7. Credential-Security Analysis

- `GEMINI_API_KEY` is read exclusively in [`src/app/api/ai/plan/route.ts`](../../src/app/api/ai/plan/route.ts) (`process.env.GEMINI_API_KEY`) and transmitted strictly in the `x-goog-api-key` request header (never URL query parameters).
- Zero `NEXT_PUBLIC_GEMINI_API_KEY` variables, browser storage keys, or client-side Gemini key inputs remain anywhere in `src/`.
- Negative security tests (`B-010`) deliberately submitting `{ geminiApiKey: 'ATTACKER_BROWSER_KEY_INJECTION' }` to `POST /api/ai/plan` remain active and verified: both unconfigured and server-configured paths ignore the attacker field and never leak or log any key.

## 8. Deterministic Fallback Scenarios Tested

All 6 controlled scenarios were verified in [`tests/integration/stage3-gemini-settings-fallback.test.tsx`](../../tests/integration/stage3-gemini-settings-fallback.test.tsx) (`Test Group D`) with numeric parity checked against the offline baseline:

1. **Absent `GEMINI_API_KEY`**: No upstream fetch, `200`, `isAiGenerated: false`, `explanationSource: 'deterministic_fallback'`.
2. **Gemini API HTTP 503 rejection**: `200`, `isAiGenerated: false`, `explanationSource: 'deterministic_fallback'`, identical `baselineExposureUg`, `optimizedExposureUg`, and `absoluteSavingsUg`.
3. **Gemini HTTP 429 rate limit**: `200`, `isAiGenerated: false`, `explanationSource: 'deterministic_fallback'`, identical exposure calculations.
4. **Gemini request timeout (`AbortError`)**: `200`, `isAiGenerated: false`, `explanationSource: 'deterministic_fallback'`, identical exposure calculations.
5. **Gemini malformed / unparseable JSON response**: `200`, `isAiGenerated: false`, `explanationSource: 'deterministic_fallback'`, identical exposure calculations.
6. **Valid Gemini response**: `200`, `isAiGenerated: true`, `explanationSource: 'llm_generated'`, `structuredExplanation.explanationSource: 'hybrid_summary_llm'`, and byte-for-byte identical deterministic exposure & savings figures (`baselineExposureUg`, `optimizedExposureUg`, `absoluteSavingsUg`, `percentageSavings`).

## 9. Automated Verification Results (Post-Final Edit)

- **RED Baseline (pre-fix)**: `stage3-gemini-settings-fallback.test.tsx` failed `5 / 12` assertions on legacy `SettingsModal`, `geminiApiKey` / `hasCustomKey` presence in `src/`, missing `AI-Assisted` / `Deterministic Fallback` attribution in `RoutineBuilder`, and offline fallback flags.
- **RED Reset E2E Verification (`e2e/settings-ai-fallback.spec.ts` Test 3)**: Temporarily commenting out the two `localStorage.removeItem(...)` calls in `SettingsModal.tsx` caused Test 3 (`Reset Location & Privacy State`) to fail with exit `1` because first-visit onboarding (`dialog "Explore the air around you."`) did not reappear after reload (`SettingsModal.tsx` was immediately restored unchanged via `git checkout`).
- **Final GREEN Run (`git diff --check && npm run lint && npx tsc --noEmit && npm test && npm run build && npm run test:e2e -- --workers=2`)**:
  - `git diff --check`: Passed (`0` issues)
  - `npm run lint`: Passed (`0` errors, `0` warnings)
  - `npx tsc --noEmit`: Passed (`0` errors)
  - `npm test` (`vitest run`): **110 test files / 1,591 tests passed** (`0` failed, `0` skipped)
  - `npm run build` (`next build`): Passed cleanly
  - `npm run test:e2e -- --workers=2`: **42 / 42 Playwright Chromium tests passed** (`0` failed, `0` skipped; includes `3 / 3` in `e2e/settings-ai-fallback.spec.ts`)

## 10. Manual Browser Verification Results (`http://localhost:3000`, Next.js Production Build)

- **TopNav & Settings (Dark & Light Themes)**: Verified `"AI Engine"` trigger (never `"Gemini Active"`), readable contrast in Dark & Light modes, server-managed `GEMINI_API_KEY` + deterministic fallback copy, zero password inputs or save controls, focus cycling (`Close settings` -> `Reset Location & Privacy State` -> `Close`), and closing via `Escape` and `Close` button.
- **Location & Privacy Reset**: Clicking `"Reset Location & Privacy State"` cleared stored preferences, reloaded into `"Avir Earth Intelligence"` first-visit onboarding, and selecting `"Delhi-NCR"` loaded Delhi-NCR (`360 CPCB NAQI`, `197.4 µg/m³` PM2.5) cleanly.
- **Daily Plan & Deterministic Fallback**: Clicking `"Optimize with Forecast"` returned HTTP `200` with `isAiGenerated: false`, `explanationSource: "deterministic_fallback"`, valid numeric optimization (`baselineExposureUg: 1162.18`, `optimizedExposureUg: 1148.22`, `absoluteSavingsUg: 13.96`), and rendered `"Deterministic Fallback"` + `"Deterministic Rule-Based Engine (Server-Side)"`.
- **Console / Network**: Zero unexpected runtime errors (only the local `next start` `/_vercel/insights/script.js` HTML MIME warning outside Vercel's edge proxy); `e2e/settings-ai-fallback.spec.ts` additionally verified zero `geminiApiKey` fields in `POST /api/ai/plan` payloads and zero `gemini` keys in `localStorage`.

## 11. Remaining Risks & Deferrals (Stages 4–6)

- **Live Upstream Gemini Key Validation (Deferred to Stage 6)**: Local/CI environments intentionally do not store live `GEMINI_API_KEY` secrets; live upstream Gemini latency and response formatting with a production secret are validated in Stage 6 smoke verification using controlled environment config.
- **Dependency Advisories & Node Runtime Alignment (Deferred to Stage 4)**: Unchanged by design in Stage 3.
- **Broad Accessibility / Mobile Polish (Deferred to Stage 5)**: Only affected Settings and planner attribution controls were modified here.

## 12. Recommendation

**READY FOR INDEPENDENT REVIEW** — PR intentionally left open and unmerged for ChatGPT review.
