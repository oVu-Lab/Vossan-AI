/**
 * Product Entitlement & Independent Cloud Capability Boundaries (L0 Domain).
 *
 * Architectural invariants:
 * - Pure TypeScript: ZERO React, Dexie, D1, Cloudflare, or network dependencies.
 * - Free users operate 100% locally with 0 Worker requests for normal workflows,
 *   direct browser-to-provider AI, and zero sync outbox creation.
 * - Premium entitlement NEVER automatically enables Cloud API Key Vault or Multi-Device Sync.
 * - Cloud API Key Vault and Multi-Device Sync are strictly independent capabilities.
 * - Sensitive data sync (Reflections, AI Coach conversations) requires explicit opt-in
 *   even when Multi-Device Sync is enabled.
 * - Account registration, D1 sync, and E2EE device/key infrastructure are implemented in
 *   source and wired in the repository's Cloudflare Worker configuration. Deployed runtime
 *   state is intentionally NOT asserted by this pure domain module; only source/configuration
 *   availability is represented here. Cloud API Key Vault remains unimplemented.
 */

import type { ProductSyncTier, SyncPrivacyOptIn } from './syncContracts';

export type ProductPlanTier = 'free' | 'premium';

export type AITransportMode = 'direct_browser' | 'explicit_server_proxy';

export type CloudCapabilityId =
  | 'cloud_api_key_vault'
  | 'multi_device_sync'
  | 'reflection_sync'
  | 'coach_history_sync';

export interface ProductCapabilityState {
  readonly planTier: ProductPlanTier;
  /** True ONLY when a verified Premium account entitlement exists (future milestone) */
  readonly hasPremiumEntitlement: boolean;
  /** Independent user consent toggle for Cloud API Key Vault (default: false) */
  readonly cloudKeyVaultEnabled: boolean;
  /** Independent user consent toggle for Multi-Device Sync (default: false) */
  readonly multiDeviceSyncEnabled: boolean;
  /** Explicit user consent to sync encrypted Reflections (default: false) */
  readonly reflectionSyncConsent: boolean;
  /** Explicit user consent to sync encrypted AI Coach history (default: false) */
  readonly coachHistorySyncConsent: boolean;
  /** Explicit transport preference; Free users ALWAYS remain on direct_browser */
  readonly requestedAiTransport: AITransportMode;
}

export interface CloudInfrastructureAvailability {
  /** Future milestone: true only when production Cloud API Key Vault is deployed */
  readonly cloudKeyVaultServiceAvailable: boolean;
  /** Future milestone: true only when production D1 + UserSyncCoordinatorDO sync is deployed */
  readonly multiDeviceSyncServiceAvailable: boolean;
  /** Optional explicit server proxy availability (e.g. explicitly configured proxy mode) */
  readonly explicitServerProxyAvailable: boolean;
}

export interface EvaluatedProductCapabilities {
  readonly planTier: ProductPlanTier;
  readonly hasPremiumEntitlement: boolean;
  /** True only when Premium + user explicitly enabled Cloud Vault + service exists */
  readonly canUseCloudKeyVault: boolean;
  /** True only when Premium + user explicitly enabled Sync + service exists */
  readonly canUseMultiDeviceSync: boolean;
  /** True only when Multi-Device Sync is active AND user explicitly opted into reflection sync */
  readonly canSyncReflections: boolean;
  /** True only when Multi-Device Sync is active AND user explicitly opted into coach history sync */
  readonly canSyncCoachHistory: boolean;
  /** Strictly false for Free users and Premium users with Sync off */
  readonly shouldCreateSyncOutbox: boolean;
  /** Effective AI transport path; never silently falls back to Worker proxy for Free users */
  readonly effectiveAiTransport: AITransportMode;
  /** Derived sync tier for L0 syncContracts integration */
  readonly syncTier: ProductSyncTier;
  /** Derived privacy opt-in flags for L0 syncContracts integration */
  readonly syncPrivacyOptIn: SyncPrivacyOptIn;
}

