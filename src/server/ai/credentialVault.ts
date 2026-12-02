import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import {
  validateGeminiApiKeyFormat,
  type AIConfigSnapshot,
  type AIProviderType,
  type CustomDiscoveredModel,
} from '../../domain/aiContracts';
import {
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
  PROVIDER_ELIGIBILITY_POLICY_VERSION,
  evaluateCombinedEligibility,
  evaluatePlatformEligibility,
  type CustomProviderEligibilityDeclaration,
  type PlatformEligibilityDeclaration,
} from '../../domain/eligibility';
import { getThirdPartyProviderKey, type AgePolicyConsentRecord } from '../../domain/permissions';

/**
 * Server-Side Credential & Provider Session Vault (Server-Only).
 *
 * Security boundaries:
 * - User-supplied API keys live ONLY in server process RAM keyed by a
 *   cryptographically random 256-bit session ID stored in an HttpOnly cookie.
 * - API keys are NEVER written to IndexedDB, localStorage, URLs, logs,
 *   or returned in any API response.
 * - Mutating routes verify Same-Origin / X-Meridian-AI-Request header.
 *
 * Deployment limitation (documented):
 * Because Meridian runs as a single-instance Express server without an external
 * database/KMS, session credentials live in memory for up to 24h of inactivity
 * and reset if the server restarts. Multi-instance deployments should replace
 * this Map with a shared encrypted store (e.g., Redis + KMS envelope encryption).
 */

export const AI_SESSION_COOKIE_NAME = 'meridian_ai_sid';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_SESSIONS = 2_000;

export interface ServerAISessionState {
  provider: AIProviderType;
  geminiApiKey?: string;
  customBaseUrl: string;
  customApiKey?: string;
  customModel: string;
  discoveredModels: CustomDiscoveredModel[];
  platformEligibility?: PlatformEligibilityDeclaration | null;
  customProviderDeclarations?: Record<string, CustomProviderEligibilityDeclaration>;
  ageConsent?: AgePolicyConsentRecord | null;
  updatedAt: number;
}

function createEmptySession(): ServerAISessionState {
  return {
    provider: 'gemini',
    customBaseUrl: '',
    customModel: '',
    discoveredModels: [],
    platformEligibility: null,
    customProviderDeclarations: {},
    ageConsent: null,
    updatedAt: Date.now(),
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function getServerDefaultGeminiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  const check = validateGeminiApiKeyFormat(key);
  if (!check.valid) {
    return null;
  }
  return check.normalizedKey;
}

/**
 * Redacts known secret patterns and any active session API keys from strings
 * before logging or returning normalized error messages.
 */
export function redactSecrets(raw: string, extraSecrets: Array<string | undefined | null> = []): string {
  let out = raw
    .replace(/\bAQ\.[0-9A-Za-z._~+/=-]{8,}/g, '[REDACTED_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_KEY]')
    .replace(/\bsk-[0-9A-Za-z_-]{12,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:key|api_key|apikey|token)=)[^&\s]+/gi, '$1[REDACTED]');

  for (const secret of extraSecrets) {
    const trimmed = secret?.trim();
    if (trimmed && trimmed.length >= 6) {
      out = out.split(trimmed).join('[REDACTED_KEY]');
    }
  }
  return out;
}

/**
 * Verifies CSRF protection on cookie-authenticated mutating /api/ai/* routes.
 * Requires either a matching Origin/Host or the explicit custom X-Meridian-AI-Request header.
 */
