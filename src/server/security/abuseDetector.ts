import {
  ABUSE_SCORING_POLICY,
  type AbuseSignalType,
  type SessionTrustTier,
} from './policyRegistry';

/**
 * Lightweight, Explainable Server-Side Behavioral Abuse Scoring Engine (L2 Server).
 *
 * Design principles:
 * - Bounded, deterministic rules — zero invasive browser fingerprinting or PII collection.
 * - Exponential time-based score decay (half-life 15 min) so ordinary human mistakes recover.
 * - Never permanently bans a user from a single weak signal.
 * - Produces explicit defense response tiers:
 *   `normal` -> `throttled` -> `challenge_required` -> `cooldown` -> `revoked`.
 */

export type AbuseDefenseAction =
  | 'allow'
  | 'throttle'
  | 'require_turnstile'
  | 'cooldown'
  | 'revoke';

export interface AbuseRecordState {
  score: number;
  lastUpdatedAtMs: number;
  cooldownUntilMs: number;
  revoked: boolean;
  verifiedChallengeCount: number;
  signalCounts: Partial<Record<AbuseSignalType, number>>;
}

export function createInitialAbuseState(nowMs = Date.now()): AbuseRecordState {
  return {
    score: 0,
    lastUpdatedAtMs: nowMs,
    cooldownUntilMs: 0,
    revoked: false,
    verifiedChallengeCount: 0,
    signalCounts: {},
  };
}

/**
 * Applies exponential decay based on elapsed time since last update.
 */
export function decayAbuseScore(state: AbuseRecordState, nowMs = Date.now()): AbuseRecordState {
  if (state.revoked) {
    return { ...state, lastUpdatedAtMs: nowMs };
  }
  const elapsedMs = Math.max(0, nowMs - state.lastUpdatedAtMs);
  if (elapsedMs === 0 || state.score <= 0) {
    return { ...state, lastUpdatedAtMs: nowMs };
  }
  const decayFactor = Math.pow(0.5, elapsedMs / ABUSE_SCORING_POLICY.decayHalfLifeMs);
  const decayed = Math.round(state.score * decayFactor * 100) / 100;
  return {
    ...state,
    score: decayed < 0.5 ? 0 : decayed,
    lastUpdatedAtMs: nowMs,
  };
}

/**
 * Records a behavioral abuse signal and returns the updated state + resulting defense action.
 */
export function recordAbuseSignal(
  state: AbuseRecordState,
  signal: AbuseSignalType,
  nowMs = Date.now(),
): { state: AbuseRecordState; action: AbuseDefenseAction } {
  const decayed = decayAbuseScore(state, nowMs);
  if (decayed.revoked) {
    return { state: decayed, action: 'revoke' };
  }

  const weight = ABUSE_SCORING_POLICY.weights[signal];
  const nextScore = Math.min(ABUSE_SCORING_POLICY.maxScore, Math.round((decayed.score + weight) * 100) / 100);
  const nextCounts = {
    ...decayed.signalCounts,
    [signal]: (decayed.signalCounts[signal] ?? 0) + 1,
  };

  let cooldownUntilMs = decayed.cooldownUntilMs;
  let revoked = false;

  if (nextScore >= ABUSE_SCORING_POLICY.thresholds.revokeSession) {
    revoked = true;
  } else if (nextScore >= ABUSE_SCORING_POLICY.thresholds.cooldown) {
    cooldownUntilMs = Math.max(cooldownUntilMs, nowMs + ABUSE_SCORING_POLICY.cooldownDurationMs);
  }

  const nextState: AbuseRecordState = {
    ...decayed,
    score: nextScore,
    lastUpdatedAtMs: nowMs,
    cooldownUntilMs,
    revoked,
    signalCounts: nextCounts,
  };

  return {
    state: nextState,
    action: evaluateAbuseDefenseAction(nextState, nowMs),
  };
}

/**
 * Reduces abuse score cleanly when a user passes a verified Turnstile challenge,
 * preventing false-positive lockouts for legitimate humans.
 */
export function recordTurnstileRecovery(
  state: AbuseRecordState,
  nowMs = Date.now(),
): AbuseRecordState {
  const decayed = decayAbuseScore(state, nowMs);
  if (decayed.revoked) return decayed;
  const reducedScore = Math.max(0, Math.round((decayed.score - 30) * 100) / 100);
  return {
    ...decayed,
    score: reducedScore,
    cooldownUntilMs: reducedScore < ABUSE_SCORING_POLICY.thresholds.cooldown ? 0 : decayed.cooldownUntilMs,
    verifiedChallengeCount: decayed.verifiedChallengeCount + 1,
    lastUpdatedAtMs: nowMs,
  };
}

export function evaluateAbuseDefenseAction(
  state: AbuseRecordState,
  nowMs = Date.now(),
): AbuseDefenseAction {
  const decayed = decayAbuseScore(state, nowMs);
  if (decayed.revoked) return 'revoke';
  if (decayed.cooldownUntilMs > nowMs || decayed.score >= ABUSE_SCORING_POLICY.thresholds.cooldown) {
    return 'cooldown';
  }
  if (decayed.score >= ABUSE_SCORING_POLICY.thresholds.challengeRequired) {
    return 'require_turnstile';
  }
  if (decayed.score >= ABUSE_SCORING_POLICY.thresholds.throttled) {
    return 'throttle';
  }
  return 'allow';
}

export function deriveSessionTrustTier(
  state: AbuseRecordState,
  hasVerifiedProviderKey: boolean,
  nowMs = Date.now(),
): SessionTrustTier {
  const action = evaluateAbuseDefenseAction(state, nowMs);
  if (action !== 'allow') return 'suspicious';
  if (hasVerifiedProviderKey || state.verifiedChallengeCount > 0) return 'verified';
  return 'anonymous';
}
