import {
  buildCloudVaultKeyInfo,
  buildDeviceWrapAad,
  buildRecoveryVerifierInfo,
  buildRecoveryWrapAad,
  buildSyncDataKeyInfo,
  canonicalizePublicKeyJwk,
  E2EE_CRYPTO_CONSTANTS,
  formatRecoveryKeyFromBytes,
  parseRecoveryKeyToBytes,
  validateDeviceWrappedKeyEnvelope,
  validateE2eePublicKeyJwk,
  validateRecoveryKeyBlob,
  type DevicePublicKeyBundle,
  type DeviceWrappedKeyEnvelope,
  type E2eeBrowserCompatibilityReport,
  type E2eeKeyBundlePayload,
  type E2eePublicKeyJwk,
  type RecoveryKeyBlob,
} from '../../domain/e2eeContracts';
import {
  validateEncryptedSyncEnvelope,
  type EncryptedSyncEnvelope,
  type SensitiveOptInEntityType,
} from '../../domain/syncContracts';
import { buildSensitiveSyncAad } from '../../domain/syncEngineContracts';

/**
 * Cross-Device End-to-End Encryption (E2EE) Web Crypto Engine (L2 Infrastructure).
 *
 * Security invariants:
 * - Standard Web Crypto API ONLY (`crypto.subtle`, `crypto.getRandomValues`):
 *     - ECDH P-256 (device keypairs & ephemeral key agreement)
 *     - HKDF-SHA256 (purpose-separated subkey derivation)
 *     - PBKDF2-SHA256 (600,000 iterations, recovery key wrapping)
 *     - AES-256-GCM (96-bit random IV, 128-bit authentication tag, bound AAD)
 * - ZERO custom cryptographic primitives or protocols.
 * - Device private keys default to `extractable: false` (non-extractable in browser IndexedDB).
 * - Plaintext keys, recovery secrets, and sensitive records are NEVER logged.
 */

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

function getSubtle(): SubtleCrypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this environment (requires HTTPS / secure context).');
  }
  return globalThis.crypto.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256HexBytes(data: Uint8Array): Promise<string> {
  const digest = await getSubtle().digest('SHA-256', data as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

export async function sha256HexString(input: string): Promise<string> {
  return sha256HexBytes(TEXT_ENCODER.encode(input));
}

/**
 * Runtime browser / environment Web Crypto capability check.
 * Verifies ECDH P-256, HKDF-SHA256, PBKDF2-SHA256, AES-256-GCM, and SHA-256.
 */
export async function checkWebCryptoE2eeSupport(): Promise<E2eeBrowserCompatibilityReport> {
  const webCryptoAvailable =
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.subtle !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function';

  const algorithms = {
    ecdhP256: false,
    hkdfSha256: false,
    pbkdf2Sha256: false,
    aes256Gcm: false,
    sha256: false,
  };
  const limitations: string[] = [];

  if (!webCryptoAvailable) {
    return {
      supported: false,
      webCryptoAvailable: false,
      algorithms,
      limitations: [
        'Web Crypto API (crypto.subtle) is unavailable. Cross-device E2EE requires a secure context (HTTPS or localhost).',
      ],
    };
  }

  const subtle = globalThis.crypto.subtle;

  try {
    await subtle.digest('SHA-256', new Uint8Array([1, 2, 3]));
    algorithms.sha256 = true;
  } catch {
    limitations.push('SHA-256 digest is unsupported.');
  }

  try {
    const kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const pub = await subtle.exportKey('jwk', kp.publicKey);
    algorithms.ecdhP256 = pub.kty === 'EC' && pub.crv === 'P-256';
  } catch {
    limitations.push('ECDH P-256 key generation/export is unsupported.');
  }

  try {
    const raw = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const hkdfKey = await subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
    await subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(16), info: TEXT_ENCODER.encode('probe') },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    algorithms.hkdfSha256 = true;
  } catch {
    limitations.push('HKDF-SHA256 key derivation is unsupported.');
  }

  try {
    const pbkdfKey = await subtle.importKey('raw', TEXT_ENCODER.encode('probe'), 'PBKDF2', false, ['deriveKey']);
    await subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: 1000 },
      pbkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    algorithms.pbkdf2Sha256 = true;
  } catch {
    limitations.push('PBKDF2-SHA256 key derivation is unsupported.');
  }

  try {
    const aesKey = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, aesKey, new Uint8Array([1, 2, 3]));
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, aesKey, ct);
    algorithms.aes256Gcm = pt.byteLength === 3;
  } catch {
    limitations.push('AES-256-GCM authenticated encryption is unsupported.');
  }

  // Known browser constraints documented honestly
  limitations.push(
    'Requires a secure context (HTTPS or localhost); non-extractable CryptoKey persistence requires IndexedDB structured cloning support (Chrome 53+, Firefox 50+, Safari 11+, Edge 79+).',
  );
  limitations.push(
    'Safari Private Browsing or cleared browser storage wipes non-extractable device keys; users must re-enroll via an existing device or their Recovery Key.',
  );

  const supported =
    algorithms.ecdhP256 &&
    algorithms.hkdfSha256 &&
    algorithms.pbkdf2Sha256 &&
    algorithms.aes256Gcm &&
    algorithms.sha256;

  return {
    supported,
    webCryptoAvailable,
    algorithms,
    limitations,
  };
}

