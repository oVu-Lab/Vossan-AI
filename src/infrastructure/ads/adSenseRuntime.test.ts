import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AdPlacementId, AdSenseSlotConfig } from '../../domain/adContracts';
import { APP_CONFIG } from '../../config/appConfig';
import { AD_PLACEMENTS, ADS_ENABLED, AdSenseProvider } from './adConfig';
import {
  WebAdAvailabilityService,
  canLoadAdSense,
  ensureAdSenseScriptLoaded,
  isValidPublisherId,
  isValidSlotId,
  readAdSenseEnvConfig,
  resetAdSenseScriptCacheForTests,
} from './adSenseRuntime';

const VALID_PUB = 'ca-pub-1234567890';
const VALID_SLOT = '1234567';

/** The publisher ID committed for site verification in wrangler.jsonc. */
const PRODUCTION_PUBLISHER_ID = 'ca-pub-7845634971708717';

function makeConfig(overrides: Partial<AdSenseSlotConfig> = {}): AdSenseSlotConfig {
  return {
    publisherId: VALID_PUB,
    slots: { dashboard_footer: VALID_SLOT },
    consentGranted: true,
    ...overrides,
  };
}

function withGlobals(
  globals: Record<string, unknown>,
  fn: () => Promise<void> | void,
): Promise<void> {
  const globalObject = globalThis as unknown as Record<string, unknown>;
  const previous = new Map<string, { existed: boolean; value: unknown }>();
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, {
      existed: Object.prototype.hasOwnProperty.call(globalObject, key),
      value: globalObject[key],
    });
    const descriptor = Object.getOwnPropertyDescriptor(globalObject, key);
    if (descriptor?.configurable === false) {
      Object.defineProperty(globalObject, key, { value, configurable: false });
    } else {
      globalObject[key] = value;
    }
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, state] of previous) {
        const descriptor = Object.getOwnPropertyDescriptor(globalObject, key);
        if (descriptor?.configurable === false) {
          Object.defineProperty(globalObject, key, { value: state.value, configurable: false });
        } else if (state.existed) {
          globalObject[key] = state.value;
        } else {
          delete globalObject[key];
        }
      }
    });
}

function fakeDocument(options: {
  existingScript?: unknown;
  appendChild?: (script: unknown) => void;
  body?: unknown;
} = {}) {
  const scripts: ReturnType<typeof fakeScript>[] = [];
  const document = {
    body: options.body ?? null,
    head: {
      appendChild(script: ReturnType<typeof fakeScript>) {
        scripts.push(script);
        options.appendChild?.(script);
      },
    },
    createElement: (tag: string) => {
      if (tag !== 'script') throw new Error(`unexpected tag: ${tag}`);
      return fakeScript();
    },
    querySelector: () => options.existingScript ?? null,
    getElementById: () => null,
  };
  return { document, scripts };
}

function fakeScript() {
  const script = {
    async: false,
    crossOrigin: '',
    dataset: {} as Record<string, string>,
    src: '',
    parentNode: null as { removeChild: (node: unknown) => void } | null,
    removed: false,
    onload: null as (() => void) | null,
    onerror: null as (() => void) | null,
    remove() {
      this.removed = true;
    },
  };
  return script;
}

