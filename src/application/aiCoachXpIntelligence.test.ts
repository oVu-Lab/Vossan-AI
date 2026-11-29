import test from 'node:test';
import assert from 'node:assert/strict';
import { AIError } from '../domain/aiContracts';
import { buildDeterministicAIXpContext, formatAIXpContextLines } from '../domain/aiXpContext';
import { buildCoachActionSystemPrompt } from '../domain/coachActionPrompt';
import { xpThresholdForLevel } from '../domain/gamification';
import type {
  DaySessionRecord,
  Habit,
  HabitLog,
  Task,
  UserAchievement,
  XPRewardRecord,
} from '../domain/types';
import { buildRewardId, buildRewardIdempotencyKey } from '../domain/xpLedger';
import { CoachActionService } from './coachActionService';
import { PersonalContextEngine } from './personalContextEngine';
import type { AIService } from './aiService';
import type { AppDataSnapshot, MeridianRepository } from './ports';

function createBaseSnapshot(overrides: Partial<AppDataSnapshot> = {}): AppDataSnapshot {
  const nowIso = '2026-05-10T14:00:00.000Z';
  return {
    profile: {
      id: 'primary',
      displayName: 'Alex',
      bio: 'Building calm focus',
      focusAreas: ['Deep Work', 'Consistency'],
      onboardingCompleted: true,
      xp: 110,
      streakShields: 2,
      equippedBadgeId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    preferences: {
      id: 'primary',
      theme: 'dark',
      accent: 'pine',
      selectedModel: 'gemini-3.6-flash',
      coachingTone: 'direct',
      aiPrivacy: {
        includeGoals: true,
        includeHabits: true,
        includeTasks: true,
        includeReflections: true,
        includeWorkouts: true,
        includeNutrition: false,
      },
      timeZone: 'UTC',
      notifications: {
        enabled: false,
        habits: true,
        tasks: true,
        focus: true,
        reflections: true,
        weeklyReviews: true,
        challenges: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      },
      dashboardOrder: ['priorities', 'habits', 'goals', 'focus', 'coach', 'achievements', 'weekly'],
      hiddenWidgets: [],
      developerAdPreview: false,
      usingSampleData: false,
      updatedAt: nowIso,
    },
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
    focusSettings: {
      id: 'primary',
      distractingSites: [],
      dailyGoalMinutes: 60,
      preferredSessionMinutes: 25,
      breakMinutes: 5,
      focusRoutineSteps: [],
      usageBoundaryNote: '',
    },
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
    xpLedger: [],
    daySessions: [],
    xpMeta: null,
    ...overrides,
  };
}

function makeMockRepo(snapshot: AppDataSnapshot): MeridianRepository {
  let state = structuredClone(snapshot);
  return {
    loadAll: async () => structuredClone(state),
    savePreferences: async (prefs: AppDataSnapshot['preferences']) => {
      state = { ...state, preferences: structuredClone(prefs) };
    },
    upsertTask: async (t: Task) => {
      state = { ...state, tasks: [...state.tasks.filter((x) => x.id !== t.id), structuredClone(t)] };
    },
  } as unknown as MeridianRepository;
}

/* -------------------------------------------------------------------------- */
/* 1. Deterministic AI XP Context Accuracy & Semantic Separation              */
/* -------------------------------------------------------------------------- */

test('AI XP context accurately separates committed permanent XP, provisional pending XP, and reversed XP', () => {
  const lvl2 = xpThresholdForLevel(2); // 120
  const ledger: XPRewardRecord[] = [
    {
      id: buildRewardId('legacy_migration:base'),
      idempotencyKey: 'legacy_migration:base',
      sourceType: 'legacy_migration',
      sourceEntityId: 'base',
      sessionDayId: '2026-05-09',
      xpAmount: lvl2 - 10, // 110 permanent (Lv 1)
      status: 'committed',
      label: 'Prior Permanent XP',
      reversible: false,
      createdAt: '2026-05-09T10:00:00.000Z',
      updatedAt: '2026-05-09T10:00:00.000Z',
      committedAt: '2026-05-09T23:59:00.000Z',
    },
    {
      id: buildRewardId(buildRewardIdempotencyKey('planner_task', 't-pending')),
      idempotencyKey: buildRewardIdempotencyKey('planner_task', 't-pending'),
      sourceType: 'planner_task',
      sourceEntityId: 't-pending',
      sessionDayId: '2026-05-10',
      xpAmount: 15, // pushes displayed to 125 (provisional Lv 2, permanent STILL Lv 1)
      status: 'pending',
      label: 'Draft architecture spec',
      reversible: true,
      createdAt: '2026-05-10T09:00:00.000Z',
      updatedAt: '2026-05-10T09:00:00.000Z',
    },
    {
      id: buildRewardId(buildRewardIdempotencyKey('planner_task', 't-reversed')),
      idempotencyKey: buildRewardIdempotencyKey('planner_task', 't-reversed'),
      sourceType: 'planner_task',
      sourceEntityId: 't-reversed',
      sessionDayId: '2026-05-10',
      xpAmount: 15,
      status: 'reversed',
      label: 'Unchecked task',
      reversible: true,
      createdAt: '2026-05-10T08:30:00.000Z',
      updatedAt: '2026-05-10T08:45:00.000Z',
      reversedAt: '2026-05-10T08:45:00.000Z',
    },
  ];

  const userAchievements: UserAchievement[] = [
    { id: 'first-task', unlockedAt: '2026-05-09T23:59:00.000Z' },
  ];

  const ctx = buildDeterministicAIXpContext({
    ledger,
    daySessions: [],
    userAchievements,
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });

  // Authoritative permanent vs provisional balances
  assert.equal(ctx.permanentXp, 110);
  assert.equal(ctx.pendingXp, 15);
  assert.equal(ctx.displayedXp, 125);
  assert.equal(ctx.permanentLevel, 1);
  assert.equal(ctx.provisionalLevel, 2);
  assert.equal(ctx.hasProvisionalLevelPreview, true);
  assert.equal(ctx.xpRequiredForNextPermanentLevel, 10);

  // Reversed reward excluded from earned today & recentRewardSources
  assert.equal(ctx.xpEarnedToday, 15);
  assert.equal(ctx.xpPendingToday, 15);
  assert.equal(ctx.xpCommittedToday, 0);
  assert.equal(ctx.xpReversedToday, 15);
  assert.equal(ctx.reversedRewardCountToday, 1);
  assert.equal(ctx.activeDayStatus, 'ACTIVE');
  assert.equal(ctx.recentlyUnlockedAchievements.length, 1);
  assert.equal(ctx.recentlyUnlockedAchievements[0].id, 'first-task');

  // Formatted context explicitly distinguishes PROVISIONAL vs PERMANENT & marks reversed as NOT EARNED
  const formatted = formatAIXpContextLines(ctx);
  assert.match(formatted.fullText, /\[CONFIRMED\] Permanent Standing: Level 1/);
  assert.match(formatted.fullText, /\[PROVISIONAL\] Pending XP: \+15/);
  assert.match(formatted.fullText, /NOT a permanent level-up until day settlement/);
  assert.match(formatted.fullText, /REVERSED_NOT_EARNED/);
});

test('AI XP context accurately reflects SETTLED day status and committed streak milestones', () => {
  const habits: Habit[] = [
    {
      id: 'h-read',
      name: 'Morning Reading',
      description: '',
      category: 'Learning',
      icon: 'book',
      color: '#22D3EE',
      frequencyType: 'daily',
      selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTarget: 7,
      targetValue: 1,
      unit: 'session',
      startDate: '2026-05-01',
      notes: '',
      archived: false,
      paused: false,
      createdAt: '2026-05-01T00:00:00.000Z',
      updatedAt: '2026-05-01T00:00:00.000Z',
    },
  ];
  const habitLogs: HabitLog[] = ['2026-05-06', '2026-05-07', '2026-05-08', '2026-05-09', '2026-05-10'].map((d) => ({
    id: `hl-${d}`,
    habitId: 'h-read',
    date: d,
    value: 1,
    completed: true,
    updatedAt: `${d}T09:00:00.000Z`,
  }));
  const daySessions: DaySessionRecord[] = [
    {
      dayId: '2026-05-10',
      timeZone: 'UTC',
      status: 'closed',
      closedAt: '2026-05-10T23:59:00.000Z',
      committedRewardCount: 1,
      committedXpTotal: 20,
      invalidatedRewardCount: 0,
      achievementsUnlocked: [],
      levelBefore: 1,
      levelAfter: 1,
      updatedAt: '2026-05-10T23:59:00.000Z',
    },
  ];
  const ledger: XPRewardRecord[] = [
    {
      id: buildRewardId(buildRewardIdempotencyKey('habit_completion', 'h-read:2026-05-10')),
      idempotencyKey: buildRewardIdempotencyKey('habit_completion', 'h-read:2026-05-10'),
      sourceType: 'habit_completion',
      sourceEntityId: 'h-read:2026-05-10',
      sessionDayId: '2026-05-10',
      xpAmount: 20,
      status: 'committed',
      label: 'Morning Reading',
      reversible: true,
      createdAt: '2026-05-10T09:00:00.000Z',
      updatedAt: '2026-05-10T23:59:00.000Z',
      committedAt: '2026-05-10T23:59:00.000Z',
    },
  ];

  const ctx = buildDeterministicAIXpContext({
    ledger,
    daySessions,
    habits,
    habitLogs,
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });

  assert.equal(ctx.activeDayStatus, 'SETTLED');
  assert.equal(ctx.xpCommittedToday, 20);
  assert.equal(ctx.xpPendingToday, 0);
  assert.equal(ctx.committedRewardCountToday, 1);
  assert.ok(ctx.nextStreakMilestone);
  assert.equal(ctx.nextStreakMilestone.currentCommittedStreak, 5);
  assert.equal(ctx.nextStreakMilestone.nextTargetDays, 7);
  assert.equal(ctx.nextStreakMilestone.daysRemaining, 2);
});

test('Missing context fields and very large ledgers produce safe, strictly bounded AI XP context', () => {
  // Missing / empty fields
  const emptyCtx = buildDeterministicAIXpContext({
    activeDayId: '2026-05-10',
  });
  assert.equal(emptyCtx.permanentXp, 0);
  assert.equal(emptyCtx.pendingXp, 0);
  assert.equal(emptyCtx.displayedXp, 0);
  assert.equal(emptyCtx.permanentLevel, 1);
  assert.equal(emptyCtx.activeDayStatus, 'ACTIVE');
  assert.equal(emptyCtx.nextStreakMilestone, null);
  assert.deepEqual(emptyCtx.recentlyUnlockedAchievements, []);

  // Large ledger (1,500 records) must remain strictly bounded
  const hugeLedger: XPRewardRecord[] = Array.from({ length: 1500 }, (_, i) => ({
    id: `rew:planner_task:t-${i}`,
    idempotencyKey: `planner_task:t-${i}`,
    sourceType: 'planner_task',
    sourceEntityId: `t-${i}`,
    sessionDayId: '2026-05-10',
    xpAmount: 15,
    status: i < 1490 ? 'committed' : 'pending',
    label: `Task item #${i} with a moderately long descriptive title for testing truncation`,
    reversible: true,
    createdAt: '2026-05-10T08:00:00.000Z',
    updatedAt: `2026-05-10T10:${String(i % 60).padStart(2, '0')}:00.000Z`,
  }));

  const largeCtx = buildDeterministicAIXpContext({
    ledger: hugeLedger,
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });
  assert.equal(largeCtx.recentRewardActivity.length, 6, 'Activity history must be strictly bounded');
  assert.ok(largeCtx.recentRewardSources.length <= 5, 'Reward sources must be strictly bounded');
  const formatted = formatAIXpContextLines(largeCtx);
  assert.ok(formatted.fullText.length < 1800, 'Formatted XP context must stay compact for token budgets');
});

/* -------------------------------------------------------------------------- */
/* 2. PersonalContextEngine & CoachActionService Pipeline Integration         */
/* -------------------------------------------------------------------------- */

test('PersonalContextEngine includes Experience context on daily feedback queries and system prompt enforces anti-farming & pending semantics', async () => {
  const snapshot = createBaseSnapshot({
    xpLedger: [
      {
        id: 'rew:planner_task:t1',
        idempotencyKey: 'planner_task:t1',
        sourceType: 'planner_task',
        sourceEntityId: 't1',
        sessionDayId: '2026-05-10',
        xpAmount: 15,
        status: 'pending',
        label: 'Ship API draft',
        reversible: true,
        createdAt: '2026-05-10T09:00:00.000Z',
        updatedAt: '2026-05-10T09:00:00.000Z',
      },
    ],
  });

  const engine = new PersonalContextEngine(makeMockRepo(snapshot));
  const selection = await engine.buildContext({
    userMessage: 'Give me my daily feedback — how am I doing today?',
    todayKey: '2026-05-10',
  });

  assert.equal(selection.selectedCategories.includes('experience'), true);
  assert.ok(selection.xpContext);
  assert.equal(selection.xpContext.pendingXp, 15);
  assert.equal(selection.xpContext.permanentXp, 0);
  assert.match(selection.contextBlock, /AUTHORITATIVE XP LEDGER/);

  const systemPrompt = buildCoachActionSystemPrompt({
    tone: 'direct',
    todayDateKey: '2026-05-10',
    contextBlock: selection.contextBlock,
  });
  assert.match(systemPrompt, /NEVER say pending XP is permanently earned/i);
  assert.match(systemPrompt, /NEVER encourage meaningless actions, repeated task toggling/i);
  assert.match(systemPrompt, /\*\*Progress:\*\*/);
  assert.match(systemPrompt, /\*\*Experience:\*\*/);
  assert.match(systemPrompt, /\*\*Next Step:\*\*/);
});

test('AI failure does not mutate XP state and Coach action proposals remain strictly confirmation-gated', async () => {
  const task: Task = {
    id: 'task-1',
    title: 'Write daily summary',
    notes: '',
    date: '2026-05-10',
    block: 'afternoon',
    priority: 'medium',
    category: 'Work',
    estimatedMinutes: 20,
    recurrence: 'none',
    completed: false,
    order: 0,
    createdAt: '2026-05-10T08:00:00.000Z',
    updatedAt: '2026-05-10T08:00:00.000Z',
  };
  const snapshot = createBaseSnapshot({
    tasks: [task],
    xpLedger: [
      {
        id: 'rew:legacy_migration:init',
        idempotencyKey: 'legacy_migration:init',
        sourceType: 'legacy_migration',
        sourceEntityId: 'init',
        sessionDayId: '2026-05-09',
        xpAmount: 110,
        status: 'committed',
        label: 'Migrated',
        reversible: false,
        createdAt: '2026-05-09T08:00:00.000Z',
        updatedAt: '2026-05-09T08:00:00.000Z',
        committedAt: '2026-05-09T08:00:00.000Z',
      },
    ],
  });

  const repo = makeMockRepo(snapshot);
  const engine = new PersonalContextEngine(repo);

  // 1. Simulate Gemini provider failure -> must throw cleanly without affecting XP state
  const failingAI = {
    generateCoachStructuredTurn: async () => {
      throw new AIError('SERVICE_UNAVAILABLE', 'Gemini temporarily unavailable', true);
    },
  } as unknown as AIService;

  const failingCoach = new CoachActionService(repo, failingAI, engine);
  await assert.rejects(
    () =>
      failingCoach.runCoachTurn({
        conversationId: 'c1',
        messageId: 'm1',
        userMessage: 'Give me daily feedback',
        historyTurns: [],
        todayKey: '2026-05-10',
      }),
    /Gemini temporarily unavailable/,
  );

  const afterFail = await repo.loadAll();
  assert.equal(afterFail.profile.xp, 110);
  assert.equal(afterFail.xpLedger?.length, 1);

  // 2. Successful structured proposal MUST NOT auto-execute; unconfirmed execution is rejected
  const proposingAI = {
    generateCoachStructuredTurn: async () => ({
      text: JSON.stringify({
        schemaVersion: '1.0',
        response: {
          text: '1. **Progress:** You have one afternoon task queued.\n2. **Experience:** You hold 110 permanent XP at Level 1.\n3. **Next Step:** Complete "Write daily summary".',
          followUpPrompts: ['Review tomorrow'],
        },
        actions: [
          {
            type: 'complete_plan_item',
            summary: 'Mark "Write daily summary" as completed',
            payload: { planId: 'task-1', completed: true },
            requiresConfirmation: true,
          },
        ],
      }),
      model: 'gemini-3.6-flash',
      coachRouting: {
        decisionUsed: false,
        fallbackUsed: true,
        selectedComplexity: 'simple',
        selectedGenerativeModel: 'gemini-3.6-flash',
      },
    }),
  } as unknown as AIService;

  const coach = new CoachActionService(repo, proposingAI, engine);
  const turn = await coach.runCoachTurn({
    conversationId: 'c1',
    messageId: 'm2',
    userMessage: 'Give me daily feedback and help me finish my afternoon task',
    historyTurns: [],
    todayKey: '2026-05-10',
  });

  assert.equal(turn.proposals.length, 1);
  assert.equal(turn.proposals[0].requiresConfirmation, true);
  assert.equal((await repo.loadAll()).tasks[0].completed, false, 'Proposal must NEVER auto-execute');

  const unconfirmed = await coach.executeConfirmedAction({
    proposal: turn.proposals[0],
    userConfirmed: false,
  });
  assert.equal(unconfirmed.result.status, 'rejected');
  assert.equal(unconfirmed.result.errorCode, 'CONFIRMATION_REQUIRED');
  assert.equal(unconfirmed.snapshot.tasks[0].completed, false);
});

/* -------------------------------------------------------------------------- */
/* 3. Real Clock Date/Time Provider & Historical Fixture Audits               */
/* -------------------------------------------------------------------------- */

test('Real current date/time provider resolves activeDayId strictly from configured timezone without fixture dates', async () => {
  const realInstantMs = Date.now();
  const realNow = new Date(realInstantMs);
  const targetTz = 'Pacific/Honolulu';
  const expectedLocalDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: targetTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(realNow);

  const snapshot = createBaseSnapshot({
    preferences: {
      ...createBaseSnapshot().preferences,
      timeZone: targetTz,
    },
    reflections: [
      {
        id: 'ref-private',
        date: expectedLocalDay,
        prompt: 'Evening check-in',
        content: 'VERY_PRIVATE_REFLECTION_BODY_MUST_NOT_LEAK_INTO_XP_CONTEXT',
        energyLevel: 3,
        gratitudeOrWin: 'Private win',
        createdAt: realNow.toISOString(),
      },
    ],
    xpLedger: [
      {
        id: `rew:daily_reflection:${expectedLocalDay}`,
        idempotencyKey: `daily_reflection:${expectedLocalDay}`,
        sourceType: 'daily_reflection',
        sourceEntityId: expectedLocalDay,
        sessionDayId: expectedLocalDay,
        xpAmount: 15,
        status: 'pending',
        label: `Daily reflection (${expectedLocalDay})`,
        reversible: true,
        createdAt: realNow.toISOString(),
        updatedAt: realNow.toISOString(),
      },
    ],
  });

  const repo = makeMockRepo(snapshot);
  const engine = new PersonalContextEngine(repo);

  const selection = await engine.buildContext({
    userMessage: 'Give me my daily feedback',
  });
  assert.ok(selection.xpContext);
  assert.equal(selection.xpContext.activeDayId, expectedLocalDay);
  assert.equal(selection.xpContext.xpEarnedToday, 15);
  assert.equal(selection.xpContext.xpPendingToday, 15);

  const formattedXp = formatAIXpContextLines(selection.xpContext);
  assert.equal(formattedXp.fullText.includes('VERY_PRIVATE_REFLECTION_BODY_MUST_NOT_LEAK_INTO_XP_CONTEXT'), false);

  let capturedPromptDay = '';
  const inspectingAI = {
    generateCoachStructuredTurn: async (req: { buildSystemAndPrompt: (plan: { maxHistoryTurns: number }) => { systemInstruction: string; prompt: string } }) => {
      const built = req.buildSystemAndPrompt({ maxHistoryTurns: 4 });
      const match = built.systemInstruction.match(/Today's local date: (\d{4}-\d{2}-\d{2})/);
      capturedPromptDay = match?.[1] ?? '';
      return {
        text: JSON.stringify({
          schemaVersion: '1.0',
          response: {
            text: `1. **Progress:** Reflection logged for ${expectedLocalDay}.\n2. **Experience:** +15 provisional pending XP.\n3. **Next Step:** Wind down cleanly.`,
            followUpPrompts: [],
          },
          actions: [],
        }),
        model: 'gemini-3.6-flash',
        coachRouting: {
          decisionUsed: false,
          fallbackUsed: true,
          selectedComplexity: 'simple',
          selectedGenerativeModel: 'gemini-3.6-flash',
        },
      };
    },
  } as unknown as AIService;

  const coach = new CoachActionService(repo, inspectingAI, engine, { now: () => realInstantMs });
  await coach.runCoachTurn({
    conversationId: 'c-real',
    messageId: 'm-real',
    userMessage: 'Give me daily feedback',
    historyTurns: [],
  });
  assert.equal(capturedPromptDay, expectedLocalDay);
});

test('Historical multi-day fixture accurately labels past committed activity separate from today', () => {
  const ledger: XPRewardRecord[] = [
    {
      id: 'rew:planner_task:hist-1',
      idempotencyKey: 'planner_task:hist-1',
      sourceType: 'planner_task',
      sourceEntityId: 'hist-1',
      sessionDayId: '2026-05-01',
      xpAmount: 15,
      status: 'committed',
      label: 'Historical settled task',
      reversible: true,
      createdAt: '2026-05-01T10:00:00.000Z',
      updatedAt: '2026-05-01T23:59:00.000Z',
      committedAt: '2026-05-01T23:59:00.000Z',
    },
    {
      id: 'rew:focus_session:hist-2',
      idempotencyKey: 'focus_session:hist-2',
      sourceType: 'focus_session',
      sourceEntityId: 'hist-2',
      sessionDayId: '2026-05-02',
      xpAmount: 25,
      status: 'committed',
      label: 'Historical focus block',
      reversible: true,
      createdAt: '2026-05-02T11:00:00.000Z',
      updatedAt: '2026-05-02T23:59:00.000Z',
      committedAt: '2026-05-02T23:59:00.000Z',
    },
  ];

  const ctx = buildDeterministicAIXpContext({
    ledger,
    activeDayId: '2026-05-10',
    timeZone: 'America/New_York',
  });

  assert.equal(ctx.permanentXp, 40);
  assert.equal(ctx.xpEarnedToday, 0);
  assert.equal(ctx.xpCommittedToday, 0);
  assert.equal(ctx.recentRewardActivity.length, 2);
  assert.equal(ctx.recentRewardActivity[0].dayId, '2026-05-02');
  assert.equal(ctx.recentRewardActivity[0].status, 'committed');
  assert.equal(ctx.recentRewardActivity[1].dayId, '2026-05-01');
  assert.equal(ctx.recentRewardActivity[1].status, 'committed');

  const formatted = formatAIXpContextLines(ctx);
  assert.match(formatted.fullText, /\[PERMANENT\] 2026-05-02/);
  assert.match(formatted.fullText, /\[PERMANENT\] 2026-05-01/);
  assert.match(formatted.fullText, /Today Earned=0 XP/);
});
