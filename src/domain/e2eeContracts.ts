/**
 * Window 3 Cross-Device E2EE Key Management Domain Contracts (L0 Domain).
 *
 * Pure TypeScript: ZERO React, Dexie, D1, Cloudflare, or network dependencies.
 *
 * Cryptographic Design (Standard Web Crypto API Only):
 * - Device keypair: ECDH P-256 (non-extractable private key in browser IndexedDB).
 * - Account Master Key (AMK): 256-bit CSPRNG key per `keyVersion`.
 * - Purpose subkeys via HKDF-SHA256:
 *     - SyncDataKey = HKDF-SHA256(AMK, salt=UTF8(accountIdHash), info="meridian-sync-data-v1:<keyVersion>")
 *     - CloudVaultKey = HKDF-SHA256(AMK, salt=UTF8(accountIdHash), info="meridian-cloud-key-vault-v1:<keyVersion>")
 *     - RecoveryVerifier = HKDF-SHA256(AMK, salt=UTF8(accountIdHash), info="meridian-recovery-verifier-v1:<keyVersion>")
 * - Device-to-device key wrap: Ephemeral ECDH P-256 + HKDF-SHA256 + AES-256-GCM (96-bit IV, 128-bit tag)
 *   with bound AAD: `v1:wrap:device:<accountIdHash>:<targetDeviceId>:<keyVersion>`.
 * - Recovery Key wrap: 256-bit user-held Recovery Key + PBKDF2-SHA256 (600,000 iterations, 16-byte salt)
 *   + AES-256-GCM (96-bit IV, 128-bit tag) with bound AAD: `v1:wrap:recovery:<accountIdHash>:<keyVersion>`.
 * - Sensitive record encryption: AES-256-GCM (96-bit IV, 128-bit tag) with Window 1/2 AAD:
 *   `v1:<accountIdHash>:<entityType>:<entityId>:<syncEpoch>`.
 *
 * Honest Security Scope:
 * - Zero-knowledge confidentiality for sensitive entity payloads and Cloud Vault keys.
 * - Structural sync metadata remains visible to the server.
 * - Revocation prevents future key access and triggers key rotation, but CANNOT erase
 *   plaintext or keys already copied by a previously authorized device.
 */

export const E2EE_CRYPTO_CONSTANTS = {
  protocolVersion: 1,
  amkByteLength: 32, // 256-bit
  aesKeyBitLength: 256,
  gcmIvByteLength: 12, // 96-bit
  gcmTagBitLength: 128, // 16 bytes
  gcmTagByteLength: 16,
  hkdfSaltByteLength: 16,
  pbkdf2SaltByteLength: 16,
  pbkdf2MinIterations: 100_000,
  pbkdf2DefaultIterations: 600_000,
  recoveryKeyByteLength: 32, // 256-bit
  ecdhNamedCurve: 'P-256',
} as const;

export type E2eeDeviceEnrollmentStatus = 'pending_approval' | 'authorized' | 'revoked';

export interface E2eePublicKeyJwk {
  readonly kty: 'EC';
  readonly crv: 'P-256';
  readonly x: string;
  readonly y: string;
  readonly ext?: boolean;
}

export interface DevicePublicKeyBundle {
  readonly deviceId: string;
  readonly publicKeyJwk: E2eePublicKeyJwk;
  /** Lowercase hex SHA-256 fingerprint of canonical public key JWK */
  readonly publicKeyFingerprint: string;
}

/**
 * Device-wrapped Account Master Key (and optional historical key versions for backward decryption).
 * Never contains plaintext keys; bound to (accountIdHash, targetDeviceId, keyVersion) via GCM AAD.
 */
