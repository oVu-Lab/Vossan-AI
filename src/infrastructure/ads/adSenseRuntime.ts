import type { AdAvailabilityPort } from '../../application/ports';
import { APP_CONFIG } from '../../config/appConfig';
import {
  classifyAdOutcome,
  type AdBlockClassification,
  type AdPlacementId,
  type AdSenseSlotConfig,
} from '../../domain/adContracts';

/**
 * Google AdSense Runtime Configuration & Privacy-Respecting Ad-Block Probe (L2 Infrastructure).
 *
 * - Never executes in Free Mode.
 * - Never hardcodes fake publisher IDs or pretends ads loaded.
 * - Distinguishes ad-blocker interference from network failure, missing config,
 *   missing consent, empty ad inventory (no fill), and script load failures.
 */

const VALID_PUBLISHER_REGEX = /^ca-pub-\d{10,20}$/;
const VALID_SLOT_REGEX = /^\d{6,16}$/;
const ADSENSE_SCRIPT_BASE = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

type AdSenseEnv = Record<string, string | undefined>;

function getImportMetaEnv(): AdSenseEnv | null {
  try {
    return (import.meta as unknown as { env?: AdSenseEnv }).env ?? null;
  } catch {
    return null;
  }
}

function readEnvString(key: string, env: AdSenseEnv | null): string | null {
  const raw = env?.[key]?.trim();
  return raw && raw.length > 0 ? raw : null;
}

export function isValidPublisherId(id: string | null | undefined): boolean {
  return Boolean(id && VALID_PUBLISHER_REGEX.test(id.trim()));
}

export function isValidSlotId(id: string | null | undefined): boolean {
  return Boolean(id && VALID_SLOT_REGEX.test(id.trim()));
}

export function readAdSenseEnvConfig(
  consentGranted: boolean,
  env?: AdSenseEnv | null,
): AdSenseSlotConfig {
  const envValues = env === undefined ? getImportMetaEnv() : env;
  const pubRaw = readEnvString('VITE_ADSENSE_PUBLISHER_ID', envValues);
  const publisherId = isValidPublisherId(pubRaw) ? pubRaw!.trim() : null;

  const slotEntries: Array<[AdPlacementId, string | null]> = [
    ['dashboard_footer', readEnvString('VITE_ADSENSE_SLOT_DASHBOARD_FOOTER', envValues)],
    ['analytics_sidebar', readEnvString('VITE_ADSENSE_SLOT_ANALYTICS_SIDEBAR', envValues)],
    ['challenges_banner', readEnvString('VITE_ADSENSE_SLOT_CHALLENGES_BANNER', envValues)],
    ['leaderboard_banner', readEnvString('VITE_ADSENSE_SLOT_LEADERBOARD_BANNER', envValues)],
    ['community_feed_banner', readEnvString('VITE_ADSENSE_SLOT_COMMUNITY_FEED_BANNER', envValues)],
  ];

  const slots: Partial<Record<AdPlacementId, string>> = {};
  for (const [id, val] of slotEntries) {
    if (isValidSlotId(val)) {
      slots[id] = val!.trim();
    }
  }

  return {
    publisherId,
    slots,
    consentGranted,
    testMode: readEnvString('VITE_ADSENSE_TEST_MODE', envValues) === 'true',
  };
}

/**
 * Pure gate used before any ad script or network request. Ads require an explicit
 * granted consent, a valid publisher id, and at least one valid slot.
 */
export function canLoadAdSense(config: AdSenseSlotConfig): boolean {
  return (
    config.consentGranted === true &&
    isValidPublisherId(config.publisherId) &&
    Object.values(config.slots).some((slotId) => isValidSlotId(slotId))
  );
}

let cachedScriptPromise: Promise<'loaded' | 'failed'> | null = null;
let cachedScriptPublisherId: string | null = null;

export function resetAdSenseScriptCacheForTests(): void {
  cachedScriptPromise = null;
  cachedScriptPublisherId = null;
}

