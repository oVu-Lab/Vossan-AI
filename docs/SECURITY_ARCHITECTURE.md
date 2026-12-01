# Vossan AI — Security Architecture & Cloud Key Vault Design

## 1. Two-Model API Key Security Architecture

Vossan AI explicitly separates **Free Browser-Local BYOK** (implemented now) from **Server-Proxy Session Storage** (implemented for explicit proxy mode) and **Premium Cloud API Key Vault** (designed only; future milestone).

### 1.1 Free Users — Browser-Local API Key Storage (Implemented)
- **Storage**: Stored strictly on the user's current device (`localStorage` key `meridian.local.ai.config.v1` via `DirectBrowserAIProvider`).
- **Network Path**: Sent directly from the browser to Google Gemini (`generativelanguage.googleapis.com`) via the `x-goog-api-key` HTTP header (or `Authorization: Bearer` to user's HTTPS custom provider).
- **Hard Guarantees**:
  - Never uploaded to Vossan AI Workers (`/api/*`), `SessionCoordinatorDO`, D1, KV, or R2.
  - Never placed in URLs, query strings, logs, analytics, or unredacted error messages.
  - Never silently migrated to cloud storage or silently proxied through Vossan AI Workers.
- **Honest Security Limitations**:
  - A browser-local API key is accessible to the device owner, browser DevTools, any same-origin script, and browser extensions with site permissions.
  - Browser storage is **not** equivalent to a hardware-backed enclave or a server-side secret vault. Users on shared or untrusted devices should clear their key after use.

### 1.2 Explicit Server-Proxy Sessions (Implemented — Optional Infrastructure)
- **Encryption**: AES-256-GCM with per-session 256-bit key derived via HKDF-SHA256 from Cloudflare Secret `SESSION_ENCRYPTION_KEY` + session hash salt, bound with GCM AAD (`meridian-session:<sessionHash>`).
- **Cross-Session Isolation**: Ciphertext copied between sessions fails GCM authentication.
- **Expiration & Revocation**: 24-hour inactivity `alarm()` executes `deleteAll()`; `POST /api/ai/session/revoke` wipes keys immediately and persists `revoked = true` across DO restarts.
- **Edge & Protocol Defenses**: Exact-origin CORS, CSRF/Origin checks, bounded JSON body & depth limits, Zod validation, SSRF guard (`ssrfGuard.ts` + `redirect: 'error'`), Turnstile verification + replay table, behavioral abuse scoring (`abuseDetector.ts`), and secret redaction (`redactSecretsWeb()`).

---

## 2. Premium Cloud API Key Vault — Architecture Design (Not Yet Implemented)

> **Status**: Design & L0 Contract (`CloudVaultKeyEnvelope` in `src/domain/syncContracts.ts`, capability gate `cloud_api_key_vault` in `src/domain/entitlements.ts`). **The Cloud API Key Vault itself is not implemented** — no D1 vault table or cloud vault upload endpoints exist. Account registration and D1/DO sync are implemented in source and configured in `wrangler.worker.jsonc`; deployed runtime is **NOT VERIFIED**.

### 2.1 Core Principles
- **Strictly Independent of Multi-Device Sync**: A Premium user can enable Cloud Key Vault without enabling Multi-Device Sync, or enable Multi-Device Sync while keeping API keys strictly local on each device.
- **Explicit Upload Consent**: A Premium subscription never auto-uploads local API keys. Upload requires an explicit user toggle (`cloudKeyVaultEnabled: true`) and per-key upload confirmation.
- **No Plaintext Keys in Any Database**: Plaintext API keys are forbidden in D1, KV, R2, Durable Objects storage, and logs.

### 2.2 Client-to-Cloud Encryption & Key Hierarchy
1. **Encryption Algorithm**: Client-side **AES-256-GCM** using standard Web Crypto API (`crypto.subtle`) with a unique random 96-bit IV per encryption and bound AAD (`v1:<accountIdHash>:vault_key:<provider>:<keyVersion>`).
2. **Key Hierarchy**:
   - **Account Root Key (ARK)**: 256-bit random key generated on the user's first enrolled device; never sent in plaintext to Vossan AI servers.
   - **Vault Wrapping Key (VWK)**: Derived via `HKDF-SHA256(ARK, salt=accountIdHash, info="meridian-cloud-key-vault-v1")`.
   - **Device Keypair (ECDH P-256 / Web Crypto)**: Each enrolled device generates a non-extractable private key in IndexedDB (`CryptoKey`) and registers its public key to receive wrapped ARK material during device enrollment.
3. **Upload Boundary**: Client encrypts the API key locally into a `CloudVaultKeyEnvelope` (`version`, `provider`, `algorithm`, `keyId`, `keyVersion`, `ivBase64`, `ciphertextBase64`, `aad`) before transmission. The server stores only ciphertext + non-secret metadata.

### 2.3 Lifecycle Rules
- **Multi-Device Key Recovery**: New device receives wrapped ARK via QR/SAS approval from an existing enrolled device OR via the user's offline Recovery Key (256-bit high-entropy passphrase/code derived via PBKDF2-SHA256 / Argon2id).
- **Key Rotation**: Rotating a provider API key creates a new `CloudVaultKeyEnvelope` with incremented `keyVersion` and fresh 96-bit IV, replacing the prior ciphertext atomically.
- **Revocation**: Revoking a vaulted key deletes the D1 ciphertext row immediately and marks `revokedAtIso`; revoking a device invalidates its session and excludes it from future ARK rotations.
- **Subscription Expiration**: Local copies on the user's devices continue working locally (direct browser-to-provider); cloud vault sync/writes pause cleanly with a 30-day export/grace window before cloud ciphertext purge.
- **Account Deletion**: Hard-deletes all D1 `cloud_api_keys` ciphertext rows, revokes all sessions/devices, and leaves local device keys under user control (with optional local wipe prompt).
- **Local Key Retention & Export**: Users can always keep local-only keys and export/delete their local config independently of the cloud vault.
