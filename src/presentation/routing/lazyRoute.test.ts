import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clearChunkReloadGuard,
  isChunkLoadError,
  loadChunkWithRecovery,
  shouldAttemptChunkReload,
  type SessionStorageLike,
} from './lazyRoute';

function createMemorySessionStorage(): SessionStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Lazy Route Dynamic Import & Stale Chunk Recovery Suite', () => {
  it('1 & 2. First navigation to AI Coach and repeated navigation succeed cleanly with zero reload', async () => {
    const storage = createMemorySessionStorage();
    let reloadCount = 0;
    let importCalls = 0;

    const importer = async () => {
      importCalls += 1;
      return { default: 'AICoachPageComponent' };
    };

    const first = await loadChunkWithRecovery(importer, 'AICoachPage', {
      storage,
      reload: () => {
        reloadCount += 1;
      },
    });
    const second = await loadChunkWithRecovery(importer, 'AICoachPage', {
      storage,
      reload: () => {
        reloadCount += 1;
      },
    });

    assert.equal(first.default, 'AICoachPageComponent');
    assert.equal(second.default, 'AICoachPageComponent');
    assert.equal(importCalls, 2);
    assert.equal(reloadCount, 0);
  });

  it('3. Transient dynamic import failure recovers on in-place retry without reloading the page', async () => {
    const storage = createMemorySessionStorage();
    let reloadCount = 0;
    let attempts = 0;

    const res = await loadChunkWithRecovery(
      async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new TypeError(
            'Failed to fetch dynamically imported module: http://localhost:4173/assets/AICoachPage-CEmP-rse.js',
          );
        }
        return { default: 'RecoveredAICoachPage' };
      },
      'AICoachPage',
      {
        storage,
        reload: () => {
          reloadCount += 1;
        },
      },
    );

    assert.equal(attempts, 2);
    assert.equal(reloadCount, 0);
    assert.equal(res.default, 'RecoveredAICoachPage');
  });

  it('4 & 5. Stale chunk hash triggers at most ONE guarded reload and prevents infinite reload loops', async () => {
    const storage = createMemorySessionStorage();
    let nowMs = 1_700_000_000_000;
    let reloadCount = 0;
    const staleErr = new TypeError(
      'Failed to fetch dynamically imported module: http://localhost:4173/assets/AICoachPage-CEmP-rse.js',
    );

    assert.equal(isChunkLoadError(staleErr), true);
    assert.equal(shouldAttemptChunkReload('AICoachPage', { storage, now: () => nowMs }), true);

    // First stale-chunk failure triggers exactly one reload (and keeps Promise pending while reloading)
    let firstSettled = false;
    void loadChunkWithRecovery(
      async () => {
        throw staleErr;
      },
      'AICoachPage',
      {
        storage,
        now: () => nowMs,
        reload: () => {
          reloadCount += 1;
        },
      },
    ).finally(() => {
      firstSettled = true;
    });

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(reloadCount, 1, 'First stale chunk mismatch must trigger exactly 1 automatic reload');
    assert.equal(firstSettled, false);
    assert.equal(shouldAttemptChunkReload('AICoachPage', { storage, now: () => nowMs + 2_000 }), false);

    // Second failure within cooldown window (genuinely missing chunk) MUST NOT reload again — throws to ErrorBoundary!
    await assert.rejects(
      () =>
        loadChunkWithRecovery(
          async () => {
            throw staleErr;
          },
          'AICoachPage',
          {
            storage,
            now: () => nowMs + 2_000,
            reload: () => {
              reloadCount += 1;
            },
          },
        ),
      (err: unknown) => err === staleErr,
    );
    assert.equal(reloadCount, 1, 'Loop guard must prevent infinite reload loops');

    // After a successful load (or after cooldown expires), guard clears cleanly for future deploys
    clearChunkReloadGuard('AICoachPage', { storage });
    assert.equal(shouldAttemptChunkReload('AICoachPage', { storage, now: () => nowMs + 2_000 }), true);
  });

  it('6. Non-chunk runtime errors propagate immediately to ErrorBoundary without reloading', async () => {
    const storage = createMemorySessionStorage();
    let reloadCount = 0;
    let attempts = 0;

    await assert.rejects(
      () =>
        loadChunkWithRecovery(
          async () => {
            attempts += 1;
            throw new ReferenceError('Unexpected module initialization bug');
          },
          'AICoachPage',
          {
            storage,
            reload: () => {
              reloadCount += 1;
            },
          },
        ),
      (err: unknown) => err instanceof ReferenceError,
    );

    assert.equal(attempts, 1, 'Non-chunk errors must not be retried');
    assert.equal(reloadCount, 0, 'Non-chunk errors must never trigger page reload');
  });
});