export interface DeviceWrappedKeyEnvelope {
  readonly version: 1;
  readonly algorithm: 'ECDH-P256-HKDF-SHA256-AES-256-GCM';
  readonly accountIdHash: string;
  readonly targetDeviceId: string;
  readonly keyId: string;
  readonly keyVersion: number;
  readonly ephemeralPublicKeyJwk: E2eePublicKeyJwk;
  /** Standard base64-encoded 16-byte HKDF salt */
  readonly hkdfSaltBase64: string;
  /** Standard base64-encoded 12-byte GCM IV */
  readonly ivBase64: string;
  /** Standard base64-encoded ciphertext + 16-byte GCM authentication tag */
  readonly ciphertextBase64: string;
  /** Exact bound AAD: `v1:wrap:device:<accountIdHash>:<targetDeviceId>:<keyVersion>` */
  readonly aad: string;
}

/**
 * Recovery-Key-wrapped Account Master Key bundle stored in D1.
 * The server NEVER receives the Recovery Key or plaintext AMK.
 */
export interface RecoveryKeyBlob {
  readonly version: 1;
  readonly kdf: 'PBKDF2-SHA256';
  readonly iterations: number;
  readonly cipher: 'AES-256-GCM';
  readonly accountIdHash: string;
  readonly keyId: string;
  readonly keyVersion: number;
  /** Standard base64-encoded 16-byte PBKDF2 salt */
  readonly saltBase64: string;
  /** Standard base64-encoded 12-byte GCM IV */
  readonly ivBase64: string;
  /** Standard base64-encoded ciphertext + 16-byte GCM authentication tag */
  readonly ciphertextBase64: string;
  /** Exact bound AAD: `v1:wrap:recovery:<accountIdHash>:<keyVersion>` */
  readonly aad: string;
}

/**
 * Plaintext key bundle serialized ONLY inside AES-256-GCM wraps (never stored or sent unencrypted).
 */
export interface E2eeKeyBundlePayload {
  readonly version: 1;
  readonly accountIdHash: string;
  readonly currentKeyVersion: number;
  readonly keys: readonly {
    readonly keyVersion: number;
    readonly keyId: string;
    /** Base64-encoded 32-byte Account Master Key */
    readonly amkBase64: string;
  }[];
}

export interface E2eeDeviceRecord {
  readonly deviceId: string;
  readonly publicKeyJwk: E2eePublicKeyJwk;
  readonly publicKeyFingerprint: string;
  readonly enrollmentStatus: E2eeDeviceEnrollmentStatus;
  readonly authorizedByDeviceId: string | null;
  readonly authorizedAtIso: string | null;
  readonly revokedAtIso: string | null;
  readonly createdAtIso: string;
}

export interface E2eeAccountStateResponse {
  readonly initialized: boolean;
  readonly currentKeyVersion: number;
  readonly currentKeyId: string | null;
  readonly stateVersion: number;
  readonly rotationRequired: boolean;
  readonly hasRecoveryBlob: boolean;
  readonly deviceStatus: E2eeDeviceEnrollmentStatus | 'unregistered';
  readonly wrappedKeys: readonly DeviceWrappedKeyEnvelope[];
  /** Present ONLY when calling device is authorized */
  readonly pendingDevices?: readonly E2eeDeviceRecord[];
  /** Present ONLY when calling device is authorized (needed to wrap rotated keys for active devices) */
  readonly authorizedDevices?: readonly E2eeDeviceRecord[];
}

export interface E2eeBrowserCompatibilityReport {
  readonly supported: boolean;
  readonly webCryptoAvailable: boolean;
  readonly algorithms: {
    readonly ecdhP256: boolean;
    readonly hkdfSha256: boolean;
    readonly pbkdf2Sha256: boolean;
    readonly aes256Gcm: boolean;
    readonly sha256: boolean;
  };
  readonly limitations: readonly string[];
}

/**
 * Key rotation migration strategy metadata for existing ciphertext records.
 * - Backward compatibility: authorized devices hold historical AMK versions in their encrypted key bundle
 *   so existing `keyVersion < currentKeyVersion` records remain decryptable without data loss.
 * - Forward secrecy on revocation: revoked devices never receive `AMK_v(n+1)`, so all newly encrypted
 *   and re-encrypted records under `currentKeyVersion` are undecryptable by revoked devices.
 * - Re-encryption strategy: hybrid lazy-on-write + explicit background/user-triggered re-encryption
 *   of legacy `keyVersion < currentKeyVersion` records under the new `SyncDataKey`.
 */