export const DEFAULT_FREE_CAPABILITY_STATE: Readonly<ProductCapabilityState> = {
  planTier: 'free',
  hasPremiumEntitlement: false,
  cloudKeyVaultEnabled: false,
  multiDeviceSyncEnabled: false,
  reflectionSyncConsent: false,
  coachHistorySyncConsent: false,
  requestedAiTransport: 'direct_browser',
};

/**
 * Source/configuration availability for the current release.
 *
 * - Account registration, D1 sync, and E2EE are implemented in source and configured in
 *   `wrangler.worker.jsonc` (production + preview bindings). Whether a given deployment is
 *   live is NOT VERIFIED by this module.
 * - Cloud API Key Vault is not implemented and remains unavailable.
 * - The explicit server AI proxy path is implemented in the Worker/Express backends, but the
 *   current client composition root still selects direct browser-to-provider AI by default.
 */
export const CURRENT_RELEASE_CLOUD_AVAILABILITY: Readonly<CloudInfrastructureAvailability> = {
  cloudKeyVaultServiceAvailable: false,
  multiDeviceSyncServiceAvailable: true,
  explicitServerProxyAvailable: true,
};

export class CapabilityDeniedError extends Error {
  readonly capability: CloudCapabilityId;
  readonly reason: 'requires_premium' | 'consent_not_enabled' | 'infrastructure_not_implemented';

  constructor(
    capability: CloudCapabilityId,
    reason: 'requires_premium' | 'consent_not_enabled' | 'infrastructure_not_implemented',
    message: string,
  ) {
    super(message);
    this.name = 'CapabilityDeniedError';
    this.capability = capability;
    this.reason = reason;
  }
}

/**
 * Evaluates effective product capabilities deterministically from user consent state
 * and infrastructure availability. Never conflates plan tier with cloud opt-in.
 */
export function evaluateProductCapabilities(
  state: ProductCapabilityState = DEFAULT_FREE_CAPABILITY_STATE,
  availability: CloudInfrastructureAvailability = CURRENT_RELEASE_CLOUD_AVAILABILITY,
): EvaluatedProductCapabilities {
  const entitled = state.planTier === 'premium' && state.hasPremiumEntitlement;

  const canUseCloudKeyVault =
    entitled && state.cloudKeyVaultEnabled && availability.cloudKeyVaultServiceAvailable;

  const canUseMultiDeviceSync =
    entitled && state.multiDeviceSyncEnabled && availability.multiDeviceSyncServiceAvailable;

  const canSyncReflections = canUseMultiDeviceSync && state.reflectionSyncConsent;
  const canSyncCoachHistory = canUseMultiDeviceSync && state.coachHistorySyncConsent;

  // Free users and Premium-cloud-off users ALWAYS use direct browser-to-provider AI.
  // Explicit server proxy is only active when explicitly requested AND available.
  const effectiveAiTransport: AITransportMode =
    entitled &&
    state.requestedAiTransport === 'explicit_server_proxy' &&
    availability.explicitServerProxyAvailable
      ? 'explicit_server_proxy'
      : 'direct_browser';

  return {
    planTier: entitled ? 'premium' : 'free',
    hasPremiumEntitlement: entitled,
    canUseCloudKeyVault,
    canUseMultiDeviceSync,
    canSyncReflections,
    canSyncCoachHistory,
    shouldCreateSyncOutbox: canUseMultiDeviceSync,
    effectiveAiTransport,
    syncTier: canUseMultiDeviceSync ? 'premium_sync' : 'free_local_only',
    syncPrivacyOptIn: {
      syncReflections: canSyncReflections,
      syncCoachHistory: canSyncCoachHistory,
    },
  };
}

/**
 * Explicit capability guard for application/infrastructure boundaries.
 * Throws `CapabilityDeniedError` with a clear reason instead of silently falling back or proceeding.
 */
