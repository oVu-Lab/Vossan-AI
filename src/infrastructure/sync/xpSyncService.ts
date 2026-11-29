import {
  isValidXPSyncMessage,
  XP_SYNC_CHANNEL_NAME,
  type XPSyncEventMessage,
  type XPSyncListener,
  type XPSyncPublishInput,
  type XPSyncServicePort,
} from '../../domain/xpSyncContracts';

/**
 * Infrastructure adapter for cross-tab Experience (XP) synchronization (L2 Infrastructure).
 *
 * Uses the browser BroadcastChannel API on channel `meridian-xp-sync`.
 * - Broadcasts lightweight invalidation metadata ONLY after committed IndexedDB transactions.
 * - Ignores self-originating messages (`sourceTabId === this.tabId`) to prevent echo loops.
 * - Deduplicates processed `eventId`s with a bounded ring buffer to handle delayed replays.
 * - Safe under React StrictMode: channel is created once per service instance and never
 *   re-created on every render; explicit `dispose()` closes the channel cleanly.
 * - Falls back gracefully when BroadcastChannel is unavailable.
 */

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
}

export type BroadcastChannelFactory = (channelName: string) => BroadcastChannelLike;

export interface BroadcastChannelXPSyncOptions {
  channelName?: string;
  tabId?: string;
  maxSeenEvents?: number;
  channelFactory?: BroadcastChannelFactory;
}

function createUniqueId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export class BroadcastChannelXPSyncService implements XPSyncServicePort {
  public readonly tabId: string;
  public readonly isSupported: boolean;

  private readonly channelName: string;
  private readonly maxSeenEvents: number;
  private readonly channelFactory: BroadcastChannelFactory | null;
  private readonly listeners = new Set<XPSyncListener>();
  private readonly seenEventIds = new Set<string>();
  private readonly seenEventOrder: string[] = [];

  private channel: BroadcastChannelLike | null = null;
  private disposed = false;

  private readonly handleMessage = (event: { data: unknown }) => {
    if (this.disposed) return;
    const msg = event?.data;
    if (!isValidXPSyncMessage(msg)) return;

    // 1. Ignore messages originating from this tab (prevents echo & event loops)
    if (msg.sourceTabId === this.tabId) return;

    // 2. Ignore already-processed events
    if (this.seenEventIds.has(msg.eventId)) return;
    this.recordSeenEvent(msg.eventId);

    // 3. Notify all active subscribers (isolation per listener)
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(msg);
      } catch {
        // Isolate subscriber errors so one consumer never breaks sync for others
      }
    }
  };

  constructor(options: BroadcastChannelXPSyncOptions = {}) {
    this.channelName = options.channelName ?? XP_SYNC_CHANNEL_NAME;
    this.tabId = options.tabId ?? createUniqueId('tab');
    this.maxSeenEvents = Math.max(50, options.maxSeenEvents ?? 500);

    if (options.channelFactory) {
      this.channelFactory = options.channelFactory;
      this.isSupported = true;
    } else if (typeof BroadcastChannel !== 'undefined') {
      this.channelFactory = (name) => new BroadcastChannel(name);
      this.isSupported = true;
    } else {
      this.channelFactory = null;
      this.isSupported = false;
    }

    this.ensureChannel();
  }

  private ensureChannel(): BroadcastChannelLike | null {
    if (this.disposed || !this.isSupported || !this.channelFactory) {
      return null;
    }
    if (!this.channel) {
      try {
        const ch = this.channelFactory(this.channelName);
        ch.addEventListener('message', this.handleMessage);
        this.channel = ch;
      } catch {
        this.channel = null;
      }
    }
    return this.channel;
  }

  private recordSeenEvent(eventId: string): void {
    this.seenEventIds.add(eventId);
    this.seenEventOrder.push(eventId);
    while (this.seenEventOrder.length > this.maxSeenEvents) {
      const oldest = this.seenEventOrder.shift();
      if (oldest !== undefined) {
        this.seenEventIds.delete(oldest);
      }
    }
  }

  publish(input: XPSyncPublishInput): XPSyncEventMessage | null {
    if (this.disposed) return null;

    const nowIso = new Date().toISOString();
    const message: XPSyncEventMessage = {
      eventId: createUniqueId('xpevt'),
      eventType: input.eventType,
      sourceTabId: this.tabId,
      affectedDayId: input.affectedDayId,
      ...(input.entityId ? { entityId: input.entityId } : {}),
      ...(input.rewardId ? { rewardId: input.rewardId } : {}),
      ledgerRevision: input.ledgerRevision ?? nowIso,
      timestamp: nowIso,
    };

    // Record our own eventId defensively in case a custom channel echoes messages
    this.recordSeenEvent(message.eventId);

    const ch = this.ensureChannel();
    if (!ch) return null;

    try {
      ch.postMessage(message);
      return message;
    } catch {
      return null;
    }
  }

  subscribe(listener: XPSyncListener): () => void {
    if (this.disposed) {
      return () => {};
    }
    this.ensureChannel();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.listeners.clear();
    if (this.channel) {
      try {
        this.channel.removeEventListener('message', this.handleMessage);
        this.channel.close();
      } catch {
        // Ignore close errors on already-closed channels
      }
      this.channel = null;
    }
  }
}

export class NoopXPSyncService implements XPSyncServicePort {
  public readonly tabId = 'noop-tab';
  public readonly isSupported = false;

  publish(): XPSyncEventMessage | null {
    return null;
  }

  subscribe(): () => void {
    return () => {};
  }

  dispose(): void {
    // No-op
  }
}
