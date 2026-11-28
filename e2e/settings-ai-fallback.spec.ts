import { test, expect } from '@playwright/test';

test.describe('Stage 3 — Settings Modal Accuracy, Security & AI Fallback E2E', () => {
  test.beforeEach(async ({ page }) => {
    const times = Array.from({ length: 24 }, (_, i) => {
      const d = new Date(Date.now() + (i - 1) * 3600 * 1000);
      return d.toISOString().slice(0, 13) + ':00';
    });
    const pm25s = times.map((_, i) => (i >= 11 && i <= 14 ? 40 : 140));

    await page.route('**/*air-quality-api.open-meteo.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          latitude: 28.6139,
          longitude: 77.2090,
          timezone: 'Asia/Kolkata',
          current: {
            time: times[1],
            pm2_5: 140,
            pm10: 210,
            us_aqi: 195,
            nitrogen_dioxide: 40,
            sulphur_dioxide: 12,
            carbon_monoxide: 800,
            ozone: 35,
          },
          hourly: {
            time: times,
            pm2_5: pm25s,
            pm10: pm25s.map((v) => Math.round(v * 1.4)),
            us_aqi: pm25s.map((v) => Math.min(300, v * 2)),
          },
        }),
      });
    });

    await page.route('**/*api.open-meteo.com/v1/forecast**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          latitude: 28.6139,
          longitude: 77.2090,
          timezone: 'Asia/Kolkata',
          current: {
            temperature_2m: 24,
            relative_humidity_2m: 50,
            wind_speed_10m: 8,
            wind_direction_10m: 290,
          },
          hourly: {
            time: times,
            boundary_layer_height: times.map((_, i) => (i >= 11 && i <= 14 ? 1200 : 200)),
            temperature_2m: times.map(() => 24),
            relative_humidity_2m: times.map(() => 50),
            wind_speed_10m: times.map(() => 8),
            wind_direction_10m: times.map(() => 290),
          },
        }),
      });
    });

    await page.route('**/api/telemetry/cpcb**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sources: [] }) });
    });

    await page.route('**/api/telemetry/sources**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sources: [] }) });
    });

    await page.route('**/*sensor.community/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.addInitScript(() => {
      if (sessionStorage.getItem('__stage3_e2e_seeded__')) return;
      sessionStorage.setItem('__stage3_e2e_seeded__', '1');
      localStorage.setItem('avir_theme_mode_v1', 'dark');
      localStorage.setItem('avir_location_onboarded_v1', 'true');
      localStorage.setItem(
        'avir_selected_city_v1',
        JSON.stringify({
          id: 1,
          name: 'Delhi-NCR',
          admin1: 'Delhi',
          country: 'India',
          countryCode: 'IN',
          latitude: 28.6139,
          longitude: 77.2090,
        })
      );
    });
  });

  test('1. Settings modal shows server-managed Gemini policy, zero API-key inputs, accessible reset control, and Escape close', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Switch Cesium -> Three.js for lightweight headless rendering
    const engineButton = page.getByRole('button', { name: /toggle 3d engine/i });
    await expect(engineButton).toHaveText('CESIUM');
    await engineButton.click();

    // Open Settings via TopNav trigger ("AI Engine")
    const settingsBtn = page.getByRole('button', { name: /open ai and sensor settings/i });
    await expect(settingsBtn).toContainText('AI Engine');
    await expect(settingsBtn).not.toContainText('Gemini Active');
    await settingsBtn.click();

    const dialog = page.getByRole('dialog', { name: /ai engine & telemetry settings/i });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('GEMINI_API_KEY');
    await expect(dialog).toContainText('deterministic');
    await expect(dialog).toContainText('Visitors do not need to provide an API key');

    // Ensure no browser API-key input or fake save workflow exists
    await expect(dialog.locator('input[type="password"]')).toHaveCount(0);
    await expect(dialog.locator('#gemini-key')).toHaveCount(0);
    await expect(dialog).not.toContainText('Google Gemini API Key');
    await expect(dialog.getByRole('button', { name: /save settings/i })).toHaveCount(0);

    // Location & privacy reset button remains present and enabled
    const resetBtn = dialog.getByRole('button', { name: /reset location & privacy state/i });
    await expect(resetBtn).toBeVisible();
    await expect(resetBtn).toBeEnabled();

    // Verify localStorage does not contain any Gemini API keys
    const storageKeys = await page.evaluate(() => Object.keys(localStorage));
    expect(storageKeys.some((k) => k.toLowerCase().includes('gemini'))).toBe(false);

    // Close via Escape
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();

    // Reopen and close via Close button
    await settingsBtn.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /^close$/i }).click();
    await expect(dialog).not.toBeVisible();
  });

  test('2. Planner optimization displays truthful deterministic fallback and sends zero client Gemini keys', async ({ page }) => {
    const planRequestPayloads: string[] = [];
    // Isolate this E2E test from other parallel specs sharing the localhost anonymous-client rate-limiter bucket
    await page.route('**/api/ai/plan', async (route) => {
      const req = route.request();
      if (req.method() === 'POST') {
        planRequestPayloads.push(req.postData() || '');
      }
      await route.continue({
        headers: {
          ...req.headers(),
          'x-forwarded-for': '203.0.113.53',
        },
      });
    });

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const engineButton = page.getByRole('button', { name: /toggle 3d engine/i });
    await expect(engineButton).toHaveText('CESIUM');
    await engineButton.click();

    // Wait for initial city telemetry & navigate to Daily Plan tab
    await expect(page.locator('#main-content > div[role="status"]')).toContainText(
      'Air quality data updated for Delhi-NCR',
      { timeout: 15_000 }
    );
    await page.getByRole('tab', { name: /daily plan/i }).click();

    const optimizeBtn = page.getByRole('button', { name: /optimize with forecast/i });
    await expect(optimizeBtn).toBeVisible();
    await optimizeBtn.click();

    await expect(page.getByText(/Deterministic Fallback/i)).toBeVisible({ timeout: 10_000 });
    expect(planRequestPayloads.length).toBeGreaterThanOrEqual(1);
    for (const payload of planRequestPayloads) {
      expect(payload).not.toContain('geminiApiKey');
    }
  });

  test('3. Clicking Reset Location & Privacy State clears location keys, reloads to onboarding, and preserves unrelated settings', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('__stage3_e2e_reset_extra_seeded__')) return;
      sessionStorage.setItem('__stage3_e2e_reset_extra_seeded__', '1');
      localStorage.setItem('avir_source_preference_v1', JSON.stringify({ version: 1, mode: 'atmospheric_model' }));
      localStorage.setItem('avir_theme_mode_v1', 'light');
    });

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const engineButton = page.getByRole('button', { name: /toggle 3d engine/i });
    await expect(engineButton).toHaveText('CESIUM');
    await engineButton.click();

    // Confirm location preferences and unrelated settings are initially stored
    const initialStorage = await page.evaluate(() => ({
      selectedCity: localStorage.getItem('avir_selected_city_v1'),
      onboarded: localStorage.getItem('avir_location_onboarded_v1'),
      sourcePref: localStorage.getItem('avir_source_preference_v1'),
      theme: localStorage.getItem('avir_theme_mode_v1'),
    }));
    expect(initialStorage.selectedCity).toContain('Delhi-NCR');
    expect(initialStorage.onboarded).toBe('true');
    expect(initialStorage.sourcePref).toContain('atmospheric_model');
    expect(initialStorage.theme).toBe('light');

    // Open Settings modal and trigger Reset Location & Privacy State
    await page.getByRole('button', { name: /open ai and sensor settings/i }).click();
    const dialog = page.getByRole('dialog', { name: /ai engine & telemetry settings/i });
    await expect(dialog).toBeVisible();

    const resetBtn = dialog.getByRole('button', { name: /reset location & privacy state/i });
    await expect(resetBtn).toBeVisible();

    page.once('dialog', async (alertDialog) => {
      expect(alertDialog.message()).toContain('Location preferences cleared');
      await alertDialog.accept();
    });

    const reloadPromise = page.waitForEvent('load');
    await resetBtn.click();
    await reloadPromise;

    // Wait for First-Visit Onboarding modal to reappear after reload
    const onboardingDialog = page.getByRole('dialog', { name: 'Explore the air around you.' });
    await expect(onboardingDialog).toBeVisible({ timeout: 10_000 });

    // Confirm only location/onboarding keys were removed while unrelated settings remain intact
    const postResetStorage = await page.evaluate(() => ({
      selectedCity: localStorage.getItem('avir_selected_city_v1'),
      onboarded: localStorage.getItem('avir_location_onboarded_v1'),
      sourcePref: localStorage.getItem('avir_source_preference_v1'),
      theme: localStorage.getItem('avir_theme_mode_v1'),
    }));
    expect(postResetStorage.selectedCity).toBeNull();
    expect(postResetStorage.onboarded).toBeNull();
    expect(postResetStorage.sourcePref).toContain('atmospheric_model');
    expect(postResetStorage.theme).toBe('light');
  });
});
