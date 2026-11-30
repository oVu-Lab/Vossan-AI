import {
  isDaySessionSyncEntityId,
  type AccountDeletionResponse,
  type AuthenticatedAccount,
  type CloudAccountExportPayload,
  type CommunityCommentRecord,
  type CommunityFeedResponse,
  type CommunityPostCategory,
  type CommunityPostDetailResponse,
  type CommunityPostRecord,
  type CommunityReportReason,
  type DevicePlatform,
  type LeaderboardPageResponse,
  type LeaderboardPeriod,
  type LocalSyncConflictEntry,
  type PublicCommunityProfile,
  type RegisteredDeviceInfo,
  type ServerEntitlementSnapshot,
} from '../domain/premiumContracts';
import {
  isPlaintextPayloadForbidden,
  SYNC_PROTOCOL_LIMITS,
  type ServerSyncRecord,
  type SyncEntityType,
  type SyncMutationEnvelope,
} from '../domain/syncContracts';
import type { DaySessionRecord, XPRewardRecord } from '../domain/types';
import type {
  AppDataSnapshot,
  MeridianRepository,
  PremiumBackendPort,
  PremiumLocalState,
  PremiumPreferencesStorePort,
  PremiumServicePort,
  SyncRunOutcome,
} from './ports';

export type { SyncRunOutcome } from './ports';

/**
 * Premium Mode Application Service (L1 Application).
 *
 * Production-ready multi-device sync invariants:
 * - Zero React, Dexie, D1, Cloudflare, or raw fetch imports.
 * - Free Mode Zero-Cloud Guarantee: When `premiumModeEnabled === false`, NO cloud sync
 *   or background backend calls are initiated.
 * - Tracks per-entity server versions and content hashes so only changed records are pushed
 *   with accurate `baseVersion` (preventing false self-conflicts) and local deletions emit
 *   `op: 'delete', tombstone: true` so deletions propagate across devices.
 * - Pulls and reconciles append-only `XPRewardRecord` & `DaySessionRecord` entries cleanly.
 * - Sensitive entities (`reflection`, `coach_conversation`) are synced ONLY with explicit
 *   opt-in consent and ALWAYS client-side AES-256-GCM encrypted before leaving the device.
 */

function entityKey(entityType: SyncEntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}