export interface E2eeCiphertextMigrationPlan {
  readonly targetKeyVersion: number;
  readonly legacyRecordCount: number;
  readonly strategy: 'lazy_on_write_and_explicit_reencrypt';
  readonly preservesLegacyDecryption: boolean;
  readonly revokedDevicesBlockedFromNewVersion: boolean;
}

/* -------------------------------------------------------------------------- */
/* Deterministic AAD & HKDF Info Builders                                     */
/* -------------------------------------------------------------------------- */

export function buildDeviceWrapAad(params: {
  accountIdHash: string;
  targetDeviceId: string;
  keyVersion: number;
}): string {
  return `v1:wrap:device:${params.accountIdHash}:${params.targetDeviceId}:${params.keyVersion}`;
}

export function buildRecoveryWrapAad(params: {
  accountIdHash: string;
  keyVersion: number;
}): string {
  return `v1:wrap:recovery:${params.accountIdHash}:${params.keyVersion}`;
}

export function buildSyncDataKeyInfo(keyVersion: number): string {
  return `meridian-sync-data-v1:${keyVersion}`;
}

export function buildCloudVaultKeyInfo(keyVersion: number): string {
  return `meridian-cloud-key-vault-v1:${keyVersion}`;
}

export function buildRecoveryVerifierInfo(keyVersion: number): string {
  return `meridian-recovery-verifier-v1:${keyVersion}`;
}

/* -------------------------------------------------------------------------- */
/* Pure Structural & Parameter Validators                                     */
/* -------------------------------------------------------------------------- */

function estimateBase64ByteLength(b64: string): number {
  if (typeof b64 !== 'string') return -1;
  const cleaned = b64.trim();
  if (!cleaned || cleaned.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    return -1;
  }
  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  return (cleaned.length * 3) / 4 - padding;
}

function isBase64UrlCoordinate(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  // P-256 coordinate is 32 bytes -> 43 base64url chars (unpadded)
  return /^[A-Za-z0-9_-]{42,44}$/.test(val);
}

export function validateE2eePublicKeyJwk(jwk: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!jwk || typeof jwk !== 'object' || Array.isArray(jwk)) {
    return { valid: false, errors: ['publicKeyJwk must be an object.'] };
  }
  const obj = jwk as Record<string, unknown>;
  if (obj.kty !== 'EC') errors.push('publicKeyJwk.kty must be "EC".');
  if (obj.crv !== 'P-256') errors.push('publicKeyJwk.crv must be "P-256".');
  if (!isBase64UrlCoordinate(obj.x)) errors.push('publicKeyJwk.x must be a valid P-256 base64url coordinate.');
  if (!isBase64UrlCoordinate(obj.y)) errors.push('publicKeyJwk.y must be a valid P-256 base64url coordinate.');
  if (obj.d !== undefined) {
    errors.push('Private key component "d" MUST NEVER be present in a publicKeyJwk.');
  }
  return { valid: errors.length === 0, errors };
}

export function canonicalizePublicKeyJwk(jwk: E2eePublicKeyJwk): string {
  return JSON.stringify({
    crv: jwk.crv,
    kty: jwk.kty,
    x: jwk.x,
    y: jwk.y,
  });
}

