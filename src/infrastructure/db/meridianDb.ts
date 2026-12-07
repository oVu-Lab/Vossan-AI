import Dexie, { type Table } from 'dexie';
import type {
  LocalCustomRoutingConfig,
  LocalModelQuotaRecord,
  LocalRoutingHistoryEntry,
} from '../../domain/aiContracts';
import type {
  AIConversation,
  AIMessage,
  BreathingSession,
  CalendarEvent,
  CalibrationSessionState,
  Challenge,
  DailyAffirmation,
  DaySessionRecord,
  DistractionEntry,
  Exercise,
  FocusSession,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  MealEntry,
  OutfitEntry,
  ProgressSnapshot,
  Reflection,
  SocialSession,
  Task,
  UserAchievement,
  UserPreferences,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
  WorkoutTemplate,
  XPRewardRecord,
  XPSystemMeta,
} from '../../domain/types';
import type { LocalSyncConflictEntry } from '../../domain/premiumContracts';
import type {
  DurableDeviceIdentityRecord,
  DurableSyncCursorRecord,
  SyncCrossTabLease,
  SyncEntityVersionRecord,
  SyncOutboxEntry,
  XpIntegrityConflictEntry,
} from '../../domain/syncEngineContracts';
import { APP_CONFIG } from '../../config/appConfig';
import {
  MERIDIAN_DB_BLOCKED_EVENT,
  MERIDIAN_DB_VERSIONCHANGE_EVENT,
} from '../../application/storageReliability';
import { addDays, getDefaultTimezone, toDateKey } from '../../domain/dates';
import { buildLegacyMigrationRecords } from '../../domain/xpLedger';

export class MeridianDatabase extends Dexie {
  profile!: Table<UserProfile, string>;
  preferences!: Table<UserPreferences, string>;
  habits!: Table<Habit, string>;
  habitLogs!: Table<HabitLog, string>;
  goals!: Table<Goal, string>;
  milestones!: Table<GoalMilestone, string>;
  tasks!: Table<Task, string>;
  calendarEvents!: Table<CalendarEvent, string>;
  exercises!: Table<Exercise, string>;
  workoutTemplates!: Table<WorkoutTemplate, string>;
  workoutSessions!: Table<WorkoutSession, string>;
  meals!: Table<MealEntry, string>;
  focusSessions!: Table<FocusSession, string>;
  distractions!: Table<DistractionEntry, string>;
  focusSettings!: Table<FocusSettings, string>;
  reflections!: Table<Reflection, string>;
  conversations!: Table<AIConversation, string>;
  messages!: Table<AIMessage, string>;
  socialSessions!: Table<SocialSession, string>;
  wellnessEntries!: Table<WellnessEntry, string>;
  outfitEntries!: Table<OutfitEntry, string>;
  breathingSessions!: Table<BreathingSession, string>;
  challenges!: Table<Challenge, string>;
  userAchievements!: Table<UserAchievement, string>;
  progressSnapshots!: Table<ProgressSnapshot, string>;
  // Local-first AI routing & quota governance tables (NEVER store API keys)
  aiModelStates!: Table<LocalModelQuotaRecord, string>;
  aiRoutingHistory!: Table<LocalRoutingHistoryEntry, string>;
  aiLocalConfig!: Table<LocalCustomRoutingConfig, string>;
  // Local-first AI Personal Calibration & Daily Coach Affirmation tables (NEVER store API keys)
  calibrationSessions!: Table<CalibrationSessionState, string>;
  dailyAffirmations!: Table<DailyAffirmation, string>;
  // Centralized Experience (XP) Ledger, Day Sessions, and Progression Metadata (Schema v5)
  xpLedger!: Table<XPRewardRecord, string>;
  daySessions!: Table<DaySessionRecord, string>;
  xpMeta!: Table<XPSystemMeta, string>;
  // Premium Multi-Device Sync Engine durable tables (Schema v6; unused/empty for Free Local-First users)
  syncOutbox!: Table<SyncOutboxEntry, string>;
  syncEntityVersions!: Table<SyncEntityVersionRecord, string>;
  syncConflicts!: Table<LocalSyncConflictEntry, string>;
  syncXpConflicts!: Table<XpIntegrityConflictEntry, string>;
  syncCursorState!: Table<DurableSyncCursorRecord, string>;
  syncDevices!: Table<DurableDeviceIdentityRecord, string>;
  syncLocks!: Table<SyncCrossTabLease, string>;
  // Cross-Device E2EE non-extractable device CryptoKey pairs (Schema v7; unused/empty for Free Local-First users)
  e2eeDeviceKeys!: Table<import('../../application/ports').PersistedDeviceKeyPairRecord, string>;

