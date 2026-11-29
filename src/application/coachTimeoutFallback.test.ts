import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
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
import { AIError, type AIGenerationFallbackDiagnostic } from '../domain/aiContracts';
import { DirectBrowserAIProvider, type LocalKeyStorageLike } from '../infrastructure/ai/directBrowserAIProvider';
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

const TODAY = '2026-11-29';
const SYNTHETIC_KEY = ['AI', 'za', 'SyTimeoutFallbackTestKey000001'].join('');

function createMemoryStorage(): LocalKeyStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function createSnapshot(): AppDataSnapshot {
  const now = '2026-11-29T09:00:00.000Z';
  const profile: UserProfile = {
    id: 'primary',
    displayName: 'Maya',
    bio: 'Focused daily rhythm.',
    focusAreas: ['Deep Work'],
    onboardingCompleted: true,
    equippedBadgeId: null,
    xp: 120,
    streakShields: 2,
    createdAt: now,
    updatedAt: now,
  };
  const preferences: UserPreferences = {
    id: 'primary',
    theme: 'dark',
    accent: 'pine',
    selectedModel: 'auto',
    coachingTone: 'direct',
    enabledModules: ['focus'],
    executedCoachActionIds: [],
    aiPrivacy: {
      includeHabits: true,
      includeGoals: true,
      includeTasks: true,
      includeReflections: true,
      includeWorkouts: false,
      includeNutrition: false,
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
  const focusSettings: FocusSettings = {
    id: 'primary',
    preferredSessionMinutes: 25,
    breakMinutes: 5,
    dailyGoalMinutes: 90,
    distractingSites: [],
    focusRoutineSteps: [],
    usageBoundaryNote: '',
  };
  return {
    profile,
    preferences,
    habits: [],
    habitLogs: [],
    goals: [],
    milestones: [],
    tasks: [],
    calendarEvents: [],
    exercises: [],
    workoutTemplates: [],
    workoutSessions: [],
    meals: [],
    focusSessions: [],
    distractions: [],
    focusSettings,
    reflections: [],
    conversations: [{ id: 'conv-fb', title: 'Fallback Test', createdAt: now, updatedAt: now }],
    messages: [],
    socialSessions: [],
    wellnessEntries: [],
    outfitEntries: [],
    breathingSessions: [],
    challenges: [],
    userAchievements: [],
    progressSnapshots: [],
    calibrationSession: null,
    dailyAffirmation: null,
  };
}

class InMemoryRepo implements MeridianRepository {
  public snapshot: AppDataSnapshot = createSnapshot();
  public writeCount = 0;

  async initialize(): Promise<AppDataSnapshot> { return structuredClone(this.snapshot); }
  async loadAll(): Promise<AppDataSnapshot> { return structuredClone(this.snapshot); }
  async saveProfile(p: UserProfile): Promise<void> { this.writeCount += 1; this.snapshot.profile = structuredClone(p); }
  async savePreferences(p: UserPreferences): Promise<void> { this.writeCount += 1; this.snapshot.preferences = structuredClone(p); }
  async upsertHabit(h: Habit): Promise<void> { this.writeCount += 1; this.snapshot.habits.push(structuredClone(h)); }
  async deleteHabit(): Promise<void> {}
  async upsertHabitLog(_l: HabitLog): Promise<void> {}
  async deleteHabitLog(): Promise<void> {}
  async upsertGoal(_g: Goal): Promise<void> { this.writeCount += 1; }
  async deleteGoal(): Promise<void> {}
  async upsertMilestone(_m: GoalMilestone): Promise<void> {}
  async deleteMilestone(): Promise<void> {}
  async upsertTask(t: Task): Promise<void> { this.writeCount += 1; this.snapshot.tasks.push(structuredClone(t)); }
  async bulkUpsertTasks(): Promise<void> {}
  async deleteTask(): Promise<void> {}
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
  async saveFocusSettings(): Promise<void> {}
  async upsertReflection(): Promise<void> {}
  async deleteReflection(): Promise<void> {}
  async upsertConversation(): Promise<void> {}
  async deleteConversation(): Promise<void> {}
  async upsertMessage(msg: AIMessage): Promise<void> { this.writeCount += 1; this.snapshot.messages.push(structuredClone(msg)); }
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
  async getCalibrationSession(): Promise<CalibrationSessionState | null> { return null; }
  async saveCalibrationSession(): Promise<void> {}
  async clearCalibrationSession(): Promise<void> {}
  async applyCalibrationWorkspace(_b: CalibrationWorkspaceBundle): Promise<CalibrationApplyResult> {
    return { applied: true, alreadyApplied: false, snapshot: structuredClone(this.snapshot) };
  }
  async getDailyAffirmation(): Promise<DailyAffirmation | null> { return null; }
  async saveDailyAffirmation(): Promise<void> {}
  async replaceAllData(): Promise<AppDataSnapshot> { return structuredClone(this.snapshot); }
  async resetAllData(): Promise<AppDataSnapshot> { return structuredClone(this.snapshot); }
}

function complexDecisionsResponse(): Response {
  return new Response(
    JSON.stringify({
      answers: {
        intent: { type: 'choice', choice: 'detailed_analysis', confidence: 0.94, probabilities: { detailed_analysis: 0.94, other: 0.06 } },
        complexity: { type: 'score', score: 1.9, confidence: 0.92, legend: { '0': 'Simple', '1': 'Standard', '2': 'Complex' }, probabilities: { '0': 0.01, '1': 0.07, '2': 0.92 } },
        response_style: { type: 'choice', choice: 'multi_step_plan', confidence: 0.9, probabilities: { multi_step_plan: 0.9, structured_explanation: 0.1 } },
        capability_tier: { type: 'choice', choice: 'strong_reasoning', confidence: 0.93, probabilities: { strong_reasoning: 0.93, flash_preferred: 0.06, lite_sufficient: 0.01 } },
        needs_history: { type: 'noul', noul: 0.7, confidence: 0.7 },
        needs_goals_habits: { type: 'noul', noul: 0.9, confidence: 0.9 },
        needs_records: { type: 'noul', noul: 0.6, confidence: 0.6 },
        needs_retrieval: { type: 'noul', noul: 0.2, confidence: 0.8 },
      },
      usage: { total_input_tokens: 180, total_output_tokens: 0, total_tokens: 180 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      for (const text of chunks) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`),
        );
        await new Promise((r) => setTimeout(r, 2));
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

function extractModelFromUrl(url: string): string {
  const m = /\/models\/([^:]+):/.exec(url);
  return m ? decodeURIComponent(m[1]) : '';
}

describe('Automatic Gemini Timeout Recovery & Flash Lite Fallback Suite', () => {
  it('1. First-token timeout on primary Flash automatically recovers via Flash Lite with structured action confirmation intact', async () => {
    const repo = new InMemoryRepo();
    const attemptedModels: string[] = [];
    const phases: CoachTurnPhase[] = [];
    const diagnostics: AIGenerationFallbackDiagnostic[] = [];

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      assert.ok(!url.includes('/api/'), 'Must never fall back to Meridian Worker');
      if (url.endsWith('/v1beta/decisions')) return complexDecisionsResponse();

      const model = extractModelFromUrl(url);
      attemptedModels.push(model);

      // Primary Flash hangs before first token -> triggers streamFirstEventTimeoutMs
      if (attemptedModels.length === 1) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }

      // Fallback Flash Lite completes cleanly with a confirmation-gated action
      return sseResponse([
        '{"schemaVersion":"1.0","response":{"text":"Recovered quickly via Flash Lite. ',
        'Add a 25m focus block?"},"actions":[{"type":"create_plan","summary":"Add 25m focus block","payload":{"title":"25m Deep Focus","date":"2026-11-29","block":"morning","priority":"high","estimatedMinutes":25},"requiresConfirmation":true}]}',
      ]);
    };

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl,
      streamFirstEventTimeoutMs: 35,
      streamTotalTimeoutMs: 250,
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_KEY });

    const aiService = new AIService(provider, new LocalAIRoutingService(), {
      onGenerationDiagnostic: (ev) => diagnostics.push(ev),
    });
    const coach = new CoachActionService(repo, aiService, new PersonalContextEngine(repo));

    const visibleDeltas: string[] = [];
    const result = await coach.runCoachTurn({
      conversationId: 'conv-fb',
      messageId: 'msg-t1',
      userMessage: 'Build a detailed focus plan and propose a morning focus block.',
      historyTurns: [],
      todayKey: TODAY,
      onPhaseChange: (p) => phases.push(p),
      onDelta: (v) => visibleDeltas.push(v),
    });

    assert.equal(attemptedModels.length, 2);
    assert.equal(attemptedModels[0], 'gemini-3.8-flash');
    assert.equal(attemptedModels[1], 'gemini-3.5-flash-lite');
    assert.ok(phases.includes('switching_model'));
    assert.equal(result.model, 'gemini-3.5-flash-lite');
    assert.equal(result.responseText, 'Recovered quickly via Flash Lite. Add a 25m focus block?');
    assert.equal(result.proposals.length, 1);
    assert.equal(result.proposals[0].requiresConfirmation, true);
    assert.equal(result.proposals[0].status, 'pending');
    assert.equal(repo.writeCount, 0);
    assert.ok(visibleDeltas.length >= 2);

    // Diagnostics capture fallback metadata with zero API key or prompt leakage
    const serializedDiag = JSON.stringify(diagnostics);
    assert.ok(!serializedDiag.includes(SYNTHETIC_KEY));
    assert.ok(diagnostics.some((d) => d.completionStatus === 'retrying_fallback' && d.errorCategory === 'timeout'));
    assert.ok(diagnostics.some((d) => d.completionStatus === 'succeeded' && d.selectedFallbackModel === 'gemini-3.5-flash-lite'));
  });

  it('2. Mid-stream timeout clears partial output, retries fresh on Flash Lite, and prevents concatenation or late chunk leakage', async () => {
    const repo = new InMemoryRepo();
    const attemptedModels: string[] = [];
    let resetCount = 0;
    let simulatedUiText = '';

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1beta/decisions')) return complexDecisionsResponse();

      const model = extractModelFromUrl(url);
      attemptedModels.push(model);

      if (attemptedModels.length === 1) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  candidates: [{ content: { parts: [{ text: '{"schemaVersion":"1.0","response":{"text":"STALE_PARTIAL_CHUNK ' }] } }],
                })}\n\n`,
              ),
            );
            // Stall until streamTotalTimeoutMs fires
            init?.signal?.addEventListener('abort', () => {
              try {
                controller.error(new DOMException('Timeout', 'AbortError'));
              } catch {
                // ignore
              }
            });
          },
        });
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }

      return sseResponse([
        '{"schemaVersion":"1.0","response":{"text":"CLEAN_FLASH_LITE_REPLY"},"actions":[]}',
      ]);
    };

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl,
      streamFirstEventTimeoutMs: 80,
      streamTotalTimeoutMs: 45,
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_KEY });

    const coach = new CoachActionService(
      repo,
      new AIService(provider, new LocalAIRoutingService()),
      new PersonalContextEngine(repo),
    );

    const result = await coach.runCoachTurn({
      conversationId: 'conv-fb',
      messageId: 'msg-mid',
      userMessage: 'Design a multi-step roadmap for Q1.',
      historyTurns: [],
      todayKey: TODAY,
      onResetStream: () => {
        resetCount += 1;
        simulatedUiText = '';
      },
      onDelta: (v) => {
        simulatedUiText = v;
      },
    });

    assert.deepEqual(attemptedModels, ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    assert.equal(resetCount, 1, 'Mid-stream timeout must trigger stream reset before Flash Lite retry');
    assert.equal(simulatedUiText, 'CLEAN_FLASH_LITE_REPLY');
    assert.equal(result.responseText, 'CLEAN_FLASH_LITE_REPLY');
    assert.ok(!result.responseText.includes('STALE_PARTIAL_CHUNK'));
    assert.equal(repo.writeCount, 0);
  });

  it('3. User Stop cancels immediately with ZERO fallback attempts and ZERO DB writes', async () => {
    const repo = new InMemoryRepo();
    const attemptedModels: string[] = [];

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1beta/decisions')) return complexDecisionsResponse();
      attemptedModels.push(extractModelFromUrl(url));

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                candidates: [{ content: { parts: [{ text: '{"schemaVersion":"1.0","response":{"text":"Started...' }] } }],
              })}\n\n`,
            ),
          );
          init?.signal?.addEventListener('abort', () => {
            try { controller.error(new DOMException('User cancelled', 'AbortError')); } catch {}
          });
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl,
      streamFirstEventTimeoutMs: 500,
      streamTotalTimeoutMs: 1_000,
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_KEY });

    const coach = new CoachActionService(
      repo,
      new AIService(provider, new LocalAIRoutingService()),
      new PersonalContextEngine(repo),
    );
    const ctrl = new AbortController();

    await assert.rejects(
      () =>
        coach.runCoachTurn({
          conversationId: 'conv-fb',
          messageId: 'msg-stop',
          userMessage: 'Walk me through a full analysis.',
          historyTurns: [],
          todayKey: TODAY,
          signal: ctrl.signal,
          onDelta: () => ctrl.abort(),
        }),
      (err: unknown) => err instanceof AIError && err.code === 'CANCELLED',
    );

    assert.equal(attemptedModels.length, 1, 'User Stop must never trigger fallback retries');
    assert.equal(repo.writeCount, 0);
  });

  it('4 & 5. Invalid API key (401) and safety blocks NEVER trigger model downgrade retries', async () => {
    // Case A: Invalid API key
    const authModels: string[] = [];
    const providerAuth = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith('/v1beta/decisions')) return complexDecisionsResponse();
        authModels.push(extractModelFromUrl(url));
        return new Response(JSON.stringify({ error: { message: `API_KEY_INVALID ${SYNTHETIC_KEY}` } }), { status: 401 });
      },
    });
    await providerAuth.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_KEY });
    const repo1 = new InMemoryRepo();
    const coach1 = new CoachActionService(
      repo1,
      new AIService(providerAuth, new LocalAIRoutingService()),
      new PersonalContextEngine(repo1),
    );

    await assert.rejects(
      () =>
        coach1.runCoachTurn({
          conversationId: 'conv-fb',
          messageId: 'msg-auth',
          userMessage: 'Help me plan my week',
          historyTurns: [],
          todayKey: TODAY,
          onDelta: () => {},
        }),
      (err: unknown) => err instanceof AIError && err.code === 'AUTH_ERROR' && !err.message.includes(SYNTHETIC_KEY),
    );
    assert.equal(authModels.length, 1, 'AUTH_ERROR must not retry on fallback models');

    // Case B: SSE safety block
    const safetyModels: string[] = [];
    const providerSafety = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith('/v1beta/decisions')) return complexDecisionsResponse();
        safetyModels.push(extractModelFromUrl(url));
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] })}\n\n`),
            );
            controller.close();
          },
        });
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      },
    });
    await providerSafety.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_KEY });
    const repo2 = new InMemoryRepo();
    const coach2 = new CoachActionService(
      repo2,
      new AIService(providerSafety, new LocalAIRoutingService()),
      new PersonalContextEngine(repo2),
    );

    await assert.rejects(
      () =>
        coach2.runCoachTurn({
          conversationId: 'conv-fb',
          messageId: 'msg-safety',
          userMessage: 'Test safety block',
          historyTurns: [],
          todayKey: TODAY,
          onDelta: () => {},
        }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_INPUT',
    );
    assert.equal(safetyModels.length, 1, 'Safety block must not retry on fallback models');
  });

  it('6. Transient network failure falls back cleanly to Flash Lite and completes', async () => {
    const repo = new InMemoryRepo();
    const attemptedModels: string[] = [];

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith('/v1beta/decisions')) return complexDecisionsResponse();
        attemptedModels.push(extractModelFromUrl(url));
        if (attemptedModels.length === 1) {
          throw new TypeError('Failed to fetch');
        }
        return sseResponse(['{"schemaVersion":"1.0","response":{"text":"Network fallback succeeded."},"actions":[]}']);
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_KEY });

    const coach = new CoachActionService(
      repo,
      new AIService(provider, new LocalAIRoutingService()),
      new PersonalContextEngine(repo),
    );

    const res = await coach.runCoachTurn({
      conversationId: 'conv-fb',
      messageId: 'msg-net',
      userMessage: 'Analyze my deep focus trend.',
      historyTurns: [],
      todayKey: TODAY,
      onDelta: () => {},
    });

    assert.deepEqual(attemptedModels, ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    assert.equal(res.responseText, 'Network fallback succeeded.');
  });

  it('7. Exhausting all eligible fallback models stops at maxAttempts (3) with one final error and no infinite loop', async () => {
    const repo = new InMemoryRepo();
    const attemptedModels: string[] = [];

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.endsWith('/v1beta/decisions')) return complexDecisionsResponse();
        attemptedModels.push(extractModelFromUrl(url));
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Timed out', 'AbortError')));
        });
      },
      streamFirstEventTimeoutMs: 25,
      streamTotalTimeoutMs: 100,
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_KEY });

    const coach = new CoachActionService(
      repo,
      new AIService(provider, new LocalAIRoutingService()),
      new PersonalContextEngine(repo),
    );

    await assert.rejects(
      () =>
        coach.runCoachTurn({
          conversationId: 'conv-fb',
          messageId: 'msg-exhausted',
          userMessage: 'Build a comprehensive 90-day plan.',
          historyTurns: [],
          todayKey: TODAY,
          onDelta: () => {},
        }),
      (err: unknown) => err instanceof AIError && err.code === 'TIMEOUT' && err.retryable === true,
    );

    // Strict maxAttempts = 1 primary + 2 fallbacks = 3 distinct verified models
    assert.deepEqual(attemptedModels, [
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
    assert.equal(new Set(attemptedModels).size, 3, 'Must never retry the same failed model twice');
    assert.equal(repo.writeCount, 0);
  });
});
