import { ACHIEVEMENT_CATALOG } from './gamification';
import type {
  DaySessionRecord,
  Habit,
  HabitLog,
  UserAchievement,
  XPRewardRecord,
} from './types';
import {
  computeUpcomingStreakMilestones,
  computeXPProgressionSummary,
  XP_SOURCE_CATALOG,
  type ActiveDayDisplayStatus,
} from './xpLedger';

/**
 * Deterministic, Privacy-Safe AI Experience (XP) Context Builder (L0 Domain).
 *
 * Pure TypeScript — zero React, Dexie, Express, or @google/genai imports.
 *
 * Guarantees:
 * - Derived strictly from authoritative XP ledger, day sessions, and committed unlocks.
 * - Never invents missing values.
 * - Strictly bounded payload size regardless of total ledger history.
 * - Never exposes API keys, raw user notes/prompts, or unnecessary entity details.
 * - Explicitly separates permanent committed XP/levels/achievements from provisional pending XP.
 */

export interface AIRecentRewardActivityItem {
  sourceType: string;
  sourceLabel: string;
  label: string;
  xpAmount: number;
  status: 'pending' | 'committed' | 'reversed';
  dayId: string;
}

export interface AIUpcomingStreakMilestone {
  habitName: string;
  currentCommittedStreak: number;
  nextTargetDays: number;
  daysRemaining: number;
  xpReward: number;
}

export interface AIRecentlyUnlockedAchievement {
  id: string;
  title: string;
  unlockedAt: string;
}

export interface AIExperienceContext {
  permanentXp: number;
  pendingXp: number;
  displayedXp: number;
  permanentLevel: number;
  permanentLevelTitle: string;
  provisionalLevel: number;
  provisionalLevelTitle: string;
  hasProvisionalLevelPreview: boolean;
  xpEarnedToday: number;
  xpCommittedToday: number;
  xpPendingToday: number;
  xpReversedToday: number;
  activePendingRewardCount: number;
  committedRewardCountToday: number;
  reversedRewardCountToday: number;
  recentRewardSources: string[];
  recentRewardActivity: AIRecentRewardActivityItem[];
  nextPermanentLevelThreshold: number;
  xpRequiredForNextPermanentLevel: number;
  activeDayId: string;
  activeDayStatus: ActiveDayDisplayStatus;
  nextStreakMilestone: AIUpcomingStreakMilestone | null;
  recentlyUnlockedAchievements: AIRecentlyUnlockedAchievement[];
}

export interface BuildAIXpContextInput {
  ledger?: XPRewardRecord[];
  daySessions?: DaySessionRecord[];
  habits?: Habit[];
  habitLogs?: HabitLog[];
  userAchievements?: UserAchievement[];
  activeDayId: string;
  timeZone?: string;
  fallbackProfileXp?: number;
}

const MAX_RECENT_SOURCES = 5;
const MAX_RECENT_ACTIVITY = 6;
const MAX_RECENT_ACHIEVEMENTS = 4;
const MAX_LABEL_CHARS = 56;

function sanitizeShortLabel(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_CHARS);
}

/**
 * Builds a compact, deterministic XP summary from authoritative local ledger records.
 */
