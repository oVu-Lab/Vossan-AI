import {
  evaluateSensitiveSyncReadiness,
  formatShortAuthString,
  type E2eeAccountStateResponse,
  type E2eeBrowserCompatibilityReport,
  type E2eeDeviceRecord,
} from '../domain/e2eeContracts';
import type { AuthenticatedAccount } from '../domain/premiumContracts';
import type {
  E2eeClientServicePort,
  E2eeClientStatusSnapshot,
  E2eeCryptoPort,
  E2eeKeyRingHandle,
  E2eeKeyStoragePort,
  PersistedDeviceKeyPairRecord,
  PremiumBackendPort,
  PremiumPreferencesStorePort,
} from './ports';

/**
 * Cross-Device End-to-End Encryption (E2EE) Client Orchestration Service (L1 Application).
 *
 * Security Invariants:
 * - Pure L1 Application: ZERO React, Dexie, D1, Cloudflare, or raw crypto imports.
 * - Never logs Recovery Keys, plaintext AMKs, or private keys.
 * - Never persists Recovery Keys to localStorage, preferences, or IndexedDB.
 * - Persists ONLY the device's non-extractable ECDH P-256 CryptoKey pair via `E2eeKeyStoragePort`.
 * - Keeps sensitive sync (`reflection`, `coach_conversation`) disabled until ALL 7 prerequisites
 *   in `evaluateSensitiveSyncReadiness` pass simultaneously.
 * - Handles concurrent rotation (`409 E2EE_STATE_CONFLICT`) and revocation cleanly.
 */

function createInitialStatus(): E2eeClientStatusSnapshot {
  return {
    loading: false,
    compatibility: null,
    serverState: null,
    localDeviceFingerprint: null,
    localDeviceSas: null,
    deviceKeypairPersisted: false,
    unlockedKeyVersions: [],
    readiness: evaluateSensitiveSyncReadiness({
      webCryptoSupported: false,
      deviceKeypairPersisted: false,
      accountInitialized: false,
      hasRecoveryBlob: false,
      deviceStatus: 'unregistered',
      currentKeyVersion: 0,
      hasCurrentKeyVersionUnlocked: false,
      rotationRequired: false,
    }),
  };
}

function createRotationIdempotencyKey(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 18);
  return `rot_${Date.now().toString(36)}_${rand}`;
}

export class E2eeClientService implements E2eeClientServicePort {
  private readonly backend: PremiumBackendPort;
  private readonly cryptoPort: E2eeCryptoPort;
  private readonly keyStorage: E2eeKeyStoragePort;
  private readonly preferencesStore: PremiumPreferencesStorePort;
  private readonly now: () => number;

  private activeKeyRing: E2eeKeyRingHandle | null = null;
  private status: E2eeClientStatusSnapshot = createInitialStatus();
  private readonly listeners = new Set<(status: E2eeClientStatusSnapshot) => void>();

  constructor(deps: {
    backend: PremiumBackendPort;
    cryptoPort: E2eeCryptoPort;
    keyStorage: E2eeKeyStoragePort;
    preferencesStore: PremiumPreferencesStorePort;
    now?: () => number;
  }) {
    this.backend = deps.backend;
    this.cryptoPort = deps.cryptoPort;
    this.keyStorage = deps.keyStorage;
    this.preferencesStore = deps.preferencesStore;
    this.now = deps.now ?? (() => Date.now());
    // Enforce strict E2EE KeyRing requirement so sensitive sync never falls back to legacy localStorage keys
    this.preferencesStore.setRequireE2eeKeyRing?.(true);
  }

  getStatus(): E2eeClientStatusSnapshot {
    return this.status;
  }

  subscribe(listener: (status: E2eeClientStatusSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  isSensitiveSyncReady(): boolean {
    return this.status.readiness.ready && this.activeKeyRing !== null;
  }

  private updateStatus(next: E2eeClientStatusSnapshot): E2eeClientStatusSnapshot {
    this.status = next;
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(next);
      } catch {
        // isolate subscriber errors
      }
    }
    return next;
  }

