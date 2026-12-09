/**
 * Advertisement Domain Contracts (L0 Domain).
 * Pure TypeScript — zero DOM, React, or network dependencies.
 */

export type AdPlacementId =
  | 'dashboard_footer'
  | 'analytics_sidebar'
  | 'challenges_banner'
  | 'leaderboard_banner'
  | 'community_feed_banner';

export interface AdPlacementMeta {
  id: AdPlacementId;
  label: string;
  reservedHeightPx: number;
  description: string;
  premiumOnly?: boolean;
}

export type AdFailureReason =
  | 'ad_blocked'
  | 'network_error'
  | 'config_missing'
  | 'consent_unavailable'
  | 'no_fill'
  | 'script_error';

export type AdSlotState = 'disabled' | 'loading' | 'loaded' | AdFailureReason;

export interface AdSenseSlotConfig {
  readonly publisherId: string | null;
  readonly slots: Partial<Record<AdPlacementId, string>>;
  readonly consentGranted: boolean;
  readonly testMode?: boolean;
}

export interface AdBlockProbeEvidence {
  readonly isOnline: boolean;
  readonly configValid: boolean;
  readonly consentGranted: boolean;
  readonly scriptLoadFailed: boolean;
  readonly networkProbeSucceeded: boolean;
  readonly adResourceBlocked: boolean;
  readonly baitElementHidden: boolean;
  readonly slotUnfilled: boolean;
}

export interface AdBlockClassification {
  readonly status: AdSlotState;
  readonly isAdBlockerDetected: boolean;
  readonly shouldRestrictPremiumAdFeatures: boolean;
  readonly message: string;
}

/**
 * Pure, deterministic classification of ad loading outcomes.
 * Strictly avoids classifying network failures, missing configuration, missing consent,
 * empty ad inventory (no fill), or generic script failures as ad-blocker interference.
 *
 * Ad-blocker restriction is triggered ONLY when:
 * 1. Device is online, AdSense configuration is valid, and consent is granted; AND
 * 2. There is corroborated evidence of actual blocking:
 *    - Either a non-ad same-origin/network probe succeeded while the ad resource was blocked, OR
 *    - Both the ad resource failed AND a standard non-invasive ad-container bait check was collapsed/hidden.
 */
export function classifyAdOutcome(evidence: AdBlockProbeEvidence): AdBlockClassification {
  if (!evidence.configValid) {
    return {
      status: 'config_missing',
      isAdBlockerDetected: false,
      shouldRestrictPremiumAdFeatures: false,
      message: 'Google AdSense publisher or slot IDs are not configured in this environment.',
    };
  }

  if (!evidence.consentGranted) {
    return {
      status: 'consent_unavailable',
      isAdBlockerDetected: false,
      shouldRestrictPremiumAdFeatures: false,
      message: 'Advertising consent has not been granted. Essential settings and local data remain fully accessible.',
    };
  }

  if (!evidence.isOnline) {
    return {
      status: 'network_error',
      isAdBlockerDetected: false,
      shouldRestrictPremiumAdFeatures: false,
      message: 'You appear to be offline. Ads could not be loaded due to network unavailability.',
    };
  }

  if (evidence.slotUnfilled && !evidence.adResourceBlocked && !evidence.scriptLoadFailed) {
    return {
      status: 'no_fill',
      isAdBlockerDetected: false,
      shouldRestrictPremiumAdFeatures: false,
      message: 'No advertisement inventory was returned for this slot.',
    };
  }

  const strongBlockingEvidence =
    (evidence.adResourceBlocked && evidence.networkProbeSucceeded) ||
    (evidence.adResourceBlocked && evidence.baitElementHidden) ||
    (evidence.scriptLoadFailed && evidence.networkProbeSucceeded && evidence.baitElementHidden);

  if (strongBlockingEvidence) {
    return {
      status: 'ad_blocked',
      isAdBlockerDetected: true,
      shouldRestrictPremiumAdFeatures: true,
      message:
        'An ad blocker appears to be preventing Vossan AI ads from loading. Free Premium Mode requires ads to be enabled on this site.',
    };
  }

  if (evidence.scriptLoadFailed) {
    return {
      status: 'script_error',
      isAdBlockerDetected: false,
      shouldRestrictPremiumAdFeatures: false,
      message: 'The AdSense script could not be loaded right now. This does not look like an ad blocker.',
    };
  }

  if (evidence.adResourceBlocked && !evidence.networkProbeSucceeded) {
    return {
      status: 'network_error',
      isAdBlockerDetected: false,
      shouldRestrictPremiumAdFeatures: false,
      message: 'Unable to reach ad servers due to a network error.',
    };
  }

  return {
    status: 'loaded',
    isAdBlockerDetected: false,
    shouldRestrictPremiumAdFeatures: false,
    message: 'Ad slot ready.',
  };
}

export interface AdProviderAdapter {
  readonly enabled: boolean;
  getPlacement(id: AdPlacementId): AdPlacementMeta;
  getConfig?(): AdSenseSlotConfig;
}

export const TEEN_AD_SUPPRESSED_ROUTE_PREFIXES = [
  '/community',
  '/workouts',
  '/nutrition',
  '/breathing',
  '/wellness',
  '/wellbeing',
] as const;

export const TEEN_AD_SUPPRESSED_PLACEMENTS: readonly AdPlacementId[] = [
  'community_feed_banner',
];

export function isTeenAgeBand(ageBand: string | null | undefined): boolean {
  return ageBand === '13_15' || ageBand === '16_17';
}

/**
 * Server-session age-band ad suppression policy:
 * - Ages 13–17 may see non-personalized ads outside Community, Workouts,
 *   Nutrition, and Breathing/Wellbeing screens (keeps ads away from Teen
 *   Community and body-image contexts).
 * - Never relies on client-only input; callers must pass `account?.ageBand`
 *   from the authenticated server session.
 */
export function isAdSuppressedForAgeBandAndRoute(params: {
  ageBand: string | null | undefined;
  placementId: AdPlacementId;
  pathname?: string | null;
}): boolean {
  if (!isTeenAgeBand(params.ageBand)) return false;
  if (TEEN_AD_SUPPRESSED_PLACEMENTS.includes(params.placementId)) return true;
  const normalizedPath = (params.pathname ?? '').trim().toLowerCase();
  if (!normalizedPath) return false;
  return TEEN_AD_SUPPRESSED_ROUTE_PREFIXES.some(
    (prefix) => normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`),
  );
}
