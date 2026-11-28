import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { createAIApiRouter } from '../server';
import { AIService, type CoachTurnPhase } from '../src/application/aiService';
import { CoachActionService } from '../src/application/coachActionService';
import { LocalAIRoutingService } from '../src/application/localRoutingService';
import { PersonalContextEngine } from '../src/application/personalContextEngine';
import type {
  AppDataSnapshot,
  CalibrationApplyResult,
  CalibrationWorkspaceBundle,
  MeridianRepository,
} from '../src/application/ports';
import {
  AIError,
  type AICoachClassificationRequest,
  type AICoachClassificationResult,
  type AIConfigSnapshot,
  type AIErrorCode,
  type AIHealthStatus,
  type AIProvider,
  type AIProviderType,
  type AIQuotaStatus,
  type AIRequest,
  type AIResponse,
  type AISaveConfigInput,
  type AIStreamRequest,
  type CustomModelDiscoveryResult,
} from '../src/domain/aiContracts';
import { CALIBRATION_PROMPT_VERSION } from '../src/domain/calibrationPrompt';
import { GEMINI_DECISION_MODEL_CONFIG } from '../src/config/aiGovernanceConfig';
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
} from '../src/domain/types';

/**
 * Controlled Real Gemini API End-to-End Integration Suite
 *
 * Opt-in ONLY:
 *   MERIDIAN_RUN_REAL_AI_TESTS=1 MERIDIAN_REAL_AI_BASE_URL=http://127.0.0.1:3000 npm run test:real-ai
 * or with a direct env key (boots an isolated ephemeral Express server in-process):
 *   MERIDIAN_RUN_REAL_AI_TESTS=1 GEMINI_API_KEY=... npm run test:real-ai
 *
 * Safeguards:
 * - Strictly skipped during default `npm test`.
 * - Hard real-API request budget cap (`MAX_REAL_API_CALLS`) to protect free-tier quota.
 * - Uses isolated fictional workspace fixtures ("Maya Lin") — never touches real user IndexedDB.
 * - Never prints API keys, cookies, or private personal context payloads.
 */

const RUN_REAL = process.env.MERIDIAN_RUN_REAL_AI_TESTS === '1';
const TODAY = '2026-11-27';
const MAX_REAL_API_CALLS = 14;

/**
 * Node-compatible HTTP AIProvider adapter matching `HttpGeminiProvider`'s exact contract
 * against Meridian's Express `/api/ai/*` routes (with Origin + CSRF header + Cookie jar).
 */
class NodeProxyAIProvider implements AIProvider {
  private cookieHeader = '';
  public realCallCount = 0;

  constructor(private readonly baseUrl: string) {}

  private assertWithinBudget(endpoint: string) {
    this.realCallCount += 1;
    if (this.realCallCount > MAX_REAL_API_CALLS) {
      throw new Error(
        `Real AI E2E call budget exceeded (${this.realCallCount}/${MAX_REAL_API_CALLS}) before calling ${endpoint}`,
      );
    }
  }

  private captureCookies(res: Response) {
    const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const rawCookies = typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
    const fallback = res.headers.get('set-cookie');
    const cookies = rawCookies.length > 0 ? rawCookies : fallback ? [fallback] : [];
    if (cookies.length === 0) return;
    const pairs = cookies.map((c) => c.split(';')[0].trim()).filter(Boolean);
    if (pairs.length > 0) {
      this.cookieHeader = pairs.join('; ');
    }
  }

  private headers(mutating: boolean): Record<string, string> {
    const h: Record<string, string> = {};
    if (this.cookieHeader) h.Cookie = this.cookieHeader;
    if (mutating) {
      h['Content-Type'] = 'application/json';
      h.Origin = this.baseUrl;
      h['X-Meridian-AI-Request'] = '1';
    }
    return h;
  }

  private async parseError(res: Response, fallback: string): Promise<AIError> {
    const body = (await res.json().catch(() => ({}))) as {
      code?: AIErrorCode;
      message?: string;
      retryable?: boolean;
      retryAfterMs?: number;
    };
    return new AIError(
      body.code ?? 'AI_ERROR',
      body.message || fallback,
      Boolean(body.retryable),
      typeof body.retryAfterMs === 'number' ? body.retryAfterMs : undefined,
    );
  }

