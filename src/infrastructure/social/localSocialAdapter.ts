import type {
  FriendSummary,
  PublicProfileCard,
  SharedChallengePreview,
  SocialService,
  SyncEngine,
  SyncStatus,
} from '../../domain/socialContracts';

/**
 * Local-first implementation of SocialService and SyncEngine.
 * Never fabricates remote friends or fake cloud synchronization.
 */
export class LocalSocialAdapter implements SocialService {
  readonly mode = 'local-only' as const;

  getLocalProfileCard(
    displayName: string,
    level: number,
    title: string,
    badgeId: string | null,
  ): PublicProfileCard {
    const cleanHandle = (displayName || 'explorer')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    return {
      handle: `@${cleanHandle || 'explorer'}`,
      displayName: displayName || 'Explorer',
      level,
      title,
      equippedBadgeId: badgeId,
      isLocalOnly: true,
    };
  }

  async listFriends(): Promise<{ available: boolean; reason?: string; items: FriendSummary[] }> {
    return {
      available: false,
      reason: 'Community accounts and friend connections require an online backend, which is not enabled in local-first mode.',
      items: [],
    };
  }

  async listSharedChallenges(): Promise<{ available: boolean; reason?: string; items: SharedChallengePreview[] }> {
    return {
      available: false,
      reason: 'Shared group challenges and leaderboards are offline in local-first mode. Personal challenges work locally.',
      items: [],
    };
  }
}

export class LocalOnlySyncEngine implements SyncEngine {
  getStatus(): SyncStatus {
    return {
      state: 'local-only',
      lastSyncedAt: null,
      backendConfigured: false,
      message: 'All personal data is stored privately on this device via IndexedDB. Use Data Management to export or move backups.',
    };
  }

  async syncNow(): Promise<SyncStatus> {
    return this.getStatus();
  }
}
