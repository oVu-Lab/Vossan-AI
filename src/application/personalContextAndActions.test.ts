import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AIService } from './aiService';
import { CoachActionService } from './coachActionService';
import { LocalAIRoutingService } from './localRoutingService';
import { PersonalContextEngine } from './personalContextEngine';
import type {
  AppDataSnapshot,
  CalibrationApplyResult,
  CalibrationWorkspaceBundle,
  MeridianRepository,
} from './ports';
import {
  AIError,
  type AICoachClassificationRequest,
  type AICoachClassificationResult,
  type AIConfigSnapshot,
  type AIProvider,
  type AIRequest,
  type AIResponse,
  type AIStreamRequest,
} from '../domain/aiContracts';
import { CALIBRATION_PROMPT_VERSION } from '../domain/calibrationPrompt';
import type { CalibrationResult } from '../domain/calibrationSchemas';
import {
  COACH_ACTION_REGISTRY,
  COACH_ACTION_SCHEMA_VERSION,
  parseCoachActionEnvelopeStrict,
} from '../domain/coachActionSchemas';
import type {
  AIConversation,
  AIMessage,
  CalibrationSessionState,
  CoachActionProposalRecord,
  DailyAffirmation,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  MealEntry,
  Reflection,
  Task,
  UserPreferences,
  UserProfile,
  WorkoutSession,
} from '../domain/types';

const TODAY = '2026-11-27';

function createDefaultConfig(): AIConfigSnapshot {
  return {
    provider: 'gemini',
    gemini: {
      hasUserKey: false,
      hasServerDefaultKey: true,
      configured: true,
    },
    custom: {
      baseUrl: '',
      hasApiKey: false,
      selectedModel: '',
      discoveredModels: [],
      configured: false,
    },
  };
}

class MockAIProvider implements AIProvider {
  public generateCalls: AIRequest[] = [];
  public classifyCalls: AICoachClassificationRequest[] = [];
  private readonly generateQueue: Array<string | Error>;
  private readonly classificationResult: AICoachClassificationResult;

  constructor(
    generateQueue: Array<string | Error>,
    classificationResult?: Partial<AICoachClassificationResult>,
  ) {
    this.generateQueue = [...generateQueue];
    this.classificationResult = {
      modelId: 'decision-1-mock',
      latencyMs: 12,
      intent: { category: 'personal_development', confidence: 0.9, probabilities: { personal_development: 0.9 } },
      complexity: { level: 'standard', score: 0.5, confidence: 0.9, probabilities: { standard: 0.9 } },
      responseRequirement: { style: 'structured_explanation', confidence: 0.9, probabilities: { structured_explanation: 0.9 } },
      modelCapability: { tier: 'flash_preferred', confidence: 0.9, probabilities: { flash_preferred: 0.9 } },
      contextRequirements: {
        needsHistory: { value: true, probability: 0.85, confidence: 0.85 },
        needsGoalsAndHabits: { value: true, probability: 0.9, confidence: 0.9 },
        needsMeridianRecords: { value: true, probability: 0.85, confidence: 0.85 },
        needsAdditionalRetrieval: { value: false, probability: 0.2, confidence: 0.8 },
      },
      usage: { estimatedInputTokens: 90, totalOutputTokens: 0 },
      ...classificationResult,
    };
  }

  async getConfig(): Promise<AIConfigSnapshot> {
    return createDefaultConfig();
  }

  async saveConfig(): Promise<AIConfigSnapshot> {
    return createDefaultConfig();
  }

  async clearUserKey(): Promise<AIConfigSnapshot> {
    return createDefaultConfig();
  }

  async fetchCustomModels() {
    return { supported: true, models: [], message: 'ok' };
  }

  async testConnection() {
    return {
      provider: 'gemini' as const,
      configured: true,
      connected: true,
      status: 'connected',
      model: 'gemini-2.5-flash',
      message: 'ok',
    };
  }

  async getQuotaStatus() {
    return {
      provider: 'gemini' as const,
      pacificDateKey: TODAY,
      nextResetPacificIso: '2026-11-28T08:00:00.000Z',
      models: {},
    };
  }

  async classifyCoachTurn(req: AICoachClassificationRequest): Promise<AICoachClassificationResult> {
    this.classifyCalls.push(req);
    return this.classificationResult;
  }

  async generate(req: AIRequest): Promise<AIResponse> {
    this.generateCalls.push(req);
    const next = this.generateQueue.shift();
    if (next instanceof Error) {
      throw next;
    }
    return {
      text: next ?? JSON.stringify({ schemaVersion: '1.0', response: { text: 'OK' }, actions: [] }),
      model: req.selectedModel ?? 'gemini-2.5-flash',
      provider: 'gemini',
    };
  }

  async streamChat(req: AIStreamRequest): Promise<AIResponse> {
    req.onDelta('streamed ok');
    return { text: 'streamed ok', model: req.selectedModel ?? 'gemini-2.5-flash', provider: 'gemini' };
  }
}

