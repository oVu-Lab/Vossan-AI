import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDeviceWrapAad,
  buildRecoveryWrapAad,
  E2EE_CRYPTO_CONSTANTS,
  parseRecoveryKeyToBytes,
  validateDeviceWrappedKeyEnvelope,
  validateE2eePublicKeyJwk,
  validateRecoveryKeyBlob,
} from '../../domain/e2eeContracts';
import { buildSensitiveSyncAad } from '../../domain/syncEngineContracts';
import {
  checkWebCryptoE2eeSupport,
  computePublicKeyFingerprint,
  decryptSensitiveRecordWithKey,
  deriveCloudVaultKey,
  deriveRecoveryVerifier,
  deriveSyncDataKey,
  E2eeKeyRing,
  encryptSensitiveRecordWithKey,
  generateAccountMasterKey,
  generateDeviceKeyPair,
  generateRecoveryKey,
  unwrapKeyBundleForDevice,
  unwrapKeyBundleFromRecovery,
  wrapKeyBundleForDevice,
  wrapKeyBundleForRecovery,
} from './e2eeCrypto';

const ACCOUNT_A = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const ACCOUNT_B = 'ffeeddccbbaa99887766554433221100';

function flipBase64Byte(b64: string): string {
  const bytes = Buffer.from(b64, 'base64');
  bytes[Math.floor(bytes.length / 2)] ^= 0xff;
  return bytes.toString('base64');
}

