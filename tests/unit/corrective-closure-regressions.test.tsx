import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type {
  AtmosphericMetrics,
  GroundStationMetadata,
  LocationSelectionSource,
  RecommendationPlan,
  UserVulnerabilityProfile,
} from '@/domain/types';
import type { ActivityShiftDetail, AiPlanExplanation } from '@/domain/planning-types';
import type { GeocodedLocation } from '@/services/telemetry-service';
import type { SourcePreference } from '@/services/source-control/source-control-types';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const telemetryCalls: Array<{
  latitude: number;
  longitude: number;
  cityName?: string;
  signal?: AbortSignal;
  deferred: Deferred<AtmosphericMetrics>;
}> = [];

const capturedEarthProps: {
  onSelectCity: ((loc: GeocodedLocation, source?: LocationSelectionSource) => void) | null;
  onUpdateSourcePreference: ((pref: SourcePreference) => void) | null;
} = {
  onSelectCity: null,
  onUpdateSourcePreference: null,
};

const capturedShootoutProps: Array<{
  currentCityName: string;
  currentAqi: number | null;
  currentPm25: number | null;
  currentSourceKind?: string | null;
  currentTimestamp?: string | null;
}> = [];

const capturedFamilyProfileProps: {
  profile: UserVulnerabilityProfile | null;
  onChangeProfile: ((p: UserVulnerabilityProfile) => void) | null;
} = {
  profile: null,
  onChangeProfile: null,
};

const capturedRoutineProps: {
  proposedShifts?: ActivityShiftDetail[];
  aiExplanation?: AiPlanExplanation;
  explanationSource?: 'llm_generated' | 'deterministic_fallback' | null;
  isOptimizing?: boolean;
  onOptimizeClick?: () => void | Promise<void>;
} = {};

const planMock = vi.fn(async () => ({
  summary: 'Mock coordinated plan',
  advisories: [],
  schedule: [],
  routineShifts: [],
  impactMetrics: { totalInhaledBaselineUg: 100, totalInhaledOptimizedUg: 70 },
  timestamp: '2026-11-29T08:00:00Z',
}) as unknown as RecommendationPlan);

vi.mock('@vercel/analytics/react', () => ({
  Analytics: () => null,
}));

const MockEarthCommandCenter = (props: {
  currentCity: GeocodedLocation;
  onSelectCity: (loc: GeocodedLocation, source?: LocationSelectionSource) => void;
  onUpdateSourcePreference?: (pref: SourcePreference) => void;
}) => {
  capturedEarthProps.onSelectCity = props.onSelectCity;
  capturedEarthProps.onUpdateSourcePreference = props.onUpdateSourcePreference ?? null;
  return React.createElement('div', { 'data-testid': 'mock-earth', 'data-city': props.currentCity.name });
};

vi.mock('@/components/home/EarthCommandCenter', () => ({
  EarthCommandCenter: MockEarthCommandCenter,
}));

vi.mock('@/components/CityShootout', async () => {
  const actual = await vi.importActual<typeof import('@/components/CityShootout')>('@/components/CityShootout');
  return {
    ...actual,
    CityShootout: (props: Parameters<typeof actual.CityShootout>[0]) => {
      capturedShootoutProps.push({
        currentCityName: props.currentCityName,
        currentAqi: props.currentAqi,
        currentPm25: props.currentPm25,
        currentSourceKind: props.currentSourceKind,
        currentTimestamp: props.currentTimestamp,
      });
      return React.createElement(actual.CityShootout, {
        ...props,
        comparisonTargetData: {
          aqi: 32,
          pm25: 9,
          timestamp: '2026-11-29T08:00:00Z',
          modelDomain: 'cams_global',
          sourceKind: 'atmospheric_model',
          units: { pm25: 'µg/m³', pm10: 'µg/m³' },
          status: 'available',
        },
      });
    },
  };
});