  private buildSnapshot(params: {
    loading: boolean;
    compatibility: E2eeBrowserCompatibilityReport;
    serverState: E2eeAccountStateResponse | null;
    localRecord: PersistedDeviceKeyPairRecord | null;
  }): E2eeClientStatusSnapshot {
    const unlockedVersions = this.activeKeyRing ? this.activeKeyRing.getAvailableKeyVersions() : [];
    const currentVersion = params.serverState?.currentKeyVersion ?? 0;
    const hasCurrentVersionUnlocked =
      Boolean(this.activeKeyRing) &&
      currentVersion >= 1 &&
      unlockedVersions.includes(currentVersion);

    const readiness = evaluateSensitiveSyncReadiness({
      webCryptoSupported: params.compatibility.supported,
      deviceKeypairPersisted: Boolean(params.localRecord),
      accountInitialized: Boolean(params.serverState?.initialized),
      hasRecoveryBlob: Boolean(params.serverState?.hasRecoveryBlob),
      deviceStatus: params.serverState?.deviceStatus ?? 'unregistered',
      currentKeyVersion: currentVersion,
      hasCurrentKeyVersionUnlocked: hasCurrentVersionUnlocked,
      rotationRequired: Boolean(params.serverState?.rotationRequired),
    });

    const fp = params.localRecord?.publicKeyFingerprint ?? null;
    return {
      loading: params.loading,
      compatibility: params.compatibility,
      serverState: params.serverState,
      localDeviceFingerprint: fp,
      localDeviceSas: fp ? formatShortAuthString(fp) : null,
      deviceKeypairPersisted: Boolean(params.localRecord),
      unlockedKeyVersions: unlockedVersions,
      readiness,
    };
  }

  private attachRing(ring: E2eeKeyRingHandle): void {
    if (this.activeKeyRing && this.activeKeyRing !== ring) {
      this.activeKeyRing.wipe();
    }
    this.activeKeyRing = ring;
    this.preferencesStore.attachE2eeKeyRing?.(ring);
  }

  private detachRing(): void {
    this.activeKeyRing?.wipe();
    this.activeKeyRing = null;
    this.preferencesStore.detachE2eeKeyRing?.();
  }

  private async ensureLocalDeviceKeyPair(
    account: AuthenticatedAccount,
    deviceId: string,
  ): Promise<PersistedDeviceKeyPairRecord> {
    const existing = await this.keyStorage.getDeviceKeyPair(deviceId);
    if (existing && existing.accountIdHash === account.accountIdHash) {
      return existing;
    }
    const generated = await this.cryptoPort.generateDeviceKeyPair(deviceId);
    const record: PersistedDeviceKeyPairRecord = {
      deviceId,
      accountIdHash: account.accountIdHash,
      privateKey: generated.privateKey,
      publicKey: generated.publicKey,
      publicKeyJwk: generated.publicKeyJwk,
      publicKeyFingerprint: generated.publicKeyFingerprint,
      createdAtIso: new Date(this.now()).toISOString(),
    };
    await this.keyStorage.saveDeviceKeyPair(record);
    return record;
  }

