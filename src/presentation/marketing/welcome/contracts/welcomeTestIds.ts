/**
 * Typed data-testid and anchor-id contracts for the /welcome marketing surface.
 * Derived from PR #49 verified baseline identifiers plus Phase 2 additive controls.
 */

export const MARKETING_CHROME_TEST_IDS = [
  'marketing-header-launch',
  'marketing-theme-toggle',
  'marketing-sound-toggle',
  'hero-focal-beam',
  'marketing-disclaimer-footnote',
] as const;

export const MARKETING_CHROME_PHASE2_TEST_IDS = [
  'marketing-vfx-toggle',
  'marketing-sound-toggle-drawer',
  'marketing-vfx-toggle-drawer',
] as const;

export const HERO_TEST_IDS = [
  'welcome-launch',
  'hero-anchor-slab',
  'hero-try-live',
  'hero-outcomes-row',
  'welcome-command-core',
  'armor-vault-readout',
  'armor-vault-trigger',
  'monolith-canvas',
  'obsidian-prism-backdrop',
] as const;

export const HERO_TEST_ID_PREFIXES = [
  'core-satellite-',
  'core-switch-led-',
] as const;

export const DEMO_TEST_IDS = [
  'live-demo-deck',
  'demo-level-slab',
  'demo-xp-trail',
  'demo-xp-fill',
  'demo-xp-pct',
  'demo-reset-btn',
  'demo-add-task-trigger',
  'demo-add-task-input',
  'demo-planner-ratio',
  'planner-prism-canvas',
  'focus-overdrive-chamber',
  'focus-chamber-canvas',
  'demo-focus-readout',
  'demo-focus-status',
  'demo-focus-stats',
  'demo-focus-toggle',
  'demo-focus-reset',
  'habits-crystal-canvas',
  'demo-heatmap-today',
  'demo-enter-workspace',
] as const;

export const DEMO_TEST_ID_PREFIXES = [
  'demo-tab-',
  'demo-task-row-',
  'demo-task-',
  'demo-task-focus-',
  'demo-focus-preset-',
  'demo-habit-',
  'demo-habit-streak-',
] as const;

export const SECTIONS_TEST_IDS = [
  'modules-grid',
  'modules-active-bay',
  'modules-active-title',
  'modules-active-spec-link',
  'modules-optical-canvas',
  'privacy-mode-local',
  'privacy-mode-e2ee',
  'privacy-mode-status',
  'privacy-airgap-svg',
] as const;

export const SECTIONS_TEST_ID_PREFIXES = [
  'module-card-',
] as const;

export const SHARED_PROTECTED_TEST_IDS = [
  'mecha-vfx-layer',
  'hex-momentum-reactor',
  'sidebar-xp-card',
  'welcome-terms-checkbox',
  'welcome-start-calibration',
  'welcome-skip-dashboard',
] as const;

export const WELCOME_ADDITIONAL_TEST_IDS = [
  'hero-sound-cue',
  'pricing-local-launch',
] as const;

export const WELCOME_ANCHOR_IDS = [
  'demo',
  'modules',
  'privacy',
  'how',
  'proof',
  'pricing',
  'faq',
  'launch',
  'waitlist-email',
] as const;

export const ALL_BASELINE_TEST_IDS = [
  ...MARKETING_CHROME_TEST_IDS,
  ...HERO_TEST_IDS,
  ...DEMO_TEST_IDS,
  ...SECTIONS_TEST_IDS,
  ...SHARED_PROTECTED_TEST_IDS,
] as const;

export const ALL_BASELINE_TEST_ID_PREFIXES = [
  ...HERO_TEST_ID_PREFIXES,
  ...DEMO_TEST_ID_PREFIXES,
  ...SECTIONS_TEST_ID_PREFIXES,
] as const;