vi.mock('@/components/FamilyProfileForm', () => ({
  FamilyProfileForm: (props: {
    profile: UserVulnerabilityProfile;
    onChangeProfile: (p: UserVulnerabilityProfile) => void;
  }) => {
    capturedFamilyProfileProps.profile = props.profile;
    capturedFamilyProfileProps.onChangeProfile = props.onChangeProfile;
    return React.createElement('div', { 'data-testid': 'mock-family-profile' });
  },
}));

vi.mock('@/components/RoutineBuilder', async () => {
  const actual = await vi.importActual<typeof import('@/components/RoutineBuilder')>('@/components/RoutineBuilder');
  return {
    ...actual,
    RoutineBuilder: (props: Parameters<typeof actual.RoutineBuilder>[0]) => {
      capturedRoutineProps.proposedShifts = props.proposedShifts;
      capturedRoutineProps.aiExplanation = props.aiExplanation;
      capturedRoutineProps.explanationSource = props.explanationSource;
      capturedRoutineProps.isOptimizing = props.isOptimizing;
      capturedRoutineProps.onOptimizeClick = props.onOptimizeClick;
      return React.createElement('div', {
        'data-testid': 'mock-routine-builder',
        'data-shifts': String(props.proposedShifts?.length ?? 0),
        'data-ai-source': props.explanationSource ?? 'null',
        'data-optimizing': String(Boolean(props.isOptimizing)),
      });
    },
  };
});

vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<unknown>) => {
    if (loader.toString().includes('EarthCommandCenter')) {
      return MockEarthCommandCenter;
    }
    return function MockDynamicComponent() {
      return null;
    };
  },
}));

vi.mock('@/services/telemetry-service', async () => {
  const actual = await vi.importActual<typeof import('@/services/telemetry-service')>('@/services/telemetry-service');
  return {
    ...actual,
    fetchLiveAtmosphericMetrics: vi.fn((latitude: number, longitude: number, options?: { signal?: AbortSignal; cityName?: string }) => {
      const deferred = createDeferred<AtmosphericMetrics>();
      telemetryCalls.push({
        latitude,
        longitude,
        cityName: options?.cityName,
        signal: options?.signal,
        deferred,
      });
      return deferred.promise;
    }),
  };
});

vi.mock('@/services/ai-assistant-service', async () => {
  const actual = await vi.importActual<typeof import('@/services/ai-assistant-service')>('@/services/ai-assistant-service');
  return {
    ...actual,
    generateAirQualityPlan: (...args: unknown[]) => planMock(...(args as [])),
  };
});

class MockNode {
  nodeType: number;
  childNodes: MockNode[] = [];
  parentNode: MockNode | null = null;
  constructor(nodeType: number) {
    this.nodeType = nodeType;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join('');
  }
  set textContent(val: string) {
    this.childNodes = val ? [new MockTextNode(val)] : [];
  }
}

class MockTextNode extends MockNode {
  nodeValue: string;
  constructor(text: string) {
    super(3);
    this.nodeValue = text;
  }
  get textContent(): string {
    return this.nodeValue;
  }
  set textContent(val: string) {
    this.nodeValue = val;
  }
}

