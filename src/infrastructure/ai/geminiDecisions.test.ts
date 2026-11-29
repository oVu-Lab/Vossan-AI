import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GEMINI_DECISION_MODEL_ID } from '../../config/aiGovernanceConfig';
import { AIError } from '../../domain/aiContracts';
import {
  COACH_DECISION_QUESTIONS,
  GEMINI_DECISIONS_PATH,
  type DecisionChoiceAnswer,
  type DecisionNoulAnswer,
  type DecisionScoreAnswer,
  type GeminiDecisionsApiRequest,
} from '../../domain/geminiDecisions';
import { DirectBrowserAIProvider, type LocalKeyStorageLike } from './directBrowserAIProvider';

const SYNTHETIC_STD_KEY = ['AI', 'za', 'SyDecisionTestKey0000000000001'].join('');
const SYNTHETIC_AQ_KEY = ['AQ.', 'Ab8RN6DecisionTestKey00000000002'].join('');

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

interface CapturedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown>;
}

describe('Gemini Decisions API (v1beta/decisions) Regression Suite', () => {
  it('1 & 2 & 3. Sends valid noul question to v1beta/decisions with model, input, questions, and x-goog-api-key header', async () => {
    const captured: CapturedRequest[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      captured.push({
        url: String(input),
        method: init?.method ?? 'GET',
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      });
      return new Response(
        JSON.stringify({
          answers: {
            is_damaged: { type: 'noul', noul: 0.96, confidence: 0.96 },
          },
          usage: {
            total_input_tokens: 100,
            input_tokens_by_modality: [{ modality: 'text', tokens: 100 }],
            total_output_tokens: 0,
            total_tokens: 100,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const provider = new DirectBrowserAIProvider({ storage: createMemoryStorage(), fetchImpl });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_STD_KEY });

    const res = await provider.evaluateDecisions({
      model: GEMINI_DECISION_MODEL_ID,
      input: 'The ceramic mug arrived with a hairline crack.',
      questions: {
        is_damaged: {
          type: 'noul',
          instructions: 'Did the item arrive damaged?',
          criteria: {
            true_description: 'Physical damage or breakage.',
            false_description: 'Preference or shipping delay only.',
          },
        },
      },
    });

    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, 'https://generativelanguage.googleapis.com/v1beta/decisions');
    assert.ok(captured[0].url.endsWith(GEMINI_DECISIONS_PATH));
    assert.ok(!captured[0].url.includes('v1alpha'), 'Must use v1beta, never v1alpha');
    assert.ok(!captured[0].url.includes('/api/'), 'Must never call Meridian Worker /api/*');
    assert.ok(!captured[0].url.includes(SYNTHETIC_STD_KEY), 'API key must never appear in URL');
    assert.equal(captured[0].method, 'POST');
    assert.equal(captured[0].headers.get('x-goog-api-key'), SYNTHETIC_STD_KEY);
    assert.equal(captured[0].body.model, 'gemini-decision-1');
    assert.equal(captured[0].body.input, 'The ceramic mug arrived with a hairline crack.');
    assert.deepEqual(Object.keys(captured[0].body.questions as Record<string, unknown>), ['is_damaged']);

    const ans = res.answers.is_damaged as DecisionNoulAnswer;
    assert.equal(ans.type, 'noul');
    assert.equal(ans.noul, 0.96);
    assert.equal(ans.confidence, 0.96);
    assert.equal(res.usage?.total_input_tokens, 100);
    assert.equal(res.usage?.total_output_tokens, 0);
  });

  it('4. Evaluates a valid choice question and preserves choice, probabilities, and confidence', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (_input, init) => {
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            answers: {
              department: {
                type: 'choice',
                choice: 'billing',
                probabilities: { billing: 0.94, technical: 0.03, other: 0.03 },
                confidence: 0.94,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_STD_KEY });

    const res = await provider.evaluateDecisions({
      model: GEMINI_DECISION_MODEL_ID,
      input: 'I was billed twice for my annual renewal.',
      questions: {
        department: {
          type: 'choice',
          instructions: 'Which team should handle this request?',
          criteria: {
            billing: 'Invoices, charges, and refunds.',
            technical: 'App crashes or feature bugs.',
            other: 'Anything else.',
          },
        },
      },
    });

    assert.ok(capturedBody);
    const ans = res.answers.department as DecisionChoiceAnswer;
    assert.equal(ans.type, 'choice');
    assert.equal(ans.choice, 'billing');
    assert.equal(ans.confidence, 0.94);
    assert.deepEqual(ans.probabilities, { billing: 0.94, technical: 0.03, other: 0.03 });
  });

  it('5. Evaluates a valid score question and preserves score, probabilities, legend, and confidence', async () => {
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            answers: {
              severity: {
                type: 'score',
                score: 1.15,
                legend: {
                  '0': 'Cosmetic issue.',
                  '1': 'Workaround available.',
                  '2': 'Completely blocked.',
                },
                probabilities: { '0': 0.05, '1': 0.75, '2': 0.2 },
                confidence: 0.75,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_STD_KEY });

    const res = await provider.evaluateDecisions({
      model: GEMINI_DECISION_MODEL_ID,
      input: 'CSV export fails on Safari but works in Chrome.',
      questions: {
        severity: {
          type: 'score',
          instructions: 'How severe is this issue?',
          criteria: ['Cosmetic issue.', 'Workaround available.', 'Completely blocked.'],
        },
      },
    });

    const ans = res.answers.severity as DecisionScoreAnswer;
    assert.equal(ans.type, 'score');
    assert.equal(ans.score, 1.15);
    assert.equal(ans.confidence, 0.75);
    assert.deepEqual(ans.probabilities, { '0': 0.05, '1': 0.75, '2': 0.2 });
    assert.equal(ans.legend?.['1'], 'Workaround available.');
  });

  it('6 & 10. Integration: DirectBrowserAIProvider.classifyCoachTurn sends complete multi-question JSON body and parses all 8 answers with probabilities & confidence', async () => {
    const captured: CapturedRequest[] = [];
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input, init) => {
        captured.push({
          url: String(input),
          method: init?.method ?? 'GET',
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
        });
        return new Response(
          JSON.stringify({
            answers: {
              intent: {
                type: 'choice',
                choice: 'goal_planning',
                confidence: 0.92,
                probabilities: { goal_planning: 0.92, productivity_assistance: 0.06, other: 0.02 },
              },
              complexity: {
                type: 'score',
                score: 1.72,
                confidence: 0.85,
                legend: { '0': 'Simple', '1': 'Standard', '2': 'Complex' },
                probabilities: { '0': 0.02, '1': 0.24, '2': 0.74 },
              },
              response_style: {
                type: 'choice',
                choice: 'multi_step_plan',
                confidence: 0.89,
                probabilities: { multi_step_plan: 0.89, structured_explanation: 0.11 },
              },
              capability_tier: {
                type: 'choice',
                choice: 'strong_reasoning',
                confidence: 0.84,
                probabilities: { strong_reasoning: 0.84, flash_preferred: 0.14, lite_sufficient: 0.02 },
              },
              needs_history: { type: 'noul', noul: 0.78, confidence: 0.78 },
              needs_goals_habits: { type: 'noul', noul: 0.96, confidence: 0.96 },
              needs_records: { type: 'noul', noul: 0.64, confidence: 0.64 },
              needs_retrieval: { type: 'noul', noul: 0.22, confidence: 0.78 },
            },
            usage: {
              total_input_tokens: 248,
              total_output_tokens: 0,
              total_tokens: 248,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });

    const result = await provider.classifyCoachTurn({
      currentMessage: 'Help me turn my Q1 focus goal into weekly milestones.',
      compactHistory: [{ role: 'user', summary: 'I want better morning focus.' }],
      contextOverview: {
        hasGoals: true,
        hasHabits: true,
        hasTasks: true,
        hasReflections: false,
        hasWorkouts: false,
        hasNutrition: false,
        focusAreas: ['Deep Work'],
      },
    });

    // Validate complete outgoing HTTP request & JSON body
    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, 'https://generativelanguage.googleapis.com/v1beta/decisions');
    assert.equal(captured[0].headers.get('x-goog-api-key'), SYNTHETIC_AQ_KEY);
    assert.ok(!captured[0].url.includes(SYNTHETIC_AQ_KEY));
    assert.equal(captured[0].body.model, 'gemini-decision-1');
    assert.ok(Array.isArray(captured[0].body.input) && captured[0].body.input.length === 2);

    const sentQuestions = captured[0].body.questions as Record<string, { type: string; instructions: string }>;
    assert.deepEqual(Object.keys(sentQuestions).sort(), Object.keys(COACH_DECISION_QUESTIONS).sort());
    assert.equal(sentQuestions.intent.type, 'choice');
    assert.equal(sentQuestions.complexity.type, 'score');
    assert.equal(sentQuestions.needs_goals_habits.type, 'noul');
    for (const q of Object.values(sentQuestions)) {
      assert.ok(typeof q.instructions === 'string' && q.instructions.trim().length > 0);
    }

    // Validate parsed response preserves answers, probabilities, confidence, and usage
    assert.equal(result.modelId, 'gemini-decision-1');
    assert.equal(result.intent.category, 'goal_planning');
    assert.equal(result.intent.confidence, 0.92);
    assert.deepEqual(result.intent.probabilities, { goal_planning: 0.92, productivity_assistance: 0.06, other: 0.02 });
    assert.equal(result.complexity.level, 'complex');
    assert.equal(result.complexity.score, 1.72);
    assert.equal(result.complexity.confidence, 0.85);
    assert.equal(result.responseRequirement.style, 'multi_step_plan');
    assert.equal(result.modelCapability.tier, 'strong_reasoning');
    assert.equal(result.contextRequirements.needsGoalsAndHabits.value, true);
    assert.equal(result.contextRequirements.needsGoalsAndHabits.probability, 0.96);
    assert.equal(result.contextRequirements.needsAdditionalRetrieval.value, false);
    assert.equal(result.contextRequirements.needsAdditionalRetrieval.confidence, 0.78);
    assert.equal(result.usage.actualInputTokens, 248);
    assert.equal(result.usage.totalOutputTokens, 0);
  });

  it('7 & 8. Rejects empty questions, missing instructions, invalid criteria, and empty input BEFORE network transmission', async () => {
    let fetchCalls = 0;
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response('{}', { status: 200 });
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_STD_KEY });

    const invalidRequests: GeminiDecisionsApiRequest[] = [
      // Empty questions map
      { model: GEMINI_DECISION_MODEL_ID, input: 'Valid input', questions: {} },
      // Missing / blank instructions
      {
        model: GEMINI_DECISION_MODEL_ID,
        input: 'Valid input',
        questions: { q1: { type: 'noul', instructions: '   ' } },
      },
      // Choice with fewer than 2 options
      {
        model: GEMINI_DECISION_MODEL_ID,
        input: 'Valid input',
        questions: { q1: { type: 'choice', instructions: 'Pick one', criteria: { only_one: 'One' } } },
      },
      // Score with empty level description
      {
        model: GEMINI_DECISION_MODEL_ID,
        input: 'Valid input',
        questions: { q1: { type: 'score', instructions: 'Rate it', criteria: ['Low', ''] } },
      },
      // Empty input string
      {
        model: GEMINI_DECISION_MODEL_ID,
        input: '   ',
        questions: { q1: { type: 'noul', instructions: 'Is it valid?' } },
      },
    ];

    for (const badReq of invalidRequests) {
      await assert.rejects(
        () => provider.evaluateDecisions(badReq),
        (err: unknown) => err instanceof AIError && err.code === 'INVALID_INPUT',
      );
    }

    assert.equal(fetchCalls, 0, 'Invalid requests must never trigger a network call');
  });

  it('9 & 11. Handles API error responses without fabricating answers and never exposes API keys in URL or errors', async () => {
    const provider400 = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            error: {
              message: `Request must contain at least one question. key=${SYNTHETIC_AQ_KEY}`,
              code: 'invalid_request',
            },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    await provider400.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });

    await assert.rejects(
      () =>
        provider400.evaluateDecisions({
          model: GEMINI_DECISION_MODEL_ID,
          input: 'Test error handling',
          questions: { q1: { type: 'noul', instructions: 'Check this?' } },
        }),
      (err: unknown) => {
        assert.ok(err instanceof AIError);
        assert.equal(err.code, 'INVALID_INPUT');
        assert.equal(err.upstreamStatus, 400);
        assert.ok(!err.message.includes(SYNTHETIC_AQ_KEY), 'API key must be redacted from error output');
        assert.ok(err.message.includes('[REDACTED_KEY]'));
        return true;
      },
    );

    // 401 auth error -> AUTH_ERROR with redacted key
    const provider401 = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { message: `API_KEY_INVALID for ${SYNTHETIC_STD_KEY}` } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    await provider401.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_STD_KEY });

    await assert.rejects(
      () =>
        provider401.evaluateDecisions({
          model: GEMINI_DECISION_MODEL_ID,
          input: 'Test auth error',
          questions: { q1: { type: 'noul', instructions: 'Check this?' } },
        }),
      (err: unknown) => {
        assert.ok(err instanceof AIError);
        assert.equal(err.code, 'AUTH_ERROR');
        assert.ok(!err.message.includes(SYNTHETIC_STD_KEY));
        return true;
      },
    );

    // Malformed / missing answers -> INVALID_RESPONSE (never fabricated)
    const providerMalformed = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async () =>
        new Response(JSON.stringify({ answers: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    await providerMalformed.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_STD_KEY });

    await assert.rejects(
      () =>
        providerMalformed.evaluateDecisions({
          model: GEMINI_DECISION_MODEL_ID,
          input: 'Test malformed response',
          questions: { q1: { type: 'noul', instructions: 'Check this?' } },
        }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );
  });
});