/* -------------------------------------------------------------------------- */
/* Device Keypair & Fingerprint                                               */
/* -------------------------------------------------------------------------- */

export interface GeneratedDeviceKeyPair {
  readonly deviceId: string;
  readonly privateKey: CryptoKey;
  readonly publicKey: CryptoKey;
  readonly publicKeyJwk: E2eePublicKeyJwk;
  readonly publicKeyFingerprint: string;
}

export async function computePublicKeyFingerprint(publicKeyJwk: E2eePublicKeyJwk): Promise<string> {
  const check = validateE2eePublicKeyJwk(publicKeyJwk);
  if (!check.valid) {
    throw new Error(`Invalid device publicKeyJwk: ${check.errors.join('; ')}`);
  }
  return sha256HexString(canonicalizePublicKeyJwk(publicKeyJwk));
}

export async function generateDeviceKeyPair(
  deviceId: string,
  options?: { extractablePrivateKey?: boolean },
): Promise<GeneratedDeviceKeyPair> {
  const subtle = getSubtle();
  const keyPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: E2EE_CRYPTO_CONSTANTS.ecdhNamedCurve },
    Boolean(options?.extractablePrivateKey),
    ['deriveBits'],
  );
  const exportedPub = await subtle.exportKey('jwk', keyPair.publicKey);
  const publicKeyJwk: E2eePublicKeyJwk = {
    kty: 'EC',
    crv: 'P-256',
    x: String(exportedPub.x ?? ''),
    y: String(exportedPub.y ?? ''),
    ext: true,
  };
  const publicKeyFingerprint = await computePublicKeyFingerprint(publicKeyJwk);
  return {
    deviceId,
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicKeyJwk,
    publicKeyFingerprint,
  };
}

export function toDevicePublicKeyBundle(kp: GeneratedDeviceKeyPair): DevicePublicKeyBundle {
  return {
    deviceId: kp.deviceId,
    publicKeyJwk: kp.publicKeyJwk,
    publicKeyFingerprint: kp.publicKeyFingerprint,
  };
}

/* -------------------------------------------------------------------------- */
/* Account Master Key (AMK) & HKDF-SHA256 Purpose Subkeys                     */
/* -------------------------------------------------------------------------- */

export interface AccountMasterKeyMaterial {
  readonly keyVersion: number;
  readonly keyId: string;
  readonly amkBytes: Uint8Array;
}

export function generateAccountMasterKey(keyVersion: number = 1): AccountMasterKeyMaterial {
  if (!Number.isInteger(keyVersion) || keyVersion < 1) {
    throw new Error('keyVersion must be a positive integer.');
  }
  const amkBytes = new Uint8Array(E2EE_CRYPTO_CONSTANTS.amkByteLength);
  globalThis.crypto.getRandomValues(amkBytes);
  const idBytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(idBytes);
  return {
    keyVersion,
    keyId: `amk-v${keyVersion}-${bytesToHex(idBytes)}`,
    amkBytes,
  };
}

function assertValidAmkBytes(amkBytes: Uint8Array): void {
  if (!(amkBytes instanceof Uint8Array) || amkBytes.length !== E2EE_CRYPTO_CONSTANTS.amkByteLength) {
    throw new Error(`AMK must be exactly ${E2EE_CRYPTO_CONSTANTS.amkByteLength} bytes (256 bits).`);
  }
}