class MockElement extends MockNode {
  tagName: string;
  nodeName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  ownerDocument: MockDocument;
  attributes: Record<string, string> = {};
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  id = '';
  className = '';
  value = '';
  get options(): MockElement[] {
    return [];
  }
  getContext(): null {
    return null;
  }
  constructor(tag: string, ownerDocument: MockDocument) {
    super(1);
    this.tagName = tag.toUpperCase();
    this.nodeName = this.tagName;
    this.ownerDocument = ownerDocument;
  }
  appendChild<T extends MockNode>(child: T): T {
    if (child.parentNode && child.parentNode !== this) {
      const idx = child.parentNode.childNodes.indexOf(child);
      if (idx >= 0) child.parentNode.childNodes.splice(idx, 1);
    }
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore<T extends MockNode>(child: T, refChild: MockNode | null): T {
    if (!refChild) return this.appendChild(child);
    if (child.parentNode) {
      const idx = child.parentNode.childNodes.indexOf(child);
      if (idx >= 0) child.parentNode.childNodes.splice(idx, 1);
    }
    child.parentNode = this;
    const idx = this.childNodes.indexOf(refChild);
    if (idx >= 0) this.childNodes.splice(idx, 0, child);
    else this.childNodes.push(child);
    return child;
  }
  removeChild<T extends MockNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }
  setAttribute(k: string, v: string): void {
    this.attributes[k] = String(v);
    if (k === 'id') this.id = String(v);
    if (k === 'class') this.className = String(v);
  }
  getAttribute(k: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
  }
  removeAttribute(k: string): void {
    delete this.attributes[k];
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  focus(): void {}
  blur(): void {}
  scrollIntoView(): void {}
  getBoundingClientRect() {
    return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
  }
  classList = { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false };
  contains(other: MockNode | null): boolean {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
  findAll(predicate: (el: MockElement) => boolean): MockElement[] {
    const out: MockElement[] = [];
    const visit = (node: MockNode) => {
      if (node instanceof MockElement) {
        if (predicate(node)) out.push(node);
        for (const c of node.childNodes) visit(c);
      }
    };
    for (const c of this.childNodes) visit(c);
    return out;
  }
}

class MockDocument {
  nodeType = 9;
  nodeName = '#document';
  activeElement: MockElement | null = null;
  defaultView = globalThis;
  body: MockElement;
  documentElement: MockElement;
  constructor() {
    this.body = new MockElement('body', this);
    this.documentElement = new MockElement('html', this);
    this.documentElement.appendChild(this.body);
  }
  createElement(tag: string) {
    return new MockElement(tag, this);
  }
  createElementNS(_ns: string, tag: string) {
    return new MockElement(tag, this);
  }
  createTextNode(text: string) {
    return new MockTextNode(text);
  }
  createComment(text: string) {
    const n = new MockNode(8);
    (n as unknown as { nodeValue: string }).nodeValue = text;
    return n;
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  querySelectorAll() {
    return [];
  }
  querySelector() {
    return null;
  }
}

function getReactProps(el: MockElement): Record<string, unknown> {
  for (const key of Object.keys(el)) {
    if (key.startsWith('__reactProps$')) {
      return (el as unknown as Record<string, Record<string, unknown>>)[key] || {};
    }
  }
  return {};
}

function clickElement(el: MockElement): void {
  const props = getReactProps(el);
  if (typeof props.onClick === 'function') {
    (props.onClick as (e: unknown) => void)({
      type: 'click',
      target: el,
      currentTarget: el,
      preventDefault: () => {},
      stopPropagation: () => {},
    });
    return;
  }
  throw new Error(`No React onClick handler found on <${el.tagName}> (${el.textContent})`);
}

function installDomEnv() {
  const doc = new MockDocument();
  const storage = new Map<string, string>();
  const g = globalThis as unknown as Record<string, unknown>;
  g.document = doc;
  g.window = globalThis;
  g.HTMLElement = MockElement;
  g.Element = MockElement;
  g.Node = MockNode;
  g.HTMLIFrameElement = class HTMLIFrameElement extends MockElement {};
  g.SVGElement = class SVGElement extends MockElement {};
  g.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent: 'node-test' },
  });
  g.localStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storage.set(k, String(v));
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
    clear: () => storage.clear(),
  };
  g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 0) as unknown as number;
  g.cancelAnimationFrame = (id: number) => clearTimeout(id);
  g.addEventListener = () => {};
  g.removeEventListener = () => {};
  g.matchMedia = () => ({ matches: false, media: '', addEventListener: () => {}, removeEventListener: () => {} });
  g.fetch = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  return { container, storage };
}