export function assertCloudCapabilityAllowed(
  capability: CloudCapabilityId,
  state: ProductCapabilityState = DEFAULT_FREE_CAPABILITY_STATE,
  availability: CloudInfrastructureAvailability = CURRENT_RELEASE_CLOUD_AVAILABILITY,
): void {
  const entitled = state.planTier === 'premium' && state.hasPremiumEntitlement;
  if (!entitled) {
    throw new CapabilityDeniedError(
      capability,
      'requires_premium',
      `Capability "${capability}" is unavailable on the Free local-first tier.`,
    );
  }

  if (capability === 'cloud_api_key_vault') {
    if (!state.cloudKeyVaultEnabled) {
      throw new CapabilityDeniedError(
        capability,
        'consent_not_enabled',
        'Cloud API Key Vault is disabled. Explicit user opt-in is required before uploading any API key.',
      );
    }
    if (!availability.cloudKeyVaultServiceAvailable) {
      throw new CapabilityDeniedError(
        capability,
        'infrastructure_not_implemented',
        'Cloud API Key Vault infrastructure is not yet deployed in this release.',
      );
    }
    return;
  }

  if (!state.multiDeviceSyncEnabled) {
    throw new CapabilityDeniedError(
      capability,
      'consent_not_enabled',
      'Multi-Device Sync is disabled. Explicit user opt-in is required before synchronizing data.',
    );
  }
  if (!availability.multiDeviceSyncServiceAvailable) {
    throw new CapabilityDeniedError(
      capability,
      'infrastructure_not_implemented',
      'Multi-Device Sync infrastructure is not yet deployed in this release.',
    );
  }
  if (capability === 'reflection_sync' && !state.reflectionSyncConsent) {
    throw new CapabilityDeniedError(
      capability,
      'consent_not_enabled',
      'Reflection sync requires explicit sensitive-data consent.',
    );
  }
  if (capability === 'coach_history_sync' && !state.coachHistorySyncConsent) {
    throw new CapabilityDeniedError(
      capability,
      'consent_not_enabled',
      'AI Coach history sync requires explicit sensitive-data consent.',
    );
  }
}

export interface ProductCapabilityBoundaryPort {
  getState(): ProductCapabilityState;
  getEvaluated(): EvaluatedProductCapabilities;
  assertAllowed(capability: CloudCapabilityId): void;
}

/* -------------------------------------------------------------------------- */
/* Free Premium Preview Mode vs. Future Paid Entitlement Separation           */
/* -------------------------------------------------------------------------- */

export interface PremiumExperienceInput {
  readonly premiumModeEnabled: boolean;
  readonly hasPremiumEntitlement: boolean;
  readonly previewModeFreeForAll: boolean;
  readonly isAuthenticated: boolean;
  readonly multiDeviceSyncEnabled: boolean;
  readonly reflectionSyncConsent: boolean;
  readonly coachHistorySyncConsent: boolean;
  readonly adBlockRestricted: boolean;
}

export interface EvaluatedPremiumExperience {
  readonly premiumModeEnabled: boolean;
  readonly hasPremiumEntitlement: boolean;
  readonly showPremiumFeatures: boolean;
  readonly shouldShowAds: boolean;
  readonly adDependentFeaturesRestricted: boolean;
  readonly essentialAccountControlsAccessible: true;
  readonly canRunMultiDeviceSync: boolean;
  readonly canSyncReflections: boolean;
  readonly canSyncCoachHistory: boolean;
  readonly isStrictlyLocalFirst: boolean;
}

export function evaluatePremiumExperience(input: PremiumExperienceInput): EvaluatedPremiumExperience {
  const showPremiumFeatures = input.premiumModeEnabled && (input.previewModeFreeForAll || input.hasPremiumEntitlement);
  const shouldShowAds = showPremiumFeatures && !input.hasPremiumEntitlement;
  const adDependentFeaturesRestricted = shouldShowAds && input.adBlockRestricted;

  const canRunMultiDeviceSync =
    showPremiumFeatures &&
    input.isAuthenticated &&
    input.multiDeviceSyncEnabled;

  return {
    premiumModeEnabled: input.premiumModeEnabled,
    hasPremiumEntitlement: input.hasPremiumEntitlement,
    showPremiumFeatures,
    shouldShowAds,
    adDependentFeaturesRestricted,
    essentialAccountControlsAccessible: true,
    canRunMultiDeviceSync,
    canSyncReflections: canRunMultiDeviceSync && input.reflectionSyncConsent,
    canSyncCoachHistory: canRunMultiDeviceSync && input.coachHistorySyncConsent,
    isStrictlyLocalFirst: !showPremiumFeatures || !canRunMultiDeviceSync,
  };
}