export async function deriveSyncDataKey(params: {
  amkBytes: Uint8Array;
  accountIdHash: string;
  keyVersion: number;
}): Promise<CryptoKey> {
  assertValidAmkBytes(params.amkBytes);
  const subtle = getSubtle();
  const baseKey = await subtle.importKey('raw', params.amkBytes as BufferSource, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: TEXT_ENCODER.encode(params.accountIdHash),
      info: TEXT_ENCODER.encode(buildSyncDataKeyInfo(params.keyVersion)),
    },
    baseKey,
    { name: 'AES-GCM', length: E2EE_CRYPTO_CONSTANTS.aesKeyBitLength },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function deriveCloudVaultKey(params: {
  amkBytes: Uint8Array;
  accountIdHash: string;
  keyVersion: number;
}): Promise<CryptoKey> {
  assertValidAmkBytes(params.amkBytes);
  const subtle = getSubtle();
  const baseKey = await subtle.importKey('raw', params.amkBytes as BufferSource, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: TEXT_ENCODER.encode(params.accountIdHash),
      info: TEXT_ENCODER.encode(buildCloudVaultKeyInfo(params.keyVersion)),
    },
    baseKey,
    { name: 'AES-GCM', length: E2EE_CRYPTO_CONSTANTS.aesKeyBitLength },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Derives a one-way recovery verifier proof from AMK so a recovering device can prove to the server
 * that it successfully unwrapped the Recovery Key blob without EVER sending AMK or the Recovery Key.
 * The server stores only `SHA-256(recoveryVerifier)`.
 */
export async function deriveRecoveryVerifier(params: {
  amkBytes: Uint8Array;
  accountIdHash: string;
  keyVersion: number;
}): Promise<{ recoveryVerifier: string; recoveryVerifierHash: string }> {
  assertValidAmkBytes(params.amkBytes);
  const subtle = getSubtle();
  const baseKey = await subtle.importKey('raw', params.amkBytes as BufferSource, 'HKDF', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: TEXT_ENCODER.encode(params.accountIdHash),
      info: TEXT_ENCODER.encode(buildRecoveryVerifierInfo(params.keyVersion)),
    },
    baseKey,
    256,
  );
  const recoveryVerifier = bytesToHex(new Uint8Array(bits));
  const recoveryVerifierHash = await sha256HexString(`e2ee-verifier:${recoveryVerifier}`);
  return { recoveryVerifier, recoveryVerifierHash };
}

/* -------------------------------------------------------------------------- */
/* Key Bundle Serialization Helpers                                           */
/* -------------------------------------------------------------------------- */

function serializeKeyBundle(params: {
  accountIdHash: string;
  currentKeyVersion: number;
  keys: readonly AccountMasterKeyMaterial[];
}): Uint8Array {
  if (params.keys.length === 0) {
    throw new Error('Cannot wrap an empty key bundle.');
  }
  const payload: E2eeKeyBundlePayload = {
    version: 1,
    accountIdHash: params.accountIdHash,
    currentKeyVersion: params.currentKeyVersion,
    keys: params.keys.map((k) => {
      assertValidAmkBytes(k.amkBytes);
      return {
        keyVersion: k.keyVersion,
        keyId: k.keyId,
        amkBase64: bytesToBase64(k.amkBytes),
      };
    }),
  };
  return TEXT_ENCODER.encode(JSON.stringify(payload));
}

function parseKeyBundle(
  plaintextBytes: Uint8Array,
  expectedAccountIdHash: string,
  expectedCurrentKeyVersion: number,
): { currentKeyVersion: number; keys: AccountMasterKeyMaterial[] } {
  const parsed = JSON.parse(TEXT_DECODER.decode(plaintextBytes)) as Partial<E2eeKeyBundlePayload>;
  if (parsed.version !== 1) {
    throw new Error('Unsupported unwrapped key bundle version.');
  }
  if (parsed.accountIdHash !== expectedAccountIdHash) {
    throw new Error('Unwrapped key bundle accountIdHash mismatch.');
  }
  if (parsed.currentKeyVersion !== expectedCurrentKeyVersion) {
    throw new Error('Unwrapped key bundle keyVersion mismatch.');
  }
  if (!Array.isArray(parsed.keys) || parsed.keys.length === 0) {
    throw new Error('Unwrapped key bundle contains no keys.');
  }
  const keys: AccountMasterKeyMaterial[] = parsed.keys.map((entry) => {
    const amkBytes = base64ToBytes(entry.amkBase64);
    assertValidAmkBytes(amkBytes);
    if (!Number.isInteger(entry.keyVersion) || entry.keyVersion < 1) {
      throw new Error('Unwrapped key entry has invalid keyVersion.');
    }
    if (!entry.keyId || entry.keyId.length < 4) {
      throw new Error('Unwrapped key entry has invalid keyId.');
    }
    return {
      keyVersion: entry.keyVersion,
      keyId: entry.keyId,
      amkBytes,
    };
  });
  return { currentKeyVersion: parsed.currentKeyVersion, keys };
}

/* -------------------------------------------------------------------------- */
/* Recovery Key Generation, Wrapping & Unwrapping                             */
/* -------------------------------------------------------------------------- */

export function generateRecoveryKey(): string {
  const raw = new Uint8Array(E2EE_CRYPTO_CONSTANTS.recoveryKeyByteLength);
  globalThis.crypto.getRandomValues(raw);
  return formatRecoveryKeyFromBytes(raw);
}

async function deriveRecoveryWrappingKey(params: {
  recoveryKey: string;
  salt: Uint8Array;
  iterations: number;
}): Promise<CryptoKey> {
  if (!Number.isInteger(params.iterations) || params.iterations < E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations) {
    throw new Error(`PBKDF2 iterations must be >= ${E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations}.`);
  }
  if (params.salt.length !== E2EE_CRYPTO_CONSTANTS.pbkdf2SaltByteLength) {
    throw new Error(`PBKDF2 salt must be ${E2EE_CRYPTO_CONSTANTS.pbkdf2SaltByteLength} bytes.`);
  }
  const rawSecret = parseRecoveryKeyToBytes(params.recoveryKey);
  const subtle = getSubtle();
  const baseKey = await subtle.importKey('raw', rawSecret as BufferSource, 'PBKDF2', false, ['deriveKey']);
  rawSecret.fill(0);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: params.salt as BufferSource,
      iterations: params.iterations,
    },
    baseKey,
    { name: 'AES-GCM', length: E2EE_CRYPTO_CONSTANTS.aesKeyBitLength },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function wrapKeyBundleForRecovery(params: {
  accountIdHash: string;
  currentKeyVersion: number;
  keys: readonly AccountMasterKeyMaterial[];
  recoveryKey: string;
  iterations?: number;
}): Promise<RecoveryKeyBlob> {
  const subtle = getSubtle();
  const iterations = params.iterations ?? E2EE_CRYPTO_CONSTANTS.pbkdf2DefaultIterations;
  const currentKey = params.keys.find((k) => k.keyVersion === params.currentKeyVersion);
  if (!currentKey) {
    throw new Error(`Current keyVersion ${params.currentKeyVersion} missing from key bundle.`);
  }

  const salt = new Uint8Array(E2EE_CRYPTO_CONSTANTS.pbkdf2SaltByteLength);
  const iv = new Uint8Array(E2EE_CRYPTO_CONSTANTS.gcmIvByteLength);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const wrappingKey = await deriveRecoveryWrappingKey({
    recoveryKey: params.recoveryKey,
    salt,
    iterations,
  });

  const aad = buildRecoveryWrapAad({
    accountIdHash: params.accountIdHash,
    keyVersion: params.currentKeyVersion,
  });
  const plaintext = serializeKeyBundle({
    accountIdHash: params.accountIdHash,
    currentKeyVersion: params.currentKeyVersion,
    keys: params.keys,
  });

  const ciphertextBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: TEXT_ENCODER.encode(aad),
      tagLength: E2EE_CRYPTO_CONSTANTS.gcmTagBitLength,
    },
    wrappingKey,
    plaintext as BufferSource,
  );
  plaintext.fill(0);

  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations,
    cipher: 'AES-256-GCM',
    accountIdHash: params.accountIdHash,
    keyId: currentKey.keyId,
    keyVersion: params.currentKeyVersion,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(ciphertextBuf)),
    aad,
  };
}

