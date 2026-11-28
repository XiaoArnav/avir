import fs from 'fs';
import path from 'path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { SettingsModal } from '@/components/SettingsModal';
import { TopNav } from '@/components/TopNav';
import { RoutineBuilder } from '@/components/RoutineBuilder';
import { POST as planRoute } from '@/app/api/ai/plan/route';
import { generateAirQualityPlan, prepareCurrentSourcePlanInput } from '@/services/ai-assistant-service';
import { aiPlanRateLimiter } from '@/lib/security/rate-limiter';
import { createDefaultSchedule } from '@/services/routines/routine-manager';
import { AtmosphericMetrics, UserVulnerabilityProfile } from '@/domain/types';
import { AiPlanExplanation } from '@/domain/planning-types';

describe('Stage 3 — Gemini Settings Accuracy, Security & Deterministic Fallback', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.restoreAllMocks();
    aiPlanRateLimiter.reset();
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const sampleHourlyForecast = Array.from({ length: 24 }, (_, hour) => {
    const pm25 = hour >= 12 && hour <= 15 ? 40 : 180;
    const hh = String(hour).padStart(2, '0');
    return {
      time: `2026-11-28T${hh}:00`,
      validAtUtc: `2026-11-28T${hh}:00:00Z`,
      hour,
      pm25,
      pm25UgM3: pm25,
      usAqi: pm25 >= 150 ? 230 : 112,
      boundaryLayerHeight: hour >= 12 && hour <= 15 ? 1200 : 150,
      isForecast: true,
    };
  });

  const sampleMetrics: AtmosphericMetrics = {
    status: 'success',
    provenance: 'modeled_forecast',
    timestamp: '2026-11-28T06:00:00Z',
    retrievedAt: '2026-11-28T06:00:00Z',
    timezone: 'Asia/Kolkata',
    cityName: 'Delhi-NCR',
    latitude: 28.6139,
    longitude: 77.209,
    usAqi: 230,
    cpcbAqi: 346,
    pm25: 180,
    pm10: 260,
    boundaryLayerHeight: 150,
    isThermalInversionActive: true,
    isLive: true,
    isStale: false,
    freshness: 'fresh',
    hourlyForecast: sampleHourlyForecast,
    environmentalSources: [],
  };

  const sampleProfile: UserVulnerabilityProfile = {
    ageGroup: 'adult',
    hasAsthmaOrRespiratory: false,
    hasCardiovascularCondition: false,
    isPregnant: false,
    isOutdoorWorker: false,
  };

  const validSchedulePayload = {
    city: 'Delhi-NCR',
    coordinates: { lat: 28.6139, lng: 77.209 },
    schedule: createDefaultSchedule(),
    hourlyForecast: sampleHourlyForecast,
    generalizedSensitivity: 'standard' as const,
  };

  describe('Test Group A — Settings UI Accuracy & Location Privacy Controls', () => {
    it('explains server-managed GEMINI_API_KEY and deterministic fallback without any browser key input or fake save status', () => {
      const html = ReactDOMServer.renderToString(
        <SettingsModal isOpen={true} onClose={vi.fn()} />
      );

      // Required accessibility & structural controls
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain('aria-labelledby="settings-title"');
      expect(html).toContain('aria-label="Close settings"');
      expect(html).toContain('Reset Location &amp; Privacy State');

      // Accurate explanation of server-side Gemini & deterministic fallback
      expect(html).toContain('Gemini AI explanations');
      expect(html).toContain('GEMINI_API_KEY');
      expect(html).toContain('Visitors do not need to provide an API key');
      expect(html).toContain('deterministic');

      // No browser API-key input, Save workflow, or misleading connection badges
      expect(html).not.toContain('type="password"');
      expect(html).not.toContain('id="gemini-key"');
      expect(html).not.toContain('Google Gemini API Key');
      expect(html).not.toContain('Save Settings');
      expect(html).not.toContain('AIzaSy');
      expect(html).not.toContain('Gemini connected');
      expect(html).not.toContain('Gemini configured');
    });
  });

  describe('Test Group B — Frontend Key Removal & Truthful Attribution', () => {
    it('removes obsolete geminiApiKey and hasCustomKey state from page.tsx, TopNav.tsx, and ai-assistant-service.ts', () => {
      const pageSrc = fs.readFileSync(path.resolve(__dirname, '../../src/app/page.tsx'), 'utf-8');
      const topNavSrc = fs.readFileSync(path.resolve(__dirname, '../../src/components/TopNav.tsx'), 'utf-8');
      const assistantSrc = fs.readFileSync(path.resolve(__dirname, '../../src/services/ai-assistant-service.ts'), 'utf-8');
      const settingsSrc = fs.readFileSync(path.resolve(__dirname, '../../src/components/SettingsModal.tsx'), 'utf-8');

      expect(pageSrc).not.toContain('setGeminiApiKey');
      expect(pageSrc).not.toContain('hasCustomKey');
      expect(pageSrc).not.toMatch(/\bgeminiApiKey\b/);
      expect(topNavSrc).not.toContain('hasCustomKey');
      expect(topNavSrc).not.toContain('Gemini Active');
      expect(assistantSrc).not.toMatch(/\bgeminiApiKey\b/);
      expect(settingsSrc).not.toMatch(/\bgeminiApiKey\b/);
      expect(settingsSrc).not.toContain('onSaveKey');

      // No NEXT_PUBLIC_GEMINI_API_KEY exposure anywhere in src/
      expect(pageSrc).not.toContain('NEXT_PUBLIC_GEMINI_API_KEY');
      expect(settingsSrc).not.toContain('NEXT_PUBLIC_GEMINI_API_KEY');
    });

    it('TopNav renders stable "AI Engine" trigger without guessed Gemini active indicator', () => {
      const html = ReactDOMServer.renderToString(
        <TopNav
          onOpenSettings={vi.fn()}
          onOpenExplainer={vi.fn()}
          onOpenRwa={vi.fn()}
        />
      );
      expect(html).toContain('AI Engine');
      expect(html).not.toContain('Gemini Active');
    });

    it('prepareCurrentSourcePlanInput and generateAirQualityPlan operate without any browser API key and label deterministic fallback cleanly', async () => {
      const { planRequest } = prepareCurrentSourcePlanInput({
        city: 'Delhi-NCR',
        metrics: sampleMetrics,
        preference: { version: 1, mode: 'automatic' },
        profile: sampleProfile,
        roomSizeSqFt: 200,
        customRoutine: 'Morning Run',
      });

      expect('geminiApiKey' in planRequest).toBe(false);

      let sentBody = '';
      vi.stubGlobal('window', {});
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string, init?: RequestInit) => {
          sentBody = String(init?.body || '');
          throw new Error('Offline simulated');
        })
      );

      const fallbackPlan = await generateAirQualityPlan(planRequest);
      expect(sentBody).not.toContain('geminiApiKey');
      expect(fallbackPlan.isAiGenerated).toBe(false);
      expect(fallbackPlan.routineShifts.length).toBeGreaterThanOrEqual(3);
    });

    it('RoutineBuilder labels AI-assisted vs deterministic fallback summaries strictly from actual response metadata', () => {
      const explanationBase: AiPlanExplanation = {
        summary: 'Morning PM2.5 concentrations are elevated.',
        narrative: 'Afternoon dispersion provides cleaner air for outdoor activity.',
        actionableRecommendations: ['Shift outdoor workout to afternoon window.'],
        healthContext: 'Standard sensitivity tier applies.',
        modelAttribution: 'Gemini 2.5 Flash (Verified Server-Side)',
        generatedAt: '2026-11-28T06:00:00Z',
        isDeterministicVerified: true,
      };

      const aiHtml = ReactDOMServer.renderToString(
        <RoutineBuilder
          currentPm25={180}
          aiExplanation={explanationBase}
          explanationSource="llm_generated"
        />
      );
      expect(aiHtml).toContain('AI-Assisted');
      expect(aiHtml).not.toContain('Deterministic Fallback Active');

      const fallbackHtml = ReactDOMServer.renderToString(
        <RoutineBuilder
          currentPm25={180}
          aiExplanation={{
            ...explanationBase,
            modelAttribution: 'Deterministic Rule-Based Engine (Server-Side)',
          }}
          explanationSource="deterministic_fallback"
        />
      );
      expect(fallbackHtml).toContain('Deterministic Fallback');
      expect(fallbackHtml).not.toContain('AI-Assisted');
    });
  });

  describe('Test Group C — Server Credential Security Regression', () => {
    it('ignores malicious client-supplied geminiApiKey even when server GEMINI_API_KEY is configured, never leaks or logs keys', async () => {
      process.env.GEMINI_API_KEY = 'SERVER_ONLY_GEMINI_SECRET_999';
      let capturedUrl = '';
      let capturedHeaderKey = '';
      const consoleLogSpy = vi.spyOn(console, 'log');
      const consoleWarnSpy = vi.spyOn(console, 'warn');

      vi.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
        capturedUrl = String(url);
        const headers = (init?.headers || {}) as Record<string, string>;
        capturedHeaderKey = headers['x-goog-api-key'] || '';
        return {
          ok: true,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        summary: 'Air quality is cleaner in early afternoon.',
                        narrative: 'Boundary layer mixing improves particulate dispersion.',
                        actionableRecommendations: ['Use HEPA filtration indoors.'],
                        healthContext: 'Follow local advisories.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        } as unknown as Response;
      });

      const req = new NextRequest('http://localhost:3000/api/ai/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...validSchedulePayload,
          geminiApiKey: 'ATTACKER_BROWSER_KEY_INJECTION',
        }),
      });

      const res = await planRoute(req);
      expect(res.status).toBe(200);
      const data = await res.json();

      expect(capturedHeaderKey).toBe('SERVER_ONLY_GEMINI_SECRET_999');
      expect(capturedHeaderKey).not.toContain('ATTACKER_BROWSER_KEY_INJECTION');
      expect(capturedUrl).not.toContain('ATTACKER_BROWSER_KEY_INJECTION');
      expect(capturedUrl).not.toContain('SERVER_ONLY_GEMINI_SECRET_999');
      expect(JSON.stringify(data)).not.toContain('SERVER_ONLY_GEMINI_SECRET_999');
      expect(JSON.stringify(data)).not.toContain('ATTACKER_BROWSER_KEY_INJECTION');
      expect(JSON.stringify(consoleLogSpy.mock.calls)).not.toContain('SERVER_ONLY_GEMINI_SECRET_999');
      expect(JSON.stringify(consoleWarnSpy.mock.calls)).not.toContain('SERVER_ONLY_GEMINI_SECRET_999');
    });
  });

  describe('Test Group D — Deterministic Fallback Across All 6 Controlled Scenarios', () => {
    async function invokePlanRoute() {
      const req = new NextRequest('http://localhost:3000/api/ai/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSchedulePayload),
      });
      const res = await planRoute(req);
      expect(res.status).toBe(200);
      return res.json();
    }

    it('1) absent GEMINI_API_KEY -> deterministic fallback without calling Gemini', async () => {
      const fetchSpy = vi.spyOn(global, 'fetch');
      const data = await invokePlanRoute();

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(data.isAiGenerated).toBe(false);
      expect(data.explanationSource).toBe('deterministic_fallback');
      expect(data.structuredExplanation.explanationSource).toBe('deterministic_fallback');
      expect(data.aiExplanation.modelAttribution).toContain('Deterministic Rule-Based Engine');
      expect(data.deterministicPlan.baselineExposureUg).toBeGreaterThan(0);
    });

    it('2) Gemini API HTTP 503 rejection -> deterministic fallback preserving numbers', async () => {
      const baseline = await invokePlanRoute();
      process.env.GEMINI_API_KEY = 'SERVER_TEST_KEY';
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ error: { message: 'Service unavailable' } }),
      } as unknown as Response);

      const data = await invokePlanRoute();
      expect(data.isAiGenerated).toBe(false);
      expect(data.explanationSource).toBe('deterministic_fallback');
      expect(data.deterministicPlan.baselineExposureUg).toBe(baseline.deterministicPlan.baselineExposureUg);
      expect(data.deterministicPlan.optimizedExposureUg).toBe(baseline.deterministicPlan.optimizedExposureUg);
      expect(data.deterministicPlan.absoluteSavingsUg).toBe(baseline.deterministicPlan.absoluteSavingsUg);
    });

    it('3) Gemini HTTP 429 rate limit -> deterministic fallback preserving numbers', async () => {
      const baseline = await invokePlanRoute();
      process.env.GEMINI_API_KEY = 'SERVER_TEST_KEY';
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({ error: { message: 'Quota exceeded' } }),
      } as unknown as Response);

      const data = await invokePlanRoute();
      expect(data.isAiGenerated).toBe(false);
      expect(data.explanationSource).toBe('deterministic_fallback');
      expect(data.deterministicPlan.baselineExposureUg).toBe(baseline.deterministicPlan.baselineExposureUg);
      expect(data.deterministicPlan.optimizedExposureUg).toBe(baseline.deterministicPlan.optimizedExposureUg);
    });

    it('4) Gemini request timeout (AbortError) -> deterministic fallback preserving numbers', async () => {
      const baseline = await invokePlanRoute();
      process.env.GEMINI_API_KEY = 'SERVER_TEST_KEY';
      vi.spyOn(global, 'fetch').mockImplementationOnce(async () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      });

      const data = await invokePlanRoute();
      expect(data.isAiGenerated).toBe(false);
      expect(data.explanationSource).toBe('deterministic_fallback');
      expect(data.deterministicPlan.baselineExposureUg).toBe(baseline.deterministicPlan.baselineExposureUg);
    });

    it('5) Gemini malformed / unusable JSON response -> deterministic fallback', async () => {
      const baseline = await invokePlanRoute();
      process.env.GEMINI_API_KEY = 'SERVER_TEST_KEY';
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: '{not-valid-json' }],
              },
            },
          ],
        }),
      } as unknown as Response);

      const data = await invokePlanRoute();
      expect(data.isAiGenerated).toBe(false);
      expect(data.explanationSource).toBe('deterministic_fallback');
      expect(data.deterministicPlan.baselineExposureUg).toBe(baseline.deterministicPlan.baselineExposureUg);
    });

    it('6) valid Gemini response -> sets llm_generated attribution without altering any numerical calculations', async () => {
      const baseline = await invokePlanRoute();
      process.env.GEMINI_API_KEY = 'SERVER_TEST_KEY';
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: 'Convective afternoon dispersion improves ambient clarity compared with morning inversion.',
                      narrative: 'Scheduling vigorous exercise into midday reduces particulate dosage during stagnant morning hours.',
                      actionableRecommendations: ['Prioritize indoor air filtration during early morning peaks.'],
                      healthContext: 'Standard preventive measures apply.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      } as unknown as Response);

      const data = await invokePlanRoute();
      expect(data.isAiGenerated).toBe(true);
      expect(data.explanationSource).toBe('llm_generated');
      expect(data.structuredExplanation.explanationSource).toBe('hybrid_summary_llm');
      expect(data.aiExplanation.modelAttribution).toContain('Gemini 2.5 Flash');
      expect(data.deterministicPlan.baselineExposureUg).toBe(baseline.deterministicPlan.baselineExposureUg);
      expect(data.deterministicPlan.optimizedExposureUg).toBe(baseline.deterministicPlan.optimizedExposureUg);
      expect(data.deterministicPlan.absoluteSavingsUg).toBe(baseline.deterministicPlan.absoluteSavingsUg);
      expect(data.deterministicPlan.percentageSavings).toBe(baseline.deterministicPlan.percentageSavings);
    });
  });
});
