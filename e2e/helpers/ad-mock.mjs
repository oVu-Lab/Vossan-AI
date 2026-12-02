/**
 * E2E helpers for advertising tests.
 * Mocks AdSense script injection, Premium backend APIs, and seeds premium/ad-consent state in localStorage.
 * No real Google ad network requests.
 */

export const PREMIUM_STATE_KEY = 'meridian_premium_state_v1';

export function buildPremiumState(overrides = {}) {
  const hasExplicitConsent = typeof overrides.adConsentGranted === 'boolean';
  const defaultConsentState = hasExplicitConsent
    ? overrides.adConsentGranted
      ? 'granted'
      : 'denied'
    : 'unknown';
  return {
    premiumModeEnabled: false,
    adConsentState: overrides.adConsentState ?? defaultConsentState,
    adConsentDecidedAtIso:
      overrides.adConsentDecidedAtIso !== undefined
        ? overrides.adConsentDecidedAtIso
        : hasExplicitConsent
          ? new Date().toISOString()
          : null,
    adConsentGranted: false,
    multiDeviceSyncEnabled: false,
    syncReflections: false,
    syncCoachHistory: false,
    deviceId: 'dev_e2e_ads_1',
    deviceLabel: 'E2E Test Browser',
    lastSyncedAtIso: null,
    lastServerSeq: 0,
    syncEpoch: 1,
    updatedAtIso: new Date().toISOString(),
    ...overrides,
  };
}

export function buildMockAccount(overrides = {}) {
  const now = new Date().toISOString();
  return {
    accountId: 'acct-e2e-ad-test',
    email: 'ad-test@example.invalid',
    emailVerifiedAtIso: now,
    displayName: 'Ad Test User',
    handle: 'ad_test_user',
    status: 'active',
    hasPremiumEntitlement: false,
    syncEpoch: 1,
    createdAtIso: now,
    updatedAtIso: now,
    ...overrides,
  };
}

/**
 * Seeds localStorage before the app boots.
 */
export async function seedAdState(page, { premiumState = {} } = {}) {
  const state = buildPremiumState(premiumState);
  await page.addInitScript(
    ({ stateKey, stateVal }) => {
      if (!sessionStorage.getItem('__e2e_ad_state_seeded__')) {
        localStorage.setItem(stateKey, JSON.stringify(stateVal));
        sessionStorage.setItem('__e2e_ad_state_seeded__', '1');
      }
    },
    { stateKey: PREMIUM_STATE_KEY, stateVal: state },
  );
}

/**
 * Mocks Premium backend API routes deterministically so Free Premium and Paid Premium
 * states and transitions work without hitting any live server.
 */
export async function mockPremiumApi(page, initialConfig = {}) {
  const config = {
    authenticated: false,
    hasPremiumEntitlement: false,
    previewModeFreeForAll: true,
    ...initialConfig,
  };
  const apiRequests = [];

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    apiRequests.push({ method: req.method(), pathname });

    const account = config.authenticated
      ? buildMockAccount({ hasPremiumEntitlement: config.hasPremiumEntitlement })
      : null;

    if (pathname === '/api/auth/session') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          authenticated: config.authenticated,
          user: account,
          deviceId: config.authenticated ? 'dev_e2e_ads_1' : null,
          previewModeFreeForAll: config.previewModeFreeForAll,
        }),
      });
      return;
    }

    if (pathname === '/api/entitlements') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          entitlement: config.authenticated
            ? {
                accountId: 'acct-e2e-ad-test',
                hasPremiumEntitlement: config.hasPremiumEntitlement,
                planCode: config.hasPremiumEntitlement ? 'paid_premium' : 'free_preview',
                status: 'active',
                updatedAtIso: new Date().toISOString(),
              }
            : null,
          paymentIntegrationStatus: 'mocked',
          note: 'E2E mock entitlement',
        }),
      });
      return;
    }

    if (pathname === '/api/devices') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ devices: [] }),
      });
      return;
    }

    if (pathname === '/api/sessions') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ sessions: [] }),
      });
      return;
    }

    if (pathname === '/api/leaderboard') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ period: 'weekly', entries: [], page: 1, pageSize: 20, total: 0 }),
      });
      return;
    }

    if (pathname === '/api/community/posts') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ posts: [], page: 1, pageSize: 20, total: 0 }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({ ok: true }),
    });
  });

  return {
    apiRequests,
    update(patch) {
      Object.assign(config, patch);
    },
  };
}

