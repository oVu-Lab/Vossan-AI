/**
 * Layer 2 AI Moderation Adapter (PR 3, Item 9) — OPTIONAL, OpenAI-compatible
 * Moderation API ONLY (never Google Gemini).
 *
 * Privacy contract (hard):
 * - Transmits ONLY the raw post/comment text. No userId, no email, no handle,
 *   no age band, no IP, no metadata of any kind.
 * - Layer 1 (`checkNormalizedContentSafety`) stays always-on and authoritative;
 *   Layer 2 can only add a rejection, never override a Layer 1 decision.
 * - When unconfigured (no MODERATION_AI_ENDPOINT / MODERATION_AI_API_KEY),
 *   this adapter is a no-op: moderation falls back to Layer 1 only.
 * - On provider error/timeout: fail-closed (`MODERATION_AI_FAIL_CLOSED=true`)
 *   rejects with 503 MODERATION_SERVICE_UNAVAILABLE; otherwise the caller
 *   falls back to Layer 1 and writes an audit warning.
 *
 * Expected provider response (OpenAI `/v1/moderations` shape):
 * `{ results: [{ flagged: boolean, categories: {...}, category_scores: {...} }] }`
 */

import type { MeridianWorkerEnv } from './types';

export interface AiModerationConfig {
  readonly endpoint: string;
  readonly apiKey: string;
  readonly model: string;
  readonly failClosed: boolean;
}

export function getAiModerationConfig(env: MeridianWorkerEnv): AiModerationConfig | null {
  const endpoint = (env.MODERATION_AI_ENDPOINT ?? '').trim();
  const apiKey = (env.MODERATION_AI_API_KEY ?? '').trim();
  if (!endpoint || !apiKey) return null;
  return {
    endpoint,
    apiKey,
    model: (env.MODERATION_AI_MODEL ?? '').trim() || 'omni-moderation-latest',
    failClosed: env.MODERATION_AI_FAIL_CLOSED === 'true',
  };
}

export function isAiModerationConfigured(env: MeridianWorkerEnv): boolean {
  return getAiModerationConfig(env) !== null;
}

export type AiModerationOutcome =
  | { kind: 'not_configured' }
  | { kind: 'allowed' }
  | { kind: 'flagged'; categories: string[] }
  | { kind: 'provider_error'; message: string };

const MODERATION_TIMEOUT_MS = 5_000;

export async function moderateTextWithAi(
  text: string,
  config: AiModerationConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<AiModerationOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODERATION_TIMEOUT_MS);
  try {
    // Privacy: the request body carries ONLY the raw text. No user identity,
    // no handle, no age band, no IP, no metadata.
    const res = await fetchImpl(config.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({ model: config.model, input: text }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { kind: 'provider_error', message: `Moderation provider returned HTTP ${res.status}.` };
    }
    const data = (await res.json()) as {
      results?: Array<{ flagged?: boolean; categories?: Record<string, boolean> }>;
    };
    const result = data.results?.[0];
    if (!result) {
      return { kind: 'provider_error', message: 'Moderation provider returned an unexpected response.' };
    }
    if (result.flagged === true) {
      const categories = Object.entries(result.categories ?? {})
        .filter(([, v]) => v === true)
        .map(([k]) => k);
      return { kind: 'flagged', categories };
    }
    return { kind: 'allowed' };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { kind: 'provider_error', message: 'Moderation provider request timed out.' };
    }
    return { kind: 'provider_error', message: err instanceof Error ? err.message : 'Moderation request failed.' };
  } finally {
    clearTimeout(timer);
  }
}

/** Categories that route to the urgent queue + audit log (never a hard delete). */
export const URGENT_AI_MODERATION_CATEGORIES = new Set([
  'sexual/minors',
  'self-harm',
  'self-harm/intent',
  'self-harm/instructions',
  'illicit/violent',
  'violence',
]);

export function isUrgentAiModerationCategory(category: string): boolean {
  const lower = category.toLowerCase();
  return URGENT_AI_MODERATION_CATEGORIES.has(lower) || lower.includes('minors') || lower.includes('self-harm');
}
