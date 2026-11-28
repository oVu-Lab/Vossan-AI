import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GEMINI_MODEL_POOL,
  resolveGeminiModelPoolRuntime,
} from '../config/aiGovernanceConfig';
import { AIError } from '../domain/aiContracts';
import { getPacificDateKey } from '../domain/aiRouting';
import {
  createInMemoryRoutingBackingData,
  InMemoryLocalRoutingStore,
  LocalAIRoutingService,
} from './localRoutingService';

/**
 * Exhaustive Local-First Multi-Generation Gemini Model Pool & Routing Tests.
 *
 * Uses strictly simulated quotas & clocks — consumes ZERO real Gemini API quota.
 */

test('model pool exposes all 7 configured models with unverified/404 models disabled by default and toggleable via config', () => {
  const defaultPool = resolveGeminiModelPoolRuntime({});
  assert.equal(defaultPool.length, 7);
  assert.equal(GEMINI_MODEL_POOL.length, 7);

  const previewDefault = defaultPool.find((m) => m.id === 'gemini-3-flash-preview');
  assert.ok(previewDefault);
  assert.equal(previewDefault.enabled, false);
  assert.equal(previewDefault.verified, false);

  const retired25Flash = defaultPool.find((m) => m.id === 'gemini-2.5-flash');
  const retired25Lite = defaultPool.find((m) => m.id === 'gemini-2.5-flash-lite');
  assert.equal(retired25Flash?.enabled, false);
  assert.equal(retired25Lite?.enabled, false);

  const enabledDefaultIds = defaultPool.filter((m) => m.enabled).map((m) => m.id);
  assert.deepEqual(enabledDefaultIds.sort(), [
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
  ]);

  // Every enabled model enforces conservative operating safety caps below 100% of supplied limits
  for (const m of defaultPool) {
    assert.ok(m.rpmCap < m.rpmLimit, `${m.id} rpmCap (${m.rpmCap}) must be < rpmLimit (${m.rpmLimit})`);
    assert.ok(m.tpmCap < m.tpmLimit, `${m.id} tpmCap (${m.tpmCap}) must be < tpmLimit (${m.tpmLimit})`);
    assert.ok(m.rpdCap < m.rpdLimit, `${m.id} rpdCap (${m.rpdCap}) must be < rpdLimit (${m.rpdLimit})`);
  }

  // Config-only toggle enables preview or legacy model without changing feature code
  const previewEnabledPool = resolveGeminiModelPoolRuntime({
    MERIDIAN_GEMINI_ENABLE_MODELS: 'gemini-3-flash-preview,gemini-2.5-flash',
  });
  const previewEnabled = previewEnabledPool.find((m) => m.id === 'gemini-3-flash-preview');
  assert.equal(previewEnabled?.enabled, true);
  assert.equal(previewEnabledPool.find((m) => m.id === 'gemini-2.5-flash')?.enabled, true);
});

