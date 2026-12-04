import type { PwaInstallPort } from '../../application/ports';
import {
  detectPwaBrowser,
  detectPwaPlatform,
  normalizeInstallOutcome,
  resolveInstallEnvironment,
  resolveInstallOffer,
  type PwaInstallOutcome,
  type PwaInstallState,
} from '../../domain/pwaContracts';

export const INSTALL_DISMISS_STORAGE_KEY = 'vossan_pwa_install_dismissed_at_v1';

export interface PwaInstallPromptEventLike {
  preventDefault?: () => void;
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome?: string; platform?: string }>;
}

export interface PwaInstallUserAgentDataLike {
  platform?: string;
  mobile?: boolean;
  brands?: ReadonlyArray<{ brand?: string } | string>;
}

export interface PwaInstallNavigatorLike {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
  userAgentData?: PwaInstallUserAgentDataLike;
}

export interface PwaInstallWindowLike {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
}

export interface PwaInstallMediaQueryLike {
  matches: boolean;
  addEventListener?(type: 'change', listener: () => void): void;
  removeEventListener?(type: 'change', listener: () => void): void;
}

export interface PwaInstallStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface PwaInstallControllerOptions {
  window?: PwaInstallWindowLike | null;
  navigator?: PwaInstallNavigatorLike | null;
  storage?: PwaInstallStorageLike | null;
  matchMedia?: ((query: string) => PwaInstallMediaQueryLike | null) | null;
  now?: () => number;
}

function resolveDefaultWindow(): PwaInstallWindowLike | null {
  return typeof window !== 'undefined' ? (window as unknown as PwaInstallWindowLike) : null;
}

function resolveDefaultNavigator(): PwaInstallNavigatorLike | null {
  return typeof navigator !== 'undefined' ? (navigator as unknown as PwaInstallNavigatorLike) : null;
}

function resolveDefaultStorage(): PwaInstallStorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private mode or storage-disabled contexts
  }
  return null;
}

/**
 * Platform-aware PWA installation controller (L2 Infrastructure).
 *
 * Safety invariants:
 * - `prompt()` is only ever called from `promptInstall()`, i.e. an explicit user click.
 * - The captured `beforeinstallprompt` event is single-use and cleared before awaiting.
 * - iOS never attempts a native prompt; it reports a manual-guide offer instead.
 * - Promotion is hidden when installed and while a dismissal cooldown is active.
 * - No authentication, entitlement, or Premium state is read or written here.
 */
export class PwaInstallController implements PwaInstallPort {
  private readonly windowRef: PwaInstallWindowLike | null;
  private readonly navigatorRef: PwaInstallNavigatorLike | null;
  private readonly storageRef: PwaInstallStorageLike | null;
  private readonly matchMediaRef: ((query: string) => PwaInstallMediaQueryLike | null) | null;
  private readonly nowFn: () => number;
  private readonly listeners = new Set<(state: PwaInstallState) => void>();

  private started = false;
  private disposed = false;
  private platform: PwaInstallState['platform'] = 'unknown';
  private browser: PwaInstallState['browser'] = 'other';
  private isInstalled = false;
  private dismissedAtMs: number | null = null;
  private lastOutcome: PwaInstallOutcome | null = null;
  private deferredPrompt: PwaInstallPromptEventLike | null = null;
  private standaloneQuery: PwaInstallMediaQueryLike | null = null;
  private minimalUiQuery: PwaInstallMediaQueryLike | null = null;
  private cleanupHandlers: Array<() => void> = [];

  private readonly onBeforeInstallPrompt = (event: unknown): void => {
    const promptEvent = event as PwaInstallPromptEventLike | null;
    if (!promptEvent || typeof promptEvent.prompt !== 'function') return;
    try {
      promptEvent.preventDefault?.();
    } catch {
      // Some embedded webviews expose a non-standard event; keep going.
    }
    if (this.isInstalled) return;
    this.deferredPrompt = promptEvent;
    this.lastOutcome = null;
    this.emit();
  };

  private readonly onAppInstalled = (): void => {
    this.isInstalled = true;
    this.deferredPrompt = null;
    this.dismissedAtMs = null;
    this.writeDismissedAtMs(null);
    this.emit();
  };

  private readonly onDisplayModeChange = (): void => {
    this.refreshEnvironment();
    this.emit();
  };

  constructor(options: PwaInstallControllerOptions = {}) {
    this.windowRef = options.window !== undefined ? options.window : resolveDefaultWindow();
    this.navigatorRef = options.navigator !== undefined ? options.navigator : resolveDefaultNavigator();
    this.storageRef = options.storage !== undefined ? options.storage : resolveDefaultStorage();
    this.matchMediaRef =
      options.matchMedia !== undefined
        ? options.matchMedia
        : typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? (query) => window.matchMedia(query) as unknown as PwaInstallMediaQueryLike
          : null;
    this.nowFn = options.now ?? (() => Date.now());
    this.dismissedAtMs = this.readDismissedAtMs();
    this.refreshEnvironment();
  }

  private nowMs(): number {
    return this.nowFn();
  }

