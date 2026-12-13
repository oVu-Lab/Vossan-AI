import type {
  AccentPalette,
  AchievementDefinition,
  BreathingSession,
  Challenge,
  FocusSession,
  Goal,
  HabitLog,
  Reflection,
  SocialSession,
  Task,
  UserAchievement,
  WorkoutSession,
} from './types';

/**
 * Centralized XP rules engine, level progression curve, achievement definitions,
 * and sustainable challenge safety guardrails.
 */

export const XP_RULES = {
  habitComplete: 20,
  taskComplete: 15,
  focusSessionComplete: 25,
  workoutComplete: 30,
  reflectionWritten: 15,
  goalMilestoneComplete: 35,
  goalComplete: 120,
  breathingSessionComplete: 10,
  socialPracticeComplete: 25,
  mealLogged: 10,
  challengeCompleteDefault: 75,
  dailyDebriefComplete: 20,
} as const;

export const STREAK_MILESTONES: ReadonlyArray<{ days: number; xpReward: number; label: string }> = [
  { days: 7, xpReward: 30, label: '7-Day Rhythm Streak' },
  { days: 14, xpReward: 60, label: '14-Day Rhythm Streak' },
  { days: 30, xpReward: 100, label: '30-Day Rhythm Streak' },
  { days: 60, xpReward: 150, label: '60-Day Rhythm Streak' },
  { days: 100, xpReward: 250, label: '100-Day Rhythm Streak' },
];

export type XPActionType = keyof typeof XP_RULES;

export function getXpForAction(action: XPActionType, customAmount?: number): number {
  if (typeof customAmount === 'number' && Number.isFinite(customAmount) && customAmount > 0) {
    return Math.max(1, Math.min(500, Math.round(customAmount)));
  }
  return XP_RULES[action];
}

export interface LevelInfo {
  level: number;
  title: string;
  currentXp: number;
  xpForCurrentLevel: number;
  xpForNextLevel: number;
  xpIntoLevel: number;
  xpNeededInLevel: number;
  progressPercent: number;
}

const LEVEL_TITLES = [
  'Wayfinder',
  'Steady Hand',
  'Builder',
  'Navigator',
  'Craftsperson',
  'Architect',
  'Steward',
  'Pathfinder',
  'Mentor',
  'Vossan',
];

/**
 * Progressive curve: XP required to reach level L is 100 * (L - 1) * L / 2 * 1.2 + 100 * (L - 1)
 * Level 1: 0 XP
 * Level 2: 120 XP
 * Level 3: 300 XP
 * Level 4: 540 XP
 * Level 5: 840 XP ...
 */
export function xpThresholdForLevel(level: number): number {
  if (level <= 1) return 0;
  const n = level - 1;
  return Math.round(90 * n + 30 * n * n);
}

export function calculateLevelInfo(totalXp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (xpThresholdForLevel(level + 1) <= safeXp && level < 100) {
    level += 1;
  }
  const xpForCurrentLevel = xpThresholdForLevel(level);
  const xpForNextLevel = xpThresholdForLevel(level + 1);
  const xpIntoLevel = safeXp - xpForCurrentLevel;
  const xpNeededInLevel = Math.max(1, xpForNextLevel - xpForCurrentLevel);
  const progressPercent = Math.min(100, Math.round((xpIntoLevel / xpNeededInLevel) * 100));
  const title = LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.floor((level - 1) / 2))];

  return {
    level,
    title,
    currentXp: safeXp,
    xpForCurrentLevel,
    xpForNextLevel,
    xpIntoLevel,
    xpNeededInLevel,
    progressPercent,
  };
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  {
    id: 'first-habit',
    title: 'First Rhythm',
    description: 'Log your first completed habit.',
    category: 'consistency',
    xpReward: 40,
    unlockConditionText: 'Complete 1 habit entry',
    badgeGlyph: 'compass',
  },
  {
    id: 'habit-ten',
    title: 'Steady Cadence',
    description: 'Complete 10 habit check-ins across your routines.',
    category: 'consistency',
    xpReward: 80,
    unlockConditionText: 'Complete 10 habit entries',
    rewardTheme: 'sage',
    badgeGlyph: 'flame',
  },
  {
    id: 'first-focus',
    title: 'Undivided Attention',
    description: 'Finish your first intentional focus session.',
    category: 'focus',
    xpReward: 40,
    unlockConditionText: 'Complete 1 focus session',
    badgeGlyph: 'timer',
  },
  {
    id: 'focus-hour',
    title: 'Deep Work Hour',
    description: 'Accumulate at least 60 minutes of recorded focus time.',
    category: 'focus',
    xpReward: 90,
    unlockConditionText: 'Log 60+ minutes of focus',
    rewardTheme: 'cobalt',
    badgeGlyph: 'target',
  },
  {
    id: 'planner-five',
    title: 'Clear Days',
    description: 'Complete 5 planned tasks in your daily planner.',
    category: 'planning',
    xpReward: 60,
    unlockConditionText: 'Complete 5 tasks',
    badgeGlyph: 'check-square',
  },
  {
    id: 'first-reflection',
    title: 'Honest Mirror',
    description: 'Write your first daily reflection.',
    category: 'reflection',
    xpReward: 40,
    unlockConditionText: 'Write 1 reflection entry',
    badgeGlyph: 'book-open',
  },
  {
    id: 'goal-finisher',
    title: 'Summit Reached',
    description: 'Bring a personal goal all the way to completion.',
    category: 'goals',
    xpReward: 120,
    unlockConditionText: 'Mark 1 goal completed',
    rewardTheme: 'slate',
    badgeGlyph: 'flag',
  },
  {
    id: 'social-practice',
    title: 'Clear Voice',
    description: 'Complete a conversation roleplay session in Social Practice.',
    category: 'learning',
    xpReward: 60,
    unlockConditionText: 'Complete 1 social practice session',
    badgeGlyph: 'message-circle',
  },
  {
    id: 'calm-breath',
    title: 'Measured Breath',
    description: 'Complete a guided breathing session.',
    category: 'exploration',
    xpReward: 35,
    unlockConditionText: 'Complete 1 breathing session',
    badgeGlyph: 'wind',
  },
  {
    id: 'movement-mover',
    title: 'Sustainable Motion',
    description: 'Log 3 movement or workout sessions.',
    category: 'exploration',
    xpReward: 70,
    unlockConditionText: 'Log 3 workout or movement sessions',
    badgeGlyph: 'activity',
  },
  {
    id: 'challenge-champion',
    title: 'Commitment Kept',
    description: 'Complete a personal, daily, or weekly challenge.',
    category: 'consistency',
    xpReward: 85,
    unlockConditionText: 'Complete 1 challenge',
    badgeGlyph: 'award',
  },
];

