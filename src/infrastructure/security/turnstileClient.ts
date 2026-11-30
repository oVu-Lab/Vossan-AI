/**
 * Cloudflare Turnstile Client-Side Integration (L2 Infrastructure).
 *
 * Security & Architecture invariants:
 * - Lazy-loads `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`
 *   ONLY when `VITE_TURNSTILE_SITE_KEY` is configured and a protected `/api/ai/*` request
 *   requires or challenges with Turnstile.
 * - Free local-first mode and local development without a site key make zero requests
 *   to `challenges.cloudflare.com`.
 * - Single-use tokens are never cached across requests; every execution resets the widget
 *   before/after consumption and handles expiry, error, and timeout callbacks cleanly.
 */

export const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export type TurnstileTokenProvider = (options: {
  action: string;
  forceRefresh?: boolean;
}) => Promise<string | undefined>;

export interface TurnstileRenderOptions {
  sitekey: string;
  action?: string;
  execution?: 'render' | 'execute';
  appearance?: 'always' | 'execute' | 'interaction-only';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: (errorCode?: string) => void;
  'timeout-callback'?: () => void;
}

export interface TurnstileGlobalApi {
  render(container: HTMLElement | string, options: TurnstileRenderOptions): string;
  execute(container?: HTMLElement | string | null, options?: TurnstileRenderOptions): void;
  reset(widgetId?: string): void;
  remove?(widgetId?: string): void;
}

export interface TurnstileClientOptions {
  siteKey?: string;
  timeoutMs?: number;
  getTurnstileApi?: () => TurnstileGlobalApi | undefined;
  loadScript?: () => Promise<void>;
  ensureContainer?: () => HTMLElement;
}

export function readConfiguredTurnstileSiteKey(): string {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    const raw = metaEnv?.VITE_TURNSTILE_SITE_KEY;
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw.trim();
    }
  } catch {
    // Ignore in non-Vite environments
  }
  if (typeof process !== 'undefined' && process.env) {
    const raw = process.env.VITE_TURNSTILE_SITE_KEY;
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw.trim();
    }
  }
  return '';
}

let scriptLoadPromise: Promise<void> | null = null;

function defaultLoadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Turnstile browser runtime is unavailable.'));
  }
  const win = window as unknown as { turnstile?: TurnstileGlobalApi };
  if (win.turnstile) {
    return Promise.resolve();
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src^="${TURNSTILE_SCRIPT_URL.split('?')[0]}"]`,
    );
    if (existing) {
      if (win.turnstile) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptLoadPromise = null;
          reject(new Error('Failed to load Cloudflare Turnstile verification script.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener(
      'error',
      () => {
        scriptLoadPromise = null;
        reject(new Error('Failed to load Cloudflare Turnstile verification script.'));
      },
      { once: true },
    );
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

function defaultEnsureContainer(): HTMLElement {
  if (typeof document === 'undefined') {
    throw new Error('Document is unavailable for Turnstile widget rendering.');
  }
  const existing = document.getElementById('vossan-turnstile-host');
  if (existing) return existing;
  const el = document.createElement('div');
  el.id = 'vossan-turnstile-host';
  el.style.position = 'fixed';
  el.style.bottom = '16px';
  el.style.right = '16px';
  el.style.zIndex = '60';
  document.body.appendChild(el);
  return el;
}

export function createTurnstileTokenProvider(
  options: TurnstileClientOptions = {},
): TurnstileTokenProvider {
  const siteKey = (options.siteKey ?? readConfiguredTurnstileSiteKey()).trim();
  const timeoutMs = options.timeoutMs ?? 20_000;
  const getApi =
    options.getTurnstileApi ??
    (() =>
      typeof window !== 'undefined'
        ? (window as unknown as { turnstile?: TurnstileGlobalApi }).turnstile
        : undefined);
  const loadScript = options.loadScript ?? defaultLoadTurnstileScript;
  const ensureContainer = options.ensureContainer ?? defaultEnsureContainer;

  let widgetId: string | null = null;
  let pendingResolve: ((token: string) => void) | null = null;
  let pendingReject: ((err: Error) => void) | null = null;
  let inFlightPromise: Promise<string> | null = null;

  const clearPending = () => {
    pendingResolve = null;
    pendingReject = null;
    inFlightPromise = null;
  };

  return async ({ action, forceRefresh }) => {
    if (!siteKey) {
      return undefined;
    }

    if (inFlightPromise && !forceRefresh) {
      return inFlightPromise;
    }

    await loadScript();
    const api = getApi();
    if (!api) {
      throw new Error('Cloudflare Turnstile verification widget is unavailable.');
    }

    const container = ensureContainer();

    inFlightPromise = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        const rej = pendingReject;
        clearPending();
        if (widgetId) {
          try {
            api.reset(widgetId);
          } catch {
            // ignore reset failures
          }
        }
        rej?.(new Error('Human verification timed out. Please try again.'));
      }, timeoutMs);

      pendingResolve = (token: string) => {
        clearTimeout(timer);
        clearPending();
        if (widgetId) {
          try {
            api.reset(widgetId);
          } catch {
            // ignore reset failures
          }
        }
        resolve(token);
      };

      pendingReject = (err: Error) => {
        clearTimeout(timer);
        clearPending();
        if (widgetId) {
          try {
            api.reset(widgetId);
          } catch {
            // ignore reset failures
          }
        }
        reject(err);
      };

      if (!widgetId) {
        widgetId = api.render(container, {
          sitekey: siteKey,
          action,
          execution: 'execute',
          appearance: 'interaction-only',
          callback: (token: string) => {
            pendingResolve?.(token);
          },
          'expired-callback': () => {
            pendingReject?.(new Error('Verification token expired. Please try again.'));
          },
          'error-callback': (code?: string) => {
            pendingReject?.(
              new Error(
                code
                  ? `Human verification failed (${code}). Please retry.`
                  : 'Human verification failed. Please retry.',
              ),
            );
          },
          'timeout-callback': () => {
            pendingReject?.(new Error('Human verification timed out. Please retry.'));
          },
        });
      } else {
        try {
          api.reset(widgetId);
        } catch {
          // ignore reset failures
        }
      }

      try {
        api.execute(widgetId, { sitekey: siteKey, action });
      } catch (err) {
        pendingReject?.(
          err instanceof Error
            ? err
            : new Error('Unable to start human verification challenge.'),
        );
      }
    });

    return inFlightPromise;
  };
}