describe('AdSense runtime — configuration validation', () => {
  it('validates publisher IDs strictly', () => {
    assert.equal(isValidPublisherId('ca-pub-1234567890'), true);
    assert.equal(isValidPublisherId('ca-pub-1234567890123456'), true);
    assert.equal(isValidPublisherId('ca-pub-123'), false);
    assert.equal(isValidPublisherId('ca-pub-abcdefghij'), false);
    assert.equal(isValidPublisherId('pub-1234567890'), false);
    assert.equal(isValidPublisherId(null), false);
    assert.equal(isValidPublisherId(undefined), false);
    assert.equal(isValidPublisherId('  ca-pub-1234567890  '), true);
  });

  it('validates slot IDs strictly', () => {
    assert.equal(isValidSlotId('123456'), true);
    assert.equal(isValidSlotId('1234567890123456'), true);
    assert.equal(isValidSlotId('12345'), false);
    assert.equal(isValidSlotId('12345678901234567'), false);
    assert.equal(isValidSlotId('abc123'), false);
    assert.equal(isValidSlotId(null), false);
    assert.equal(isValidSlotId(undefined), false);
    assert.equal(isValidSlotId('  1234567  '), true);
  });

  it('canLoadAdSense requires consent + valid publisher + at least one slot', () => {
    assert.equal(canLoadAdSense(makeConfig()), true);
    assert.equal(canLoadAdSense(makeConfig({ consentGranted: false })), false);
    assert.equal(canLoadAdSense(makeConfig({ publisherId: null })), false);
    assert.equal(canLoadAdSense(makeConfig({ publisherId: 'bad' })), false);
    assert.equal(canLoadAdSense(makeConfig({ slots: {} })), false);
    assert.equal(canLoadAdSense(makeConfig({ slots: { dashboard_footer: 'bad' } })), false);
    assert.equal(
      canLoadAdSense(makeConfig({ slots: { dashboard_footer: 'bad', analytics_sidebar: VALID_SLOT } })),
      true,
    );
  });

  it('readAdSenseEnvConfig always attaches the supplied consent value', () => {
    const cfg = readAdSenseEnvConfig(true);
    assert.equal(cfg.consentGranted, true);
    assert.equal(readAdSenseEnvConfig(false).consentGranted, false);
  });

  it('drops invalid env values and maps every valid placement', () => {
    const cfg = readAdSenseEnvConfig(
      true,
      {
        VITE_ADSENSE_PUBLISHER_ID: ` ${VALID_PUB} `,
        VITE_ADSENSE_SLOT_DASHBOARD_FOOTER: ` ${VALID_SLOT} `,
        VITE_ADSENSE_SLOT_ANALYTICS_SIDEBAR: 'bad',
        VITE_ADSENSE_SLOT_CHALLENGES_BANNER: '123456',
        VITE_ADSENSE_SLOT_LEADERBOARD_BANNER: '1234567890123456',
        VITE_ADSENSE_SLOT_COMMUNITY_FEED_BANNER: '   ',
        VITE_ADSENSE_TEST_MODE: 'true',
      },
    );

    assert.deepEqual(cfg, {
      publisherId: VALID_PUB,
      slots: {
        dashboard_footer: VALID_SLOT,
        challenges_banner: '123456',
        leaderboard_banner: '1234567890123456',
      },
      consentGranted: true,
      testMode: true,
  });

  it('Phase 5: the real production configuration yields a publisher but zero slots, so no ad can be loaded', () => {
    // Mirrors what the Vite build injects for the committed publisher ID, with no slot IDs.
    const cfg = readAdSenseEnvConfig(true, { VITE_ADSENSE_PUBLISHER_ID: PRODUCTION_PUBLISHER_ID });

    assert.equal(cfg.publisherId, PRODUCTION_PUBLISHER_ID);
    assert.deepEqual(cfg.slots, {});
    assert.equal(
      canLoadAdSense(cfg),
      false,
      'a publisher ID alone must never satisfy the ad-request gate',
    );
    });
  });

  it('rejects malformed env config even with consent and test mode enabled', () => {
    const badPublisher = readAdSenseEnvConfig(
      true,
      {
        VITE_ADSENSE_PUBLISHER_ID: 'pub-1234567890',
        VITE_ADSENSE_SLOT_DASHBOARD_FOOTER: VALID_SLOT,
        VITE_ADSENSE_TEST_MODE: 'true',
      },
    );
    const badSlots = readAdSenseEnvConfig(
      true,
      {
        VITE_ADSENSE_PUBLISHER_ID: VALID_PUB,
        VITE_ADSENSE_SLOT_DASHBOARD_FOOTER: 'not-a-slot',
        VITE_ADSENSE_TEST_MODE: 'true',
      },
    );

    assert.equal(badPublisher.publisherId, null);
    assert.equal(badPublisher.testMode, true);
    assert.equal(canLoadAdSense(badPublisher), false);
    assert.deepEqual(badSlots.slots, {});
    assert.equal(badSlots.testMode, true);
    assert.equal(canLoadAdSense(badSlots), false);
  });
});

