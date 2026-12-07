export type MarketingEvent =
  | 'hero_cta_click'
  | 'consent_accepted'
  | 'calibration_started'
  | 'calibration_completed'
  | 'pwa_installed'
  | 'demo_tab_interacted';

export function trackMarketingEvent(event: MarketingEvent): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('vossan:marketing-event', { detail: { event } }));
}