export function verifyMutationOrigin(req: Request): boolean {
  const customHeader = req.header('x-meridian-ai-request');
  if (customHeader === '1') {
    return true;
  }
  const origin = req.header('origin');
  const forwardedHost = req.header('x-forwarded-host') || req.header('host');
  if (origin && forwardedHost) {
    try {
      const parsed = new URL(origin);
      if (parsed.host.toLowerCase() === forwardedHost.toLowerCase()) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export class ServerCredentialVault {
  private readonly sessions = new Map<string, ServerAISessionState>();

  private pruneExpired(now = Date.now()): void {
    for (const [sid, state] of this.sessions.entries()) {
      if (now - state.updatedAt > SESSION_TTL_MS) {
        this.sessions.delete(sid);
      }
    }
    if (this.sessions.size > MAX_SESSIONS) {
      const oldest = Array.from(this.sessions.entries()).sort((a, b) => a[1].updatedAt - b[1].updatedAt);
      const toRemove = oldest.slice(0, this.sessions.size - MAX_SESSIONS);
      for (const [sid] of toRemove) {
        this.sessions.delete(sid);
      }
    }
  }

  getSessionIdFromRequest(req: Request): string | null {
    const cookies = parseCookies(req.header('cookie'));
    const sid = cookies[AI_SESSION_COOKIE_NAME];
    if (!sid || !/^[a-f0-9]{64}$/.test(sid)) {
      return null;
    }
    return sid;
  }

  getSession(sid: string | null): ServerAISessionState {
    if (!sid) return createEmptySession();
    const existing = this.sessions.get(sid);
    if (!existing) return createEmptySession();
    if (Date.now() - existing.updatedAt > SESSION_TTL_MS) {
      this.sessions.delete(sid);
      return createEmptySession();
    }
    existing.updatedAt = Date.now();
    return existing;
  }

  ensureSession(req: Request, res: Response): { sid: string; state: ServerAISessionState } {
    this.pruneExpired();
    let sid = this.getSessionIdFromRequest(req);
    let state = sid ? this.sessions.get(sid) : undefined;

    if (!sid || !state) {
      sid = crypto.randomBytes(32).toString('hex');
      state = createEmptySession();
      this.sessions.set(sid, state);
      this.attachSessionCookie(req, res, sid);
    } else {
      state.updatedAt = Date.now();
    }

    return { sid, state };
  }

  private attachSessionCookie(req: Request, res: Response, sid: string): void {
    const isHttps =
      req.secure ||
      String(req.header('x-forwarded-proto') ?? '')
        .toLowerCase()
        .includes('https');

    const directives = [
      `${AI_SESSION_COOKIE_NAME}=${sid}`,
      'Path=/api/ai',
      'HttpOnly',
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    ];

    if (isHttps) {
      // Required for iframe preview & cross-site partitioned cookies
      directives.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      // Local HTTP dev server compatibility
      directives.push('SameSite=Lax');
    }

    res.setHeader('Set-Cookie', directives.join('; '));
  }

  updateSession(sid: string, patch: Partial<ServerAISessionState>): ServerAISessionState {
    this.pruneExpired();
    const current = this.sessions.get(sid) ?? createEmptySession();
    const next: ServerAISessionState = {
      ...current,
      ...patch,
      updatedAt: Date.now(),
    };
    this.sessions.set(sid, next);
    return next;
  }

  clearKey(sid: string, provider: AIProviderType): ServerAISessionState {
    const current = this.sessions.get(sid) ?? createEmptySession();
    if (provider === 'gemini') {
      delete current.geminiApiKey;
    } else {
      delete current.customApiKey;
    }
    current.updatedAt = Date.now();
    this.sessions.set(sid, current);
    return current;
  }

  /**
   * Builds a strictly secret-free configuration snapshot safe to send to the browser.
   * Contains ZERO API key characters.
   */
  toSafeSnapshot(
    state: ServerAISessionState,
    env: NodeJS.ProcessEnv = process.env,
    options?: { operatorApprovedProviders?: { gemini?: boolean } },
  ): AIConfigSnapshot {
    const hasServerDefaultKey = Boolean(getServerDefaultGeminiKey(env));
    const hasUserKey = Boolean(state.geminiApiKey?.trim());
    const hasCustomKey = Boolean(state.customApiKey?.trim());
    const platformEval = evaluatePlatformEligibility({
      declaration: state.platformEligibility ?? null,
      feature: 'ai_server_proxy',
    });
    const activeProviderKey = getThirdPartyProviderKey({
      provider: state.provider,
      customBaseUrl: state.customBaseUrl,
    });
    const combinedEval = evaluateCombinedEligibility({
      platformDeclaration: state.platformEligibility ?? null,
      feature: 'ai_server_proxy',
      provider: {
        providerId: state.provider,
        providerKey: activeProviderKey,
        customProviderDeclaration: state.customProviderDeclarations?.[activeProviderKey] ?? null,
      },
      options: { operatorApprovedProviders: options?.operatorApprovedProviders },
    });

    return {
      provider: state.provider,
      gemini: {
        hasUserKey,
        hasServerDefaultKey,
        configured: hasUserKey || hasServerDefaultKey,
      },
      custom: {
        baseUrl: state.customBaseUrl,
        hasApiKey: hasCustomKey,
        selectedModel: state.customModel,
        discoveredModels: state.discoveredModels,
        configured: Boolean(state.customBaseUrl && state.customModel),
      },
      platformEligibilityStatus: platformEval.status,
      platformPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      providerEligibilityStatus: combinedEval.provider?.status ?? combinedEval.status,
      providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      ageConsentValid: platformEval.allowed,
      requiredPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
    };
  }

  resolveEffectiveGeminiKey(state: ServerAISessionState, env: NodeJS.ProcessEnv = process.env): string | null {
    const userKey = state.geminiApiKey?.trim();
    if (userKey) return userKey;
    return getServerDefaultGeminiKey(env);
  }
}