function makeModelMetricsWithGroundStation(options?: {
  usAqi?: number | null;
  pm25?: number | null;
  provenance?: AtmosphericMetrics['provenance'];
  groundPm25?: number | null;
  includeForecast?: boolean;
}): AtmosphericMetrics {
  const iso = '2026-11-29T08:00:00Z';
  const groundStation: GroundStationMetadata = {
    stationId: 'cpcb_site_142',
    stationName: 'US Embassy Chanakyapuri',
    distanceKm: 2.6,
    latitude: 28.598,
    longitude: 77.189,
    provider: 'CPCB / CAAQMS',
    stationType: 'official_reference',
    stationState: options?.groundPm25 !== null && options?.groundPm25 !== undefined ? 'live_observation' : 'registry_only',
    lastUpdated: iso,
    observedAt: options?.groundPm25 !== null && options?.groundPm25 !== undefined ? iso : null,
    retrievedAt: iso,
    pm25: options?.groundPm25 ?? 185,
    pm10: 240,
    rawPm25: null,
    isCalibrated: false,
  };

  return {
    status: options?.usAqi === null ? 'unavailable' : 'success',
    provenance: options?.provenance ?? 'modeled_forecast',
    timestamp: iso,
    retrievedAt: iso,
    timezone: 'Asia/Kolkata',
    usAqi: options?.usAqi === undefined ? 190 : options.usAqi,
    pm25: options?.pm25 === undefined ? 120 : options.pm25,
    pm10: 175,
    boundaryLayerHeight: 750,
    isThermalInversionActive: false,
    isLive: true,
    temperature: 24,
    humidity: 52,
    windSpeed: 10,
    windDirection: 270,
    groundStation,
    environmentalSources: [],
    hourlyForecast: options?.includeForecast === false ? undefined : [
      {
        time: '2026-11-29T06:00',
        hour: 6,
        pm25: 140,
        pm10: 190,
        usAqi: 195,
        boundaryLayerHeight: 200,
        temperature: 20,
        humidity: 60,
        windSpeed: 6,
        isForecast: true,
        validAtUtc: '2026-11-29T06:00:00Z',
        timezone: 'Asia/Kolkata',
        localDisplayTime: '06:00',
        isSafeVentingWindow: false,
      },
      {
        time: '2026-11-29T14:00',
        hour: 14,
        pm25: 35,
        pm10: 60,
        usAqi: 99,
        boundaryLayerHeight: 1200,
        temperature: 27,
        humidity: 42,
        windSpeed: 12,
        isForecast: true,
        validAtUtc: '2026-11-29T14:00:00Z',
        timezone: 'Asia/Kolkata',
        localDisplayTime: '14:00',
        isSafeVentingWindow: true,
      },
    ],
  };
}