  constructor() {
    super(APP_CONFIG.dbName);

    // Schema v1: Initial core local-first tables
    this.version(1).stores({
      profile: 'id',
      preferences: 'id',
      habits: 'id, category, archived, startDate',
      habitLogs: 'id, habitId, date, [habitId+date]',
      goals: 'id, category, horizon, status, targetDate',
      milestones: 'id, goalId, order',
      tasks: 'id, date, block, completed, goalId',
      calendarEvents: 'id, date',
      exercises: 'id, category',
      workoutTemplates: 'id, category',
      workoutSessions: 'id, date, activityType',
      meals: 'id, date, category',
      focusSessions: 'id, date, mode',
      distractions: 'id, date',
      focusSettings: 'id',
      reflections: 'id, date',
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, createdAt',
      socialSessions: 'id, scenarioId, updatedAt',
      wellnessEntries: 'id, date',
      outfitEntries: 'id, date',
      breathingSessions: 'id, date',
      challenges: 'id, scope, completed',
      userAchievements: 'id, unlockedAt',
      progressSnapshots: 'id, weekStart',
    });

    // Schema v2: Non-destructive migration ensuring default accent & streakShields fields
    this.version(2)
      .stores({
        habits: 'id, category, archived, paused, startDate',
      })
      .upgrade(async (tx) => {
        await tx
          .table('profile')
          .toCollection()
          .modify((p: Partial<UserProfile>) => {
            if (typeof p.streakShields !== 'number') p.streakShields = 2;
            if (p.equippedBadgeId === undefined) p.equippedBadgeId = null;
          });
        await tx
          .table('habits')
          .toCollection()
          .modify((h: Partial<Habit>) => {
            if (typeof h.paused !== 'boolean') h.paused = false;
          });
      });

    // Schema v3: Non-destructive addition of local-first AI routing state tables (zero API keys)
    this.version(3).stores({
      aiModelStates: 'modelId',
      aiRoutingHistory: 'id, timestampMs, modelId, capabilityId',
      aiLocalConfig: 'id',
    });

    // Schema v4: Non-destructive addition of Personal Calibration progress & Daily Coach Affirmations (zero API keys)
    this.version(4).stores({
      calibrationSessions: 'id',
      dailyAffirmations: 'date',
    });

    // Schema v5: Centralized XP Reward Ledger, Day Session Closure State, and Timezone-aware XP Metadata
    this.version(5)
      .stores({
        xpLedger: 'id, &idempotencyKey, sourceType, sourceEntityId, sessionDayId, status, createdAt, committedAt',
        daySessions: 'dayId, status, closedAt',
        xpMeta: 'id',
      })
      .upgrade(async (tx) => {
        const defaultTz = getDefaultTimezone();
        const prefs = (await tx.table('preferences').get('primary')) as UserPreferences | undefined;
        const resolvedTz = prefs?.timeZone || defaultTz;
        if (prefs && !prefs.timeZone) {
          await tx.table('preferences').put({
            ...prefs,
            timeZone: resolvedTz,
            updatedAt: new Date().toISOString(),
          });
        }

        const profile = (await tx.table('profile').get('primary')) as UserProfile | undefined;
        const [
          habits,
          habitLogs,
          tasks,
          goals,
          milestones,
          challenges,
          focusSessions,
          workoutSessions,
          reflections,
          socialSessions,
          breathingSessions,
          meals,
          userAchievements,
          existingLedger,
          existingMeta,
        ] = await Promise.all([
          tx.table('habits').toArray() as Promise<Habit[]>,
          tx.table('habitLogs').toArray() as Promise<HabitLog[]>,
          tx.table('tasks').toArray() as Promise<Task[]>,
          tx.table('goals').toArray() as Promise<Goal[]>,
          tx.table('milestones').toArray() as Promise<GoalMilestone[]>,
          tx.table('challenges').toArray() as Promise<Challenge[]>,
          tx.table('focusSessions').toArray() as Promise<FocusSession[]>,
          tx.table('workoutSessions').toArray() as Promise<WorkoutSession[]>,
          tx.table('reflections').toArray() as Promise<Reflection[]>,
          tx.table('socialSessions').toArray() as Promise<SocialSession[]>,
          tx.table('breathingSessions').toArray() as Promise<BreathingSession[]>,
          tx.table('meals').toArray() as Promise<MealEntry[]>,
          tx.table('userAchievements').toArray() as Promise<UserAchievement[]>,
          tx.table('xpLedger').toArray() as Promise<XPRewardRecord[]>,
          tx.table('xpMeta').get('primary') as Promise<XPSystemMeta | undefined>,
        ]);

        const migration = buildLegacyMigrationRecords({
          profileXp: profile?.xp ?? 0,
          entities: {
            habits,
            habitLogs,
            tasks,
            goals,
            milestones,
            challenges,
            focusSessions,
            workoutSessions,
            reflections,
            socialSessions,
            breathingSessions,
            meals,
          },
          userAchievements,
          existingLedger,
          existingMeta: existingMeta ?? null,
          timeZone: resolvedTz,
        });

        if (migration.newRecords.length > 0) {
          await tx.table('xpLedger').bulkPut(migration.newRecords);
        }
        await tx.table('xpMeta').put(migration.meta);
        if (profile && profile.xp !== migration.authoritativeCommittedXp) {
          await tx.table('profile').put({
            ...profile,
            xp: migration.authoritativeCommittedXp,
            updatedAt: new Date().toISOString(),
          });
        }
      });

    // Schema v6: Non-destructive addition of durable Premium Multi-Device Sync tables.
    // Remains completely empty for Free Local-First users; never touches existing v1-v5 data.
    this.version(6).stores({
      syncOutbox: 'mutationId, status, entityKey, syncEpoch, nextRetryAtMs, createdAtMs',
      syncEntityVersions: 'entityKey, entityType, entityId, syncEpoch',
      syncConflicts: 'id, entityType, entityId, detectedAtIso',
      syncXpConflicts: 'id, idempotencyKey, acknowledged, detectedAtIso',
      syncCursorState: 'id',
      syncDevices: 'deviceId',
      syncLocks: 'id, expiresAtMs',
    });

    // Schema v7: Non-destructive addition of E2EE device keypair store (non-extractable CryptoKey pairs).
    // Remains completely empty for Free Local-First users; never stores Recovery Keys or plaintext AMKs.
    this.version(7).stores({
      e2eeDeviceKeys: 'deviceId, accountIdHash',
    });
  }
}

