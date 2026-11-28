import test from 'node:test';
import assert from 'node:assert/strict';
import { AIService, parseStructuredAIResponse } from './aiService';
import { LocalAIRoutingService } from './localRoutingService';
import { buildDailyCoachingContext } from './contextBuilders';
import { AIDailyPlanResponseSchema, AIWeeklyReviewSchema } from '../domain/schemas';
import {
  AIError,
  type AIConfigSnapshot,
  type AIProvider,
  type AIQuotaStatus,
} from '../domain/aiContracts';

function createMockProvider(overrides: Partial<AIProvider> = {}): AIProvider {
  const defaultConfig: AIConfigSnapshot = {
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

  const defaultQuota: AIQuotaStatus = {
    provider: 'gemini',
    pacificDateKey: '2026-11-27',
    nextResetPacificIso: '2026-11-28T08:00:00.000Z',
    models: {},
  };

  return {
    async getConfig() {
      return defaultConfig;
    },
    async saveConfig() {
      return defaultConfig;
    },
    async clearUserKey() {
      return defaultConfig;
    },
    async fetchCustomModels() {
      return { supported: true, models: [], message: 'OK' };
    },
    async testConnection() {
      return {
        provider: 'gemini',
        configured: true,
        connected: true,
        status: 'connected',
        message: 'Connected',
      };
    },
    async getQuotaStatus() {
      return defaultQuota;
    },
    async generate(req) {
      return { text: '{}', model: req.selectedModel ?? 'auto', provider: 'gemini' };
    },
    async streamChat(req) {
      return { text: '', model: req.selectedModel ?? 'auto', provider: 'gemini' };
    },
    ...overrides,
  };
}

test('parseStructuredAIResponse extracts fenced JSON and rejects malformed JSON safely', () => {
  const valid = parseStructuredAIResponse(
    '```json\n{"summary":"Calm day","conflictsOrNotes":[],"suggestedTasks":[{"title":"Write notes","block":"morning","priority":"high","estimatedMinutes":30,"category":"Work","rationale":"Focus window"}]}\n```',
    AIDailyPlanResponseSchema,
  );
  assert.equal(valid.summary, 'Calm day');
  assert.equal(valid.suggestedTasks.length, 1);

  assert.throws(
    () => parseStructuredAIResponse('not json at all', AIDailyPlanResponseSchema),
    (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
  );
});

test('AIService never retries AUTH_ERROR and automatically falls back across Gemini models on 429/404 without downgrading Complex tasks to Lite', async () => {
  let authCalls = 0;
  const authSvc = new AIService(
    createMockProvider({
      async generate() {
        authCalls += 1;
        throw new AIError('AUTH_ERROR', 'Invalid credentials', false);
      },
    }),
  );

  await assert.rejects(
    () =>
      authSvc.generateStructured({
        capabilityId: 'daily_plan_generator',
        systemInstruction: 'test',
        prompt: 'plan',
        schema: AIDailyPlanResponseSchema,
      }),
    (err: unknown) => err instanceof AIError && err.code === 'AUTH_ERROR',
  );
  assert.equal(authCalls, 1);

  // Complex task: first Flash model returns 429 -> local router syncs cooldown & falls back to another Flash generation (NEVER Lite!)
  const triedComplexModels: string[] = [];
  const localRouter = new LocalAIRoutingService({ rng: () => 0.01 });
  const fallbackSvc = new AIService(
    createMockProvider({
      async generate(req) {
        assert.ok(req.selectedModel, 'AIService must supply locally selectedModel');
        triedComplexModels.push(req.selectedModel);
        if (triedComplexModels.length === 1) {
          throw new AIError('RATE_LIMITED', 'Server safety 429', true, 15_000);
        }
        return {
          text: JSON.stringify({
            recordedAchievements: ['Kept streak'],
            consistencyPatterns: ['Strong mornings'],
            potentialObstacles: [],
            practicalSuggestions: ['Stay steady'],
            nextWeekPriorities: ['Ship milestone'],
          }),
          model: req.selectedModel,
          provider: 'gemini',
          usage: { promptTokens: 120, completionTokens: 80, totalTokens: 200 },
        };
      },
    }),
    localRouter,
  );

  const review = await fallbackSvc.generateStructured({
    capabilityId: 'weekly_progress_review',
    systemInstruction: 'sys',
    prompt: 'weekly facts',
    schema: AIWeeklyReviewSchema,
  });

  assert.equal(triedComplexModels.length, 2);
  assert.notEqual(triedComplexModels[0], triedComplexModels[1]);
  for (const m of triedComplexModels) {
    assert.ok(!m.includes('lite'), `Complex task must never downgrade to Lite model (saw ${m})`);
  }
  assert.equal(review.response.routedViaFallback, true);
  assert.equal(review.data.recordedAchievements[0], 'Kept streak');

  // Verify local quota reconciled actual usage and recorded cooldown on first model
  const status = await fallbackSvc.getQuotaStatus();
  assert.equal(status.models[triedComplexModels[0]].cooldownActive, true);
  assert.equal(status.models[triedComplexModels[1]].dailyActualInputTokens, 120);
  assert.equal(status.models[triedComplexModels[1]].dailyOutputTokens, 80);
});

test('AIService routes locally by capabilityId and forwards Custom Provider selected model locally without storing API keys', async () => {
  let capturedCapability: string | undefined;
  let capturedModel: string | undefined;
  const localRouter = new LocalAIRoutingService({ rng: () => 0.2 });

  const svc = new AIService(
    createMockProvider({
      async generate(req) {
        capturedCapability = req.capabilityId;
        capturedModel = req.selectedModel;
        return {
          text: '{"summary":"Focused","conflictsOrNotes":[],"suggestedTasks":[]}',
          model: req.selectedModel ?? 'auto',
          provider: 'gemini',
        };
      },
    }),
    localRouter,
  );

  const res = await svc.generateStructured({
    capabilityId: 'daily_plan_generator',
    systemInstruction: 'sys',
    prompt: 'plan',
    schema: AIDailyPlanResponseSchema,
  });

  assert.equal(capturedCapability, 'daily_plan_generator');
  assert.ok(capturedModel && capturedModel.startsWith('gemini-'), 'Gemini request should include locally selected model');
  assert.equal(res.data.summary, 'Focused');

  // Switch to Custom Provider via saveConfig -> metadata synced locally with ZERO API keys
  let customSelectedForwarded: string | undefined;
  const customSvc = new AIService(
    createMockProvider({
      async saveConfig(input) {
        return {
          provider: 'custom',
          gemini: { hasUserKey: false, hasServerDefaultKey: false, configured: false },
          custom: {
            baseUrl: input.customBaseUrl ?? 'https://api.example.com/v1',
            hasApiKey: true,
            selectedModel: input.customModel ?? 'llama-3.3-70b',
            discoveredModels: [
              {
                id: 'llama-3.3-70b',
                name: 'Llama 3.3 70B',
                supportsVision: false,
                supportsAudio: false,
                supportsStreaming: true,
              },
            ],
            configured: true,
          },
        };
      },
      async generate(req) {
        customSelectedForwarded = req.selectedModel;
        return {
          text: '{"summary":"Custom Plan","conflictsOrNotes":[],"suggestedTasks":[]}',
          model: req.selectedModel ?? 'llama-3.3-70b',
          provider: 'custom',
        };
      },
    }),
    localRouter,
  );

  await customSvc.saveConfig({
    provider: 'custom',
    customBaseUrl: 'https://api.example.com/v1',
    customApiKey: 'sk-secret-must-never-be-stored-locally',
    customModel: 'llama-3.3-70b',
  });

  const localMeta = await localRouter.getLocalProviderConfig();
  assert.ok(localMeta);
  assert.equal(localMeta.provider, 'custom');
  assert.equal(localMeta.customSelectedModel, 'llama-3.3-70b');
  assert.ok(!JSON.stringify(localMeta).includes('sk-secret'), 'API key must NEVER be persisted in local routing store');

  const customRes = await customSvc.generateStructured({
    capabilityId: 'daily_plan_generator',
    systemInstruction: 'sys',
    prompt: 'plan',
    schema: AIDailyPlanResponseSchema,
  });
  assert.equal(customSelectedForwarded, 'llama-3.3-70b');
  assert.equal(customRes.data.summary, 'Custom Plan');
});

test('controlled context builder respects privacy toggles and omits disabled modules', () => {
  const ctx = buildDailyCoachingContext({
    profile: {
      id: 'primary',
      displayName: 'Sam',
      bio: '',
      focusAreas: ['Focus'],
      onboardingCompleted: true,
      xp: 0,
      streakShields: 2,
      equippedBadgeId: null,
      createdAt: '',
      updatedAt: '',
    },
    privacy: {
      includeGoals: false,
      includeHabits: false,
      includeTasks: false,
      includeReflections: false,
      includeWorkouts: false,
      includeNutrition: false,
    },
    habits: [],
    habitLogs: [],
    goals: [
      {
        id: 'g1',
        title: 'Secret Goal',
        description: '',
        category: 'Personal',
        horizon: 'short',
        targetDate: '2026-12-31',
        status: 'active',
        priority: 'high',
        linkedHabitIds: [],
        notes: '',
        reflections: [],
        createdAt: '',
        updatedAt: '',
      },
    ],
    milestones: [],
    tasks: [],
    reflections: [],
    workouts: [],
    meals: [],
    todayKey: '2026-11-27',
  });

  assert.ok(!ctx.includes('Secret Goal'));
  assert.ok(ctx.includes('Sam'));
});

/* -------------------------------------------------------------------------- */
/* AI Coach Dual-Model Routing (Decision 1 + Generative Pool) Tests           */
/* -------------------------------------------------------------------------- */

import {
  buildDecisionClassificationInput,
  buildTargetedCoachingContext,
  type DailyCoachingContextInput,
} from './contextBuilders';
import type { AICoachClassificationResult } from '../domain/aiContracts';

function makeCoachContextFixture(): DailyCoachingContextInput {
  return {
    profile: {
      id: 'primary',
      displayName: 'Alex Mercer',
      bio: 'Private bio should not enter Decision 1 payload',
      focusAreas: ['Deep Focus', 'Consistent Habits'],
      onboardingCompleted: true,
      xp: 120,
      streakShields: 2,
      equippedBadgeId: null,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    privacy: {
      includeGoals: true,
      includeHabits: true,
      includeTasks: true,
      includeReflections: true,
      includeWorkouts: true,
      includeNutrition: true,
    },
    habits: [
      {
        id: 'h1',
        name: 'Morning Reading',
        description: '',
        category: 'Learning',
        icon: 'book',
        color: '#2F6F4E',
        frequencyType: 'daily',
        selectedWeekdays: [],
        weeklyTarget: 7,
        targetValue: 20,
        unit: 'minutes',
        startDate: '2026-11-01',
        notes: '',
        archived: false,
        paused: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ],
    habitLogs: [],
    goals: [
      {
        id: 'g1',
        title: 'Ship Meridian Architecture',
        description: '',
        category: 'Career',
        horizon: 'short',
        targetDate: '2026-12-15',
        status: 'active',
        priority: 'high',
        linkedHabitIds: ['h1'],
        notes: '',
        reflections: [],
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ],
    milestones: [],
    tasks: [
      {
        id: 't1',
        title: 'Finish Q4 Architecture Review',
        notes: '',
        date: '2026-11-27',
        block: 'morning',
        priority: 'high',
        category: 'Career',
        estimatedMinutes: 45,
        recurrence: 'none',
        completed: false,
        order: 0,
        createdAt: '2026-11-27T08:00:00Z',
        updatedAt: '2026-11-27T08:00:00Z',
      },
    ],
    reflections: [
      {
        id: 'r1',
        date: '2026-11-26',
        prompt: 'What worked?',
        content: 'Deep reflection private note on focus block',
        energyLevel: 4,
        gratitudeOrWin: 'Finished focus block',
        createdAt: '2026-11-26T20:00:00Z',
      },
    ],
    workouts: [],
    meals: [],
    todayKey: '2026-11-27',
  };
}

function makeClassification(
  overrides: Partial<AICoachClassificationResult> = {},
): AICoachClassificationResult {
  return {
    modelId: 'gemini-decision-1',
    latencyMs: 14,
    intent: {
      category: 'general_conversation',
      confidence: 0.9,
      probabilities: { general_conversation: 0.9, other: 0.1 },
    },
    complexity: {
      level: 'simple',
      score: 0.2,
      confidence: 0.88,
      probabilities: { '0': 0.88, '1': 0.1, '2': 0.02 },
    },
    responseRequirement: {
      style: 'short_direct',
      confidence: 0.85,
      probabilities: { short_direct: 0.85, conversational: 0.15 },
    },
    modelCapability: {
      tier: 'lite_sufficient',
      confidence: 0.9,
      probabilities: { lite_sufficient: 0.9, flash_preferred: 0.08, strong_reasoning: 0.02 },
    },
    contextRequirements: {
      needsHistory: { value: false, probability: 0.12, confidence: 0.88 },
      needsGoalsAndHabits: { value: false, probability: 0.1, confidence: 0.9 },
      needsMeridianRecords: { value: false, probability: 0.08, confidence: 0.92 },
      needsAdditionalRetrieval: { value: false, probability: 0.05, confidence: 0.95 },
    },
    usage: {
      estimatedInputTokens: 120,
      actualInputTokens: 115,
      totalOutputTokens: 0,
    },
    ...overrides,
  };
}

test('buildDecisionClassificationInput omits PII/raw records and buildTargetedCoachingContext filters by Decision 1 context plan', () => {
  const ctxInput = makeCoachContextFixture();
  const history = [
    { role: 'user' as const, content: 'Earlier turn 1' },
    { role: 'assistant' as const, content: 'Earlier reply 1' },
    { role: 'user' as const, content: 'How are my habits looking today?' },
  ];

  const decInput = buildDecisionClassificationInput({
    currentMessage: 'How are my habits looking today?',
    historyTurns: history,
    privacy: ctxInput.privacy,
    profile: ctxInput.profile,
    goals: ctxInput.goals,
    habits: ctxInput.habits,
    tasks: ctxInput.tasks,
    reflections: ctxInput.reflections,
    workouts: ctxInput.workouts,
    meals: ctxInput.meals,
  });

  const serialized = JSON.stringify(decInput);
  assert.ok(!serialized.includes('Alex Mercer'), 'Must not leak user displayName to Decision 1');
  assert.ok(!serialized.includes('Private bio'), 'Must not leak user bio to Decision 1');
  assert.ok(!serialized.includes('Deep reflection private note'), 'Must not leak raw reflection text to Decision 1');
  assert.equal(decInput.compactHistory.length, 2);
  assert.equal(decInput.contextOverview.hasGoals, true);
  assert.equal(decInput.contextOverview.hasHabits, true);

  const goalsOnly = buildTargetedCoachingContext(ctxInput, {
    includeGoalsAndHabits: true,
    includeMeridianRecords: false,
    includeAdditionalRetrieval: false,
  });
  assert.ok(goalsOnly.includes('Ship Meridian Architecture'));
  assert.ok(goalsOnly.includes('Morning Reading'));
  assert.ok(!goalsOnly.includes('Finish Q4 Architecture Review'));
  assert.ok(!goalsOnly.includes('Deep reflection private note'));
});

test('AIService.streamCoachConversation routes Simple -> Lite, Detailed multi-step reasoning -> Strongest verified Flash, and preserves conversation continuity', async () => {
  const coachCtx = makeCoachContextFixture();
  const localRouter = new LocalAIRoutingService({ rng: () => 0.01 });
  const observedStreams: Array<{ model?: string; systemInstruction: string; messages: Array<{ role: string; content: string }> }> = [];

  let mode: 'simple' | 'complex_plan' = 'simple';
  const svc = new AIService(
    createMockProvider({
      async classifyCoachTurn() {
        if (mode === 'simple') {
          return makeClassification();
        }
        return makeClassification({
          intent: {
            category: 'detailed_analysis',
            confidence: 0.92,
            probabilities: { detailed_analysis: 0.92, goal_planning: 0.08 },
          },
          complexity: {
            level: 'complex',
            score: 1.85,
            confidence: 0.91,
            probabilities: { '0': 0.02, '1': 0.1, '2': 0.88 },
          },
          responseRequirement: {
            style: 'multi_step_plan',
            confidence: 0.89,
            probabilities: { multi_step_plan: 0.89, detailed_reasoning: 0.11 },
          },
          modelCapability: {
            tier: 'strong_reasoning',
            confidence: 0.9,
            probabilities: { strong_reasoning: 0.9, flash_preferred: 0.09, lite_sufficient: 0.01 },
          },
          contextRequirements: {
            needsHistory: { value: true, probability: 0.88, confidence: 0.88 },
            needsGoalsAndHabits: { value: true, probability: 0.94, confidence: 0.94 },
            needsMeridianRecords: { value: true, probability: 0.9, confidence: 0.9 },
            needsAdditionalRetrieval: { value: true, probability: 0.82, confidence: 0.82 },
          },
        });
      },
      async streamChat(req) {
        observedStreams.push({
          model: req.selectedModel,
          systemInstruction: req.systemInstruction,
          messages: req.messages,
        });
        req.onDelta('Coach answer');
        return {
          text: 'Coach answer',
          model: req.selectedModel ?? 'auto',
          provider: 'gemini',
          usage: { promptTokens: 95, completionTokens: 25, totalTokens: 120 },
        };
      },
    }),
    localRouter,
  );

  // 1. Simple greeting -> selects Flash Lite and trims unneeded context modules
  const simpleMessages = [
    { role: 'user' as const, content: 'Old turn 1' },
    { role: 'assistant' as const, content: 'Old reply 1' },
    { role: 'user' as const, content: 'Old turn 2' },
    { role: 'assistant' as const, content: 'Old reply 2' },
    { role: 'user' as const, content: 'Old turn 3' },
    { role: 'user' as const, content: 'Quick hi!' },
  ];

  const simpleRes = await svc.streamCoachConversation({
    coachingTone: 'warm',
    coachContext: coachCtx,
    messages: simpleMessages,
    onDelta: () => {},
  });

  assert.ok(simpleRes.model.includes('flash-lite'), `Simple turn should pick Flash Lite, got ${simpleRes.model}`);
  assert.equal(simpleRes.coachRouting.decisionUsed, true);
  assert.equal(simpleRes.coachRouting.selectedComplexity, 'light');
  assert.equal(simpleRes.coachRouting.contextIncluded.goalsAndHabits, false);
  assert.equal(simpleRes.coachRouting.contextIncluded.meridianRecords, false);
  assert.equal(observedStreams[0].messages[observedStreams[0].messages.length - 1].content, 'Quick hi!');
  assert.ok(!observedStreams[0].systemInstruction.includes('Ship Meridian Architecture'));

  // 2. Detailed multi-step reasoning -> selects strongest verified Flash model & includes full targeted context
  mode = 'complex_plan';
  const complexRes = await svc.streamCoachConversation({
    coachingTone: 'analytical',
    coachContext: coachCtx,
    messages: [
      ...simpleMessages.slice(0, 4),
      { role: 'user' as const, content: 'Analyze my goals, tasks, and habits to design a multi-step 2-week plan.' },
    ],
    onDelta: () => {},
  });

  assert.equal(complexRes.model, 'gemini-3.8-flash');
  assert.equal(complexRes.coachRouting.selectedComplexity, 'complex');
  assert.equal(complexRes.coachRouting.contextIncluded.goalsAndHabits, true);
  assert.equal(complexRes.coachRouting.contextIncluded.meridianRecords, true);
  assert.equal(complexRes.coachRouting.contextIncluded.additionalRetrieval, true);
  assert.ok(observedStreams[1].systemInstruction.includes('Ship Meridian Architecture'));
  assert.ok(observedStreams[1].systemInstruction.includes('Finish Q4 Architecture Review'));
  assert.equal(
    observedStreams[1].messages[observedStreams[1].messages.length - 1].content,
    'Analyze my goals, tasks, and habits to design a multi-step 2-week plan.',
  );

  // Verify routing history captured decision metadata cleanly
  const history = await svc.getRoutingHistory(10);
  assert.equal(history.length, 2);
  assert.equal(history[0].decisionMetadata?.usedDecision1, true);
  assert.equal(history[0].decisionMetadata?.intent, 'detailed_analysis');
});

test('AIService.streamCoachConversation deduplicates concurrent/identical Decision 1 calls and handles timeouts, malformed/unavailable errors, and quota exhaustion gracefully', async () => {
  const coachCtx = makeCoachContextFixture();
  let now = Date.UTC(2026, 10, 27, 15, 0, 0);

  // A. Deduplication + TTL cache check
  let decisionCalls = 0;
  const dedupRouter = new LocalAIRoutingService({ now: () => now, rng: () => 0.2 });
  const dedupSvc = new AIService(
    createMockProvider({
      async classifyCoachTurn() {
        decisionCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return makeClassification({
          complexity: {
            level: 'standard',
            score: 1.0,
            confidence: 0.85,
            probabilities: { '0': 0.05, '1': 0.85, '2': 0.1 },
          },
          modelCapability: {
            tier: 'flash_preferred',
            confidence: 0.85,
            probabilities: { lite_sufficient: 0.05, flash_preferred: 0.85, strong_reasoning: 0.1 },
          },
        });
      },
      async streamChat(req) {
        req.onDelta('ok');
        return { text: 'ok', model: req.selectedModel ?? 'auto', provider: 'gemini' };
      },
    }),
    dedupRouter,
    { now: () => now },
  );

  // Fire two concurrent identical calls -> only 1 Decision 1 inference call fires
  await Promise.all([
    dedupSvc.streamCoachConversation({
      coachingTone: 'direct',
      coachContext: coachCtx,
      messages: [{ role: 'user', content: 'Same prompt concurrent' }],
      onDelta: () => {},
    }),
    dedupSvc.streamCoachConversation({
      coachingTone: 'direct',
      coachContext: coachCtx,
      messages: [{ role: 'user', content: 'Same prompt concurrent' }],
      onDelta: () => {},
    }),
  ]);
  assert.equal(decisionCalls, 1);

  // Repeat identical call within TTL hits cache -> still 1 call
  const cachedRes = await dedupSvc.streamCoachConversation({
    coachingTone: 'direct',
    coachContext: coachCtx,
    messages: [{ role: 'user', content: 'Same prompt concurrent' }],
    onDelta: () => {},
  });
  assert.equal(decisionCalls, 1);
  assert.equal(cachedRes.coachRouting.decisionCached, true);

  // Different message invalidates cache -> fires 2nd call
  await dedupSvc.streamCoachConversation({
    coachingTone: 'direct',
    coachContext: coachCtx,
    messages: [{ role: 'user', content: 'Different coaching question' }],
    onDelta: () => {},
  });
  assert.equal(decisionCalls, 2);

  // B. Timeout, Malformed response, and Decision 1 Quota Exhaustion fallback without blocking generative stream
  const failureCodes: Array<'TIMEOUT' | 'INVALID_RESPONSE' | 'RATE_LIMITED'> = [
    'TIMEOUT',
    'INVALID_RESPONSE',
    'RATE_LIMITED',
  ];

  for (const code of failureCodes) {
    const fbRouter = new LocalAIRoutingService({
      env: code === 'RATE_LIMITED' ? { MERIDIAN_GEMINI_DECISION_1_RPD_CAP: '1' } : {},
      now: () => now,
      rng: () => 0.1,
    });
    let calls = 0;
    const fbSvc = new AIService(
      createMockProvider({
        async classifyCoachTurn() {
          calls += 1;
          throw new AIError(code, `Simulated ${code}`, true);
        },
        async streamChat(req) {
          req.onDelta('Fallback works');
          return { text: 'Fallback works', model: req.selectedModel ?? 'auto', provider: 'gemini' };
        },
      }),
      fbRouter,
      { now: () => now },
    );

    const res = await fbSvc.streamCoachConversation({
      coachingTone: 'warm',
      coachContext: coachCtx,
      messages: [{ role: 'user', content: `Test fallback ${code}` }],
      onDelta: () => {},
    });

    assert.equal(res.text, 'Fallback works');
    assert.equal(res.coachRouting.decisionUsed, false);
    assert.equal(res.coachRouting.fallbackUsed, true);
    assert.equal(res.coachRouting.selectedComplexity, 'standard');
    assert.ok(res.coachRouting.contextIncluded.goalsAndHabits);
    assert.ok(res.coachRouting.contextIncluded.meridianRecords);
    assert.equal(calls, 1);
  }
});

test('AIService.streamCoachConversation skips Decision 1 once Decision 1 RPD is exhausted while generative models remain completely unaffected, and handles generative model fallback cleanly', async () => {
  const coachCtx = makeCoachContextFixture();
  const localRouter = new LocalAIRoutingService({
    env: { MERIDIAN_GEMINI_DECISION_1_RPD_CAP: '1' },
    rng: () => 0.01,
  });

  let decisionCalls = 0;
  let streamCalls = 0;
  const streamModels: string[] = [];

  const svc = new AIService(
    createMockProvider({
      async classifyCoachTurn() {
        decisionCalls += 1;
        return makeClassification({
          complexity: {
            level: 'complex',
            score: 1.8,
            confidence: 0.9,
            probabilities: { '0': 0.02, '1': 0.08, '2': 0.9 },
          },
          modelCapability: {
            tier: 'strong_reasoning',
            confidence: 0.9,
            probabilities: { strong_reasoning: 0.9, flash_preferred: 0.08, lite_sufficient: 0.02 },
          },
        });
      },
      async streamChat(req) {
        streamCalls += 1;
        if (req.selectedModel) streamModels.push(req.selectedModel);
        // Simulate first Flash model failing pre-delta on call #1 -> fallback to sibling Flash
        if (streamCalls === 1) {
          throw new AIError('RATE_LIMITED', '429 upstream Flash', true, 15_000);
        }
        req.onDelta('Streamed');
        return { text: 'Streamed', model: req.selectedModel ?? 'auto', provider: 'gemini' };
      },
    }),
    localRouter,
  );

  // Turn 1 uses Decision 1 (consumes RPD 1/1) + falls back between Flash models without downgrading to Lite
  const t1 = await svc.streamCoachConversation({
    coachingTone: 'direct',
    coachContext: coachCtx,
    messages: [{ role: 'user', content: 'Turn 1 complex strategic plan' }],
    onDelta: () => {},
  });
  assert.equal(decisionCalls, 1);
  assert.equal(streamModels.length, 2);
  assert.ok(!streamModels[0].includes('lite'));
  assert.ok(!streamModels[1].includes('lite'));
  assert.equal(t1.coachRouting.decisionUsed, true);

  // Turn 2 has a new prompt -> Decision 1 local quota exhausted (1/1) -> skips Decision 1 call completely!
  const t2 = await svc.streamCoachConversation({
    coachingTone: 'direct',
    coachContext: coachCtx,
    messages: [{ role: 'user', content: 'Turn 2 another coaching message' }],
    onDelta: () => {},
  });
  assert.equal(decisionCalls, 1, 'Decision 1 must not be called once its local RPD cap is reached');
  assert.equal(t2.coachRouting.decisionUsed, false);
  assert.equal(t2.coachRouting.fallbackUsed, true);
  assert.equal(t2.text, 'Streamed');

  const quotaSnap = await svc.getQuotaStatus();
  assert.equal(quotaSnap.decisionModel?.rpdUsed, 1);
  assert.equal(quotaSnap.decisionModel?.rejectedRequests, 1);
});

