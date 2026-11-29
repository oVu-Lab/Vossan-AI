import { AIService } from '../application/aiService';
import { CalibrationService } from '../application/calibrationService';
import { CoachActionService } from '../application/coachActionService';
import { LocalAIRoutingService } from '../application/localRoutingService';
import { PersonalContextEngine } from '../application/personalContextEngine';
import type { AppServices } from '../application/ports';
import { XPService } from '../application/xpService';
import { DexieLocalRoutingStore } from '../infrastructure/ai/dexieRoutingStore';
import { HttpGeminiProvider } from '../infrastructure/ai/httpGeminiProvider';
import { DexieMeridianRepository } from '../infrastructure/db/dexieRepository';
import { WebPlatformCapabilityService } from '../infrastructure/platform/webPlatformAdapter';
import { LocalOnlySyncEngine, LocalSocialAdapter } from '../infrastructure/social/localSocialAdapter';
import { BroadcastChannelXPSyncService } from '../infrastructure/sync/xpSyncService';
import { DisabledAdProvider } from '../infrastructure/ads/adConfig';

let singleton: AppServices | null = null;

export function getAppContainer(): AppServices {
  if (!singleton) {
    const repository = new DexieMeridianRepository();
    const xpSync = new BroadcastChannelXPSyncService();
    const xpService = new XPService(repository, { syncService: xpSync });
    const aiProvider = new HttpGeminiProvider();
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
      platform,
      social,
      sync,
      ads,
    };
  }
  return singleton;
}