describe('Corrective Closure Regressions — Tasks 1, 2 & 3', () => {
  let root: Root | null = null;
  let container: MockElement;
  let storage: Map<string, string>;

  beforeEach(() => {
    telemetryCalls.length = 0;
    capturedShootoutProps.length = 0;
    capturedEarthProps.onSelectCity = null;
    capturedEarthProps.onUpdateSourcePreference = null;
    capturedFamilyProfileProps.profile = null;
    capturedFamilyProfileProps.onChangeProfile = null;
    delete capturedRoutineProps.proposedShifts;
    delete capturedRoutineProps.aiExplanation;
    delete capturedRoutineProps.explanationSource;
    delete capturedRoutineProps.isOptimizing;
    delete capturedRoutineProps.onOptimizeClick;
    planMock.mockClear();

    const env = installDomEnv();
    container = env.container;
    storage = env.storage;
  });

  afterEach(() => {
    if (root) {
      React.act(() => {
        root?.unmount();
      });
      root = null;
    }
    vi.restoreAllMocks();
  });

  // =========================================================================
  // TASK 1: CityShootout provenance must reflect the actual source of metrics
  // =========================================================================
  describe('Task 1 — CityShootout source-provenance consistency', () => {
    it('classifies Open-Meteo model metrics as atmospheric_model even when groundStation exists, enabling valid model-to-model comparison', async () => {
      storage.set('avir_location_onboarded_v1', 'true');
      const Home = (await import('@/app/page')).default;

      root = createRoot(container as unknown as Element);
      await React.act(async () => {
        root!.render(React.createElement(Home));
      });

      const call = telemetryCalls[0];
      await React.act(async () => {
        call.deferred.resolve(makeModelMetricsWithGroundStation({ usAqi: 190, pm25: 120, groundPm25: 185 }));
        await Promise.resolve();
        await Promise.resolve();
      });

      const latestShootoutProps = capturedShootoutProps[capturedShootoutProps.length - 1];
      expect(latestShootoutProps.currentSourceKind).toBe('atmospheric_model');
      expect(latestShootoutProps.currentAqi).toBe(190);
      expect(latestShootoutProps.currentPm25).toBe(120);

      // Verify model-to-model comparison is NOT falsely rejected as ground_station vs atmospheric_model
      const bodyText = container.textContent;
      expect(bodyText).toContain('Comparison Summary');
      expect(bodyText).not.toContain('Source methodologies differ');
    });

    it('keeps missing model readings unavailable in CityShootout rather than substituting ground-station values', async () => {
      storage.set('avir_location_onboarded_v1', 'true');
      const Home = (await import('@/app/page')).default;

      root = createRoot(container as unknown as Element);
      await React.act(async () => {
        root!.render(React.createElement(Home));
      });

      await React.act(async () => {
        telemetryCalls[0].deferred.resolve(
          makeModelMetricsWithGroundStation({ usAqi: null, pm25: null, provenance: 'unavailable', groundPm25: 185 })
        );
        await Promise.resolve();
      });

      const latestShootoutProps = capturedShootoutProps[capturedShootoutProps.length - 1];
      expect(latestShootoutProps.currentAqi).toBeNull();
      expect(latestShootoutProps.currentPm25).toBeNull();
      expect(container.textContent).toContain('Awaiting live atmospheric readings');
      expect(container.textContent).not.toContain('185');
    });

    it('still enforces methodology incompatibility for genuine ground-station vs atmospheric-model comparisons', async () => {
      const { calculateCityComparison } = await import('@/domain/advanced-air-math');
      const result = calculateCityComparison(
        {
          name: 'Delhi Station',
          country: 'India',
          aqi: 240,
          pm25: 185,
          timestamp: '2026-11-29T08:00:00Z',
          modelDomain: 'cams_global',
          sourceKind: 'ground_station',
        },
        {
          name: 'Tokyo',
          country: 'Japan',
          aqi: 32,
          pm25: 9,
          timestamp: '2026-11-29T08:00:00Z',
          modelDomain: 'cams_global',
          sourceKind: 'atmospheric_model',
        }
      );

      expect(result.comparable).toBe(false);
      expect(result.reasons.some((r) => r.includes('Source methodologies differ (ground_station vs atmospheric_model)'))).toBe(true);
    });
  });

  // =========================================================================
  // TASK 2: Routine optimization invalidation on profile & source changes
  // =========================================================================
  describe('Task 2 — Prevent stale routine optimization results', () => {
    function makeOptimizeSuccessResponse(label: string) {
      return {
        isAiGenerated: true,
        explanationSource: 'llm_generated',
        deterministicPlan: {
          status: 'optimized',
          statusMessage: `Optimized schedule for ${label}`,
          baselineExposureUg: 400,
          optimizedExposureUg: 260,
          absoluteSavingsUg: 140,
          percentageSavings: 35,
          activityShifts: [
            {
              activityId: 'act-1',
              activityName: `Morning Run (${label})`,
              originalStart: '06:00',
              originalEnd: '07:00',
              proposedStart: '14:00',
              proposedEnd: '15:00',
              baselineExposureUg: 400,
              optimizedExposureUg: 260,
              exposureSavingsUg: 140,
              percentReduction: 35,
              rationale: 'Lower PM2.5 during convective boundary-layer mixing.',
            },
          ],
        },
        aiExplanation: {
          summary: `Plan calibrated for ${label}`,
          narrative: 'Shift vigorous exercise to 14:00 during deeper boundary-layer mixing.',
          actionableRecommendations: ['Shift vigorous exercise to 14:00', 'Wear N95 outdoors'],
          healthContext: 'Elevated early morning smog.',
          modelAttribution: 'Gemini 2.5 Flash (Server-Side)',
          generatedAt: '2026-11-29T08:00:00Z',
          isDeterministicVerified: true,
        },
      };
    }

    it('clears previously generated shifts and AI explanation when a relevant family profile setting changes', async () => {
      storage.set('avir_location_onboarded_v1', 'true');
      const g = globalThis as unknown as { fetch: ReturnType<typeof vi.fn> };
      g.fetch = vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/api/ai/plan')) {
          return new Response(JSON.stringify(makeOptimizeSuccessResponse('initial')), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      });

      const Home = (await import('@/app/page')).default;
      root = createRoot(container as unknown as Element);
      await React.act(async () => {
        root!.render(React.createElement(Home));
      });

      await React.act(async () => {
        telemetryCalls[0].deferred.resolve(makeModelMetricsWithGroundStation());
        await Promise.resolve();
        await Promise.resolve();
      });

      // Switch to Daily Plan tab to mount RoutineBuilder
      const routineTab = container.findAll((el) => el.id === 'tab-routine')[0];
      expect(routineTab).toBeDefined();
      await React.act(async () => {
        clickElement(routineTab);
      });

      expect(typeof capturedRoutineProps.onOptimizeClick).toBe('function');
      await React.act(async () => {
        await capturedRoutineProps.onOptimizeClick!();
      });

      expect(capturedRoutineProps.proposedShifts).toHaveLength(1);
      expect(capturedRoutineProps.aiExplanation?.summary).toContain('initial');
      expect(capturedRoutineProps.explanationSource).toBe('llm_generated');

      // Switch back to Overview so FamilyProfileForm is mounted cleanly, then toggle respiratory sensitivity
      const overviewTab = container.findAll((el) => el.id === 'tab-overview')[0];
      await React.act(async () => {
        clickElement(overviewTab);
      });
      expect(typeof capturedFamilyProfileProps.onChangeProfile).toBe('function');

      await React.act(async () => {
        capturedFamilyProfileProps.onChangeProfile!({
          ...capturedFamilyProfileProps.profile!,
          hasAsthmaOrRespiratory: true,
        });
      });

      // Return to Daily Plan tab and verify stale shifts/explanation/message are cleared
      const routineTabAfter = container.findAll((el) => el.id === 'tab-routine')[0];
      await React.act(async () => {
        clickElement(routineTabAfter);
      });

      expect(capturedRoutineProps.proposedShifts).toBeUndefined();
      expect(capturedRoutineProps.aiExplanation).toBeUndefined();
      expect(capturedRoutineProps.explanationSource).toBeNull();
    });

    it('rejects in-flight optimization responses when environmental source preference or family profile changes before resolution', async () => {
      storage.set('avir_location_onboarded_v1', 'true');
      const deferredResponses: Array<Deferred<Response>> = [];
      const g = globalThis as unknown as { fetch: ReturnType<typeof vi.fn> };
      g.fetch = vi.fn((input: RequestInfo | URL) => {
        if (String(input).includes('/api/ai/plan')) {
          const d = createDeferred<Response>();
          deferredResponses.push(d);
          return d.promise;
        }
        return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
      });

      const Home = (await import('@/app/page')).default;
      root = createRoot(container as unknown as Element);
      await React.act(async () => {
        root!.render(React.createElement(Home));
      });

      await React.act(async () => {
        telemetryCalls[0].deferred.resolve(makeModelMetricsWithGroundStation());
        await Promise.resolve();
        await Promise.resolve();
      });

      // Trigger in-flight optimization #1
      const routineTab = container.findAll((el) => el.id === 'tab-routine')[0];
      await React.act(async () => {
        clickElement(routineTab);
      });

      let optimizePromise1!: Promise<void>;
      await React.act(async () => {
        optimizePromise1 = Promise.resolve(capturedRoutineProps.onOptimizeClick!());
        await Promise.resolve();
      });
      expect(capturedRoutineProps.isOptimizing).toBe(true);
      expect(deferredResponses).toHaveLength(1);

      // Change environmental source preference while request #1 is in flight
      await React.act(async () => {
        capturedEarthProps.onUpdateSourcePreference!({
          version: 1,
          mode: 'official_ground',
          allowFallbackToModel: false,
        });
      });

      expect(capturedRoutineProps.isOptimizing).toBe(false);

      // Late resolution of request #1 must NOT populate stale shifts or AI explanation
      await React.act(async () => {
        deferredResponses[0].resolve(
          new Response(JSON.stringify(makeOptimizeSuccessResponse('stale-source')), { status: 200 })
        );
        await optimizePromise1;
        await Promise.resolve();
      });

      expect(capturedRoutineProps.proposedShifts).toBeUndefined();
      expect(capturedRoutineProps.aiExplanation).toBeUndefined();
      expect(capturedRoutineProps.explanationSource).toBeNull();

      // Trigger request #2, then change family profile while request #2 is in flight
      let optimizePromise2!: Promise<void>;
      await React.act(async () => {
        optimizePromise2 = Promise.resolve(capturedRoutineProps.onOptimizeClick!());
        await Promise.resolve();
      });
      expect(capturedRoutineProps.isOptimizing).toBe(true);

      const overviewTab = container.findAll((el) => el.id === 'tab-overview')[0];
      await React.act(async () => {
        clickElement(overviewTab);
      });
      await React.act(async () => {
        capturedFamilyProfileProps.onChangeProfile!({
          ...capturedFamilyProfileProps.profile!,
          ageGroup: 'senior',
        });
      });

      await React.act(async () => {
        deferredResponses[1].resolve(
          new Response(JSON.stringify(makeOptimizeSuccessResponse('stale-profile')), { status: 200 })
        );
        await optimizePromise2;
        await Promise.resolve();
      });

      const routineTabCheck = container.findAll((el) => el.id === 'tab-routine')[0];
      await React.act(async () => {
        clickElement(routineTabCheck);
      });
      expect(capturedRoutineProps.proposedShifts).toBeUndefined();
      expect(capturedRoutineProps.aiExplanation).toBeUndefined();
      expect(capturedRoutineProps.explanationSource).toBeNull();

      // Valid optimization #3 without intervening changes MUST display cleanly
      let optimizePromise3!: Promise<void>;
      await React.act(async () => {
        optimizePromise3 = Promise.resolve(capturedRoutineProps.onOptimizeClick!());
        await Promise.resolve();
      });
      await React.act(async () => {
        deferredResponses[2].resolve(
          new Response(JSON.stringify(makeOptimizeSuccessResponse('fresh-valid')), { status: 200 })
        );
        await optimizePromise3;
        await Promise.resolve();
      });

      expect(capturedRoutineProps.isOptimizing).toBe(false);
      expect(capturedRoutineProps.proposedShifts).toHaveLength(1);
      expect(capturedRoutineProps.aiExplanation?.summary).toContain('fresh-valid');
      expect(capturedRoutineProps.explanationSource).toBe('llm_generated');
    });
  });

  // =========================================================================
  // TASK 3: Validate saved locations in avir_selected_city_v1 on restore
  // =========================================================================
  describe('Task 3 — Saved location validation before restore', () => {
    it.each([
      {
        label: 'latitude above 90',
        raw: JSON.stringify({ id: 99, name: 'BadLatHigh', country: 'Test', latitude: 90.5, longitude: 77 }),
      },
      {
        label: 'latitude below -90',
        raw: JSON.stringify({ id: 99, name: 'BadLatLow', country: 'Test', latitude: -91, longitude: 77 }),
      },
      {
        label: 'longitude above 180',
        raw: JSON.stringify({ id: 99, name: 'BadLonHigh', country: 'Test', latitude: 28, longitude: 181 }),
      },
      {
        label: 'longitude below -180',
        raw: JSON.stringify({ id: 99, name: 'BadLonLow', country: 'Test', latitude: 28, longitude: -180.1 }),
      },
      {
        label: 'non-finite coordinate via JSON overflow (1e309)',
        raw: '{"id":99,"name":"InfCity","country":"Test","latitude":1e309,"longitude":77}',
      },
      {
        label: 'non-numeric coordinate string',
        raw: JSON.stringify({ id: 99, name: 'StrLat', country: 'Test', latitude: '28.6', longitude: 77 }),
      },
      {
        label: 'missing required country field',
        raw: JSON.stringify({ id: 99, name: 'NoCountry', latitude: 12.97, longitude: 77.59 }),
      },
      {
        label: 'blank name field',
        raw: JSON.stringify({ id: 99, name: '   ', country: 'India', latitude: 12.97, longitude: 77.59 }),
      },
      {
        label: 'missing numeric id field',
        raw: JSON.stringify({ name: 'NoId', country: 'India', latitude: 12.97, longitude: 77.59 }),
      },
      {
        label: 'malformed JSON',
        raw: '{"id": 8, "name": "Broken',
      },
    ])('rejects invalid stored location ($label) without crashing or fetching invalid coordinates', async ({ raw }) => {
      storage.set('avir_selected_city_v1', raw);
      const Home = (await import('@/app/page')).default;

      root = createRoot(container as unknown as Element);
      await React.act(async () => {
        root!.render(React.createElement(Home));
      });

      // Must fall back cleanly to valid Delhi-NCR default coordinates and still trigger onboarding when not onboarded
      expect(telemetryCalls.length).toBeGreaterThanOrEqual(1);
      expect(telemetryCalls[0].cityName).toBe('Delhi-NCR');
      expect(telemetryCalls[0].latitude).toBeCloseTo(28.6139, 4);
      expect(telemetryCalls[0].longitude).toBeCloseTo(77.209, 4);
      expect(container.textContent).toContain('Explore the air around you.');
    });

    it('restores a valid saved location normally and preserves onboarding suppression when valid', async () => {
      storage.set('avir_location_onboarded_v1', 'true');
      storage.set(
        'avir_selected_city_v1',
        JSON.stringify({
          id: 8,
          name: 'Bengaluru',
          admin1: 'Karnataka',
          country: 'India',
          countryCode: 'IN',
          latitude: 12.9716,
          longitude: 77.5946,
        })
      );
      const Home = (await import('@/app/page')).default;

      root = createRoot(container as unknown as Element);
      await React.act(async () => {
        root!.render(React.createElement(Home));
      });

      expect(telemetryCalls[0].cityName).toBe('Bengaluru');
      expect(telemetryCalls[0].latitude).toBeCloseTo(12.9716, 4);
      expect(telemetryCalls[0].longitude).toBeCloseTo(77.5946, 4);
      expect(container.textContent).not.toContain('Explore the air around you.');
    });

    it('never persists ephemeral GPS selections into avir_selected_city_v1', async () => {
      storage.set('avir_location_onboarded_v1', 'true');
      const Home = (await import('@/app/page')).default;

      root = createRoot(container as unknown as Element);
      await React.act(async () => {
        root!.render(React.createElement(Home));
      });

      await React.act(async () => {
        capturedEarthProps.onSelectCity!(
          {
            id: 4242,
            name: 'GPS Spot',
            country: 'Unknown',
            latitude: 47.606,
            longitude: -122.332,
          },
          'ephemeral_gps'
        );
      });

      expect(storage.get('avir_selected_city_v1')).toBeUndefined();
    });
  });
});