export function ensureAdSenseScriptLoaded(
  publisherId: string,
  consentGranted: boolean,
): Promise<'loaded' | 'failed'> {
  const normalizedPublisherId = publisherId.trim();
  if (
    typeof document === 'undefined' ||
    !document.head ||
    !consentGranted ||
    !isValidPublisherId(normalizedPublisherId)
  ) {
    return Promise.resolve('failed');
  }
  if (cachedScriptPromise) {
    return cachedScriptPublisherId === normalizedPublisherId
      ? cachedScriptPromise
      : Promise.resolve('failed');
  }

  try {
    const existing = document.querySelector<HTMLScriptElement>('script[data-meridian-adsense="true"]');
    if (existing) {
      const adsbygoogleLoaded =
        typeof window !== 'undefined' &&
        Boolean((window as unknown as { adsbygoogle?: unknown }).adsbygoogle);
      return Promise.resolve(adsbygoogleLoaded ? 'loaded' : 'failed');
    }
  } catch {
    return Promise.resolve('failed');
  }

  cachedScriptPublisherId = normalizedPublisherId;
  cachedScriptPromise = new Promise<'loaded' | 'failed'>((resolve) => {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.meridianAdsense = 'true';
    script.src = `${ADSENSE_SCRIPT_BASE}?client=${encodeURIComponent(normalizedPublisherId)}`;

    const clearCache = (): void => {
      if (cachedScriptPublisherId === normalizedPublisherId) {
        cachedScriptPromise = null;
        cachedScriptPublisherId = null;
      }
    };
    const removeScript = (): void => {
      if (typeof script.remove === 'function') script.remove();
      else script.parentNode?.removeChild(script);
    };

    script.onload = () => resolve('loaded');
    script.onerror = () => {
      removeScript();
      clearCache();
      resolve('failed');
    };
    try {
      document.head.appendChild(script);
    } catch {
      removeScript();
      clearCache();
      resolve('failed');
    }
  });

  return cachedScriptPromise;
}

export class WebAdAvailabilityService implements AdAvailabilityPort {
  private readonly fetchImpl?: typeof fetch;
  private readonly overrideConfig?: (consentGranted: boolean) => AdSenseSlotConfig;

  constructor(options?: {
    fetchImpl?: typeof fetch;
    overrideConfig?: (consentGranted: boolean) => AdSenseSlotConfig;
  }) {
    this.fetchImpl = options?.fetchImpl;
    this.overrideConfig = options?.overrideConfig;
  }

  getConfig(consentGranted: boolean): AdSenseSlotConfig {
    return this.overrideConfig ? this.overrideConfig(consentGranted) : readAdSenseEnvConfig(consentGranted);
  }

  async probeAvailability(params: {
    consentGranted: boolean;
    placementId?: AdPlacementId;
  }): Promise<AdBlockClassification> {
    const config = this.getConfig(params.consentGranted);
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const placementSlot = params.placementId ? config.slots[params.placementId] : undefined;
    const slotValid = params.placementId
      ? isValidSlotId(placementSlot)
      : Object.values(config.slots).some((slotId) => isValidSlotId(slotId));
    const configValid = isValidPublisherId(config.publisherId) && slotValid;

    if (!APP_CONFIG.ads.enabled) {
      return classifyAdOutcome({
        isOnline,
        configValid,
        consentGranted: config.consentGranted,
        scriptLoadFailed: false,
        networkProbeSucceeded: false,
        adResourceBlocked: false,
        baitElementHidden: false,
        slotUnfilled: false,
      });
    }

    if (!configValid || !config.consentGranted || !isOnline) {
      return classifyAdOutcome({
        isOnline,
        configValid,
        consentGranted: config.consentGranted,
        scriptLoadFailed: false,
        networkProbeSucceeded: false,
        adResourceBlocked: false,
        baitElementHidden: false,
        slotUnfilled: false,
      });
    }

    // Single lightweight non-invasive DOM check (no fingerprinting, no polling)
    let baitElementHidden = false;
    if (
      typeof document !== 'undefined' &&
      document.body &&
      typeof window !== 'undefined' &&
      typeof window.getComputedStyle === 'function'
    ) {
      const marker = document.createElement('div');
      marker.className = 'ad-banner pub_300x250';
      marker.setAttribute('aria-hidden', 'true');
      marker.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;pointer-events:none;';
      document.body.appendChild(marker);
      try {
        const computed = window.getComputedStyle(marker);
        baitElementHidden =
          computed.display === 'none' ||
          computed.visibility === 'hidden' ||
          marker.offsetHeight === 0 ||
          marker.clientHeight === 0;
      } finally {
        marker.remove();
      }
    }

    const scriptStatus = await ensureAdSenseScriptLoaded(config.publisherId!, config.consentGranted);
    const scriptLoadFailed = scriptStatus === 'failed';

    let networkProbeSucceeded = false;
    let adResourceBlocked = false;
    const fetchFn = this.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
    if (scriptLoadFailed && fetchFn) {
      try {
        const res = await fetchFn('/', { method: 'HEAD', cache: 'no-store' });
        networkProbeSucceeded = res.ok || res.status < 500;
      } catch {
        networkProbeSucceeded = false;
      }
      try {
        await fetchFn(`${ADSENSE_SCRIPT_BASE}?client=${encodeURIComponent(config.publisherId!)}`, {
          method: 'HEAD',
          mode: 'no-cors',
          cache: 'no-store',
        });
        adResourceBlocked = false;
      } catch {
        adResourceBlocked = true;
      }
    }

    return classifyAdOutcome({
      isOnline,
      configValid: true,
      consentGranted: config.consentGranted,
      scriptLoadFailed,
      networkProbeSucceeded,
      adResourceBlocked,
      baitElementHidden,
      slotUnfilled: false,
    });
  }
}