export interface AchievementEvalContext {
  habitLogs: HabitLog[];
  tasks: Task[];
  focusSessions: FocusSession[];
  reflections: Reflection[];
  goals: Goal[];
  workouts: WorkoutSession[];
  socialSessions: SocialSession[];
  breathingSessions: BreathingSession[];
  challenges: Challenge[];
  existing: UserAchievement[];
}

export function evaluateNewAchievements(ctx: AchievementEvalContext): AchievementDefinition[] {
  const unlockedIds = new Set(ctx.existing.map((u) => u.id));
  const newlyUnlocked: AchievementDefinition[] = [];

  const completedHabits = ctx.habitLogs.filter((l) => l.completed).length;
  const completedTasks = ctx.tasks.filter((t) => t.completed).length;
  const completedFocus = ctx.focusSessions.filter((f) => f.completed && f.mode !== 'break');
  const totalFocusMinutes = completedFocus.reduce((acc, f) => acc + f.durationMinutes, 0);
  const completedGoals = ctx.goals.filter((g) => g.status === 'completed').length;
  const completedChallenges = ctx.challenges.filter((c) => c.completed).length;

  const checks: Record<string, boolean> = {
    'first-habit': completedHabits >= 1,
    'habit-ten': completedHabits >= 10,
    'first-focus': completedFocus.length >= 1,
    'focus-hour': totalFocusMinutes >= 60,
    'planner-five': completedTasks >= 5,
    'first-reflection': ctx.reflections.length >= 1,
    'goal-finisher': completedGoals >= 1,
    'social-practice': ctx.socialSessions.length >= 1,
    'calm-breath': ctx.breathingSessions.length >= 1,
    'movement-mover': ctx.workouts.length >= 3,
    'challenge-champion': completedChallenges >= 1,
  };

  for (const def of ACHIEVEMENT_CATALOG) {
    if (!unlockedIds.has(def.id) && checks[def.id]) {
      newlyUnlocked.push(def);
    }
  }
  return newlyUnlocked;
}

export function getUnlockedPalettes(existing: UserAchievement[], level: number): AccentPalette[] {
  const palettes = new Set<AccentPalette>(['pine']);
  const unlockedIds = new Set(existing.map((a) => a.id));
  for (const def of ACHIEVEMENT_CATALOG) {
    if (def.rewardTheme && unlockedIds.has(def.id)) {
      palettes.add(def.rewardTheme);
    }
  }
  if (level >= 3) palettes.add('cobalt');
  if (level >= 5) palettes.add('sage');
  if (level >= 7) palettes.add('slate');
  return Array.from(palettes);
}

const UNSAFE_CHALLENGE_PATTERNS = [
  /\bno\s+sleep\b/i,
  /\ball[\s-]*nighter/i,
  /\bstarv(e|ing)\b/i,
  /\b0\s*cal/i,
  /\bwater\s*fast/i,
  /\bskip\s+all\s+meals/i,
  /\bpunish(ment)?\b/i,
  /\bextreme\s+weight\s+loss/i,
];

export function validateChallengeSafety(title: string, description: string): { safe: boolean; reason?: string } {
  const combined = `${title} ${description}`;
  for (const pattern of UNSAFE_CHALLENGE_PATTERNS) {
    if (pattern.test(combined)) {
      return {
        safe: false,
        reason:
          'Vossan AI supports sustainable habits and does not allow challenges involving sleep deprivation, restrictive fasting, or punitive exercise.',
      };
    }
  }
  return { safe: true };
}
