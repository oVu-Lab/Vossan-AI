import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AD_PLACEMENTS,
} from '../infrastructure/ads/adConfig';
import {
  type AdPlacementId,
  classifyAdOutcome,
} from './adContracts';
import { evaluatePremiumExperience } from './entitlements';

describe('adContracts — classifyAdOutcome deterministic states', () => {
  it('returns loaded when all conditions are healthy', () => {
    const result = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: false,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(result.status, 'loaded');
    assert.equal(result.isAdBlockerDetected, false);
    assert.equal(result.shouldRestrictPremiumAdFeatures, false);
  });

  it('returns config_missing when config is invalid', () => {
    const result = classifyAdOutcome({
      isOnline: true,
      configValid: false,
      consentGranted: true,
      scriptLoadFailed: false,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(result.status, 'config_missing');
    assert.equal(result.shouldRestrictPremiumAdFeatures, false);
  });

  it('returns consent_unavailable when consent not granted', () => {
    const result = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: false,
      scriptLoadFailed: false,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(result.status, 'consent_unavailable');
    assert.equal(result.isAdBlockerDetected, false);
    assert.equal(result.shouldRestrictPremiumAdFeatures, false);
  });

  it('returns network_error when offline', () => {
    const result = classifyAdOutcome({
      isOnline: false,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: false,
      networkProbeSucceeded: false,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(result.status, 'network_error');
    assert.equal(result.isAdBlockerDetected, false);
  });

  it('does not classify bait-only visibility changes as ad blocking', () => {
    const result = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: false,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: true,
      slotUnfilled: false,
    });
    assert.equal(result.status, 'loaded');
    assert.equal(result.isAdBlockerDetected, false);
    assert.equal(result.shouldRestrictPremiumAdFeatures, false);
  });

  it('returns ad_blocked when script failed, network ok, but ad resource blocked', () => {
    const result = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: true,
      networkProbeSucceeded: true,
      adResourceBlocked: true,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(result.status, 'ad_blocked');
    assert.equal(result.isAdBlockerDetected, true);
  });

  it('returns script_error when script fails but not ad-blocker pattern', () => {
    const result = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: true,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(result.status, 'script_error');
    assert.equal(result.isAdBlockerDetected, false);
    assert.equal(result.shouldRestrictPremiumAdFeatures, false);
  });

  it('returns script_error when script fails without corroborated ad-block evidence', () => {
    const result = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: true,
      networkProbeSucceeded: false,
      adResourceBlocked: true,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(result.status, 'script_error');
    assert.equal(result.isAdBlockerDetected, false);
    assert.equal(result.shouldRestrictPremiumAdFeatures, false);
  });

  it('returns no_fill when slot is unfilled but everything else is healthy', () => {
    const result = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: false,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: true,
    });
    assert.equal(result.status, 'no_fill');
    assert.equal(result.isAdBlockerDetected, false);
  });
});

describe('adContracts — all five AdPlacementId values have metadata', () => {
  const ALL_IDS: AdPlacementId[] = [
    'dashboard_footer',
    'analytics_sidebar',
    'challenges_banner',
    'leaderboard_banner',
    'community_feed_banner',
  ];

  it('AD_PLACEMENTS contains exactly the five expected placement IDs', () => {
    const keys = Object.keys(AD_PLACEMENTS).sort();
    assert.deepEqual(keys, [...ALL_IDS].sort());
  });

  for (const id of ALL_IDS) {
    it(`${id} has valid metadata`, () => {
      const meta = AD_PLACEMENTS[id];
      assert.equal(meta.id, id);
      assert.equal(typeof meta.label, 'string');
      assert.ok(meta.label.length > 0, 'label must not be empty');
      assert.equal(typeof meta.reservedHeightPx, 'number');
      assert.ok(meta.reservedHeightPx > 0, 'reservedHeightPx must be positive');
      assert.equal(typeof meta.description, 'string');
      assert.equal(meta.premiumOnly, true, 'all current placements are premium preview only');
    });
  }
});

describe('adContracts — tier and consent transitions via evaluatePremiumExperience', () => {
  it('Free Mode (premiumModeEnabled=false): local-first, no ads shown by premium experience, no sync', () => {
    const exp = evaluatePremiumExperience({
      premiumModeEnabled: false,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: false,
    });
    assert.equal(exp.showPremiumFeatures, false);
    assert.equal(exp.shouldShowAds, false);
    assert.equal(exp.canRunMultiDeviceSync, false);
    assert.equal(exp.isStrictlyLocalFirst, true);
  });

  it('Free Premium Preview, consent granted, no blocker: shows ads and premium features', () => {
    const exp = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: false,
    });
    assert.equal(exp.showPremiumFeatures, true);
    assert.equal(exp.shouldShowAds, true);
    assert.equal(exp.canRunMultiDeviceSync, false);
  });

  it('Free Premium Preview, ad blocker restricted: ad-dependent features restricted, essentials accessible', () => {
    const exp = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: true,
    });
    assert.equal(exp.showPremiumFeatures, true);
    assert.equal(exp.shouldShowAds, true);
    assert.equal(exp.adDependentFeaturesRestricted, true);
    assert.equal(exp.essentialAccountControlsAccessible, true);
  });

  it('Paid entitlement: ad-free, premium features shown regardless of ad block classification', () => {
    const exp = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: true,
      previewModeFreeForAll: true,
      isAuthenticated: true,
      multiDeviceSyncEnabled: true,
      reflectionSyncConsent: true,
      coachHistorySyncConsent: true,
      adBlockRestricted: true,
    });
    assert.equal(exp.showPremiumFeatures, true);
    assert.equal(exp.shouldShowAds, false);
    assert.equal(exp.canRunMultiDeviceSync, true);
  });

  it('consent transition: ad-block restriction gates ad-dependent features, not premium mode itself', () => {
    const beforeRevoke = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: false,
    });
    assert.equal(beforeRevoke.shouldShowAds, true);
    assert.equal(beforeRevoke.showPremiumFeatures, true);
    assert.equal(beforeRevoke.adDependentFeaturesRestricted, false);

    const afterRevoke = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: true,
    });
    assert.equal(afterRevoke.shouldShowAds, true);
    assert.equal(afterRevoke.showPremiumFeatures, true);
    assert.equal(afterRevoke.adDependentFeaturesRestricted, true);
    assert.equal(afterRevoke.essentialAccountControlsAccessible, true);
  });
});
