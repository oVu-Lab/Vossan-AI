import type {
  LocalCustomRoutingConfig,
  LocalModelQuotaRecord,
  LocalRoutingHistoryEntry,
  LocalRoutingStore,
} from '../../domain/aiContracts';
import { meridianDb, type MeridianDatabase } from '../db/meridianDb';

/**
 * Dexie / IndexedDB Local-First AI Routing Store (L2 Infrastructure).
 *
 * Persists per-model RPM/TPM/RPD counters, cooldowns, health metrics, routing history,
 * and non-secret custom provider metadata across browser sessions.
 *
 * Multi-Tab Coordination:
 * - Acquires an exclusive Web Lock (`navigator.locks.request('meridian-ai-router-lock', ...)`)
 *   when available so simultaneous requests across multiple open browser tabs serialize
 *   atomically and never double-reserve model quota.
 * - Falls back gracefully to an in-process mutex chain in environments without Web Locks.
 * - Emits lightweight BroadcastChannel updates so sibling tabs stay aware of state changes.
 *
 * Security Invariant:
 * - Strictly stores non-secret routing/quota telemetry ONLY. API keys are NEVER written
 *   to IndexedDB, localStorage, or BroadcastChannel messages.
 */

const WEB_LOCK_NAME = 'meridian-ai-router-lock';
const BROADCAST_CHANNEL_NAME = 'meridian-ai-router';
const MAX_ROUTING_HISTORY = 200;

export class DexieLocalRoutingStore implements LocalRoutingStore {
  private readonly db: MeridianDatabase;
  private readonly channel: BroadcastChannel | null;
  private localMutexTail: Promise<void> = Promise.resolve();

  constructor(db: MeridianDatabase = meridianDb) {
    this.db = db;
    this.channel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(BROADCAST_CHANNEL_NAME)
        : null;
  }

  private broadcastChange(kind: 'state' | 'config' | 'clear'): void {
    try {
      this.channel?.postMessage({ type: 'meridian-ai-routing-updated', kind, ts: Date.now() });
    } catch {
      // BroadcastChannel may be closed or unavailable in restricted iframes
    }
  }

  async withExclusiveLock<T>(fn: () => Promise<T>): Promise<T> {
    const runWithInProcessMutex = async (): Promise<T> => {
      const previous = this.localMutexTail;
      let release!: () => void;
      this.localMutexTail = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        return await fn();
      } finally {
        release();
      }
    };

    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks.request(WEB_LOCK_NAME, { mode: 'exclusive' }, async () => {
        return runWithInProcessMutex();
      });
    }

    return runWithInProcessMutex();
  }

  async getAllModelStates(): Promise<Record<string, LocalModelQuotaRecord>> {
    const rows = await this.db.aiModelStates.toArray();
    const map: Record<string, LocalModelQuotaRecord> = {};
    for (const row of rows) {
      map[row.modelId] = row;
    }
    return map;
  }

  async saveModelState(state: LocalModelQuotaRecord): Promise<void> {
    await this.db.transaction('rw', this.db.aiModelStates, async () => {
      await this.db.aiModelStates.put(state);
    });
    this.broadcastChange('state');
  }

  async saveModelStates(states: LocalModelQuotaRecord[]): Promise<void> {
    if (states.length === 0) return;
    await this.db.transaction('rw', this.db.aiModelStates, async () => {
      await this.db.aiModelStates.bulkPut(states);
    });
    this.broadcastChange('state');
  }

  async appendHistory(entry: LocalRoutingHistoryEntry): Promise<void> {
    await this.db.transaction('rw', this.db.aiRoutingHistory, async () => {
      await this.db.aiRoutingHistory.put(entry);
      const count = await this.db.aiRoutingHistory.count();
      if (count > MAX_ROUTING_HISTORY) {
        const overflow = count - MAX_ROUTING_HISTORY;
        const oldest = await this.db.aiRoutingHistory
          .orderBy('timestampMs')
          .limit(overflow)
          .primaryKeys();
        if (oldest.length > 0) {
          await this.db.aiRoutingHistory.bulkDelete(oldest);
        }
      }
    });
  }

  async getHistory(limit = 50): Promise<LocalRoutingHistoryEntry[]> {
    return this.db.aiRoutingHistory
      .orderBy('timestampMs')
      .reverse()
      .limit(Math.max(1, limit))
      .toArray();
  }

  async getCustomConfig(): Promise<LocalCustomRoutingConfig | null> {
    const row = await this.db.aiLocalConfig.get('primary');
    return row ?? null;
  }

  async saveCustomConfig(config: LocalCustomRoutingConfig): Promise<void> {
    // Defense-in-depth: whitelist only non-secret fields so secrets can never enter IndexedDB
    const sanitized: LocalCustomRoutingConfig = {
      id: 'primary',
      provider: config.provider === 'custom' ? 'custom' : 'gemini',
      customBaseUrl: String(config.customBaseUrl ?? ''),
      customSelectedModel: String(config.customSelectedModel ?? ''),
      discoveredModels: Array.isArray(config.discoveredModels)
        ? config.discoveredModels.map((m) => ({
            id: String(m.id),
            name: String(m.name),
            supportsVision: Boolean(m.supportsVision),
            supportsAudio: Boolean(m.supportsAudio),
            supportsStreaming: Boolean(m.supportsStreaming),
          }))
        : [],
      updatedAtMs: typeof config.updatedAtMs === 'number' ? config.updatedAtMs : Date.now(),
    };
    await this.db.transaction('rw', this.db.aiLocalConfig, async () => {
      await this.db.aiLocalConfig.put(sanitized);
    });
    this.broadcastChange('config');
  }

  async clearAll(): Promise<void> {
    await this.db.transaction(
      'rw',
      [this.db.aiModelStates, this.db.aiRoutingHistory, this.db.aiLocalConfig],
      async () => {
        await this.db.aiModelStates.clear();
        await this.db.aiRoutingHistory.clear();
        await this.db.aiLocalConfig.clear();
      },
    );
    this.broadcastChange('clear');
  }
}