test('independent per-model quota counters prevent one saturated model from blocking sibling generations', async () => {
  let now = Date.UTC(2026, 6, 15, 18, 0, 0);
  // Deterministic RNG picks first candidate first so we exhaust 3.8 Flash RPM cleanly
  const router = new LocalAIRoutingService({
    now: () => now,
    rng: () => 0.01,
    sleep: async () => {},
  });

  // Complex tasks only use enabled Flash models (3.8, 3.6 -> 4 RPM cap each = 8 total RPM across 2 active generations)
  const chosen: string[] = [];
  for (let i = 0; i < 8; i++) {
    const lease = await router.acquireGeminiRoute({
      capabilityId: 'weekly_progress_review',
      estimatedInputTokens: 500,
    });
    chosen.push(lease.modelId);
  }

  const counts = chosen.reduce<Record<string, number>>((acc, id) => {
    acc[id] = (acc[id] ?? 0) + 1;
    return acc;
  }, {});

  assert.equal(counts['gemini-3.8-flash'], 4);
  assert.equal(counts['gemini-3.6-flash'], 4);
  assert.equal(counts['gemini-2.5-flash'], undefined, 'Disabled 2.5 Flash model must never be selected by default');
  assert.equal(counts['gemini-3-flash-preview'], undefined, 'Disabled preview model must never be selected');
  assert.equal(counts['gemini-3.5-flash-lite'], undefined, 'Complex task must never downgrade to Lite');

  // 9th complex call within same 60s window MUST fail (never downgrading to Lite even though Lite has 100% quota!)
  await assert.rejects(
    () =>
      router.acquireGeminiRoute({
        capabilityId: 'weekly_progress_review',
        estimatedInputTokens: 500,
      }),
    (err: unknown) => err instanceof AIError && err.code === 'RATE_LIMITED',
  );

  // Meanwhile, Light tasks still run freely on Flash Lite models because counters are independent!
  const lightLease = await router.acquireGeminiRoute({
    capabilityId: 'habit_feedback',
    estimatedInputTokens: 300,
  });
  assert.ok(lightLease.modelId.includes('flash-lite'));

  // Advance 61s -> Flash rolling RPM windows recover
  now += 61_000;
  const recovered = await router.acquireGeminiRoute({
    capabilityId: 'weekly_progress_review',
    estimatedInputTokens: 500,
  });
  assert.ok(!recovered.modelId.includes('lite'));
});

test('weighted multi-generation distribution spreads load across generations and shifts away from depleted models', async () => {
  let now = Date.UTC(2026, 6, 15, 19, 0, 0);
  // Deterministic low-discrepancy sequence across [0, 1)
  let step = 0;
  const seqRng = () => {
    step += 1;
    return ((step * 0.37) % 0.999);
  };

  const router = new LocalAIRoutingService({
    now: () => now,
    rng: seqRng,
    sleep: async () => {},
  });

  // Run 24 light tasks across two minutes -> should distribute across 3.5-lite, 3.1-lite, and 2.5-lite
  const lightSelected: string[] = [];
  for (let i = 0; i < 24; i++) {
    if (i === 12) now += 65_000;
    const lease = await router.acquireGeminiRoute({
      capabilityId: 'short_summary',
      estimatedInputTokens: 200,
    });
    lightSelected.push(lease.modelId);
  }

  const uniqueLightModels = new Set(lightSelected);
  assert.ok(uniqueLightModels.size >= 2, `Expected light tasks to distribute across Lite generations, got: ${[...uniqueLightModels].join(', ')}`);
  for (const id of uniqueLightModels) {
    assert.ok(id.includes('flash-lite'), `Light tasks should prefer Flash Lite pool when healthy (saw ${id})`);
  }

  // Run 15 standard tasks across minutes -> should spread across multiple generations instead of burning only 3.8 Flash
  now += 120_000;
  const standardSelected: string[] = [];
  for (let i = 0; i < 15; i++) {
    if (i > 0 && i % 5 === 0) now += 65_000;
    const lease = await router.acquireGeminiRoute({
      capabilityId: 'daily_plan_generator',
      estimatedInputTokens: 300,
    });
    standardSelected.push(lease.modelId);
  }
  const uniqueStandard = new Set(standardSelected);
  assert.ok(
    uniqueStandard.size >= 3,
    `Expected standard tasks to spread across >=3 generations/models, got: ${[...uniqueStandard].join(', ')}`,
  );
  // 2.5 Flash Lite is restricted to Light tasks only — never chosen for Standard tasks
  assert.ok(!uniqueStandard.has('gemini-2.5-flash-lite'), '2.5 Flash Lite must not serve Standard tasks');
});

