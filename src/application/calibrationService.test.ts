import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AIService } from './aiService';
import {
  CalibrationService,
  createInitialCalibrationSession,
} from './calibrationService';
import { LocalAIRoutingService } from './localRoutingService';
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
import {
  CALIBRATION_META_PREFIX,
  CALIBRATION_META_SUFFIX,
  CALIBRATION_PROMPT_VERSION,
  CALIBRATION_READY_FOR_REVIEW_MARKER,
  detectPrematureCompletionClaim,
  evaluateCalibrationEssentialContext,
  evaluateCalibrationSufficiency,
  extractCalibrationCompletionMarker,
  filterStreamingCalibrationPreview,
  isCalibrationAnswerVague,
  parseCalibrationAssistantReply,
  stripLeadingCalibrationSpeakerLabel,
  stripPartialCalibrationControlTokens,
} from '../domain/calibrationPrompt';
import { DirectBrowserAIProvider, type LocalKeyStorageLike } from '../infrastructure/ai/directBrowserAIProvider';
import {
  parseCalibrationJsonStrict,
  type CalibrationResult,
} from '../domain/calibrationSchemas';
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
} from '../domain/types';

function createValidCalibrationPayload(): CalibrationResult {
  return {
    schemaVersion: '1.0',
    calibrationComplete: true,
    summary: 'Focused starter workspace tailored to morning deep work, reading, and steady walks.',
    profile: {
      displayName: 'Maya',
      coachingTone: 'analytical',
      primaryFocusAreas: ['Deep Work', 'Daily Reading', 'Movement'],
      availableTimePerDayMinutes: 90,
      bio: 'Building calm mornings and steady creative output.',
    },
    goals: [
      {
        tempId: 'goal_1',
        title: 'Publish First Technical Essay',
        description: 'Draft, edit, and publish one well-researched essay within 30 days.',
        category: 'Creative Craft',
        horizon: 'short',
        priority: 'high',
        targetDate: '2026-12-28',
        milestones: [
          { title: 'Outline core thesis and 3 examples', dueDate: '2026-12-05' },
          { title: 'Complete first rough draft', dueDate: '2026-12-18' },
        ],
      },
    ],
    habits: [
      {
        title: 'Morning Writing Block',
        description: 'Write 20 minutes before opening messaging apps.',
        category: 'Creative Craft',
        frequencyType: 'weekdays',
        selectedWeekdays: [1, 2, 3, 4, 5],
        weeklyTarget: 5,
        targetValue: 20,
        unit: 'minutes',
        preferredTime: '08:00',
      },
      {
        title: 'Afternoon Outdoor Walk',
        description: 'Reset energy with a brisk screen-free walk.',
        category: 'Movement',
        frequencyType: 'weekly_target',
        selectedWeekdays: [1, 3, 5],
        weeklyTarget: 3,
        targetValue: 20,
        unit: 'minutes',
        preferredTime: null,
      },
    ],
    initialPlans: [
      {
        title: 'Outline essay thesis in morning focus window',
        description: 'Keep tabs closed and draft bullet structure.',
        block: 'morning',
        priority: 'high',
        category: 'Creative Craft',
        estimatedMinutes: 35,
        recurrence: 'none',
        relatedGoalTempId: 'goal_1',
      },
      {
        title: '15-minute evening desk reset',
        description: 'Review tomorrow’s top 2 priorities.',
        block: 'evening',
        priority: 'low',
        category: 'Planning',
        estimatedMinutes: 15,
        recurrence: 'weekdays',
        relatedGoalTempId: null,
      },
    ],
    focusSettings: {
      preferredSessionMinutes: 35,
      breakMinutes: 7,
      dailyGoalMinutes: 70,
      distractingSites: ['social-feed.example'],
      focusRoutineSteps: ['Mute phone', 'Write one concrete outcome'],
    },
    enabledModules: ['focus', 'analytics', 'workouts'],
    recommendations: ['Protect your first 35 minutes before checking messages.'],
  };
}

