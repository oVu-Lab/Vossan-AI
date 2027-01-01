import { resolveThemeColor } from '../../../domain/pwaContracts';

// Register before the app's global chunk-reload listener. A failed optional
// module must reject into its local fallback without discarding the session.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('vite:preloadError', event => {
    const error = (event as Event & { payload?: Error }).payload;
    if (/^\/(?:welcome\/?)?$/.test(window.location.pathname) &&
        /\/(?:WelcomeLiveDemo|welcome-(?:demo|stage|fx|blueprints))-[\w-]+\.js/i.test(error?.message ?? '')) {
      event.stopImmediatePropagation();
    }
  });
}

// Public pages don't load the private workspace repository. This module is part
// of the public entry, so it also restores a hard reload after following a link.
const THEME_KEY = 'vossan_wx_theme';
export function applyPublicTheme(dark: boolean, persist = true) {
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolveThemeColor(dark));
  if (persist) {
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch { /* memory only */ }
  }
}

if (typeof window !== 'undefined' && /^\/(?:(welcome|about|pricing|contact|features|legal)(?:\/|$)|$)/.test(window.location?.pathname)) {
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === 'dark' || value === 'light') applyPublicTheme(value === 'dark', false);
  } catch { /* keep the initial site theme */ }
}

let welcomeCssPromise: Promise<void> | null = null;

function markFailed(): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-wx-css', 'failed');
  }
}

export function ensureWelcomeStylesheet(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  const existing = document.querySelector<HTMLLinkElement>('link[data-route-css="welcome"]');
  if (existing?.sheet) return Promise.resolve();
  if (welcomeCssPromise) return welcomeCssPromise;

  const metaHref = document.querySelector<HTMLMetaElement>('meta[name="wx-route-css"]')?.content?.trim();
  if (!metaHref && !existing) {
    if (import.meta.env?.DEV) {
      welcomeCssPromise = import('./welcome.css').then(
        () => undefined,
        () => {
          markFailed();
        },
      );
      return welcomeCssPromise;
    }
    markFailed();
    return Promise.resolve();
  }

  welcomeCssPromise = new Promise<void>((resolve) => {
    const link = existing ?? document.createElement('link');
    let settled = false;
    const done = (failed: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      link.removeEventListener('load', onLoad);
      link.removeEventListener('error', onError);
      if (failed) markFailed();
      resolve();
    };
    const onLoad = () => done(false);
    const onError = () => done(true);
    const timer = window.setTimeout(() => done(!link.sheet), 3000);

    if (link.sheet) {
      done(false);
      return;
    }
    link.addEventListener('load', onLoad);
    link.addEventListener('error', onError);
    if (!existing && metaHref) {
      link.rel = 'stylesheet';
      link.href = metaHref;
      link.setAttribute('data-route-css', 'welcome');
      document.head.appendChild(link);
    }
  });

  return welcomeCssPromise;
}