function stableHash(value: unknown): string {
  const json = JSON.stringify(value) ?? '';
  let h = 2166136261;
  for (let i = 0; i < json.length; i += 1) {
    h ^= json.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export class PremiumService implements PremiumServicePort {
  private readonly repository: MeridianRepository;
  private readonly backend: PremiumBackendPort;
  private readonly store: PremiumPreferencesStorePort;

  constructor(deps: {
    repository: MeridianRepository;
    backend: PremiumBackendPort;
    store: PremiumPreferencesStorePort;
  }) {
    this.repository = deps.repository;
    this.backend = deps.backend;
    this.store = deps.store;
  }

  getLocalState(): PremiumLocalState {
    return this.store.loadState();
  }

  subscribeLocalState(listener: (state: PremiumLocalState) => void): () => void {
    return this.store.subscribe(listener);
  }

  setPremiumModeEnabled(enabled: boolean): PremiumLocalState {
    return this.store.saveState({
      premiumModeEnabled: enabled,
      ...(enabled ? { adConsentGranted: true } : {}),
      updatedAtIso: new Date().toISOString(),
    });
  }

  setAdConsentGranted(granted: boolean): PremiumLocalState {
    return this.store.saveState({
      adConsentGranted: granted,
      updatedAtIso: new Date().toISOString(),
    });
  }

  updateSyncConsents(patch: {
    multiDeviceSyncEnabled?: boolean;
    syncReflections?: boolean;
    syncCoachHistory?: boolean;
  }): PremiumLocalState {
    return this.store.saveState({
      ...patch,
      updatedAtIso: new Date().toISOString(),
    });
  }

  getOutboxCount(): number {
    return this.store.loadOutbox().length;
  }

  getUnresolvedConflicts(): LocalSyncConflictEntry[] {
    return this.store.loadConflicts();
  }

  /* ------------------------- Account & Devices ------------------------- */

  async checkSession(): Promise<{
    authenticated: boolean;
    user: AuthenticatedAccount | null;
    deviceId?: string | null;
    previewModeFreeForAll: boolean;
  }> {
    const state = this.store.loadState();
    if (!state.premiumModeEnabled) {
      return { authenticated: false, user: null, previewModeFreeForAll: true };
    }
    return this.backend.getSession();
  }

  async registerAccount(params: {
    email: string;
    password: string;
    displayName: string;
    handle?: string;
    platform?: DevicePlatform;
  }): Promise<{ user: AuthenticatedAccount; deviceId: string; previewModeFreeForAll: boolean }> {
    const state = this.store.loadState();
    const res = await this.backend.register({
      email: params.email,
      password: params.password,
      displayName: params.displayName,
      handle: params.handle,
      deviceId: state.deviceId,
      deviceLabel: state.deviceLabel,
      platform: params.platform ?? 'web',
    });
    this.store.saveState({
      deviceId: res.deviceId,
      syncEpoch: res.user.syncEpoch,
      updatedAtIso: new Date().toISOString(),
    });
    return res;
  }

  async loginAccount(params: {
    email: string;
    password: string;
    platform?: DevicePlatform;
  }): Promise<{ user: AuthenticatedAccount; deviceId: string; previewModeFreeForAll: boolean }> {
    const state = this.store.loadState();
    const res = await this.backend.login({
      email: params.email,
      password: params.password,
      deviceId: state.deviceId,
      deviceLabel: state.deviceLabel,
      platform: params.platform ?? 'web',
    });
    this.store.saveState({
      deviceId: res.deviceId,
      syncEpoch: res.user.syncEpoch,
      updatedAtIso: new Date().toISOString(),
    });
    return res;
  }

  async logoutAccount(): Promise<void> {
    await this.backend.logout();
    this.store.saveState({
      multiDeviceSyncEnabled: false,
      updatedAtIso: new Date().toISOString(),
    });
  }

  async syncPublicProfileMetadata(patch: {
    displayName?: string;
    publicBio?: string;
    equippedBadgeId?: string | null;
  }): Promise<AuthenticatedAccount> {
    return this.backend.updateAccountProfile(patch);
  }

  async getEntitlements(): Promise<{
    entitlement: ServerEntitlementSnapshot | null;
    paymentIntegrationStatus: string;
    note: string;
  }> {
    return this.backend.getEntitlements();
  }

  async listDevices(): Promise<RegisteredDeviceInfo[]> {
    return this.backend.listDevices();
  }

  async revokeDevice(deviceId: string): Promise<void> {
    await this.backend.revokeDevice(deviceId);
  }

  async exportCloudAccount(): Promise<CloudAccountExportPayload> {
    return this.backend.exportCloudAccount();
  }

  async deleteCloudAccount(): Promise<AccountDeletionResponse> {
    const receipt = await this.backend.deleteCloudAccount();
    this.store.clearCloudSyncMetadata();
    return receipt;
  }

  /* ------------------------- Multi-Device Sync Engine ------------------------- */

  private async buildDeltaMutations(
    snapshot: AppDataSnapshot,
    account: AuthenticatedAccount,
    state: PremiumLocalState,
    knownState: Record<string, { version: number; hash: string }>,
  ): Promise<{ mutations: SyncMutationEnvelope[]; pendingHashes: Map<string, string> }> {
    const nowMs = Date.now();
    const mutations: SyncMutationEnvelope[] = [];
    const pendingHashes = new Map<string, string>();
    const currentKeys = new Set<string>();

    const considerCore = (entityType: SyncEntityType, entityId: string, payload: Record<string, unknown>) => {
      const k = entityKey(entityType, entityId);
      currentKeys.add(k);
      const hash = stableHash(payload);
      const prev = knownState[k];
      if (prev && prev.hash === hash) return; // Unchanged since last sync
      pendingHashes.set(k, hash);
      mutations.push({
        mutationId: `mut:${state.deviceId}:${entityType}:${entityId}:${hash}:${prev?.version ?? 0}`,
        deviceId: state.deviceId,
        syncEpoch: account.syncEpoch,
        entityType,
        entityId,
        op: 'upsert',
        baseVersion: prev?.version ?? 0,
        clientUpdatedAtMs: nowMs,
        payload,
      });
    };

    for (const goal of snapshot.goals) considerCore('goal', goal.id, goal as unknown as Record<string, unknown>);
    for (const ms of snapshot.milestones) considerCore('milestone', ms.id, ms as unknown as Record<string, unknown>);
    for (const habit of snapshot.habits) considerCore('habit', habit.id, habit as unknown as Record<string, unknown>);
    for (const log of snapshot.habitLogs) considerCore('habit_log', log.id, log as unknown as Record<string, unknown>);
    for (const task of snapshot.tasks) considerCore('task', task.id, task as unknown as Record<string, unknown>);
    for (const ev of snapshot.calendarEvents) considerCore('calendar_event', ev.id, ev as unknown as Record<string, unknown>);
    considerCore('preferences', snapshot.preferences.id, snapshot.preferences as unknown as Record<string, unknown>);
    considerCore('focus_settings', snapshot.focusSettings.id, snapshot.focusSettings as unknown as Record<string, unknown>);

    // Append-only XP Ledger & Day Sessions (NEVER sync raw mutable profile.xp)
    for (const entry of snapshot.xpLedger ?? []) {
      const k = entityKey('xp_ledger_entry', entry.idempotencyKey);
      currentKeys.add(k);
      const hash = stableHash(entry);
      const prev = knownState[k];
      if (prev && prev.hash === hash) continue;
      pendingHashes.set(k, hash);
      mutations.push({
        mutationId: `xp:${entry.idempotencyKey}:${entry.status}`,
        deviceId: state.deviceId,
        syncEpoch: account.syncEpoch,
        entityType: 'xp_ledger_entry',
        entityId: entry.idempotencyKey,
        op: 'upsert',
        baseVersion: prev?.version ?? 0,
        clientUpdatedAtMs: nowMs,
        payload: entry as unknown as Record<string, unknown>,
      });
    }

    for (const session of snapshot.daySessions ?? []) {
      const eId = `day_session:${session.dayId}`;
      const k = entityKey('xp_ledger_entry', eId);
      currentKeys.add(k);
      const hash = stableHash(session);
      const prev = knownState[k];
      if (prev && prev.hash === hash) continue;
      pendingHashes.set(k, hash);
      mutations.push({
        mutationId: `day_session:${session.dayId}:${session.status}:${session.committedXpTotal}`,
        deviceId: state.deviceId,
        syncEpoch: account.syncEpoch,
        entityType: 'xp_ledger_entry',
        entityId: eId,
        op: 'upsert',
        baseVersion: prev?.version ?? 0,
        clientUpdatedAtMs: nowMs,
        payload: session as unknown as Record<string, unknown>,
      });
    }

    // Sensitive entities: ONLY synced with explicit consent AND client-side AES-256-GCM encryption
    if (state.syncReflections) {
      for (const ref of snapshot.reflections) {
        const k = entityKey('reflection', ref.id);
        currentKeys.add(k);
        const hash = stableHash(ref);
        const prev = knownState[k];
        if (prev && prev.hash === hash) continue;
        pendingHashes.set(k, hash);
        const encryptedPayload = await this.store.encryptSensitivePayload(
          account.accountIdHash,
          'reflection',
          ref.id,
          account.syncEpoch,
          ref as unknown as Record<string, unknown>,
        );
        mutations.push({
          mutationId: `mut:${state.deviceId}:reflection:${ref.id}:${hash}:${prev?.version ?? 0}`,
          deviceId: state.deviceId,
          syncEpoch: account.syncEpoch,
          entityType: 'reflection',
          entityId: ref.id,
          op: 'upsert',
          baseVersion: prev?.version ?? 0,
          clientUpdatedAtMs: nowMs,
          encryptedPayload,
        });
      }
    }

    if (state.syncCoachHistory) {
      for (const conv of snapshot.conversations) {
        const convMessages = snapshot.messages.filter((m) => m.conversationId === conv.id);
        const bundle = { conversation: conv, messages: convMessages };
        const k = entityKey('coach_conversation', conv.id);
        currentKeys.add(k);
        const hash = stableHash(bundle);
        const prev = knownState[k];
        if (prev && prev.hash === hash) continue;
        pendingHashes.set(k, hash);
        const encryptedPayload = await this.store.encryptSensitivePayload(
          account.accountIdHash,
          'coach_conversation',
          conv.id,
          account.syncEpoch,
          bundle,
        );
        mutations.push({
          mutationId: `mut:${state.deviceId}:coach_conversation:${conv.id}:${hash}:${prev?.version ?? 0}`,
          deviceId: state.deviceId,
          syncEpoch: account.syncEpoch,
          entityType: 'coach_conversation',
          entityId: conv.id,
          op: 'upsert',
          baseVersion: prev?.version ?? 0,
          clientUpdatedAtMs: nowMs,
          encryptedPayload,
        });
      }
    }

    // Detect locally deleted entities that were previously synced -> emit tombstone delete mutations
    const deletableTypes = new Set<SyncEntityType>([
      'goal',
      'milestone',
      'habit',
      'habit_log',
      'task',
      'calendar_event',
      ...(state.syncReflections ? (['reflection'] as const) : []),
      ...(state.syncCoachHistory ? (['coach_conversation'] as const) : []),
    ]);

    for (const [k, meta] of Object.entries(knownState)) {
      if (currentKeys.has(k)) continue;
      const sep = k.indexOf(':');
      if (sep === -1) continue;
      const eType = k.slice(0, sep) as SyncEntityType;
      const eId = k.slice(sep + 1);
      if (!deletableTypes.has(eType)) continue;
      mutations.push({
        mutationId: `del:${state.deviceId}:${eType}:${eId}:${meta.version}:${nowMs}`,
        deviceId: state.deviceId,
        syncEpoch: account.syncEpoch,
        entityType: eType,
        entityId: eId,
        op: 'delete',
        tombstone: true,
        baseVersion: meta.version,
        clientUpdatedAtMs: nowMs,
      });
    }

    return { mutations, pendingHashes };
  }

  private async applyPulledRecordsToLocal(
    changes: readonly ServerSyncRecord[],
    knownState: Record<string, { version: number; hash: string }>,
  ): Promise<void> {
    if (changes.length === 0) return;
    for (const rec of changes) {
      const k = entityKey(rec.entityType, rec.entityId);
      const isDeleted = rec.deletedAtMs !== undefined;
      if (isDeleted) {
        if (rec.entityType === 'goal') await this.repository.deleteGoal(rec.entityId);
        else if (rec.entityType === 'milestone') await this.repository.deleteMilestone(rec.entityId);
        else if (rec.entityType === 'habit') await this.repository.deleteHabit(rec.entityId);
        else if (rec.entityType === 'habit_log') await this.repository.deleteHabitLog(rec.entityId);
        else if (rec.entityType === 'task') await this.repository.deleteTask(rec.entityId);
        else if (rec.entityType === 'calendar_event') await this.repository.deleteCalendarEvent(rec.entityId);
        else if (rec.entityType === 'reflection') await this.repository.deleteReflection(rec.entityId);
        else if (rec.entityType === 'coach_conversation') await this.repository.deleteConversation(rec.entityId);
        delete knownState[k];
        continue;
      }

      let payload: Record<string, unknown> | null = rec.payload ?? null;
      if (!payload && rec.encryptedPayload && isPlaintextPayloadForbidden(rec.entityType)) {
        payload = await this.store.decryptSensitivePayload(rec.encryptedPayload);
      }
      if (!payload) continue;

      if (rec.entityType === 'goal') await this.repository.upsertGoal(payload as never);
      else if (rec.entityType === 'milestone') await this.repository.upsertMilestone(payload as never);
      else if (rec.entityType === 'habit') await this.repository.upsertHabit(payload as never);
      else if (rec.entityType === 'habit_log') await this.repository.upsertHabitLog(payload as never);
      else if (rec.entityType === 'task') await this.repository.upsertTask(payload as never);
      else if (rec.entityType === 'calendar_event') await this.repository.upsertCalendarEvent(payload as never);
      else if (rec.entityType === 'preferences') await this.repository.savePreferences(payload as never);
      else if (rec.entityType === 'focus_settings') await this.repository.saveFocusSettings(payload as never);
      else if (rec.entityType === 'reflection') await this.repository.upsertReflection(payload as never);
      else if (rec.entityType === 'coach_conversation') {
        const conv = payload.conversation as never;
        const msgs = Array.isArray(payload.messages) ? payload.messages : [];
        if (conv) await this.repository.upsertConversation(conv);
        for (const msg of msgs) await this.repository.upsertMessage(msg as never);
      } else if (rec.entityType === 'xp_ledger_entry') {
        if (isDaySessionSyncEntityId(rec.entityId)) {
          await this.repository.upsertDaySessionRecord?.(payload as unknown as DaySessionRecord);
        } else {
          await this.repository.upsertXpLedgerRecord?.(payload as unknown as XPRewardRecord);
        }
      }

      knownState[k] = { version: rec.version, hash: stableHash(payload) };
    }
  }

  /**
   * Executes a full/incremental sync cycle:
   * 1. Pulls remote changes first when `lastServerSeq === 0` on a fresh device so existing cloud data
   *    merges cleanly before pushing local deltas.
   * 2. Pushes queued offline outbox + local deltas (edits & tombstones) in batches of up to 100.
   * 3. Pulls any remaining remote changes paginated by `snapshotHighWatermarkSeq` (up to 200/page).
   */
  async runSyncNow(account: AuthenticatedAccount): Promise<SyncRunOutcome> {
    const state = this.store.loadState();
    if (!state.premiumModeEnabled || !state.multiDeviceSyncEnabled) {
      throw new Error('Multi-device sync is disabled. Enable Premium Mode and Multi-Device Sync first.');
    }

    const knownState = this.store.loadEntitySyncState();
    let pulledCount = 0;
    let afterSeq = state.lastServerSeq;

    const runPullLoop = async () => {
      let frozenWatermark: number | undefined;
      let hasMore = true;
      let safetyPages = 0;
      while (hasMore && safetyPages < 50) {
        safetyPages += 1;
        const pullRes = await this.backend.pullSyncPage({
          deviceId: state.deviceId,
          syncEpoch: account.syncEpoch,
          afterServerSeq: afterSeq,
          snapshotHighWatermarkSeq: frozenWatermark,
          pageSize: SYNC_PROTOCOL_LIMITS.maxPullPageSize,
        });
        frozenWatermark = pullRes.snapshotHighWatermarkSeq;
        await this.applyPulledRecordsToLocal(pullRes.changes, knownState);
        pulledCount += pullRes.changes.length;
        afterSeq = Math.max(afterSeq, pullRes.cursor.serverSeq);
        hasMore = pullRes.hasMore;
      }
    };

    // On initial sync of a new/second device, pull remote changes first so local state gets server versions
    if (afterSeq === 0) {
      await runPullLoop();
      this.store.saveEntitySyncState(knownState);
    }

    const snapshot = await this.repository.loadAll();
    const existingOutbox = this.store.loadOutbox();
    const { mutations: deltaMutations, pendingHashes } = await this.buildDeltaMutations(
      snapshot,
      account,
      state,
      knownState,
    );

    // Deduplicate outbox + delta mutations by mutationId
    const seenIds = new Set<string>();
    const allToPush: SyncMutationEnvelope[] = [];
    for (const m of [...existingOutbox, ...deltaMutations]) {
      if (!seenIds.has(m.mutationId)) {
        seenIds.add(m.mutationId);
        allToPush.push(m);
      }
    }

    let pushedCount = 0;
    let latestSeq = afterSeq;
    const newConflicts: LocalSyncConflictEntry[] = [...this.store.loadConflicts()];

    for (let i = 0; i < allToPush.length; i += SYNC_PROTOCOL_LIMITS.maxMutationsPerBatch) {
      const chunk = allToPush.slice(i, i + SYNC_PROTOCOL_LIMITS.maxMutationsPerBatch);
      try {
        const pushRes = await this.backend.pushSyncBatch({
          deviceId: state.deviceId,
          syncEpoch: account.syncEpoch,
          cursor: {
            serverSeq: latestSeq,
            syncEpoch: account.syncEpoch,
            updatedAtIso: new Date().toISOString(),
          },
          mutations: chunk,
        });
        pushedCount += pushRes.accepted.length;
        latestSeq = Math.max(latestSeq, pushRes.cursor.serverSeq);

        for (const acc of pushRes.accepted) {
          const k = entityKey(acc.entityType, acc.entityId);
          const orig = chunk.find((m) => m.mutationId === acc.mutationId);
          if (orig?.op === 'delete') {
            delete knownState[k];
          } else {
            const hash = pendingHashes.get(k) ?? stableHash(orig?.payload ?? {});
            knownState[k] = { version: acc.version, hash };
          }
        }

        for (const item of pushRes.conflicts) {
          if (item.conflict.resolution === 'manual_merge_required' && item.serverRecord) {
            const localMut = chunk.find((m) => m.mutationId === item.conflict.mutationId);
            const conflictId = `${item.conflict.entityType}:${item.conflict.entityId}`;
            const filtered = newConflicts.filter((c) => c.id !== conflictId);
            filtered.push({
              id: conflictId,
              entityType: item.conflict.entityType,
              entityId: item.conflict.entityId,
              localPayload: (localMut?.payload as Record<string, unknown> | undefined) ?? null,
              serverRecord: item.serverRecord,
              conflict: item.conflict,
              detectedAtIso: new Date().toISOString(),
            });
            newConflicts.length = 0;
            newConflicts.push(...filtered);
          } else if (item.conflict.winner === 'server' && item.serverRecord) {
            // Deterministic server_wins -> rebase local record to server version
            await this.applyPulledRecordsToLocal([item.serverRecord], knownState);
          }
        }
      } catch (err) {
        this.store.saveOutbox(allToPush.slice(i));
        this.store.saveEntitySyncState(knownState);
        throw err;
      }
    }

    this.store.saveOutbox([]);
    this.store.saveConflicts(newConflicts);

    // Pull any changes from other devices that arrived before/during our push
    await runPullLoop();
    this.store.saveEntitySyncState(knownState);

    const syncedAtIso = new Date().toISOString();
    const finalSeq = Math.max(latestSeq, afterSeq);
    this.store.saveState({
      syncEpoch: account.syncEpoch,
      lastServerSeq: finalSeq,
      lastSyncedAtIso: syncedAtIso,
      updatedAtIso: syncedAtIso,
    });

    return {
      pushedCount,
      pulledCount,
      conflictCount: newConflicts.length,
      serverSeq: finalSeq,
      syncEpoch: account.syncEpoch,
      syncedAtIso,
    };
  }

  async resolveManualConflict(
    account: AuthenticatedAccount,
    conflictId: string,
    choice: 'keep_local' | 'keep_server',
  ): Promise<LocalSyncConflictEntry[]> {
    const conflicts = this.store.loadConflicts();
    const target = conflicts.find((c) => c.id === conflictId);
    if (!target) return conflicts;
    const knownState = this.store.loadEntitySyncState();

    if (choice === 'keep_server') {
      await this.applyPulledRecordsToLocal([target.serverRecord], knownState);
      this.store.saveEntitySyncState(knownState);
    } else if (choice === 'keep_local' && target.localPayload) {
      const state = this.store.loadState();
      const nowMs = Date.now();
      const mutation: SyncMutationEnvelope = isPlaintextPayloadForbidden(target.entityType)
        ? {
            mutationId: `resolve:${state.deviceId}:${target.entityType}:${target.entityId}:${nowMs}`,
            deviceId: state.deviceId,
            syncEpoch: account.syncEpoch,
            entityType: target.entityType,
            entityId: target.entityId,
            op: 'upsert',
            baseVersion: target.serverRecord.version,
            clientUpdatedAtMs: nowMs,
            encryptedPayload: await this.store.encryptSensitivePayload(
              account.accountIdHash,
              target.entityType as 'reflection' | 'coach_conversation',
              target.entityId,
              account.syncEpoch,
              target.localPayload,
            ),
          }
        : {
            mutationId: `resolve:${state.deviceId}:${target.entityType}:${target.entityId}:${nowMs}`,
            deviceId: state.deviceId,
            syncEpoch: account.syncEpoch,
            entityType: target.entityType,
            entityId: target.entityId,
            op: 'upsert',
            baseVersion: target.serverRecord.version,
            clientUpdatedAtMs: nowMs,
            payload: target.localPayload,
          };

      const pushRes = await this.backend.pushSyncBatch({
        deviceId: state.deviceId,
        syncEpoch: account.syncEpoch,
        cursor: {
          serverSeq: state.lastServerSeq,
          syncEpoch: account.syncEpoch,
          updatedAtIso: new Date(nowMs).toISOString(),
        },
        mutations: [mutation],
      });
      const acc = pushRes.accepted[0];
      if (acc) {
        knownState[entityKey(acc.entityType, acc.entityId)] = {
          version: acc.version,
          hash: stableHash(target.localPayload),
        };
        this.store.saveEntitySyncState(knownState);
      }
    }

    const remaining = conflicts.filter((c) => c.id !== conflictId);
    this.store.saveConflicts(remaining);
    return remaining;
  }

  /* ------------------------- Leaderboard & Community ------------------------- */

  async getLeaderboard(params: {
    period: LeaderboardPeriod;
    page?: number;
    pageSize?: number;
  }): Promise<LeaderboardPageResponse> {
    return this.backend.getLeaderboard(params);
  }

  async listCommunityPosts(params: {
    page?: number;
    pageSize?: number;
    category?: string;
  }): Promise<CommunityFeedResponse> {
    return this.backend.listCommunityPosts(params);
  }

  async getCommunityPostDetail(postId: string, commentsPage?: number): Promise<CommunityPostDetailResponse> {
    return this.backend.getCommunityPostDetail(postId, commentsPage);
  }

  async createCommunityPost(params: {
    category: CommunityPostCategory;
    title: string;
    body: string;
  }): Promise<CommunityPostRecord> {
    return this.backend.createCommunityPost(params);
  }

  async updateCommunityPost(
    postId: string,
    patch: { title?: string; body?: string; category?: CommunityPostCategory },
  ): Promise<CommunityPostRecord> {
    return this.backend.updateCommunityPost(postId, patch);
  }

  async deleteCommunityPost(postId: string): Promise<void> {
    return this.backend.deleteCommunityPost(postId);
  }

  async createCommunityComment(postId: string, body: string): Promise<CommunityCommentRecord> {
    return this.backend.createCommunityComment(postId, body);
  }

  async updateCommunityComment(commentId: string, body: string): Promise<CommunityCommentRecord> {
    return this.backend.updateCommunityComment(commentId, body);
  }

  async deleteCommunityComment(commentId: string): Promise<void> {
    return this.backend.deleteCommunityComment(commentId);
  }

  async reportCommunityContent(params: {
    targetType: 'post' | 'comment';
    targetId: string;
    reason: CommunityReportReason;
    details?: string;
  }): Promise<{ reportId: string; targetAutoHidden: boolean; alreadyReported: boolean }> {
    return this.backend.reportCommunityContent(params);
  }

  async getPublicCommunityProfile(handle: string): Promise<PublicCommunityProfile> {
    return this.backend.getPublicCommunityProfile(handle);
  }
}
