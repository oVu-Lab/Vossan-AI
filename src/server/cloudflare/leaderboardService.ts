import { calculateLevelInfo } from '../../domain/gamification';
import {
  LEADERBOARD_TIE_BREAKER_RULE,
  PREMIUM_VALIDATION_LIMITS,
  type LeaderboardEntry,
  type LeaderboardPageResponse,
  type LeaderboardPeriod,
} from '../../domain/premiumContracts';
import type { D1DatabaseLike } from './types';

/**
 * Premium Leaderboard Service (L2 Server, Cloudflare D1).
 *
 * Integrity guarantees:
 * - Scores are computed STRICTLY from validated `xp_ledger_entries` rows where `status = 'committed'`.
 * - Clients can NEVER submit raw XP totals or mutate leaderboard ranks directly.
 * - Duplicate rewards are prevented by `(user_id, idempotency_key)` PRIMARY KEY in `xp_ledger_entries`.
 * - Exposes ONLY controlled public profile fields (`handle`, `display_name`, `equipped_badge_id`, level, XP).
 *   Never exposes emails, reflections, Coach conversations, or private data.
 */

interface RawLeaderboardRow {
  user_id: string;
  handle: string;
  display_name: string;
  equipped_badge_id: string | null;
  period_xp: number;
  verified_xp: number;
  committed_reward_count: number;
  last_committed_at_iso: string | null;
  first_committed_at_iso: string | null;
}

export function resolveLeaderboardPeriodWindow(
  period: LeaderboardPeriod,
  nowMs: number = Date.now(),
): { periodKey: string; sinceIso: string | null } {
  const d = new Date(nowMs);
  if (period === 'all_time') {
    return { periodKey: 'all_time', sinceIso: null };
  }
  if (period === 'monthly') {
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    return {
      periodKey: `${year}-${month}`,
      sinceIso: `${year}-${month}-01T00:00:00.000Z`,
    };
  }
  // Weekly: ISO week starting Monday 00:00:00 UTC
  const day = d.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diffToMonday, 0, 0, 0, 0));
  const weekStartKey = monday.toISOString().slice(0, 10);
  return {
    periodKey: `week-of-${weekStartKey}`,
    sinceIso: monday.toISOString(),
  };
}

export async function queryLeaderboard(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  period: LeaderboardPeriod;
  page?: number;
  pageSize?: number;
  nowMs?: number;
}): Promise<LeaderboardPageResponse> {
  const nowMs = params.nowMs ?? Date.now();
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.max(
    1,
    Math.min(Math.floor(params.pageSize ?? 20), PREMIUM_VALIDATION_LIMITS.maxLeaderboardPageSize),
  );
  const { periodKey, sinceIso } = resolveLeaderboardPeriodWindow(params.period, nowMs);

  // Aggregate committed XP ledger entries per active user
  const rowsRes = await params.db
    .prepare(
      `SELECT
        u.user_id,
        u.handle,
        u.display_name,
        u.equipped_badge_id,
        COALESCE(SUM(CASE
          WHEN x.status = 'committed' AND (? IS NULL OR COALESCE(x.committed_at_iso, x.created_at_iso) >= ?)
          THEN x.xp_amount ELSE 0 END), 0) AS period_xp,
        COALESCE(SUM(CASE WHEN x.status = 'committed' THEN x.xp_amount ELSE 0 END), 0) AS verified_xp,
        COALESCE(SUM(CASE
          WHEN x.status = 'committed' AND (? IS NULL OR COALESCE(x.committed_at_iso, x.created_at_iso) >= ?)
          THEN 1 ELSE 0 END), 0) AS committed_reward_count,
        MAX(CASE WHEN x.status = 'committed' THEN COALESCE(x.committed_at_iso, x.created_at_iso) ELSE NULL END) AS last_committed_at_iso,
        MIN(CASE WHEN x.status = 'committed' THEN COALESCE(x.committed_at_iso, x.created_at_iso) ELSE NULL END) AS first_committed_at_iso
      FROM users u
      LEFT JOIN xp_ledger_entries x ON x.user_id = u.user_id
      WHERE u.status = 'active' AND COALESCE(u.leaderboard_opted_in, 1) = 1
      GROUP BY u.user_id
      HAVING verified_xp > 0 OR period_xp > 0
      ORDER BY
        period_xp DESC,
        verified_xp DESC,
        committed_reward_count DESC,
        COALESCE(first_committed_at_iso, '9999-12-31T23:59:59.999Z') ASC,
        u.user_id ASC`,
    )
    .bind(sinceIso, sinceIso, sinceIso, sinceIso)
    .all<RawLeaderboardRow>();

  const rankedAll: LeaderboardEntry[] = rowsRes.results.map((r, idx) => {
    const verifiedXp = Number(r.verified_xp ?? 0);
    const levelInfo = calculateLevelInfo(verifiedXp);
    return {
      rank: idx + 1,
      userId: r.user_id,
      handle: r.handle,
      displayName: r.display_name,
      level: levelInfo.level,
      title: levelInfo.title,
      equippedBadgeId: r.equipped_badge_id ?? null,
      periodXp: Number(r.period_xp ?? 0),
      verifiedXp,
      committedRewardCount: Number(r.committed_reward_count ?? 0),
      lastCommittedAtIso: r.last_committed_at_iso ?? null,
    };
  });

  const totalEntries = rankedAll.length;
  const offset = (page - 1) * pageSize;
  const entries = rankedAll.slice(offset, offset + pageSize);
  const currentUserEntry = rankedAll.find((e) => e.userId === params.currentUserId) ?? null;

  return {
    period: params.period,
    periodKey,
    tieBreakerRule: LEADERBOARD_TIE_BREAKER_RULE,
    page,
    pageSize,
    totalEntries,
    hasMore: offset + pageSize < totalEntries,
    entries,
    currentUserEntry,
  };
}