export async function unwrapKeyBundleFromRecovery(params: {
  blob: RecoveryKeyBlob;
  accountIdHash: string;
  recoveryKey: string;
  expectedKeyVersion?: number;
}): Promise<{ currentKeyVersion: number; keys: AccountMasterKeyMaterial[] }> {
  const check = validateRecoveryKeyBlob(params.blob, {
    accountIdHash: params.accountIdHash,
    keyVersion: params.expectedKeyVersion,
  });
  if (!check.valid) {
    throw new Error(`Invalid recovery key blob: ${check.errors.join('; ')}`);
  }

  const salt = base64ToBytes(params.blob.saltBase64);
  const iv = base64ToBytes(params.blob.ivBase64);
  const ciphertext = base64ToBytes(params.blob.ciphertextBase64);

  const wrappingKey = await deriveRecoveryWrappingKey({
    recoveryKey: params.recoveryKey,
    salt,
    iterations: params.blob.iterations,
  });

  const expectedAad = buildRecoveryWrapAad({
    accountIdHash: params.accountIdHash,
    keyVersion: params.blob.keyVersion,
  });

  let plaintextBuf: ArrayBuffer;
  try {
    plaintextBuf = await getSubtle().decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: TEXT_ENCODER.encode(expectedAad),
        tagLength: E2EE_CRYPTO_CONSTANTS.gcmTagBitLength,
      },
      wrappingKey,
      ciphertext as BufferSource,
    );
  } catch {
    throw new Error('Failed to unwrap recovery blob: wrong recovery key, tampered ciphertext, or AAD mismatch.');
  }

  const plaintextBytes = new Uint8Array(plaintextBuf);
  try {
    return parseKeyBundle(plaintextBytes, params.accountIdHash, params.blob.keyVersion);
  } finally {
    plaintextBytes.fill(0);
  }
}