function createSampleCalibrationDraft(): CalibrationResult {
  return {
    schemaVersion: '1.0',
    calibrationComplete: true,
    summary: 'Calm morning focus and consistent daily walking.',
    profile: {
      displayName: 'Maya',
      coachingTone: 'analytical',
      primaryFocusAreas: ['Deep Work', 'Reading'],
      availableTimePerDayMinutes: 75,
      bio: 'Designing sustainable focus blocks.',
    },
    goals: [
      {
        tempId: 'goal_1',
        title: 'Ship Meridian Architecture Guide',
        description: 'Write and review complete documentation.',
        category: 'Career',
        horizon: 'short',
        priority: 'high',
        targetDate: '2026-12-20',
        milestones: [{ title: 'Finish outline', dueDate: '2026-12-02' }],
      },
    ],
    habits: [
      {
        title: 'Morning Walk',
        description: '20 minutes outside before screens.',
        category: 'Health',
        frequencyType: 'daily',
        selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
        weeklyTarget: 7,
        targetValue: 20,
        unit: 'minutes',
        preferredTime: '07:30',
      },
    ],
    initialPlans: [
      {
        title: 'Draft architecture overview',
        description: 'Focus without notifications.',
        block: 'morning',
        priority: 'high',
        category: 'Career',
        estimatedMinutes: 45,
        recurrence: 'none',
        relatedGoalTempId: 'goal_1',
      },
    ],
    focusSettings: {
      preferredSessionMinutes: 30,
      breakMinutes: 5,
      dailyGoalMinutes: 90,
      distractingSites: ['social-feed.example'],
      focusRoutineSteps: ['Silence phone'],
    },
    enabledModules: ['focus', 'analytics', 'workouts'],
    recommendations: ['Protect morning deep work blocks'],
  };
}