export function buildDeterministicAIXpContext(input: BuildAIXpContextInput): AIExperienceContext {
  const ledger = input.ledger ?? [];
  const daySessions = input.daySessions ?? [];
  const habits = input.habits ?? [];
  const habitLogs = input.habitLogs ?? [];
  const userAchievements = input.userAchievements ?? [];

  const summary = computeXPProgressionSummary({
    ledger,
    daySessions,
    activeDayId: input.activeDayId,
    timeZone: input.timeZone,
    fallbackProfileXp: input.fallbackProfileXp ?? 0,
  });

  // Collect recent non-zero activity strictly bounded to MAX_RECENT_ACTIVITY
  // Exclude system migration/seed records from daily coaching activity highlights
  const relevantLedger = ledger
    .filter(
      (r) =>
        r.xpAmount > 0 &&
        r.sourceType !== 'legacy_migration' &&
        r.sourceType !== 'sample_seed',
    )
    .sort((a, b) =>
      (b.committedAt ?? b.reversedAt ?? b.updatedAt).localeCompare(
        a.committedAt ?? a.reversedAt ?? a.updatedAt,
      ),
    );

  // Recent reward sources strictly exclude reversed rewards so reversed XP is never presented as earned
  const sourceSet = new Set<string>();
  for (const r of relevantLedger) {
    if (r.status === 'reversed') continue;
    const displayName = XP_SOURCE_CATALOG[r.sourceType]?.displayName ?? r.sourceType;
    sourceSet.add(displayName);
    if (sourceSet.size >= MAX_RECENT_SOURCES) break;
  }

  const recentRewardActivity: AIRecentRewardActivityItem[] = relevantLedger
    .slice(0, MAX_RECENT_ACTIVITY)
    .map((r) => ({
      sourceType: r.sourceType,
      sourceLabel: XP_SOURCE_CATALOG[r.sourceType]?.displayName ?? r.sourceType,
      label: sanitizeShortLabel(r.label || r.sourceType),
      xpAmount: r.xpAmount,
      status: r.status,
      dayId: r.sessionDayId,
    }));

  // Upcoming streak milestone strictly from committed habit completions
  const upcomingStreaks = computeUpcomingStreakMilestones({
    habits,
    habitLogs,
    ledger,
    referenceDayId: summary.activeDayId,
  });
  const topStreak = upcomingStreaks[0] ?? null;

  // Permanently unlocked achievements ONLY (sorted most recent first, bounded)
  const recentlyUnlockedAchievements: AIRecentlyUnlockedAchievement[] = [...userAchievements]
    .sort((a, b) => (b.unlockedAt || '').localeCompare(a.unlockedAt || ''))
    .slice(0, MAX_RECENT_ACHIEVEMENTS)
    .map((ua) => {
      const def = ACHIEVEMENT_CATALOG.find((a) => a.id === ua.id);
      return {
        id: ua.id,
        title: def?.title ?? ua.id,
        unlockedAt: ua.unlockedAt ? ua.unlockedAt.slice(0, 10) : '',
      };
    });

  return {
    permanentXp: summary.committedXp,
    pendingXp: summary.pendingXp,
    displayedXp: summary.displayedXp,
    permanentLevel: summary.permanentLevel.level,
    permanentLevelTitle: summary.permanentLevel.title,
    provisionalLevel: summary.provisionalLevel.level,
    provisionalLevelTitle: summary.provisionalLevel.title,
    hasProvisionalLevelPreview: summary.hasProvisionalLevelPreview,
    xpEarnedToday: summary.earnedTodayTotalXp,
    xpCommittedToday: summary.earnedTodayCommittedXp,
    xpPendingToday: summary.earnedTodayPendingXp,
    xpReversedToday: summary.earnedTodayReversedXp,
    activePendingRewardCount: summary.awaitingCommitmentCount,
    committedRewardCountToday: summary.committedCountToday,
    reversedRewardCountToday: summary.reversedCountToday,
    recentRewardSources: Array.from(sourceSet),
    recentRewardActivity,
    nextPermanentLevelThreshold: summary.permanentLevel.xpForNextLevel,
    xpRequiredForNextPermanentLevel: Math.max(
      0,
      summary.permanentLevel.xpForNextLevel - summary.committedXp,
    ),
    activeDayId: summary.activeDayId,
    activeDayStatus: summary.activeDayUiStatus,
    nextStreakMilestone: topStreak
      ? {
          habitName: sanitizeShortLabel(topStreak.habitName),
          currentCommittedStreak: topStreak.currentCommittedStreak,
          nextTargetDays: topStreak.nextTargetDays,
          daysRemaining: topStreak.daysRemaining,
          xpReward: topStreak.xpReward,
        }
      : null,
    recentlyUnlockedAchievements,
  };
}

/**
 * Formats the deterministic AIExperienceContext into explicit-provenance full and compact
 * context sections for the Personal Context Engine.
 */