class InMemoryMeridianRepository implements MeridianRepository {
  public profile: UserProfile = {
    id: 'primary',
    displayName: 'Explorer',
    bio: '',
    focusAreas: [],
    onboardingCompleted: false,
    xp: 0,
    streakShields: 2,
    equippedBadgeId: null,
    createdAt: '2026-11-27T00:00:00.000Z',
    updatedAt: '2026-11-27T00:00:00.000Z',
  };
  public preferences: UserPreferences = {
    id: 'primary',
    theme: 'dark',
    accent: 'pine',
    selectedModel: 'auto',
    coachingTone: 'direct',
    aiPrivacy: {
      includeGoals: true,
      includeHabits: true,
      includeTasks: true,
      includeReflections: true,
      includeWorkouts: true,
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
    updatedAt: '2026-11-27T00:00:00.000Z',
  };
  public focusSettings: FocusSettings = {
    id: 'primary',
    distractingSites: [],
    dailyGoalMinutes: 90,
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
  public failNextApply = false;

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
    if (this.failNextApply) {
      this.failNextApply = false;
      throw new Error('Simulated IndexedDB transaction failure');
    }

    const applied = new Set(this.preferences.appliedCalibrationInitIds ?? []);
    if (applied.has(bundle.initializationId)) {
      return { applied: false, alreadyApplied: true, snapshot: await this.loadAll() };
    }

    // Preserve all existing records; insert only new IDs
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

  // Unused repository methods stubbed cleanly for L1 tests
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
  async replaceAllData() { return this.loadAll(); }
  async resetAllData() { return this.loadAll(); }
}

function createMockAIProvider(options: {
  providerType?: 'gemini' | 'custom';
  streamReplies?: string[];
  generateReplies?: Array<string | Error>;
  enableDecision1?: boolean;
}) {
  const providerType = options.providerType ?? 'gemini';
  const streamQueue = [...(options.streamReplies ?? [])];
  const generateQueue = [...(options.generateReplies ?? [])];

  const streamCalls: AIStreamRequest[] = [];
  const generateCalls: AIRequest[] = [];
  const decisionCalls: AICoachClassificationRequest[] = [];

  const configSnapshot: AIConfigSnapshot = {
    provider: providerType,
    gemini: {
      hasUserKey: providerType === 'gemini',
      hasServerDefaultKey: false,
      configured: providerType === 'gemini',
    },
    custom: {
      baseUrl: providerType === 'custom' ? 'https://custom-llm.example/v1' : '',
      hasApiKey: providerType === 'custom',
      selectedModel: providerType === 'custom' ? 'mock-custom-model' : '',
      discoveredModels: [],
      configured: providerType === 'custom',
    },
  };

  const provider: AIProvider = {
    async getConfig() {
      return configSnapshot;
    },
    async saveConfig() {
      return configSnapshot;
    },
    async clearUserKey() {
      return configSnapshot;
    },
    async fetchCustomModels() {
      return { supported: true, models: [], message: 'OK' };
    },
    async testConnection() {
      return {
        provider: providerType,
        configured: true,
        connected: true,
        status: 'connected',
        model: providerType === 'custom' ? 'mock-custom-model' : 'mock-flash-model',
        latencyMs: 42,
        message: 'Verified',
      };
    },
    async getQuotaStatus() {
      return {
        provider: providerType,
        pacificDateKey: '2026-11-27',
        nextResetPacificIso: '2026-11-28T08:00:00.000Z',
        models: {},
      };
    },
    ...(options.enableDecision1
      ? {
          async classifyCoachTurn(req: AICoachClassificationRequest): Promise<AICoachClassificationResult> {
            decisionCalls.push(req);
            return {
              modelId: 'decision-1-mock',
              latencyMs: 12,
              intent: { category: 'personal_development', confidence: 0.9, probabilities: {} },
              complexity: { level: 'standard', score: 0.6, confidence: 0.88, probabilities: {} },
              responseRequirement: { style: 'conversational', confidence: 0.9, probabilities: {} },
              modelCapability: { tier: 'flash_preferred', confidence: 0.86, probabilities: {} },
              contextRequirements: {
                needsHistory: { value: true, probability: 0.9, confidence: 0.9 },
                needsGoalsAndHabits: { value: false, probability: 0.2, confidence: 0.85 },
                needsMeridianRecords: { value: false, probability: 0.1, confidence: 0.9 },
                needsAdditionalRetrieval: { value: false, probability: 0.1, confidence: 0.9 },
              },
              usage: { estimatedInputTokens: 120, actualInputTokens: 118, totalOutputTokens: 0 },
            };
          },
        }
      : {}),
    async generate(req: AIRequest): Promise<AIResponse> {
      generateCalls.push(req);
      const next = generateQueue.shift();
      if (next instanceof Error) throw next;
      const text = next ?? JSON.stringify(createValidCalibrationPayload());
      return {
        text,
        model: req.selectedModel ?? 'mock-model',
        provider: providerType,
        usage: { promptTokens: 200, completionTokens: 180, totalTokens: 380 },
      };
    },
    async streamChat(req: AIStreamRequest): Promise<AIResponse> {
      streamCalls.push(req);
      const text =
        streamQueue.shift() ??
        `Got it. What is one habit you'd like to build?\n${CALIBRATION_META_PREFIX}{"topic":"habits","completed":["personal_context"],"readyForReview":false}${CALIBRATION_META_SUFFIX}`;
      req.onDelta(text);
      return {
        text,
        model: req.selectedModel ?? 'mock-model',
        provider: providerType,
        usage: { promptTokens: 150, completionTokens: 60, totalTokens: 210 },
      };
    },
  };

  return { provider, streamCalls, generateCalls, decisionCalls };
}

describe('Calibration Strict JSON Schema Validation', () => {
  it('accepts a valid strict calibration JSON object with optional nulls and empty arrays', () => {
    const payload = createValidCalibrationPayload();
    payload.focusSettings = null;
    payload.initialPlans = [];
    const checked = parseCalibrationJsonStrict(JSON.stringify(payload));
    assert.equal(checked.ok, true);
    assert.equal(checked.data?.profile.displayName, 'Maya');
    assert.equal(checked.data?.focusSettings, null);
    assert.deepEqual(checked.data?.initialPlans, []);
  });

  it('rejects markdown-fenced JSON or prose outside the JSON object', () => {
    const validStr = JSON.stringify(createValidCalibrationPayload());
    const fenced = parseCalibrationJsonStrict(`\`\`\`json\n${validStr}\n\`\`\``);
    assert.equal(fenced.ok, false);
    assert.match(fenced.errorSummary ?? '', /markdown code fences/i);

    const proseWrapped = parseCalibrationJsonStrict(`Here is your plan:\n${validStr}`);
    assert.equal(proseWrapped.ok, false);
    assert.match(proseWrapped.errorSummary ?? '', /outside the JSON object/i);
  });

  it('rejects invalid enums, invalid calendar dates, out-of-range numbers, excess records, and arbitrary keys', () => {
    const badEnum = createValidCalibrationPayload();
    (badEnum.profile as Record<string, unknown>).coachingTone = 'aggressive';
    assert.equal(parseCalibrationJsonStrict(JSON.stringify(badEnum)).ok, false);

    const badDate = createValidCalibrationPayload();
    badDate.goals[0].targetDate = '2026-02-30';
    assert.equal(parseCalibrationJsonStrict(JSON.stringify(badDate)).ok, false);

    const badRange = createValidCalibrationPayload();
    badRange.focusSettings!.preferredSessionMinutes = 500;
    assert.equal(parseCalibrationJsonStrict(JSON.stringify(badRange)).ok, false);

    const arbitraryKey = { ...createValidCalibrationPayload(), rawSqlDrop: 'DROP TABLE goals' };
    assert.equal(parseCalibrationJsonStrict(JSON.stringify(arbitraryKey)).ok, false);
  });
});

describe('Calibration Conversation, Adaptive Routing, Revision & Refresh Persistence', () => {
  it('strips hidden metadata tags cleanly and asks one question at a time using Decision 1 + Gemini pool', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider, streamCalls, decisionCalls } = createMockAIProvider({
      providerType: 'gemini',
      enableDecision1: true,
      streamReplies: [
        `Hi Maya, I'm your Meridian AI Coach. What is the main priority you want to focus on over the next month?\n${CALIBRATION_META_PREFIX}{"topic":"personal_context","completed":[],"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `Writing a technical essay is a strong focus. What realistic short-term milestone would tell you it's on track?\n${CALIBRATION_META_PREFIX}{"topic":"goals","completed":["personal_context"],"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);

    const initial = createInitialCalibrationSession('Maya', 'analytical');
    const started = await calService.startConversation({ session: initial });

    assert.equal(started.promptVersion, CALIBRATION_PROMPT_VERSION);
    assert.equal(started.messages.length, 1);
    assert.equal(started.messages[0].content.includes(CALIBRATION_META_PREFIX), false);
    assert.equal(decisionCalls.length, 0);
    assert.equal(streamCalls[0].capabilityId, 'onboarding_calibration_chat');

    // Verify no API key field exists in persisted session state
    const persisted = await repo.getCalibrationSession();
    assert.ok(persisted);
    assert.equal(JSON.stringify(persisted).toLowerCase().includes('apikey'), false);

    // Reply and verify confirmed facts are passed into the system prompt so coach never repeats
    const afterReply = await calService.sendUserReply({
      session: started,
      userText: 'I want to finish and publish a technical essay in 30 days.',
    });
    assert.equal(afterReply.messages.length, 3);
    assert.equal(afterReply.confirmedFacts.length, 1);
    assert.match(streamCalls[1].systemInstruction, /technical essay/i);
    assert.equal(afterReply.currentTopicId, 'goals');

    // Simulate browser refresh by creating a brand-new CalibrationService instance over the same repo
    const reloadedService = new CalibrationService(repo, aiService);
    const resumed = await reloadedService.loadSession();
    assert.ok(resumed);
    assert.equal(resumed.messages.length, 3);
    assert.equal(resumed.currentTopicId, 'goals');
  });

  it('supports skipping optional topics, revising earlier answers, and Custom Provider routing', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider, streamCalls } = createMockAIProvider({
      providerType: 'custom',
      streamReplies: [
        `Welcome! What matters most right now?\n${CALIBRATION_META_PREFIX}{"topic":"health_fitness","completed":["personal_context"],"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `No problem skipping movement. How long are your best focus blocks?\n${CALIBRATION_META_PREFIX}{"topic":"focus_productivity","completed":["personal_context"],"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `Great, updated to 40-minute blocks. Ready to review?\n${CALIBRATION_META_PREFIX}{"topic":"optional_modules","completed":["personal_context","focus_productivity"],"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);

    const s1 = await calService.startConversation({
      session: createInitialCalibrationSession('Alex', 'direct'),
    });
    const s2 = await calService.skipCurrentTopic({ session: s1 });
    assert.ok(s2.skippedTopics.includes('health_fitness'));
    assert.equal(streamCalls[1].selectedModel, 'mock-custom-model');

    // Revise the skipped user turn with a real answer and verify state rewinds cleanly
    const userMsg = s2.messages.find((m) => m.role === 'user')!;
    const s3 = await calService.reviseFromUserMessage({
      session: s2,
      userMessageId: userMsg.id,
      revisedText: 'Actually I enjoy 40-minute deep work blocks and evening walks.',
    });
    assert.equal(s3.skippedTopics.length, 0);
    assert.equal(s3.messages.length, 3); // opener + revised answer + new coach turn
    // Sufficiency gating prevents premature workspace generation after only 1 user answer even if model hints readyForReview=true
    assert.equal(s3.readyForReview, false);
  });

  it('detects vague answers for clarifying follow-up and unlocks readyForReview only when all 5 core pillars are sufficient', async () => {
    assert.equal(isCalibrationAnswerVague('be more productive'), true);
    assert.equal(isCalibrationAnswerVague('idk'), true);
    assert.equal(
      isCalibrationAnswerVague('Finish my systems design study plan before finals in 6 weeks.'),
      false,
    );

    const repo = new InMemoryMeridianRepository();
    const { provider } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `Hi! What concrete goal matters most over the next month?\n${CALIBRATION_META_PREFIX}{"topic":"goals","completed":[],"needsFollowUp":false,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `When you say "be more productive", what specific outcome would tell you this month succeeded?\n${CALIBRATION_META_PREFIX}{"topic":"goals","completed":[],"needsFollowUp":true,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `Great goal. What habits are you currently doing or wanting to build?\n${CALIBRATION_META_PREFIX}{"topic":"habits","completed":["goals"],"needsFollowUp":false,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `Understood. What does your weekday and weekend schedule look like?\n${CALIBRATION_META_PREFIX}{"topic":"schedule_availability","completed":["goals","habits"],"needsFollowUp":false,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `Got it. What obstacles or distractions get in your way most often?\n${CALIBRATION_META_PREFIX}{"topic":"constraints","completed":["goals","habits","schedule_availability"],"needsFollowUp":false,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `Last core question: how much structure and reminder frequency do you prefer?\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals","habits","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `We have a clear picture across all 5 areas. Ready to review your workspace?\n${CALIBRATION_META_PREFIX}{"topic":"optional_modules","completed":["goals","habits","schedule_availability","constraints","preferences"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);

    let session = await calService.startConversation({
      session: createInitialCalibrationSession('Maya', 'analytical'),
    });

    // 1. Vague answer should stay on goals with needsFollowUp flagged
    session = await calService.sendUserReply({ session, userText: 'be more productive' });
    assert.equal(session.readyForReview, false);
    assert.ok((session.topicNeedsFollowUp ?? []).includes('goals'));
    assert.equal(evaluateCalibrationSufficiency(session).topicStatuses.goals, 'needs_followup');

    // 2. Concrete answers across all 5 core pillars
    session = await calService.sendUserReply({
      session,
      userText: 'Complete 3 mock technical interviews and ship my portfolio project by December 20.',
    });
    assert.equal(session.readyForReview, false);

    session = await calService.sendUserReply({
      session,
      userText: 'I already walk daily, want to build 45 minutes of coding practice and reduce late-night scrolling.',
    });
    assert.equal(session.readyForReview, false);

    session = await calService.sendUserReply({
      session,
      userText: 'I work 9 to 5 on weekdays, have 60 minutes free in mornings and 2 hours on weekends.',
    });
    assert.equal(session.readyForReview, false);

    session = await calService.sendUserReply({
      session,
      userText: 'Biggest obstacle is afternoon fatigue and checking phone notifications; prefer a steady moderate pace.',
    });
    assert.equal(session.readyForReview, false);

    session = await calService.sendUserReply({
      session,
      userText: 'Light daily structure with morning reminders and analytical, direct feedback.',
    });

    const sufficiency = evaluateCalibrationSufficiency(session);
    assert.equal(sufficiency.isSufficient, true);
    assert.equal(sufficiency.coreSufficientCount, 5);
    assert.equal(session.readyForReview, true);
  });

  it('validates calibration rationale & assumptions fields and persists rationale into initialized workspace notes', async () => {
    const payload = createValidCalibrationPayload();
    payload.profile.weekendAvailableMinutes = 120;
    payload.profile.planningStyle = 'structured';
    payload.goals[0].rationale = 'Directly matches your goal to publish a technical essay in 30 days.';
    payload.habits[0].rationale = 'Fits inside your 60-minute weekday morning availability.';
    payload.initialPlans[0].rationale = 'Scheduled in your preferred morning deep-work window.';
    payload.assumptions = ['Assumed Monday-Friday work schedule since weekends were kept flexible.'];

    const checked = parseCalibrationJsonStrict(JSON.stringify(payload));
    assert.equal(checked.ok, true);
    assert.equal(checked.data?.assumptions?.length, 1);

    const repo = new InMemoryMeridianRepository();
    const { provider } = createMockAIProvider({});
    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const commit = await calService.initializeWorkspaceFromCalibration({
      session: createInitialCalibrationSession('Maya', 'analytical'),
      plan: checked.data!,
      todayKey: '2026-11-27',
    });

    assert.match(commit.snapshot.goals[0].notes, /publish a technical essay/i);
    assert.match(commit.snapshot.habits[0].notes, /weekday morning availability/i);
    assert.match(commit.snapshot.tasks[0].notes ?? '', /morning deep-work window/i);
  });

  it('parses assistant replies with partial or missing metadata safely', () => {
    const clean = parseCalibrationAssistantReply('One clear question?');
    assert.equal(clean.visibleText, 'One clear question?');
    assert.equal(clean.nextTopic, undefined);

    const partial = parseCalibrationAssistantReply(
      `One clear question?\n${CALIBRATION_META_PREFIX}{"topic":"goals"`,
    );
    assert.equal(partial.visibleText, 'One clear question?');
  });

  it('preserves user progress on stream failure/cancellation and retries without duplicating messages or facts', async () => {
    const repo = new InMemoryMeridianRepository();
    let streamMode: 'opener' | 'timeout' | 'cancel' | 'followup' = 'opener';
    let streamCallsCount = 0;
    const base = createMockAIProvider({ providerType: 'gemini' });
    const flakyProvider: AIProvider = {
      ...base.provider,
      async streamChat(req) {
        streamCallsCount += 1;
        if (streamMode === 'opener') {
          const opener = `Welcome Maya! What is your main focus this month?\n${CALIBRATION_META_PREFIX}{"topic":"personal_context","completed":[],"readyForReview":false}${CALIBRATION_META_SUFFIX}`;
          req.onDelta(opener);
          return { text: opener, model: req.selectedModel ?? 'mock-model', provider: 'gemini' };
        }
        if (streamMode === 'timeout') {
          throw new AIError('TIMEOUT', 'The AI response timed out before completing.', true);
        }
        if (streamMode === 'cancel') {
          throw new AIError('CANCELLED', 'Response generation stopped.', false);
        }
        const followUp = `Great goal. How much time can you dedicate each weekday?\n${CALIBRATION_META_PREFIX}{"topic":"goals","completed":["personal_context"],"readyForReview":false}${CALIBRATION_META_SUFFIX}`;
        req.onDelta(followUp);
        return { text: followUp, model: req.selectedModel ?? 'mock-model', provider: 'gemini' };
      },
    };

    const aiService = new AIService(flakyProvider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);

    const started = await calService.startConversation({
      session: createInitialCalibrationSession('Maya', 'direct'),
    });

    // Attempt 1 for user reply times out across all candidate models -> user's answer & confirmed fact must remain saved
    streamMode = 'timeout';
    await assert.rejects(
      () =>
        calService.sendUserReply({
          session: started,
          userText: 'Build a consistent morning writing habit.',
        }),
      (err: unknown) => err instanceof AIError && err.code === 'TIMEOUT',
    );

    const afterFailure = await calService.loadSession();
    assert.ok(afterFailure);
    assert.equal(afterFailure.messages.length, 2); // opener + saved user reply
    assert.equal(afterFailure.messages[1].role, 'user');
    assert.equal(afterFailure.confirmedFacts.length, 1);

    // Retry attempt gets cancelled -> still zero duplication
    streamMode = 'cancel';
    await assert.rejects(
      () => calService.retryPendingCoachReply({ session: afterFailure }),
      (err: unknown) => err instanceof AIError && err.code === 'CANCELLED',
    );
    const afterCancel = await calService.loadSession();
    assert.ok(afterCancel);
    assert.equal(afterCancel.messages.length, 2);
    assert.equal(afterCancel.confirmedFacts.length, 1);

    // Second retry succeeds -> appends ONLY the assistant reply, zero duplicate user turns or facts
    streamMode = 'followup';
    const recovered = await calService.retryPendingCoachReply({ session: afterCancel });
    assert.equal(recovered.messages.length, 3);
    assert.equal(recovered.messages.filter((m) => m.role === 'user').length, 1);
    assert.equal(recovered.confirmedFacts.length, 1);
    assert.match(recovered.messages[2].content, /How much time/i);

    // Repeating retryPendingCoachReply when assistant already replied is an idempotent no-op
    const callsBeforeNoop = streamCallsCount;
    const noopResult = await calService.retryPendingCoachReply({ session: recovered });
    assert.equal(streamCallsCount, callsBeforeNoop);
    assert.equal(noopResult.messages.length, 3);
  });

  it('throws INVALID_RESPONSE instead of fabricating a fake question when upstream returns empty visible text', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: ['   ', `${CALIBRATION_META_PREFIX}{"topic":"goals","completed":[]}${CALIBRATION_META_SUFFIX}`],
    });
    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);

    await assert.rejects(
      () => calService.startConversation({ session: createInitialCalibrationSession('Maya', 'direct') }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );
  });
});

describe('Structured Synthesis Retry & Atomic Transactional Workspace Initialization', () => {
  it('performs exactly one controlled correction retry when first JSON output is invalid', async () => {
    const repo = new InMemoryMeridianRepository();
    const validJson = JSON.stringify(createValidCalibrationPayload());
    const { provider, generateCalls } = createMockAIProvider({
      generateReplies: [
        `\`\`\`json\n${validJson}\n\`\`\``, // Invalid: wrapped in markdown fences
        validJson, // Valid on 1st correction retry
      ],
    });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);
    const session = createInitialCalibrationSession('Maya', 'analytical');
    session.messages = [
      { id: 'm1', role: 'assistant', content: 'What is your top goal?', createdAt: '2026-11-27T01:00:00.000Z' },
      { id: 'm2', role: 'user', content: 'Publish a technical essay.', createdAt: '2026-11-27T01:01:00.000Z' },
    ];

    const out = await calService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-27' });
    assert.equal(out.retriedCorrection, true);
    assert.equal(generateCalls.length, 2);
    assert.equal(generateCalls[0].capabilityId, 'onboarding_calibration_synthesis');
    assert.equal(out.session.stage, 'review');
    assert.ok(out.session.draftResultJson);
  });

  it('preserves conversation and never writes corrupted data if both JSON attempts fail', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider, generateCalls } = createMockAIProvider({
      generateReplies: ['not json at all', '{"broken": true}'],
    });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);
    const session = createInitialCalibrationSession('Maya', 'direct');
    session.stage = 'conversation';
    session.messages = [
      { id: 'm1', role: 'user', content: 'Build consistent reading.', createdAt: '2026-11-27T01:00:00.000Z' },
    ];

    await assert.rejects(
      () => calService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-27' }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );

    assert.equal(generateCalls.length, 2);
    const saved = await repo.getCalibrationSession();
    assert.equal(saved?.messages.length, 1);
    assert.equal(repo.goals.length, 0);
    assert.equal(repo.profile.onboardingCompleted, false);
  });

  it('atomically initializes workspace, prevents duplicates on repeat click, preserves existing user data, and recovers from tx failure', async () => {
    const repo = new InMemoryMeridianRepository();
    // Seed an existing user-created goal & habit that MUST be preserved untouched
    repo.goals.push({
      id: 'existing-user-goal',
      title: 'Existing User Goal',
      description: 'Created before calibration',
      category: 'Personal',
      horizon: 'long',
      targetDate: '2027-06-01',
      status: 'active',
      priority: 'medium',
      linkedHabitIds: [],
      notes: '',
      reflections: [],
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    });

    const { provider } = createMockAIProvider({});
    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);

    const session = createInitialCalibrationSession('Maya', 'analytical');
    const plan = createValidCalibrationPayload();

    // 1. Simulate a transaction failure first: onboardingCompleted MUST stay false & draft preserved
    repo.failNextApply = true;
    await assert.rejects(() =>
      calService.initializeWorkspaceFromCalibration({ session, plan, todayKey: '2026-11-27' }),
    );
    assert.equal(repo.profile.onboardingCompleted, false);
    assert.equal(repo.goals.length, 1); // Only the pre-existing goal
    assert.equal(repo.calibrationSession?.initializationStatus, 'failed');
    assert.ok(repo.calibrationSession?.draftResultJson);

    // 2. Retry succeeds cleanly and commits all calibrated entities
    const firstCommit = await calService.initializeWorkspaceFromCalibration({
      session,
      plan,
      todayKey: '2026-11-27',
    });
    assert.equal(firstCommit.applied, true);
    assert.equal(firstCommit.alreadyApplied, false);
    assert.equal(firstCommit.snapshot.profile.onboardingCompleted, true);
    assert.equal(firstCommit.snapshot.profile.displayName, 'Maya');
    assert.equal(firstCommit.snapshot.preferences.coachingTone, 'analytical');
    assert.deepEqual(firstCommit.snapshot.preferences.enabledModules, ['focus', 'analytics', 'workouts']);
    assert.equal(firstCommit.snapshot.goals.length, 2); // 1 existing + 1 calibrated
    assert.equal(firstCommit.snapshot.milestones.length, 2);
    assert.equal(firstCommit.snapshot.habits.length, 2);
    assert.equal(firstCommit.snapshot.tasks.length, 2);
    assert.equal(firstCommit.snapshot.tasks[0].goalId, firstCommit.snapshot.goals[1].id);
    assert.equal(firstCommit.snapshot.focusSettings.preferredSessionMinutes, 35);
    assert.equal(firstCommit.snapshot.focusSettings.breakMinutes, 7);
    assert.equal(firstCommit.snapshot.focusSettings.dailyGoalMinutes, 70);

    // 3. Double-click / repeat invocation with the same initializationId creates ZERO duplicates
    const repeatCommit = await calService.initializeWorkspaceFromCalibration({
      session,
      plan,
      todayKey: '2026-11-27',
    });
    assert.equal(repeatCommit.applied, false);
    assert.equal(repeatCommit.alreadyApplied, true);
    assert.equal(repeatCommit.snapshot.goals.length, 2);
    assert.equal(repeatCommit.snapshot.habits.length, 2);
    assert.equal(repeatCommit.snapshot.tasks.length, 2);
  });
});