function createRichSnapshot(overrides?: Partial<AppDataSnapshot>): AppDataSnapshot {
  const now = '2026-11-27T09:00:00.000Z';
  const calDraft = createSampleCalibrationDraft();

  const profile: UserProfile = {
    id: 'primary',
    displayName: 'Maya',
    bio: 'Designing sustainable focus blocks.',
    focusAreas: ['Deep Work', 'Reading'],
    onboardingCompleted: true,
    equippedBadgeId: null,
    xp: 420,
    streakShields: 2,
    createdAt: now,
    updatedAt: now,
  };

  const preferences: UserPreferences = {
    id: 'primary',
    theme: 'dark',
    accent: 'pine',
    selectedModel: 'auto',
    coachingTone: 'analytical',
    enabledModules: ['focus', 'analytics', 'workouts'],
    executedCoachActionIds: [],
    aiPrivacy: {
      includeHabits: true,
      includeGoals: true,
      includeTasks: true,
      includeReflections: true,
      includeWorkouts: true,
      includeNutrition: true,
    },
    aiDisclosures: {},
    notifications: {
      enabled: false,
      habits: false,
      tasks: false,
      focus: false,
      reflections: false,
      weeklyReviews: false,
      challenges: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    },
    dashboardOrder: ['priorities', 'habits', 'goals', 'focus', 'coach'],
    hiddenWidgets: [],
    developerAdPreview: false,
    usingSampleData: false,
    updatedAt: now,
  };

  const goals: Goal[] = [
    {
      id: 'goal-1',
      title: 'Ship Meridian Architecture Guide',
      description: 'Write and review complete documentation.',
      category: 'Career',
      horizon: 'short',
      priority: 'high',
      status: 'active',
      targetDate: '2026-12-20',
      notes: 'Focus on clarity.',
      linkedHabitIds: [],
      reflections: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'goal-unrelated',
      title: 'Learn Conversational Japanese',
      description: 'Steady evening practice.',
      category: 'Learning',
      horizon: 'long',
      priority: 'low',
      status: 'active',
      targetDate: '2027-06-01',
      notes: 'Keep untouched during unrelated operations.',
      linkedHabitIds: [],
      reflections: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const milestones: GoalMilestone[] = [
    {
      id: 'ms-1',
      goalId: 'goal-1',
      title: 'Finish outline',
      dueDate: '2026-12-02',
      completed: false,
      order: 0,
    },
    {
      id: 'ms-unrelated',
      goalId: 'goal-unrelated',
      title: 'Master Hiragana',
      dueDate: '2027-01-15',
      completed: false,
      order: 0,
    },
  ];

  const habits: Habit[] = [
    {
      id: 'hab-1',
      name: 'Morning Walk',
      description: '20 minutes outside before screens.',
      category: 'Health',
      frequencyType: 'daily',
      selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTarget: 7,
      targetValue: 20,
      unit: 'minutes',
      reminderTime: '07:30',
      notes: '',
      color: '#2F6F5E',
      icon: 'sparkles',
      archived: false,
      paused: false,
      startDate: '2026-11-01',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'hab-unrelated',
      name: 'Evening Stretch',
      description: '10 minutes mobility.',
      category: 'Movement',
      frequencyType: 'weekdays',
      selectedWeekdays: [1, 2, 3, 4, 5],
      weeklyTarget: 5,
      targetValue: 10,
      unit: 'minutes',
      notes: '',
      color: '#3A7D6B',
      icon: 'activity',
      archived: false,
      paused: false,
      startDate: '2026-11-01',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const habitLogs: HabitLog[] = [
    {
      id: 'hlog-1',
      habitId: 'hab-1',
      date: TODAY,
      value: 20,
      completed: true,
      updatedAt: now,
    },
  ];

  const tasks: Task[] = [
    {
      id: 'task-1',
      title: 'Draft architecture overview',
      notes: 'Focus without notifications.',
      date: TODAY,
      block: 'morning',
      priority: 'high',
      category: 'Career',
      estimatedMinutes: 45,
      recurrence: 'none',
      goalId: 'goal-1',
      completed: false,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'task-old-1',
      title: 'Completed last week sprint notes',
      notes: '',
      date: '2026-11-18',
      block: 'afternoon',
      priority: 'low',
      category: 'Career',
      estimatedMinutes: 20,
      recurrence: 'none',
      completed: true,
      completedAt: '2026-11-18T15:00:00.000Z',
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const workoutSessions: WorkoutSession[] = Array.from({ length: 7 }, (_, i) => ({
    id: `wo-${i + 1}`,
    title: `Strength Session ${i + 1}`,
    activityType: 'workout',
    date: `2026-11-${String(20 + i).padStart(2, '0')}`,
    durationMinutes: 40,
    perceivedEffort: 'moderate',
    exercises: [],
    notes: '',
    createdAt: now,
  }));

  const meals: MealEntry[] = Array.from({ length: 6 }, (_, i) => ({
    id: `meal-${i + 1}`,
    date: `2026-11-${String(21 + i).padStart(2, '0')}`,
    time: '12:30',
    category: 'lunch',
    name: `Balanced Bowl ${i + 1}`,
    description: 'Vegetables, grains, and protein.',
    ingredients: ['greens', 'rice', 'tofu'],
    nutritionSummary: 'Balanced lunch.',
    notes: '',
    createdAt: now,
  }));

  const reflections: Reflection[] = [
    {
      id: 'ref-1',
      date: TODAY,
      prompt: 'What helped your focus today?',
      content: 'Protecting the first 45 minutes before checking messages kept my energy steady.',
      gratitudeOrWin: 'Finished the first section without checking messages.',
      energyLevel: 4,
      createdAt: now,
    },
  ];

  const focusSettings: FocusSettings = {
    id: 'primary',
    preferredSessionMinutes: 30,
    breakMinutes: 5,
    dailyGoalMinutes: 90,
    distractingSites: ['social-feed.example'],
    focusRoutineSteps: ['Silence phone'],
    usageBoundaryNote: 'Keep phone out of reach until noon.',
  };

  const conversations: AIConversation[] = [
    {
      id: 'conv-prev',
      title: 'Morning Energy Check-In',
      createdAt: '2026-11-24T08:00:00.000Z',
      updatedAt: '2026-11-24T08:15:00.000Z',
    },
  ];

  const messages: AIMessage[] = [
    {
      id: 'msg-prev-1',
      conversationId: 'conv-prev',
      role: 'user',
      content: 'How can I protect my morning focus block?',
      createdAt: '2026-11-24T08:00:00.000Z',
    },
  ];

  const calibrationSession: CalibrationSessionState = {
    id: 'primary',
    stage: 'complete',
    promptVersion: CALIBRATION_PROMPT_VERSION,
    displayName: 'Maya',
    coachingTone: 'analytical',
    currentTopicId: 'summary',
    completedTopics: ['identity', 'goals', 'habits', 'focus'],
    skippedTopics: ['nutrition'],
    confirmedFacts: [
      'User prefers morning deep work between 07:30 and 10:00.',
      'User avoids evening notifications after 20:00.',
    ],
    messages: [],
    readyForReview: true,
    draftResultJson: JSON.stringify(calDraft),
    initializationId: 'cal-init-1',
    initializationStatus: 'completed',
    lastError: null,
    pausedAt: null,
    completedAt: now,
    updatedAt: now,
  };

  return {
    profile,
    preferences,
    habits,
    habitLogs,
    goals,
    milestones,
    tasks,
    calendarEvents: [],
    exercises: [],
    workoutTemplates: [],
    workoutSessions,
    meals,
    focusSessions: [
      {
        id: 'fs-1',
        date: TODAY,
        mode: 'deep',
        durationMinutes: 45,
        intention: 'Draft architecture overview',
        distractionsCount: 0,
        completed: true,
        startedAt: now,
      },
    ],
    distractions: [],
    focusSettings,
    reflections,
    conversations,
    messages,
    socialSessions: [],
    wellnessEntries: [],
    outfitEntries: [],
    breathingSessions: [],
    challenges: [
      {
        id: 'ch-1',
        title: '7-Day Focus Streak',
        description: 'Log one deep work session daily.',
        scope: 'weekly',
        category: 'Focus',
        targetCount: 7,
        currentCount: 4,
        xpReward: 100,
        startDate: TODAY,
        completed: false,
      },
    ],
    userAchievements: [{ id: 'ach-1', unlockedAt: now }],
    progressSnapshots: [],
    calibrationSession,
    dailyAffirmation: null,
    ...overrides,
  };
}

class InMemoryRepository implements MeridianRepository {
  public snapshot: AppDataSnapshot;
  public failOnMethod?: keyof MeridianRepository;
  public writeLog: string[] = [];

  constructor(initial?: Partial<AppDataSnapshot>) {
    this.snapshot = createRichSnapshot(initial);
  }

  private checkFail(method: keyof MeridianRepository) {
    this.writeLog.push(method);
    if (this.failOnMethod === method) {
      throw new Error(`Simulated IndexedDB write failure in ${method}`);
    }
  }

  async initialize(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }

  async loadAll(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }

  async saveProfile(profile: UserProfile): Promise<void> {
    this.checkFail('saveProfile');
    this.snapshot.profile = structuredClone(profile);
  }

  async savePreferences(prefs: UserPreferences): Promise<void> {
    this.checkFail('savePreferences');
    this.snapshot.preferences = structuredClone(prefs);
  }

  async upsertHabit(habit: Habit): Promise<void> {
    this.checkFail('upsertHabit');
    this.snapshot.habits = [...this.snapshot.habits.filter((h) => h.id !== habit.id), structuredClone(habit)];
  }

  async deleteHabit(habitId: string): Promise<void> {
    this.checkFail('deleteHabit');
    this.snapshot.habits = this.snapshot.habits.filter((h) => h.id !== habitId);
  }

  async upsertHabitLog(log: HabitLog): Promise<void> {
    this.snapshot.habitLogs = [...this.snapshot.habitLogs.filter((l) => l.id !== log.id), structuredClone(log)];
  }

  async deleteHabitLog(logId: string): Promise<void> {
    this.snapshot.habitLogs = this.snapshot.habitLogs.filter((l) => l.id !== logId);
  }

  async upsertGoal(goal: Goal): Promise<void> {
    this.checkFail('upsertGoal');
    this.snapshot.goals = [...this.snapshot.goals.filter((g) => g.id !== goal.id), structuredClone(goal)];
  }

  async deleteGoal(goalId: string): Promise<void> {
    this.checkFail('deleteGoal');
    this.snapshot.goals = this.snapshot.goals.filter((g) => g.id !== goalId);
    this.snapshot.milestones = this.snapshot.milestones.filter((m) => m.goalId !== goalId);
  }

  async upsertMilestone(milestone: GoalMilestone): Promise<void> {
    this.checkFail('upsertMilestone');
    this.snapshot.milestones = [
      ...this.snapshot.milestones.filter((m) => m.id !== milestone.id),
      structuredClone(milestone),
    ];
  }

  async deleteMilestone(milestoneId: string): Promise<void> {
    this.snapshot.milestones = this.snapshot.milestones.filter((m) => m.id !== milestoneId);
  }

  async upsertTask(task: Task): Promise<void> {
    this.checkFail('upsertTask');
    this.snapshot.tasks = [...this.snapshot.tasks.filter((t) => t.id !== task.id), structuredClone(task)];
  }

  async bulkUpsertTasks(tasks: Task[]): Promise<void> {
    for (const t of tasks) await this.upsertTask(t);
  }

  async deleteTask(taskId: string): Promise<void> {
    this.snapshot.tasks = this.snapshot.tasks.filter((t) => t.id !== taskId);
  }

  async upsertCalendarEvent(): Promise<void> {}
  async deleteCalendarEvent(): Promise<void> {}
  async upsertExercise(): Promise<void> {}
  async upsertWorkoutTemplate(): Promise<void> {}
  async deleteWorkoutTemplate(): Promise<void> {}
  async upsertWorkoutSession(): Promise<void> {}
  async deleteWorkoutSession(): Promise<void> {}
  async upsertMeal(): Promise<void> {}
  async deleteMeal(): Promise<void> {}
  async upsertFocusSession(): Promise<void> {}
  async upsertDistraction(): Promise<void> {}

  async saveFocusSettings(settings: FocusSettings): Promise<void> {
    this.checkFail('saveFocusSettings');
    this.snapshot.focusSettings = structuredClone(settings);
  }

  async upsertReflection(): Promise<void> {}
  async deleteReflection(): Promise<void> {}
  async upsertConversation(): Promise<void> {}
  async deleteConversation(): Promise<void> {}
  async upsertMessage(msg: AIMessage): Promise<void> {
    this.snapshot.messages = [...this.snapshot.messages.filter((m) => m.id !== msg.id), structuredClone(msg)];
  }
  async clearAllAIHistory(): Promise<void> {}
  async upsertSocialSession(): Promise<void> {}
  async deleteSocialSession(): Promise<void> {}
  async upsertWellnessEntry(): Promise<void> {}
  async deleteWellnessEntry(): Promise<void> {}
  async upsertOutfitEntry(): Promise<void> {}
  async deleteOutfitEntry(): Promise<void> {}
  async upsertBreathingSession(): Promise<void> {}
  async upsertChallenge(): Promise<void> {}
  async deleteChallenge(): Promise<void> {}
  async unlockAchievements(): Promise<void> {}
  async upsertProgressSnapshot(): Promise<void> {}
  async getCalibrationSession(): Promise<CalibrationSessionState | null> {
    return this.snapshot.calibrationSession ?? null;
  }
  async saveCalibrationSession(session: CalibrationSessionState): Promise<void> {
    this.snapshot.calibrationSession = structuredClone(session);
  }
  async clearCalibrationSession(): Promise<void> {
    this.snapshot.calibrationSession = null;
  }
  async applyCalibrationWorkspace(_bundle: CalibrationWorkspaceBundle): Promise<CalibrationApplyResult> {
    return { applied: true, alreadyApplied: false, snapshot: structuredClone(this.snapshot) };
  }
  async getDailyAffirmation(): Promise<DailyAffirmation | null> {
    return null;
  }
  async saveDailyAffirmation(): Promise<void> {}
  async seedStarterSampleData(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async replaceAllData(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async resetAllData(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
}

function createCoachHarness(
  providerResponses: Array<string | Error>,
  repoOverrides?: Partial<AppDataSnapshot>,
  classificationOverrides?: Partial<AICoachClassificationResult>,
) {
  const repo = new InMemoryRepository(repoOverrides);
  const provider = new MockAIProvider(providerResponses, classificationOverrides);
  const router = new LocalAIRoutingService();
  const aiService = new AIService(provider, router);
  const contextEngine = new PersonalContextEngine(repo);
  const actionService = new CoachActionService(repo, aiService, contextEngine, {
    now: () => Date.parse('2026-11-27T12:00:00.000Z'),
  });
  return { repo, provider, aiService, contextEngine, actionService };
}

describe('Personal Context Engine', () => {
  it('1. reuses Calibration profile, confirmed facts, accepted recommendations, skipped topics, and versions with explicit epistemic labels', async () => {
    const repo = new InMemoryRepository();
    const engine = new PersonalContextEngine(repo);

    const selection = await engine.buildContext({
      userMessage: 'Show me my progress trends and analytics for this month.',
      todayKey: TODAY,
    });

    assert.equal(selection.calibrationReference.available, true);
    assert.equal(selection.calibrationReference.promptVersion, CALIBRATION_PROMPT_VERSION);
    assert.equal(selection.calibrationReference.schemaVersion, '1.0');
    assert.equal(selection.calibrationReference.confirmedFactCount, 2);
    assert.deepEqual(selection.calibrationReference.skippedTopics, ['nutrition']);

    assert.match(selection.contextBlock, /\[CONFIRMED\]/);
    assert.match(selection.contextBlock, /morning deep work between 07:30 and 10:00/i);
    assert.match(selection.contextBlock, /\[ACCEPTED_AI_RECOMMENDATION\]/);
    assert.match(selection.contextBlock, /\[UNKNOWN\] Skipped calibration topics.*nutrition/i);
    assert.match(selection.contextBlock, /\[INFERRED\]/);
    assert.equal(selection.summary.calibrationReused, true);
  });

  it('2. selects only relevant context categories, summarizes older history, respects privacy toggles, and never dumps the entire database', async () => {
    const repo = new InMemoryRepository();
    repo.snapshot.preferences.aiPrivacy.includeNutrition = false;
    const engine = new PersonalContextEngine(repo);

    // Narrow workout + nutrition question: workouts should be included (and older workouts summarized),
    // nutrition must be blocked by privacy, and unrelated challenges/prior threads should not be sent.
    const selection = await engine.buildContext({
      userMessage: 'How did my recent gym workouts and meals look?',
      todayKey: TODAY,
    });

    assert.ok(selection.selectedCategories.includes('profile_preferences'));
    assert.ok(selection.selectedCategories.includes('calibration'));
    assert.ok(selection.selectedCategories.includes('workouts'));
    assert.ok(selection.omittedCategories.includes('nutrition'));
    assert.ok(!selection.selectedCategories.includes('challenges_achievements'));
    assert.match(selection.contextBlock, /Older workout summary: 3 prior sessions/i);
    assert.doesNotMatch(selection.contextBlock, /Balanced Bowl/);
  });

  it('3. strictly enforces configurable token budgets by summarizing and omitting lower-priority sections', async () => {
    const repo = new InMemoryRepository();
    const engine = new PersonalContextEngine(repo);

    const tightBudget = 190;
    const selection = await engine.buildContext({
      userMessage: 'Give me a full overview of my goals, habits, plans, workouts, reflections, challenges, focus, and analytics.',
      todayKey: TODAY,
      budget: { maxContextTokens: tightBudget },
    });

    assert.equal(selection.tokenBudget, tightBudget);
    assert.ok(
      selection.estimatedTokens <= tightBudget,
      `Expected estimatedTokens (${selection.estimatedTokens}) <= tokenBudget (${tightBudget})`,
    );
    assert.ok(
      selection.omittedCategories.length > 0 || selection.summarizedCategories.length > 0,
      'Tight budget should summarize or omit lower-priority categories',
    );
    assert.ok(selection.selectedCategories.includes('profile_preferences'));
  });
});

describe('Structured Action Schema & Validation (Version 1.0)', () => {
  it('4 & 5. accepts normal conversation (empty actions) and valid structured action envelopes', () => {
    const normal = parseCoachActionEnvelopeStrict(
      JSON.stringify({
        schemaVersion: COACH_ACTION_SCHEMA_VERSION,
        response: { text: 'You completed your morning walk already—great momentum.' },
        actions: [],
      }),
    );
    assert.equal(normal.ok, true);
    assert.equal(normal.data?.actions.length, 0);

    const withAction = parseCoachActionEnvelopeStrict(
      JSON.stringify({
        schemaVersion: COACH_ACTION_SCHEMA_VERSION,
        response: { text: 'I can add a daily reading habit to your workspace.' },
        actions: [
          {
            type: 'create_habit',
            payload: {
              title: 'Read for 20 minutes',
              category: 'Personal Growth',
              frequencyType: 'daily',
              targetValue: 20,
              unit: 'minutes',
            },
            requiresConfirmation: true,
          },
        ],
      }),
    );
    assert.equal(withAction.ok, true);
    assert.equal(withAction.data?.actions.length, 1);
    assert.equal(withAction.data?.actions[0].type, 'create_habit');
    assert.equal(Object.keys(COACH_ACTION_REGISTRY).length, 15);
  });

  it('6, 7 & 8. rejects fenced/invalid JSON, unsupported action types, missing required fields, invalid dates, and extra keys', () => {
    const fenced = parseCoachActionEnvelopeStrict(
      '```json\n{"schemaVersion":"1.0","response":{"text":"Hi"},"actions":[]}\n```',
    );
    assert.equal(fenced.ok, false);

    const unsupportedType = parseCoachActionEnvelopeStrict(
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Dropping table' },
        actions: [{ type: 'drop_database', payload: { table: 'goals' }, requiresConfirmation: true }],
      }),
    );
    assert.equal(unsupportedType.ok, false);

    const missingTitle = parseCoachActionEnvelopeStrict(
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Adding habit' },
        actions: [{ type: 'create_habit', payload: { frequencyType: 'daily' }, requiresConfirmation: true }],
      }),
    );
    assert.equal(missingTitle.ok, false);

    const invalidDate = parseCoachActionEnvelopeStrict(
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Rescheduling' },
        actions: [
          {
            type: 'reschedule_plan',
            payload: { planId: 'task-1', date: '2026-02-30' },
            requiresConfirmation: true,
          },
        ],
      }),
    );
    assert.equal(invalidDate.ok, false);

    const extraArbitraryField = parseCoachActionEnvelopeStrict(
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Updating' },
        actions: [
          {
            type: 'update_focus_settings',
            payload: { preferredSessionMinutes: 40, execSql: 'DELETE FROM goals' },
            requiresConfirmation: true,
          },
        ],
      }),
    );
    assert.equal(extraArbitraryField.ok, false);
  });
});

describe('CoachActionService — End-to-End Turn, Safety, Idempotency & DB Execution', () => {
  it('handles normal conversation without actions and without mutating IndexedDB', async () => {
    const { repo, actionService } = createCoachHarness([
      JSON.stringify({
        schemaVersion: '1.0',
        response: {
          text: 'Your Morning Walk is already checked off today. Focus next on drafting the architecture overview.',
          followUpPrompts: ['Break that task into 2 steps'],
        },
        actions: [],
      }),
    ]);

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-1',
      messageId: 'msg-1',
      userMessage: 'How am I doing today?',
      historyTurns: [],
      todayKey: TODAY,
    });

    assert.equal(reply.proposals.length, 0);
    assert.match(reply.responseText, /Morning Walk/);
    assert.equal(repo.writeLog.length, 0);
  });

  it('performs controlled single correction retry when first output is malformed JSON, and fails safely if second also fails', async () => {
    // Case A: First malformed (markdown fence), second valid -> succeeds with retriedCorrection=true
    const harnessA = createCoachHarness([
      '```json\n{"schemaVersion":"1.0","response":{"text":"Hi"},"actions":[]}\n```',
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Recovered cleanly with valid JSON.' },
        actions: [],
      }),
    ]);

    const recovered = await harnessA.actionService.runCoachTurn({
      conversationId: 'conv-1',
      messageId: 'msg-retry-ok',
      userMessage: 'Check in with me',
      historyTurns: [],
      todayKey: TODAY,
    });
    assert.equal(recovered.retriedCorrection, true);
    assert.equal(recovered.responseText, 'Recovered cleanly with valid JSON.');
    assert.equal(harnessA.provider.generateCalls.length, 2);
    assert.equal(harnessA.repo.writeLog.length, 0);

    // Case B: Both attempts invalid -> throws AIError(INVALID_RESPONSE) with zero DB mutations
    const harnessB = createCoachHarness(['Not JSON at all', '{"broken": true}']);
    await assert.rejects(
      () =>
        harnessB.actionService.runCoachTurn({
          conversationId: 'conv-1',
          messageId: 'msg-retry-fail',
          userMessage: 'Check in with me',
          historyTurns: [],
          todayKey: TODAY,
        }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );
    assert.equal(harnessB.repo.writeLog.length, 0);
  });

  it('9. flags invalid record references and ownership mismatches without touching IndexedDB', async () => {
    const { repo, actionService } = createCoachHarness([
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Proposing updates.' },
        actions: [
          {
            type: 'update_goal',
            payload: { goalId: 'goal-nonexistent', priority: 'low' },
            requiresConfirmation: true,
          },
          {
            type: 'update_milestone',
            payload: { milestoneId: 'ms-1', goalId: 'goal-unrelated', completed: true },
            requiresConfirmation: true,
          },
        ],
      }),
    ]);

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-1',
      messageId: 'msg-bad-refs',
      userMessage: 'Update my missing goal and mismatched milestone',
      historyTurns: [],
      todayKey: TODAY,
    });

    assert.equal(reply.proposals.length, 2);
    assert.equal(reply.proposals[0].status, 'invalid');
    assert.match(reply.proposals[0].validationError ?? '', /does not exist/i);
    assert.equal(reply.proposals[1].status, 'invalid');
    assert.match(reply.proposals[1].validationError ?? '', /does not belong/i);

    // Even if execution is forced directly, reference & ownership checks reject it cleanly
    const exec1 = await actionService.executeConfirmedAction({
      proposal: reply.proposals[0],
      userConfirmed: true,
    });
    assert.equal(exec1.result.status, 'failed');
    assert.equal(exec1.result.errorCode, 'RECORD_NOT_FOUND');

    const execWrongOwner = await actionService.executeConfirmedAction({
      proposal: {
        ...reply.proposals[0],
        type: 'update_focus_settings',
        payload: { preferredSessionMinutes: 40 },
      },
      userConfirmed: true,
      ownerId: 'different-user',
    });
    assert.equal(execWrongOwner.result.status, 'failed');
    assert.equal(execWrongOwner.result.errorCode, 'OWNERSHIP_MISMATCH');
    assert.equal(repo.writeLog.length, 0);
  });

  it('10 & 11. prevents auto-execution, respects user rejection, and enforces idempotency against duplicate execution', async () => {
    const { repo, actionService } = createCoachHarness([
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'I propose adding a daily reading habit.' },
        actions: [
          {
            actionId: 'read_20',
            type: 'create_habit',
            payload: {
              title: 'Read for 20 minutes',
              category: 'Personal Growth',
              frequencyType: 'daily',
              targetValue: 20,
              unit: 'minutes',
            },
            requiresConfirmation: false, // Even if AI says false, Meridian forces confirmation!
          },
        ],
      }),
    ]);

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-1',
      messageId: 'msg-hab-1',
      userMessage: 'Add a daily reading habit for 20 minutes',
      historyTurns: [],
      todayKey: TODAY,
    });

    assert.equal(reply.proposals.length, 1);
    assert.equal(reply.proposals[0].requiresConfirmation, true);
    assert.equal(repo.snapshot.habits.length, 2); // Not auto-executed!

    // Reject without confirmation -> DB untouched
    const unconfirmed = await actionService.executeConfirmedAction({
      proposal: reply.proposals[0],
      userConfirmed: false,
    });
    assert.equal(unconfirmed.result.status, 'rejected');
    assert.equal(unconfirmed.result.errorCode, 'CONFIRMATION_REQUIRED');
    assert.equal(repo.snapshot.habits.length, 2);

    const rejectedRecord = actionService.rejectProposal(reply.proposals[0]);
    assert.equal(rejectedRecord.status, 'rejected');
    assert.equal(repo.snapshot.habits.length, 2);

    // Confirm once -> creates habit & persists idempotency key
    const firstExec = await actionService.executeConfirmedAction(
      { proposal: reply.proposals[0], userConfirmed: true },
      TODAY,
    );
    assert.equal(firstExec.result.status, 'executed');
    assert.equal(repo.snapshot.habits.length, 3);
    assert.ok(repo.snapshot.preferences.executedCoachActionIds?.includes(reply.proposals[0].idempotencyKey));

    // Re-executing same proposal (double click / retry) -> skipped_duplicate, no second habit
    const secondExec = await actionService.executeConfirmedAction(
      { proposal: reply.proposals[0], userConfirmed: true },
      TODAY,
    );
    assert.equal(secondExec.result.status, 'skipped_duplicate');
    assert.equal(secondExec.result.errorCode, 'ALREADY_EXECUTED');
    assert.equal(repo.snapshot.habits.length, 3);
  });

  it('12. requires explicit secondary destructive confirmation for delete_goal and archive_habit while preserving unrelated records', async () => {
    const { repo, actionService } = createCoachHarness([
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'I can delete that goal and archive the walk habit once you confirm.' },
        actions: [
          { type: 'delete_goal', payload: { goalId: 'goal-1', reason: 'No longer relevant' }, requiresConfirmation: true },
          { type: 'archive_habit', payload: { habitId: 'hab-1', archived: true }, requiresConfirmation: true },
        ],
      }),
    ]);

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-1',
      messageId: 'msg-dest',
      userMessage: 'Delete my architecture goal and archive Morning Walk',
      historyTurns: [],
      todayKey: TODAY,
    });

    assert.equal(reply.proposals[0].riskLevel, 'destructive');
    assert.equal(reply.proposals[1].riskLevel, 'destructive');

    // Blocked when destructiveConfirmed is omitted / false
    const blockedGoal = await actionService.executeConfirmedAction({
      proposal: reply.proposals[0],
      userConfirmed: true,
      destructiveConfirmed: false,
    });
    assert.equal(blockedGoal.result.status, 'failed');
    assert.equal(blockedGoal.result.errorCode, 'DESTRUCTIVE_CONFIRMATION_REQUIRED');
    assert.ok(repo.snapshot.goals.some((g) => g.id === 'goal-1'));

    const blockedHabit = await actionService.executeConfirmedAction({
      proposal: reply.proposals[1],
      userConfirmed: true,
    });
    assert.equal(blockedHabit.result.status, 'failed');
    assert.equal(blockedHabit.result.errorCode, 'DESTRUCTIVE_CONFIRMATION_REQUIRED');
    assert.equal(repo.snapshot.habits.find((h) => h.id === 'hab-1')?.archived, false);

    // Succeeds with explicit destructiveConfirmed: true, preserving unrelated records
    const deletedGoal = await actionService.executeConfirmedAction({
      proposal: reply.proposals[0],
      userConfirmed: true,
      destructiveConfirmed: true,
    });
    assert.equal(deletedGoal.result.status, 'executed');
    assert.ok(!repo.snapshot.goals.some((g) => g.id === 'goal-1'));
    assert.ok(repo.snapshot.goals.some((g) => g.id === 'goal-unrelated'));
    assert.ok(repo.snapshot.milestones.some((m) => m.id === 'ms-unrelated'));

    const archivedHabit = await actionService.executeConfirmedAction({
      proposal: reply.proposals[1],
      userConfirmed: true,
      destructiveConfirmed: true,
    });
    assert.equal(archivedHabit.result.status, 'executed');
    assert.equal(repo.snapshot.habits.find((h) => h.id === 'hab-1')?.archived, true);
    assert.equal(repo.snapshot.habits.find((h) => h.id === 'hab-unrelated')?.archived, false);
  });

  it('13. executes confirmed actions accurately across Goals, Milestones, Habits, Plans, Focus, and Profile preferences', async () => {
    const { repo, actionService } = createCoachHarness([
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Batch 1: Goals, milestones, and habits updates.' },
        actions: [
          {
            type: 'create_goal',
            payload: {
              title: 'Run 10K Comfortably',
              category: 'Fitness',
              horizon: 'medium',
              priority: 'medium',
              targetDate: '2027-02-20',
              milestones: [{ title: 'Complete 5K nonstop', dueDate: '2026-12-20' }],
            },
            requiresConfirmation: true,
          },
          {
            type: 'update_goal',
            payload: { goalId: 'goal-1', priority: 'medium', status: 'paused' },
            requiresConfirmation: true,
          },
          {
            type: 'create_milestone',
            payload: { goalId: 'goal-1', title: 'Peer review draft', dueDate: '2026-12-12' },
            requiresConfirmation: true,
          },
          {
            type: 'update_milestone',
            payload: { milestoneId: 'ms-1', completed: true },
            requiresConfirmation: true,
          },
          {
            type: 'update_habit',
            payload: { habitId: 'hab-1', targetValue: 25 },
            requiresConfirmation: true,
          },
          {
            type: 'update_habit_schedule',
            payload: { habitId: 'hab-1', frequencyType: 'weekdays', preferredTime: '07:15' },
            requiresConfirmation: true,
          },
        ],
      }),
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Batch 2: Plans, focus settings, and confirmed preferences.' },
        actions: [
          {
            type: 'create_plan',
            payload: {
              title: 'Review pull requests',
              date: TODAY,
              block: 'afternoon',
              priority: 'medium',
              estimatedMinutes: 30,
              goalId: 'goal-1',
            },
            requiresConfirmation: true,
          },
          {
            type: 'update_plan',
            payload: { planId: 'task-1', estimatedMinutes: 60 },
            requiresConfirmation: true,
          },
          {
            type: 'reschedule_plan',
            payload: { planId: 'task-1', date: '2026-11-28', block: 'afternoon' },
            requiresConfirmation: true,
          },
          {
            type: 'complete_plan_item',
            payload: { planId: 'task-1', completed: true },
            requiresConfirmation: true,
          },
          {
            type: 'update_focus_settings',
            payload: { preferredSessionMinutes: 45, breakMinutes: 10, dailyGoalMinutes: 120 },
            requiresConfirmation: true,
          },
          {
            type: 'update_confirmed_preferences',
            payload: { coachingTone: 'warm', focusAreas: ['Deep Work', 'Running'] },
            requiresConfirmation: true,
          },
        ],
      }),
    ]);

    const reply1 = await actionService.runCoachTurn({
      conversationId: 'conv-full',
      messageId: 'msg-full-1',
      userMessage: 'Apply my goals and habit updates',
      historyTurns: [],
      todayKey: TODAY,
    });
    assert.equal(reply1.proposals.length, 6);
    assert.ok(reply1.proposals.every((p) => p.status === 'pending'));

    const batch1 = await actionService.executeConfirmedBatch(
      reply1.proposals.map((proposal) => ({ proposal, userConfirmed: true })),
      TODAY,
    );
    assert.equal(batch1.succeededCount, 6);
    assert.equal(batch1.failedCount, 0);

    const reply2 = await actionService.runCoachTurn({
      conversationId: 'conv-full',
      messageId: 'msg-full-2',
      userMessage: 'Apply my plans, focus, and preference updates',
      historyTurns: [],
      todayKey: TODAY,
    });
    assert.equal(reply2.proposals.length, 6);
    assert.ok(reply2.proposals.every((p) => p.status === 'pending'));

    const batch2 = await actionService.executeConfirmedBatch(
      reply2.proposals.map((proposal) => ({ proposal, userConfirmed: true })),
      TODAY,
    );
    assert.equal(batch2.succeededCount, 6);
    assert.equal(batch2.failedCount, 0);

    // Verify actual repository mutations across every domain
    assert.ok(repo.snapshot.goals.some((g) => g.title === 'Run 10K Comfortably'));
    assert.equal(repo.snapshot.goals.find((g) => g.id === 'goal-1')?.status, 'paused');
    assert.ok(repo.snapshot.milestones.some((m) => m.title === 'Peer review draft'));
    assert.equal(repo.snapshot.milestones.find((m) => m.id === 'ms-1')?.completed, true);
    assert.equal(repo.snapshot.habits.find((h) => h.id === 'hab-1')?.targetValue, 25);
    assert.equal(repo.snapshot.habits.find((h) => h.id === 'hab-1')?.frequencyType, 'weekdays');
    assert.equal(repo.snapshot.habits.find((h) => h.id === 'hab-1')?.reminderTime, '07:15');
    assert.ok(repo.snapshot.tasks.some((t) => t.title === 'Review pull requests'));
    const updatedTask = repo.snapshot.tasks.find((t) => t.id === 'task-1');
    assert.equal(updatedTask?.estimatedMinutes, 60);
    assert.equal(updatedTask?.date, '2026-11-28');
    assert.equal(updatedTask?.block, 'afternoon');
    assert.equal(updatedTask?.completed, true);
    assert.equal(repo.snapshot.focusSettings.preferredSessionMinutes, 45);
    assert.equal(repo.snapshot.focusSettings.breakMinutes, 10);
    assert.equal(repo.snapshot.focusSettings.dailyGoalMinutes, 120);
    assert.equal(repo.snapshot.preferences.coachingTone, 'warm');
    assert.deepEqual(repo.snapshot.profile.focusAreas, ['Deep Work', 'Running']);
    // Unrelated records remain untouched
    assert.equal(repo.snapshot.goals.find((g) => g.id === 'goal-unrelated')?.title, 'Learn Conversational Japanese');
  });

  it('14. handles partial batch failures gracefully and never claims success when IndexedDB write fails', async () => {
    const { repo, actionService } = createCoachHarness([]);

    const validHabitProposal: CoachActionProposalRecord = {
      id: 'p-1',
      idempotencyKey: 'coachact:batch:0:create_habit:h1',
      type: 'create_habit',
      domain: 'habits',
      label: 'Create Habit',
      summary: 'Create habit "Hydrate" (daily)',
      riskLevel: 'standard',
      requiresConfirmation: true,
      payload: { title: 'Hydrate', frequencyType: 'daily', category: 'Health' },
      status: 'pending',
    };

    const failingGoalProposal: CoachActionProposalRecord = {
      id: 'p-2',
      idempotencyKey: 'coachact:batch:1:create_goal:g1',
      type: 'create_goal',
      domain: 'goals',
      label: 'Create Goal',
      summary: 'Create goal "Write Book"',
      riskLevel: 'standard',
      requiresConfirmation: true,
      payload: { title: 'Write Book', category: 'Creative', horizon: 'long', priority: 'medium' },
      status: 'pending',
    };

    const unsupportedProposal: CoachActionProposalRecord = {
      id: 'p-3',
      idempotencyKey: 'coachact:batch:2:raw_sql:bad',
      type: 'raw_sql',
      domain: 'profile',
      label: 'Unknown',
      summary: 'Unsupported',
      riskLevel: 'standard',
      requiresConfirmation: true,
      payload: {},
      status: 'pending',
    };

    // Simulate IndexedDB failure specifically on upsertGoal while upsertHabit works
    repo.failOnMethod = 'upsertGoal';

    const batch = await actionService.executeConfirmedBatch(
      [
        { proposal: validHabitProposal, userConfirmed: true },
        { proposal: failingGoalProposal, userConfirmed: true },
        { proposal: unsupportedProposal, userConfirmed: true },
      ],
      TODAY,
    );

    assert.equal(batch.succeededCount, 1);
    assert.equal(batch.failedCount, 2);
    assert.equal(batch.results[0].status, 'executed');
    assert.equal(batch.results[1].status, 'failed');
    assert.equal(batch.results[1].errorCode, 'EXECUTION_FAILED');
    assert.equal(batch.results[2].status, 'failed');
    assert.equal(batch.results[2].errorCode, 'UNSUPPORTED_ACTION');

    // Habit succeeded and recorded idempotency key; failed goal did NOT record idempotency key
    assert.ok(repo.snapshot.habits.some((h) => h.name === 'Hydrate'));
    assert.ok(!repo.snapshot.goals.some((g) => g.title === 'Write Book'));
    assert.ok(repo.snapshot.preferences.executedCoachActionIds?.includes(validHabitProposal.idempotencyKey));
    assert.ok(!repo.snapshot.preferences.executedCoachActionIds?.includes(failingGoalProposal.idempotencyKey));
  });
});