test('model health tracking handles 404, 429, transient 5xx (never permanent disable after 1 error), and controlled recovery', async () => {
  let now = Date.UTC(2026, 6, 15, 20, 0, 0);
  const router = new LocalAIRoutingService({
    now: () => now,
    rng: () => 0.01,
    sleep: async () => {},
  });

  // 1. Single 5xx failure degrades model slightly but does NOT disable it
  const l1 = await router.acquireGeminiRoute({
    capabilityId: 'weekly_progress_review',
    estimatedInputTokens: 400,
  });
  const firstModel = l1.modelId;
  await router.reconcileFailure(l1, {
    capabilityId: 'weekly_progress_review',
    error: new AIError('SERVICE_UNAVAILABLE', '503 overloaded', true),
    latencyMs: 1200,
  });

  let status = await router.getLocalQuotaStatus();
  assert.equal(status.models[firstModel].healthStatus, 'degraded');
  assert.equal(status.models[firstModel].cooldownActive, false);

  // 2. Two more consecutive 5xx failures (total 3 = threshold) temporarily disable that model
  for (let i = 0; i < 2; i++) {
    await router.reconcileFailure(
      { ...l1, reservationId: `fake-5xx-${i}` },
      {
        capabilityId: 'weekly_progress_review',
        error: new AIError('SERVICE_UNAVAILABLE', '503 overloaded', true),
        latencyMs: 1500,
      },
    );
  }
  status = await router.getLocalQuotaStatus();
  assert.equal(status.models[firstModel].healthStatus, 'disabled');
  assert.ok(status.models[firstModel].cooldownRemainingMs >= 50_000);

  // Next complex request automatically falls back to another Flash generation
  const l2 = await router.acquireGeminiRoute({
    capabilityId: 'weekly_progress_review',
    estimatedInputTokens: 400,
  });
  assert.notEqual(l2.modelId, firstModel);

  // 3. Controlled recovery: after disable window passes, model automatically re-enters healthy pool
  now += 65_000;
  status = await router.getLocalQuotaStatus();
  assert.notEqual(status.models[firstModel].healthStatus, 'disabled');

  // 4. 404 MODEL_UNAVAILABLE triggers longer temporary disable & releases uncommitted RPD slot
  const rpdBefore404 = status.models[l2.modelId].rpdUsed;
  await router.reconcileFailure(l2, {
    capabilityId: 'weekly_progress_review',
    error: new AIError('MODEL_UNAVAILABLE', '404 model not found', false),
  });
  status = await router.getLocalQuotaStatus();
  assert.equal(status.models[l2.modelId].healthStatus, 'disabled');
  assert.equal(status.models[l2.modelId].rpdUsed, rpdBefore404 - 1, '404 should not burn daily RPD count');
});

test('local persistence recovers exact quota & health state across simulated browser restarts', async () => {
  let now = Date.UTC(2026, 6, 15, 21, 0, 0);
  const persistentBacking = createInMemoryRoutingBackingData();

  // Session 1 (before page reload / browser restart)
  const store1 = new InMemoryLocalRoutingStore(persistentBacking);
  const router1 = new LocalAIRoutingService({ store: store1, now: () => now, rng: () => 0.01 });

  const lease = await router1.acquireGeminiRoute({
    capabilityId: 'weekly_progress_review',
    estimatedInputTokens: 1_000,
  });
  await router1.reconcileSuccess(lease, {
    capabilityId: 'weekly_progress_review',
    usage: { promptTokens: 450, completionTokens: 210, totalTokens: 660 },
    latencyMs: 820,
  });

  // Session 2 (fresh LocalAIRoutingService + fresh store instance pointing to persisted DB)
  const store2 = new InMemoryLocalRoutingStore(persistentBacking);
  const router2 = new LocalAIRoutingService({ store: store2, now: () => now, rng: () => 0.01 });

  const statusAfterRestart = await router2.getLocalQuotaStatus();
  const persistedModel = statusAfterRestart.models[lease.modelId];
  assert.equal(persistedModel.rpdUsed, 1);
  assert.equal(persistedModel.rpmUsed, 1);
  assert.equal(persistedModel.tpmUsed, 450);
  assert.equal(persistedModel.dailyActualInputTokens, 450);
  assert.equal(persistedModel.dailyOutputTokens, 210);
  assert.equal(persistedModel.avgLatencyMs, 820);

  const history = await router2.getRoutingHistory(10);
  assert.equal(history.length, 1);
  assert.equal(history[0].selectedModel, lease.modelId);
  assert.equal(history[0].outcome, 'success');
});