/* -------------------------------------------------------------------------- */
/* Device-to-Device ECDH P-256 + HKDF-SHA256 + AES-256-GCM Key Wrapping       */
/* -------------------------------------------------------------------------- */

export async function wrapKeyBundleForDevice(params: {
  accountIdHash: string;
  targetDeviceId: string;
  targetPublicKeyJwk: E2eePublicKeyJwk;
  currentKeyVersion: number;
  keys: readonly AccountMasterKeyMaterial[];
}): Promise<DeviceWrappedKeyEnvelope> {
  const pubCheck = validateE2eePublicKeyJwk(params.targetPublicKeyJwk);
  if (!pubCheck.valid) {
    throw new Error(`Invalid target device publicKeyJwk: ${pubCheck.errors.join('; ')}`);
  }
  const currentKey = params.keys.find((k) => k.keyVersion === params.currentKeyVersion);
  if (!currentKey) {
    throw new Error(`Current keyVersion ${params.currentKeyVersion} missing from key bundle.`);
  }

  const subtle = getSubtle();
  // Ephemeral ECDH P-256 keypair for forward-secure per-wrap key agreement
  const ephemeral = await subtle.generateKey(
    { name: 'ECDH', namedCurve: E2EE_CRYPTO_CONSTANTS.ecdhNamedCurve },
    false,
    ['deriveBits'],
  );
  const ephemeralPubExport = await subtle.exportKey('jwk', ephemeral.publicKey);
  const ephemeralPublicKeyJwk: E2eePublicKeyJwk = {
    kty: 'EC',
    crv: 'P-256',
    x: String(ephemeralPubExport.x ?? ''),
    y: String(ephemeralPubExport.y ?? ''),
    ext: true,
  };

  const targetPubKey = await subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: params.targetPublicKeyJwk.x,
      y: params.targetPublicKeyJwk.y,
    },
    { name: 'ECDH', namedCurve: E2EE_CRYPTO_CONSTANTS.ecdhNamedCurve },
    false,
    [],
  );

  const sharedBits = await subtle.deriveBits(
    { name: 'ECDH', public: targetPubKey },
    ephemeral.privateKey,
    256,
  );
  const sharedKey = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);

  const hkdfSalt = new Uint8Array(E2EE_CRYPTO_CONSTANTS.hkdfSaltByteLength);
  const iv = new Uint8Array(E2EE_CRYPTO_CONSTANTS.gcmIvByteLength);
  globalThis.crypto.getRandomValues(hkdfSalt);
  globalThis.crypto.getRandomValues(iv);

  const aad = buildDeviceWrapAad({
    accountIdHash: params.accountIdHash,
    targetDeviceId: params.targetDeviceId,
    keyVersion: params.currentKeyVersion,
  });

  const wrappingKey = await subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: hkdfSalt as BufferSource,
      info: TEXT_ENCODER.encode(aad),
    },
    sharedKey,
    { name: 'AES-GCM', length: E2EE_CRYPTO_CONSTANTS.aesKeyBitLength },
    false,
    ['encrypt', 'decrypt'],
  );

  const plaintext = serializeKeyBundle({
    accountIdHash: params.accountIdHash,
    currentKeyVersion: params.currentKeyVersion,
    keys: params.keys,
  });

  const ciphertextBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: TEXT_ENCODER.encode(aad),
      tagLength: E2EE_CRYPTO_CONSTANTS.gcmTagBitLength,
    },
    wrappingKey,
    plaintext as BufferSource,
  );
  plaintext.fill(0);

  return {
    version: 1,
    algorithm: 'ECDH-P256-HKDF-SHA256-AES-256-GCM',
    accountIdHash: params.accountIdHash,
    targetDeviceId: params.targetDeviceId,
    keyId: currentKey.keyId,
    keyVersion: params.currentKeyVersion,
    ephemeralPublicKeyJwk,
    hkdfSaltBase64: bytesToBase64(hkdfSalt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(ciphertextBuf)),
    aad,
  };
}

