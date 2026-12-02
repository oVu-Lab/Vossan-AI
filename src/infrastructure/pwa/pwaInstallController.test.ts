import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PwaInstallController,
  type PwaInstallMediaQueryLike,
  type PwaInstallNavigatorLike,
  type PwaInstallStorageLike,
  type PwaInstallWindowLike,
} from './pwaInstallController';

const ANDROID_CHROME: PwaInstallNavigatorLike = {
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  platform: 'Linux armv8l',
  maxTouchPoints: 5,
  userAgentData: {
    platform: 'Android',
    mobile: true,
    brands: [{ brand: 'Chromium' }, { brand: 'Google Chrome' }],
  },
};

const IOS_SAFARI: PwaInstallNavigatorLike = {
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  platform: 'iPhone',
  maxTouchPoints: 5,
};

const IOS_CHROME: PwaInstallNavigatorLike = {
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1',
  platform: 'iPhone',
  maxTouchPoints: 5,
};

function createFakeWindow(): PwaInstallWindowLike & {
  dispatch(type: string, event: unknown): void;
  listenerCount(type: string): number;
} {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  return {
    addEventListener(type, listener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type, event) {
      for (const listener of listeners.get(type) ?? []) {
        listener(event);
      }
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

function createMediaQuery(initial: boolean): PwaInstallMediaQueryLike & {
  setMatches(value: boolean): void;
  listenerCount(): number;
} {
  const listeners = new Set<() => void>();
  const query = {
    matches: initial,
    addEventListener(_type: 'change', listener: () => void) {
      listeners.add(listener);
    },
    removeEventListener(_type: 'change', listener: () => void) {
      listeners.delete(listener);
    },
    setMatches(value: boolean) {
      query.matches = value;
      for (const listener of listeners) listener();
    },
    listenerCount() {
      return listeners.size;
    },
  };
  return query;
}

function createMatchMedia(standalone = false, minimalUi = false) {
  const standaloneQuery = createMediaQuery(standalone);
  const minimalUiQuery = createMediaQuery(minimalUi);
  return {
    standaloneQuery,
    minimalUiQuery,
    matchMedia: (query: string): PwaInstallMediaQueryLike | null => {
      if (query.includes('standalone')) return standaloneQuery;
      if (query.includes('minimal-ui')) return minimalUiQuery;
      return null;
    },
  };
}

function createMemoryStorage(): PwaInstallStorageLike & { raw(key: string): string | null } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    raw: (key) => map.get(key) ?? null,
  };
}

function createPromptEvent(
  outcome: 'accepted' | 'dismissed' | 'unknown' | 'throw' | 'reject-choice',
) {
  const calls = { prompt: 0, preventDefault: 0 };
  const event = {
    preventDefault() {
      calls.preventDefault += 1;
    },
    async prompt() {
      calls.prompt += 1;
      if (outcome === 'throw') {
        throw new Error('native prompt unavailable');
      }
    },
    userChoice:
      outcome === 'reject-choice'
        ? Promise.reject(new Error('choice failed'))
        : Promise.resolve({ outcome: outcome === 'unknown' ? 'something-else' : outcome, platform: 'web' }),
  };
  return { event, calls };
}

function createController(
  overrides: {
    navigator?: PwaInstallNavigatorLike;
    window?: ReturnType<typeof createFakeWindow>;
    storage?: ReturnType<typeof createMemoryStorage>;
    media?: ReturnType<typeof createMatchMedia>;
    now?: () => number;
  } = {},
) {
  const win = overrides.window ?? createFakeWindow();
  const storage = overrides.storage ?? createMemoryStorage();
  const media = overrides.media ?? createMatchMedia();
  const controller = new PwaInstallController({
    window: win,
    navigator: overrides.navigator ?? ANDROID_CHROME,
    storage,
    matchMedia: media.matchMedia,
    now: overrides.now ?? (() => 1_700_000_000_000),
  });
  return { controller, win, storage, media };
}

describe('PwaInstallController', () => {
  it('detects standalone launch and hides all install promotion', () => {
    const media = createMatchMedia(true);
    const { controller } = createController({ media });
    controller.start();

    const state = controller.getInstallState();
    assert.equal(state.isInstalled, true);
    assert.equal(state.canNativeInstall, false);
    assert.equal(state.offer.kind, 'hidden');
    assert.equal(state.offer.reason, 'already_installed');
  });

  it('captures beforeinstallprompt, prevents the browser default, and exposes a native action', () => {
    const { controller, win } = createController();
    controller.start();

    const { event, calls } = createPromptEvent('accepted');
    win.dispatch('beforeinstallprompt', event);

    const state = controller.getInstallState();
    assert.equal(calls.preventDefault, 1);
    assert.equal(state.platform, 'android');
    assert.equal(state.browser, 'chromium');
    assert.equal(state.canNativeInstall, true);
    assert.equal(state.offer.kind, 'native_prompt');
    assert.equal(state.offer.reason, 'native_prompt_available');
  });

  it('never calls prompt() before an explicit user action and handles acceptance', async () => {
    const { controller, win } = createController();
    controller.start();
    const { event, calls } = createPromptEvent('accepted');
    win.dispatch('beforeinstallprompt', event);

    assert.equal(calls.prompt, 0, 'prompt must not run on event capture');

    const outcome = await controller.promptInstall();
    assert.equal(calls.prompt, 1);
    assert.equal(outcome, 'accepted');
    assert.equal(controller.getInstallState().isInstalled, true);
    assert.equal(controller.getInstallState().offer.kind, 'hidden');
    assert.equal(controller.getInstallState().lastOutcome, 'accepted');
  });

  it('handles dismissal and persists a cooldown that survives a new controller instance', async () => {
    const storage = createMemoryStorage();
    const { controller, win } = createController({ storage });
    controller.start();
    win.dispatch('beforeinstallprompt', createPromptEvent('dismissed').event);

    const outcome = await controller.promptInstall();
    assert.equal(outcome, 'dismissed');
    assert.equal(controller.getInstallState().offer.kind, 'hidden');
    assert.equal(controller.getInstallState().offer.reason, 'recently_dismissed');
    assert.equal(storage.raw('vossan_pwa_install_dismissed_at_v1'), '1700000000000');

    const restarted = createController({ storage });
    restarted.controller.start();
    assert.equal(restarted.controller.getInstallState().offer.reason, 'recently_dismissed');
  });

  it('handles prompt failure and malformed user choice without persisting a cooldown', async () => {
    const throwing = createController();
    throwing.controller.start();
    throwing.win.dispatch('beforeinstallprompt', createPromptEvent('throw').event);

    assert.equal(await throwing.controller.promptInstall(), 'failed');
    assert.equal(throwing.controller.getInstallState().lastOutcome, 'failed');
    assert.equal(throwing.controller.getInstallState().canNativeInstall, false);
    assert.equal(throwing.storage.raw('vossan_pwa_install_dismissed_at_v1'), null);

    const malformed = createController();
    malformed.controller.start();
    malformed.win.dispatch('beforeinstallprompt', createPromptEvent('unknown').event);
    assert.equal(await malformed.controller.promptInstall(), 'failed');
  });

  it('returns unavailable when no native event exists and never fakes an iOS prompt', async () => {
    const android = createController();
    android.controller.start();
    assert.equal(await android.controller.promptInstall(), 'unavailable');

    const iosSafari = createController({ navigator: IOS_SAFARI });
    iosSafari.controller.start();
    assert.equal(iosSafari.controller.getInstallState().offer.kind, 'ios_safari_guide');
    assert.equal(await iosSafari.controller.promptInstall(), 'unavailable');

    const iosChrome = createController({ navigator: IOS_CHROME });
    iosChrome.controller.start();
    assert.equal(iosChrome.controller.getInstallState().platform, 'ios_other_browser');
    assert.equal(iosChrome.controller.getInstallState().offer.kind, 'ios_browser_guide');
    assert.equal(await iosChrome.controller.promptInstall(), 'unavailable');
  });

  it('hides promotion after appinstalled and after entering standalone display mode', () => {
    const appInstalled = createController();
    appInstalled.controller.start();
    appInstalled.win.dispatch('beforeinstallprompt', createPromptEvent('accepted').event);
    assert.equal(appInstalled.controller.getInstallState().canNativeInstall, true);
    appInstalled.win.dispatch('appinstalled', {});
    assert.equal(appInstalled.controller.getInstallState().isInstalled, true);
    assert.equal(appInstalled.controller.getInstallState().offer.kind, 'hidden');

    const displayMode = createController();
    displayMode.controller.start();
    displayMode.win.dispatch('beforeinstallprompt', createPromptEvent('accepted').event);
    displayMode.media.standaloneQuery.setMatches(true);
    assert.equal(displayMode.controller.getInstallState().isInstalled, true);
    assert.equal(displayMode.controller.getInstallState().offer.kind, 'hidden');
  });

  it('dismissPromotion records a cooldown and removes the action immediately', () => {
    const { controller, win, storage } = createController();
    controller.start();
    win.dispatch('beforeinstallprompt', createPromptEvent('accepted').event);

    controller.dismissPromotion();
    const state = controller.getInstallState();
    assert.equal(state.offer.kind, 'hidden');
    assert.equal(state.offer.reason, 'recently_dismissed');
    assert.equal(storage.raw('vossan_pwa_install_dismissed_at_v1'), '1700000000000');
  });

  it('dispose removes window and display-mode listeners', () => {
    const { controller, win, media } = createController();
    controller.start();
    assert.equal(win.listenerCount('beforeinstallprompt'), 1);
    assert.equal(win.listenerCount('appinstalled'), 1);
    assert.equal(media.standaloneQuery.listenerCount(), 1);

    controller.dispose();
    assert.equal(win.listenerCount('beforeinstallprompt'), 0);
    assert.equal(win.listenerCount('appinstalled'), 0);
    assert.equal(media.standaloneQuery.listenerCount(), 0);
  });
});
