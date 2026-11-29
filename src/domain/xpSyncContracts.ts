/**
 * Domain Contracts for Multi-Tab Experience (XP) Synchronization (L0 Domain).
 *
 * Pure TypeScript — zero browser, React, Dexie, or framework dependencies.
 *
 * SECURITY & CONSISTENCY INVARIANTS:
 * - BroadcastChannel messages are strictly invalidation notifications, NEVER authoritative XP data.
 * - Messages contain ONLY minimal metadata (no XP balances, no API keys, no prompts, no private user content).
 * - Receiving tabs MUST reload authoritative state from IndexedDB.
 */

export const XP_SYNC_CHANNEL_NAME = 'meridian-xp-sync' as const;

export const XP_SYNC_EVENT_TYPES = [
  'XP_LEDGER_CHANGED',
  'XP_REWARD_ACTIVATED',
  'XP_REWARD_REVERSED',
  'XP_DAY_SETTLED',
  'XP_LEVEL_CHANGED',
  'XP_ACHIEVEMENT_UNLOCKED',
  'XP_RECONCILIATION_COMPLETED',
] as const;

export type XPSyncEventType = (typeof XP_SYNC_EVENT_TYPES)[number];

export interface XPSyncEventMessage {
  eventId: string;
  eventType: XPSyncEventType;
  sourceTabId: string;
  affectedDayId: string;
  entityId?: string;
  rewardId?: string;
  ledgerRevision: string;
  timestamp: string;
}

export interface XPSyncPublishInput {
  eventType: XPSyncEventType;
  affectedDayId: string;
  entityId?: string;
  rewardId?: string;
  ledgerRevision?: string;
}

export type XPSyncListener = (event: XPSyncEventMessage) => void;

export interface XPSyncServicePort {
  readonly tabId: string;
  readonly isSupported: boolean;
  publish(input: XPSyncPublishInput): XPSyncEventMessage | null;
  subscribe(listener: XPSyncListener): () => void;
  dispose(): void;
}

const VALID_EVENT_TYPE_SET = new Set<string>(XP_SYNC_EVENT_TYPES);

/**
 * Validates an incoming cross-tab BroadcastChannel message strictly.
 * Rejects malformed payloads or unexpected structures safely.
 */
export function isValidXPSyncMessage(payload: unknown): payload is XPSyncEventMessage {
  if (!payload || typeof payload !== 'object') return false;
  const candidate = payload as Record<string, unknown>;

  if (typeof candidate.eventId !== 'string' || candidate.eventId.length === 0 || candidate.eventId.length > 128) {
    return false;
  }
  if (typeof candidate.eventType !== 'string' || !VALID_EVENT_TYPE_SET.has(candidate.eventType)) {
    return false;
  }
  if (typeof candidate.sourceTabId !== 'string' || candidate.sourceTabId.length === 0 || candidate.sourceTabId.length > 128) {
    return false;
  }
  if (typeof candidate.affectedDayId !== 'string' || candidate.affectedDayId.length === 0 || candidate.affectedDayId.length > 32) {
    return false;
  }
  if (typeof candidate.ledgerRevision !== 'string' || candidate.ledgerRevision.length === 0 || candidate.ledgerRevision.length > 64) {
    return false;
  }
  if (typeof candidate.timestamp !== 'string' || candidate.timestamp.length === 0 || candidate.timestamp.length > 64) {
    return false;
  }
  if (candidate.entityId !== undefined && (typeof candidate.entityId !== 'string' || candidate.entityId.length > 160)) {
    return false;
  }
  if (candidate.rewardId !== undefined && (typeof candidate.rewardId !== 'string' || candidate.rewardId.length > 160)) {
    return false;
  }

  return true;
}