export async function unwrapKeyBundleForDevice(params: {
  envelope: DeviceWrappedKeyEnvelope;
  accountIdHash: string;
  deviceId: string;
  devicePrivateKey: CryptoKey;
  expectedKeyVersion?: number;
}): Promise<{ currentKeyVersion: number; keys: AccountMasterKeyMaterial[] }> {
  const check = validateDeviceWrappedKeyEnvelope(params.envelope, {
    accountIdHash: params.accountIdHash,
    targetDeviceId: params.deviceId,
    keyVersion: params.expectedKeyVersion,
  });
  if (!check.valid) {
    throw new Error(`Invalid device wrapped key envelope: ${check.errors.join('; ')}`);
  }

  const subtle = getSubtle();
  const ephemeralPubKey = await subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: params.envelope.ephemeralPublicKeyJwk.x,
      y: params.envelope.ephemeralPublicKeyJwk.y,
    },
    { name: 'ECDH', namedCurve: E2EE_CRYPTO_CONSTANTS.ecdhNamedCurve },
    false,
    [],
  );

  const sharedBits = await subtle.deriveBits(
    { name: 'ECDH', public: ephemeralPubKey },
    params.devicePrivateKey,
    256,
  );
  const sharedKey = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);

  const hkdfSalt = base64ToBytes(params.envelope.hkdfSaltBase64);
  const iv = base64ToBytes(params.envelope.ivBase64);
  const ciphertext = base64ToBytes(params.envelope.ciphertextBase64);

  const expectedAad = buildDeviceWrapAad({
    accountIdHash: params.accountIdHash,
    targetDeviceId: params.deviceId,
    keyVersion: params.envelope.keyVersion,
  });

  const wrappingKey = await subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: hkdfSalt as BufferSource,
      info: TEXT_ENCODER.encode(expectedAad),
    },
    sharedKey,
    { name: 'AES-GCM', length: E2EE_CRYPTO_CONSTANTS.aesKeyBitLength },
    false,
    ['encrypt', 'decrypt'],
  );

  let plaintextBuf: ArrayBuffer;
  try {
    plaintextBuf = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: TEXT_ENCODER.encode(expectedAad),
        tagLength: E2EE_CRYPTO_CONSTANTS.gcmTagBitLength,
      },
      wrappingKey,
      ciphertext as BufferSource,
    );
  } catch {
    throw new Error('Failed to unwrap device key envelope: wrong device key, tampered ciphertext, or AAD mismatch.');
  }

  const plaintextBytes = new Uint8Array(plaintextBuf);
  try {
    return parseKeyBundle(plaintextBytes, params.accountIdHash, params.envelope.keyVersion);
  } finally {
    plaintextBytes.fill(0);
  }
}

/* -------------------------------------------------------------------------- */
/* Sensitive Record Encryption, Decryption & Versioned KeyRing                */
/* -------------------------------------------------------------------------- */