  async refreshState(
    account: AuthenticatedAccount,
    deviceId: string,
  ): Promise<E2eeClientStatusSnapshot> {
    const compatibility = this.status.compatibility ?? (await this.cryptoPort.checkSupport());
    this.updateStatus({ ...this.status, loading: true, compatibility });

    const localRecordRaw = await this.keyStorage.getDeviceKeyPair(deviceId);
    const localRecord =
      localRecordRaw && localRecordRaw.accountIdHash === account.accountIdHash ? localRecordRaw : null;

    if (!this.backend.getE2eeState) {
      this.detachRing();
      return this.updateStatus(
        this.buildSnapshot({
          loading: false,
          compatibility,
          serverState: null,
          localRecord,
        }),
      );
    }

    try {
      const serverState = await this.backend.getE2eeState(deviceId);

      // If this device is authorized and we have its persisted non-extractable private key,
      // unwrap the latest device-wrapped envelope into the in-memory E2eeKeyRing.
      if (
        serverState.initialized &&
        serverState.deviceStatus === 'authorized' &&
        localRecord &&
        serverState.wrappedKeys.length > 0
      ) {
        const latestEnvelope =
          serverState.wrappedKeys.find((w) => w.keyVersion === serverState.currentKeyVersion) ??
          serverState.wrappedKeys[serverState.wrappedKeys.length - 1];
        if (latestEnvelope) {
          try {
            const ring = await this.cryptoPort.unwrapKeyRingForDevice({
              envelope: latestEnvelope,
              accountIdHash: account.accountIdHash,
              deviceId,
              devicePrivateKey: localRecord.privateKey,
              expectedKeyVersion: latestEnvelope.keyVersion,
            });
            this.attachRing(ring);
          } catch {
            // Local device keypair no longer matches server wrap (e.g. cleared browser storage)
            this.detachRing();
          }
        } else {
          this.detachRing();
        }
      } else {
        this.detachRing();
      }

      return this.updateStatus(
        this.buildSnapshot({
          loading: false,
          compatibility,
          serverState,
          localRecord,
        }),
      );
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'DEVICE_REVOKED') {
        this.detachRing();
        await this.keyStorage.deleteDeviceKeyPair(deviceId);
        return this.updateStatus(
          this.buildSnapshot({
            loading: false,
            compatibility,
            serverState: {
              initialized: true,
              currentKeyVersion: this.status.serverState?.currentKeyVersion ?? 1,
              currentKeyId: this.status.serverState?.currentKeyId ?? null,
              stateVersion: this.status.serverState?.stateVersion ?? 1,
              rotationRequired: false,
              hasRecoveryBlob: true,
              deviceStatus: 'revoked',
              wrappedKeys: [],
            },
            localRecord: null,
          }),
        );
      }
      this.updateStatus({ ...this.status, loading: false, compatibility });
      throw err;
    }
  }

  /**
   * Step 1 of Initial Enrollment:
   * Persists a non-extractable ECDH P-256 device keypair in IndexedDB and generates a fresh
   * 256-bit Recovery Key in memory ONLY (never stored in preferences or sent to server).
   * Refreshing the page before `completeInitialEnrollment` leaves the server uninitialized
   * so no partial enrollment occurs.
   */
  async prepareInitialEnrollment(
    account: AuthenticatedAccount,
    deviceId: string,
  ): Promise<{ recoveryKey: string; deviceFingerprint: string; deviceSas: string }> {
    const compatibility = this.status.compatibility ?? (await this.cryptoPort.checkSupport());
    if (!compatibility.supported) {
      throw new Error('This browser does not support the Web Crypto algorithms required for end-to-end encryption.');
    }
    const localRecord = await this.ensureLocalDeviceKeyPair(account, deviceId);
    const recoveryKey = this.cryptoPort.generateRecoveryKey();
    return {
      recoveryKey,
      deviceFingerprint: localRecord.publicKeyFingerprint,
      deviceSas: formatShortAuthString(localRecord.publicKeyFingerprint),
    };
  }

  /**
   * Step 2 of Initial Enrollment:
   * Requires explicit user confirmation that the Recovery Key has been saved before
   * bootstrapping the account E2EE key state on the server.
   */
  async completeInitialEnrollment(params: {
    account: AuthenticatedAccount;
    deviceId: string;
    recoveryKey: string;
    userConfirmedSaved: boolean;
  }): Promise<E2eeClientStatusSnapshot> {
    if (!params.userConfirmedSaved) {
      throw new Error('Please confirm that you have saved your Recovery Key before finishing setup.');
    }
    if (!this.backend.bootstrapE2ee) {
      throw new Error('Encrypted sync setup is not available right now.');
    }

    const localRecord = await this.ensureLocalDeviceKeyPair(params.account, params.deviceId);
    const ring = await this.cryptoPort.createInitialKeyRing(params.account.accountIdHash);
    const [selfWrappedKey, recoveryBlob, verifier] = await Promise.all([
      ring.wrapForDevice({
        targetDeviceId: params.deviceId,
        targetPublicKeyJwk: localRecord.publicKeyJwk,
      }),
      ring.wrapForRecovery({
        recoveryKey: params.recoveryKey,
      }),
      ring.deriveCurrentRecoveryVerifier(),
    ]);

    try {
      await this.backend.bootstrapE2ee({
        deviceId: params.deviceId,
        publicKeyJwk: localRecord.publicKeyJwk,
        publicKeyFingerprint: localRecord.publicKeyFingerprint,
        selfWrappedKey,
        recoveryBlob,
        recoveryVerifierHash: verifier.recoveryVerifierHash,
      });
    } catch (err) {
      ring.wipe();
      throw err;
    }

    this.attachRing(ring);
    return this.refreshState(params.account, params.deviceId);
  }

  /**
   * Requests enrollment for a new device (`pending_approval`).
   * Never self-authorizes; returns the device's Short Authentication String (SAS) for
   * out-of-band verification on an already-authorized device.
   */
  async requestDeviceEnrollment(
    account: AuthenticatedAccount,
    deviceId: string,
  ): Promise<{ device: E2eeDeviceRecord; deviceSas: string; status: E2eeClientStatusSnapshot }> {
    if (!this.backend.requestE2eeDeviceEnrollment) {
      throw new Error('Device enrollment is not available right now.');
    }
    const localRecord = await this.ensureLocalDeviceKeyPair(account, deviceId);
    const res = await this.backend.requestE2eeDeviceEnrollment({
      deviceId,
      publicKeyJwk: localRecord.publicKeyJwk,
      publicKeyFingerprint: localRecord.publicKeyFingerprint,
    });
    const status = await this.refreshState(account, deviceId);
    return {
      device: res.device,
      deviceSas: formatShortAuthString(localRecord.publicKeyFingerprint),
      status,
    };
  }

  /**
   * Approves a pending device from an already-authorized device by wrapping the
   * current Account Master Key bundle to the pending device's public key.
   */
  async approvePendingDevice(params: {
    account: AuthenticatedAccount;
    approverDeviceId: string;
    targetDevice: E2eeDeviceRecord;
  }): Promise<E2eeClientStatusSnapshot> {
    if (!this.backend.approveE2eeDeviceEnrollment) {
      throw new Error('Device approval is not available right now.');
    }
    if (!this.activeKeyRing) {
      throw new Error('This device does not currently have the encryption key unlocked.');
    }
    if (this.status.serverState?.rotationRequired) {
      throw new Error('Rotate your encryption key first before approving a new device.');
    }
    const wrappedKey = await this.activeKeyRing.wrapForDevice({
      targetDeviceId: params.targetDevice.deviceId,
      targetPublicKeyJwk: params.targetDevice.publicKeyJwk,
    });
    await this.backend.approveE2eeDeviceEnrollment({
      approverDeviceId: params.approverDeviceId,
      targetDeviceId: params.targetDevice.deviceId,
      wrappedKey,
      expectedStateVersion: this.status.serverState?.stateVersion,
    });
    return this.refreshState(params.account, params.approverDeviceId);
  }

  /**
   * Restores E2EE access on this device using the user's Recovery Key.
   * The Recovery Key is used strictly locally to unwrap the recovery blob and derive
   * the one-way `recoveryVerifier` proof; the Recovery Key NEVER leaves the browser.
   */
  async recoverWithRecoveryKey(params: {
    account: AuthenticatedAccount;
    deviceId: string;
    recoveryKey: string;
  }): Promise<E2eeClientStatusSnapshot> {
    if (!this.backend.getE2eeRecoveryBlob || !this.backend.recoverE2eeDevice) {
      throw new Error('Recovery is not available right now.');
    }
    const trimmed = params.recoveryKey.trim();
    if (!trimmed) {
      throw new Error('Please enter your Recovery Key.');
    }

    const blobRes = await this.backend.getE2eeRecoveryBlob(params.deviceId);

    let ring: E2eeKeyRingHandle;
    try {
      ring = await this.cryptoPort.unwrapKeyRingFromRecovery({
        blob: blobRes.recoveryBlob,
        accountIdHash: params.account.accountIdHash,
        recoveryKey: trimmed,
        expectedKeyVersion: blobRes.currentKeyVersion,
      });
    } catch {
      // Safe, consumer-facing error without leaking cryptographic diagnostics
      throw new Error('That Recovery Key is not valid for this account. Please check each character and try again.');
    }

    const localRecord = await this.ensureLocalDeviceKeyPair(params.account, params.deviceId);
    const [selfWrappedKey, verifier] = await Promise.all([
      ring.wrapForDevice({
        targetDeviceId: params.deviceId,
        targetPublicKeyJwk: localRecord.publicKeyJwk,
      }),
      ring.deriveCurrentRecoveryVerifier(),
    ]);

    try {
      await this.backend.recoverE2eeDevice({
        deviceId: params.deviceId,
        publicKeyJwk: localRecord.publicKeyJwk,
        publicKeyFingerprint: localRecord.publicKeyFingerprint,
        selfWrappedKey,
        recoveryVerifier: verifier.recoveryVerifier,
      });
    } catch (err) {
      ring.wipe();
      throw err;
    }

    this.attachRing(ring);
    return this.refreshState(params.account, params.deviceId);
  }

  prepareKeyRotationRecoveryKey(): string {
    return this.cryptoPort.generateRecoveryKey();
  }

  /**
   * Rotates the Account Master Key to `currentKeyVersion + 1` using Window 3's
   * concurrency-safe, idempotent `POST /api/e2ee/keys/rotate` protocol.
   * Re-wraps the updated key bundle for all currently authorized devices (excluding revoked devices)
   * and for the confirmed Recovery Key.
   */
  async rotateAccountKeys(params: {
    account: AuthenticatedAccount;
    actorDeviceId: string;
    recoveryKey: string;
    userConfirmedSaved: boolean;
    rotationIdempotencyKey?: string;
  }): Promise<E2eeClientStatusSnapshot> {
    if (!params.userConfirmedSaved) {
      throw new Error('Please confirm that your Recovery Key is saved before rotating your encryption key.');
    }
    if (!this.backend.rotateE2eeKeys) {
      throw new Error('Key rotation is not available right now.');
    }
    if (!this.activeKeyRing) {
      throw new Error('Unlock your encryption key on this device before rotating.');
    }

    // Fetch fresh server state so we have the exact authorizedDevices list and stateVersion
    const fresh = await this.refreshState(params.account, params.actorDeviceId);
    const serverState = fresh.serverState;
    if (!serverState || !serverState.initialized || serverState.deviceStatus !== 'authorized') {
      throw new Error('Only an authorized device can rotate the account encryption key.');
    }
    const authorizedDevices = serverState.authorizedDevices ?? [];
    if (authorizedDevices.length === 0) {
      throw new Error('No active authorized devices were found for key rotation.');
    }

    const expectedKeyVersion = serverState.currentKeyVersion;
    const expectedStateVersion = serverState.stateVersion;
    const idempotencyKey = params.rotationIdempotencyKey ?? createRotationIdempotencyKey();

    // Rotate in-memory KeyRing to v(n+1) while retaining historical keys for backward decryption
    const nextMat = await this.activeKeyRing.rotateToNextVersion();

    try {
      const wrappedKeys = await Promise.all(
        authorizedDevices.map((dev) =>
          this.activeKeyRing!.wrapForDevice({
            targetDeviceId: dev.deviceId,
            targetPublicKeyJwk: dev.publicKeyJwk,
          }),
        ),
      );
      const [recoveryBlob, verifier] = await Promise.all([
        this.activeKeyRing.wrapForRecovery({
          recoveryKey: params.recoveryKey.trim(),
        }),
        this.activeKeyRing.deriveCurrentRecoveryVerifier(),
      ]);

      await this.backend.rotateE2eeKeys({
        actorDeviceId: params.actorDeviceId,
        expectedKeyVersion,
        expectedStateVersion,
        newKeyId: nextMat.keyId,
        wrappedKeys,
        recoveryBlob,
        recoveryVerifierHash: verifier.recoveryVerifierHash,
        rotationIdempotencyKey: idempotencyKey,
      });
    } catch (err) {
      // On conflict or failure, refresh state from server so in-memory KeyRing matches authoritative server version
      await this.refreshState(params.account, params.actorDeviceId).catch(() => {});
      throw err;
    }

    return this.refreshState(params.account, params.actorDeviceId);
  }

  async clearInMemoryState(options?: { deleteLocalDeviceKey?: boolean; deviceId?: string }): Promise<void> {
    this.detachRing();
    if (options?.deleteLocalDeviceKey) {
      if (options.deviceId) {
        await this.keyStorage.deleteDeviceKeyPair(options.deviceId);
      } else {
        await this.keyStorage.clearAllDeviceKeyPairs();
      }
    }
    this.updateStatus(createInitialStatus());
  }
}