export function formatAIXpContextLines(ctx: AIExperienceContext): {
  fullText: string;
  compactText: string;
} {
  const fullLines: string[] = [
    '## Experience & Progression [CONFIRMED — AUTHORITATIVE XP LEDGER]',
    `- [CONFIRMED] Permanent Standing: Level ${ctx.permanentLevel} (${ctx.permanentLevelTitle}) | Permanent Committed XP: ${ctx.permanentXp} | Next permanent level (${ctx.permanentLevel + 1}) at ${ctx.nextPermanentLevelThreshold} XP (${ctx.xpRequiredForNextPermanentLevel} permanent XP remaining).`,
    `- [PROVISIONAL] Pending XP: +${ctx.pendingXp} across ${ctx.activePendingRewardCount} active pending reward(s) | Provisional Displayed XP: ${ctx.displayedXp}${
      ctx.hasProvisionalLevelPreview
        ? ` (provisional preview only: Level ${ctx.provisionalLevel} — NOT a permanent level-up until day settlement)`
        : ''
    }.`,
    `- [CONFIRMED] Active Day (${ctx.activeDayId}): Status=${ctx.activeDayStatus} | Today Earned=${ctx.xpEarnedToday} XP (${ctx.xpCommittedToday} permanent committed across ${ctx.committedRewardCountToday} reward(s), ${ctx.xpPendingToday} provisional pending)${
      ctx.xpReversedToday > 0
        ? ` | Reversed today (NOT earned): ${ctx.xpReversedToday} XP across ${ctx.reversedRewardCountToday} reversed item(s)`
        : ''
    }.`,
  ];

  if (ctx.recentRewardSources.length > 0) {
    fullLines.push(`- [CONFIRMED] Active/Committed Reward Sources: ${ctx.recentRewardSources.join(', ')}.`);
  }

  if (ctx.recentRewardActivity.length > 0) {
    fullLines.push('- [CONFIRMED] Recent Ledger Activity (bounded):');
    for (const item of ctx.recentRewardActivity) {
      const statusTag =
        item.status === 'committed'
          ? 'PERMANENT'
          : item.status === 'pending'
            ? 'PROVISIONAL_PENDING'
            : 'REVERSED_NOT_EARNED';
      fullLines.push(
        `  * [${statusTag}] ${item.dayId} · ${item.sourceLabel}: "${item.label}" (${item.status === 'reversed' ? '0 earned / reversed' : `+${item.xpAmount} XP`})`,
      );
    }
  }

  if (ctx.nextStreakMilestone) {
    fullLines.push(
      `- [CONFIRMED] Next Committed Habit Streak Milestone: "${ctx.nextStreakMilestone.habitName}" (${ctx.nextStreakMilestone.currentCommittedStreak}d committed streak, ${ctx.nextStreakMilestone.daysRemaining}d remaining to ${ctx.nextStreakMilestone.nextTargetDays}-day milestone).`,
    );
  }

  if (ctx.recentlyUnlockedAchievements.length > 0) {
    fullLines.push(
      `- [CONFIRMED] Permanently Unlocked Achievements: ${ctx.recentlyUnlockedAchievements
        .map((a) => `${a.title}${a.unlockedAt ? ` (${a.unlockedAt})` : ''}`)
        .join(', ')}.`,
    );
  }

  const compactLines: string[] = [
    '## Experience [AUTHORITATIVE XP LEDGER]',
    `- [CONFIRMED] Perm Lv.${ctx.permanentLevel} (${ctx.permanentXp} XP, ${ctx.xpRequiredForNextPermanentLevel} XP to Lv.${ctx.permanentLevel + 1}) | [PROVISIONAL] Pending +${ctx.pendingXp} XP (${ctx.activePendingRewardCount} items) | Day ${ctx.activeDayId} ${ctx.activeDayStatus} | Today +${ctx.xpCommittedToday} perm / +${ctx.xpPendingToday} pend`,
  ];

  return {
    fullText: fullLines.join('\n'),
    compactText: compactLines.join('\n'),
  };
}