export async function encryptSensitiveRecordWithKey(params: {
  syncDataKey: CryptoKey;
  keyId: string;
  keyVersion: number;
  accountIdHash: string;
  entityType: SensitiveOptInEntityType;
  entityId: string;
  syncEpoch: number;
  payload: Record<string, unknown>;
}): Promise<EncryptedSyncEnvelope> {
  if (!Number.isInteger(params.keyVersion) || params.keyVersion < 1) {
    throw new Error('keyVersion must be a positive integer.');
  }
  const iv = new Uint8Array(E2EE_CRYPTO_CONSTANTS.gcmIvByteLength);
  globalThis.crypto.getRandomValues(iv);
  const aad = buildSensitiveSyncAad({
    accountIdHash: params.accountIdHash,
    entityType: params.entityType,
    entityId: params.entityId,
    syncEpoch: params.syncEpoch,
  });
  const plaintext = TEXT_ENCODER.encode(JSON.stringify(params.payload));
  const ciphertextBuf = await getSubtle().encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: TEXT_ENCODER.encode(aad),
      tagLength: E2EE_CRYPTO_CONSTANTS.gcmTagBitLength,
    },
    params.syncDataKey,
    plaintext as BufferSource,
  );
  plaintext.fill(0);

  return {
    version: 1,
    algorithm: 'AES-256-GCM',
    keyId: params.keyId,
    keyVersion: params.keyVersion,
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(ciphertextBuf)),
    aad,
  };
}

export async function decryptSensitiveRecordWithKey(params: {
  syncDataKey: CryptoKey;
  envelope: EncryptedSyncEnvelope;
  expectedAad?: string;
}): Promise<Record<string, unknown>> {
  const check = validateEncryptedSyncEnvelope(params.envelope, params.expectedAad);
  if (!check.valid) {
    throw new Error(`Invalid encrypted sync envelope: ${check.errors.join('; ')}`);
  }
  const iv = base64ToBytes(params.envelope.ivBase64);
  const ciphertext = base64ToBytes(params.envelope.ciphertextBase64);

  let plaintextBuf: ArrayBuffer;
  try {
    plaintextBuf = await getSubtle().decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: TEXT_ENCODER.encode(params.expectedAad ?? params.envelope.aad),
        tagLength: E2EE_CRYPTO_CONSTANTS.gcmTagBitLength,
      },
      params.syncDataKey,
      ciphertext as BufferSource,
    );
  } catch {
    throw new Error('Failed to decrypt sensitive record: wrong key version, tampered ciphertext, or AAD mismatch.');
  }

  return JSON.parse(TEXT_DECODER.decode(plaintextBuf)) as Record<string, unknown>;
}

/**
 * In-memory versioned E2EE KeyRing for an enrolled & authorized device.
 * Holds derived `SyncDataKey`s across historical key versions so old ciphertext remains
 * readable while all new writes encrypt under `currentKeyVersion`.
 */
export class E2eeKeyRing {
  readonly accountIdHash: string;
  private currentVersion: number;
  private readonly entries = new Map<
    number,
    {
      keyVersion: number;
      keyId: string;
      amkBytes: Uint8Array;
      syncDataKey: CryptoKey;
    }
  >();

  private constructor(accountIdHash: string, currentVersion: number) {
    this.accountIdHash = accountIdHash;
    this.currentVersion = currentVersion;
  }

  static async createFromKeyMaterials(params: {
    accountIdHash: string;
    currentKeyVersion: number;
    keys: readonly AccountMasterKeyMaterial[];
  }): Promise<E2eeKeyRing> {
    const ring = new E2eeKeyRing(params.accountIdHash, params.currentKeyVersion);
    for (const mat of params.keys) {
      await ring.addKeyMaterial(mat);
    }
    if (!ring.entries.has(params.currentKeyVersion)) {
      throw new Error(`KeyRing missing currentKeyVersion ${params.currentKeyVersion}.`);
    }
    return ring;
  }

  private async addKeyMaterial(mat: AccountMasterKeyMaterial): Promise<void> {
    assertValidAmkBytes(mat.amkBytes);
    const copy = new Uint8Array(mat.amkBytes);
    const syncDataKey = await deriveSyncDataKey({
      amkBytes: copy,
      accountIdHash: this.accountIdHash,
      keyVersion: mat.keyVersion,
    });
    this.entries.set(mat.keyVersion, {
      keyVersion: mat.keyVersion,
      keyId: mat.keyId,
      amkBytes: copy,
      syncDataKey,
    });
  }

  get currentKeyVersion(): number {
    return this.currentVersion;
  }

  get currentKeyId(): string {
    const cur = this.entries.get(this.currentVersion);
    if (!cur) throw new Error('KeyRing has been wiped.');
    return cur.keyId;
  }

  getAvailableKeyVersions(): number[] {
    return Array.from(this.entries.keys()).sort((a, b) => a - b);
  }

