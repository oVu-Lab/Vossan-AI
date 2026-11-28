/**
 * Community-ready & future synchronization interfaces.
 * Initial local-first release implements these locally without fabricating remote sync.
 */

export interface PublicProfileCard {
  handle: string;
  displayName: string;
  level: number;
  title: string;
  equippedBadgeId: string | null;
  isLocalOnly: boolean;
}

export interface FriendSummary {
  id: string;
  displayName: string;
  status: 'accepted' | 'pending_incoming' | 'pending_outgoing';
}

export interface SharedChallengePreview {
  id: string;
  title: string;
  participantsCount: number;
  scope: 'local' | 'remote';
}

export interface SocialService {
  readonly mode: 'local-only' | 'connected';
  getLocalProfileCard(displayName: string, level: number, title: string, badgeId: string | null): PublicProfileCard;
  listFriends(): Promise<{ available: boolean; reason?: string; items: FriendSummary[] }>;
  listSharedChallenges(): Promise<{ available: boolean; reason?: string; items: SharedChallengePreview[] }>;
}

export type SyncState = 'local-only' | 'idle' | 'syncing' | 'error';

export interface SyncStatus {
  state: SyncState;
  lastSyncedAt: string | null;
  backendConfigured: boolean;
  message: string;
}

export interface ConflictResolver<T> {
  resolve(localItem: T, remoteItem: T): T;
}

export interface RemoteDataSource {
  readonly configured: boolean;
  pullSnapshot(): Promise<unknown | null>;
  pushSnapshot(payload: unknown): Promise<void>;
}

export interface SyncEngine {
  getStatus(): SyncStatus;
  syncNow(): Promise<SyncStatus>;
}
