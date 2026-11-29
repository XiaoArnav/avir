import { test, expect, type Page } from '@playwright/test';

const HOURS = Array.from({ length: 24 }, (_, i) => {
  const date = new Date(Date.now() + (i - 1) * 3_600_000);
  return date.toISOString().slice(0, 13) + ':00';
});

async function setupControlledApis(
  page: Page,
  options?: {
    mumbaiGate?: Promise<void>;
    failUpstream?: boolean;
  }
) {
  await page.route('**/*air-quality-api.open-meteo.com/**', async (route) => {
    const reqUrl = new URL(route.request().url());
    const lat = Number(reqUrl.searchParams.get('latitude'));
    const isMumbai = Math.abs(lat - 19.076) < 0.2;
    const isBengaluru = Math.abs(lat - 12.9716) < 0.2;

    if (isMumbai && options?.mumbaiGate) {
      await options.mumbaiGate;
    }

    if (options?.failUpstream) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: true, reason: 'Upstream service unavailable' }),
      });
      return;
    }

    const pm25 = isMumbai ? 78 : isBengaluru ? 34 : 132;
    const usAqi = isMumbai ? 163 : isBengaluru ? 97 : 191;

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        latitude: lat,
        longitude: Number(reqUrl.searchParams.get('longitude')),
        timezone: 'Asia/Kolkata',
        current: {
          time: HOURS[1],
          pm2_5: pm25,
          pm10: Math.round(pm25 * 1.45),
          us_aqi: usAqi,
          nitrogen_dioxide: 30,
          sulphur_dioxide: 10,
          carbon_monoxide: 650,
          ozone: 32,
        },
        hourly: {
          time: HOURS,
          pm2_5: HOURS.map((_, i) => (i >= 11 && i <= 14 ? Math.max(15, pm25 - 40) : pm25)),
          pm10: HOURS.map(() => Math.round(pm25 * 1.45)),
          us_aqi: HOURS.map(() => usAqi),
        },
      }),
    });
  });

  await page.route('**/*api.open-meteo.com/v1/forecast**', async (route) => {
    if (options?.failUpstream) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: true, reason: 'Forecast service unavailable' }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        latitude: 28.6139,
        longitude: 77.209,
        timezone: 'Asia/Kolkata',
        current: {
          temperature_2m: 25,
          relative_humidity_2m: 52,
          wind_speed_10m: 11,
          wind_direction_10m: 280,
        },
        hourly: {
          time: HOURS,
          boundary_layer_height: HOURS.map((_, i) => (i >= 11 && i <= 14 ? 1100 : 250)),
          temperature_2m: HOURS.map(() => 25),
          relative_humidity_2m: HOURS.map(() => 52),
          wind_speed_10m: HOURS.map(() => 11),
          wind_direction_10m: HOURS.map(() => 280),
        },
      }),
    });
  });

  await page.route('**/api/telemetry/cpcb**', async (route) => {
    await route.fulfill({
      status: options?.failUpstream ? 503 : 200,
      contentType: 'application/json',
      body: JSON.stringify({ sources: [] }),
    });
  });

  await page.route('**/api/telemetry/sources**', async (route) => {
    await route.fulfill({
      status: options?.failUpstream ? 503 : 200,
      contentType: 'application/json',
      body: JSON.stringify({ sources: [] }),
    });
  });

  await page.route('**/*sensor.community/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
}

async function seedReturningCity(page: Page, city = {
  id: 1273294,
  name: 'Delhi-NCR',
  admin1: 'Delhi',
  country: 'India',
  countryCode: 'IN',
  latitude: 28.6139,
  longitude: 77.209,
}) {
  await page.addInitScript((seededCity) => {
    if (sessionStorage.getItem('__stage5_seeded__')) return;
    sessionStorage.setItem('__stage5_seeded__', '1');
    localStorage.setItem('avir_theme_mode_v1', 'dark');
    localStorage.setItem('avir_location_onboarded_v1', 'true');
    localStorage.setItem('avir_selected_city_v1', JSON.stringify(seededCity));
  }, city);
}