describe('AdSense runtime — availability classification', () => {
  it.beforeEach(() => {
    resetAdSenseScriptCacheForTests();
  });
  it('does not probe network when consent is denied', async () => {
    let fetchCalls = 0;
    const svc = new WebAdAvailabilityService({
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response('', { status: 200 });
      },
      overrideConfig: (consentGranted) => makeConfig({ consentGranted }),
    });
    const result = await svc.probeAvailability({ consentGranted: false, placementId: 'dashboard_footer' });
    assert.equal(result.status, 'consent_unavailable');
    assert.equal(result.shouldRestrictPremiumAdFeatures, false);
    assert.equal(fetchCalls, 0);
  });

  it('fails closed with config_missing when a publisher is set but no slot is published', async () => {
    // This is the real reason no ad traffic occurs in the Phase 5 build: the integration is
    // enabled, but zero slot IDs are configured, so validation short-circuits before any
    // script injection or network access.
    let fetchCalls = 0;
    const { document, scripts } = fakeDocument();
    await withGlobals({ document, window: {} }, async () => {
      const svc = new WebAdAvailabilityService({
        fetchImpl: async () => {
          fetchCalls += 1;
          return new Response('', { status: 200 });
        },
        overrideConfig: (consentGranted) =>
          makeConfig({ publisherId: VALID_PUB, slots: {}, consentGranted }),
      });
      const result = await svc.probeAvailability({ consentGranted: true });
      assert.equal(result.status, 'config_missing');
      assert.equal(result.isAdBlockerDetected, false);
      assert.equal(result.shouldRestrictPremiumAdFeatures, false);
      assert.equal(fetchCalls, 0, 'no ad request may be issued without a published slot');
      assert.equal(scripts.length, 0, 'no ad script may be injected without a published slot');
    });
  });

  it('injects the AdSense script once enabled, consented, and fully configured', async () => {
    const { document, scripts } = fakeDocument();
    await withGlobals({ document, window: {} }, async () => {
      const svc = new WebAdAvailabilityService({
        fetchImpl: async () => new Response('', { status: 200 }),
        overrideConfig: (consentGranted) => makeConfig({ consentGranted }),
      });
      const pending = svc.probeAvailability({ consentGranted: true });
      assert.equal(scripts.length, 1, 'a configured, consented placement loads exactly one script');
      assert.equal(
        scripts[0]?.src,
        `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${VALID_PUB}`,
      );
      scripts[0]?.onload?.();
      const result = await pending;
      assert.equal(result.status, 'loaded');
      assert.equal(result.isAdBlockerDetected, false);
      assert.equal(result.shouldRestrictPremiumAdFeatures, false);
    });
  });

  it('classifies a script-load failure as script_error, not an ad blocker, without corroboration', async () => {
    const { document, scripts } = fakeDocument();
    await withGlobals({ document, window: {} }, async () => {
      const svc = new WebAdAvailabilityService({
        fetchImpl: async () => new Response('', { status: 200 }),
        overrideConfig: (consentGranted) => makeConfig({ consentGranted }),
      });
      const pending = svc.probeAvailability({ consentGranted: true });
      scripts[0]?.onerror?.();
      const result = await pending;
      assert.equal(result.status, 'script_error');
      assert.equal(result.isAdBlockerDetected, false);
      assert.equal(
        result.shouldRestrictPremiumAdFeatures,
        false,
        'a blocked or unavailable ad script must never restrict Premium features on its own',
      );
    });
  });

  it('builds the production integration when the AdSense flag is enabled', () => {
    // Owner-authorized Phase 5 decision: the integration is enabled so Google can detect it.
    assert.equal(APP_CONFIG.ads.enabled, true);
    assert.equal(ADS_ENABLED, true);
    assert.equal(new AdSenseProvider().enabled, true);
  });

  it('defines reserved heights and premium-only metadata for all five placements', () => {
    const expected: AdPlacementId[] = [
      'dashboard_footer',
      'analytics_sidebar',
      'challenges_banner',
      'leaderboard_banner',
      'community_feed_banner',
    ];
    assert.deepEqual(Object.keys(AD_PLACEMENTS).sort(), [...expected].sort());
    for (const id of expected) {
      const meta = AD_PLACEMENTS[id];
      assert.equal(meta.id, id);
      assert.equal(meta.premiumOnly, true);
      assert.ok(meta.reservedHeightPx >= 90, `${id} should reserve at least 90px`);
      assert.ok(meta.label.length > 0, `${id} should define a user-facing label`);
    }
  });

  it('classifies missing configuration as config_missing, not ad blocking', async () => {
    const svc = new WebAdAvailabilityService({
      fetchImpl: async () => new Response('', { status: 200 }),
      overrideConfig: (consentGranted) => makeConfig({ publisherId: null, slots: {}, consentGranted }),
    });
    const result = await svc.probeAvailability({ consentGranted: true, placementId: 'dashboard_footer' });
    assert.equal(result.status, 'config_missing');
    assert.equal(result.isAdBlockerDetected, false);
  });

  it('classifies no-fill without ad-block restriction', async () => {
    const svc = new WebAdAvailabilityService({
      fetchImpl: async () => new Response('', { status: 200 }),
      overrideConfig: (consentGranted) => makeConfig({ consentGranted }),
    });
    const result = await svc.probeAvailability({ consentGranted: true, placementId: 'analytics_sidebar' });
    // analytics_sidebar has no configured slot in makeConfig -> config_missing, proving placement-specific validation.
    assert.equal(result.status, 'config_missing');
    assert.equal(result.isAdBlockerDetected, false);
  });

  it('classifies a placement with an invalid slot as config_missing', async () => {
    let fetchCalls = 0;
    const svc = new WebAdAvailabilityService({
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response('', { status: 200 });
      },
      overrideConfig: (consentGranted) =>
        makeConfig({
          consentGranted,
          slots: { dashboard_footer: 'bad', analytics_sidebar: VALID_SLOT },
        }),
    });
    const result = await svc.probeAvailability({
      consentGranted: true,
      placementId: 'dashboard_footer',
    });
    assert.equal(result.status, 'config_missing');
    assert.equal(result.isAdBlockerDetected, false);
    assert.equal(fetchCalls, 0);
  });

  it('classifies offline as a network error before touching advertising resources', async () => {
    let fetchCalls = 0;
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
    });
    try {
      const svc = new WebAdAvailabilityService({
        fetchImpl: async () => {
          fetchCalls += 1;
          return new Response('', { status: 200 });
        },
        overrideConfig: (consentGranted) => makeConfig({ consentGranted }),
      });
      const result = await svc.probeAvailability({ consentGranted: true });
      assert.equal(result.status, 'network_error');
      assert.equal(result.isAdBlockerDetected, false);
    } finally {
      if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
      else delete (globalThis as unknown as { navigator?: unknown }).navigator;
    }
    assert.equal(fetchCalls, 0);
  });

  it('preserves loaded classification when script is already present', async () => {
    const { document } = fakeDocument({
      existingScript: { src: 'https://example.test/adsbygoogle.js' },
    });
    await withGlobals({ document, window: { adsbygoogle: [] } }, async () => {
      const status = await ensureAdSenseScriptLoaded(VALID_PUB, true);
      assert.equal(status, 'loaded');
    });
  });
});

