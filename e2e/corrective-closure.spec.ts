import { test, expect, type Page } from '@playwright/test';

async function installTelemetryFixtures(
  page: Page,
  options?: {
    onAirQualityUrl?: (url: string) => void;
    includeGroundStation?: boolean;
  }
) {
  const recentIso = new Date(Date.now() - 5 * 60_000).toISOString();
  const futureTimes = Array.from({ length: 24 }, (_, i) => {
    const d = new Date(Date.now() + (i - 1) * 3_600_000);
    return d.toISOString().slice(0, 13) + ':00';
  });
  const hourlyPm25 = futureTimes.map((_, i) => (i >= 11 && i <= 14 ? 32 : 135));

  await page.route('**/*air-quality-api.open-meteo.com/**', async (route) => {
    const rawUrl = route.request().url();
    options?.onAirQualityUrl?.(rawUrl);
    const parsedUrl = new URL(rawUrl);
    const latitude = Number(parsedUrl.searchParams.get('latitude') ?? 28.6139);
    const longitude = Number(parsedUrl.searchParams.get('longitude') ?? 77.209);
    const isTokyo = latitude > 34 && latitude < 37;

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        latitude,
        longitude,
        timezone: isTokyo ? 'Asia/Tokyo' : 'Asia/Kolkata',
        current: {
          time: futureTimes[1],
          pm2_5: isTokyo ? 12.0 : 120.0,
          pm10: isTokyo ? 22.0 : 180.0,
          us_aqi: isTokyo ? 51 : 184,
          nitrogen_dioxide: isTokyo ? 18 : 38,
          sulphur_dioxide: isTokyo ? 4 : 12,
          carbon_monoxide: isTokyo ? 310 : 850,
          ozone: isTokyo ? 48 : 36,
        },
        hourly: {
          time: futureTimes,
          pm2_5: isTokyo ? futureTimes.map(() => 12.0) : hourlyPm25,
          pm10: hourlyPm25.map((v) => Math.round(v * 1.4)),
          us_aqi: hourlyPm25.map((v) => Math.min(300, Math.round(v * 1.5))),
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
        longitude: 77.209,
        timezone: 'Asia/Kolkata',
        current: {
          temperature_2m: 25,
          relative_humidity_2m: 48,
          wind_speed_10m: 10,
          wind_direction_10m: 290,
        },
        hourly: {
          time: futureTimes,
          boundary_layer_height: futureTimes.map((_, i) => (i >= 11 && i <= 14 ? 1200 : 240)),
          temperature_2m: futureTimes.map(() => 25),
          relative_humidity_2m: futureTimes.map(() => 48),
          wind_speed_10m: futureTimes.map(() => 10),
          wind_direction_10m: futureTimes.map(() => 290),
        },
      }),
    });
  });

  await page.route('**/*sensor.community/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.route('**/api/telemetry/cpcb**', async (route) => {
    const isDelhi = route.request().url().includes('lat=28.61');
    const sources =
      options?.includeGroundStation && isDelhi
        ? [
            {
              id: 'cpcb-delhi-anand-vihar',
              providerId: 'cpcb',
              providerName: 'Central Pollution Control Board',
              sourceName: 'Anand Vihar, Delhi - DPCC',
              sourceKind: 'official_ground_station',
              status: 'fresh',
              stationId: 'site_142',
              latitude: 28.65,
              longitude: 77.31,
              distanceKm: 4.5,
              observedAt: recentIso,
              validAt: null,
              retrievedAt: recentIso,
              measurements: [
                {
                  pollutant: 'pm25',
                  value: 180.0,
                  unit: 'µg/m³',
                  observedAt: recentIso,
                  averagingPeriodMinutes: 60,
                  qualityFlag: 'valid',
                },
              ],
              attribution: 'CPCB / DPCC Real-Time CAAQMS',
              provenance: { network: 'CAAQMS', licenseOrAttribution: 'GODL', isModel: false, limitations: [] },
            },
          ]
        : [];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sources }) });
  });

  await page.route('**/api/telemetry/sources**', async (route) => {
    const isDelhi = route.request().url().includes('lat=28.61');
    const sources =
      options?.includeGroundStation && isDelhi
        ? [
            {
              id: 'openaq-station-992',
              providerId: 'openaq',
              providerName: 'OpenAQ Network',
              sourceName: 'US Diplomatic Post Chanakyapuri',
              sourceKind: 'physical_observation',
              status: 'fresh',
              stationId: '992',
              latitude: 28.6,
              longitude: 77.19,
              distanceKm: 4.2,
              observedAt: recentIso,
              validAt: null,
              retrievedAt: recentIso,
              measurements: [
                {
                  pollutant: 'pm25',
                  value: 145.0,
                  unit: 'µg/m³',
                  observedAt: recentIso,
                  averagingPeriodMinutes: 60,
                  qualityFlag: 'valid',
                },
              ],
              attribution: 'OpenAQ Network',
              provenance: { network: 'AirNow-DOS', licenseOrAttribution: 'CC0', isModel: false, limitations: [] },
            },
          ]
        : [];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sources }) });
  });
}