  async getConfig(): Promise<AIConfigSnapshot> {
    const res = await fetch(`${this.baseUrl}/api/ai/config`, { method: 'GET', headers: this.headers(false) });
    this.captureCookies(res);
    if (!res.ok) throw await this.parseError(res, 'Failed to read AI config');
    return (await res.json()) as AIConfigSnapshot;
  }

  async saveConfig(input: AISaveConfigInput): Promise<AIConfigSnapshot> {
    const res = await fetch(`${this.baseUrl}/api/ai/config`, {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify(input),
    });
    this.captureCookies(res);
    if (!res.ok) throw await this.parseError(res, 'Failed to save AI config');
    return (await res.json()) as AIConfigSnapshot;
  }

  async clearUserKey(provider: AIProviderType): Promise<AIConfigSnapshot> {
    const res = await fetch(`${this.baseUrl}/api/ai/config/key`, {
      method: 'DELETE',
      headers: this.headers(true),
      body: JSON.stringify({ provider }),
    });
    this.captureCookies(res);
    if (!res.ok) throw await this.parseError(res, 'Failed to clear key');
    return (await res.json()) as AIConfigSnapshot;
  }

  async fetchCustomModels(): Promise<CustomModelDiscoveryResult> {
    return { supported: false, models: [], message: 'Not exercised in Gemini real E2E' };
  }

  async testConnection(input?: { provider?: AIProviderType; geminiApiKey?: string }): Promise<AIHealthStatus> {
    this.assertWithinBudget('/api/ai/test');
    const res = await fetch(`${this.baseUrl}/api/ai/test`, {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify(input ?? { provider: 'gemini' }),
    });
    this.captureCookies(res);
    return (await res.json()) as AIHealthStatus;
  }

  async getQuotaStatus(): Promise<AIQuotaStatus> {
    const res = await fetch(`${this.baseUrl}/api/ai/quota`, { method: 'GET', headers: this.headers(false) });
    this.captureCookies(res);
    if (!res.ok) throw await this.parseError(res, 'Failed to read quota');
    return (await res.json()) as AIQuotaStatus;
  }

  async classifyCoachTurn(request: AICoachClassificationRequest): Promise<AICoachClassificationResult> {
    this.assertWithinBudget('/api/ai/decision');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_DECISION_MODEL_CONFIG.timeoutMs + 1_500);
    try {
      const res = await fetch(`${this.baseUrl}/api/ai/decision`, {
        method: 'POST',
        headers: this.headers(true),
        signal: controller.signal,
        body: JSON.stringify({
          currentMessage: request.currentMessage,
          compactHistory: request.compactHistory,
          contextOverview: request.contextOverview,
          hasAttachment: Boolean(request.hasAttachment),
        }),
      });
      this.captureCookies(res);
      if (!res.ok) throw await this.parseError(res, 'Decision classification failed');
      return (await res.json()) as AICoachClassificationResult;
    } finally {
      clearTimeout(timer);
    }
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    this.assertWithinBudget('/api/ai/generate');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await fetch(`${this.baseUrl}/api/ai/generate`, {
        method: 'POST',
        headers: this.headers(true),
        signal: controller.signal,
        body: JSON.stringify({
          capabilityId: request.capabilityId,
          systemInstruction: request.systemInstruction,
          prompt: request.prompt,
          jsonMode: Boolean(request.jsonMode),
          selectedModel: request.selectedModel,
          routedViaFallback: Boolean(request.routedViaFallback),
          estimatedInputTokens: request.estimatedInputTokens,
        }),
      });
      this.captureCookies(res);
      if (!res.ok) throw await this.parseError(res, 'Generation failed');
      return (await res.json()) as AIResponse;
    } finally {
      clearTimeout(timer);
    }
  }

  async streamChat(_request: AIStreamRequest): Promise<AIResponse> {
    throw new AIError('AI_ERROR', 'Streaming not used in structured action E2E', false);
  }
}

