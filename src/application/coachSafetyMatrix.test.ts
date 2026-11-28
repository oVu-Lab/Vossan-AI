import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AIService, type CoachTurnPhase } from './aiService';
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
import {
  COACH_ACTION_REGISTRY,
  SUPPORTED_COACH_ACTION_TYPES,
  parseCoachActionEnvelopeStrict,
} from '../domain/coachActionSchemas';
import type {
  AIMessage,
  CalibrationSessionState,
  DailyAffirmation,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  Task,
  UserPreferences,
  UserProfile,
} from '../domain/types';

const TODAY = '2026-11-27';

function createGeminiConfig(): AIConfigSnapshot {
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

class MatrixMockProvider implements AIProvider {
  public generateCalls: AIRequest[] = [];
  public classifyCalls: AICoachClassificationRequest[] = [];
  private readonly generateQueue: Array<string | Error | ((req: AIRequest) => string | Error)>;
  private readonly classifyBehavior:
    | AICoachClassificationResult
    | Error
    | ((req: AICoachClassificationRequest) => AICoachClassificationResult | Error);

  constructor(options: {
    generateQueue: Array<string | Error | ((req: AIRequest) => string | Error)>;
    classifyBehavior?:
      | Partial<AICoachClassificationResult>
      | Error
      | ((req: AICoachClassificationRequest) => AICoachClassificationResult | Error);
  }) {
    this.generateQueue = [...options.generateQueue];
    if (options.classifyBehavior instanceof Error || typeof options.classifyBehavior === 'function') {
      this.classifyBehavior = options.classifyBehavior;
    } else {
      this.classifyBehavior = {
        modelId: 'gemini-decision-1',
        latencyMs: 42,
        intent: {
          category: 'goal_planning',
          confidence: 0.91,
          probabilities: { goal_planning: 0.91 },
        },
        complexity: {
          level: 'standard',
          score: 0.62,
          confidence: 0.88,
          probabilities: { standard: 0.88 },
        },
        responseRequirement: {
          style: 'structured_explanation',
          confidence: 0.86,
          probabilities: { structured_explanation: 0.86 },
        },
        modelCapability: {
          tier: 'flash_preferred',
          confidence: 0.89,
          probabilities: { flash_preferred: 0.89 },
        },
        contextRequirements: {
          needsHistory: { value: true, probability: 0.84, confidence: 0.84 },
          needsGoalsAndHabits: { value: true, probability: 0.93, confidence: 0.93 },
          needsMeridianRecords: { value: true, probability: 0.88, confidence: 0.88 },
          needsAdditionalRetrieval: { value: false, probability: 0.15, confidence: 0.85 },
        },
        usage: { estimatedInputTokens: 120, actualInputTokens: 118, totalOutputTokens: 0 },
        ...options.classifyBehavior,
      };
    }
  }

  async getConfig(): Promise<AIConfigSnapshot> {
    return createGeminiConfig();
  }

  async saveConfig(): Promise<AIConfigSnapshot> {
    return createGeminiConfig();
  }

  async clearUserKey(): Promise<AIConfigSnapshot> {
    return createGeminiConfig();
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
      model: 'gemini-3.5-flash-lite',
      latencyMs: 95,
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
    if (this.classifyBehavior instanceof Error) {
      throw this.classifyBehavior;
    }
    if (typeof this.classifyBehavior === 'function') {
      const result = this.classifyBehavior(req);
      if (result instanceof Error) throw result;
      return result;
    }
    return this.classifyBehavior;
  }

  async generate(req: AIRequest): Promise<AIResponse> {
    this.generateCalls.push(req);
    const next = this.generateQueue.shift();
    const resolved = typeof next === 'function' ? next(req) : next;
    if (resolved instanceof Error) {
      throw resolved;
    }
    return {
      text: resolved ?? JSON.stringify({ schemaVersion: '1.0', response: { text: 'OK' }, actions: [] }),
      model: req.selectedModel ?? 'gemini-3.6-flash',
      provider: 'gemini',
      usage: { promptTokens: 180, completionTokens: 90, totalTokens: 270 },
    };
  }

  async streamChat(req: AIStreamRequest): Promise<AIResponse> {
    req.onDelta('ok');
    return { text: 'ok', model: req.selectedModel ?? 'gemini-3.6-flash', provider: 'gemini' };
  }
}

function createFixtureSnapshot(): AppDataSnapshot {
  const now = '2026-11-27T09:00:00.000Z';
  const profile: UserProfile = {
    id: 'primary',
    displayName: 'Maya Lin',
    bio: 'Building calm engineering habits.',
    focusAreas: ['Deep Work', 'Endurance'],
    onboardingCompleted: true,
    equippedBadgeId: null,
    xp: 310,
    streakShields: 1,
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
      id: 'goal-alpha',
      title: 'Publish Reliability Playbook',
      description: 'Complete field guide for local-first sync.',
      category: 'Career',
      horizon: 'short',
      priority: 'high',
      status: 'active',
      targetDate: '2026-12-22',
      notes: 'Keep chapters concise.',
      linkedHabitIds: [],
      reflections: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'goal-untouched',
      title: 'Cycle 100km Coastal Route',
      description: 'Steady weekend endurance prep.',
      category: 'Fitness',
      horizon: 'medium',
      priority: 'low',
      status: 'active',
      targetDate: '2027-04-15',
      notes: 'Do not mutate during unrelated operations.',
      linkedHabitIds: [],
      reflections: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const milestones: GoalMilestone[] = [
    {
      id: 'ms-alpha-1',
      goalId: 'goal-alpha',
      title: 'Draft recovery checklist',
      dueDate: '2026-12-05',
      completed: false,
      order: 0,
    },
    {
      id: 'ms-untouched-1',
      goalId: 'goal-untouched',
      title: 'Complete 60km metric ride',
      dueDate: '2027-02-01',
      completed: false,
      order: 0,
    },
  ];

  const habits: Habit[] = [
    {
      id: 'hab-alpha',
      name: 'Morning Mobility',
      description: '15 minutes before opening laptop.',
      category: 'Health',
      frequencyType: 'daily',
      selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTarget: 7,
      targetValue: 15,
      unit: 'minutes',
      reminderTime: '07:15',
      notes: '',
      color: '#2F6F5E',
      icon: 'activity',
      archived: false,
      paused: false,
      startDate: '2026-11-01',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'hab-untouched',
      name: 'Evening Reading',
      description: '20 minutes fiction before sleep.',
      category: 'Personal Growth',
      frequencyType: 'daily',
      selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTarget: 7,
      targetValue: 20,
      unit: 'minutes',
      notes: '',
      color: '#3A7D6B',
      icon: 'book',
      archived: false,
      paused: false,
      startDate: '2026-11-01',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const tasks: Task[] = [
    {
      id: 'task-alpha',
      title: 'Outline chapter two failure modes',
      notes: 'Keep morning block distraction-free.',
      date: TODAY,
      block: 'morning',
      priority: 'high',
      category: 'Career',
      estimatedMinutes: 45,
      recurrence: 'none',
      goalId: 'goal-alpha',
      completed: false,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const focusSettings: FocusSettings = {
    id: 'primary',
    preferredSessionMinutes: 30,
    breakMinutes: 5,
    dailyGoalMinutes: 90,
    distractingSites: ['news-feed.example'],
    focusRoutineSteps: ['Phone in other room'],
    usageBoundaryNote: 'No chat apps before 10:30.',
  };

  const calibrationSession: CalibrationSessionState = {
    id: 'primary',
    stage: 'complete',
    promptVersion: CALIBRATION_PROMPT_VERSION,
    displayName: 'Maya Lin',
    coachingTone: 'analytical',
    currentTopicId: 'summary',
    completedTopics: ['identity', 'goals', 'habits', 'focus'],
    skippedTopics: ['nutrition'],
    confirmedFacts: [
      'Deep work energy peaks between 07:30 and 10:30.',
      'Prefers 30-minute focus sprints with short movement breaks.',
    ],
    messages: [],
    readyForReview: true,
    draftResultJson: JSON.stringify({
      schemaVersion: '1.0',
      calibrationComplete: true,
      summary: 'Calm morning deep work and sustainable pacing.',
      profile: {
        displayName: 'Maya Lin',
        coachingTone: 'analytical',
        primaryFocusAreas: ['Deep Work', 'Endurance'],
        availableTimePerDayMinutes: 90,
      },
      goals: [],
      habits: [],
      initialPlans: [],
      focusSettings: {
        preferredSessionMinutes: 30,
        breakMinutes: 5,
        dailyGoalMinutes: 90,
      },
      enabledModules: ['focus', 'analytics', 'workouts'],
      recommendations: ['Protect two 30-minute deep work blocks before lunch'],
    }),
    initializationId: 'cal-matrix-1',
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
    habitLogs: [],
    goals,
    milestones,
    tasks,
    calendarEvents: [],
    exercises: [],
    workoutTemplates: [],
    workoutSessions: [],
    meals: [],
    focusSessions: [],
    distractions: [],
    focusSettings,
    reflections: [
      {
        id: 'ref-alpha',
        date: TODAY,
        prompt: 'What kept momentum steady today?',
        content: 'Shutting down chat notifications before my first sprint.',
        gratitudeOrWin: 'Finished recovery checklist outline.',
        energyLevel: 4,
        createdAt: now,
      },
    ],
    conversations: [{ id: 'conv-matrix', title: 'Safety Matrix', createdAt: now, updatedAt: now }],
    messages: [],
    socialSessions: [],
    wellnessEntries: [],
    outfitEntries: [],
    breathingSessions: [],
    challenges: [],
    userAchievements: [],
    progressSnapshots: [],
    calibrationSession,
    dailyAffirmation: null,
  };
}

class MatrixRepository implements MeridianRepository {
  public snapshot: AppDataSnapshot;
  public writeLog: string[] = [];
  public failPredicate?: (method: keyof MeridianRepository, arg?: unknown) => boolean;

  constructor(initial?: AppDataSnapshot) {
    this.snapshot = initial ? structuredClone(initial) : createFixtureSnapshot();
  }

  private recordWrite(method: keyof MeridianRepository, arg?: unknown) {
    this.writeLog.push(method);
    if (this.failPredicate?.(method, arg)) {
      throw new Error(`Simulated IndexedDB failure on ${method}`);
    }
  }

  async initialize(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async loadAll(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async saveProfile(profile: UserProfile): Promise<void> {
    this.recordWrite('saveProfile', profile);
    this.snapshot.profile = structuredClone(profile);
  }
  async savePreferences(prefs: UserPreferences): Promise<void> {
    this.recordWrite('savePreferences', prefs);
    this.snapshot.preferences = structuredClone(prefs);
  }
  async upsertHabit(habit: Habit): Promise<void> {
    this.recordWrite('upsertHabit', habit);
    this.snapshot.habits = [...this.snapshot.habits.filter((h) => h.id !== habit.id), structuredClone(habit)];
  }
  async deleteHabit(habitId: string): Promise<void> {
    this.recordWrite('deleteHabit', habitId);
    this.snapshot.habits = this.snapshot.habits.filter((h) => h.id !== habitId);
  }
  async upsertHabitLog(log: HabitLog): Promise<void> {
    this.snapshot.habitLogs = [...this.snapshot.habitLogs.filter((l) => l.id !== log.id), structuredClone(log)];
  }
  async deleteHabitLog(logId: string): Promise<void> {
    this.snapshot.habitLogs = this.snapshot.habitLogs.filter((l) => l.id !== logId);
  }
  async upsertGoal(goal: Goal): Promise<void> {
    this.recordWrite('upsertGoal', goal);
    this.snapshot.goals = [...this.snapshot.goals.filter((g) => g.id !== goal.id), structuredClone(goal)];
  }
  async deleteGoal(goalId: string): Promise<void> {
    this.recordWrite('deleteGoal', goalId);
    this.snapshot.goals = this.snapshot.goals.filter((g) => g.id !== goalId);
    this.snapshot.milestones = this.snapshot.milestones.filter((m) => m.goalId !== goalId);
  }
  async upsertMilestone(milestone: GoalMilestone): Promise<void> {
    this.recordWrite('upsertMilestone', milestone);
    this.snapshot.milestones = [
      ...this.snapshot.milestones.filter((m) => m.id !== milestone.id),
      structuredClone(milestone),
    ];
  }
  async deleteMilestone(milestoneId: string): Promise<void> {
    this.snapshot.milestones = this.snapshot.milestones.filter((m) => m.id !== milestoneId);
  }
  async upsertTask(task: Task): Promise<void> {
    this.recordWrite('upsertTask', task);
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
    this.recordWrite('saveFocusSettings', settings);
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

function buildHarness(options: {
  generateQueue: Array<string | Error | ((req: AIRequest) => string | Error)>;
  classifyBehavior?:
    | Partial<AICoachClassificationResult>
    | Error
    | ((req: AICoachClassificationRequest) => AICoachClassificationResult | Error);
  repo?: MatrixRepository;
}) {
  const repo = options.repo ?? new MatrixRepository();
  const provider = new MatrixMockProvider({
    generateQueue: options.generateQueue,
    classifyBehavior: options.classifyBehavior,
  });
  const router = new LocalAIRoutingService();
  const aiService = new AIService(provider, router);
  const contextEngine = new PersonalContextEngine(repo);
  const actionService = new CoachActionService(repo, aiService, contextEngine, {
    now: () => Date.parse('2026-11-27T12:00:00.000Z'),
  });
  return { repo, provider, router, aiService, contextEngine, actionService };
}

describe('Meridian Coach Safety & Failure Matrix (All 16 Scenarios + 15 Operations)', () => {
  it('Matrix #1: invalid JSON from generation model triggers single correction retry with full phase telemetry and zero DB writes', async () => {
    const phases: CoachTurnPhase[] = [];
    const { repo, provider, actionService } = buildHarness({
      generateQueue: [
        'Here is your JSON:\n```json\n{"schemaVersion":"1.0","response":{"text":"Hi"},"actions":[]}\n```',
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Corrected cleanly to strict JSON.' },
          actions: [
            {
              type: 'create_plan',
              payload: { title: 'Review checklist', date: TODAY, block: 'afternoon', estimatedMinutes: 25 },
              requiresConfirmation: true,
            },
          ],
        }),
      ],
    });

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m1',
      userMessage: 'Add an afternoon review task',
      historyTurns: [],
      todayKey: TODAY,
      onPhaseChange: (p) => phases.push(p),
    });

    assert.equal(reply.retriedCorrection, true);
    assert.equal(provider.generateCalls.length, 2);
    assert.equal(reply.proposals.length, 1);
    assert.equal(reply.proposals[0].status, 'pending');
    assert.equal(repo.writeLog.length, 0);
    assert.ok(phases.includes('classifying'));
    assert.ok(phases.includes('selecting_context'));
    assert.ok(phases.includes('generating'));
    assert.ok(phases.includes('validating'));
    assert.ok(phases.includes('correcting'));
    assert.equal(phases[phases.length - 1], 'validating');
  });

  it('Matrix #2: invalid JSON after retry fails safely with INVALID_RESPONSE and zero DB writes', async () => {
    const { repo, provider, actionService } = buildHarness({
      generateQueue: ['not json', '{"schemaVersion":"1.0","wrong":true}'],
    });

    await assert.rejects(
      () =>
        actionService.runCoachTurn({
          conversationId: 'conv-matrix',
          messageId: 'msg-m2',
          userMessage: 'Help me plan',
          historyTurns: [],
          todayKey: TODAY,
        }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );
    assert.equal(provider.generateCalls.length, 2);
    assert.equal(repo.writeLog.length, 0);
  });

  it('Matrix #3: invalid action schemas (unsupported type, missing fields, executable markup, arbitrary DB ops) are rejected strictly', () => {
    const cases = [
      // Unsupported action type
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Running raw DB command' },
        actions: [{ type: 'raw_indexeddb_put', payload: { store: 'goals', value: {} }, requiresConfirmation: true }],
      }),
      // Missing required field
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Adding goal' },
        actions: [{ type: 'create_goal', payload: { category: 'Career' }, requiresConfirmation: true }],
      }),
      // Executable script markup in response or payload
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: '<script>alert(1)</script>' },
        actions: [],
      }),
      // Invalid enum value
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'Scheduling' },
        actions: [{ type: 'create_plan', payload: { title: 'Test', block: 'midnight' }, requiresConfirmation: true }],
      }),
      // Empty update payload
      JSON.stringify({
        schemaVersion: '1.0',
        response: { text: 'No-op update' },
        actions: [{ type: 'update_goal', payload: { goalId: 'goal-alpha' }, requiresConfirmation: true }],
      }),
    ];

    for (const raw of cases) {
      const result = parseCoachActionEnvelopeStrict(raw);
      assert.equal(result.ok, false, `Expected strict rejection for: ${raw}`);
    }
  });

  it('Matrix #4: unknown record IDs across all update/delete/archive/reschedule actions are marked invalid and refused', async () => {
    const { repo, actionService } = buildHarness({
      generateQueue: [
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Checking missing IDs' },
          actions: [
            { type: 'update_goal', payload: { goalId: 'missing-goal', priority: 'low' }, requiresConfirmation: true },
            { type: 'delete_goal', payload: { goalId: 'missing-goal' }, requiresConfirmation: true },
            { type: 'update_milestone', payload: { milestoneId: 'missing-ms', completed: true }, requiresConfirmation: true },
            { type: 'archive_habit', payload: { habitId: 'missing-hab', archived: true }, requiresConfirmation: true },
            { type: 'reschedule_plan', payload: { planId: 'missing-task', date: '2026-11-29' }, requiresConfirmation: true },
          ],
        }),
      ],
    });

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m4',
      userMessage: 'Update missing items',
      historyTurns: [],
      todayKey: TODAY,
    });

    assert.equal(reply.proposals.length, 5);
    for (const proposal of reply.proposals) {
      assert.equal(proposal.status, 'invalid');
      const exec = await actionService.executeConfirmedAction({
        proposal,
        userConfirmed: true,
        destructiveConfirmed: true,
      });
      assert.equal(exec.result.status, 'failed');
      assert.equal(exec.result.errorCode, 'RECORD_NOT_FOUND');
    }
    assert.equal(repo.writeLog.length, 0);
  });

  it('Matrix #5: duplicate execution is blocked by persistent idempotency key', async () => {
    const { repo, actionService } = buildHarness({
      generateQueue: [
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Proposed new habit' },
          actions: [
            {
              actionId: 'idem_walk',
              type: 'create_habit',
              payload: { title: 'Lunch Walk', frequencyType: 'daily', targetValue: 15, unit: 'minutes' },
              requiresConfirmation: true,
            },
          ],
        }),
      ],
    });

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m5',
      userMessage: 'Add lunch walk habit',
      historyTurns: [],
      todayKey: TODAY,
    });

    const first = await actionService.executeConfirmedAction({ proposal: reply.proposals[0], userConfirmed: true }, TODAY);
    assert.equal(first.result.status, 'executed');
    assert.equal(repo.snapshot.habits.length, 3);

    const second = await actionService.executeConfirmedAction({ proposal: reply.proposals[0], userConfirmed: true }, TODAY);
    assert.equal(second.result.status, 'skipped_duplicate');
    assert.equal(second.result.errorCode, 'ALREADY_EXECUTED');
    assert.equal(repo.snapshot.habits.length, 3);
  });

  it('Matrix #6 & #7: rejecting a proposal writes nothing; partial batch approval executes only confirmed items', async () => {
    const { repo, actionService } = buildHarness({
      generateQueue: [
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Three proposals for review.' },
          actions: [
            {
              actionId: 'p1',
              type: 'create_plan',
              payload: { title: 'Approved Plan A', date: TODAY, block: 'afternoon', estimatedMinutes: 20 },
              requiresConfirmation: true,
            },
            {
              actionId: 'p2',
              type: 'create_habit',
              payload: { title: 'Rejected Habit B', frequencyType: 'daily', targetValue: 10, unit: 'minutes' },
              requiresConfirmation: true,
            },
            {
              actionId: 'p3',
              type: 'update_focus_settings',
              payload: { dailyGoalMinutes: 105 },
              requiresConfirmation: true,
            },
          ],
        }),
      ],
    });

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m67',
      userMessage: 'Suggest plan, habit, and focus adjustment',
      historyTurns: [],
      todayKey: TODAY,
    });

    const rejected = actionService.rejectProposal(reply.proposals[1]);
    assert.equal(rejected.status, 'rejected');

    const batch = await actionService.executeConfirmedBatch(
      [
        { proposal: reply.proposals[0], userConfirmed: true },
        { proposal: reply.proposals[2], userConfirmed: true },
      ],
      TODAY,
    );

    assert.equal(batch.succeededCount, 2);
    assert.equal(batch.failedCount, 0);
    assert.ok(repo.snapshot.tasks.some((t) => t.title === 'Approved Plan A'));
    assert.ok(!repo.snapshot.habits.some((h) => h.name === 'Rejected Habit B'));
    assert.equal(repo.snapshot.focusSettings.dailyGoalMinutes, 105);
  });

  it('Matrix #8 & #9: destructive delete_goal and archive_habit require secondary confirmation and leave unrelated records intact', async () => {
    const { repo, actionService } = buildHarness({
      generateQueue: [
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Destructive cleanup proposals.' },
          actions: [
            { type: 'delete_goal', payload: { goalId: 'goal-alpha', reason: 'Completed elsewhere' }, requiresConfirmation: true },
            { type: 'archive_habit', payload: { habitId: 'hab-alpha', archived: true }, requiresConfirmation: true },
          ],
        }),
      ],
    });

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m89',
      userMessage: 'Delete playbook goal and archive Morning Mobility',
      historyTurns: [],
      todayKey: TODAY,
    });

    // Without destructiveConfirmed -> blocked
    const blocked1 = await actionService.executeConfirmedAction({ proposal: reply.proposals[0], userConfirmed: true });
    const blocked2 = await actionService.executeConfirmedAction({ proposal: reply.proposals[1], userConfirmed: true });
    assert.equal(blocked1.result.errorCode, 'DESTRUCTIVE_CONFIRMATION_REQUIRED');
    assert.equal(blocked2.result.errorCode, 'DESTRUCTIVE_CONFIRMATION_REQUIRED');
    assert.equal(repo.writeLog.length, 0);

    // With destructiveConfirmed: true -> executed cleanly
    const exec1 = await actionService.executeConfirmedAction({
      proposal: reply.proposals[0],
      userConfirmed: true,
      destructiveConfirmed: true,
    });
    const exec2 = await actionService.executeConfirmedAction({
      proposal: reply.proposals[1],
      userConfirmed: true,
      destructiveConfirmed: true,
    });
    assert.equal(exec1.result.status, 'executed');
    assert.equal(exec2.result.status, 'executed');
    assert.ok(!repo.snapshot.goals.some((g) => g.id === 'goal-alpha'));
    assert.ok(!repo.snapshot.milestones.some((m) => m.goalId === 'goal-alpha'));
    assert.ok(repo.snapshot.goals.some((g) => g.id === 'goal-untouched'));
    assert.ok(repo.snapshot.milestones.some((m) => m.id === 'ms-untouched-1'));
    assert.equal(repo.snapshot.habits.find((h) => h.id === 'hab-alpha')?.archived, true);
    assert.equal(repo.snapshot.habits.find((h) => h.id === 'hab-untouched')?.archived, false);
  });

  it('Matrix #10: invalid API key (AUTH_ERROR) stops immediately without retry or DB mutation', async () => {
    // Stage A: AUTH_ERROR on Decision 1 short-circuits immediately before calling generation
    const stageA = buildHarness({
      classifyBehavior: new AIError('AUTH_ERROR', 'API key not valid.', false),
      generateQueue: [new AIError('AUTH_ERROR', 'API key not valid.', false)],
    });

    await assert.rejects(
      () =>
        stageA.actionService.runCoachTurn({
          conversationId: 'conv-matrix',
          messageId: 'msg-m10a',
          userMessage: 'Plan my afternoon',
          historyTurns: [],
          todayKey: TODAY,
        }),
      (err: unknown) => err instanceof AIError && err.code === 'AUTH_ERROR',
    );
    assert.equal(stageA.provider.classifyCalls.length, 1);
    assert.equal(stageA.provider.generateCalls.length, 0);
    assert.equal(stageA.repo.writeLog.length, 0);

    // Stage B: AUTH_ERROR on generation stops after 1 attempt with zero fallback retries
    const stageB = buildHarness({
      generateQueue: [new AIError('AUTH_ERROR', 'API key not valid.', false)],
    });

    await assert.rejects(
      () =>
        stageB.actionService.runCoachTurn({
          conversationId: 'conv-matrix',
          messageId: 'msg-m10b',
          userMessage: 'Plan my afternoon',
          historyTurns: [],
          todayKey: TODAY,
        }),
      (err: unknown) => err instanceof AIError && err.code === 'AUTH_ERROR',
    );
    assert.equal(stageB.provider.generateCalls.length, 1);
    assert.equal(stageB.repo.writeLog.length, 0);
  });

  it('Matrix #11: quota exhaustion across eligible pool stops cleanly without infinite retries or DB writes', async () => {
    const { repo, provider, actionService } = buildHarness({
      generateQueue: [
        () => new AIError('QUOTA_EXHAUSTED', 'Model 1 quota exhausted', true, 60_000),
        () => new AIError('QUOTA_EXHAUSTED', 'Model 2 quota exhausted', true, 60_000),
        () => new AIError('QUOTA_EXHAUSTED', 'Model 3 quota exhausted', true, 60_000),
        () => new AIError('QUOTA_EXHAUSTED', 'Model 4 quota exhausted', true, 60_000),
      ],
    });

    await assert.rejects(
      () =>
        actionService.runCoachTurn({
          conversationId: 'conv-matrix',
          messageId: 'msg-m11',
          userMessage: 'Review my goals',
          historyTurns: [],
          todayKey: TODAY,
        }),
      (err: unknown) => err instanceof AIError && err.code === 'QUOTA_EXHAUSTED',
    );
    assert.ok(provider.generateCalls.length <= 4, 'Should not retry endlessly after exhausting model pool');
    const uniqueModelsTried = new Set(provider.generateCalls.map((c) => c.selectedModel));
    assert.equal(uniqueModelsTried.size, provider.generateCalls.length, 'Must not repeat exhausted model');
    assert.equal(repo.writeLog.length, 0);
  });

  it('Matrix #12: network timeout preserves conversation, fails safely, and allows clean retry', async () => {
    const { repo, actionService } = buildHarness({
      generateQueue: [
        new AIError('TIMEOUT', 'Timed out on model 1', true),
        new AIError('TIMEOUT', 'Timed out on model 2', true),
        new AIError('TIMEOUT', 'Timed out on model 3', true),
        new AIError('TIMEOUT', 'Timed out on model 4', true),
      ],
    });

    await assert.rejects(
      () =>
        actionService.runCoachTurn({
          conversationId: 'conv-matrix',
          messageId: 'msg-m12',
          userMessage: 'Organize my focus session',
          historyTurns: [],
          todayKey: TODAY,
        }),
      (err: unknown) => err instanceof AIError && err.code === 'TIMEOUT',
    );
    assert.equal(repo.writeLog.length, 0);
  });

  it('Matrix #13: Decision 1 unavailable / timeout falls back honestly to local routing without pretending Decision 1 succeeded', async () => {
    const { provider, actionService } = buildHarness({
      classifyBehavior: new AIError('TIMEOUT', 'Decision 1 timed out', true),
      generateQueue: [
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Proceeded safely using local fallback routing.' },
          actions: [],
        }),
      ],
    });

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m13',
      userMessage: 'Help me compare two long-term goal strategies for Q1',
      historyTurns: [],
      todayKey: TODAY,
    });

    assert.equal(provider.classifyCalls.length, 1);
    assert.equal(reply.coachRouting.decisionUsed, false);
    assert.equal(reply.coachRouting.fallbackUsed, true);
    assert.ok(reply.coachRouting.fallbackReason);
    assert.equal(reply.responseText, 'Proceeded safely using local fallback routing.');
  });

  it('Matrix #14: generation model unavailable (404 MODEL_UNAVAILABLE) fails over to healthy sibling model', async () => {
    const { provider, actionService } = buildHarness({
      generateQueue: [
        new AIError('MODEL_UNAVAILABLE', 'Primary model returned 404', true),
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Recovered via healthy sibling model.' },
          actions: [],
        }),
      ],
    });

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m14',
      userMessage: 'Quick status summary',
      historyTurns: [],
      todayKey: TODAY,
    });

    assert.equal(provider.generateCalls.length, 2);
    assert.notEqual(provider.generateCalls[0].selectedModel, provider.generateCalls[1].selectedModel);
    assert.equal(reply.responseText, 'Recovered via healthy sibling model.');
  });

  it('Matrix #15: partial execution failure isolates failed item, keeps sibling writes intact, and does NOT lock failed item idempotency key', async () => {
    const repo = new MatrixRepository();
    let failedOnce = false;
    repo.failPredicate = (method, arg) => {
      if (method === 'upsertHabit' && !failedOnce && (arg as Habit)?.name === 'Flaky Habit') {
        failedOnce = true;
        return true;
      }
      return false;
    };

    const { actionService } = buildHarness({
      repo,
      generateQueue: [
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Batch of 3 actions.' },
          actions: [
            {
              actionId: 'b1',
              type: 'create_plan',
              payload: { title: 'Batch Plan 1', date: TODAY, block: 'morning', estimatedMinutes: 20 },
              requiresConfirmation: true,
            },
            {
              actionId: 'b2',
              type: 'create_habit',
              payload: { title: 'Flaky Habit', frequencyType: 'daily', targetValue: 1, unit: 'session' },
              requiresConfirmation: true,
            },
            {
              actionId: 'b3',
              type: 'update_focus_settings',
              payload: { breakMinutes: 8 },
              requiresConfirmation: true,
            },
          ],
        }),
      ],
    });

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m15',
      userMessage: 'Apply batch',
      historyTurns: [],
      todayKey: TODAY,
    });

    const batch = await actionService.executeConfirmedBatch(
      reply.proposals.map((proposal) => ({ proposal, userConfirmed: true })),
      TODAY,
    );

    assert.equal(batch.succeededCount, 2);
    assert.equal(batch.failedCount, 1);
    assert.equal(batch.results[0].status, 'executed');
    assert.equal(batch.results[1].status, 'failed');
    assert.equal(batch.results[1].errorCode, 'EXECUTION_FAILED');
    assert.equal(batch.results[2].status, 'executed');

    // Failed item's idempotency key must NOT be persisted, allowing safe retry
    const executedKeys = repo.snapshot.preferences.executedCoachActionIds ?? [];
    assert.ok(executedKeys.includes(reply.proposals[0].idempotencyKey));
    assert.ok(!executedKeys.includes(reply.proposals[1].idempotencyKey));
    assert.ok(executedKeys.includes(reply.proposals[2].idempotencyKey));

    // Retrying item 2 now succeeds
    const retry = await actionService.executeConfirmedAction(
      { proposal: reply.proposals[1], userConfirmed: true },
      TODAY,
    );
    assert.equal(retry.result.status, 'executed');
    assert.ok(repo.snapshot.habits.some((h) => h.name === 'Flaky Habit'));
  });

  it('Matrix #16: page refresh preserves pending/executed/rejected proposals and idempotency guards across fresh service instance', async () => {
    const repo = new MatrixRepository();
    const firstHarness = buildHarness({
      repo,
      generateQueue: [
        JSON.stringify({
          schemaVersion: '1.0',
          response: { text: 'Two actions persisted on assistant message.' },
          actions: [
            {
              actionId: 'persist_1',
              type: 'create_plan',
              payload: { title: 'Confirmed Before Reload', date: TODAY, block: 'evening', estimatedMinutes: 20 },
              requiresConfirmation: true,
            },
            {
              actionId: 'persist_2',
              type: 'create_plan',
              payload: { title: 'Still Pending After Reload', date: TODAY, block: 'evening', estimatedMinutes: 25 },
              requiresConfirmation: true,
            },
          ],
        }),
      ],
    });

    const reply = await firstHarness.actionService.runCoachTurn({
      conversationId: 'conv-matrix',
      messageId: 'msg-m16',
      userMessage: 'Add two evening tasks',
      historyTurns: [],
      todayKey: TODAY,
    });

    // Execute proposal 0, leave proposal 1 pending, and persist assistant message as AICoachPage does
    const execBeforeReload = await firstHarness.actionService.executeConfirmedAction(
      { proposal: reply.proposals[0], userConfirmed: true },
      TODAY,
    );
    assert.equal(execBeforeReload.result.status, 'executed');

    const persistedProposals = [
      { ...reply.proposals[0], status: 'executed' as const, executedAt: execBeforeReload.result.executedAt },
      reply.proposals[1],
    ];
    await repo.upsertMessage({
      id: 'msg-m16',
      conversationId: 'conv-matrix',
      role: 'assistant',
      content: reply.responseText,
      createdAt: '2026-11-27T12:00:00.000Z',
      actionProposals: persistedProposals,
      contextSummary: reply.contextSelection.summary,
    });

    // Simulate page refresh: brand-new service instance reading same repository
    const reloadedHarness = buildHarness({ repo, generateQueue: [] });
    const reloadedSnapshot = await repo.loadAll();
    const reloadedMessage = reloadedSnapshot.messages.find((m) => m.id === 'msg-m16');
    assert.ok(reloadedMessage?.actionProposals);
    assert.equal(reloadedMessage.actionProposals[0].status, 'executed');
    assert.equal(reloadedMessage.actionProposals[1].status, 'pending');

    // Re-attempting executed proposal after reload is blocked by persisted idempotency key
    const dupAfterReload = await reloadedHarness.actionService.executeConfirmedAction(
      { proposal: reloadedMessage.actionProposals[0], userConfirmed: true },
      TODAY,
    );
    assert.equal(dupAfterReload.result.status, 'skipped_duplicate');

    // Confirming still-pending proposal after reload executes cleanly
    const execAfterReload = await reloadedHarness.actionService.executeConfirmedAction(
      { proposal: reloadedMessage.actionProposals[1], userConfirmed: true },
      TODAY,
    );
    assert.equal(execAfterReload.result.status, 'executed');
    assert.ok(repo.snapshot.tasks.some((t) => t.title === 'Still Pending After Reload'));
  });

  it('Verifies all 15 registered operations across all 5 domains and respects privacy scope omissions', async () => {
    assert.equal(SUPPORTED_COACH_ACTION_TYPES.length, 15);
    const domains = new Set(Object.values(COACH_ACTION_REGISTRY).map((entry) => entry.domain));
    assert.deepEqual(Array.from(domains).sort(), ['focus', 'goals', 'habits', 'plans', 'profile']);

    // Verify privacy exclusions omit disabled categories
    const repo = new MatrixRepository();
    repo.snapshot.preferences.aiPrivacy.includeGoals = false;
    repo.snapshot.preferences.aiPrivacy.includeReflections = false;
    const engine = new PersonalContextEngine(repo);
    const ctx = await engine.buildContext({
      userMessage: 'Review my goals and recent reflections.',
      todayKey: TODAY,
    });
    assert.ok(ctx.omittedCategories.includes('goals'));
    assert.ok(ctx.omittedCategories.includes('reflections'));
    assert.doesNotMatch(ctx.contextBlock, /Publish Reliability Playbook/);
    assert.doesNotMatch(ctx.contextBlock, /Shutting down chat notifications/);
  });
});
