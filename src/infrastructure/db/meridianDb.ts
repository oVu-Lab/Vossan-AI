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
import { APP_CONFIG } from '../../config/appConfig';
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

export function buildSampleStarterData(todayKey: string = toDateKey()) {
  const now = new Date().toISOString();
  const h1: Habit = {
    id: 'hab-morning-read',
    name: 'Read 15 Pages',
    description: 'Non-fiction or craft reading before checking email.',
    category: 'Learning',
    icon: 'book-open',
    color: '#0F766E',
    frequencyType: 'daily',
    selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
    weeklyTarget: 7,
    targetValue: 15,
    unit: 'pages',
    startDate: addDays(todayKey, -21),
    notes: 'Keep book beside morning coffee.',
    archived: false,
    paused: false,
    createdAt: now,
    updatedAt: now,
  };
  const h2: Habit = {
    id: 'hab-outdoor-walk',
    name: 'Midday Sunlight Walk',
    description: '20 minutes outdoors without headphones to reset attention.',
    category: 'Movement',
    icon: 'footprints',
    color: '#B45309',
    frequencyType: 'weekdays',
    selectedWeekdays: [1, 2, 3, 4, 5],
    weeklyTarget: 5,
    targetValue: 20,
    unit: 'minutes',
    startDate: addDays(todayKey, -21),
    notes: 'Great after lunch.',
    archived: false,
    paused: false,
    createdAt: now,
    updatedAt: now,
  };
  const h3: Habit = {
    id: 'hab-evening-shutdown',
    name: 'Evening Desk Shutdown',
    description: 'Close tabs and write tomorrow’s top 3 priorities.',
    category: 'Planning',
    icon: 'sunset',
    color: '#1D4ED8',
    frequencyType: 'weekly_target',
    selectedWeekdays: [1, 2, 3, 4, 5],
    weeklyTarget: 4,
    targetValue: 1,
    unit: 'routine',
    startDate: addDays(todayKey, -18),
    notes: 'Helps prevent late-night carry-over stress.',
    archived: false,
    paused: false,
    createdAt: now,
    updatedAt: now,
  };

  const habitLogs: HabitLog[] = [];
  for (let i = 1; i <= 14; i += 1) {
    const d = addDays(todayKey, -i);
    if (i % 5 !== 0) {
      habitLogs.push({
        id: `log-h1-${d}`,
        habitId: h1.id,
        date: d,
        value: 15,
        completed: true,
        updatedAt: now,
      });
    }
    if (i % 3 !== 0) {
      habitLogs.push({
        id: `log-h2-${d}`,
        habitId: h2.id,
        date: d,
        value: 20,
        completed: true,
        updatedAt: now,
      });
    }
    if (i % 2 === 0) {
      habitLogs.push({
        id: `log-h3-${d}`,
        habitId: h3.id,
        date: d,
        value: 1,
        completed: true,
        updatedAt: now,
      });
    }
  }

  const g1: Goal = {
    id: 'goal-public-speaking',
    title: 'Deliver a Confident 10-Minute Talk',
    description: 'Prepare, rehearse, and deliver a clear technical or personal topic without rushing.',
    category: 'Social confidence',
    horizon: 'medium',
    targetDate: addDays(todayKey, 45),
    status: 'active',
    priority: 'high',
    linkedHabitIds: [h1.id],
    notes: 'Focus on structured openings and deliberate pauses.',
    reflections: [
      {
        id: 'gr-1',
        date: addDays(todayKey, -4),
        text: 'Outlined the three core ideas; cutting extra slides made the narrative sharper.',
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  const g2: Goal = {
    id: 'goal-sustainable-energy',
    title: 'Build a Sustainable Weekly Movement Rhythm',
    description: 'Average 3 movement or strength sessions per week with dedicated recovery days.',
    category: 'Fitness and general activity',
    horizon: 'short',
    targetDate: addDays(todayKey, 28),
    status: 'active',
    priority: 'medium',
    linkedHabitIds: [h2.id],
    notes: 'Prioritize consistency over intensity.',
    reflections: [],
    createdAt: now,
    updatedAt: now,
  };

  const milestones: GoalMilestone[] = [
    { id: 'ms-1', goalId: g1.id, title: 'Draft 3-part narrative outline', completed: true, order: 0 },
    { id: 'ms-2', goalId: g1.id, title: 'Run two timed Q&A rehearsals in Social Practice', completed: false, dueDate: addDays(todayKey, 14), order: 1 },
    { id: 'ms-3', goalId: g1.id, title: 'Record a full 10-minute dry run', completed: false, dueDate: addDays(todayKey, 30), order: 2 },
    { id: 'ms-4', goalId: g2.id, title: 'Complete 4 mobility or strength sessions', completed: true, order: 0 },
    { id: 'ms-5', goalId: g2.id, title: 'Maintain 3 sessions/week for 3 consecutive weeks', completed: false, dueDate: addDays(todayKey, 21), order: 1 },
  ];

  const tasks: Task[] = [
    {
      id: 'task-1',
      title: 'Refine talk opening hook and key takeaway',
      notes: 'Keep introduction under 90 seconds.',
      date: todayKey,
      block: 'morning',
      priority: 'high',
      category: 'Communication',
      estimatedMinutes: 45,
      recurrence: 'none',
      completed: false,
      goalId: g1.id,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'task-2',
      title: 'Review weekly calendar and clear low-value meetings',
      notes: 'Protect at least two 60-minute deep focus windows.',
      date: todayKey,
      block: 'morning',
      priority: 'medium',
      category: 'Planning',
      estimatedMinutes: 20,
      recurrence: 'weekly',
      completed: true,
      completedAt: now,
      order: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'task-3',
      title: 'Take a 20-minute screen-free walk after lunch',
      notes: 'Notice posture and breathing cadence.',
      date: todayKey,
      block: 'afternoon',
      priority: 'medium',
      category: 'Movement',
      estimatedMinutes: 20,
      recurrence: 'weekdays',
      completed: false,
      goalId: g2.id,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'task-4',
      title: 'Write 3-line evening reflection and set tomorrow priorities',
      notes: 'Capture one concrete win.',
      date: todayKey,
      block: 'evening',
      priority: 'low',
      category: 'Reflection',
      estimatedMinutes: 15,
      recurrence: 'daily',
      completed: false,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const focusSessions: FocusSession[] = [
    {
      id: 'fs-1',
      date: addDays(todayKey, -2),
      startedAt: now,
      durationMinutes: 45,
      mode: 'deep',
      intention: 'Draft presentation structure',
      completed: true,
      distractionsCount: 1,
    },
    {
      id: 'fs-2',
      date: addDays(todayKey, -1),
      startedAt: now,
      durationMinutes: 30,
      mode: 'short',
      intention: 'Clear project documentation',
      completed: true,
      distractionsCount: 0,
    },
  ];

  const workoutSessions: WorkoutSession[] = [
    {
      id: 'ws-1',
      templateId: 'tpl-foundational-strength',
      title: 'Foundational Full-Body Circuit',
      activityType: 'workout',
      date: addDays(todayKey, -3),
      durationMinutes: 28,
      exercises: [
        {
          exerciseId: 'ex-bodyweight-squat',
          name: 'Bodyweight Squat',
          sets: [
            { setNumber: 1, reps: 12, completed: true },
            { setNumber: 2, reps: 12, completed: true },
            { setNumber: 3, reps: 12, completed: true },
          ],
        },
      ],
      notes: 'Felt steady and well-paced.',
      perceivedEffort: 'moderate',
      createdAt: now,
    },
    {
      id: 'ws-2',
      title: 'Evening Neighborhood Walk',
      activityType: 'walking',
      date: addDays(todayKey, -1),
      durationMinutes: 25,
      exercises: [],
      notes: 'Great way to decompress.',
      perceivedEffort: 'light',
      createdAt: now,
    },
  ];

  const meals: MealEntry[] = [
    {
      id: 'meal-1',
      date: todayKey,
      time: '08:15',
      category: 'breakfast',
      name: 'Oats with berries, walnuts, and Greek yogurt',
      description: 'Warm rolled oats topped with fresh blueberries and toasted walnuts.',
      ingredients: ['rolled oats', 'blueberries', 'walnuts', 'Greek yogurt'],
      nutritionSummary: 'Balanced mix of complex carbohydrates, fiber, protein, and unsaturated fats.',
      notes: 'Sustained focus through the morning.',
      createdAt: now,
    },
  ];

  const reflections: Reflection[] = [
    {
      id: 'ref-1',
      date: addDays(todayKey, -1),
      prompt: 'What created the clearest momentum today?',
      content: 'Starting the first 45 minutes with tabs closed made the entire afternoon feel lighter.',
      energyLevel: 4,
      gratitudeOrWin: 'Finished the presentation outline ahead of schedule.',
      createdAt: now,
    },
  ];

  const calendarEvents: CalendarEvent[] = [
    {
      id: 'evt-1',
      title: 'Deep Focus Block — Talk Prep',
      date: todayKey,
      startTime: '09:30',
      endTime: '10:30',
      category: 'Focus',
      notes: 'Keep notifications muted.',
      createdAt: now,
    },
    {
      id: 'evt-2',
      title: 'Weekly Progress Check-in',
      date: addDays(todayKey, 2),
      startTime: '17:00',
      endTime: '17:30',
      category: 'Review',
      notes: 'Generate Weekly Report in Meridian.',
      createdAt: now,
    },
  ];

  return {
    habits: [h1, h2, h3],
    habitLogs,
    goals: [g1, g2],
    milestones,
    tasks,
    focusSessions,
    workoutSessions,
    meals,
    reflections,
    calendarEvents,
    challenges: createDefaultChallenges(todayKey),
  };
}

export const meridianDb = new MeridianDatabase();