test('multi-tab atomic coordination prevents duplicate quota reservations across simultaneous tabs', async () => {
  const now = Date.UTC(2026, 6, 15, 22, 0, 0);
  const sharedBacking = createInMemoryRoutingBackingData();

  // Two independent browser tabs sharing the same persistent backing + exclusive lock
  const tabA = new LocalAIRoutingService({
    store: new InMemoryLocalRoutingStore(sharedBacking),
    now: () => now,
    rng: () => 0.01,
    sleep: async () => {},
  });
  const tabB = new LocalAIRoutingService({
    store: new InMemoryLocalRoutingStore(sharedBacking),
    now: () => now,
    rng: () => 0.01,
    sleep: async () => {},
  });

  // Fire 14 simultaneous Complex requests across Tab A and Tab B (total enabled Flash RPM across 2 models = 8)
  const promises = Array.from({ length: 14 }, (_, i) =>
    (i % 2 === 0 ? tabA : tabB)
      .acquireGeminiRoute({
        capabilityId: 'weekly_progress_review',
        estimatedInputTokens: 300,
      })
      .then((lease) => ({ ok: true as const, modelId: lease.modelId }))
      .catch((err: unknown) => ({ ok: false as const, code: err instanceof AIError ? err.code : 'ERR' })),
  );

  const results = await Promise.all(promises);
  const allowed = results.filter((r) => r.ok);
  const rejected = results.filter((r) => !r.ok);

  assert.equal(allowed.length, 8, 'Total concurrent Flash reservations across 2 enabled Flash models must be strictly capped at 8');
  assert.equal(rejected.length, 6);

  const snap = await tabA.getLocalQuotaStatus();
  assert.equal(snap.models['gemini-3.8-flash'].rpmUsed, 4);
  assert.equal(snap.models['gemini-3.6-flash'].rpmUsed, 4);
  assert.equal(snap.models['gemini-2.5-flash'].rpmUsed, 0);
});

test('brief local queueing waits once when short cooldown will expire within maxQueueWaitMs', async () => {
  let now = Date.UTC(2026, 6, 15, 23, 0, 0);
  let sleptMs = 0;

  const router = new LocalAIRoutingService({
    now: () => now,
    rng: () => 0.01,
    sleep: async (ms) => {
      sleptMs += ms;
      now += ms;
    },
  });

  // Put both enabled Flash models into a short 2-second cooldown
  for (const modelId of ['gemini-3.8-flash', 'gemini-3.6-flash']) {
    const lease = await router.acquireGeminiRoute({
      capabilityId: 'weekly_progress_review',
      estimatedInputTokens: 200,
    });
    await router.reconcileFailure(lease, {
      capabilityId: 'weekly_progress_review',
      error: new AIError('RATE_LIMITED', 'Short 2s cooldown', true, 2_000),
    });
    assert.ok(modelId);
  }

  // Next request should wait ~2s cleanly (instead of failing immediately) and succeed!
  const queuedLease = await router.acquireGeminiRoute({
    capabilityId: 'weekly_progress_review',
    estimatedInputTokens: 200,
  });
  assert.ok(sleptMs >= 2_000 && sleptMs <= 6_000, `Expected brief queue sleep, got ${sleptMs}ms`);
  assert.ok(!queuedLease.modelId.includes('lite'));
});