/**
 * Installs a deterministic AdSense mock: records push() calls and optionally
 * marks slots filled or simulates script error. No real network requests.
 */
export async function installAdSenseMock(page, { fillSlots = true, scriptError = false } = {}) {
  await page.addInitScript(
    ({ fill, err }) => {
      window.__adMock = { pushes: [], scriptError: err, fillSlots: fill };
      window.adsbygoogle = window.adsbygoogle || [];
      const origPush = window.adsbygoogle.push.bind(window.adsbygoogle);
      window.adsbygoogle.push = (...args) => {
        window.__adMock.pushes.push({ args, at: Date.now() });
        return origPush(...args);
      };

      if (err) {
        const origCreate = document.createElement.bind(document);
        document.createElement = (tag, ...rest) => {
          const el = origCreate(tag, ...rest);
          if (String(tag).toLowerCase() === 'script') {
            const setAttr = el.setAttribute.bind(el);
            const triggerError = () => {
              try {
                el.onerror?.(new Event('error'));
              } catch {
                // ignore
              }
            };
            el.setAttribute = (name, value) => {
              setAttr(name, value);
              if (name === 'src' && String(value).includes('googlesyndication')) setTimeout(triggerError, 0);
            };
            const desc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
            if (desc?.set) {
              Object.defineProperty(el, 'src', {
                get() {
                  return desc.get?.call(el);
                },
                set(v) {
                  desc.set?.call(el, v);
                  if (String(v).includes('googlesyndication')) setTimeout(triggerError, 0);
                },
                configurable: true,
                enumerable: true,
              });
            }
          }
          return el;
        };
      }

      if (fill) {
        const markFilled = () => {
          document.querySelectorAll('ins.adsbygoogle:not([data-ad-status])').forEach((ins) => {
            ins.setAttribute('data-ad-status', 'filled');
            ins.style.display = 'inline-block';
            ins.style.width = '300px';
            ins.style.height = '250px';
          });
        };
        const observer = new MutationObserver(markFilled);
        const start = () => {
          markFilled();
          observer.observe(document.documentElement, { childList: true, subtree: true });
        };
        if (document.documentElement) start();
        else document.addEventListener('DOMContentLoaded', start, { once: true });
      }
    },
    { fill: fillSlots, err: scriptError },
  );
}

export async function blockRealAdRequests(page) {
  const blockedRequests = [];
  const patterns = [
    '**/*googlesyndication*/**',
    '**/*adtrafficquality*/**',
    '**/*doubleclick*/**',
    '**/*googletagservices*/**',
    '**/*googleadservices*/**',
  ];
  for (const pattern of patterns) {
    await page.route(pattern, (route) => {
      blockedRequests.push(route.request().url());
      return route.abort('blockedbyclient');
    });
  }
  return { blockedRequests };
}

export async function readAdStateFromPage(page) {
  return page.evaluate(
    ({ stateKey }) => {
      let state = null;
      try {
        state = JSON.parse(localStorage.getItem(stateKey) || 'null');
      } catch {
        // ignore
      }
      return {
        premiumModeEnabled: state?.premiumModeEnabled ?? false,
        adConsentGranted: state?.adConsentGranted ?? false,
        adConsentState: state?.adConsentState ?? 'unknown',
        adConsentDecidedAtIso: state?.adConsentDecidedAtIso ?? null,
        adMockPushes: window.__adMock?.pushes?.length ?? 0,
        adScriptCount: document.querySelectorAll('script[data-meridian-adsense="true"]').length,
      };
    },
    { stateKey: PREMIUM_STATE_KEY },
  );
}
