import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  DEFAULT_INSTALL_DISMISS_COOLDOWN_MS,
  PWA_THEME_COLOR_DARK,
  PWA_THEME_COLOR_LIGHT,
  describeStoragePersistenceGuidance,
  detectPwaBrowser,
  detectPwaPlatform,
  isNeverCacheUrl,
  isSensitiveApiPath,
  isStandaloneDisplayMode,
  normalizeInstallOutcome,
  resolveThemeColor,
  resolveInstallEnvironment,
  resolveInstallOffer,
  shouldShowInstallPrompt,
  validateSwMessage,
  validateWebAppManifest,
} from './pwaContracts';

describe('PWA Domain Contracts & Security Predicates', () => {
  it('detects iOS Safari, iPadOS desktop-class Safari, third-party iOS browsers, Android, and Desktop', () => {
    assert.equal(
      detectPwaPlatform({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      }),
      'ios_safari',
    );
    assert.equal(
      detectPwaPlatform({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
      'ios_safari',
    );
    assert.equal(
      detectPwaPlatform({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1',
      }),
      'ios_other_browser',
    );
    assert.equal(
      detectPwaPlatform({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
      }),
      'android',
    );
    assert.equal(
      detectPwaPlatform({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
      'desktop',
    );
  });

  it('detects standalone display mode across standard matchMedia and iOS navigator.standalone', () => {
    assert.equal(isStandaloneDisplayMode({ displayModeStandalone: true }), true);
    assert.equal(isStandaloneDisplayMode({ displayModeStandalone: false, navigatorStandalone: true }), true);
    assert.equal(isStandaloneDisplayMode({ displayModeStandalone: false, displayModeMinimalUi: true }), true);
    assert.equal(isStandaloneDisplayMode({ displayModeStandalone: false, navigatorStandalone: false }), false);
  });

  it('uses User-Agent Client Hints platform data when the UA string is unavailable', () => {
    assert.equal(detectPwaPlatform({ userAgent: '', userAgentDataPlatform: 'Android' }), 'android');
    assert.equal(detectPwaPlatform({ userAgent: '', userAgentDataPlatform: 'iOS' }), 'ios_safari');
    assert.equal(detectPwaPlatform({ userAgent: '', userAgentDataPlatform: 'macOS' }), 'desktop');
    assert.equal(detectPwaPlatform({ userAgent: '', userAgentDataPlatform: 'Windows' }), 'desktop');
    assert.equal(detectPwaPlatform({ userAgent: '', userAgentDataPlatform: 'Chrome OS' }), 'desktop');
    assert.equal(detectPwaPlatform({ userAgent: '' }), 'unknown');
  });

  it('classifies Chromium, Safari, Firefox, and iOS third-party browsers', () => {
    const chromeDesktop =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
    const edgeDesktop =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0';
    const firefoxDesktop =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0';
    const safariDesktop =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
    const crios =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1';
    const fxios =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/125.0 Mobile/15E148 Safari/605.1.15';

    assert.equal(detectPwaBrowser({ userAgent: chromeDesktop, platform: 'MacIntel' }), 'chromium');
    assert.equal(detectPwaBrowser({ userAgent: edgeDesktop, platform: 'Win32' }), 'chromium');
    assert.equal(detectPwaBrowser({ userAgent: firefoxDesktop, platform: 'Win32' }), 'firefox');
    assert.equal(detectPwaBrowser({ userAgent: safariDesktop, platform: 'MacIntel' }), 'safari');
    assert.equal(detectPwaBrowser({ userAgent: crios }), 'chromium');
    assert.equal(detectPwaBrowser({ userAgent: fxios }), 'firefox');
    assert.equal(
      detectPwaBrowser({
        userAgent: '',
        userAgentDataPlatform: 'Android',
        userAgentDataBrands: ['Chromium', 'Google Chrome'],
      }),
      'chromium',
    );
    assert.equal(detectPwaBrowser({ userAgent: 'CustomAgent/1.0' }), 'other');
  });

  it('resolves installed/display-mode state from standalone, minimal-ui, and iOS flags', () => {
    assert.deepEqual(resolveInstallEnvironment({ displayModeStandalone: true }), {
      isInstalled: true,
      displayMode: 'standalone',
    });
    assert.deepEqual(resolveInstallEnvironment({ displayModeStandalone: false, displayModeMinimalUi: true }), {
      isInstalled: true,
      displayMode: 'minimal-ui',
    });
    assert.deepEqual(resolveInstallEnvironment({ displayModeStandalone: false, navigatorStandalone: true }), {
      isInstalled: true,
      displayMode: 'standalone',
    });
    assert.deepEqual(resolveInstallEnvironment({ displayModeStandalone: false }), {
      isInstalled: false,
      displayMode: 'browser',
    });
  });

  it('resolves a single install offer across native, iOS manual, cooldown, and unsupported states', () => {
    const now = 1_700_000_000_000;
    const base = {
      isInstalled: false,
      platform: 'android' as const,
      browser: 'chromium' as const,
      hasNativePrompt: true,
      dismissedAtMs: null,
      nowMs: now,
    };

    assert.deepEqual(resolveInstallOffer({ ...base, isInstalled: true }), {
      kind: 'hidden',
      reason: 'already_installed',
    });
    assert.deepEqual(resolveInstallOffer({ ...base, dismissedAtMs: now - 1000 }), {
      kind: 'hidden',
      reason: 'recently_dismissed',
    });
    assert.deepEqual(
      resolveInstallOffer({ ...base, dismissedAtMs: now - DEFAULT_INSTALL_DISMISS_COOLDOWN_MS - 1 }),
      { kind: 'native_prompt', reason: 'native_prompt_available' },
    );
    assert.deepEqual(resolveInstallOffer({ ...base, platform: 'ios_safari', browser: 'safari', hasNativePrompt: false }), {
      kind: 'ios_safari_guide',
      reason: 'ios_safari_manual',
    });
    assert.deepEqual(
      resolveInstallOffer({ ...base, platform: 'ios_other_browser', browser: 'chromium', hasNativePrompt: false }),
      { kind: 'ios_browser_guide', reason: 'ios_third_party_browser_manual' },
    );
    assert.deepEqual(resolveInstallOffer({ ...base, browser: 'safari', hasNativePrompt: false }), {
      kind: 'unsupported',
      reason: 'unsupported_browser',
    });
    assert.deepEqual(resolveInstallOffer({ ...base, browser: 'firefox', hasNativePrompt: false }), {
      kind: 'unsupported',
      reason: 'unsupported_browser',
    });
  });

  it('normalizes accepted, dismissed, and failed install outcomes without throwing', () => {
    assert.equal(normalizeInstallOutcome({ outcome: 'accepted', platform: 'web' }), 'accepted');
    assert.equal(normalizeInstallOutcome({ outcome: 'dismissed', platform: 'web' }), 'dismissed');
    assert.equal(normalizeInstallOutcome(null), 'failed');
    assert.equal(normalizeInstallOutcome(undefined), 'failed');
    assert.equal(normalizeInstallOutcome({ outcome: 'unknown' }), 'failed');
    assert.equal(normalizeInstallOutcome('accepted'), 'failed');
  });

  it('never shows install prompt when installed, unavailable, or within cooldown window', () => {
    const now = 1_700_000_000_000;
    assert.equal(
      shouldShowInstallPrompt({
        isInstalled: true,
        canNativeInstall: true,
        platform: 'android',
        dismissedAtMs: null,
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      shouldShowInstallPrompt({
        isInstalled: false,
        canNativeInstall: false,
        platform: 'desktop',
        dismissedAtMs: null,
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      shouldShowInstallPrompt({
        isInstalled: false,
        canNativeInstall: true,
        platform: 'android',
        dismissedAtMs: now - 1000,
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      shouldShowInstallPrompt({
        isInstalled: false,
        canNativeInstall: true,
        platform: 'android',
        dismissedAtMs: now - DEFAULT_INSTALL_DISMISS_COOLDOWN_MS - 1,
        nowMs: now,
      }),
      true,
    );
    assert.equal(
      shouldShowInstallPrompt({
        isInstalled: false,
        canNativeInstall: false,
        platform: 'ios_safari',
        dismissedAtMs: null,
        nowMs: now,
      }),
      true,
    );
  });

  it('enforces NetworkOnly security boundaries for all sensitive API paths and external hosts', () => {
    const sensitivePaths = [
      '/api/auth/login',
      '/api/auth/session',
      '/api/billing/checkout',
      '/api/billing/portal',
      '/api/entitlements',
      '/api/sync/push',
      '/api/sync/pull',
      '/api/backups',
      '/api/ai/chat',
      '/api/account/delete',
    ];
    for (const p of sensitivePaths) {
      assert.equal(isSensitiveApiPath(p), true, `Expected ${p} to be sensitive`);
      assert.equal(isNeverCacheUrl(`https://vossan.app${p}`, 'https://vossan.app'), true);
    }

    assert.equal(isNeverCacheUrl('https://generativelanguage.googleapis.com/v1beta/models', 'https://vossan.app'), true);
    assert.equal(isNeverCacheUrl('https://checkout.stripe.com/c/pay/cs_test', 'https://vossan.app'), true);
    assert.equal(isNeverCacheUrl('https://billing.stripe.com/p/session/bps_test', 'https://vossan.app'), true);
    assert.equal(isNeverCacheUrl('https://challenges.cloudflare.com/turnstile/v0/api.js', 'https://vossan.app'), true);

    assert.equal(isSensitiveApiPath('/'), false);
    assert.equal(isSensitiveApiPath('/assets/index.js'), false);
    assert.equal(isNeverCacheUrl('https://vossan.app/assets/index.js', 'https://vossan.app'), false);
    assert.equal(isNeverCacheUrl('https://fonts.googleapis.com/css2?family=Orbitron', 'https://vossan.app'), false);
  });

  it('validates Service Worker messages strictly against allowlist', () => {
    assert.deepEqual(validateSwMessage({ type: 'SKIP_WAITING' }), { type: 'SKIP_WAITING' });
    assert.equal(validateSwMessage({ type: 'CLEAR_ALL_CACHES' }), null);
    assert.equal(validateSwMessage({ type: 'SKIP_WAITING', extra: true }), null);
    assert.equal(validateSwMessage(null), null);
    assert.equal(validateSwMessage('SKIP_WAITING'), null);
  });

  it('resolves dark and light theme-color values and honest iOS storage persistence guidance', () => {
    assert.equal(resolveThemeColor(true), PWA_THEME_COLOR_DARK);
    assert.equal(resolveThemeColor(false), PWA_THEME_COLOR_LIGHT);
    const iosGuidance = describeStoragePersistenceGuidance('ios_safari', false);
    assert.match(iosGuidance, /Safari/i);
    assert.match(iosGuidance, /JSON backup/i);
  });

  it('validates Web App Manifest contract and verifies static PWA assets exist on disk', () => {
    const valid = validateWebAppManifest({
      name: 'Vossan AI — Personal Operating System',
      short_name: 'Vossan',
      start_url: '/',
      display: 'standalone',
      theme_color: '#040812',
      background_color: '#020408',
      icons: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    });
    assert.equal(valid.valid, true, valid.errors.join(', '));

    const invalid = validateWebAppManifest({ name: '', display: 'browser', icons: [] });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.errors.length >= 4);

    // Verify required static PWA files exist in public/
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const file of [
      'pwa-192x192.png',
      'pwa-512x512.png',
      'pwa-maskable-512x512.png',
      'apple-touch-icon.png',
      'icon.svg',
      'offline.html',
    ]) {
      assert.equal(fs.existsSync(path.join(publicDir, file)), true, `Missing public/${file}`);
    }

    // Verify vite.config.ts enforces NetworkOnly for /api/ and prompt registerType
    const viteConfig = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    assert.match(viteConfig, /registerType:\s*['"]prompt['"]/);
    assert.match(viteConfig, /url\.pathname\.startsWith\(['"]\/api\/['"]\)/);
    assert.match(viteConfig, /handler:\s*['"]NetworkOnly['"]/);
    assert.match(viteConfig, /cleanupOutdatedCaches:\s*true/);
    assert.match(viteConfig, /skipWaiting:\s*false/);
  });
});
