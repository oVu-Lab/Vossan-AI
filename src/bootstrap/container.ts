import { AIService } from '../application/aiService';
import { CalibrationService } from '../application/calibrationService';
import { LocalAIRoutingService } from '../application/localRoutingService';
import type { AppServices } from '../application/ports';
import { DexieLocalRoutingStore } from '../infrastructure/ai/dexieRoutingStore';
import { HttpGeminiProvider } from '../infrastructure/ai/httpGeminiProvider';
import { DexieMeridianRepository } from '../infrastructure/db/dexieRepository';
import { WebPlatformCapabilityService } from '../infrastructure/platform/webPlatformAdapter';
import { LocalOnlySyncEngine, LocalSocialAdapter } from '../infrastructure/social/localSocialAdapter';
import { DisabledAdProvider } from '../infrastructure/ads/adConfig';

let singleton: AppServices | null = null;

export function getAppContainer(): AppServices {
  if (!singleton) {
    const repository = new DexieMeridianRepository();
    const aiProvider = new HttpGeminiProvider();
    const routingStore = new DexieLocalRoutingStore();
    const localRouter = new LocalAIRoutingService({ store: routingStore });
    const aiService = new AIService(aiProvider, localRouter);
    const calibrationService = new CalibrationService(repository, aiService);
    const platform = new WebPlatformCapabilityService();
    const social = new LocalSocialAdapter();
    const sync = new LocalOnlySyncEngine();
    const ads = new DisabledAdProvider();
    singleton = { repository, aiService, calibrationService, platform, social, sync, ads };
  }
  return singleton;
}