export const DEFAULT_EXERCISES: Exercise[] = [
  {
    id: 'ex-bodyweight-squat',
    name: 'Bodyweight Squat',
    category: 'bodyweight',
    muscleGroup: 'Legs & Core',
    instructions: 'Stand shoulder-width apart, hinge at the hips, keep chest tall, and move through a comfortable range.',
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSeconds: 60,
  },
  {
    id: 'ex-pushup',
    name: 'Incline or Floor Push-Up',
    category: 'bodyweight',
    muscleGroup: 'Upper Body',
    instructions: 'Maintain a steady line from shoulders to heels; elevate hands on a sturdy bench to scale smoothly.',
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSeconds: 60,
  },
  {
    id: 'ex-dumbbell-row',
    name: 'Single-Arm Row',
    category: 'strength',
    muscleGroup: 'Upper Back',
    instructions: 'Pull elbow smoothly toward hip with controlled tempo, keeping neck relaxed.',
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSeconds: 75,
  },
  {
    id: 'ex-glute-bridge',
    name: 'Glute Bridge',
    category: 'mobility',
    muscleGroup: 'Posterior Chain',
    instructions: 'Lie on back with knees bent, drive gently through heels, pause one second at top.',
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSeconds: 45,
  },
  {
    id: 'ex-thoracic-open',
    name: 'Thoracic Open-Book Stretch',
    category: 'mobility',
    muscleGroup: 'Upper Back & Shoulders',
    instructions: 'Lying on your side, rotate top arm slowly open while keeping knees stacked.',
    defaultSets: 2,
    defaultReps: 8,
    defaultRestSeconds: 30,
  },
  {
    id: 'ex-dead-bug',
    name: 'Controlled Dead Bug',
    category: 'balance',
    muscleGroup: 'Deep Core',
    instructions: 'Extend opposite arm and leg slowly while keeping lower back gently grounded.',
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSeconds: 45,
  },
  {
    id: 'ex-brisk-walk',
    name: 'Brisk Outdoor Walk',
    category: 'cardio',
    muscleGroup: 'Full Body / Aerobic',
    instructions: 'Maintain a conversational pace that elevates breathing comfortably without strain.',
    defaultSets: 1,
    defaultReps: 20,
    defaultRestSeconds: 0,
  },
  {
    id: 'ex-calf-ankle',
    name: 'Ankle & Hip Flow',
    category: 'mobility',
    muscleGroup: 'Lower Body Mobility',
    instructions: 'Alternate gentle knee-over-toe rocks and lunging hip flexor stretches.',
    defaultSets: 2,
    defaultReps: 10,
    defaultRestSeconds: 30,
  },
];

