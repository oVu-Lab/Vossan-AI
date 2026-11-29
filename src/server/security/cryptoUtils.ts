/**
 * Pure Web Crypto Security Utilities (Workers + Node 24 Compatible, L2 Server).
 *
 * Uses strictly standard `globalThis.crypto` / `crypto.subtle` — zero `node:crypto` imports.
 * Provides:
 * - 256-bit cryptographically random session IDs
 * - SHA-256 hex digest (for Durable Object sharding keys, token replay hashes, and key fingerprints)
 * - AES-256-GCM authenticated encryption with HKDF-SHA256 per-session key derivation
 * - HMAC-SHA256 CSRF token issuance and constant-time verification
 * - Secret redaction for logs and normalized error responses
 */

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateSessionId(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateCorrelationId(prefix = 'req'): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `${prefix}-${Date.now().toString(36)}-${bytesToHex(bytes)}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', TEXT_ENCODER.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

export function constantTimeEqual(a: string, b: string): boolean {
  const aBytes = TEXT_ENCODER.encode(a);
  const bBytes = TEXT_ENCODER.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i += 1) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

async function deriveSessionAesKey(masterSecret: string, sessionSalt: string): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(masterSecret),
    { name: 'HKDF' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: TEXT_ENCODER.encode(`meridian-cred-v1:${sessionSalt}`),
      info: TEXT_ENCODER.encode('meridian-session-credential-aes-gcm'),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export interface EncryptedEnvelope {
  v: 1;
  iv: string; // base64 96-bit IV
  ct: string; // base64 ciphertext + 128-bit GCM auth tag
}

/**
 * Encrypts a sensitive string (such as a user-supplied provider API key) using AES-256-GCM
 * with a session-bound HKDF-derived key and AAD bound to the session ID hash.
 */
export async function encryptSecretValue(
  plaintext: string,
  masterSecret: string,
  sessionSalt: string,
): Promise<EncryptedEnvelope> {
  if (!masterSecret || masterSecret.length < 16) {
    throw new Error('SESSION_ENCRYPTION_KEY must be configured with at least 16 characters.');
  }
  const key = await deriveSessionAesKey(masterSecret, sessionSalt);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const aad = TEXT_ENCODER.encode(`meridian-session:${sessionSalt}`);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad },
    key,
    TEXT_ENCODER.encode(plaintext),
  );
  return {
    v: 1,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(encrypted)),
  };
}

/**
 * Decrypts an AES-256-GCM encrypted credential envelope bound to the session ID hash.
 */
export async function decryptSecretValue(
  envelope: EncryptedEnvelope,
  masterSecret: string,
  sessionSalt: string,
): Promise<string> {
  if (envelope.v !== 1) {
    throw new Error('Unsupported encrypted credential envelope version.');
  }
  const key = await deriveSessionAesKey(masterSecret, sessionSalt);
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const aad = TEXT_ENCODER.encode(`meridian-session:${sessionSalt}`);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad },
    key,
    ct as BufferSource,
  );
  return TEXT_DECODER.decode(decrypted);
}

/**
 * Generates an HMAC-SHA256 CSRF token bound to a specific session ID.
 */
export async function createCsrfToken(sessionId: string, signingSecret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(signingSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(`csrf-v1:${sessionId}`));
  return bytesToHex(new Uint8Array(sig));
}

export async function verifyCsrfToken(
  token: string | null | undefined,
  sessionId: string,
  signingSecret: string,
): Promise<boolean> {
  if (!token || !sessionId || !signingSecret) return false;
  const expected = await createCsrfToken(sessionId, signingSecret);
  return constantTimeEqual(token.trim(), expected);
}

/**
 * Redacts known API key patterns and any active session secrets from strings
 * before logging or returning normalized error messages.
 */
export function redactSecretsWeb(raw: string, extraSecrets: Array<string | undefined | null> = []): string {
  let out = raw
    .replace(/\bAQ\.[0-9A-Za-z._~+/=-]{8,}/g, '[REDACTED_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_KEY]')
    .replace(/\bsk-[0-9A-Za-z_-]{12,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:key|api_key|apikey|token|secret)=)[^&\s]+/gi, '$1[REDACTED]');

  for (const secret of extraSecrets) {
    const trimmed = secret?.trim();
    if (trimmed && trimmed.length >= 6) {
      out = out.split(trimmed).join('[REDACTED_KEY]');
    }
  }
  return out;
}
