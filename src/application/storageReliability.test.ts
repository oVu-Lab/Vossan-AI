import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyStorageFailure, describeStorageFailure, isIndexedDbAvailable } from './storageReliability';

function withIndexedDb<T>(fn: () => T): T {
  const previous = (globalThis as { indexedDB?: unknown }).indexedDB;
  (globalThis as { indexedDB?: unknown }).indexedDB = { open: () => ({}) };
  try {
    return fn();
  } finally {
    if (previous === undefined) {
      delete (globalThis as { indexedDB?: unknown }).indexedDB;
    } else {
      (globalThis as { indexedDB?: unknown }).indexedDB = previous;
    }
  }
}

test('missing IndexedDB is classified as unavailable and non-retryable', () => {
  const previous = (globalThis as { indexedDB?: unknown }).indexedDB;
  delete (globalThis as { indexedDB?: unknown }).indexedDB;
  try {
    assert.equal(isIndexedDbAvailable(), false);
    const info = classifyStorageFailure(new Error('anything'));
    assert.equal(info.kind, 'unavailable');
    assert.equal(info.retryable, false);
    assert.match(info.userMessage, /unavailable/i);
  } finally {
    if (previous !== undefined) (globalThis as { indexedDB?: unknown }).indexedDB = previous;
  }
});

test('quota failures are actionable and reassure that data was not deleted', () =>
  withIndexedDb(() => {
    const error = new Error('The quota has been exceeded.');
    error.name = 'QuotaExceededError';
    const info = classifyStorageFailure(error);
    assert.equal(info.kind, 'quota');
    assert.equal(info.retryable, true);
    assert.match(info.userMessage, /storage is full/i);
    assert.match(info.userMessage, /not deleted/i);
  }));

test('blocked database failures explain the other-tab condition', () =>
  withIndexedDb(() => {
    const info = classifyStorageFailure(new Error('Database is blocked by another tab'));
    assert.equal(info.kind, 'blocked');
    assert.match(info.userMessage, /close other vossan ai tabs/i);
    assert.match(info.userMessage, /not modified/i);
  }));

test('versionchange failures ask the user to keep one tab open', () =>
  withIndexedDb(() => {
    const error = new Error('The database is being upgraded');
    error.name = 'VersionError';
    const info = classifyStorageFailure(error);
    assert.equal(info.kind, 'versionchange');
    assert.match(info.userMessage, /one vossan ai tab/i);
  }));

test('aborted transactions are reported as rolled back, not data loss', () =>
  withIndexedDb(() => {
    const error = new Error('Transaction aborted');
    error.name = 'AbortError';
    const info = classifyStorageFailure(error);
    assert.equal(info.kind, 'transaction-abort');
    assert.match(info.userMessage, /rolled back/i);
    assert.match(info.userMessage, /unchanged/i);
  }));

test('security errors are treated as unavailable storage', () =>
  withIndexedDb(() => {
    const error = new Error('The operation is insecure.');
    error.name = 'SecurityError';
    const info = classifyStorageFailure(error);
    assert.equal(info.kind, 'unavailable');
  }));

test('unknown failures remain retryable and never claim success', () =>
  withIndexedDb(() => {
    const info = classifyStorageFailure(new Error('mystery'));
    assert.equal(info.kind, 'unknown');
    assert.equal(info.retryable, true);
    assert.equal(describeStorageFailure(new Error('mystery')), info.userMessage);
  }));
