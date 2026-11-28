import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import express from 'express';
import { createAIApiRouter, type AIGenerateDiagnosticEvent } from '../../../server';
import { AIService } from '../../application/aiService';
import {
  CalibrationService,
  createInitialCalibrationSession,
} from '../../application/calibrationService';
import { LocalAIRoutingService } from '../../application/localRoutingService';
import type {
  AppDataSnapshot,
  CalibrationApplyResult,
  CalibrationWorkspaceBundle,
  MeridianRepository,
} from '../../application/ports';
import {
  AIError,
  type AIGenerationFallbackDiagnostic,
} from '../../domain/aiContracts';
import type { CalibrationResult } from '../../domain/calibrationSchemas';
import type {
  CalibrationSessionState,
  DailyAffirmation,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  Task,
  UserPreferences,
  UserProfile,
} from '../../domain/types';
import { HttpGeminiProvider } from '../../infrastructure/ai/httpGeminiProvider';
import { ServerCredentialVault } from './credentialVault';
import type { GeminiClientLike } from './providerPipeline';
import { GeminiQuotaManager } from './quotaManager';

const FAKE_GEMINI_KEY = 'AQ.test-secret-key-9876543210-do-not-leak';

function createValidCalibrationPayload(): CalibrationResult {
  return {
    schemaVersion: '1.0',
    calibrationComplete: true,
    summary: 'Structured starter plan focused on deep engineering mornings and steady endurance habits.',
    profile: {
      displayName: 'Jordan',
      coachingTone: 'analytical',
      primaryFocusAreas: ['Deep Work', 'Endurance', 'Recovery'],
      availableTimePerDayMinutes: 90,
      bio: 'Shipping high-leverage work while protecting sleep and energy.',
    },
    goals: [
      {
        tempId: 'goal_1',
        title: 'Launch Meridian v2 Architecture',
        description: 'Complete resilient routing, verification, and release checklist within 30 days.',
        category: 'Deep Work',
        horizon: 'short',
        priority: 'high',
        targetDate: '2026-12-28',
        milestones: [
          { title: 'Harden fallback pipeline', dueDate: '2026-12-10' },
          { title: 'Pass full release verification', dueDate: '2026-12-22' },
        ],
      },
    ],
    habits: [
      {
        title: '90-Minute Morning Focus Block',
        description: 'Start the day with uninterrupted architecture or coding work.',
        category: 'Deep Work',
        frequencyType: 'weekdays',
        selectedWeekdays: [1, 2, 3, 4, 5],
        weeklyTarget: 5,
        targetValue: 90,
        unit: 'minutes',
        preferredTime: '08:00',
      },
    ],
    initialPlans: [
      {
        title: 'Draft fallback verification checklist',
        description: 'Enumerate every timeout, abort, and quota recovery case.',
        block: 'morning',
        priority: 'high',
        category: 'Deep Work',
        estimatedMinutes: 30,
        recurrence: 'none',
        relatedGoalTempId: 'goal_1',
      },
    ],
    focusSettings: {
      preferredSessionMinutes: 45,
      breakMinutes: 10,
      dailyGoalMinutes: 90,
      distractingSites: ['news.example'],
      focusRoutineSteps: ['Silence notifications', 'Open active milestone'],
    },
    enabledModules: ['focus', 'analytics'],
    recommendations: ['Guard the first 90 minutes before checking chat.'],
  };
}