describe('Daily Affirmation from AI Coach', () => {
  it('generates and caches an AI affirmation per local date, refreshes on demand, and falls back gracefully offline', async () => {
    const repo = new InMemoryMeridianRepository();
    repo.profile.displayName = 'Maya';
    repo.goals.push({
      id: 'g1',
      title: 'Publish First Technical Essay',
      description: 'Draft and ship',
      category: 'Writing',
      horizon: 'short',
      targetDate: '2026-12-20',
      status: 'active',
      priority: 'high',
      linkedHabitIds: [],
      notes: '',
      reflections: [],
      createdAt: '2026-11-27T00:00:00.000Z',
      updatedAt: '2026-11-27T00:00:00.000Z',
    });

    const { provider, generateCalls } = createMockAIProvider({
      generateReplies: [
        JSON.stringify({
          affirmation: 'One honest paragraph today moves your essay further than a week of waiting for inspiration.',
          focusCue: 'Write the opening three sentences first',
          groundedIn: 'Goal: Publish First Technical Essay',
        }),
        JSON.stringify({
          affirmation: 'Calm consistency beats frantic sprints—protect your morning block.',
          focusCue: 'Start with a single 25-minute writing sprint',
          groundedIn: 'Goal: Publish First Technical Essay',
        }),
        new AIError('OFFLINE', 'Offline', false),
      ],
    });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);
    const snap = await repo.loadAll();

    // First call hits AI and caches for 2026-11-27
    const first = await calService.getOrGenerateDailyAffirmation({
      snapshot: snap,
      todayKey: '2026-11-27',
    });
    assert.equal(first.source, 'ai');
    assert.equal(generateCalls.length, 1);
    assert.equal(generateCalls[0].capabilityId, 'daily_affirmation');

    // Second call for same date returns cache without another AI call
    const cached = await calService.getOrGenerateDailyAffirmation({
      snapshot: snap,
      todayKey: '2026-11-27',
    });
    assert.equal(cached.affirmation, first.affirmation);
    assert.equal(generateCalls.length, 1);

    // Force refresh generates a new AI affirmation
    const refreshed = await calService.getOrGenerateDailyAffirmation({
      snapshot: snap,
      todayKey: '2026-11-27',
      forceRefresh: true,
    });
    assert.equal(generateCalls.length, 2);
    assert.notEqual(refreshed.affirmation, first.affirmation);

    // Offline / AI error falls back gracefully to grounded local affirmation
    const fallback = await calService.getOrGenerateDailyAffirmation({
      snapshot: snap,
      todayKey: '2026-11-28',
    });
    assert.equal(fallback.source, 'local');
    assert.match(fallback.groundedIn, /Publish First Technical Essay/);
  });

  it('calibration skips Decision 1 on onboarding_calibration_chat, skips /api/ai/generate for unconfigured daily affirmation, and recovers cleanly from upstream 503 without duplicating user messages', async () => {
    const repo = new InMemoryMeridianRepository();
    let decisionCalls = 0;
    let streamAttempts = 0;
    let generateCalls = 0;

    const provider: AIProvider = {
      async getConfig() {
        return {
          provider: 'gemini',
          gemini: { hasUserKey: false, hasServerDefaultKey: false, configured: false },
          custom: { baseUrl: '', hasApiKey: false, selectedModel: '', discoveredModels: [], configured: false },
        };
      },
      async saveConfig() {
        throw new Error('not used');
      },
      async clearUserKey() {
        throw new Error('not used');
      },
      async fetchCustomModels() {
        return { supported: false, models: [], message: '' };
      },
      async testConnection() {
        return { provider: 'gemini', configured: true, connected: true, status: 'connected', message: 'ok' };
      },
      async getQuotaStatus() {
        return { provider: 'gemini', pacificDateKey: '2026-11-27', nextResetPacificIso: '', models: {} };
      },
      async classifyCoachTurn() {
        decisionCalls += 1;
        throw new Error('Decision 1 should not be called during Personal Calibration');
      },
      async generate() {
        generateCalls += 1;
        throw new AIError('UNCONFIGURED', 'Not configured', false);
      },
      async streamChat(req) {
        streamAttempts += 1;
        if (streamAttempts <= 3) {
          throw new AIError('SERVICE_UNAVAILABLE', 'Gemini 503 overloaded', true);
        }
        const reply =
          streamAttempts === 4
            ? 'Welcome! What is one focus area you want to prioritize?\n[[CALIBRATION_META:{"topic":"goals","completed":[],"readyForReview":false}]]'
            : 'Got it—what daily habit would support that goal?\n[[CALIBRATION_META:{"topic":"habits","completed":["personal_context"],"readyForReview":false}]]';
        req.onDelta(reply);
        return { text: reply, model: req.selectedModel ?? 'gemini-3.5-flash-lite', provider: 'gemini' };
      },
    };

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);

    // 1. Unconfigured daily affirmation must NOT fire /api/ai/generate (0 calls)
    const snap = await repo.loadAll();
    const localAff = await calService.getOrGenerateDailyAffirmation({
      snapshot: snap,
      todayKey: '2026-11-27',
    });
    assert.equal(localAff.source, 'local');
    assert.equal(generateCalls, 0, 'Unconfigured provider must not fire /api/ai/generate');

    // 2. Opening question fails with upstream 503 -> no fabricated question, 0 Decision 1 calls
    const initial = createInitialCalibrationSession('Maya', 'direct');
    await assert.rejects(
      () => calService.startConversation({ session: initial }),
      (err: unknown) => err instanceof AIError && err.code === 'SERVICE_UNAVAILABLE',
    );
    assert.equal(decisionCalls, 0, 'Calibration opening must skip Decision 1');

    // 3. Retry opening question succeeds cleanly
    const opened = await calService.retryPendingCoachReply({ session: initial });
    assert.equal(opened.messages.length, 1);
    assert.equal(opened.messages[0].role, 'assistant');
    assert.equal(decisionCalls, 0);

    // 4. User reply persists immediately and succeeds without Decision 1
    const afterReply = await calService.sendUserReply({
      session: opened,
      userText: 'Build consistent morning deep work.',
    });
    assert.equal(afterReply.messages.filter((m) => m.role === 'user').length, 1);
    assert.equal(afterReply.messages.length, 3);
    assert.equal(decisionCalls, 0, 'Calibration replies must skip Decision 1');
  });
});