test('local RPD resets cleanly at Pacific Time midnight (America/Los_Angeles) across DST', async () => {
  // 2026-07-15 23:55:00 PDT = 2026-07-16 06:55:00 UTC
  let now = Date.UTC(2026, 6, 16, 6, 55, 0);
  assert.equal(getPacificDateKey(now), '2026-07-15');

  // Override RPD caps to 2 per enabled Flash model so test runs fast
  const router = new LocalAIRoutingService({
    env: {
      MERIDIAN_GEMINI_3_8_FLASH_RPD_CAP: '2',
      MERIDIAN_GEMINI_3_6_FLASH_RPD_CAP: '2',
    },
    now: () => now,
    rng: () => 0.01,
    sleep: async () => {},
  });

  // Exhaust both enabled Flash models' daily RPD (2 * 2 = 4 calls)
  for (let i = 0; i < 4; i++) {
    const l = await router.acquireGeminiRoute({
      capabilityId: 'weekly_progress_review',
      estimatedInputTokens: 200,
    });
    assert.ok(!l.modelId.includes('lite'));
  }

  // 5th call before Pacific midnight is blocked with QUOTA_EXHAUSTED
  await assert.rejects(
    () =>
      router.acquireGeminiRoute({
        capabilityId: 'weekly_progress_review',
        estimatedInputTokens: 200,
      }),
    (err: unknown) => err instanceof AIError && err.code === 'QUOTA_EXHAUSTED',
  );

  // Advance 6 minutes past midnight PDT -> 2026-07-16 00:01:00 PDT
  now += 6 * 60_000;
  assert.equal(getPacificDateKey(now), '2026-07-16');

  const afterMidnight = await router.acquireGeminiRoute({
    capabilityId: 'weekly_progress_review',
    estimatedInputTokens: 200,
  });
  assert.ok(!afterMidnight.modelId.includes('lite'));
});

import { evaluateDecision1Classification } from '../domain/aiRouting';
import { GEMINI_DECISION_MODEL_ID } from '../config/aiGovernanceConfig';
import type { AICoachClassificationResult } from '../domain/aiContracts';

function sampleClassification(
  overrides: Partial<AICoachClassificationResult> = {},
): AICoachClassificationResult {
  return {
    modelId: GEMINI_DECISION_MODEL_ID,
    latencyMs: 12,
    intent: {
      category: 'habit_assistance',
      confidence: 0.9,
      probabilities: { habit_assistance: 0.9, other: 0.1 },
    },
    complexity: {
      level: 'standard',
      score: 1.0,
      confidence: 0.85,
      probabilities: { '0': 0.05, '1': 0.85, '2': 0.1 },
    },
    responseRequirement: {
      style: 'structured_explanation',
      confidence: 0.82,
      probabilities: { structured_explanation: 0.82, conversational: 0.18 },
    },
    modelCapability: {
      tier: 'flash_preferred',
      confidence: 0.86,
      probabilities: { lite_sufficient: 0.05, flash_preferred: 0.86, strong_reasoning: 0.09 },
    },
    contextRequirements: {
      needsHistory: { value: true, probability: 0.78, confidence: 0.78 },
      needsGoalsAndHabits: { value: true, probability: 0.91, confidence: 0.91 },
      needsMeridianRecords: { value: false, probability: 0.15, confidence: 0.85 },
      needsAdditionalRetrieval: { value: false, probability: 0.1, confidence: 0.9 },
    },
    usage: {
      estimatedInputTokens: 150,
      actualInputTokens: 140,
      totalOutputTokens: 0,
    },
    ...overrides,
  };
}

test('evaluateDecision1Classification enforces confidence thresholds and conservative fallback without aggressive downgrading', () => {
  // Low confidence even if classified simple -> must NOT downgrade to light; preserves full context
  const lowConf = evaluateDecision1Classification(
    sampleClassification({
      complexity: {
        level: 'simple',
        score: 0.3,
        confidence: 0.38,
        probabilities: { '0': 0.38, '1': 0.35, '2': 0.27 },
      },
      modelCapability: {
        tier: 'lite_sufficient',
        confidence: 0.42,
        probabilities: { lite_sufficient: 0.42, flash_preferred: 0.38, strong_reasoning: 0.2 },
      },
    }),
  );
  assert.equal(lowConf.lowConfidenceFallback, true);
  assert.equal(lowConf.complexity, 'standard');
  assert.equal(lowConf.contextPlan.includeGoalsAndHabits, true);
  assert.equal(lowConf.contextPlan.includeMeridianRecords, true);
  assert.equal(lowConf.contextPlan.maxHistoryTurns, 12);

  // Low confidence WITH elevated complexity signal -> escalates conservatively to complex
  const lowConfElevated = evaluateDecision1Classification(
    sampleClassification({
      complexity: {
        level: 'complex',
        score: 1.5,
        confidence: 0.48,
        probabilities: { '0': 0.12, '1': 0.4, '2': 0.48 },
      },
    }),
  );
  assert.equal(lowConfElevated.lowConfidenceFallback, true);
  assert.equal(lowConfElevated.complexity, 'complex');
  assert.equal(lowConfElevated.preferStrongestVerified, true);
});