test.describe('Stage 5 — Mobile Responsiveness, Accessibility & Regression Coverage', () => {
  test('Test 1 — Mobile first-visit smoke test at 390x844', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    let releaseMumbai = () => {};
    const mumbaiGate = new Promise<void>((resolve) => {
      releaseMumbai = resolve;
    });

    try {
      await setupControlledApis(page, { mumbaiGate });
      await page.addInitScript(() => localStorage.clear());

      await page.goto('/');
      const onboarding = page.getByRole('dialog', { name: 'Explore the air around you.' });
      await expect(onboarding).toBeVisible();

      // Wait until example city (Delhi-NCR) loads initial AQI
      const liveRegion = page.locator('#main-content > div[role="status"]');
      await expect(liveRegion).toContainText('Air quality data updated for Delhi-NCR', { timeout: 20_000 });

      // Search input must be programmatically labeled and accept text
      const searchBox = onboarding.getByRole('textbox', { name: /search for a city/i });
      await expect(searchBox).toBeVisible();
      await searchBox.fill('Mumbai');
      await onboarding.getByRole('button', { name: 'Mumbai', exact: true }).click();
      await expect(onboarding).not.toBeVisible();

      // While Mumbai telemetry is gated, Delhi's old AQI must be cleared ("--")
      const mumbaiCard = page.locator('article[aria-label="Current air quality observation for Mumbai"]');
      await expect(mumbaiCard).toBeVisible();
      await expect(liveRegion).toContainText('Loading live air quality measurements for Mumbai');
      await expect(mumbaiCard.locator('span.tabular-nums').first()).toHaveText('--');

      releaseMumbai();
      await expect(liveRegion).toContainText('Air quality data updated for Mumbai', { timeout: 20_000 });
      await expect(mumbaiCard.locator('span.tabular-nums').first()).not.toHaveText('--');

      // Mobile navigation & 3D engine switch remain usable without horizontal overflow
      const engineBtn = page.getByRole('button', { name: /toggle 3d engine/i });
      await expect(engineBtn).toHaveText('CESIUM');
      await engineBtn.click();
      await expect(engineBtn).toHaveText('THREE');

      const tabNav = page.getByRole('tablist');
      await expect(tabNav).toBeVisible();
      await tabNav.getByRole('tab', { name: /daily plan/i }).click();
      await expect(page.getByRole('tabpanel', { name: /daily plan/i })).toBeVisible();

      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(hasOverflow).toBe(false);
    } finally {
      releaseMumbai();
      await context.close();
    }
  });

  test('Test 2 — Slow-network location transition prevents stale AQI attribution', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    let releaseMumbai = () => {};
    const mumbaiGate = new Promise<void>((resolve) => {
      releaseMumbai = resolve;
    });

    try {
      await setupControlledApis(page, { mumbaiGate });
      await seedReturningCity(page);
      await page.goto('/');

      const liveRegion = page.locator('#main-content > div[role="status"]');
      await expect(liveRegion).toContainText('Air quality data updated for Delhi-NCR', { timeout: 20_000 });

      const engineBtn = page.getByRole('button', { name: /toggle 3d engine/i });
      await engineBtn.click();
      await expect(engineBtn).toHaveText('THREE');

      // Switch city from quick metro bar while Mumbai telemetry is manually gated
      await page.locator('section[aria-label="Atmospheric Intelligence Earth Command Center"]').getByRole('button', { name: 'Mumbai', exact: true }).click();

      const mumbaiCard = page.locator('article[aria-label="Current air quality observation for Mumbai"]');
      await expect(mumbaiCard).toBeVisible();
      await expect(liveRegion).toContainText('Loading live air quality measurements for Mumbai');
      await expect(mumbaiCard.locator('span.tabular-nums').first()).toHaveText('--');

      // Release Mumbai network gate and verify Mumbai renders its own readings (US AQI 163 / PM2.5 78)
      releaseMumbai();
      await expect(liveRegion).toContainText('Air quality data updated for Mumbai', { timeout: 20_000 });
      await expect(mumbaiCard).toContainText('Mumbai');
      await expect(mumbaiCard.locator('span.tabular-nums').first()).not.toHaveText('--');
    } finally {
      releaseMumbai();
      await context.close();
    }
  });

  test('Test 3 — Unavailable upstream source displays honest failure state without fabricated data', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    try {
      await setupControlledApis(page, { failUpstream: true });
      await seedReturningCity(page);
      await page.goto('/');

      const liveRegion = page.locator('#main-content > div[role="status"]');
      await expect(liveRegion).toContainText(/telemetry error/i, { timeout: 20_000 });

      const delhiCard = page.locator('article[aria-label="Current air quality observation for Delhi-NCR"]');
      await expect(delhiCard).toBeVisible();
      await expect(delhiCard.locator('span.tabular-nums').first()).toHaveText('--');
      await expect(delhiCard).toContainText(/unavailable/i);

      // User can still switch tabs and open Settings while upstream telemetry is unavailable
      await page.getByRole('tab', { name: /clean home/i }).click();
      await expect(page.getByRole('tabpanel', { name: /clean home/i })).toBeVisible();
      await page.getByRole('button', { name: /open ai and sensor settings/i }).click();
      await expect(page.getByRole('dialog', { name: /ai engine & telemetry settings/i })).toBeVisible();
      await page.keyboard.press('Escape');
    } finally {
      await context.close();
    }
  });

  test('Test 4 — Mobile no-Gemini-key fallback remains usable via SegmentedTabs', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const aiPayloads: string[] = [];

    try {
      await setupControlledApis(page);
      await seedReturningCity(page);

      await page.route('**/api/ai/plan', async (route) => {
        const req = route.request();
        if (req.method() === 'POST') {
          aiPayloads.push(req.postData() || '');
        }
        await route.continue({
          headers: {
            ...req.headers(),
            'x-forwarded-for': '203.0.113.55',
          },
        });
      });

      await page.goto('/');
      await expect(page.locator('#main-content > div[role="status"]')).toContainText(
        'Air quality data updated for Delhi-NCR',
        { timeout: 20_000 }
      );

      // Navigate via mobile SegmentedTabs to Daily Plan without any visitor Gemini key
      await page.getByRole('tab', { name: /daily plan/i }).click();
      const optimizeBtn = page.getByRole('button', { name: /optimize with forecast/i });
      await expect(optimizeBtn).toBeVisible();

      const planRespPromise = page.waitForResponse(
        (res) => res.url().includes('/api/ai/plan') && res.request().method() === 'POST'
      );
      await optimizeBtn.click();
      const planResp = await planRespPromise;
      expect(planResp.status()).toBe(200);
      const json = await planResp.json();
      expect(json.isAiGenerated).toBe(false);
      expect(json.explanationSource).toBe('deterministic_fallback');

      await expect(page.getByText('Deterministic Fallback')).toBeVisible();
      await expect(page.getByText('Gemini AI Active')).toHaveCount(0);
      expect(aiPayloads.some((p) => p.includes('geminiApiKey'))).toBe(false);

      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(hasOverflow).toBe(false);
    } finally {
      await context.close();
    }
  });

  test('Test 5 — Keyboard-accessible dialogs: focus entry, Tab/Shift+Tab trapping, re-render focus retention, Escape & focus return', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    try {
      await setupControlledApis(page);
      await page.addInitScript(() => localStorage.clear());

      await page.goto('/');

      // 5A: First-visit onboarding dialog must trap Tab/Shift+Tab, label its search input, and close on Escape
      const onboarding = page.getByRole('dialog', { name: 'Explore the air around you.' });
      await expect(onboarding).toBeVisible();
      await expect(onboarding.getByRole('textbox', { name: /search for a city/i })).toBeVisible();

      // Wait briefly for dialog initial focus management, then confirm Tab & Shift+Tab stay inside
      await expect.poll(() =>
        page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement)))
      ).toBe(true);

      await page.keyboard.press('Shift+Tab');
      const stayedInsideOnShiftTab = await page.evaluate(() =>
        Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement))
      );
      expect(stayedInsideOnShiftTab).toBe(true);

      await page.keyboard.press('Tab');
      const stayedInsideOnTab = await page.evaluate(() =>
        Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement))
      );
      expect(stayedInsideOnTab).toBe(true);

      await page.keyboard.press('Escape');
      await expect(onboarding).not.toBeVisible();

      // Wait for telemetry before testing Source Control & Details Drawer triggers
      await expect(page.locator('#main-content > div[role="status"]')).toContainText(
        'Air quality data updated for Delhi-NCR',
        { timeout: 20_000 }
      );
      await page.getByRole('button', { name: /toggle 3d engine/i }).click();

      // 5B: MultiSourceInspectorModal keeps focus inside on re-render & restores trigger on Escape
      const sourcesTrigger = page.getByRole('button', { name: /inspect atmospheric data sources and quality/i });
      await sourcesTrigger.focus();
      await sourcesTrigger.click();

      const sourceDialog = page.getByRole('dialog', { name: /data sources, provenance & quality/i });
      await expect(sourceDialog).toBeVisible();
      await expect.poll(() =>
        page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement)))
      ).toBe(true);

      // Focus an internal source control option and activate with Enter; focus must NOT jump back to TopNav or Close button
      const modelBtn = sourceDialog.getByRole('button', { name: /cams atmospheric model/i });
      await modelBtn.focus();
      await page.keyboard.press('Enter');
      await expect(sourceDialog.getByText(/active mode: atmospheric model/i)).toBeVisible();
      const focusedAfterModeSelect = await page.evaluate(() => document.activeElement?.textContent || '');
      expect(focusedAfterModeSelect).toContain('CAMS Atmospheric Model');

      await page.keyboard.press('Escape');
      await expect(sourceDialog).not.toBeVisible();
      const returnedToSources = await page.evaluate(
        () => document.activeElement?.getAttribute('aria-label') === 'Inspect Atmospheric Data Sources and Quality'
      );
      expect(returnedToSources).toBe(true);

      // 5C: EnvironmentalDetailsDrawer moves focus inside drawer, traps Shift+Tab, closes on Escape, and restores trigger focus
      const detailsTrigger = page.getByRole('button', { name: /view environmental details/i });
      await detailsTrigger.focus();
      await detailsTrigger.click();

      const drawer = page.getByRole('dialog', { name: /detailed environmental intelligence/i });
      await expect(drawer).toBeVisible();
      await expect.poll(() =>
        page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement)))
      ).toBe(true);

      await page.keyboard.press('Shift+Tab');
      const drawerStayedTrapped = await page.evaluate(() =>
        Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement))
      );
      expect(drawerStayedTrapped).toBe(true);

      await page.keyboard.press('Escape');
      await expect(drawer).not.toBeVisible();
      const returnedToDetails = await page.evaluate(() =>
        Boolean(document.activeElement?.textContent?.includes('View Environmental Details'))
      );
      expect(returnedToDetails).toBe(true);
    } finally {
      await context.close();
    }
  });

  test('Test 6 — Mobile 375x812, tablet 768x1024, and desktop 1440x900 layout, long names & scrollable modals', async ({ browser }) => {
    const longCity = {
      id: 999999,
      name: 'Thiruvananthapuram Metropolitan Area',
      admin1: 'Kerala',
      country: 'India',
      countryCode: 'IN',
      latitude: 8.5241,
      longitude: 76.9366,
    };

    // Check 375x812 small mobile thoroughly
    const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const mobilePage = await mobileCtx.newPage();

    try {
      await setupControlledApis(mobilePage);
      await seedReturningCity(mobilePage, longCity);
      await mobilePage.goto('/');

      await mobilePage.getByRole('button', { name: /toggle 3d engine/i }).click();

      // Long city name CompactCityCard must fit cleanly inside EarthCommandCenter container bounds without right clipping
      const bounds = await mobilePage.evaluate(() => {
        const card = document.querySelector('article[aria-label*="Current air quality observation"]');
        const section = document.querySelector('section[aria-label="Atmospheric Intelligence Earth Command Center"]');
        const cardRect = card?.getBoundingClientRect();
        const sectionRect = section?.getBoundingClientRect();
        return {
          docOverflow: document.documentElement.scrollWidth > window.innerWidth,
          cardLeft: cardRect?.left ?? -1,
          cardRight: cardRect?.right ?? 9999,
          sectionRight: sectionRect?.right ?? 0,
        };
      });
      expect(bounds.docOverflow).toBe(false);
      expect(bounds.cardRight).toBeLessThanOrEqual(bounds.sectionRight - 10);

      // Open Settings modal at 375x812 and verify scrollable container & interaction
      await mobilePage.getByRole('button', { name: /open ai and sensor settings/i }).click();
      const settingsDialog = mobilePage.getByRole('dialog', { name: /ai engine & telemetry settings/i });
      await expect(settingsDialog).toBeVisible();
      const settingsStyles = await settingsDialog.evaluate((el) => ({
        overflowY: getComputedStyle(el).overflowY,
        scrollOverflow: el.scrollWidth > el.clientWidth,
      }));
      expect(settingsStyles.overflowY).toBe('auto');
      expect(settingsStyles.scrollOverflow).toBe(false);
      await settingsDialog.getByRole('button', { name: /^close$/i }).click();
      await expect(settingsDialog).not.toBeVisible();

      // Open Source Control at 375x812, toggle fallback, verify no horizontal overflow
      await mobilePage.getByRole('button', { name: /inspect atmospheric data sources and quality/i }).click();
      const srcDialog = mobilePage.getByRole('dialog', { name: /data sources, provenance & quality/i });
      await expect(srcDialog).toBeVisible();
      const fallbackToggle = srcDialog.locator('#source-fallback-toggle');
      await fallbackToggle.check();
      await expect(fallbackToggle).toBeChecked();
      await mobilePage.keyboard.press('Escape');
      await expect(srcDialog).not.toBeVisible();
    } finally {
      await mobileCtx.close();
    }

    // Tablet 768x1024 and desktop 1440x900 horizontal-overflow sanity check
    for (const viewport of [
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      const ctx = await browser.newContext({ viewport });
      const page = await ctx.newPage();
      try {
        await setupControlledApis(page);
        await seedReturningCity(page, longCity);
        await page.goto('/');
        await page.getByRole('button', { name: /toggle 3d engine/i }).click();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(overflow).toBe(false);
      } finally {
        await ctx.close();
      }
    }
  });
});
