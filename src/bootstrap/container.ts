import { AIService } from '../application/aiService';
import { ThirdPartyAIDisclosureGate } from '../application/aiDisclosureGate';
import { CalibrationService } from '../application/calibrationService';
import { CoachActionService } from '../application/coachActionService';
import { E2eeClientService } from '../application/e2eeClientService';
import { LegalConsentService } from '../application/legalConsentService';
import { LocalAIRoutingService } from '../application/localRoutingService';
import { PersonalContextEngine } from '../application/personalContextEngine';
import type { AppServices } from '../application/ports';
import { PremiumService } from '../application/premiumService';
import { XPService } from '../application/xpService';
import { DisabledAdProvider } from '../infrastructure/ads/adConfig';
import { WebAdAvailabilityService } from '../infrastructure/ads/adSenseRuntime';
import { DexieLocalRoutingStore } from '../infrastructure/ai/dexieRoutingStore';
import { DirectBrowserAIProvider } from '../infrastructure/ai/directBrowserAIProvider';
import { HttpGeminiProvider } from '../infrastructure/ai/httpGeminiProvider';
import { DexieE2eeKeyStore, WebCryptoE2eeAdapter } from '../infrastructure/crypto/dexieE2eeKeyStore';
import { DexieMeridianRepository } from '../infrastructure/db/dexieRepository';
import { meridianDb } from '../infrastructure/db/meridianDb';
import {
  broadcastLocalEligibilityChange,
  subscribeLocalEligibilityChanges,
} from '../infrastructure/legal/localEligibilitySync';
import { LocalLegalConsentStore } from '../infrastructure/legal/localLegalConsentStore';
import { WebPlatformCapabilityService } from '../infrastructure/platform/webPlatformAdapter';
import { HttpPremiumBackendAdapter } from '../infrastructure/premium/httpPremiumBackend';
import { LocalPremiumPreferencesStore } from '../infrastructure/premium/localPremiumStore';
import { WebPwaLifecycleManager } from '../infrastructure/pwa/pwaLifecycleManager';
import { PwaInstallController } from '../infrastructure/pwa/pwaInstallController';
import {
  LocalOnlyCapabilityBoundary,
  LocalOnlySyncEngine,
  LocalSocialAdapter,
} from '../infrastructure/social/localSocialAdapter';
import { createTurnstileTokenProvider } from '../infrastructure/security/turnstileClient';
import { DexieSyncStateStore } from '../infrastructure/sync/dexieSyncStore';
import { BroadcastChannelXPSyncService } from '../infrastructure/sync/xpSyncService';

let singleton: AppServices | null = null;

/**
 * Composition root (L4 Bootstrap).
 *
 * Free Local-First Default:
 * - Zero Worker/D1/DO requests on startup or during ordinary Free Mode actions.
 * - `PremiumService` and `WebAdAvailabilityService` stay completely inert until the
 *   user explicitly enables Premium Mode in Profile.
 */
export function getAppContainer(): AppServices {
  if (!singleton) {
    const repository = new DexieMeridianRepository();
    const xpSync = new BroadcastChannelXPSyncService();
    const xpService = new XPService(repository, { syncService: xpSync });
    const capabilities = new LocalOnlyCapabilityBoundary();
    const evaluatedCaps = capabilities.getEvaluated();
    const aiDisclosureGate = new ThirdPartyAIDisclosureGate();
    const aiProvider =
      evaluatedCaps.effectiveAiTransport === 'explicit_server_proxy'
        ? new HttpGeminiProvider({
            turnstileTokenProvider: createTurnstileTokenProvider(),
            disclosureGate: aiDisclosureGate,
          })
        : new DirectBrowserAIProvider({ disclosureGate: aiDisclosureGate });
    const routingStore = new DexieLocalRoutingStore();
    const localRouter = new LocalAIRoutingService({ store: routingStore });
    const aiService = new AIService(aiProvider, localRouter);
    const calibrationService = new CalibrationService(repository, aiService);
    const personalContextEngine = new PersonalContextEngine(repository);
    const coachActionService = new CoachActionService(repository, aiService, personalContextEngine, {
      xpService,
    });
    const platform = new WebPlatformCapabilityService();
    const social = new LocalSocialAdapter();
    const sync = new LocalOnlySyncEngine();
    const ads = new DisabledAdProvider();
    const adAvailability = new WebAdAvailabilityService();
    const premiumStore = new LocalPremiumPreferencesStore();
    const premiumBackend = new HttpPremiumBackendAdapter();
    const syncStorage = new DexieSyncStateStore();
    const e2eeKeyStore = new DexieE2eeKeyStore();
    const e2eeCrypto = new WebCryptoE2eeAdapter();
    const e2eeService = new E2eeClientService({
      backend: premiumBackend,
      cryptoPort: e2eeCrypto,
      keyStorage: e2eeKeyStore,
      preferencesStore: premiumStore,
    });
    const premiumService = new PremiumService({
      repository,
      backend: premiumBackend,
      store: premiumStore,
      syncStorage,
      isSensitiveSyncReady: () => e2eeService.isSensitiveSyncReady(),
    });
    const legalConsentStore = new LocalLegalConsentStore();
    const legalConsentService = new LegalConsentService({ store: legalConsentStore });
    const pwaLifecycle = new WebPwaLifecycleManager({
      onPrepareDbClose: () => {
        if (meridianDb.isOpen()) {
          meridianDb.close();
        }
      },
    });
    const pwaInstall = new PwaInstallController();

    if (typeof window !== 'undefined') {
      // Prevent older tabs from blocking IndexedDB schema upgrades during app updates
      meridianDb.on('versionchange', () => {
        meridianDb.close();
      });
      pwaLifecycle.start();
      pwaInstall.start();
      const cleanup = () => {
        xpSync.dispose();
        legalConsentService.dispose();
        pwaLifecycle.dispose();
        pwaInstall.dispose();
      };
      window.addEventListener('pagehide', cleanup, { once: true });
      window.addEventListener('beforeunload', cleanup, { once: true });
    }

    singleton = {
      repository,
      xpService,
      xpSync,
      aiService,
      calibrationService,
      personalContextEngine,
      coachActionService,
      capabilities,
      platform,
      social,
      sync,
      ads,
      adAvailability,
      aiDisclosureGate,
      eligibilitySync: {
        broadcast: broadcastLocalEligibilityChange,
        subscribe: subscribeLocalEligibilityChanges,
      },
      premiumService,
      e2eeService,
      legalConsentService,
      pwaLifecycle,
      pwaInstall,
    };
  }
  return singleton;
}