class InMemoryPlanRepository implements MeridianRepository {
  public profile: UserProfile = {
    id: 'primary',
    displayName: 'Jordan',
    bio: '',
    focusAreas: [],
    onboardingCompleted: false,
    xp: 0,
    streakShields: 2,
    equippedBadgeId: null,
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-11-28T00:00:00.000Z',
  };
  public preferences: UserPreferences = {
    id: 'primary',
    theme: 'dark',
    accent: 'pine',
    selectedModel: 'auto',
    coachingTone: 'analytical',
    aiPrivacy: {
      includeGoals: true,
      includeHabits: true,
      includeTasks: true,
      includeReflections: false,
      includeWorkouts: false,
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
    updatedAt: '2026-11-28T00:00:00.000Z',
  };
  public focusSettings: FocusSettings = {
    id: 'primary',
    distractingSites: [],
    dailyGoalMinutes: 60,
    preferredSessionMinutes: 25,
    breakMinutes: 5,
    focusRoutineSteps: [],
    usageBoundaryNote: '',
  };
  public goals: Goal[] = [];
  public milestones: GoalMilestone[] = [];
  public habits: Habit[] = [];
  public tasks: Task[] = [];
  public calibrationSession: CalibrationSessionState | null = null;
  public dailyAffirmations = new Map<string, DailyAffirmation>();

  async initialize(): Promise<AppDataSnapshot> {
    return this.loadAll();
  }

  async loadAll(): Promise<AppDataSnapshot> {
    const todayAffirmation = Array.from(this.dailyAffirmations.values())[0] ?? null;
    return {
      profile: structuredClone(this.profile),
      preferences: structuredClone(this.preferences),
      habits: structuredClone(this.habits),
      habitLogs: [],
      goals: structuredClone(this.goals),
      milestones: structuredClone(this.milestones),
      tasks: structuredClone(this.tasks),
      calendarEvents: [],
      exercises: [],
      workoutTemplates: [],
      workoutSessions: [],
      meals: [],
      focusSessions: [],
      distractions: [],
      focusSettings: structuredClone(this.focusSettings),
      reflections: [],
      conversations: [],
      messages: [],
      socialSessions: [],
      wellnessEntries: [],
      outfitEntries: [],
      breathingSessions: [],
      challenges: [],
      userAchievements: [],
      progressSnapshots: [],
      calibrationSession: this.calibrationSession ? structuredClone(this.calibrationSession) : null,
      dailyAffirmation: todayAffirmation ? structuredClone(todayAffirmation) : null,
    };
  }

  async getCalibrationSession(): Promise<CalibrationSessionState | null> {
    return this.calibrationSession ? structuredClone(this.calibrationSession) : null;
  }

  async saveCalibrationSession(session: CalibrationSessionState): Promise<void> {
    this.calibrationSession = structuredClone(session);
  }

  async clearCalibrationSession(): Promise<void> {
    this.calibrationSession = null;
  }

  async applyCalibrationWorkspace(bundle: CalibrationWorkspaceBundle): Promise<CalibrationApplyResult> {
    const applied = new Set(this.preferences.appliedCalibrationInitIds ?? []);
    if (applied.has(bundle.initializationId)) {
      this.calibrationSession = structuredClone(bundle.completedSession);
      return { applied: false, alreadyApplied: true, snapshot: await this.loadAll() };
    }

    const existingGoalIds = new Set(this.goals.map((g) => g.id));
    for (const g of bundle.goals) {
      if (!existingGoalIds.has(g.id)) this.goals.push(structuredClone(g));
    }
    const existingMsIds = new Set(this.milestones.map((m) => m.id));
    for (const m of bundle.milestones) {
      if (!existingMsIds.has(m.id)) this.milestones.push(structuredClone(m));
    }
    const existingHabIds = new Set(this.habits.map((h) => h.id));
    for (const h of bundle.habits) {
      if (!existingHabIds.has(h.id)) this.habits.push(structuredClone(h));
    }
    const existingTaskIds = new Set(this.tasks.map((t) => t.id));
    for (const t of bundle.tasks) {
      if (!existingTaskIds.has(t.id)) this.tasks.push(structuredClone(t));
    }

    if (bundle.focusSettingsPatch) {
      this.focusSettings = { ...this.focusSettings, ...bundle.focusSettingsPatch, id: 'primary' };
    }

    applied.add(bundle.initializationId);
    this.preferences = {
      ...this.preferences,
      coachingTone: bundle.preferencesPatch.coachingTone,
      enabledModules: bundle.preferencesPatch.enabledModules,
      appliedCalibrationInitIds: Array.from(applied),
      usingSampleData: false,
    };
    this.profile = {
      ...this.profile,
      ...(bundle.profilePatch.displayName ? { displayName: bundle.profilePatch.displayName } : {}),
      ...(bundle.profilePatch.bio ? { bio: bundle.profilePatch.bio } : {}),
      ...(bundle.profilePatch.focusAreas ? { focusAreas: bundle.profilePatch.focusAreas } : {}),
      onboardingCompleted: true,
    };
    this.calibrationSession = structuredClone(bundle.completedSession);
    return { applied: true, alreadyApplied: false, snapshot: await this.loadAll() };
  }

  async getDailyAffirmation(dateKey: string): Promise<DailyAffirmation | null> {
    const found = this.dailyAffirmations.get(dateKey);
    return found ? structuredClone(found) : null;
  }

  async saveDailyAffirmation(item: DailyAffirmation): Promise<void> {
    this.dailyAffirmations.set(item.date, structuredClone(item));
  }

  async saveProfile(p: UserProfile) { this.profile = structuredClone(p); }
  async savePreferences(p: UserPreferences) { this.preferences = structuredClone(p); }
  async upsertHabit(h: Habit) { this.habits.push(structuredClone(h)); }
  async deleteHabit() {}
  async upsertHabitLog() {}
  async deleteHabitLog() {}
  async upsertGoal(g: Goal) { this.goals.push(structuredClone(g)); }
  async deleteGoal() {}
  async upsertMilestone(m: GoalMilestone) { this.milestones.push(structuredClone(m)); }
  async deleteMilestone() {}
  async upsertTask(t: Task) { this.tasks.push(structuredClone(t)); }
  async bulkUpsertTasks() {}
  async deleteTask() {}
  async upsertCalendarEvent() {}
  async deleteCalendarEvent() {}
  async upsertExercise() {}
  async upsertWorkoutTemplate() {}
  async deleteWorkoutTemplate() {}
  async upsertWorkoutSession() {}
  async deleteWorkoutSession() {}
  async upsertMeal() {}
  async deleteMeal() {}
  async upsertFocusSession() {}
  async upsertDistraction() {}
  async saveFocusSettings(s: FocusSettings) { this.focusSettings = structuredClone(s); }
  async upsertReflection() {}
  async deleteReflection() {}
  async upsertConversation() {}
  async deleteConversation() {}
  async upsertMessage() {}
  async clearAllAIHistory() {}
  async upsertSocialSession() {}
  async deleteSocialSession() {}
  async upsertWellnessEntry() {}
  async deleteWellnessEntry() {}
  async upsertOutfitEntry() {}
  async deleteOutfitEntry() {}
  async upsertBreathingSession() {}
  async upsertChallenge() {}
  async deleteChallenge() {}
  async unlockAchievements() {}
  async upsertProgressSnapshot() {}
  async seedStarterSampleData() { return this.loadAll(); }
  async replaceAllData() { return this.loadAll(); }
  async resetAllData() { return this.loadAll(); }
}

function createReadyCalibrationSession(): CalibrationSessionState {
  const base = createInitialCalibrationSession(
    'Jordan',
    'analytical',
    Date.UTC(2026, 10, 28, 12, 0, 0),
  );
  return {
    ...base,
    stage: 'conversation',
    readyForReview: true,
    completedTopics: ['primary_focus', 'goals_timeline', 'daily_rhythm', 'habits_style'],
    messages: [
      {
        id: 'cal-ai-1',
        role: 'assistant',
        content: 'What is your top priority over the next 30 days?',
        topicId: 'primary_focus',
        createdAt: '2026-11-28T12:00:00.000Z',
      },
      {
        id: 'cal-user-1',
        role: 'user',
        content: 'Ship Meridian v2 architecture with a 90-minute morning focus block and protect sleep.',
        topicId: 'primary_focus',
        createdAt: '2026-11-28T12:01:00.000Z',
      },
    ],
  };
}

interface TestHarness {
  baseUrl: string;
  calibrationService: CalibrationService;
  aiService: AIService;
  localRouter: LocalAIRoutingService;
  quotaManager: GeminiQuotaManager;
  repository: InMemoryPlanRepository;
  clientDiagnostics: AIGenerationFallbackDiagnostic[];
  serverDiagnostics: AIGenerateDiagnosticEvent[];
  close: () => Promise<void>;
}

async function createEndToEndHarness(options: {
  env?: Record<string, string | undefined>;
  generateTimeoutMs?: number;
  clientTimeoutMs?: number;
  generateContent: (params: Record<string, unknown>) => Promise<{
    text?: string;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
  }>;
}): Promise<TestHarness> {
  const env = options.env ?? {};
  const quotaManager = new GeminiQuotaManager({ env });
  const vault = new ServerCredentialVault();
  const serverDiagnostics: AIGenerateDiagnosticEvent[] = [];
  const clientDiagnostics: AIGenerationFallbackDiagnostic[] = [];

  const mockGeminiClient: GeminiClientLike = {
    models: {
      generateContent: options.generateContent,
      generateContentStream: async () => {
        throw new Error('Streaming not expected in plan generation tests');
      },
    },
  };

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  const { router: aiRouter } = createAIApiRouter({
    vault,
    quotaManager,
    createGeminiClient: () => mockGeminiClient,
    generateTimeoutMs: options.generateTimeoutMs ?? 500,
    complexGenerateTimeoutMs: options.generateTimeoutMs ?? 500,
    onGenerateDiagnostic: (evt) => serverDiagnostics.push(evt),
  });
  app.use('/api/ai', aiRouter);

  const server = await new Promise<import('http').Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  // Simple cookie jar so HttpOnly meridian_ai_sid cookie persists across requests
  let cookieHeader = '';
  const fetchWithCookies: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    if (cookieHeader) {
      headers.set('cookie', cookieHeader);
    }
    const res = await fetch(input, { ...init, headers });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      cookieHeader = setCookie.split(';')[0];
    }
    return res;
  };

  const provider = new HttpGeminiProvider({
    baseUrl,
    generateTimeoutMs: options.clientTimeoutMs ?? 5_000,
    fetchImpl: fetchWithCookies,
  });

  // Save a session Gemini API key into server RAM vault (never persisted client-side)
  await provider.saveConfig({
    provider: 'gemini',
    geminiApiKey: FAKE_GEMINI_KEY,
  });

  const localRouter = new LocalAIRoutingService({
    env,
    sleep: async () => {},
  });
  const aiService = new AIService(provider, localRouter, {
    onGenerationDiagnostic: (evt) => clientDiagnostics.push(evt),
  });
  const repository = new InMemoryPlanRepository();
  const calibrationService = new CalibrationService(repository, aiService);

  return {
    baseUrl,
    calibrationService,
    aiService,
    localRouter,
    quotaManager,
    repository,
    clientDiagnostics,
    serverDiagnostics,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe('Plan Generation Model Fallback Pipeline (End-to-End)', () => {
  it('1. Primary model succeeds -> completes in 1 attempt with no fallback and LOW thinking level', async () => {
    const calls: Array<{ model: string; thinkingLevel?: unknown }> = [];
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const harness = await createEndToEndHarness({
      generateContent: async (params) => {
        const cfg = params.config as Record<string, unknown> | undefined;
        const thinkingCfg = cfg?.thinkingConfig as Record<string, unknown> | undefined;
        calls.push({ model: String(params.model), thinkingLevel: thinkingCfg?.thinkingLevel });
        return {
          text: validJson,
          usageMetadata: { promptTokenCount: 250, candidatesTokenCount: 180, totalTokenCount: 430 },
        };
      },
    });

    try {
      const session = createReadyCalibrationSession();
      const res = await harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' });
      assert.equal(calls.length, 1);
      assert.equal(calls[0].model, 'gemini-3.8-flash');
      assert.equal(calls[0].thinkingLevel, 'LOW');
      assert.equal(res.retriedCorrection, false);
      assert.equal(res.result.goals[0].title, 'Launch Meridian v2 Architecture');
      assert.equal(res.session.stage, 'review');

      assert.equal(harness.clientDiagnostics.length, 1);
      assert.equal(harness.clientDiagnostics[0].completionStatus, 'succeeded');
      assert.equal(harness.clientDiagnostics[0].attemptNumber, 1);
      assert.equal(harness.clientDiagnostics[0].selectedFallbackModel, undefined);

      // Ensure zero secrets or private user text leak into diagnostics
      const serialized = JSON.stringify({
        client: harness.clientDiagnostics,
        server: harness.serverDiagnostics,
      });
      assert.ok(!serialized.includes(FAKE_GEMINI_KEY));
      assert.ok(!serialized.includes('Ship Meridian v2 architecture'));
    } finally {
      await harness.close();
    }
  });

  it('2. Primary model times out -> aborts upstream and succeeds on compatible secondary Flash model', async () => {
    const calls: string[] = [];
    let primaryUpstreamAborted = false;
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const harness = await createEndToEndHarness({
      generateTimeoutMs: 120,
      generateContent: async (params) => {
        const model = String(params.model);
        calls.push(model);
        if (model === 'gemini-3.8-flash') {
          const signal = (params.config as { abortSignal?: AbortSignal } | undefined)?.abortSignal;
          return new Promise((_resolve, reject) => {
            signal?.addEventListener('abort', () => {
              primaryUpstreamAborted = true;
              const abortErr = new Error('Aborted due to server timeout');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          });
        }
        return {
          text: validJson,
          usageMetadata: { promptTokenCount: 260, candidatesTokenCount: 190, totalTokenCount: 450 },
        };
      },
    });

    try {
      const session = createReadyCalibrationSession();
      const res = await harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' });

      assert.deepEqual(calls, ['gemini-3.8-flash', 'gemini-3.6-flash']);
      assert.equal(primaryUpstreamAborted, true, 'Timed-out upstream Gemini request must receive abortSignal');
      assert.equal(res.session.stage, 'review');
      assert.equal(res.result.calibrationComplete, true);

      // Verify structured fallback observability on both client & server
      assert.equal(harness.clientDiagnostics.length, 2);
      assert.equal(harness.clientDiagnostics[0].completionStatus, 'retrying_fallback');
      assert.equal(harness.clientDiagnostics[0].errorCategory, 'timeout');
      assert.equal(harness.clientDiagnostics[0].upstreamStatus, 504);
      assert.equal(harness.clientDiagnostics[1].completionStatus, 'succeeded');
      assert.equal(harness.clientDiagnostics[1].primaryModel, 'gemini-3.8-flash');
      assert.equal(harness.clientDiagnostics[1].selectedFallbackModel, 'gemini-3.6-flash');
      assert.equal(harness.clientDiagnostics[1].fallbackReason, 'primary_timeout');
      assert.equal(harness.clientDiagnostics[0].requestId, harness.clientDiagnostics[1].requestId);

      assert.equal(harness.serverDiagnostics.length, 2);
      assert.equal(harness.serverDiagnostics[0].errorCategory, 'timeout');
      assert.equal(harness.serverDiagnostics[0].errorOrigin, 'gemini_upstream');
      assert.equal(harness.serverDiagnostics[1].routedViaFallback, true);
      assert.equal(harness.serverDiagnostics[1].selectedFallbackModel, 'gemini-3.6-flash');

      // Zero secret leakage
      const serialized = JSON.stringify({
        client: harness.clientDiagnostics,
        server: harness.serverDiagnostics,
      });
      assert.ok(!serialized.includes(FAKE_GEMINI_KEY));
    } finally {
      await harness.close();
    }
  });

  it('3. Primary times out and first fallback fails (503) -> third compatible Flash model succeeds', async () => {
    const calls: string[] = [];
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const harness = await createEndToEndHarness({
      env: { MERIDIAN_GEMINI_ENABLE_MODELS: 'gemini-3-flash-preview' },
      generateTimeoutMs: 100,
      generateContent: async (params) => {
        const model = String(params.model);
        calls.push(model);
        if (model === 'gemini-3.8-flash') {
          return new Promise(() => {}); // hangs until server timeout
        }
        if (model === 'gemini-3.6-flash') {
          throw new Error('503 UNAVAILABLE: backend temporarily overloaded');
        }
        return {
          text: validJson,
          usageMetadata: { promptTokenCount: 240, candidatesTokenCount: 170, totalTokenCount: 410 },
        };
      },
    });

    try {
      const session = createReadyCalibrationSession();
      const res = await harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' });
      assert.deepEqual(calls, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3-flash-preview']);
      assert.equal(res.session.stage, 'review');
      assert.equal(harness.clientDiagnostics.at(-1)?.completionStatus, 'succeeded');
      assert.equal(harness.clientDiagnostics.at(-1)?.attemptNumber, 3);
      assert.equal(harness.clientDiagnostics.at(-1)?.selectedFallbackModel, 'gemini-3-flash-preview');
    } finally {
      await harness.close();
    }
  });

  it('4. All eligible compatible models fail -> returns actionable error without downgrading to Flash Lite', async () => {
    const calls: string[] = [];

    const harness = await createEndToEndHarness({
      generateTimeoutMs: 100,
      generateContent: async (params) => {
        const model = String(params.model);
        calls.push(model);
        if (model === 'gemini-3.8-flash') {
          return new Promise(() => {}); // times out
        }
        throw new Error('503 UNAVAILABLE: upstream overloaded');
      },
    });

    try {
      const session = createReadyCalibrationSession();
      await assert.rejects(
        () => harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' }),
        (err: unknown) => {
          assert.ok(err instanceof AIError);
          assert.equal(err.code, 'SERVICE_UNAVAILABLE');
          assert.match(err.message, /No other compatible fallback model|busy|unreachable/i);
          return true;
        },
      );

      // Must only attempt Flash models (never downgrade complex plan synthesis to Flash Lite)
      assert.deepEqual(calls, ['gemini-3.8-flash', 'gemini-3.6-flash']);
      assert.ok(!calls.some((m) => m.includes('lite')));
      // Conversation preserved in repository with error recorded
      assert.equal(harness.repository.calibrationSession?.messages.length, session.messages.length);
      assert.equal(harness.repository.calibrationSession?.stage, 'conversation');
    } finally {
      await harness.close();
    }
  });

  it('5. No compatible fallback exists (only 1 Flash model enabled) -> fails clearly after 1 attempt without looping', async () => {
    const calls: string[] = [];

    const harness = await createEndToEndHarness({
      env: { MERIDIAN_GEMINI_DISABLE_MODELS: 'gemini-3.6-flash' },
      generateTimeoutMs: 100,
      generateContent: async (params) => {
        calls.push(String(params.model));
        return new Promise(() => {}); // times out
      },
    });

    try {
      const session = createReadyCalibrationSession();
      await assert.rejects(
        () => harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' }),
        (err: unknown) => {
          assert.ok(err instanceof AIError);
          assert.equal(err.code, 'TIMEOUT');
          assert.match(err.message, /timed out/i);
          assert.match(err.message, /No other compatible fallback model/i);
          return true;
        },
      );

      assert.deepEqual(calls, ['gemini-3.8-flash']);
      assert.equal(calls.length, 1);
    } finally {
      await harness.close();
    }
  });

  it('6. Never selects the same failed model twice in one request and prefers healthy sibling on retry', async () => {
    const calls: string[] = [];
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const harness = await createEndToEndHarness({
      generateTimeoutMs: 100,
      generateContent: async (params) => {
        const model = String(params.model);
        calls.push(model);
        if (model === 'gemini-3.8-flash') {
          return new Promise(() => {}); // always times out
        }
        if (calls.length === 2) {
          // Fail the 2nd attempt on first user try so user clicks Retry next
          throw new Error('503 UNAVAILABLE');
        }
        return {
          text: validJson,
          usageMetadata: { promptTokenCount: 240, candidatesTokenCount: 160, totalTokenCount: 400 },
        };
      },
    });

    try {
      const session = createReadyCalibrationSession();
      await assert.rejects(() =>
        harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' }),
      );
      // Within first request: 2 distinct models, zero duplicates
      assert.deepEqual(calls, ['gemini-3.8-flash', 'gemini-3.6-flash']);

      // Simulate healthy recovery on 3.6-flash via a separate test check:
      // Resetting 3.6-flash to healthy while 3.8-flash stays degraded must prefer 3.6-flash first on retry
      const states = await harness.localRouter.getLocalQuotaStatus();
      assert.equal(states.models['gemini-3.8-flash'].healthStatus, 'degraded');

      // Now run a fresh harness where 3.8-flash times out once and 3.6-flash succeeds,
      // then verify the next preferStrongestVerified request picks healthy 3.6-flash first!
      const retryCalls: string[] = [];
      const h2 = await createEndToEndHarness({
        generateTimeoutMs: 100,
        generateContent: async (params) => {
          const model = String(params.model);
          retryCalls.push(model);
          if (model === 'gemini-3.8-flash') {
            return new Promise(() => {});
          }
          return { text: validJson };
        },
      });
      try {
        await h2.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' });
        await h2.calibrationService.synthesizeCalibrationPlan({
          session: { ...session, initializationId: 'cal-init-second-check' },
          todayKey: '2026-11-28',
        });
        // Run 1: 3.8 timed out -> fell back to 3.6. Run 2: healthy 3.6 chosen immediately (never hits timing-out 3.8 first!)
        assert.deepEqual(retryCalls, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.6-flash']);
      } finally {
        await h2.close();
      }
    } finally {
      await harness.close();
    }
  });

  it('7. User cancellation stops remaining fallback attempts immediately and aborts server upstream call', async () => {
    const calls: string[] = [];
    let upstreamAbortObserved = false;

    const harness = await createEndToEndHarness({
      generateTimeoutMs: 3_000,
      generateContent: async (params) => {
        calls.push(String(params.model));
        const signal = (params.config as { abortSignal?: AbortSignal } | undefined)?.abortSignal;
        return new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            upstreamAbortObserved = true;
            const err = new Error('Client aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      },
    });

    try {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 80);

      const session = createReadyCalibrationSession();
      await assert.rejects(
        () =>
          harness.calibrationService.synthesizeCalibrationPlan({
            session,
            todayKey: '2026-11-28',
            signal: controller.signal,
          }),
        (err: unknown) => {
          assert.ok(err instanceof AIError);
          assert.equal(err.code, 'CANCELLED');
          return true;
        },
      );

      // Give server socket close event a brief tick to settle
      await new Promise((r) => setTimeout(r, 80));
      assert.deepEqual(calls, ['gemini-3.8-flash']);
      assert.equal(upstreamAbortObserved, true, 'Client cancellation must propagate abortSignal to upstream provider');
      assert.equal(harness.clientDiagnostics.at(-1)?.completionStatus, 'cancelled');
      assert.equal(harness.serverDiagnostics.at(-1)?.completionStatus, 'cancelled');
      assert.equal(harness.serverDiagnostics.at(-1)?.errorCategory, 'cancelled');
    } finally {
      await harness.close();
    }
  });

  it('8. HTTP 429 respects Retry-After quota and cooldown state while falling back to healthy sibling', async () => {
    const calls: string[] = [];
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const harness = await createEndToEndHarness({
      generateContent: async (params) => {
        const model = String(params.model);
        calls.push(model);
        if (model === 'gemini-3.8-flash') {
          throw new Error('429 RESOURCE_EXHAUSTED: rate limit exceeded, retryDelay: "25s"');
        }
        return {
          text: validJson,
          usageMetadata: { promptTokenCount: 210, candidatesTokenCount: 150, totalTokenCount: 360 },
        };
      },
    });

    try {
      const session = createReadyCalibrationSession();
      const first = await harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' });
      assert.equal(first.session.stage, 'review');
      assert.deepEqual(calls, ['gemini-3.8-flash', 'gemini-3.6-flash']);

      // Verify per-model cooldown state honors Retry-After on 3.8-flash ONLY
      const localQuota = await harness.localRouter.getLocalQuotaStatus();
      assert.equal(localQuota.models['gemini-3.8-flash'].cooldownActive, true);
      assert.ok(localQuota.models['gemini-3.8-flash'].cooldownRemainingMs >= 20_000);
      assert.equal(localQuota.models['gemini-3.6-flash'].cooldownActive, false);

      // Subsequent request skips cooling-down 3.8-flash and routes directly to healthy 3.6-flash
      await harness.calibrationService.synthesizeCalibrationPlan({
        session: { ...session, initializationId: 'cal-init-after-429' },
        todayKey: '2026-11-28',
      });
      assert.deepEqual(calls, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.6-flash']);
    } finally {
      await harness.close();
    }
  });

  it('9. Invalid API key (AUTH_ERROR) terminates immediately without retrying other models', async () => {
    const calls: string[] = [];

    const harness = await createEndToEndHarness({
      generateContent: async (params) => {
        calls.push(String(params.model));
        throw new Error('401 API_KEY_INVALID: API key not valid.');
      },
    });

    try {
      const session = createReadyCalibrationSession();
      await assert.rejects(
        () => harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' }),
        (err: unknown) => {
          assert.ok(err instanceof AIError);
          assert.equal(err.code, 'AUTH_ERROR');
          assert.equal(err.retryable, false);
          return true;
        },
      );

      assert.deepEqual(calls, ['gemini-3.8-flash']);
      assert.equal(calls.length, 1);
      // Auth error must not burn daily RPD count on local or server router
      const localQuota = await harness.localRouter.getLocalQuotaStatus();
      assert.equal(localQuota.models['gemini-3.8-flash'].rpdUsed, 0);
      const serverQuota = harness.quotaManager.getQuotaSnapshot();
      assert.equal(serverQuota.models['gemini-3.8-flash'].rpdUsed, 0);
    } finally {
      await harness.close();
    }
  });

  it('10. Structured plan output remains strictly Zod-validated with bounded max-1 correction repair', async () => {
    const calls: string[] = [];
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const harness = await createEndToEndHarness({
      generateContent: async (params) => {
        calls.push(String(params.model));
        if (calls.length === 1) {
          // Markdown-fenced JSON violates strict no-fence schema check
          return { text: '```json\n{"schemaVersion":"1.0"}\n```' };
        }
        return { text: validJson };
      },
    });

    try {
      const session = createReadyCalibrationSession();
      const res = await harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' });
      assert.equal(res.retriedCorrection, true);
      assert.equal(res.result.calibrationComplete, true);
      assert.equal(calls.length, 2);
    } finally {
      await harness.close();
    }

    // Also verify double invalid output stops cleanly without infinite model-switching loop
    const invalidCalls: string[] = [];
    const badHarness = await createEndToEndHarness({
      generateContent: async (params) => {
        invalidCalls.push(String(params.model));
        return { text: 'not valid json at all' };
      },
    });
    try {
      const session = createReadyCalibrationSession();
      await assert.rejects(
        () => badHarness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' }),
        (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
      );
      assert.equal(invalidCalls.length, 2, 'Must execute exactly 1 primary + 1 correction attempt, never looping');
    } finally {
      await badHarness.close();
    }
  });

  it('11. Retried and concurrent plan generations preserve initializationId and never create duplicate workspace records', async () => {
    let upstreamCount = 0;
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const harness = await createEndToEndHarness({
      generateTimeoutMs: 120,
      generateContent: async (params) => {
        upstreamCount += 1;
        const model = String(params.model);
        if (model === 'gemini-3.8-flash') {
          return new Promise(() => {}); // primary times out
        }
        await new Promise((r) => setTimeout(r, 40));
        return { text: validJson };
      },
    });

    try {
      const session = createReadyCalibrationSession();

      // Fire two overlapping synthesis calls concurrently for the same calibration session
      const [firstRes, concurrentRes] = await Promise.all([
        harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' }),
        harness.calibrationService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-28' }),
      ]);

      // Deduplicated: only 1 primary timeout + 1 fallback success (2 total upstream calls, not 4)
      assert.equal(upstreamCount, 2);
      assert.equal(firstRes.session.initializationId, session.initializationId);
      assert.equal(concurrentRes.session.initializationId, session.initializationId);

      // Commit workspace twice (simulating retry / duplicate confirmation click)
      const commit1 = await harness.calibrationService.initializeWorkspaceFromCalibration({
        session: firstRes.session,
        plan: firstRes.result,
        todayKey: '2026-11-28',
      });
      const commit2 = await harness.calibrationService.initializeWorkspaceFromCalibration({
        session: firstRes.session,
        plan: firstRes.result,
        todayKey: '2026-11-28',
      });

      assert.equal(commit1.applied, true);
      assert.equal(commit1.alreadyApplied, false);
      assert.equal(commit2.applied, false);
      assert.equal(commit2.alreadyApplied, true);
      assert.equal(harness.repository.goals.length, 1);
      assert.equal(harness.repository.milestones.length, 2);
      assert.equal(harness.repository.habits.length, 1);
      assert.equal(harness.repository.tasks.length, 1);
    } finally {
      await harness.close();
    }
  });
});