  exportKeyMaterials(): AccountMasterKeyMaterial[] {
    return Array.from(this.entries.values())
      .sort((a, b) => a.keyVersion - b.keyVersion)
      .map((e) => ({
        keyVersion: e.keyVersion,
        keyId: e.keyId,
        amkBytes: new Uint8Array(e.amkBytes),
      }));
  }

  async deriveCurrentRecoveryVerifier(): Promise<{ recoveryVerifier: string; recoveryVerifierHash: string }> {
    const cur = this.entries.get(this.currentVersion);
    if (!cur) throw new Error('KeyRing has been wiped.');
    return deriveRecoveryVerifier({
      amkBytes: cur.amkBytes,
      accountIdHash: this.accountIdHash,
      keyVersion: cur.keyVersion,
    });
  }

  async rotateToNextVersion(): Promise<AccountMasterKeyMaterial> {
    const nextVersion = this.currentVersion + 1;
    const nextMat = generateAccountMasterKey(nextVersion);
    await this.addKeyMaterial(nextMat);
    this.currentVersion = nextVersion;
    return nextMat;
  }

  async wrapForDevice(params: {
    targetDeviceId: string;
    targetPublicKeyJwk: E2eePublicKeyJwk;
  }): Promise<DeviceWrappedKeyEnvelope> {
    return wrapKeyBundleForDevice({
      accountIdHash: this.accountIdHash,
      targetDeviceId: params.targetDeviceId,
      targetPublicKeyJwk: params.targetPublicKeyJwk,
      currentKeyVersion: this.currentVersion,
      keys: this.exportKeyMaterials(),
    });
  }

  async wrapForRecovery(params: {
    recoveryKey: string;
    iterations?: number;
  }): Promise<RecoveryKeyBlob> {
    return wrapKeyBundleForRecovery({
      accountIdHash: this.accountIdHash,
      currentKeyVersion: this.currentVersion,
      keys: this.exportKeyMaterials(),
      recoveryKey: params.recoveryKey,
      iterations: params.iterations,
    });
  }

  async encryptSensitivePayload(params: {
    entityType: SensitiveOptInEntityType;
    entityId: string;
    syncEpoch: number;
    payload: Record<string, unknown>;
  }): Promise<EncryptedSyncEnvelope> {
    const cur = this.entries.get(this.currentVersion);
    if (!cur) throw new Error('KeyRing has been wiped.');
    return encryptSensitiveRecordWithKey({
      syncDataKey: cur.syncDataKey,
      keyId: cur.keyId,
      keyVersion: cur.keyVersion,
      accountIdHash: this.accountIdHash,
      entityType: params.entityType,
      entityId: params.entityId,
      syncEpoch: params.syncEpoch,
      payload: params.payload,
    });
  }

  async decryptSensitivePayload(
    envelope: EncryptedSyncEnvelope,
    expectedAad?: string,
  ): Promise<Record<string, unknown>> {
    const entry = this.entries.get(envelope.keyVersion);
    if (!entry) {
      throw new Error(`Missing E2EE SyncDataKey for keyVersion ${envelope.keyVersion}.`);
    }
    return decryptSensitiveRecordWithKey({
      syncDataKey: entry.syncDataKey,
      envelope,
      expectedAad,
    });
  }

  /**
   * Re-encrypts an existing legacy ciphertext envelope under the current key version.
   */
  async reencryptLegacyEnvelope(params: {
    envelope: EncryptedSyncEnvelope;
    entityType: SensitiveOptInEntityType;
    entityId: string;
    syncEpoch: number;
  }): Promise<EncryptedSyncEnvelope> {
    const expectedAad = buildSensitiveSyncAad({
      accountIdHash: this.accountIdHash,
      entityType: params.entityType,
      entityId: params.entityId,
      syncEpoch: params.syncEpoch,
    });
    const plaintext = await this.decryptSensitivePayload(params.envelope, expectedAad);
    return this.encryptSensitivePayload({
      entityType: params.entityType,
      entityId: params.entityId,
      syncEpoch: params.syncEpoch,
      payload: plaintext,
    });
  }

  /** Zeroes in-memory raw AMK buffers and clears all derived keys (used on sign-out/revocation/deletion). */
  wipe(): void {
    for (const entry of this.entries.values()) {
      entry.amkBytes.fill(0);
    }
    this.entries.clear();
  }
}