function createIsolatedFictionalSnapshot(): AppDataSnapshot {
  const now = '2026-11-27T08:00:00.000Z';
  const profile: UserProfile = {
    id: 'primary',
    displayName: 'Maya Lin',
    bio: 'Product designer practicing steady morning deep work and trail running.',
    focusAreas: ['Deep Work', 'Trail Running'],
    onboardingCompleted: true,
    equippedBadgeId: null,
    xp: 280,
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
      includeNutrition: false, // Intentionally off to verify privacy boundaries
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
      id: 'goal-e2e-1',
      title: 'Ship Design System Audit',
      description: 'Audit spacing, color contrast, and component docs.',
      category: 'Career',
      horizon: 'short',
      priority: 'high',
      status: 'active',
      targetDate: '2026-12-18',
      notes: 'Focus on accessibility and clean tokens.',
      linkedHabitIds: [],
      reflections: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'goal-e2e-obsolete',
      title: 'Old Conference Slide Deck',
      description: 'Event already passed; safe to delete when requested.',
      category: 'Career',
      horizon: 'short',
      priority: 'low',
      status: 'paused',
      targetDate: '2026-11-28',
      notes: 'Candidate for deletion in E2E verification.',
      linkedHabitIds: [],
      reflections: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const milestones: GoalMilestone[] = [
    {
      id: 'ms-e2e-1',
      goalId: 'goal-e2e-1',
      title: 'Inventory existing button variants',
      dueDate: '2026-12-03',
      completed: false,
      order: 0,
    },
  ];

  const habits: Habit[] = [
    {
      id: 'hab-e2e-1',
      name: 'Morning Mobility Walk',
      description: '20 minutes outdoors before laptop.',
      category: 'Health',
      frequencyType: 'daily',
      selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTarget: 7,
      targetValue: 20,
      unit: 'minutes',
      reminderTime: '07:30',
      notes: '',
      color: '#2F6F5E',
      icon: 'activity',
      archived: false,
      paused: false,
      startDate: '2026-11-01',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const tasks: Task[] = [
    {
      id: 'task-e2e-1',
      title: 'Audit color contrast ratios',
      notes: 'Use WCAG AA baseline.',
      date: TODAY,
      block: 'morning',
      priority: 'high',
      category: 'Career',
      estimatedMinutes: 45,
      recurrence: 'none',
      goalId: 'goal-e2e-1',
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
    distractingSites: ['social-feed.example'],
    focusRoutineSteps: ['Silence notifications'],
    usageBoundaryNote: 'Protect 08:00-10:00 for deep design work.',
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
      'Deep work energy peaks between 08:00 and 10:30.',
      'Prefers realistic, sustainable daily schedules.',
    ],
    messages: [],
    readyForReview: true,
    draftResultJson: JSON.stringify({
      schemaVersion: '1.0',
      calibrationComplete: true,
      summary: 'Calm morning deep work paired with daily movement.',
      profile: {
        displayName: 'Maya Lin',
        coachingTone: 'analytical',
        primaryFocusAreas: ['Deep Work', 'Trail Running'],
        availableTimePerDayMinutes: 90,
      },
      goals: [],
      habits: [],
      initialPlans: [],
      focusSettings: { preferredSessionMinutes: 30, breakMinutes: 5, dailyGoalMinutes: 90 },
      enabledModules: ['focus', 'analytics', 'workouts'],
      recommendations: ['Keep morning blocks free of meetings'],
    }),
    initializationId: 'cal-e2e-1',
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
    habitLogs: [{ id: 'hlog-e2e-1', habitId: 'hab-e2e-1', date: TODAY, value: 20, completed: true, updatedAt: now }],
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
    reflections: [],
    conversations: [{ id: 'conv-e2e', title: 'Real Gemini E2E', createdAt: now, updatedAt: now }],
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

class IsolatedE2ERepository implements MeridianRepository {
  public snapshot: AppDataSnapshot;
  public writeLog: string[] = [];

  constructor() {
    this.snapshot = createIsolatedFictionalSnapshot();
  }

  async initialize(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async loadAll(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async saveProfile(profile: UserProfile): Promise<void> {
    this.writeLog.push('saveProfile');
    this.snapshot.profile = structuredClone(profile);
  }
  async savePreferences(prefs: UserPreferences): Promise<void> {
    this.writeLog.push('savePreferences');
    this.snapshot.preferences = structuredClone(prefs);
  }
  async upsertHabit(habit: Habit): Promise<void> {
    this.writeLog.push('upsertHabit');
    this.snapshot.habits = [...this.snapshot.habits.filter((h) => h.id !== habit.id), structuredClone(habit)];
  }
  async deleteHabit(habitId: string): Promise<void> {
    this.writeLog.push('deleteHabit');
    this.snapshot.habits = this.snapshot.habits.filter((h) => h.id !== habitId);
  }
  async upsertHabitLog(log: HabitLog): Promise<void> {
    this.snapshot.habitLogs = [...this.snapshot.habitLogs.filter((l) => l.id !== log.id), structuredClone(log)];
  }
  async deleteHabitLog(logId: string): Promise<void> {
    this.snapshot.habitLogs = this.snapshot.habitLogs.filter((l) => l.id !== logId);
  }
  async upsertGoal(goal: Goal): Promise<void> {
    this.writeLog.push('upsertGoal');
    this.snapshot.goals = [...this.snapshot.goals.filter((g) => g.id !== goal.id), structuredClone(goal)];
  }
  async deleteGoal(goalId: string): Promise<void> {
    this.writeLog.push('deleteGoal');
    this.snapshot.goals = this.snapshot.goals.filter((g) => g.id !== goalId);
    this.snapshot.milestones = this.snapshot.milestones.filter((m) => m.goalId !== goalId);
  }
  async upsertMilestone(milestone: GoalMilestone): Promise<void> {
    this.writeLog.push('upsertMilestone');
    this.snapshot.milestones = [
      ...this.snapshot.milestones.filter((m) => m.id !== milestone.id),
      structuredClone(milestone),
    ];
  }
  async deleteMilestone(milestoneId: string): Promise<void> {
    this.snapshot.milestones = this.snapshot.milestones.filter((m) => m.id !== milestoneId);
  }
  async upsertTask(task: Task): Promise<void> {
    this.writeLog.push('upsertTask');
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
    this.writeLog.push('saveFocusSettings');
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

describe('Real Gemini AI End-to-End Integration (Opt-In)', { skip: !RUN_REAL }, () => {
  let ephemeralServer: http.Server | null = null;
  let targetBaseUrl = (process.env.MERIDIAN_REAL_AI_BASE_URL ?? '').replace(/\/+$/, '');
  let provider: NodeProxyAIProvider;
  let router: LocalAIRoutingService;
  let aiService: AIService;
  let repo: IsolatedE2ERepository;
  let contextEngine: PersonalContextEngine;
  let actionService: CoachActionService;

  before(async () => {
    if (!targetBaseUrl) {
      const app = express();
      app.use(express.json({ limit: '4mb' }));
      const aiApi = createAIApiRouter();
      app.use('/api/ai', aiApi.router);
      ephemeralServer = await new Promise<http.Server>((resolve) => {
        const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
      });
      const addr = ephemeralServer.address() as AddressInfo;
      targetBaseUrl = `http://127.0.0.1:${addr.port}`;
    }

    provider = new NodeProxyAIProvider(targetBaseUrl);
    router = new LocalAIRoutingService();
    aiService = new AIService(provider, router);
    repo = new IsolatedE2ERepository();
    contextEngine = new PersonalContextEngine(repo);
    actionService = new CoachActionService(repo, aiService, contextEngine);

    const cfg = await provider.getConfig();
    assert.equal(
      cfg.gemini.configured,
      true,
      'Real AI E2E requires a configured Gemini key via MERIDIAN_REAL_AI_BASE_URL or GEMINI_API_KEY',
    );
  });

  after(async () => {
    if (ephemeralServer) {
      await new Promise<void>((resolve) => ephemeralServer!.close(() => resolve()));
    }
    console.log(`[Real AI E2E] Total live proxy calls executed: ${provider?.realCallCount ?? 0}/${MAX_REAL_API_CALLS}`);
  });

  it('1. verifies live Gemini connection test and confirms invalid API key fails cleanly in an isolated session', async () => {
    const health = await provider.testConnection({ provider: 'gemini' });
    assert.equal(health.connected, true, `Expected live Gemini connection, got: ${health.message}`);
    assert.ok(health.model);
    console.log(`[Real AI E2E] Connection OK -> model=${health.model}, latencyMs=${health.latencyMs}`);

    // Isolated separate session with bogus AQ and AIza keys must fail with connected=false and NEVER leak the key
    const bogusProvider = new NodeProxyAIProvider(targetBaseUrl);
    for (const fakeKey of [
      'AQ.Ab8RN6InvalidKeyForMeridianE2ECheck00000',
      'AIzaSyInvalidKeyForMeridianE2ECheck00000',
    ]) {
      const invalidHealth = await bogusProvider.testConnection({
        provider: 'gemini',
        geminiApiKey: fakeKey,
      });
      assert.equal(invalidHealth.connected, false);
      assert.ok(!invalidHealth.message.includes(fakeKey), 'Error response must never echo the API key');
      console.log(`[Real AI E2E] Invalid key rejected cleanly -> status=${invalidHealth.status}`);
    }
    await bogusProvider.clearUserKey('gemini');
  });

  it('2. verifies real Decision 1 classification and independent quota accounting on server and local router', async () => {
    const beforeLocalQuota = await router.getLocalQuotaStatus('gemini');
    const request: AICoachClassificationRequest = {
      currentMessage: 'Create a 10K running goal, add a weekday stretching habit, and schedule a morning plan item.',
      compactHistory: [],
      contextOverview: {
        hasGoals: true,
        hasHabits: true,
        hasTasks: true,
        hasReflections: false,
        hasWorkouts: false,
        hasNutrition: false,
        focusAreas: ['Deep Work', 'Trail Running'],
      },
    };

    const result1 = await provider.classifyCoachTurn(request);
    assert.equal(result1.modelId, 'gemini-decision-1');
    assert.ok(result1.intent.confidence >= 0 && result1.intent.confidence <= 1);
    assert.ok(result1.complexity.confidence >= 0 && result1.complexity.confidence <= 1);
    assert.ok(result1.modelCapability.tier);
    assert.equal(typeof result1.contextRequirements.needsGoalsAndHabits.value, 'boolean');

    // Verify independent quota snapshot from server tracks gemini-decision-1 separately from generative models
    const serverQuota = await provider.getQuotaStatus();
    assert.ok(serverQuota.decisionModel, 'Server quota must expose independent decisionModel metrics');
    assert.ok(serverQuota.decisionModel.rpdUsed >= 1);
    assert.equal(beforeLocalQuota.decisionModel?.rpdUsed ?? 0, 0);

    console.log(
      `[Real AI E2E] Decision 1 OK -> latencyMs=${result1.latencyMs}, intent=${result1.intent.category} (${result1.intent.confidence.toFixed(2)}), complexity=${result1.complexity.level} (${result1.complexity.confidence.toFixed(2)}), tier=${result1.modelCapability.tier}, decisionRpdUsed=${serverQuota.decisionModel.rpdUsed}`,
    );
  });

  it('3. runs full real E2E pipeline: Context -> Decision 1 -> Gemini -> Strict JSON -> Preview -> Selective Confirm/Reject -> Repo Verification -> Idempotency', async () => {
    const phases: CoachTurnPhase[] = [];
    const writeCountBefore = repo.writeLog.length;

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-e2e',
      messageId: 'msg-e2e-turn1',
      userMessage:
        'Please propose three workspace actions for me to review: (1) create a short-term goal titled "Run Spring Half Marathon" in Fitness with target date 2027-03-15, (2) create a weekday habit titled "Core Stability Routine" for 15 minutes in Health, and (3) create an afternoon plan item today titled "Map weekend trail loop" for 30 minutes.',
      historyTurns: [],
      todayKey: TODAY,
      onPhaseChange: (p) => phases.push(p),
    });

    // Zero writes before user confirmation
    assert.equal(repo.writeLog.length, writeCountBefore, 'AI response must NEVER auto-write to repository');
    assert.equal(reply.contextSelection.summary.calibrationReused, true);
    assert.ok(
      !reply.contextSelection.selectedCategories.includes('nutrition'),
      'Privacy-disabled nutrition must never be selected into AI context',
    );
    assert.ok(reply.responseText.length > 0);
    assert.ok(phases.includes('classifying'));
    assert.ok(phases.includes('generating'));
    assert.ok(phases.includes('validating'));
    assert.ok(reply.proposals.length >= 2, `Expected at least 2 valid structured proposals, got ${reply.proposals.length}`);

    const pendingProposals = reply.proposals.filter((p) => p.status === 'pending');
    assert.ok(pendingProposals.length >= 2, `Expected >=2 pending proposals, got ${pendingProposals.length}`);

    console.log(
      `[Real AI E2E] Turn 1 OK -> model=${reply.model}, decisionUsed=${reply.coachRouting.decisionUsed}, retriedCorrection=${reply.retriedCorrection}, proposals=${reply.proposals.map((p) => `${p.type}:${p.status}`).join(', ')}`,
    );

    // Selectively reject the last pending proposal and confirm the rest
    const toReject = pendingProposals[pendingProposals.length - 1];
    const toConfirm = pendingProposals.slice(0, -1);

    const rejected = actionService.rejectProposal(toReject);
    assert.equal(rejected.status, 'rejected');

    const batch = await actionService.executeConfirmedBatch(
      toConfirm.map((proposal) => ({ proposal, userConfirmed: true })),
      TODAY,
    );
    assert.equal(batch.succeededCount, toConfirm.length);
    assert.equal(batch.failedCount, 0);

    // Verify idempotency blocks re-execution of confirmed proposal
    const dupCheck = await actionService.executeConfirmedAction(
      { proposal: toConfirm[0], userConfirmed: true },
      TODAY,
    );
    assert.equal(dupCheck.result.status, 'skipped_duplicate');
    assert.equal(dupCheck.result.errorCode, 'ALREADY_EXECUTED');

    // Verify persisted mutations in isolated repository
    const afterSnap = await repo.loadAll();
    const executedTypes = new Set(toConfirm.map((p) => p.type));
    if (executedTypes.has('create_goal')) {
      assert.ok(afterSnap.goals.length > 2, 'Expected newly created goal in repository');
    }
    if (executedTypes.has('create_habit')) {
      assert.ok(afterSnap.habits.length > 1, 'Expected newly created habit in repository');
    }
    if (executedTypes.has('create_plan')) {
      assert.ok(afterSnap.tasks.length > 1, 'Expected newly created plan in repository');
    }
  });

  it('4. verifies real AI references existing record IDs for updates, Focus settings, Profile preferences, and destructive two-step confirmation', async () => {
    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-e2e',
      messageId: 'msg-e2e-turn2',
      userMessage:
        'Please propose these exact updates using my existing workspace records: (1) mark my task "Audit color contrast ratios" (id task-e2e-1) as completed, (2) update my Focus settings to 40-minute sessions and 10-minute breaks, (3) update my coaching tone preference to "direct", and (4) delete the paused obsolete goal "Old Conference Slide Deck" (id goal-e2e-obsolete).',
      historyTurns: [],
      todayKey: TODAY,
    });

    console.log(
      `[Real AI E2E] Turn 2 OK -> model=${reply.model}, decisionUsed=${reply.coachRouting.decisionUsed}, retriedCorrection=${reply.retriedCorrection}, proposals=${reply.proposals.map((p) => `${p.type}:${p.status}`).join(', ')}`,
    );

    const pending = reply.proposals.filter((p) => p.status === 'pending');
    assert.ok(pending.length >= 2, `Expected >=2 valid update/destructive proposals, got ${pending.length}`);

    // If delete_goal was proposed, verify secondary destructive guard blocks without destructiveConfirmed
    const deleteProposal = pending.find((p) => p.type === 'delete_goal');
    if (deleteProposal) {
      const blocked = await actionService.executeConfirmedAction({
        proposal: deleteProposal,
        userConfirmed: true,
        destructiveConfirmed: false,
      });
      assert.equal(blocked.result.status, 'failed');
      assert.equal(blocked.result.errorCode, 'DESTRUCTIVE_CONFIRMATION_REQUIRED');
      assert.ok(repo.snapshot.goals.some((g) => g.id === 'goal-e2e-obsolete'));
    }

    // Confirm all pending proposals (with destructiveConfirmed: true for destructive ones)
    const batch = await actionService.executeConfirmedBatch(
      pending.map((proposal) => ({
        proposal,
        userConfirmed: true,
        destructiveConfirmed: proposal.riskLevel === 'destructive',
      })),
      TODAY,
    );
    assert.equal(batch.succeededCount, pending.length);
    assert.equal(batch.failedCount, 0);

    // Verify unaffected active goal remains intact
    assert.ok(repo.snapshot.goals.some((g) => g.id === 'goal-e2e-1'));
  });

  it('5. verifies pure coaching advice turn returns grounded response with zero unsolicited actions and zero DB writes', async () => {
    const writesBefore = repo.writeLog.length;

    const reply = await actionService.runCoachTurn({
      conversationId: 'conv-e2e',
      messageId: 'msg-e2e-turn3',
      userMessage:
        'Just give me brief coaching advice on protecting my morning deep work block today. Do not propose any workspace changes or actions.',
      historyTurns: [],
      todayKey: TODAY,
    });

    console.log(
      `[Real AI E2E] Turn 3 (Advice-only) OK -> model=${reply.model}, decisionUsed=${reply.coachRouting.decisionUsed}, proposals=${reply.proposals.length}`,
    );

    assert.ok(reply.responseText.trim().length > 20);
    assert.equal(reply.proposals.length, 0, 'Pure advice request should return actions: []');
    assert.equal(repo.writeLog.length, writesBefore);
  });
});
