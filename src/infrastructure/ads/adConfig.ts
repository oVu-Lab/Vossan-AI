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
    reservedHeightPx: 72,
    description: 'Optional quiet placement below dashboard widgets.',
  },
  analytics_sidebar: {
    id: 'analytics_sidebar',
    label: 'Progress Analytics Slot',
    reservedHeightPx: 96,
    description: 'Optional quiet placement beneath analytics summaries.',
  },
  challenges_banner: {
    id: 'challenges_banner',
    label: 'Challenges Footer Slot',
    reservedHeightPx: 72,
    description: 'Optional quiet placement below personal challenges.',
  },
};

export class DisabledAdProvider implements AdProviderAdapter {
  readonly enabled = ADS_ENABLED;

  getPlacement(id: AdPlacementId): AdPlacementMeta {
    return AD_PLACEMENTS[id];
  }
}