export function validateDeviceWrappedKeyEnvelope(
  envelope: DeviceWrappedKeyEnvelope | undefined,
  expected?: { accountIdHash?: string; targetDeviceId?: string; keyVersion?: number },
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!envelope || typeof envelope !== 'object') {
    return { valid: false, errors: ['Missing DeviceWrappedKeyEnvelope.'] };
  }
  if (envelope.version !== 1) errors.push(`Unsupported wrap envelope version: ${String(envelope.version)}.`);
  if (envelope.algorithm !== 'ECDH-P256-HKDF-SHA256-AES-256-GCM') {
    errors.push(`Unsupported wrap algorithm: ${String(envelope.algorithm)}.`);
  }
  if (!envelope.accountIdHash || envelope.accountIdHash.trim().length < 8) {
    errors.push('accountIdHash must be a non-empty hash.');
  }
  if (!envelope.targetDeviceId || envelope.targetDeviceId.trim().length < 4) {
    errors.push('targetDeviceId must be a valid device ID.');
  }
  if (!envelope.keyId || envelope.keyId.trim().length < 4) {
    errors.push('keyId must be a non-empty identifier (>= 4 chars).');
  }
  if (!Number.isInteger(envelope.keyVersion) || envelope.keyVersion < 1) {
    errors.push('keyVersion must be a positive integer.');
  }
  const pubCheck = validateE2eePublicKeyJwk(envelope.ephemeralPublicKeyJwk);
  if (!pubCheck.valid) {
    errors.push(...pubCheck.errors.map((e) => `ephemeralPublicKeyJwk: ${e}`));
  }
  const saltBytes = estimateBase64ByteLength(envelope.hkdfSaltBase64);
  if (saltBytes !== E2EE_CRYPTO_CONSTANTS.hkdfSaltByteLength) {
    errors.push(`hkdfSaltBase64 must decode to ${E2EE_CRYPTO_CONSTANTS.hkdfSaltByteLength} bytes; got ${saltBytes}.`);
  }
  const ivBytes = estimateBase64ByteLength(envelope.ivBase64);
  if (ivBytes !== E2EE_CRYPTO_CONSTANTS.gcmIvByteLength) {
    errors.push(`ivBase64 must decode to ${E2EE_CRYPTO_CONSTANTS.gcmIvByteLength} bytes; got ${ivBytes}.`);
  }
  const ctBytes = estimateBase64ByteLength(envelope.ciphertextBase64);
  if (ctBytes < E2EE_CRYPTO_CONSTANTS.gcmTagByteLength + 1) {
    errors.push('ciphertextBase64 must decode to ciphertext plus 16-byte GCM authentication tag.');
  }

  const expectedAad = buildDeviceWrapAad({
    accountIdHash: expected?.accountIdHash ?? envelope.accountIdHash,
    targetDeviceId: expected?.targetDeviceId ?? envelope.targetDeviceId,
    keyVersion: expected?.keyVersion ?? envelope.keyVersion,
  });
  if (envelope.aad !== expectedAad) {
    errors.push('aad does not match expected account/device/keyVersion binding.');
  }
  if (expected?.accountIdHash && envelope.accountIdHash !== expected.accountIdHash) {
    errors.push('accountIdHash mismatch.');
  }
  if (expected?.targetDeviceId && envelope.targetDeviceId !== expected.targetDeviceId) {
    errors.push('targetDeviceId mismatch.');
  }
  if (expected?.keyVersion !== undefined && envelope.keyVersion !== expected.keyVersion) {
    errors.push('keyVersion mismatch.');
  }

  return { valid: errors.length === 0, errors };
}