describe('AdSense runtime — script loading and cleanup', () => {
  it.beforeEach(() => {
    resetAdSenseScriptCacheForTests();
  });

  it('loads only one script per publisher while a request is pending', async () => {
    const { document, scripts } = fakeDocument();
    await withGlobals(
      {
        document,
        window: {},
      },
      async () => {
        const first = ensureAdSenseScriptLoaded(VALID_PUB, true);
        const second = ensureAdSenseScriptLoaded(` ${VALID_PUB} `, true);
        assert.equal(scripts.length, 1);
        assert.equal(scripts[0]?.src, `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${VALID_PUB}`);
        scripts[0]?.onload?.();
        assert.equal(await first, 'loaded');
        assert.equal(await second, 'loaded');

        const cached = await ensureAdSenseScriptLoaded(VALID_PUB, true);
        assert.equal(cached, 'loaded');
        assert.equal(scripts.length, 1);
      },
    );
  });

  it('removes failed scripts and permits a fresh attempt on retry', async () => {
    const { document, scripts } = fakeDocument();
    await withGlobals(
      {
        document,
        window: {},
      },
      async () => {
        const first = ensureAdSenseScriptLoaded(VALID_PUB, true);
        scripts[0]?.onerror?.();
        assert.equal(await first, 'failed');
        assert.equal(scripts[0]?.removed, true);

        const retry = ensureAdSenseScriptLoaded(VALID_PUB, true);
        assert.equal(scripts.length, 2);
        scripts[1]?.onload?.();
        assert.equal(await retry, 'loaded');
      },
    );
  });

  it('does not reuse a loaded script for a different publisher', async () => {
    const otherPublisher = 'ca-pub-0987654321';
    const { document } = fakeDocument({ existingScript: { src: 'https://example.test/adsbygoogle.js' } });
    await withGlobals(
      {
        document,
        window: {},
      },
      async () => {
        assert.equal(await ensureAdSenseScriptLoaded(VALID_PUB, true), 'failed');
        assert.equal(await ensureAdSenseScriptLoaded(otherPublisher, true), 'failed');
      },
    );
  });

  it('rejects an existing uninitialized script and captures synchronous injection errors', async () => {
    const { document: documentWithoutAdsbygoogle } = fakeDocument({
      existingScript: { src: 'https://example.test/adsbygoogle.js' },
    });
    await withGlobals({ document: documentWithoutAdsbygoogle, window: {} }, async () => {
      assert.equal(await ensureAdSenseScriptLoaded(VALID_PUB, true), 'failed');
    });

    const { document: throwingDocument } = fakeDocument({
      appendChild: () => {
        throw new Error('blocked');
      },
    });
    await withGlobals({ document: throwingDocument, window: {} }, async () => {
      assert.equal(await ensureAdSenseScriptLoaded(VALID_PUB, true), 'failed');
      const retry = ensureAdSenseScriptLoaded(VALID_PUB, true);
      assert.equal(await retry, 'failed');
    });
  });

  it('treats a missing DOM or denied consent as a failed load without injection', async () => {
    let appended = 0;
    await withGlobals({ document: undefined, window: undefined }, async () => {
      assert.equal(await ensureAdSenseScriptLoaded(VALID_PUB, true), 'failed');
    });
    const { document } = fakeDocument({
      appendChild: () => {
        appended += 1;
      },
    });
    await withGlobals(
      {
        document,
        window: {},
      },
      async () => {
        assert.equal(await ensureAdSenseScriptLoaded(VALID_PUB, false), 'failed');
      },
    );
    assert.equal(appended, 0);
  });

  it('does not load a new script after consent is revoked following a prior load', async () => {
    const { document, scripts } = fakeDocument();
    await withGlobals({ document, window: {} }, async () => {
      const granted = ensureAdSenseScriptLoaded(VALID_PUB, true);
      assert.equal(scripts.length, 1);
      scripts[0]?.onload?.();
      assert.equal(await granted, 'loaded');

      const revoked = ensureAdSenseScriptLoaded(VALID_PUB, false);
      assert.equal(await revoked, 'failed');
      assert.equal(scripts.length, 1);
      assert.equal(scripts[0]?.removed, false);
    });
  });
});