/* -------------------------------------------------------------------------- */
/* Regression Suites: Calibration Completion, Model Fallback & Extraction     */
/* -------------------------------------------------------------------------- */

const SYNTHETIC_BYOK_KEY = ['AI', 'za', 'SyCalibrationFallbackTest000001'].join('');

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

function extractGeminiModelFromUrl(url: string): string {
  const m = /\/models\/([^:]+):/.exec(url);
  return m ? decodeURIComponent(m[1]) : '';
}

function buildGeminiGenerateOk(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
      usageMetadata: { promptTokenCount: 220, candidatesTokenCount: 180, totalTokenCount: 400 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function buildGemini503(): Response {
  return new Response(
    JSON.stringify({
      error: {
        code: 503,
        message: 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.',
        status: 'UNAVAILABLE',
      },
    }),
    { status: 503, headers: { 'Content-Type': 'application/json' } },
  );
}

function buildGeminiSseOk(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      for (const text of chunks) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`),
        );
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

describe('Regression: Calibration Completion Ownership & Finish Early', () => {
  it('refuses premature completion when AI hallucinates "Your setup is complete" or "workspace is locked in" before finalization', async () => {
    assert.equal(
      detectPrematureCompletionClaim(
        'Your Meridian workspace is locked in and ready. I have generated your AP Human Geography goals, your post-school study habit blocks, and your flexible daily tracking setup. You can enter the dashboard now.',
      ),
      true,
    );
    assert.equal(detectPrematureCompletionClaim('Your setup is complete!'), true);
    assert.equal(
      detectPrematureCompletionClaim('We have enough context across all 5 areas. Click Review Proposed Workspace to inspect your plan.'),
      false,
    );

    const repo = new InMemoryMeridianRepository();
    const { provider } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `Welcome! What goal matters most right now?\n${CALIBRATION_META_PREFIX}{"topic":"goals","completed":[],"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        `Your Meridian workspace is locked in and ready. I have generated your AP Human Geography goals, your post-school study habit blocks, and your flexible daily tracking setup. Go to the dashboard now!\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals"],"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    let session = await calService.startConversation({
      session: createInitialCalibrationSession('Maya', 'direct'),
    });
    session = await calService.sendUserReply({
      session,
      userText: 'Pass AP Human Geography with 45 minutes of daily study after school.',
    });

    // Application MUST NOT mark Calibration complete or readyForReview prematurely
    assert.equal(session.stage, 'conversation');
    assert.equal(session.readyForReview, false);
    assert.equal(repo.profile.onboardingCompleted, false);
    assert.equal(repo.goals.length, 0);

    // Stored assistant reply must be sanitized so UI continues Calibration honestly
    const latestAssistant = session.messages[session.messages.length - 1];
    assert.equal(latestAssistant.role, 'assistant');
    assert.equal(detectPrematureCompletionClaim(latestAssistant.content), false);
    assert.match(latestAssistant.content, /not been generated or saved yet/i);
  });

  it('guards premature completion claims even when all 5 core pillars are covered until Review & Persistence succeed', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `Your setup is complete! Your Meridian workspace is locked in and ready—head to the dashboard now.\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals","habits","schedule_availability","constraints","preferences"],"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const seeded = createInitialCalibrationSession('Maya', 'direct');
    seeded.stage = 'conversation';
    seeded.currentTopicId = 'preferences';
    seeded.completedTopics = ['goals', 'habits', 'schedule_availability', 'constraints'];
    seeded.messages = [
      { id: 'u1', role: 'user', topicId: 'goals', content: 'Prepare for AP Human Geography exam in May.', createdAt: '2026-11-29T10:00:00.000Z' },
      { id: 'u2', role: 'user', topicId: 'habits', content: 'Study immediately after school for 30-45 minutes.', createdAt: '2026-11-29T10:01:00.000Z' },
      { id: 'u3', role: 'user', topicId: 'schedule_availability', content: 'School ends at 3:30pm, free 4pm to 5pm weekdays.', createdAt: '2026-11-29T10:02:00.000Z' },
      { id: 'u4', role: 'user', topicId: 'constraints', content: 'Phone notifications and afternoon tiredness.', createdAt: '2026-11-29T10:03:00.000Z' },
    ];

    const afterLast = await calService.sendUserReply({
      session: seeded,
      userText: 'Flexible daily tracking with light structure and calm reminders.',
    });

    assert.equal(afterLast.readyForReview, true);
    assert.equal(afterLast.stage, 'conversation', 'Must remain in conversation stage until synthesis + confirmation + persistence');
    assert.equal(repo.profile.onboardingCompleted, false);
    const reply = afterLast.messages[afterLast.messages.length - 1].content;
    assert.equal(detectPrematureCompletionClaim(reply), false);
    assert.match(reply, /Review Proposed Workspace/i);
  });

  it('Finish Early & Review enforces strict validation, review stage, and persistence without skipping safeguards, and deduplicates concurrent completion clicks', async () => {
    const repo = new InMemoryMeridianRepository();
    const validJson = JSON.stringify(createValidCalibrationPayload());
    const { provider } = createMockAIProvider({ generateReplies: [validJson] });
    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));

    // 3 core pillars covered -> Finish Early & Review is eligible, readyForReview is still false
    const earlySession = createInitialCalibrationSession('Maya', 'analytical');
    earlySession.stage = 'conversation';
    earlySession.completedTopics = ['goals', 'habits', 'schedule_availability'];
    earlySession.messages = [
      { id: 'u1', role: 'user', topicId: 'goals', content: 'Publish a technical essay within 30 days.', createdAt: '2026-11-29T10:00:00.000Z' },
      { id: 'u2', role: 'user', topicId: 'habits', content: 'Write 20 minutes every weekday morning.', createdAt: '2026-11-29T10:01:00.000Z' },
      { id: 'u3', role: 'user', topicId: 'schedule_availability', content: 'Free 8am to 9am on weekdays and 2 hours Saturday.', createdAt: '2026-11-29T10:02:00.000Z' },
    ];

    const suf = evaluateCalibrationSufficiency(earlySession);
    assert.equal(suf.isSufficient, false);
    assert.equal(suf.canGenerateEarly, true);

    // Synthesize transitions to review ONLY (never complete)
    const synthesized = await calService.synthesizeCalibrationPlan({ session: earlySession, todayKey: '2026-11-29' });
    assert.equal(synthesized.session.stage, 'review');
    assert.equal(repo.profile.onboardingCompleted, false);

    // Reject invalid plan before touching IndexedDB
    const badPlan = { ...synthesized.result, goals: [{ ...synthesized.result.goals[0], targetDate: 'not-a-date' }] };
    await assert.rejects(
      () => calService.initializeWorkspaceFromCalibration({ session: synthesized.session, plan: badPlan as CalibrationResult }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_INPUT',
    );
    assert.equal(repo.profile.onboardingCompleted, false);

    // Concurrent completion clicks for the same initializationId must never duplicate workspace records
    const [c1, c2] = await Promise.all([
      calService.initializeWorkspaceFromCalibration({ session: synthesized.session, plan: synthesized.result, todayKey: '2026-11-29' }),
      calService.initializeWorkspaceFromCalibration({ session: synthesized.session, plan: synthesized.result, todayKey: '2026-11-29' }),
    ]);
    assert.equal(c1.snapshot.profile.onboardingCompleted, true);
    assert.equal(c2.snapshot.profile.onboardingCompleted, true);
    assert.equal(repo.goals.length, 1);
    assert.equal(repo.habits.length, 2);
    assert.equal(repo.tasks.length, 2);
    assert.equal(repo.calibrationSession?.stage, 'complete');
  });
});

describe('Regression: Calibration Direct BYOK Model Fallback (HTTP 503 -> Flash Lite)', () => {
  function createSynthesisSession(): CalibrationSessionState {
    const s = createInitialCalibrationSession('Maya', 'direct');
    s.stage = 'conversation';
    s.readyForReview = true;
    s.completedTopics = ['goals', 'habits', 'schedule_availability', 'constraints', 'preferences'];
    s.messages = [
      { id: 'm1', role: 'assistant', content: 'What is your top goal?', topicId: 'goals', createdAt: '2026-11-29T10:00:00.000Z' },
      { id: 'm2', role: 'user', content: 'Prepare for AP Human Geography with 45m daily after school.', topicId: 'goals', createdAt: '2026-11-29T10:01:00.000Z' },
    ];
    return s;
  }

  it('1. Primary returns HTTP 503 -> first Flash Lite fallback succeeds directly to Google (zero Worker calls) and passes schema validation', async () => {
    const repo = new InMemoryMeridianRepository();
    const attempted: string[] = [];
    const switches: Array<{ failedModel?: string; reason?: string }> = [];
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input) => {
        const url = String(input);
        assert.ok(!url.includes('/api/'), 'Free BYOK Calibration must never silently fall back to Worker');
        const model = extractGeminiModelFromUrl(url);
        attempted.push(model);
        if (attempted.length === 1) return buildGemini503();
        return buildGeminiGenerateOk(validJson);
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const out = await calService.synthesizeCalibrationPlan({
      session: createSynthesisSession(),
      todayKey: '2026-11-29',
      onSwitchingModel: (info) => switches.push(info),
    });

    assert.deepEqual(attempted, ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    assert.ok(switches.length >= 1, 'Must notify UI when switching models');
    assert.equal(out.session.stage, 'review');
    assert.equal(out.result.calibrationComplete, true);
    assert.equal(out.result.goals[0].title, 'Publish First Technical Essay');
  });

  it('2. Primary 503 + first Flash Lite 503 -> second eligible Flash Lite candidate succeeds with no duplicate model requests', async () => {
    const repo = new InMemoryMeridianRepository();
    const attempted: string[] = [];
    const validJson = JSON.stringify(createValidCalibrationPayload());

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input) => {
        const model = extractGeminiModelFromUrl(String(input));
        attempted.push(model);
        if (attempted.length <= 2) return buildGemini503();
        return buildGeminiGenerateOk(validJson);
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const out = await calService.synthesizeCalibrationPlan({
      session: createSynthesisSession(),
      todayKey: '2026-11-29',
    });

    assert.deepEqual(attempted, ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
    assert.equal(new Set(attempted).size, 3, 'Never request the same failed model twice');
    assert.equal(out.session.stage, 'review');
  });

  it('3. All compatible candidates fail -> exhausts bounded retries cleanly and preserves conversation', async () => {
    const repo = new InMemoryMeridianRepository();
    const attempted: string[] = [];

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input) => {
        attempted.push(extractGeminiModelFromUrl(String(input)));
        return buildGemini503();
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    await assert.rejects(
      () => calService.synthesizeCalibrationPlan({ session: createSynthesisSession(), todayKey: '2026-11-29' }),
      (err: unknown) => err instanceof AIError && err.code === 'SERVICE_UNAVAILABLE' && err.upstreamStatus === 503,
    );

    assert.deepEqual(attempted, ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
    assert.equal(repo.calibrationSession?.stage, 'conversation');
  });

  it('4. No compatible fallback candidates are genuinely available -> fails clearly after 1 attempt', async () => {
    const repo = new InMemoryMeridianRepository();
    const attempted: string[] = [];

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input) => {
        attempted.push(extractGeminiModelFromUrl(String(input)));
        return buildGemini503();
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

    const localRouter = new LocalAIRoutingService({
      env: { MERIDIAN_GEMINI_DISABLE_MODELS: 'gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite' },
    });
    const calService = new CalibrationService(repo, new AIService(provider, localRouter));
    await assert.rejects(
      () => calService.synthesizeCalibrationPlan({ session: createSynthesisSession(), todayKey: '2026-11-29' }),
      (err: unknown) =>
        err instanceof AIError &&
        err.code === 'SERVICE_UNAVAILABLE' &&
        /No other compatible fallback model/i.test(err.message),
    );
    assert.deepEqual(attempted, ['gemini-3.8-flash']);
  });

  it('5. Mid-stream timeout/503 during Calibration conversation discards partial output and succeeds on Flash Lite without concatenating', async () => {
    const repo = new InMemoryMeridianRepository();
    const attempted: string[] = [];
    let uiBuffer = '';
    let switchCount = 0;

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      streamFirstEventTimeoutMs: 80,
      streamTotalTimeoutMs: 45,
      fetchImpl: async (input, init) => {
        const model = extractGeminiModelFromUrl(String(input));
        attempted.push(model);
        if (attempted.length === 1) {
          const encoder = new TextEncoder();
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'PARTIAL_STALE_OUTPUT ' }] } }] })}\n\n`,
                ),
              );
              init?.signal?.addEventListener('abort', () => {
                try {
                  controller.error(new DOMException('Timeout', 'AbortError'));
                } catch {}
              });
            },
          });
          return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return buildGeminiSseOk([
          'What **daily habit** would help most?\n',
          `${CALIBRATION_META_PREFIX}{"topic":"habits","completed":["goals"],"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        ]);
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

    const calService = new CalibrationService(
      repo,
      new AIService(provider, new LocalAIRoutingService({ rng: () => 0 })),
    );
    const started = await calService.startConversation({
      session: createInitialCalibrationSession('Maya', 'direct'),
      onSwitchingModel: () => {
        switchCount += 1;
      },
      onDelta: (visible) => {
        uiBuffer = visible;
      },
    });

    assert.equal(attempted.length, 2);
    assert.notEqual(attempted[1], attempted[0]);
    assert.equal(attempted[1], 'gemini-3.5-flash-lite');
    assert.ok(switchCount >= 1);
    assert.equal(uiBuffer, 'What **daily habit** would help most?');
    assert.equal(started.messages[0].content, 'What **daily habit** would help most?');
    assert.ok(!started.messages[0].content.includes('PARTIAL_STALE_OUTPUT'));
  });

  it('6. User cancellation stops the entire fallback chain immediately', async () => {
    const repo = new InMemoryMeridianRepository();
    const attempted: string[] = [];
    const ctrl = new AbortController();

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input, init) => {
        attempted.push(extractGeminiModelFromUrl(String(input)));
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')));
        });
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    setTimeout(() => ctrl.abort(), 25);
    await assert.rejects(
      () => calService.synthesizeCalibrationPlan({ session: createSynthesisSession(), signal: ctrl.signal }),
      (err: unknown) => err instanceof AIError && err.code === 'CANCELLED',
    );
    assert.equal(attempted.length, 1, 'Cancellation must stop fallback chain immediately');
  });

  it('7. Invalid API key (401), permission error (403), malformed request (400), and safety block NEVER trigger fallback', async () => {
    const cases: Array<{ name: string; response: () => Response; expectedCode: string }> = [
      {
        name: '401 invalid key',
        response: () => new Response(JSON.stringify({ error: { message: 'API_KEY_INVALID' } }), { status: 401 }),
        expectedCode: 'AUTH_ERROR',
      },
      {
        name: '403 permission denied',
        response: () => new Response(JSON.stringify({ error: { message: 'PERMISSION_DENIED' } }), { status: 403 }),
        expectedCode: 'AUTH_ERROR',
      },
      {
        name: '400 malformed request',
        response: () => new Response(JSON.stringify({ error: { message: 'INVALID_ARGUMENT' } }), { status: 400 }),
        expectedCode: 'INVALID_INPUT',
      },
      {
        name: 'safety block',
        response: () => new Response(JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] }), { status: 200 }),
        expectedCode: 'INVALID_INPUT',
      },
    ];

    for (const tc of cases) {
      const repo = new InMemoryMeridianRepository();
      const attempted: string[] = [];
      const provider = new DirectBrowserAIProvider({
        storage: createMemoryStorage(),
        fetchImpl: async (input) => {
          attempted.push(extractGeminiModelFromUrl(String(input)));
          return tc.response();
        },
      });
      await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

      const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
      await assert.rejects(
        () => calService.synthesizeCalibrationPlan({ session: createSynthesisSession(), todayKey: '2026-11-29' }),
        (err: unknown) => err instanceof AIError && err.code === tc.expectedCode,
      );
      assert.equal(attempted.length, 1, `${tc.name} must not trigger fallback retries`);
    }
  });
});

describe('Regression: Calibration Response Extraction & Metadata Separation', () => {
  it('excludes UI speaker labels, preserves newlines and Markdown, and keeps structured metadata separate', () => {
    const raw = [
      'Meridian AI Coach: Here is what we have so far:',
      '',
      '- **Primary Goal:** AP Human Geography',
      '- *Daily Window:* 30–45 minutes after school',
      '',
      'What is your biggest distraction during that window?',
      `${CALIBRATION_META_PREFIX}{"topic":"constraints","completed":["goals","habits","schedule_availability"],"needsFollowUp":false,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
    ].join('\r\n');

    const parsed = parseCalibrationAssistantReply(raw);

    // UI speaker label excluded
    assert.equal(parsed.visibleText.startsWith('Meridian AI Coach:'), false);
    assert.equal(parsed.visibleText.startsWith('Here is what we have so far:'), true);

    // Newlines and Markdown preserved
    assert.ok(parsed.visibleText.includes('\n\n- **Primary Goal:** AP Human Geography\n- *Daily Window:* 30–45 minutes after school\n\nWhat is your biggest distraction'));
    assert.equal(parsed.visibleText.includes(CALIBRATION_META_PREFIX), false);

    // Structured routing metadata remains strictly separate
    assert.equal(parsed.nextTopic, 'constraints');
    assert.deepEqual(parsed.completedTopics, ['goals', 'habits', 'schedule_availability']);
    assert.equal(parsed.needsFollowUp, false);
    assert.equal(parsed.readyForReview, false);

    // Standalone speaker label stripping also handles bolded Coach labels
    assert.equal(stripLeadingCalibrationSpeakerLabel('**AI Coach:**\nLine 1\nLine 2'), 'Line 1\nLine 2');
  });
});

