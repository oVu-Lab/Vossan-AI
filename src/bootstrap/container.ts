import { AIService } from '../application/aiService';
import { CalibrationService } from '../application/calibrationService';
import { CoachActionService } from '../application/coachActionService';
import { LocalAIRoutingService } from '../application/localRoutingService';
import { PersonalContextEngine } from '../application/personalContextEngine';
import type { AppServices } from '../application/ports';
import { XPService } from '../application/xpService';
import { DexieLocalRoutingStore } from '../infrastructure/ai/dexieRoutingStore';
import { DirectBrowserAIProvider } from '../infrastructure/ai/directBrowserAIProvider';
import { HttpGeminiProvider } from '../infrastructure/ai/httpGeminiProvider';
import { DexieMeridianRepository } from '../infrastructure/db/dexieRepository';
import { WebPlatformCapabilityService } from '../infrastructure/platform/webPlatformAdapter';
import {
  LocalOnlyCapabilityBoundary,
  LocalOnlySyncEngine,
  LocalSocialAdapter,
} from '../infrastructure/social/localSocialAdapter';
import { BroadcastChannelXPSyncService } from '../infrastructure/sync/xpSyncService';
import { DisabledAdProvider } from '../infrastructure/ads/adConfig';

let singleton: AppServices | null = null;

/**
 * Composition root (L4 Bootstrap).
 *
 * Free Local-First Default:
 * - Uses `DirectBrowserAIProvider` so Free BYOK users send AI requests directly
 *   from their browser to Google Gemini (or their custom HTTPS provider) with
 *   0 Meridian Worker requests and local-only key storage.
 * - Preserves `HttpGeminiProvider` only when explicitly authorized via
 *   `capabilities.getEvaluated().effectiveAiTransport === 'explicit_server_proxy'`.
 * - Never silently falls back from direct browser provider to Meridian Workers.
 */
export function getAppContainer(): AppServices {
  if (!singleton) {
    const repository = new DexieMeridianRepository();
    const xpSync = new BroadcastChannelXPSyncService();
    const xpService = new XPService(repository, { syncService: xpSync });
    const capabilities = new LocalOnlyCapabilityBoundary();
    const evaluatedCaps = capabilities.getEvaluated();
    const aiProvider =
      evaluatedCaps.effectiveAiTransport === 'explicit_server_proxy'
        ? new HttpGeminiProvider()
        : new DirectBrowserAIProvider();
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

    if (typeof window !== 'undefined') {
      const cleanup = () => {
        xpSync.dispose();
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
    };
  }
  return singleton;
}