test.describe('Focused Code Quality Corrective Closure E2E', () => {
  test('1. CityShootout allows valid model-to-model comparison even when a nearby ground station exists', async ({
    page,
  }) => {
    await installTelemetryFixtures(page, { includeGroundStation: true });
    await page.addInitScript(() => {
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
          longitude: 77.209,
        })
      );
    });

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const engineButton = page.getByRole('button', { name: /toggle 3d engine/i });
    await expect(engineButton).toHaveText('CESIUM');
    await engineButton.click();

    await expect(page.locator('#main-content > div[role="status"]')).toContainText(
      'Air quality data updated for Delhi-NCR',
      { timeout: 15_000 }
    );

    // CityShootout renders Open-Meteo Delhi (120 ug/m3) vs Open-Meteo Tokyo (12 ug/m3) = 10x PM2.5 Difference.
    // Previously it falsely marked Delhi as 'ground_station' and rejected comparison with a methodological mismatch notice.
    await expect(page.getByText(/10× PM2\.5 Difference/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Direct Atmospheric Comparison Unavailable/i)).not.toBeVisible();
  });

  test('2. Changing FamilyProfileForm or environmental source invalidates stale and in-flight routine optimizations', async ({
    page,
  }) => {
    await installTelemetryFixtures(page, { includeGroundStation: true });
    await page.addInitScript(() => {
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
          longitude: 77.209,
        })
      );
    });

    let holdPlanRequest = false;
    let releasePlanRequest: () => void = () => {};

    await page.route('**/api/ai/plan', async (route) => {
      const req = route.request();
      if (holdPlanRequest) {
        await new Promise<void>((resolve) => {
          releasePlanRequest = resolve;
        });
      }
      await route.continue({
        headers: {
          ...req.headers(),
          'x-forwarded-for': '203.0.113.59',
        },
      });
    });

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const engineButton = page.getByRole('button', { name: /toggle 3d engine/i });
    await expect(engineButton).toHaveText('CESIUM');
    await engineButton.click();

    await expect(page.locator('#main-content > div[role="status"]')).toContainText(
      'Air quality data updated for Delhi-NCR',
      { timeout: 15_000 }
    );

    // Navigate to Daily Plan and run deterministic optimization
    await page.getByRole('tab', { name: /daily plan/i }).click();
    const optimizeBtn = page.getByRole('button', { name: /optimize with forecast/i });
    await optimizeBtn.click();
    await expect(page.getByText(/Deterministic Fallback/i)).toBeVisible({ timeout: 10_000 });

    // Switch to Air Quality tab where FamilyProfileForm lives, edit profile, then return to Daily Plan
    await page.getByRole('tab', { name: /air quality/i }).click();
    await page.getByRole('button', { name: 'Child (2–12y)' }).click();
    await page.getByRole('tab', { name: /daily plan/i }).click();
    await expect(page.getByText(/Deterministic Fallback/i)).not.toBeVisible();

    // Trigger another optimization while /api/ai/plan is in flight, then switch environmental source
    holdPlanRequest = true;
    await optimizeBtn.click();
    await page.getByRole('button', { name: /current data source/i }).first().click();
    await page.getByRole('button', { name: /OpenAQ Network/i }).click();
    await page.keyboard.press('Escape');

    // Resolve the superseded /api/ai/plan call — stale optimization banner must remain cleared
    releasePlanRequest();
    await expect(page.getByText(/Deterministic Fallback/i)).not.toBeVisible();
  });

  test('3. Invalid saved location in localStorage falls back safely to Delhi-NCR and opens onboarding', async ({
    page,
  }) => {
    const requestedAirQualityUrls: string[] = [];
    await installTelemetryFixtures(page, {
      onAirQualityUrl: (url) => requestedAirQualityUrls.push(url),
    });

    await page.addInitScript(() => {
      if (sessionStorage.getItem('__invalid_city_seeded__')) return;
      sessionStorage.setItem('__invalid_city_seeded__', '1');
      localStorage.removeItem('avir_location_onboarded_v1');
      localStorage.setItem(
        'avir_selected_city_v1',
        JSON.stringify({
          id: 99,
          name: 'InvalidLatitude',
          country: 'Nowhere',
          latitude: 95,
          longitude: 200,
        })
      );
    });

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('dialog', { name: 'Explore the air around you.' })).toBeVisible();
    await expect(page.locator('#main-content > div[role="status"]')).toContainText(
      'Air quality data updated for Delhi-NCR',
      { timeout: 15_000 }
    );

    expect(requestedAirQualityUrls.some((url) => url.includes('latitude=95'))).toBe(false);
    expect(requestedAirQualityUrls.some((url) => url.includes('latitude=28.6139'))).toBe(true);
  });
});
