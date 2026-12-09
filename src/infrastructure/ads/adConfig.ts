import { APP_CONFIG } from '../../config/appConfig';
import {
  isAdSuppressedForAgeBandAndRoute,
  isTeenAgeBand,
  TEEN_AD_SUPPRESSED_PLACEMENTS,
  TEEN_AD_SUPPRESSED_ROUTE_PREFIXES,
  type AdPlacementId,
  type AdPlacementMeta,
  type AdProviderAdapter,
} from '../../domain/adContracts';

export {
  isAdSuppressedForAgeBandAndRoute,
  isTeenAgeBand,
  TEEN_AD_SUPPRESSED_PLACEMENTS,
  TEEN_AD_SUPPRESSED_ROUTE_PREFIXES,
};

/**
 * Isolated advertisement infrastructure for the Google AdSense integration.
 *
 * ADS_ENABLED activates the integration, not ad delivery. An advertisement can only
 * be requested when every remaining gate also passes (see domain/adContracts and
 * infrastructure/ads/adSenseRuntime):
 * - Free Premium Preview experience (`shouldShowAds`), never Free Local-First or Paid Premium.
 * - Explicit, separately granted advertising consent (defaults to `unknown`/denied).
 * - A valid publisher ID **and** at least one valid slot ID. With no slot IDs
 *   published the runtime fails closed with `config_missing` before any script
 *   injection or network request, so enabling the integration alone loads no SDK
 *   and issues no ad request.
 */

export const ADS_ENABLED = APP_CONFIG.ads.enabled;

export const AD_PLACEMENTS: Record<AdPlacementId, AdPlacementMeta> = {
  dashboard_footer: {
    id: 'dashboard_footer',
    label: 'Dashboard Footer Slot',
    reservedHeightPx: 90,
    description: 'Quiet responsive placement below dashboard widgets (Premium preview only).',
    premiumOnly: true,
  },
  analytics_sidebar: {
    id: 'analytics_sidebar',
    label: 'Progress Analytics Slot',
    reservedHeightPx: 96,
    description: 'Quiet responsive placement beneath analytics summaries (Premium preview only).',
    premiumOnly: true,
  },
  challenges_banner: {
    id: 'challenges_banner',
    label: 'Challenges Footer Slot',
    reservedHeightPx: 90,
    description: 'Quiet responsive placement below personal challenges (Premium preview only).',
    premiumOnly: true,
  },
  leaderboard_banner: {
    id: 'leaderboard_banner',
    label: 'Leaderboard Sponsor Slot',
    reservedHeightPx: 90,
    description: 'Responsive placement separated from leaderboard controls (Premium preview only).',
    premiumOnly: true,
  },
  community_feed_banner: {
    id: 'community_feed_banner',
    label: 'Community Feed Slot',
    reservedHeightPx: 90,
    description: 'Responsive placement separated from community composer and actions (Premium preview only).',
    premiumOnly: true,
  },
};

export class AdSenseProvider implements AdProviderAdapter {
  readonly enabled = ADS_ENABLED;

  getPlacement(id: AdPlacementId): AdPlacementMeta {
    return AD_PLACEMENTS[id];
  }
}
