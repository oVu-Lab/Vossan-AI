/**
 * Pure PWA Domain Contracts, Platform Detection, Cache Security Predicates,
 * and Update Coordination Types (L0 Domain — zero DOM/browser/DB imports).
 */

export type PwaPlatformKind =
  | 'ios_safari'
  | 'ios_other_browser'
  | 'android'
  | 'desktop'
  | 'unknown';

export interface PwaPlatformInput {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  /**
   * Optional User-Agent Client Hints platform (e.g. "iOS", "Android", "macOS").
   * Chromium exposes this without requiring a full UA string parse.
   */
  userAgentDataPlatform?: string;
  /** Optional User-Agent Client Hints mobile flag. */
  userAgentDataMobile?: boolean;
  /** Optional User-Agent Client Hints brand list. */
  userAgentDataBrands?: readonly string[];
}

export type PwaBrowserKind = 'chromium' | 'safari' | 'firefox' | 'other';

export type PwaBrowserInput = PwaPlatformInput;

export type InstallOfferKind =
  | 'hidden'
  | 'native_prompt'
  | 'ios_safari_guide'
  | 'ios_browser_guide'
  | 'unsupported';

export interface InstallOfferInput {
  isInstalled: boolean;
  platform: PwaPlatformKind;
  browser: PwaBrowserKind;
  hasNativePrompt: boolean;
  dismissedAtMs: number | null;
  nowMs: number;
  cooldownMs?: number;
}

export interface InstallOffer {
  kind: InstallOfferKind;
  reason:
    | 'already_installed'
    | 'recently_dismissed'
    | 'native_prompt_available'
    | 'ios_safari_manual'
    | 'ios_third_party_browser_manual'
    | 'unsupported_browser';
}

export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'failed' | 'unavailable';

export type PwaDisplayMode = 'standalone' | 'minimal-ui' | 'browser';

export interface InstallEnvironmentState {
  isInstalled: boolean;
  displayMode: PwaDisplayMode;
}

export interface StandaloneModeInput {
  displayModeStandalone: boolean;
  displayModeMinimalUi?: boolean;
  navigatorStandalone?: boolean;
}

export interface InstallPromptPolicyInput {
  isInstalled: boolean;
  canNativeInstall: boolean;
  platform: PwaPlatformKind;
  dismissedAtMs: number | null;
  nowMs: number;
  cooldownMs?: number;
}

export interface PwaUpdateState {
  swSupported: boolean;
  registered: boolean;
  offlineReady: boolean;
  needRefresh: boolean;
  applyingUpdate: boolean;
  lastCheckedAtIso: string | null;
  registrationError: string | null;
}

export interface PwaInstallState {
  platform: PwaPlatformKind;
  browser: PwaBrowserKind;
  isInstalled: boolean;
  canNativeInstall: boolean;
  dismissedAtMs: number | null;
  offer: InstallOffer;
  lastOutcome: PwaInstallOutcome | null;
}

export interface StoragePersistenceInfo {
  supported: boolean;
  persisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
  evictionRiskNote: string;
}

export type ValidSwMessage = { type: 'SKIP_WAITING' };

export const DEFAULT_INSTALL_DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const PWA_THEME_COLOR_DARK = '#040812';
export const PWA_THEME_COLOR_LIGHT = '#EEF3F8';

export const SENSITIVE_API_PATH_PREFIXES = [
  '/api/',
] as const;

export const SENSITIVE_EXTERNAL_HOSTS = [
  'generativelanguage.googleapis.com',
  'checkout.stripe.com',
  'billing.stripe.com',
  'api.stripe.com',
  'challenges.cloudflare.com',
  'pagead2.googlesyndication.com',
] as const;

/**
 * Classifies the host platform for honest PWA installation guidance.
 * Detects iPhone/iPad/iPod as well as iPadOS desktop-class Safari
 * (Macintosh UA with MacIntel platform and touch points > 1).
 */
export function detectPwaPlatform(input: PwaPlatformInput): PwaPlatformKind {
  const ua = (input.userAgent || '').trim();
  const lower = ua.toLowerCase();
  const isClassicIos = /iphone|ipad|ipod/.test(lower);
  const isIpadOsDesktopClass =
    (input.platform === 'MacIntel' || /macintosh/.test(lower)) &&
    typeof input.maxTouchPoints === 'number' &&
    input.maxTouchPoints > 1;

  const uaDataPlatform = (input.userAgentDataPlatform || '').trim().toLowerCase();
  const uaDataSaysIos = uaDataPlatform === 'ios' || uaDataPlatform === 'ipados';
  const uaDataSaysAndroid = uaDataPlatform === 'android';

  if (isClassicIos || isIpadOsDesktopClass || uaDataSaysIos) {
    const isThirdPartyIosBrowser = /crios|fxios|edgios|opios|duckduckgo/i.test(ua);
    return isThirdPartyIosBrowser ? 'ios_other_browser' : 'ios_safari';
  }

  if (uaDataSaysAndroid || /android/.test(lower)) {
    return 'android';
  }

  if (
    ua.length > 0 ||
    uaDataPlatform === 'macos' ||
    uaDataPlatform === 'windows' ||
    uaDataPlatform === 'linux' ||
    uaDataPlatform === 'chrome os' ||
    uaDataPlatform === 'chromium'
  ) {
    return 'desktop';
  }

  return 'unknown';
}