  private readDismissedAtMs(): number | null {
    if (!this.storageRef) return null;
    try {
      const raw = this.storageRef.getItem(INSTALL_DISMISS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  private writeDismissedAtMs(ts: number | null): void {
    if (!this.storageRef) return;
    try {
      if (ts === null) {
        this.storageRef.removeItem?.(INSTALL_DISMISS_STORAGE_KEY);
        if (!this.storageRef.removeItem) {
          this.storageRef.setItem(INSTALL_DISMISS_STORAGE_KEY, '0');
        }
        return;
      }
      this.storageRef.setItem(INSTALL_DISMISS_STORAGE_KEY, String(ts));
    } catch {
      // Ignore quota or private-mode restrictions
    }
  }

  private refreshEnvironment(): void {
    const nav = this.navigatorRef;
    const standalone = Boolean(this.standaloneQuery?.matches);
    const minimalUi = Boolean(this.minimalUiQuery?.matches);
    const environment = resolveInstallEnvironment({
      displayModeStandalone: standalone,
      displayModeMinimalUi: minimalUi,
      navigatorStandalone: nav?.standalone === true,
    });
    this.isInstalled = environment.isInstalled;
    if (environment.isInstalled) {
      this.deferredPrompt = null;
    }

    if (!nav) {
      this.platform = 'unknown';
      this.browser = 'other';
      return;
    }

    const userAgentData = nav.userAgentData;
    const brands = (userAgentData?.brands ?? []).map((brand) =>
      typeof brand === 'string' ? brand : brand.brand ?? '',
    );
    const input = {
      userAgent: nav.userAgent,
      platform: nav.platform,
      maxTouchPoints: nav.maxTouchPoints,
      userAgentDataPlatform: userAgentData?.platform,
      userAgentDataMobile: userAgentData?.mobile,
      userAgentDataBrands: brands,
    };
    this.platform = detectPwaPlatform(input);
    this.browser = detectPwaBrowser(input);
  }

  private snapshot(): PwaInstallState {
    return {
      platform: this.platform,
      browser: this.browser,
      isInstalled: this.isInstalled,
      canNativeInstall: Boolean(this.deferredPrompt),
      dismissedAtMs: this.dismissedAtMs,
      offer: resolveInstallOffer({
        isInstalled: this.isInstalled,
        platform: this.platform,
        browser: this.browser,
        hasNativePrompt: Boolean(this.deferredPrompt),
        dismissedAtMs: this.dismissedAtMs,
        nowMs: this.nowMs(),
      }),
      lastOutcome: this.lastOutcome,
    };
  }

  private emit(): void {
    const state = this.snapshot();
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  getInstallState(): PwaInstallState {
    return this.snapshot();
  }

  subscribeInstallState(listener: (state: PwaInstallState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;

    if (this.matchMediaRef) {
      try {
        this.standaloneQuery = this.matchMediaRef('(display-mode: standalone)');
        this.minimalUiQuery = this.matchMediaRef('(display-mode: minimal-ui)');
      } catch {
        this.standaloneQuery = null;
        this.minimalUiQuery = null;
      }
    }

    this.refreshEnvironment();

    const win = this.windowRef;
    if (win) {
      win.addEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
      win.addEventListener('appinstalled', this.onAppInstalled);
      this.cleanupHandlers.push(() => {
        win.removeEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
        win.removeEventListener('appinstalled', this.onAppInstalled);
      });
    }

    for (const query of [this.standaloneQuery, this.minimalUiQuery]) {
      if (!query?.addEventListener) continue;
      query.addEventListener('change', this.onDisplayModeChange);
      this.cleanupHandlers.push(() => {
        query.removeEventListener?.('change', this.onDisplayModeChange);
      });
    }

    this.emit();
  }

  /**
   * Triggers the captured native install prompt. MUST only be invoked from an
   * explicit user gesture. Never fabricates a prompt on iOS or unsupported browsers.
   */
  async promptInstall(): Promise<PwaInstallOutcome> {
    if (this.isInstalled || !this.deferredPrompt) {
      return 'unavailable';
    }

    // The browser event is single-use; clear it before awaiting so a double
    // click cannot call prompt() twice.
    const promptEvent = this.deferredPrompt;
    this.deferredPrompt = null;
    this.emit();

    try {
      await promptEvent.prompt();
      const choice = promptEvent.userChoice ? await promptEvent.userChoice : null;
      const outcome = normalizeInstallOutcome(choice);

      if (outcome === 'accepted') {
        this.isInstalled = true;
        this.dismissedAtMs = null;
        this.writeDismissedAtMs(null);
      } else if (outcome === 'dismissed') {
        this.dismissedAtMs = this.nowMs();
        this.writeDismissedAtMs(this.dismissedAtMs);
      }

      this.lastOutcome = outcome;
      this.emit();
      return outcome;
    } catch {
      this.lastOutcome = 'failed';
      this.emit();
      return 'failed';
    }
  }

  dismissPromotion(): void {
    this.dismissedAtMs = this.nowMs();
    this.writeDismissedAtMs(this.dismissedAtMs);
    this.emit();
  }

  dispose(): void {
    this.disposed = true;
    for (const fn of this.cleanupHandlers) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
    this.cleanupHandlers = [];
    this.deferredPrompt = null;
    this.listeners.clear();
  }
}