export function validateRecoveryKeyBlob(
  blob: RecoveryKeyBlob | undefined,
  expected?: { accountIdHash?: string; keyVersion?: number },
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!blob || typeof blob !== 'object') {
    return { valid: false, errors: ['Missing RecoveryKeyBlob.'] };
  }
  if (blob.version !== 1) errors.push(`Unsupported recovery blob version: ${String(blob.version)}.`);
  if (blob.kdf !== 'PBKDF2-SHA256') errors.push(`Unsupported recovery KDF: ${String(blob.kdf)}.`);
  if (!Number.isInteger(blob.iterations) || blob.iterations < E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations) {
    errors.push(`PBKDF2 iterations must be >= ${E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations}.`);
  }
  if (blob.cipher !== 'AES-256-GCM') errors.push(`Unsupported recovery cipher: ${String(blob.cipher)}.`);
  if (!blob.accountIdHash || blob.accountIdHash.trim().length < 8) {
    errors.push('accountIdHash must be a non-empty hash.');
  }
  if (!blob.keyId || blob.keyId.trim().length < 4) {
    errors.push('keyId must be a non-empty identifier (>= 4 chars).');
  }
  if (!Number.isInteger(blob.keyVersion) || blob.keyVersion < 1) {
    errors.push('keyVersion must be a positive integer.');
  }
  const saltBytes = estimateBase64ByteLength(blob.saltBase64);
  if (saltBytes !== E2EE_CRYPTO_CONSTANTS.pbkdf2SaltByteLength) {
    errors.push(`saltBase64 must decode to ${E2EE_CRYPTO_CONSTANTS.pbkdf2SaltByteLength} bytes; got ${saltBytes}.`);
  }
  const ivBytes = estimateBase64ByteLength(blob.ivBase64);
  if (ivBytes !== E2EE_CRYPTO_CONSTANTS.gcmIvByteLength) {
    errors.push(`ivBase64 must decode to ${E2EE_CRYPTO_CONSTANTS.gcmIvByteLength} bytes; got ${ivBytes}.`);
  }
  const ctBytes = estimateBase64ByteLength(blob.ciphertextBase64);
  if (ctBytes < E2EE_CRYPTO_CONSTANTS.gcmTagByteLength + 1) {
    errors.push('ciphertextBase64 must decode to ciphertext plus 16-byte GCM authentication tag.');
  }

  const expectedAad = buildRecoveryWrapAad({
    accountIdHash: expected?.accountIdHash ?? blob.accountIdHash,
    keyVersion: expected?.keyVersion ?? blob.keyVersion,
  });
  if (blob.aad !== expectedAad) {
    errors.push('aad does not match expected account/keyVersion binding.');
  }
  if (expected?.accountIdHash && blob.accountIdHash !== expected.accountIdHash) {
    errors.push('accountIdHash mismatch.');
  }
  if (expected?.keyVersion !== undefined && blob.keyVersion !== expected.keyVersion) {
    errors.push('keyVersion mismatch.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Formats a 32-byte (256-bit) recovery secret as grouped uppercase hex:
 * `VOSN-XXXX-XXXX-...` (16 groups of 4 hex chars = 64 hex chars = 256 bits).
 */
export function formatRecoveryKeyFromBytes(bytes: Uint8Array): string {
  if (bytes.length !== E2EE_CRYPTO_CONSTANTS.recoveryKeyByteLength) {
    throw new Error(`Recovery key must be exactly ${E2EE_CRYPTO_CONSTANTS.recoveryKeyByteLength} bytes.`);
  }
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0').toUpperCase();
  }
  const groups: string[] = [];
  for (let i = 0; i < hex.length; i += 4) {
    groups.push(hex.slice(i, i + 4));
  }
  return `VOSN-${groups.join('-')}`;
}

/**
 * Parses and validates a formatted Recovery Key back into its raw 32-byte secret.
 */
export function parseRecoveryKeyToBytes(formatted: string): Uint8Array {
  const cleaned = formatted.trim().toUpperCase().replace(/^VOSN-/, '').replace(/[\s-]+/g, '');
  if (!/^[0-9A-F]{64}$/.test(cleaned)) {
    throw new Error('Invalid recovery key format. Expected a 256-bit VOSN recovery key.');
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/* -------------------------------------------------------------------------- */
/* Short Authentication String (SAS) & Sensitive Sync Prerequisite Gate       */
/* -------------------------------------------------------------------------- */

/**
 * Derives a human-verifiable Short Authentication String (SAS) from a hex SHA-256
 * public key fingerprint for out-of-band new device verification.
 * Uses the first 24 hex characters formatted as six 4-char uppercase groups (96 bits).
 */
export function formatShortAuthString(publicKeyFingerprint: string): string {
  const cleaned = publicKeyFingerprint.trim().replace(/[^a-fA-F0-9]/g, '').toUpperCase();
  if (cleaned.length < 24) {
    return cleaned || 'UNAVAILABLE';
  }
  const prefix = cleaned.slice(0, 24);
  const groups: string[] = [];
  for (let i = 0; i < prefix.length; i += 4) {
    groups.push(prefix.slice(i, i + 4));
  }
  return groups.join(' · ');
}

export type SensitiveSyncPrerequisiteId =
  | 'web_crypto_supported'
  | 'device_keypair_persisted'
  | 'account_e2ee_initialized'
  | 'recovery_key_enrolled'
  | 'device_authorized'
  | 'key_version_available'
  | 'rotation_not_required';

export interface SensitiveSyncReadinessInput {
  readonly webCryptoSupported: boolean;
  readonly deviceKeypairPersisted: boolean;
  readonly accountInitialized: boolean;
  readonly hasRecoveryBlob: boolean;
  readonly deviceStatus: E2eeDeviceEnrollmentStatus | 'unregistered';
  readonly currentKeyVersion: number;
  readonly hasCurrentKeyVersionUnlocked: boolean;
  readonly rotationRequired: boolean;
}

export interface SensitiveSyncReadinessResult {
  readonly ready: boolean;
  readonly missingPrerequisites: readonly SensitiveSyncPrerequisiteId[];
  readonly userSummary: string;
}

/**
 * Evaluates all required cryptographic and authorization prerequisites before
 * enabling cross-device sensitive sync (`reflection`, `coach_conversation`).
 * Never weakens Window 3 gates: every single prerequisite must hold.
 */
export function evaluateSensitiveSyncReadiness(
  input: SensitiveSyncReadinessInput,
): SensitiveSyncReadinessResult {
  const missing: SensitiveSyncPrerequisiteId[] = [];

  if (!input.webCryptoSupported) {
    missing.push('web_crypto_supported');
  }
  if (!input.deviceKeypairPersisted) {
    missing.push('device_keypair_persisted');
  }
  if (!input.accountInitialized || input.currentKeyVersion < 1) {
    missing.push('account_e2ee_initialized');
  }
  if (!input.hasRecoveryBlob) {
    missing.push('recovery_key_enrolled');
  }
  if (input.deviceStatus !== 'authorized') {
    missing.push('device_authorized');
  }
  if (!input.hasCurrentKeyVersionUnlocked) {
    missing.push('key_version_available');
  }
  if (input.rotationRequired) {
    missing.push('rotation_not_required');
  }

  if (missing.length === 0) {
    return {
      ready: true,
      missingPrerequisites: [],
      userSummary: 'End-to-end encryption is active on this device. You can opt in to sync private reflections and AI Coach history.',
    };
  }

  let userSummary = 'Set up end-to-end encryption to sync private reflections and AI Coach history.';
  if (!input.webCryptoSupported) {
    userSummary = 'This browser environment does not support the encryption features required for private sync.';
  } else if (input.rotationRequired) {
    userSummary = 'A device was recently revoked. Rotate your encryption key before syncing private reflections or AI Coach history.';
  } else if (input.deviceStatus === 'revoked') {
    userSummary = 'This device has been revoked and cannot sync private encrypted data.';
  } else if (input.accountInitialized && input.deviceStatus === 'pending_approval') {
    userSummary = 'Waiting for approval from an already authorized device, or restore access using your Recovery Key.';
  } else if (input.accountInitialized && input.deviceStatus !== 'authorized') {
    userSummary = 'Approve this device from an existing device or enter your Recovery Key to unlock private encrypted sync.';
  } else if (!input.accountInitialized) {
    userSummary = 'Create your encrypted sync key and save your Recovery Key to unlock private reflections and AI Coach sync.';
  } else if (!input.deviceKeypairPersisted || !input.hasCurrentKeyVersionUnlocked) {
    userSummary = 'This device does not currently have the latest encryption key unlocked. Restore with your Recovery Key or request approval.';
  }

  return {
    ready: false,
    missingPrerequisites: missing,
    userSummary,
  };
}
