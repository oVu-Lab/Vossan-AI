import { APP_CONFIG } from '../../config/appConfig';
import type { AdPlacementId, AdPlacementMeta, AdProviderAdapter } from '../../domain/adContracts';

/**
 * Isolated future-ready advertisement infrastructure.
 * ADS_ENABLED is strictly false by default:
 * - Zero external ad SDKs loaded
 * - Zero advertising network requests
 * - Zero tracking identifiers collected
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

export class DisabledAdProvider implements AdProviderAdapter {
  readonly enabled = ADS_ENABLED;

  getPlacement(id: AdPlacementId): AdPlacementMeta {
    return AD_PLACEMENTS[id];
  }
}