/**
 * Classifies the browser engine/family for install guidance.
 * Uses UA Client Hints brands when available, then falls back to UA tokens.
 * This is guidance only — the authoritative signal for native installation is
 * the presence of a real `beforeinstallprompt` event.
 */
export function detectPwaBrowser(input: PwaBrowserInput): PwaBrowserKind {
  const ua = (input.userAgent || '').trim();
  const lower = ua.toLowerCase();
  const platform = detectPwaPlatform(input);

  if (isIosPlatform(platform)) {
    if (/crios|edgios|opios/.test(lower)) return 'chromium';
    if (/fxios/.test(lower)) return 'firefox';
    if (/duckduckgo/.test(lower)) return 'other';
    return 'safari';
  }

  const brands = (input.userAgentDataBrands ?? []).map((brand) => brand.toLowerCase());
  if (brands.some((brand) => brand.includes('chromium') || brand.includes('google chrome'))) {
    return 'chromium';
  }

  if (/edg\//.test(lower) || /opr\//.test(lower) || /samsungbrowser/.test(lower) || /chrome\//.test(lower) || /chromium\//.test(lower)) {
    return 'chromium';
  }
  if (/firefox\//.test(lower)) return 'firefox';
  if (/safari\//.test(lower) && /version\//.test(lower)) return 'safari';

  return 'other';
}

export function isIosPlatform(platform: PwaPlatformKind): boolean {
  return platform === 'ios_safari' || platform === 'ios_other_browser';
}

/**
 * Detects whether the application is currently running in installed standalone mode.
 */
export function isStandaloneDisplayMode(input: StandaloneModeInput): boolean {
  return Boolean(
    input.displayModeStandalone ||
      input.navigatorStandalone === true ||
      input.displayModeMinimalUi,
  );
}

/**
 * Resolves the effective installed/display-mode state used by install promotion.
 */
export function resolveInstallEnvironment(input: StandaloneModeInput): InstallEnvironmentState {
  if (input.displayModeStandalone) {
    return { isInstalled: true, displayMode: 'standalone' };
  }
  if (input.displayModeMinimalUi) {
    return { isInstalled: true, displayMode: 'minimal-ui' };
  }
  if (input.navigatorStandalone === true) {
    return { isInstalled: true, displayMode: 'standalone' };
  }
  return { isInstalled: false, displayMode: 'browser' };
}

/**
 * Single source of truth for what installation affordance (if any) to render.
 * - Never promotes when already installed.
 * - Respects a dismissal cooldown.
 * - iOS always uses an honest manual guide; no native prompt can be triggered.
 * - Chromium only gets a native action once the browser actually fired the event.
 */
export function resolveInstallOffer(input: InstallOfferInput): InstallOffer {
  if (input.isInstalled) {
    return { kind: 'hidden', reason: 'already_installed' };
  }

  if (input.dismissedAtMs !== null) {
    const cooldown = input.cooldownMs ?? DEFAULT_INSTALL_DISMISS_COOLDOWN_MS;
    if (input.nowMs - input.dismissedAtMs < cooldown) {
      return { kind: 'hidden', reason: 'recently_dismissed' };
    }
  }

  if (input.platform === 'ios_safari') {
    return { kind: 'ios_safari_guide', reason: 'ios_safari_manual' };
  }
  if (input.platform === 'ios_other_browser') {
    return { kind: 'ios_browser_guide', reason: 'ios_third_party_browser_manual' };
  }

  if (input.hasNativePrompt && input.browser === 'chromium') {
    return { kind: 'native_prompt', reason: 'native_prompt_available' };
  }

  return { kind: 'unsupported', reason: 'unsupported_browser' };
}

/**
 * Normalizes a `BeforeInstallPromptEvent.userChoice` result or an arbitrary
 * failure value into a safe, exhaustive outcome.
 */
export function normalizeInstallOutcome(raw: unknown): Exclude<PwaInstallOutcome, 'unavailable'> {
  if (raw && typeof raw === 'object') {
    const outcome = (raw as { outcome?: unknown }).outcome;
    if (outcome === 'accepted' || outcome === 'dismissed') {
      return outcome;
    }
  }
  return 'failed';
}

/**
 * Decides whether a proactive install prompt banner should be shown.
 * Never shows when already installed, when installation is unavailable,
 * or within the user's dismissal cooldown window.
 */
export function shouldShowInstallPrompt(input: InstallPromptPolicyInput): boolean {
  const offer = resolveInstallOffer({
    isInstalled: input.isInstalled,
    platform: input.platform,
    browser: input.canNativeInstall ? 'chromium' : 'other',
    hasNativePrompt: input.canNativeInstall,
    dismissedAtMs: input.dismissedAtMs,
    nowMs: input.nowMs,
    cooldownMs: input.cooldownMs,
  });
  return offer.kind !== 'hidden' && offer.kind !== 'unsupported';
}

/**
 * Resolves the browser status-bar / title-bar theme color for the active theme.
 */
export function resolveThemeColor(isDark: boolean): string {
  return isDark ? PWA_THEME_COLOR_DARK : PWA_THEME_COLOR_LIGHT;
}

/**
 * Security predicate: identifies same-origin paths that must ALWAYS use NetworkOnly
 * and NEVER be stored in Cache Storage (auth, billing, entitlement, sync, AI, backups).
 */
export function isSensitiveApiPath(pathname: string): boolean {
  const normalized = pathname.trim().toLowerCase();
  return SENSITIVE_API_PATH_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/**
 * Security predicate: identifies URLs (same-origin API or sensitive external origins)
 * that must never be cached in Service Worker Cache Storage.
 */
export function isNeverCacheUrl(rawUrl: string, appOrigin?: string): boolean {
  try {
    const parsed = new URL(rawUrl, appOrigin ?? 'https://vossan.local');
    if (isSensitiveApiPath(parsed.pathname)) {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    return SENSITIVE_EXTERNAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return true;
  }
}

/**
 * Strict allowlist validator for messages sent to a Service Worker.
 * Rejects arbitrary cache deletion, unknown commands, or malformed payloads.
 */
export function validateSwMessage(message: unknown): ValidSwMessage | null {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return null;
  }
  const record = message as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 1 && record.type === 'SKIP_WAITING') {
    return { type: 'SKIP_WAITING' };
  }
  return null;
}

/**
 * Honest platform-specific guidance about local IndexedDB persistence and eviction.
 */
export function describeStoragePersistenceGuidance(
  platform: PwaPlatformKind,
  persisted: boolean | null,
): string {
  if (isIosPlatform(platform)) {
    return 'On iOS and iPadOS, Safari may clear local browser storage after extended inactivity if the app is not used regularly. Adding Vossan to your Home Screen improves persistence, but local IndexedDB is never a guaranteed cloud backup — export a JSON backup periodically or enable Premium Cloud Backup.';
  }
  if (persisted === true) {
    return 'Your browser granted persistent local storage for Vossan. Local IndexedDB data is protected from routine cache eviction, though clearing site data or uninstalling the browser will still remove it. Export a JSON backup periodically for permanent portability.';
  }
  return 'Local IndexedDB data stays on this device and works offline, but browsers can evict site storage under extreme disk pressure. Export a JSON backup periodically or use Premium Cloud Backup for durable off-device recovery.';
}

export interface ManifestValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates required Web App Manifest fields for installability across Desktop, Android, and iOS.
 */
export function validateWebAppManifest(manifest: unknown): ManifestValidationResult {
  const errors: string[] = [];
  if (!manifest || typeof manifest !== 'object') {
    return { valid: false, errors: ['Manifest must be a JSON object'] };
  }
  const m = manifest as Record<string, unknown>;
  if (typeof m.name !== 'string' || m.name.trim().length === 0) errors.push('Missing manifest name');
  if (typeof m.short_name !== 'string' || m.short_name.trim().length === 0) errors.push('Missing manifest short_name');
  if (typeof m.start_url !== 'string' || !m.start_url.startsWith('/')) errors.push('start_url must start with "/"');
  if (m.display !== 'standalone' && m.display !== 'minimal-ui') errors.push('display must be standalone or minimal-ui');
  if (typeof m.theme_color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(m.theme_color)) errors.push('Invalid theme_color');
  if (typeof m.background_color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(m.background_color)) errors.push('Invalid background_color');

  const icons = Array.isArray(m.icons) ? (m.icons as Array<Record<string, unknown>>) : [];
  const has192 = icons.some((i) => i.sizes === '192x192' && i.type === 'image/png');
  const has512 = icons.some((i) => i.sizes === '512x512' && i.type === 'image/png');
  const hasMaskable = icons.some(
    (i) => typeof i.purpose === 'string' && i.purpose.split(/\s+/).includes('maskable'),
  );
  if (!has192) errors.push('Missing 192x192 PNG icon');
  if (!has512) errors.push('Missing 512x512 PNG icon');
  if (!hasMaskable) errors.push('Missing maskable PNG icon');

  return { valid: errors.length === 0, errors };
}