describe('Window 3 Cryptography — Real Web Crypto E2EE Primitives & Key Lifecycle', () => {
  it('1. Verifies Web Crypto runtime compatibility and generates non-extractable ECDH P-256 device keypairs', async () => {
    const compat = await checkWebCryptoE2eeSupport();
    assert.equal(compat.supported, true);
    assert.equal(compat.webCryptoAvailable, true);
    assert.equal(compat.algorithms.ecdhP256, true);
    assert.equal(compat.algorithms.hkdfSha256, true);
    assert.equal(compat.algorithms.pbkdf2Sha256, true);
    assert.equal(compat.algorithms.aes256Gcm, true);
    assert.equal(compat.algorithms.sha256, true);

    const kp = await generateDeviceKeyPair('dev-mac-1');
    assert.equal(kp.privateKey.extractable, false, 'Device private key must default to non-extractable');
    assert.equal(validateE2eePublicKeyJwk(kp.publicKeyJwk).valid, true);
    assert.equal((kp.publicKeyJwk as unknown as Record<string, unknown>).d, undefined);

    const fp = await computePublicKeyFingerprint(kp.publicKeyJwk);
    assert.equal(fp, kp.publicKeyFingerprint);
    assert.match(fp, /^[a-f0-9]{64}$/);

    // Rejects JWK containing private component "d"
    const invalidJwk = { ...kp.publicKeyJwk, d: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' };
    assert.equal(validateE2eePublicKeyJwk(invalidJwk).valid, false);
  });

  it('2. Derives purpose-separated HKDF-SHA256 subkeys (SyncDataKey, CloudVaultKey, RecoveryVerifier)', async () => {
    const amk = generateAccountMasterKey(1);
    assert.equal(amk.amkBytes.length, 32);

    const syncKeyV1 = await deriveSyncDataKey({ amkBytes: amk.amkBytes, accountIdHash: ACCOUNT_A, keyVersion: 1 });
    const vaultKeyV1 = await deriveCloudVaultKey({ amkBytes: amk.amkBytes, accountIdHash: ACCOUNT_A, keyVersion: 1 });
    const verifierV1 = await deriveRecoveryVerifier({ amkBytes: amk.amkBytes, accountIdHash: ACCOUNT_A, keyVersion: 1 });
    const verifierV2 = await deriveRecoveryVerifier({ amkBytes: amk.amkBytes, accountIdHash: ACCOUNT_A, keyVersion: 2 });

    assert.equal(syncKeyV1.extractable, false);
    assert.equal(vaultKeyV1.extractable, false);
    assert.notEqual(verifierV1.recoveryVerifier, verifierV2.recoveryVerifier);
    assert.notEqual(verifierV1.recoveryVerifier, verifierV1.recoveryVerifierHash);

    // Ciphertext encrypted with SyncDataKey cannot be decrypted with CloudVaultKey
    const env = await encryptSensitiveRecordWithKey({
      syncDataKey: syncKeyV1,
      keyId: amk.keyId,
      keyVersion: 1,
      accountIdHash: ACCOUNT_A,
      entityType: 'reflection',
      entityId: 'ref-subkey-1',
      syncEpoch: 1,
      payload: { text: 'Private evening reflection' },
    });
    await assert.rejects(
      () => decryptSensitiveRecordWithKey({ syncDataKey: vaultKeyV1, envelope: env }),
      /Failed to decrypt/i,
    );
  });

  it('3. Wraps and unwraps key bundles between devices with strict account/device/keyVersion AAD binding', async () => {
    const amkV1 = generateAccountMasterKey(1);
    const devA = await generateDeviceKeyPair('dev-a');
    const devB = await generateDeviceKeyPair('dev-b');

    const wrapped = await wrapKeyBundleForDevice({
      accountIdHash: ACCOUNT_A,
      targetDeviceId: 'dev-b',
      targetPublicKeyJwk: devB.publicKeyJwk,
      currentKeyVersion: 1,
      keys: [amkV1],
    });

    assert.equal(
      validateDeviceWrappedKeyEnvelope(wrapped, { accountIdHash: ACCOUNT_A, targetDeviceId: 'dev-b', keyVersion: 1 }).valid,
      true,
    );
    assert.equal(wrapped.aad, buildDeviceWrapAad({ accountIdHash: ACCOUNT_A, targetDeviceId: 'dev-b', keyVersion: 1 }));

    // Authorized target device B unwraps successfully
    const unwrapped = await unwrapKeyBundleForDevice({
      envelope: wrapped,
      accountIdHash: ACCOUNT_A,
      deviceId: 'dev-b',
      devicePrivateKey: devB.privateKey,
      expectedKeyVersion: 1,
    });
    assert.equal(unwrapped.currentKeyVersion, 1);
    assert.equal(unwrapped.keys.length, 1);
    assert.deepEqual(unwrapped.keys[0].amkBytes, amkV1.amkBytes);

    // Wrong device private key (devA trying to unwrap devB's envelope) MUST fail
    await assert.rejects(
      () =>
        unwrapKeyBundleForDevice({
          envelope: wrapped,
          accountIdHash: ACCOUNT_A,
          deviceId: 'dev-b',
          devicePrivateKey: devA.privateKey,
        }),
      /Failed to unwrap/i,
    );

    // Wrong accountIdHash binding MUST fail
    await assert.rejects(
      () =>
        unwrapKeyBundleForDevice({
          envelope: wrapped,
          accountIdHash: ACCOUNT_B,
          deviceId: 'dev-b',
          devicePrivateKey: devB.privateKey,
        }),
      /Invalid device wrapped key envelope/i,
    );

    // Wrong targetDeviceId binding MUST fail
    await assert.rejects(
      () =>
        unwrapKeyBundleForDevice({
          envelope: wrapped,
          accountIdHash: ACCOUNT_A,
          deviceId: 'dev-a',
          devicePrivateKey: devB.privateKey,
        }),
      /Invalid device wrapped key envelope/i,
    );

    // Wrong keyVersion binding MUST fail
    await assert.rejects(
      () =>
        unwrapKeyBundleForDevice({
          envelope: wrapped,
          accountIdHash: ACCOUNT_A,
          deviceId: 'dev-b',
          devicePrivateKey: devB.privateKey,
          expectedKeyVersion: 2,
        }),
      /Invalid device wrapped key envelope/i,
    );

    // Tampered ciphertext MUST fail GCM authentication
    await assert.rejects(
      () =>
        unwrapKeyBundleForDevice({
          envelope: { ...wrapped, ciphertextBase64: flipBase64Byte(wrapped.ciphertextBase64) },
          accountIdHash: ACCOUNT_A,
          deviceId: 'dev-b',
          devicePrivateKey: devB.privateKey,
        }),
      /Failed to unwrap/i,
    );
  });

  it('4. Generates 256-bit Recovery Key, wraps/unwraps with PBKDF2-SHA256 (600,000 iterations), and rejects wrong key or tampering', async () => {
    const recoveryKey = generateRecoveryKey();
    const wrongRecoveryKey = generateRecoveryKey();
    assert.match(recoveryKey, /^VOSN-[0-9A-F]{4}(-[0-9A-F]{4}){15}$/);
    assert.equal(parseRecoveryKeyToBytes(recoveryKey).length, 32);

    const amkV1 = generateAccountMasterKey(1);
    const blob = await wrapKeyBundleForRecovery({
      accountIdHash: ACCOUNT_A,
      currentKeyVersion: 1,
      keys: [amkV1],
      recoveryKey,
    });
    assert.equal(blob.iterations, E2EE_CRYPTO_CONSTANTS.pbkdf2DefaultIterations);
    assert.equal(blob.aad, buildRecoveryWrapAad({ accountIdHash: ACCOUNT_A, keyVersion: 1 }));
    assert.equal(validateRecoveryKeyBlob(blob, { accountIdHash: ACCOUNT_A, keyVersion: 1 }).valid, true);

    // Valid recovery unwraps exact AMK
    const recovered = await unwrapKeyBundleFromRecovery({
      blob,
      accountIdHash: ACCOUNT_A,
      recoveryKey,
      expectedKeyVersion: 1,
    });
    assert.deepEqual(recovered.keys[0].amkBytes, amkV1.amkBytes);

    // Wrong recovery key MUST fail
    await assert.rejects(
      () => unwrapKeyBundleFromRecovery({ blob, accountIdHash: ACCOUNT_A, recoveryKey: wrongRecoveryKey }),
      /Failed to unwrap recovery blob/i,
    );

    // Tampered ciphertext MUST fail
    await assert.rejects(
      () =>
        unwrapKeyBundleFromRecovery({
          blob: { ...blob, ciphertextBase64: flipBase64Byte(blob.ciphertextBase64) },
          accountIdHash: ACCOUNT_A,
          recoveryKey,
        }),
      /Failed to unwrap recovery blob/i,
    );

    // Account AAD mismatch MUST fail
    await assert.rejects(
      () => unwrapKeyBundleFromRecovery({ blob, accountIdHash: ACCOUNT_B, recoveryKey }),
      /Invalid recovery key blob/i,
    );
  });

  it('5. Supports key rotation, old/new key version compatibility, re-encryption, and recovery after total device loss', async () => {
    const amkV1 = generateAccountMasterKey(1);
    const ringDeviceA = await E2eeKeyRing.createFromKeyMaterials({
      accountIdHash: ACCOUNT_A,
      currentKeyVersion: 1,
      keys: [amkV1],
    });
    // Revoked device only ever received v1
    const ringRevokedDevice = await E2eeKeyRing.createFromKeyMaterials({
      accountIdHash: ACCOUNT_A,
      currentKeyVersion: 1,
      keys: [amkV1],
    });

    const v1Ciphertext = await ringDeviceA.encryptSensitivePayload({
      entityType: 'reflection',
      entityId: 'ref-old-1',
      syncEpoch: 1,
      payload: { content: 'Written under keyVersion 1' },
    });
    assert.equal(v1Ciphertext.keyVersion, 1);

    // Rotate Device A to keyVersion 2
    const recoveryKey = generateRecoveryKey();
    const amkV2 = await ringDeviceA.rotateToNextVersion();
    assert.equal(amkV2.keyVersion, 2);
    assert.equal(ringDeviceA.currentKeyVersion, 2);

    const v2Ciphertext = await ringDeviceA.encryptSensitivePayload({
      entityType: 'coach_conversation',
      entityId: 'conv-new-2',
      syncEpoch: 1,
      payload: { messages: [{ role: 'user', text: 'Written under keyVersion 2' }] },
    });
    assert.equal(v2Ciphertext.keyVersion, 2);

    // Device A can still decrypt v1 legacy ciphertext AND v2 new ciphertext
    const decOld = await ringDeviceA.decryptSensitivePayload(
      v1Ciphertext,
      buildSensitiveSyncAad({ accountIdHash: ACCOUNT_A, entityType: 'reflection', entityId: 'ref-old-1', syncEpoch: 1 }),
    );
    assert.equal(decOld.content, 'Written under keyVersion 1');
    const decNew = await ringDeviceA.decryptSensitivePayload(v2Ciphertext);
    assert.equal((decNew.messages as Array<{ text: string }>)[0].text, 'Written under keyVersion 2');

    // Re-encrypt legacy v1 record to v2
    const reencrypted = await ringDeviceA.reencryptLegacyEnvelope({
      envelope: v1Ciphertext,
      entityType: 'reflection',
      entityId: 'ref-old-1',
      syncEpoch: 1,
    });
    assert.equal(reencrypted.keyVersion, 2);

    // Revoked device CANNOT decrypt v2 ciphertext or re-encrypted legacy record
    await assert.rejects(() => ringRevokedDevice.decryptSensitivePayload(v2Ciphertext), /Missing E2EE SyncDataKey/i);
    await assert.rejects(() => ringRevokedDevice.decryptSensitivePayload(reencrypted), /Missing E2EE SyncDataKey/i);

    // Modified sensitive ciphertext or swapped entity AAD MUST fail
    await assert.rejects(
      () =>
        ringDeviceA.decryptSensitivePayload({
          ...v2Ciphertext,
          ciphertextBase64: flipBase64Byte(v2Ciphertext.ciphertextBase64),
        }),
      /Failed to decrypt/i,
    );
    await assert.rejects(
      () =>
        ringDeviceA.decryptSensitivePayload(
          v2Ciphertext,
          buildSensitiveSyncAad({ accountIdHash: ACCOUNT_A, entityType: 'coach_conversation', entityId: 'conv-other', syncEpoch: 1 }),
        ),
      /Invalid encrypted sync envelope/i,
    );

    // Recovery after total device loss: new device recovers full key history (v1 + v2) from Recovery Key
    const recoveryBlob = await ringDeviceA.wrapForRecovery({
      recoveryKey,
      iterations: E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations,
    });
    ringDeviceA.wipe();
    assert.deepEqual(ringDeviceA.getAvailableKeyVersions(), []);

    const recoveredBundle = await unwrapKeyBundleFromRecovery({
      blob: recoveryBlob,
      accountIdHash: ACCOUNT_A,
      recoveryKey,
    });
    const ringReplacementDevice = await E2eeKeyRing.createFromKeyMaterials({
      accountIdHash: ACCOUNT_A,
      currentKeyVersion: recoveredBundle.currentKeyVersion,
      keys: recoveredBundle.keys,
    });
    assert.deepEqual(ringReplacementDevice.getAvailableKeyVersions(), [1, 2]);
    assert.equal((await ringReplacementDevice.decryptSensitivePayload(v1Ciphertext)).content, 'Written under keyVersion 1');
    assert.equal(
      ((await ringReplacementDevice.decryptSensitivePayload(v2Ciphertext)).messages as Array<{ text: string }>)[0].text,
      'Written under keyVersion 2',
    );
    ringReplacementDevice.wipe();
    ringRevokedDevice.wipe();
  });
});