test('LocalAIRoutingService tracks Decision 1 quota independently from Flash/Lite pools and routes acquireGeminiCoachRoute dynamically', async () => {
  let now = Date.UTC(2026, 10, 27, 16, 0, 0);
  const router = new LocalAIRoutingService({
    env: { MERIDIAN_GEMINI_DECISION_1_RPM_CAP: '2' },
    now: () => now,
    rng: () => 0.01,
    sleep: async () => {},
  });

  // 1. Exhaust Decision 1 RPM (2)
  const d1 = await router.acquireDecisionRoute({ estimatedInputTokens: 200 });
  const d2 = await router.acquireDecisionRoute({ estimatedInputTokens: 200 });
  assert.equal(d1.available, true);
  assert.equal(d2.available, true);
  await router.reconcileDecisionSuccess(d1.lease!, { actualInputTokens: 120, latencyMs: 18 });
  await router.reconcileDecisionSuccess(d2.lease!, { actualInputTokens: 130, latencyMs: 22 });

  const d3Blocked = await router.acquireDecisionRoute({ estimatedInputTokens: 200 });
  assert.equal(d3Blocked.available, false);
  assert.equal(d3Blocked.code, 'RATE_LIMITED');

  // 2. Generative pool must remain completely untouched by Decision 1 usage!
  const quotaBeforeChat = await router.getLocalQuotaStatus();
  assert.equal(quotaBeforeChat.decisionModel?.rpmUsed, 2);
  assert.equal(quotaBeforeChat.decisionModel?.rejectedRequests, 1);
  assert.equal(quotaBeforeChat.decisionModel?.avgLatencyMs, 19);
  for (const m of Object.values(quotaBeforeChat.models)) {
    assert.equal(m.rpmUsed, 0);
    assert.equal(m.rpdUsed, 0);
  }

  // 3. acquireGeminiCoachRoute with null classification falls back cleanly to standard pool
  const fallbackCoach = await router.acquireGeminiCoachRoute({
    classification: null,
    fallbackReason: 'Decision 1 RPM cap reached',
    estimatedInputTokens: 400,
  });
  assert.equal(fallbackCoach.evaluation.lowConfidenceFallback, true);
  assert.equal(fallbackCoach.lease.complexity, 'standard');
  assert.equal(fallbackCoach.decisionMetadata.usedDecision1, false);
  assert.equal(fallbackCoach.decisionMetadata.fallbackUsed, true);

  // 4. acquireGeminiCoachRoute with detailed multi-step reasoning picks strongest verified Flash model (3.8)
  const strongCoach = await router.acquireGeminiCoachRoute({
    classification: sampleClassification({
      intent: {
        category: 'detailed_analysis',
        confidence: 0.94,
        probabilities: { detailed_analysis: 0.94, other: 0.06 },
      },
      complexity: {
        level: 'complex',
        score: 1.9,
        confidence: 0.92,
        probabilities: { '0': 0.01, '1': 0.07, '2': 0.92 },
      },
      responseRequirement: {
        style: 'multi_step_plan',
        confidence: 0.91,
        probabilities: { multi_step_plan: 0.91, detailed_reasoning: 0.09 },
      },
      modelCapability: {
        tier: 'strong_reasoning',
        confidence: 0.93,
        probabilities: { strong_reasoning: 0.93, flash_preferred: 0.06, lite_sufficient: 0.01 },
      },
    }),
    estimatedInputTokens: 450,
  });
  assert.equal(strongCoach.lease.modelId, 'gemini-3.8-flash');
  assert.equal(strongCoach.lease.complexity, 'complex');
  assert.equal(strongCoach.decisionMetadata.usedDecision1, true);
});

