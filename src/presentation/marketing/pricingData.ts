/** Plan copy shared by /pricing and the landing-page pricing teaser. Prices and plan
 * semantics are unchanged from the original PricingPage. */
export const FREE_PLAN_FEATURES = [
  'Core productivity workflows run locally on your device (habits, goals, planner, calendar, focus, reflections, analytics)',
  'IndexedDB (MeridianLocalDB) is your primary local database — works offline for core workflows under Apache License 2.0',
  'No account required, zero background cloud synchronization, and zero advertising',
  'Bring your own API key (BYOK) for supported AI providers; provider charges are billed separately by your provider',
  'Built-in local JSON export and local storage reset controls in Data Management',
] as const;

export const FREE_PREMIUM_FEATURES = [
  'Optional multi-device cloud sync while IndexedDB remains your primary local store',
  'Client-side AES-256-GCM end-to-end encryption for opted-in reflections and AI Coach history',
  'Access to hosted Leaderboard and Community features (ages 13+)',
  'Supported by non-personalized ads by default (no cross-site behavioral profiling)',
  'Free with zero ads during AdSense review preview; switch back to Local-First mode anytime',
] as const;

export const PAID_PREMIUM_FEATURES = [
  'Everything in Free Premium — Multi-Device Sync, E2EE sensitive sync, Leaderboard, and Community',
  'Zero advertising across all screens and zero ad scripts loaded',
  '$0.99 USD/month billed monthly in advance via Stripe Checkout (auto-renews monthly)',
  'Cancel anytime in one click via Manage Billing (Stripe Billing Portal) or email support',
  'Cloud account data export and permanent cloud account deletion controls included',
] as const;


export const PLAN_SUMMARY = [
  { id: 'free', name: 'Free Plan', price: '$0', cadence: 'local', tag: 'Local-first · No account', blurb: 'The full workspace on your device. Zero ads, open source.' },
  { id: 'free-premium', name: 'Free Premium', price: '$0', cadence: 'ad-supported', tag: '13+ · Non-personalized ads', blurb: 'Hosted sync, Leaderboard and Community, supported by non-personalized ads.' },
  { id: 'paid-premium', name: 'Paid Premium', price: '$0.99/mo', cadence: 'ad-free', tag: 'Ad-free · Monthly', blurb: 'Everything in Free Premium with zero advertising. Cancel anytime.' },
] as const;
