import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AIService } from './aiService';
import { CoachActionService, extractStreamingCoachReplyText } from './coachActionService';
import { LocalAIRoutingService } from './localRoutingService';
import { PersonalContextEngine } from './personalContextEngine';
import type {
  AppDataSnapshot,
  CalibrationApplyResult,
  CalibrationWorkspaceBundle,
  MeridianRepository,
} from './ports';
import { AIError } from '../domain/aiContracts';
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
const SYNTHETIC_GEMINI_KEY = ['AI', 'za', 'SyCoachStreamTestKey000000000001'].join('');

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

function createMinimalSnapshot(): AppDataSnapshot {
  const now = '2026-11-29T09:00:00.000Z';
  const profile: UserProfile = {
    id: 'primary',
    displayName: 'Maya',
    bio: 'Steady daily focus.',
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
    conversations: [{ id: 'conv-stream', title: 'Stream Test', createdAt: now, updatedAt: now }],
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

class InMemoryTestRepo implements MeridianRepository {
  public snapshot: AppDataSnapshot = createMinimalSnapshot();
  public writeCount = 0;

  async initialize(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async loadAll(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async saveProfile(profile: UserProfile): Promise<void> {
    this.writeCount += 1;
    this.snapshot.profile = structuredClone(profile);
  }
  async savePreferences(prefs: UserPreferences): Promise<void> {
    this.writeCount += 1;
    this.snapshot.preferences = structuredClone(prefs);
  }
  async upsertHabit(h: Habit): Promise<void> {
    this.writeCount += 1;
    this.snapshot.habits = [...this.snapshot.habits.filter((x) => x.id !== h.id), structuredClone(h)];
  }
  async deleteHabit(): Promise<void> {}
  async upsertHabitLog(_l: HabitLog): Promise<void> {}
  async deleteHabitLog(): Promise<void> {}
  async upsertGoal(_g: Goal): Promise<void> {
    this.writeCount += 1;
  }
  async deleteGoal(): Promise<void> {}
  async upsertMilestone(_m: GoalMilestone): Promise<void> {}
  async deleteMilestone(): Promise<void> {}
  async upsertTask(t: Task): Promise<void> {
    this.writeCount += 1;
    this.snapshot.tasks = [...this.snapshot.tasks.filter((x) => x.id !== t.id), structuredClone(t)];
  }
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
  async upsertMessage(msg: AIMessage): Promise<void> {
    this.writeCount += 1;
    this.snapshot.messages = [...this.snapshot.messages.filter((x) => x.id !== msg.id), structuredClone(msg)];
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
    return null;
  }
  async saveCalibrationSession(): Promise<void> {}
  async clearCalibrationSession(): Promise<void> {}
  async applyCalibrationWorkspace(_b: CalibrationWorkspaceBundle): Promise<CalibrationApplyResult> {
    return { applied: true, alreadyApplied: false, snapshot: structuredClone(this.snapshot) };
  }
  async getDailyAffirmation(): Promise<DailyAffirmation | null> {
    return null;
  }
  async saveDailyAffirmation(): Promise<void> {}
  async replaceAllData(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
  async resetAllData(): Promise<AppDataSnapshot> {
    return structuredClone(this.snapshot);
  }
}

describe('AI Coach Direct Browser Streaming Regression Suite', () => {
  it('1. extractStreamingCoachReplyText decodes partial JSON prose incrementally without leaking JSON or broken escapes', () => {
    assert.equal(extractStreamingCoachReplyText('{"schemaVersion":"1.0","response":{'), '');
    assert.equal(
      extractStreamingCoachReplyText('{"schemaVersion":"1.0","response":{"text":"Hello'),
      'Hello',
    );
    // Trailing single backslash waits for next SSE chunk
    assert.equal(
      extractStreamingCoachReplyText('{"schemaVersion":"1.0","response":{"text":"Line 1\\'),
      'Line 1',
    );
    assert.equal(
      extractStreamingCoachReplyText('{"schemaVersion":"1.0","response":{"text":"Line 1\\nLine 2 \\"quoted\\""},"actions":[]}'),
      'Line 1\nLine 2 "quoted"',
    );
  });

  it('2. AI Coach routes through DirectBrowserAIProvider streamGenerateContent?alt=sse, streams incremental chunks, and preserves action confirmation', async () => {
    const requestedUrls: string[] = [];
    const storage = createMemoryStorage();
    const repo = new InMemoryTestRepo();

    const ssePayloadChunks = [
      '{"schemaVersion":"1.0","response":{"text":"Great focus today. ',
      'Here is a concise plan:\\n- Protect 25m morning block',
      '"},"actions":[{"type":"create_plan","summary":"Add morning focus block","payload":{"title":"Morning Focus Block","date":"2026-11-29","block":"morning","priority":"high","estimatedMinutes":25},"requiresConfirmation":true}]}',
    ];

    const instrumentedFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      requestedUrls.push(url);
      assert.ok(!url.includes('/api/'), `Must never call Meridian Worker /api/*: ${url}`);
      assert.ok(!url.includes(SYNTHETIC_GEMINI_KEY), 'API key must never appear in URL');

      if (url.includes('/decisions')) {
        return new Response('Decision 1 unavailable in synthetic test', { status: 404 });
      }

      assert.ok(
        url.includes(':streamGenerateContent?alt=sse'),
        `Expected Gemini SSE streaming endpoint, got: ${url}`,
      );
      assert.ok(!url.includes(':generateContent'), 'Must not use non-streaming :generateContent');

      const headers = new Headers(init?.headers);
      assert.equal(headers.get('x-goog-api-key'), SYNTHETIC_GEMINI_KEY);

      const parsedBody = JSON.parse(String(init?.body || '{}')) as {
        generationConfig?: { responseMimeType?: string };
      };
      assert.equal(parsedBody.generationConfig?.responseMimeType, 'application/json');

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          for (const part of ssePayloadChunks) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: part }] } }] })}\n\n`,
              ),
            );
            await new Promise((r) => setTimeout(r, 5));
          }
          controller.close();
        },
      });

      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    };

    const provider = new DirectBrowserAIProvider({ storage, fetchImpl: instrumentedFetch });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const contextEngine = new PersonalContextEngine(repo);
    const coachService = new CoachActionService(repo, aiService, contextEngine, {
      now: () => Date.parse('2026-11-29T12:00:00.000Z'),
    });

    const visibleUpdates: string[] = [];
    const result = await coachService.runCoachTurn({
      conversationId: 'conv-stream',
      messageId: 'msg-stream-1',
      userMessage: 'Give me daily feedback and suggest a morning focus block',
      historyTurns: [],
      todayKey: TODAY,
      onDelta: (visible) => visibleUpdates.push(visible),
    });

    // Proves multiple incremental visible updates arrived progressively without raw JSON or duplication
    assert.ok(visibleUpdates.length >= 2, `Expected >=2 incremental UI updates, got ${visibleUpdates.length}`);
    assert.equal(visibleUpdates[0], 'Great focus today. ');
    assert.ok(visibleUpdates[visibleUpdates.length - 1].includes('Protect 25m morning block'));
    assert.ok(visibleUpdates.every((v) => !v.includes('"schemaVersion"')));

    // Final parsed response & confirmation-gated proposal intact, zero automatic DB writes
    assert.equal(result.responseText, 'Great focus today. Here is a concise plan:\n- Protect 25m morning block');
    assert.equal(result.proposals.length, 1);
    assert.equal(result.proposals[0].status, 'pending');
    assert.equal(result.proposals[0].requiresConfirmation, true);
    assert.equal(repo.writeCount, 0);

    // Exactly one generative request, and it used :streamGenerateContent?alt=sse
    const genCalls = requestedUrls.filter((u) => u.includes('/models/'));
    assert.equal(genCalls.length, 1);
    assert.ok(genCalls[0].includes(':streamGenerateContent?alt=sse'));
  });

  it('3. Clicking Stop aborts the underlying fetch request via AbortSignal and emits no further updates or DB writes', async () => {
    const storage = createMemoryStorage();
    const repo = new InMemoryTestRepo();
    let fetchAborted = false;

    const instrumentedFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/decisions')) {
        return new Response('skip', { status: 404 });
      }
      assert.ok(url.includes(':streamGenerateContent?alt=sse'));

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                candidates: [{ content: { parts: [{ text: '{"schemaVersion":"1.0","response":{"text":"Starting reply...' }] } }],
              })}\n\n`,
            ),
          );
          init?.signal?.addEventListener('abort', () => {
            fetchAborted = true;
            try {
              controller.error(new DOMException('Aborted by user', 'AbortError'));
            } catch {
              // already closed
            }
          });
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const provider = new DirectBrowserAIProvider({ storage, fetchImpl: instrumentedFetch });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const coachService = new CoachActionService(repo, aiService, new PersonalContextEngine(repo));

    const abortController = new AbortController();
    const receivedUpdates: string[] = [];

    await assert.rejects(
      () =>
        coachService.runCoachTurn({
          conversationId: 'conv-stream',
          messageId: 'msg-cancel-1',
          userMessage: 'Walk me through a full weekly review',
          historyTurns: [],
          todayKey: TODAY,
          signal: abortController.signal,
          onDelta: (visible) => {
            receivedUpdates.push(visible);
            abortController.abort();
          },
        }),
      (err: unknown) => err instanceof AIError && err.code === 'CANCELLED',
    );

    assert.equal(fetchAborted, true, 'AbortSignal must cancel the underlying fetch request');
    assert.deepEqual(receivedUpdates, ['Starting reply...']);
    assert.equal(repo.writeCount, 0, 'Cancelled turn must not persist incomplete assistant messages');
  });

  it('3b. Aborting after an incomplete stream never dispatches the correction retry', async () => {
    const storage = createMemoryStorage();
    const repo = new InMemoryTestRepo();
    const generationUrls: string[] = [];

    const instrumentedFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/decisions')) {
        return new Response('skip', { status: 404 });
      }
      generationUrls.push(url);
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                candidates: [{ content: { parts: [{ text: '{"schemaVersion":"1.0","response":{"text":"Incomplete' }] } }],
              })}\n\n`,
            ),
          );
          init?.signal?.addEventListener('abort', () => {
            try {
              controller.close();
            } catch {
              // already closed
            }
          });
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const provider = new DirectBrowserAIProvider({ storage, fetchImpl: instrumentedFetch });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });
    const abortController = new AbortController();

    await assert.rejects(
      () =>
        new CoachActionService(repo, new AIService(provider, new LocalAIRoutingService()), new PersonalContextEngine(repo)).runCoachTurn({
          conversationId: 'conv-cancel-correction',
          messageId: 'msg-cancel-correction',
          userMessage: 'Walk me through a full weekly review',
          historyTurns: [],
          todayKey: TODAY,
          signal: abortController.signal,
          onDelta: () => abortController.abort(),
        }),
      (err: unknown) => err instanceof AIError && err.code === 'CANCELLED',
    );

    assert.equal(generationUrls.length, 1, 'cancellation must prevent the structured-output correction retry');
    assert.equal(repo.writeCount, 0, 'cancelled correction must not persist an assistant message');
  });

  it('4. Custom HTTPS Provider also streams AI Coach turns incrementally with zero /api/* calls', async () => {
    const storage = createMemoryStorage();
    const repo = new InMemoryTestRepo();
    const urls: string[] = [];

    const customFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      urls.push(url);
      assert.ok(!url.includes('/api/'));
      const body = JSON.parse(String(init?.body || '{}')) as {
        stream?: boolean;
        response_format?: { type?: string };
      };
      assert.equal(body.stream, true);
      assert.equal(body.response_format?.type, 'json_object');

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ choices: [{ delta: { content: '{"schemaVersion":"1.0","response":{"text":"Custom ' } }] })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ choices: [{ delta: { content: 'stream works!"},"actions":[]}' } }] })}\n\n`,
            ),
          );
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const provider = new DirectBrowserAIProvider({ storage, fetchImpl: customFetch });
    await provider.saveConfig({
      provider: 'custom',
      customBaseUrl: 'https://api.custom-coach.example/v1',
      customModel: 'custom-model-1',
    });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const coachService = new CoachActionService(repo, aiService, new PersonalContextEngine(repo));

    const updates: string[] = [];
    const reply = await coachService.runCoachTurn({
      conversationId: 'conv-stream',
      messageId: 'msg-custom-1',
      userMessage: 'Quick coaching check-in',
      historyTurns: [],
      todayKey: TODAY,
      onDelta: (v) => updates.push(v),
    });

    assert.deepEqual(updates, ['Custom ', 'Custom stream works!']);
    assert.equal(reply.responseText, 'Custom stream works!');
    assert.deepEqual(urls, ['https://api.custom-coach.example/v1/chat/completions']);
  });

  it('5. Full pipeline: high-confidence simple/lite/short_direct Decisions response routes to Flash Lite, trims history, omits unnecessary context, and applies response_style', async () => {
    const storage = createMemoryStorage();
    const repo = new InMemoryTestRepo();
    const now = '2026-11-29T09:00:00.000Z';
    repo.snapshot.goals = [
      {
        id: 'goal-1',
        title: 'Run a 10K',
        description: 'Build aerobic base',
        category: 'Health',
        horizon: 'medium',
        priority: 'high',
        status: 'active',
        targetDate: '2027-02-01',
        linkedHabitIds: [],
        reflections: [],
        notes: '',
        createdAt: now,
        updatedAt: now,
      },
    ];
    repo.snapshot.habits = [
      {
        id: 'hab-1',
        name: 'Morning stretch',
        description: '',
        category: 'Health',
        color: '#22c55e',
        icon: 'sparkles',
        frequencyType: 'daily',
        selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
        weeklyTarget: 7,
        targetValue: 10,
        unit: 'minutes',
        startDate: '2026-11-01',
        paused: false,
        archived: false,
        notes: '',
        createdAt: now,
        updatedAt: now,
      },
    ];
    repo.snapshot.conversations.push({
      id: 'conv-older',
      title: 'Older Nutrition Chat',
      createdAt: '2026-11-20T09:00:00.000Z',
      updatedAt: '2026-11-20T09:00:00.000Z',
    });

    let capturedGenUrl = '';
    let capturedSystemInstruction = '';
    let capturedUserPrompt = '';

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      assert.ok(!url.includes('/api/'), 'Zero Meridian Worker fallback allowed');

      if (url === 'https://generativelanguage.googleapis.com/v1beta/decisions') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { questions?: Record<string, unknown> };
        assert.equal(Object.keys(body.questions ?? {}).length, 8);
        return new Response(
          JSON.stringify({
            answers: {
              intent: { type: 'choice', choice: 'general_conversation', confidence: 0.93, probabilities: { general_conversation: 0.93, other: 0.07 } },
              complexity: { type: 'score', score: 0.15, confidence: 0.94, legend: { '0': 'Simple', '1': 'Standard', '2': 'Complex' }, probabilities: { '0': 0.94, '1': 0.05, '2': 0.01 } },
              response_style: { type: 'choice', choice: 'short_direct', confidence: 0.91, probabilities: { short_direct: 0.91, conversational: 0.09 } },
              capability_tier: { type: 'choice', choice: 'lite_sufficient', confidence: 0.92, probabilities: { lite_sufficient: 0.92, flash_preferred: 0.07, strong_reasoning: 0.01 } },
              needs_history: { type: 'noul', noul: 0.08, confidence: 0.92 },
              needs_goals_habits: { type: 'noul', noul: 0.11, confidence: 0.89 },
              needs_records: { type: 'noul', noul: 0.09, confidence: 0.91 },
              needs_retrieval: { type: 'noul', noul: 0.05, confidence: 0.95 },
            },
            usage: { total_input_tokens: 130, total_output_tokens: 0, total_tokens: 130 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      capturedGenUrl = url;
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        systemInstruction?: { parts?: Array<{ text?: string }> };
        contents?: Array<{ parts?: Array<{ text?: string }> }>;
      };
      capturedSystemInstruction = body.systemInstruction?.parts?.[0]?.text ?? '';
      capturedUserPrompt = body.contents?.[0]?.parts?.[0]?.text ?? '';

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                candidates: [{ content: { parts: [{ text: '{"schemaVersion":"1.0","response":{"text":"Hi Maya! Ready whenever you are."},"actions":[]}' }] } }],
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const provider = new DirectBrowserAIProvider({ storage, fetchImpl });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });
    const coachService = new CoachActionService(repo, new AIService(provider, new LocalAIRoutingService()), new PersonalContextEngine(repo));

    const longHistory = Array.from({ length: 10 }, (_, idx) => ({
      role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `Earlier turn #${idx + 1}`,
    }));

    const result = await coachService.runCoachTurn({
      conversationId: 'conv-stream',
      messageId: 'msg-lite-1',
      userMessage: 'Hey there!',
      historyTurns: longHistory,
      todayKey: TODAY,
      onDelta: () => {},
    });

    assert.ok(capturedGenUrl.includes('flash-lite'), `Expected Flash Lite model, got: ${capturedGenUrl}`);
    assert.ok(capturedGenUrl.includes(':streamGenerateContent?alt=sse'));
    assert.equal(result.coachRouting.decisionUsed, true);
    assert.equal(result.coachRouting.selectedComplexity, 'light');
    assert.equal(result.coachRouting.contextIncluded.historyTurnsCount, 4);
    assert.ok(!capturedUserPrompt.includes('Earlier turn #2'), 'History should be trimmed to 4 turns when needs_history is false');
    assert.ok(capturedUserPrompt.includes('Earlier turn #10'), 'Latest recent turns should be preserved');
    assert.ok(!result.contextSelection.selectedCategories.includes('goals'));
    assert.ok(!result.contextSelection.selectedCategories.includes('habits'));
    assert.ok(!result.contextSelection.selectedCategories.includes('analytics'));
    assert.ok(capturedSystemInstruction.includes('Response Format: Keep your reply concise and direct'));
  });

  it('6. Full pipeline: high-confidence complex/multi_step_plan/needs_retrieval routes to strongest Flash, retrieves goals/habits/analytics/history, and injects style & intent', async () => {
    const storage = createMemoryStorage();
    const repo = new InMemoryTestRepo();
    const now = '2026-11-29T09:00:00.000Z';
    repo.snapshot.goals = [
      {
        id: 'goal-deep',
        title: 'Master Deep Work',
        description: '90m daily focus',
        category: 'Focus',
        horizon: 'medium',
        priority: 'high',
        status: 'active',
        targetDate: '2027-01-15',
        linkedHabitIds: [],
        reflections: [],
        notes: '',
        createdAt: now,
        updatedAt: now,
      },
    ];
    repo.snapshot.habits = [
      {
        id: 'hab-deep',
        name: 'No phone before 9am',
        description: '',
        category: 'Focus',
        color: '#22c55e',
        icon: 'sparkles',
        frequencyType: 'daily',
        selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
        weeklyTarget: 7,
        targetValue: 1,
        unit: 'session',
        startDate: '2026-11-01',
        paused: false,
        archived: false,
        notes: '',
        createdAt: now,
        updatedAt: now,
      },
    ];
    repo.snapshot.conversations.push({
      id: 'conv-prev',
      title: 'Last Week Deep Work Audit',
      createdAt: '2026-11-22T09:00:00.000Z',
      updatedAt: '2026-11-22T09:00:00.000Z',
    });

    let capturedGenUrl = '';
    let capturedSystemInstruction = '';

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://generativelanguage.googleapis.com/v1beta/decisions') {
        return new Response(
          JSON.stringify({
            answers: {
              intent: { type: 'choice', choice: 'detailed_analysis', confidence: 0.94, probabilities: { detailed_analysis: 0.94, goal_planning: 0.05, other: 0.01 } },
              complexity: { type: 'score', score: 1.88, confidence: 0.91, legend: { '0': 'Simple', '1': 'Standard', '2': 'Complex' }, probabilities: { '0': 0.01, '1': 0.1, '2': 0.89 } },
              response_style: { type: 'choice', choice: 'multi_step_plan', confidence: 0.9, probabilities: { multi_step_plan: 0.9, detailed_reasoning: 0.1 } },
              capability_tier: { type: 'choice', choice: 'strong_reasoning', confidence: 0.93, probabilities: { strong_reasoning: 0.93, flash_preferred: 0.06, lite_sufficient: 0.01 } },
              needs_history: { type: 'noul', noul: 0.91, confidence: 0.91 },
              needs_goals_habits: { type: 'noul', noul: 0.96, confidence: 0.96 },
              needs_records: { type: 'noul', noul: 0.88, confidence: 0.88 },
              needs_retrieval: { type: 'noul', noul: 0.84, confidence: 0.84 },
            },
            usage: { total_input_tokens: 210, total_output_tokens: 0, total_tokens: 210 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      capturedGenUrl = url;
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        systemInstruction?: { parts?: Array<{ text?: string }> };
      };
      capturedSystemInstruction = body.systemInstruction?.parts?.[0]?.text ?? '';

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                candidates: [{ content: { parts: [{ text: '{"schemaVersion":"1.0","response":{"text":"Step 1: Protect mornings."},"actions":[]}' }] } }],
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const provider = new DirectBrowserAIProvider({ storage, fetchImpl });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });
    const coachService = new CoachActionService(repo, new AIService(provider, new LocalAIRoutingService()), new PersonalContextEngine(repo));

    const result = await coachService.runCoachTurn({
      conversationId: 'conv-stream',
      messageId: 'msg-complex-1',
      userMessage: 'Analyze my 30-day patterns and design a multi-step plan.',
      historyTurns: [],
      todayKey: TODAY,
      onDelta: () => {},
    });

    assert.ok(capturedGenUrl.includes('gemini-3.8-flash'), `Expected strongest verified Flash, got: ${capturedGenUrl}`);
    assert.equal(result.coachRouting.selectedComplexity, 'complex');
    assert.ok(result.contextSelection.selectedCategories.includes('goals'));
    assert.ok(result.contextSelection.selectedCategories.includes('habits'));
    assert.ok(result.contextSelection.selectedCategories.includes('analytics'));
    assert.ok(result.contextSelection.selectedCategories.includes('coach_history'));
    assert.ok(capturedSystemInstruction.includes('Response Format: Present a clear, sequenced multi-step plan'));
    assert.ok(capturedSystemInstruction.includes('Coaching Focus: Synthesize recorded patterns honestly'));
  });

  it('7. Full pipeline: low-confidence Decisions response avoids unjustified style assumptions and excessive cross-thread retrieval', async () => {
    const storage = createMemoryStorage();
    const repo = new InMemoryTestRepo();
    repo.snapshot.conversations.push({
      id: 'conv-prev',
      title: 'Unrelated Older Chat',
      createdAt: '2026-11-20T09:00:00.000Z',
      updatedAt: '2026-11-20T09:00:00.000Z',
    });

    let capturedSystemInstruction = '';
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://generativelanguage.googleapis.com/v1beta/decisions') {
        return new Response(
          JSON.stringify({
            answers: {
              // Low intent confidence (0.41 < 0.55 threshold) triggers conservative fallback
              intent: { type: 'choice', choice: 'emotional_support', confidence: 0.41, probabilities: { emotional_support: 0.41, general_conversation: 0.35, other: 0.24 } },
              complexity: { type: 'score', score: 0.25, confidence: 0.62, legend: { '0': 'Simple', '1': 'Standard', '2': 'Complex' }, probabilities: { '0': 0.75, '1': 0.25, '2': 0 } },
              response_style: { type: 'choice', choice: 'short_direct', confidence: 0.45, probabilities: { short_direct: 0.45, conversational: 0.55 } },
              capability_tier: { type: 'choice', choice: 'lite_sufficient', confidence: 0.65, probabilities: { lite_sufficient: 0.65, flash_preferred: 0.35, strong_reasoning: 0 } },
              needs_history: { type: 'noul', noul: 0.5, confidence: 0.5 },
              needs_goals_habits: { type: 'noul', noul: 0.5, confidence: 0.5 },
              needs_records: { type: 'noul', noul: 0.5, confidence: 0.5 },
              needs_retrieval: { type: 'noul', noul: 0.5, confidence: 0.5 },
            },
            usage: { total_input_tokens: 120, total_output_tokens: 0, total_tokens: 120 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        systemInstruction?: { parts?: Array<{ text?: string }> };
      };
      capturedSystemInstruction = body.systemInstruction?.parts?.[0]?.text ?? '';

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                candidates: [{ content: { parts: [{ text: '{"schemaVersion":"1.0","response":{"text":"Tell me a bit more about what you have in mind."},"actions":[]}' }] } }],
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const provider = new DirectBrowserAIProvider({ storage, fetchImpl });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });
    const coachService = new CoachActionService(repo, new AIService(provider, new LocalAIRoutingService()), new PersonalContextEngine(repo));

    const result = await coachService.runCoachTurn({
      conversationId: 'conv-stream',
      messageId: 'msg-lowconf-1',
      userMessage: 'hmm',
      historyTurns: [],
      todayKey: TODAY,
      onDelta: () => {},
    });

    assert.equal(result.coachRouting.fallbackUsed, true);
    assert.equal(result.coachRouting.selectedComplexity, 'standard');
    assert.equal(result.coachRouting.contextIncluded.additionalRetrieval, false);
    assert.ok(!result.contextSelection.selectedCategories.includes('coach_history'), 'Low confidence must not pull unrelated prior threads');
    assert.ok(!capturedSystemInstruction.includes('Response Format:'), 'Low confidence must not inject unjustified style directive');
    assert.ok(!capturedSystemInstruction.includes('Coaching Focus:'), 'Low confidence must not inject unjustified intent directive');
  });
});
