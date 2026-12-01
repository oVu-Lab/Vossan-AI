import type { AdAvailabilityPort } from '../../application/ports';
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

function readEnvString(key: string): string | null {
  try {
    const envObj = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const raw = envObj?.[key]?.trim();
    return raw && raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}

export function isValidPublisherId(id: string | null | undefined): boolean {
  return Boolean(id && VALID_PUBLISHER_REGEX.test(id.trim()));
}

export function isValidSlotId(id: string | null | undefined): boolean {
  return Boolean(id && VALID_SLOT_REGEX.test(id.trim()));
}

export function readAdSenseEnvConfig(consentGranted: boolean): AdSenseSlotConfig {
  const pubRaw = readEnvString('VITE_ADSENSE_PUBLISHER_ID');
  const publisherId = isValidPublisherId(pubRaw) ? pubRaw!.trim() : null;

  const slotEntries: Array<[AdPlacementId, string | null]> = [
    ['dashboard_footer', readEnvString('VITE_ADSENSE_SLOT_DASHBOARD_FOOTER')],
    ['analytics_sidebar', readEnvString('VITE_ADSENSE_SLOT_ANALYTICS_SIDEBAR')],
    ['challenges_banner', readEnvString('VITE_ADSENSE_SLOT_CHALLENGES_BANNER')],
    ['leaderboard_banner', readEnvString('VITE_ADSENSE_SLOT_LEADERBOARD_BANNER')],
    ['community_feed_banner', readEnvString('VITE_ADSENSE_SLOT_COMMUNITY_FEED_BANNER')],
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
    testMode: readEnvString('VITE_ADSENSE_TEST_MODE') === 'true',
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
    Object.keys(config.slots).length > 0
  );
}

let cachedScriptPromise: Promise<'loaded' | 'failed'> | null = null;

export function ensureAdSenseScriptLoaded(
  publisherId: string,
  consentGranted: boolean,
): Promise<'loaded' | 'failed'> {
  if (
    typeof document === 'undefined' ||
    !consentGranted ||
    !isValidPublisherId(publisherId)
  ) {
    return Promise.resolve('failed');
  }
  if (cachedScriptPromise) return cachedScriptPromise;

  const existing = document.querySelector<HTMLScriptElement>('script[data-meridian-adsense="true"]');
  if (existing && (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle) {
    return Promise.resolve('loaded');
  }

  cachedScriptPromise = new Promise<'loaded' | 'failed'>((resolve) => {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.meridianAdsense = 'true';
    script.src = `${ADSENSE_SCRIPT_BASE}?client=${encodeURIComponent(publisherId)}`;
    script.onload = () => resolve('loaded');
    script.onerror = () => {
      cachedScriptPromise = null;
      resolve('failed');
    };
    document.head.appendChild(script);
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
    const slotValid = params.placementId
      ? isValidSlotId(config.slots[params.placementId])
      : Object.keys(config.slots).length > 0;
    const configValid = isValidPublisherId(config.publisherId) && slotValid;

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

    if (!canLoadAdSense(config)) {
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
    if (typeof document !== 'undefined' && document.body) {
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