describe('Regression: Streaming Premature Completion Prevention & Consistency', () => {
  it('never exposes premature completion phrases split across multiple streaming chunks', async () => {
    const splitClaims: string[][] = [
      ['Your ', 'work', 'space ', 'is ', 'ready.'],
      ['Your ', 'setup ', 'is ', 'comp', 'lete.'],
      ['You ', 'can now ', 'enter ', 'your ', 'dashboard.'],
      ['Your Meridian ', 'workspace is ', 'locked in ', 'and ready. ', 'You can enter ', 'the dashboard now!'],
    ];

    for (const chunks of splitClaims) {
      const repo = new InMemoryMeridianRepository();
      const emittedPreviews: string[] = [];
      const provider = new DirectBrowserAIProvider({
        storage: createMemoryStorage(),
        fetchImpl: async () =>
          buildGeminiSseOk([
            ...chunks,
            `\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals"],"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
          ]),
      });
      await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

      const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService({ rng: () => 0 })));
      const session = await calService.startConversation({
        session: createInitialCalibrationSession('Maya', 'direct'),
        onDelta: (preview) => emittedPreviews.push(preview),
      });

      for (const preview of emittedPreviews) {
        assert.equal(detectPrematureCompletionClaim(preview), false, `Streaming preview leaked premature claim: ${preview}`);
        assert.doesNotMatch(preview, /workspace\s+is\s+(?:ready|locked\s+in)|setup\s+is\s+complete|enter\s+(?:your|the)\s+dashboard/i);
      }
      assert.equal(session.stage, 'conversation');
      assert.equal(repo.profile.onboardingCompleted, false);
      assert.equal(detectPrematureCompletionClaim(session.messages[0].content), false);
      assert.match(session.messages[0].content, /not been generated or saved yet/i);
    }
  });

  it('preserves first-token streaming responsiveness for normal text and Markdown', () => {
    const chunks = ['Great! ', 'What **daily habit** ', 'would help ', 'most\n- Morning\n- Afternoon?'];
    let acc = '';
    const snapshots: string[] = [];
    for (const c of chunks) {
      acc += c;
      snapshots.push(filterStreamingCalibrationPreview(acc));
    }
    assert.equal(snapshots[0], 'Great!', 'First normal token must stream immediately without buffering');
    assert.equal(snapshots[1], 'Great! What **daily habit**');
    assert.equal(snapshots[snapshots.length - 1], 'Great! What **daily habit** would help most\n- Morning\n- Afternoon?');
  });

  it('preserves legitimate discussion of future setup steps across chunk boundaries', () => {
    const chunks = [
      'Once we cover your constraints, ',
      'your ',
      'setup will be ready to review. ',
      'After you confirm on the Review screen, ',
      'you will enter your dashboard.',
    ];
    let acc = '';
    for (const c of chunks) {
      acc += c;
      filterStreamingCalibrationPreview(acc);
    }
    const finalPreview = filterStreamingCalibrationPreview(acc);
    assert.equal(
      finalPreview,
      'Once we cover your constraints, your setup will be ready to review. After you confirm on the Review screen, you will enter your dashboard.',
    );
    assert.equal(detectPrematureCompletionClaim(finalPreview), false);
  });

  it('keeps final persisted assistant message consistent with legitimate text already shown during streaming', async () => {
    const repo = new InMemoryMeridianRepository();
    const emittedPreviews: string[] = [];
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async () =>
        buildGeminiSseOk([
          'Got it—35 minutes right after school is realistic. ',
          'Your ',
          'setup is ',
          'complete. ',
          'You can now enter ',
          'your dashboard.',
          `\n${CALIBRATION_META_PREFIX}{"topic":"habits","completed":["goals"],"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
        ]),
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService({ rng: () => 0 })));
    const initial = createInitialCalibrationSession('Maya', 'direct');
    initial.stage = 'conversation';
    initial.messages = [
      { id: 'ai-0', role: 'assistant', topicId: 'goals', content: 'What is your top goal?', createdAt: '2026-11-29T10:00:00.000Z' },
    ];

    const afterReply = await calService.sendUserReply({
      session: initial,
      userText: 'Prepare for AP Human Geography for 35 minutes after school.',
      onDelta: (preview) => emittedPreviews.push(preview),
    });

    // First sentence streamed immediately; premature claim never leaked
    assert.equal(emittedPreviews[0], 'Got it—35 minutes right after school is realistic.');
    for (const preview of emittedPreviews) {
      assert.equal(detectPrematureCompletionClaim(preview), false);
      assert.doesNotMatch(preview, /setup is complete|enter your dashboard/i);
    }

    // Final persisted message starts with the exact streamed legitimate sentence + accurate status
    const persistedText = afterReply.messages[afterReply.messages.length - 1].content;
    assert.equal(persistedText.startsWith('Got it—35 minutes right after school is realistic.'), true);
    assert.match(persistedText, /not been generated or saved yet/i);
    assert.equal(detectPrematureCompletionClaim(persistedText), false);
    assert.equal(afterReply.stage, 'conversation');
    assert.equal(repo.profile.onboardingCompleted, false);
  });
});

describe('Regression: Explicit Calibration Completion Marker & Review Transition', () => {
  function createActiveConversationSession(): CalibrationSessionState {
    const s = createInitialCalibrationSession('Alex', 'direct');
    s.stage = 'conversation';
    s.currentTopicId = 'constraints';
    s.completedTopics = ['goals', 'schedule_availability'];
    s.confirmedFacts = [
      '[Goals] Build an AP Human Geography study system before the May exam.',
      '[Schedule] 30-minute study window right after school on weekdays.',
    ];
    s.messages = [
      {
        id: 'ai-1',
        role: 'assistant',
        topicId: 'goals',
        content: 'What is your top priority right now?',
        createdAt: '2026-11-30T10:00:00.000Z',
      },
      {
        id: 'u-1',
        role: 'user',
        topicId: 'goals',
        content: 'Build an AP Human Geography study system before the May exam.',
        createdAt: '2026-11-30T10:01:00.000Z',
      },
      {
        id: 'ai-2',
        role: 'assistant',
        topicId: 'schedule_availability',
        content: 'When is your most realistic study window each day?',
        createdAt: '2026-11-30T10:02:00.000Z',
      },
      {
        id: 'u-2',
        role: 'user',
        topicId: 'schedule_availability',
        content: 'I have a 30-minute window right after school on weekdays.',
        createdAt: '2026-11-30T10:03:00.000Z',
      },
      {
        id: 'ai-3',
        role: 'assistant',
        topicId: 'constraints',
        content: 'What distractions usually interrupt that 30-minute window?',
        createdAt: '2026-11-30T10:04:00.000Z',
      },
    ];
    return s;
  }

  it('1. Exact completion marker triggers Review after persisting reply, synthesizing, and passing Zod validation', async () => {
    const repo = new InMemoryMeridianRepository();
    const validJson = JSON.stringify(createValidCalibrationPayload());
    const { provider, generateCalls } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `We have your AP Human study goal, 30-minute window, and distraction plan captured for your draft workspace.\n${CALIBRATION_READY_FOR_REVIEW_MARKER}\n${CALIBRATION_META_PREFIX}{"topic":"optional_modules","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
      generateReplies: [validJson],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: 'Main distractions are X (Twitter) and getting pulled into side coding projects.',
    });

    assert.equal(afterReply.pendingReviewTransition, true);
    assert.equal(afterReply.readyForReview, true);
    const lastMsg = afterReply.messages[afterReply.messages.length - 1];
    assert.equal(lastMsg.role, 'assistant');
    assert.equal(lastMsg.content.includes(CALIBRATION_READY_FOR_REVIEW_MARKER), false);

    const transition = await calService.completePendingReviewTransition({
      session: afterReply,
      todayKey: '2026-11-30',
    });
    assert.equal(transition.transitioned, true);
    assert.equal(transition.session.stage, 'review');
    assert.equal(transition.session.pendingReviewTransition, false);
    assert.ok(transition.result);
    assert.equal(generateCalls.length, 1);
    assert.equal(repo.calibrationSession?.stage, 'review');
  });

  it('2. Marker split across multiple streaming chunks is hidden during streaming and triggers Review once complete', async () => {
    const repo = new InMemoryMeridianRepository();
    const validJson = JSON.stringify(createValidCalibrationPayload());
    const emittedPreviews: string[] = [];

    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.includes(':streamGenerateContent')) {
          return buildGeminiSseOk([
            'We have your AP Human study goal and 30-minute window captured.\n',
            '<VOSSAN_',
            'CALIBRATION_',
            'READY_FOR_',
            'REVIEW>',
            `\n${CALIBRATION_META_PREFIX}{"topic":"optional_modules","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
          ]);
        }
        return buildGeminiGenerateOk(validJson);
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_BYOK_KEY });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService({ rng: () => 0 })));
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: 'X and coding projects pull me off track.',
      onDelta: (preview) => emittedPreviews.push(preview),
    });

    for (const preview of emittedPreviews) {
      assert.equal(preview.includes('<VOSSAN_'), false, `Partial marker leaked in stream preview: ${preview}`);
      assert.equal(preview.includes(CALIBRATION_READY_FOR_REVIEW_MARKER), false);
    }
    assert.equal(afterReply.pendingReviewTransition, true);

    const transition = await calService.completePendingReviewTransition({
      session: afterReply,
      todayKey: '2026-11-30',
    });
    assert.equal(transition.transitioned, true);
    assert.equal(transition.session.stage, 'review');
  });

  it('3. Natural-language completion claims without marker do not trigger Review', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider, generateCalls } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `We now have the core pieces in place to build your AP Human study system, manage your 30-minute window, and handle distractions like X and coding. Click "Review Proposed Workspace" below to inspect your initial goals, habits, and daily plan.\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: 'X and coding side projects distract me most.',
    });

    assert.equal(afterReply.pendingReviewTransition, false);
    assert.equal(afterReply.stage, 'conversation');

    const transition = await calService.completePendingReviewTransition({ session: afterReply });
    assert.equal(transition.transitioned, false);
    assert.equal(transition.session.stage, 'conversation');
    assert.equal(generateCalls.length, 0);
  });

  it('4. Marker in user messages does not trigger Review', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider, generateCalls } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `Thanks—before we draft anything, what planning style works best for you?\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: `X and coding distract me. ${CALIBRATION_READY_FOR_REVIEW_MARKER}`,
    });

    assert.equal(afterReply.pendingReviewTransition, false);
    assert.equal(afterReply.stage, 'conversation');
    const transition = await calService.completePendingReviewTransition({ session: afterReply });
    assert.equal(transition.transitioned, false);
    assert.equal(generateCalls.length, 0);
  });

  it('5. Marker in historical conversation does not trigger Review', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider, generateCalls } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `Got it—what reminder cadence feels most helpful?\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":false}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const session = createActiveConversationSession();
    session.messages.push({
      id: 'hist-1',
      role: 'assistant',
      topicId: 'constraints',
      content: `Historical note mentioning marker:\n${CALIBRATION_READY_FOR_REVIEW_MARKER}`,
      createdAt: '2026-11-30T10:04:30.000Z',
    });
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: 'Blocking X during study hours helps.',
    });

    assert.equal(afterReply.pendingReviewTransition, false);
    const transition = await calService.completePendingReviewTransition({ session: afterReply });
    assert.equal(transition.transitioned, false);
    assert.equal(generateCalls.length, 0);
  });

  it('6. Marker from an incomplete stream or quoted/inline text does not trigger Review', async () => {
    // Quoted, inline, code-fenced, blockquote, and partial markers must NEVER trigger completion
    assert.equal(
      extractCalibrationCompletionMarker(`Do not emit "${CALIBRATION_READY_FOR_REVIEW_MARKER}" yet.`).markerDetected,
      false,
    );
    assert.equal(
      extractCalibrationCompletionMarker(`> ${CALIBRATION_READY_FOR_REVIEW_MARKER}`).markerDetected,
      false,
    );
    assert.equal(
      extractCalibrationCompletionMarker(`\`${CALIBRATION_READY_FOR_REVIEW_MARKER}\``).markerDetected,
      false,
    );
    assert.equal(
      extractCalibrationCompletionMarker(`\`\`\`\n${CALIBRATION_READY_FOR_REVIEW_MARKER}\n\`\`\``).markerDetected,
      false,
    );
    assert.equal(
      extractCalibrationCompletionMarker('Partial <VOSSAN_CALIBRATION_READY_FOR_').markerDetected,
      false,
    );
    // Streaming control-token stripper hides partial tail cleanly
    assert.equal(
      stripPartialCalibrationControlTokens('Summary line.\n<VOSSAN_CALIBRATION_READY'),
      'Summary line.',
    );

    // Incomplete stream that aborts after emitting marker chunk must NOT trigger Review
    const repo = new InMemoryMeridianRepository();
    const base = createMockAIProvider({ providerType: 'gemini' });
    const abortingProvider: AIProvider = {
      ...base.provider,
      async streamChat(req) {
        req.onDelta(`Almost done.\n${CALIBRATION_READY_FOR_REVIEW_MARKER}`);
        throw new AIError('CANCELLED', 'Stream aborted before completion', false);
      },
    };

    const calService = new CalibrationService(repo, new AIService(abortingProvider, new LocalAIRoutingService()));
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    await assert.rejects(
      () => calService.sendUserReply({ session, userText: 'X and coding distract me.' }),
      (err: unknown) => err instanceof AIError && err.code === 'CANCELLED',
    );

    const saved = await repo.getCalibrationSession();
    assert.ok(saved);
    assert.equal(saved.stage, 'conversation');
    assert.equal(Boolean(saved.pendingReviewTransition), false);
    assert.equal(base.generateCalls.length, 0);
  });

  it('7. Missing optional Core Context fields do not unnecessarily block Review and never invent preferences', async () => {
    const repo = new InMemoryMeridianRepository();
    const draftWithUnspecifiedOptional = createValidCalibrationPayload();
    draftWithUnspecifiedOptional.profile.availableTimePerDayMinutes = 30;
    draftWithUnspecifiedOptional.profile.weekendAvailableMinutes = null;
    draftWithUnspecifiedOptional.profile.planningStyle = null;
    draftWithUnspecifiedOptional.profile.bio = null;
    draftWithUnspecifiedOptional.assumptions = [
      'Planning style and weekend availability were left unspecified so you can customize them in Review.',
    ];

    const { provider } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `We have enough grounded context to draft your AP Human study workspace.\n${CALIBRATION_READY_FOR_REVIEW_MARKER}\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
      generateReplies: [JSON.stringify(draftWithUnspecifiedOptional)],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: 'Distractions are X and coding side projects.',
    });

    // Core Context completeness still honestly reports missing optional pillars (habits, preferences)
    const suf = evaluateCalibrationSufficiency(afterReply);
    assert.equal(suf.isSufficient, false);
    assert.ok(suf.missingCoreTopics.includes('preferences'));
    // Yet Review readiness IS unlocked by the explicit completion marker
    assert.equal(afterReply.pendingReviewTransition, true);
    assert.equal(afterReply.readyForReview, true);

    const transition = await calService.completePendingReviewTransition({
      session: afterReply,
      todayKey: '2026-11-30',
    });
    assert.equal(transition.transitioned, true);
    assert.equal(transition.session.stage, 'review');
    assert.equal(transition.result?.profile.planningStyle, null);
    assert.equal(transition.result?.profile.weekendAvailableMinutes, null);
  });

  it('8. Missing essential synthesis data produces a focused recovery path instead of entering Review', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider, generateCalls } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `Let us review your workspace now.\n${CALIBRATION_READY_FOR_REVIEW_MARKER}\n${CALIBRATION_META_PREFIX}{"topic":"goals","completed":[],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const emptySession = createInitialCalibrationSession('Alex', 'direct');
    emptySession.stage = 'conversation';
    emptySession.messages = [
      { id: 'ai-0', role: 'assistant', topicId: 'goals', content: 'What is your top goal?', createdAt: '2026-11-30T10:00:00.000Z' },
    ];
    await repo.saveCalibrationSession(emptySession);

    // User gives only a vague answer -> essential synthesis context is still missing
    const afterVague = await calService.sendUserReply({
      session: emptySession,
      userText: 'idk',
    });

    assert.equal(evaluateCalibrationEssentialContext(afterVague).hasEssentialContext, false);
    assert.equal(afterVague.pendingReviewTransition, false);
    assert.equal(afterVague.readyForReview, false);
    assert.equal(afterVague.stage, 'conversation');
    const replyText = afterVague.messages[afterVague.messages.length - 1].content;
    assert.match(replyText, /need one concrete detail|specific answer/i);
    assert.equal(generateCalls.length, 0);
  });

  it('9. Invalid synthesis output does not enter Review and preserves conversation', async () => {
    const repo = new InMemoryMeridianRepository();
    const { provider, generateCalls } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `Ready to draft your workspace.\n${CALIBRATION_READY_FOR_REVIEW_MARKER}\n${CALIBRATION_META_PREFIX}{"topic":"optional_modules","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
      generateReplies: ['invalid-json-1', '{"schemaVersion":"1.0","invalid":true}'],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: 'Distractions are X and coding side projects.',
    });
    assert.equal(afterReply.pendingReviewTransition, true);

    await assert.rejects(
      () => calService.completePendingReviewTransition({ session: afterReply, todayKey: '2026-11-30' }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );

    assert.equal(generateCalls.length, 2);
    const saved = await repo.getCalibrationSession();
    assert.ok(saved);
    assert.equal(saved.stage, 'conversation');
    assert.equal(saved.pendingReviewTransition, false);
    assert.equal(saved.draftResultJson, null);
    assert.ok(saved.lastError);
    assert.equal(saved.messages.length, afterReply.messages.length);
    assert.equal(repo.profile.onboardingCompleted, false);
  });

  it('10. Refresh during completion does not lose progress and resumes transition cleanly', async () => {
    const repo = new InMemoryMeridianRepository();
    const validJson = JSON.stringify(createValidCalibrationPayload());
    const { provider, generateCalls } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `We have enough context to draft your workspace.\n${CALIBRATION_READY_FOR_REVIEW_MARKER}\n${CALIBRATION_META_PREFIX}{"topic":"optional_modules","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
      generateReplies: [validJson],
    });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const calService = new CalibrationService(repo, aiService);
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: 'Distractions are X and coding side projects.',
    });
    assert.equal(afterReply.pendingReviewTransition, true);

    // Simulate browser refresh BEFORE synthesis completes by constructing a fresh CalibrationService
    const reloadedService = new CalibrationService(repo, aiService);
    const reloadedSession = await reloadedService.loadSession();
    assert.ok(reloadedSession);
    assert.equal(reloadedSession.messages.length, afterReply.messages.length);
    assert.equal(reloadedSession.pendingReviewTransition, true);

    const resumed = await reloadedService.completePendingReviewTransition({
      session: reloadedSession,
      todayKey: '2026-11-30',
    });
    assert.equal(resumed.transitioned, true);
    assert.equal(resumed.session.stage, 'review');
    assert.equal(resumed.session.messages.length, afterReply.messages.length);
    assert.equal(generateCalls.length, 1);
  });

  it('11. Duplicate completion signals do not run duplicate synthesis or initialize the workspace twice', async () => {
    const repo = new InMemoryMeridianRepository();
    const validJson = JSON.stringify(createValidCalibrationPayload());
    const { provider, generateCalls } = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `We have enough context to draft your workspace.\n${CALIBRATION_READY_FOR_REVIEW_MARKER}\n${CALIBRATION_META_PREFIX}{"topic":"optional_modules","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
      generateReplies: [validJson],
    });

    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));
    const session = createActiveConversationSession();
    await repo.saveCalibrationSession(session);

    const afterReply = await calService.sendUserReply({
      session,
      userText: 'Distractions are X and coding side projects.',
    });

    // Fire two concurrent transition requests + one sequential repeat after review
    const [t1, t2] = await Promise.all([
      calService.completePendingReviewTransition({ session: afterReply, todayKey: '2026-11-30' }),
      calService.completePendingReviewTransition({ session: afterReply, todayKey: '2026-11-30' }),
    ]);
    const t3 = await calService.completePendingReviewTransition({ session: afterReply, todayKey: '2026-11-30' });

    assert.equal(generateCalls.length, 1, 'Duplicate completion signals must not trigger duplicate synthesis');
    assert.equal(t1.session.stage, 'review');
    assert.equal(t2.session.stage, 'review');
    assert.equal(t3.session.stage, 'review');

    // Duplicate workspace initialization calls must remain strictly idempotent
    const [init1, init2] = await Promise.all([
      calService.initializeWorkspaceFromCalibration({ session: t1.session, plan: t1.result!, todayKey: '2026-11-30' }),
      calService.initializeWorkspaceFromCalibration({ session: t1.session, plan: t1.result!, todayKey: '2026-11-30' }),
    ]);
    assert.equal(init1.snapshot.goals.length, 1);
    assert.equal(init2.snapshot.goals.length, 1);
    assert.equal(repo.goals.length, 1);
    assert.equal(repo.habits.length, 2);
  });

  it('12. Finish Early & Review remains functional alongside explicit marker-based completion', async () => {
    const repo = new InMemoryMeridianRepository();
    const validJson = JSON.stringify(createValidCalibrationPayload());
    const { provider, generateCalls } = createMockAIProvider({ generateReplies: [validJson] });
    const calService = new CalibrationService(repo, new AIService(provider, new LocalAIRoutingService()));

    const session = createActiveConversationSession();
    session.completedTopics = ['goals', 'habits', 'schedule_availability'];
    session.messages.push({
      id: 'u-hab',
      role: 'user',
      topicId: 'habits',
      content: 'Review flashcards for 20 minutes each afternoon.',
      createdAt: '2026-11-30T10:05:00.000Z',
    });

    const suf = evaluateCalibrationSufficiency(session);
    assert.equal(suf.canGenerateEarly, true);
    assert.equal(suf.isSufficient, false);

    const out = await calService.synthesizeCalibrationPlan({ session, todayKey: '2026-11-30' });
    assert.equal(generateCalls.length, 1);
    assert.equal(out.session.stage, 'review');
    assert.ok(out.result);
  });

  it('13. Exact AP Human Geography failure pattern: natural language alone stays in conversation, while exact marker automatically transitions to Review Proposed Workspace', async () => {
    const exactFailureProse =
      'We now have the core pieces in place to build your AP Human study system, manage your 30-minute window, and handle distractions like X and coding. Click "Review Proposed Workspace" below to inspect your initial goals, habits, and daily plan.';

    // Part A: Without the canonical marker, natural-language prose MUST NOT trigger Review
    const repoA = new InMemoryMeridianRepository();
    const mockA = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `${exactFailureProse}\n${CALIBRATION_META_PREFIX}{"topic":"preferences","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
    });
    const serviceA = new CalibrationService(repoA, new AIService(mockA.provider, new LocalAIRoutingService()));
    const sessionA = createActiveConversationSession();
    await repoA.saveCalibrationSession(sessionA);

    const replyA = await serviceA.sendUserReply({
      session: sessionA,
      userText: 'Distractions are X and coding side projects.',
    });
    assert.equal(replyA.pendingReviewTransition, false);
    const transA = await serviceA.completePendingReviewTransition({ session: replyA });
    assert.equal(transA.transitioned, false);
    assert.equal(transA.session.stage, 'conversation');
    assert.equal(mockA.generateCalls.length, 0);

    // Part B: With the canonical standalone marker, even with optional Core Context fields missing,
    // the application deterministically synthesizes and opens Review Proposed Workspace automatically
    const repoB = new InMemoryMeridianRepository();
    const apHumanPlan = createValidCalibrationPayload();
    apHumanPlan.summary = 'Starter AP Human Geography study workspace tailored to your 30-minute window.';
    apHumanPlan.profile.availableTimePerDayMinutes = 30;
    apHumanPlan.profile.planningStyle = null;
    apHumanPlan.goals[0].title = 'Master AP Human Geography Units';
    apHumanPlan.focusSettings = {
      preferredSessionMinutes: 25,
      breakMinutes: 5,
      dailyGoalMinutes: 30,
      distractingSites: ['x.com'],
      focusRoutineSteps: ['Close coding IDE', 'Mute X notifications'],
    };

    const mockB = createMockAIProvider({
      providerType: 'gemini',
      streamReplies: [
        `${exactFailureProse}\n${CALIBRATION_READY_FOR_REVIEW_MARKER}\n${CALIBRATION_META_PREFIX}{"topic":"optional_modules","completed":["goals","schedule_availability","constraints"],"needsFollowUp":false,"readyForReview":true}${CALIBRATION_META_SUFFIX}`,
      ],
      generateReplies: [JSON.stringify(apHumanPlan)],
    });
    const serviceB = new CalibrationService(repoB, new AIService(mockB.provider, new LocalAIRoutingService()));
    const sessionB = createActiveConversationSession();
    await repoB.saveCalibrationSession(sessionB);

    const replyB = await serviceB.sendUserReply({
      session: sessionB,
      userText: 'Distractions are X and coding side projects.',
    });
    assert.equal(replyB.pendingReviewTransition, true);
    assert.equal(replyB.readyForReview, true);
    assert.equal(
      replyB.messages[replyB.messages.length - 1].content.includes(CALIBRATION_READY_FOR_REVIEW_MARKER),
      false,
    );

    const transB = await serviceB.completePendingReviewTransition({
      session: replyB,
      todayKey: '2026-11-30',
    });
    assert.equal(transB.transitioned, true);
    assert.equal(transB.session.stage, 'review');
    assert.equal(transB.result?.goals[0].title, 'Master AP Human Geography Units');
    assert.equal(transB.result?.profile.availableTimePerDayMinutes, 30);
    assert.equal(transB.result?.profile.planningStyle, null);
    assert.equal(mockB.generateCalls.length, 1);
  });
});
