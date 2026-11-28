export type AdPlacementId = 'dashboard_footer' | 'analytics_sidebar' | 'challenges_banner';

export interface AdPlacementMeta {
  id: AdPlacementId;
  label: string;
  reservedHeightPx: number;
  description: string;
}

export interface AdProviderAdapter {
  readonly enabled: boolean;
  getPlacement(id: AdPlacementId): AdPlacementMeta;
}
