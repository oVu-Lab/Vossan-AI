import type {
  E2eeCryptoPort,
  E2eeKeyRingHandle,
  E2eeKeyStoragePort,
  PersistedDeviceKeyPairRecord,
} from '../../application/ports';
import { meridianDb, type MeridianDatabase } from '../db/meridianDb';
import {
  checkWebCryptoE2eeSupport,
  E2eeKeyRing,
  generateAccountMasterKey,
  generateDeviceKeyPair,
  generateRecoveryKey,
  unwrapKeyBundleForDevice,
  unwrapKeyBundleFromRecovery,
} from './e2eeCrypto';

/**
 * Durable IndexedDB Store for Non-Extractable Device ECDH P-256 CryptoKey Pairs (L2 Infrastructure).
 *
 * Security invariants:
 * - Persists ONLY the device's own non-extractable `CryptoKey` pair (via IndexedDB structured cloning).
 * - NEVER stores Recovery Keys or plaintext Account Master Keys.
 * - Remains completely empty for Free Local-First users.
 */
export class DexieE2eeKeyStore implements E2eeKeyStoragePort {
  private readonly db: MeridianDatabase;

  constructor(db: MeridianDatabase = meridianDb) {
    this.db = db;
  }

  async getDeviceKeyPair(deviceId: string): Promise<PersistedDeviceKeyPairRecord | null> {
    return (await this.db.e2eeDeviceKeys.get(deviceId)) ?? null;
  }

  async saveDeviceKeyPair(record: PersistedDeviceKeyPairRecord): Promise<void> {
    await this.db.e2eeDeviceKeys.put(record);
  }

  async deleteDeviceKeyPair(deviceId: string): Promise<void> {
    await this.db.e2eeDeviceKeys.delete(deviceId);
  }

  async clearAllDeviceKeyPairs(): Promise<void> {
    await this.db.e2eeDeviceKeys.clear();
  }
}

/**
 * Deterministic in-memory `E2eeKeyStoragePort` for Node.js integration tests.
 */
export class InMemoryE2eeKeyStore implements E2eeKeyStoragePort {
  private readonly records = new Map<string, PersistedDeviceKeyPairRecord>();

  async getDeviceKeyPair(deviceId: string): Promise<PersistedDeviceKeyPairRecord | null> {
    return this.records.get(deviceId) ?? null;
  }

  async saveDeviceKeyPair(record: PersistedDeviceKeyPairRecord): Promise<void> {
    this.records.set(record.deviceId, record);
  }

  async deleteDeviceKeyPair(deviceId: string): Promise<void> {
    this.records.delete(deviceId);
  }

  async clearAllDeviceKeyPairs(): Promise<void> {
    this.records.clear();
  }
}

/**
 * Web Crypto adapter implementing `E2eeCryptoPort` using the existing Window 3 `e2eeCrypto.ts` engine.
 */
export class WebCryptoE2eeAdapter implements E2eeCryptoPort {
  async checkSupport() {
    return checkWebCryptoE2eeSupport();
  }

  async generateDeviceKeyPair(deviceId: string) {
    return generateDeviceKeyPair(deviceId, { extractablePrivateKey: false });
  }

  generateRecoveryKey(): string {
    return generateRecoveryKey();
  }

  async createInitialKeyRing(accountIdHash: string): Promise<E2eeKeyRingHandle> {
    const amk = generateAccountMasterKey(1);
    return E2eeKeyRing.createFromKeyMaterials({
      accountIdHash,
      currentKeyVersion: 1,
      keys: [amk],
    });
  }

  async unwrapKeyRingForDevice(params: {
    envelope: import('../../domain/e2eeContracts').DeviceWrappedKeyEnvelope;
    accountIdHash: string;
    deviceId: string;
    devicePrivateKey: CryptoKey;
    expectedKeyVersion?: number;
  }): Promise<E2eeKeyRingHandle> {
    const unwrapped = await unwrapKeyBundleForDevice(params);
    return E2eeKeyRing.createFromKeyMaterials({
      accountIdHash: params.accountIdHash,
      currentKeyVersion: unwrapped.currentKeyVersion,
      keys: unwrapped.keys,
    });
  }

  async unwrapKeyRingFromRecovery(params: {
    blob: import('../../domain/e2eeContracts').RecoveryKeyBlob;
    accountIdHash: string;
    recoveryKey: string;
    expectedKeyVersion?: number;
  }): Promise<E2eeKeyRingHandle> {
    const unwrapped = await unwrapKeyBundleFromRecovery(params);
    return E2eeKeyRing.createFromKeyMaterials({
      accountIdHash: params.accountIdHash,
      currentKeyVersion: unwrapped.currentKeyVersion,
      keys: unwrapped.keys,
    });
  }
}