export const DEFAULT_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'tpl-foundational-strength',
    name: 'Foundational Full-Body Circuit',
    description: 'A balanced 25-minute routine focused on joint-friendly strength and control.',
    category: 'Strength',
    estimatedMinutes: 25,
    exercises: [
      { exerciseId: 'ex-bodyweight-squat', name: 'Bodyweight Squat', sets: 3, reps: 12, restSeconds: 60 },
      { exerciseId: 'ex-pushup', name: 'Incline or Floor Push-Up', sets: 3, reps: 10, restSeconds: 60 },
      { exerciseId: 'ex-glute-bridge', name: 'Glute Bridge', sets: 3, reps: 12, restSeconds: 45 },
      { exerciseId: 'ex-dead-bug', name: 'Controlled Dead Bug', sets: 3, reps: 10, restSeconds: 45 },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-desk-mobility',
    name: 'Midday Desk Reset & Mobility',
    description: 'Gentle 12-minute recovery session to unwind stiff shoulders and hips.',
    category: 'Mobility & Recovery',
    estimatedMinutes: 12,
    exercises: [
      { exerciseId: 'ex-thoracic-open', name: 'Thoracic Open-Book Stretch', sets: 2, reps: 8, restSeconds: 30 },
      { exerciseId: 'ex-calf-ankle', name: 'Ankle & Hip Flow', sets: 2, reps: 10, restSeconds: 30 },
      { exerciseId: 'ex-glute-bridge', name: 'Glute Bridge', sets: 2, reps: 10, restSeconds: 30 },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export function createDefaultProfile(): UserProfile {
  const now = new Date().toISOString();
  return {
    id: 'primary',
    displayName: 'Explorer',
    bio: 'Building calm consistency one day at a time.',
    focusAreas: ['Deep Focus', 'Daily Consistency', 'Clear Communication'],
    onboardingCompleted: false,
    xp: 0,
    streakShields: 2,
    equippedBadgeId: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultPreferences(): UserPreferences {
  return {
    id: 'primary',
    theme: 'dark',
    accent: 'pine',
    timeZone: getDefaultTimezone(),
    selectedModel: APP_CONFIG.ai.defaultModel,
    coachingTone: 'direct',
    aiPrivacy: {
      includeGoals: true,
      includeHabits: true,
      includeTasks: true,
      includeReflections: true,
      includeWorkouts: true,
      includeNutrition: false,
    },
    notifications: {
      enabled: false,
      habits: true,
      tasks: true,
      focus: true,
      reflections: true,
      weeklyReviews: true,
      challenges: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:30',
    },
    dashboardOrder: ['priorities', 'habits', 'goals', 'focus', 'coach', 'weekly', 'achievements'],
    navigationMode: 'hud',
    hudIntensity: 'standard',
    hiddenWidgets: [],
    developerAdPreview: false,
    usingSampleData: false,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultFocusSettings(): FocusSettings {
  return {
    id: 'primary',
    distractingSites: ['social-feed.example', 'short-video.example', 'news-scroll.example'],
    dailyGoalMinutes: 90,
    preferredSessionMinutes: 25,
    breakMinutes: 5,
    focusRoutineSteps: [
      'Silence phone notifications and place out of arm reach',
      'Close unrelated browser tabs',
      'Write down one specific deliverable for this block',
    ],
    usageBoundaryNote: 'Check messages intentionally after completing a morning focus block.',
  };
}

export function createDefaultChallenges(todayKey: string = toDateKey()): Challenge[] {
  return [
    {
      id: 'ch-daily-focus',
      title: 'One Undistracted Block',
      description: 'Complete one focused work session of at least 25 minutes today.',
      scope: 'daily',
      category: 'Focus',
      targetCount: 1,
      currentCount: 0,
      xpReward: 45,
      completed: false,
      startDate: todayKey,
    },
    {
      id: 'ch-weekly-movement',
      title: 'Three Sustainable Movement Sessions',
      description: 'Log 3 walks, stretches, or workouts this week with proper rest days in between.',
      scope: 'weekly',
      category: 'Movement',
      targetCount: 3,
      currentCount: 0,
      xpReward: 95,
      completed: false,
      startDate: todayKey,
      endDate: addDays(todayKey, 7),
    },
    {
      id: 'ch-personal-reflect',
      title: 'Five Evenings of Reflection',
      description: 'Write a short 3-sentence reflection on five different days to spot real energy patterns.',
      scope: 'personal',
      category: 'Reflection',
      targetCount: 5,
      currentCount: 0,
      xpReward: 110,
      completed: false,
      startDate: todayKey,
    },
  ];
}

export const meridianDb = new MeridianDatabase();

// Cross-tab lifecycle safety: never hold a stale connection that blocks an
// upgrade or a competing writer. UI listeners surface the condition to users.
meridianDb.on('blocked', () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MERIDIAN_DB_BLOCKED_EVENT));
  }
});

meridianDb.on('versionchange', () => {
  // Close immediately so another tab can complete its schema upgrade.
  meridianDb.close();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MERIDIAN_DB_VERSIONCHANGE_EVENT));
  }
});
