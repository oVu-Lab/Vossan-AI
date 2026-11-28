import { AIError, type AIChatTurn } from '../domain/aiContracts';
import {
  buildCalibrationConversationPrompt,
  buildCalibrationCorrectionPrompt,
  buildCalibrationSynthesisPrompt,
  buildDailyAffirmationPrompt,
  CALIBRATION_META_PREFIX,
  CALIBRATION_PROMPT_VERSION,
  CALIBRATION_TOPICS,
  parseCalibrationAssistantReply,
  type CalibrationTopicId,
} from '../domain/calibrationPrompt';
import {
  AIDailyAffirmationSchema,
  CalibrationResultSchema,
  parseCalibrationJsonStrict,
  type CalibrationResult,
} from '../domain/calibrationSchemas';
import { addDays, toDateKey } from '../domain/dates';
import type {
  CalibrationMessage,
  CalibrationSessionState,
  CoachingTone,
  DailyAffirmation,
  Goal,
  GoalMilestone,
  Habit,
  Task,
} from '../domain/types';
import type { AIService } from './aiService';
import type {
  AppDataSnapshot,
  CalibrationApplyResult,
  CalibrationServicePort,
  CalibrationWorkspaceBundle,
  MeridianRepository,
} from './ports';

/**
 * L1 Application Service for AI-Guided Personal Calibration & Daily Coach Affirmations.
 *
 * Architectural invariants:
 * - Zero React, Dexie, Express, or @google/genai imports.
 * - Zero hardcoded Gemini model IDs — all AI traffic routes through `AIService` by `capabilityId`.
 * - AI NEVER mutates database tables directly; all workspace creation runs through
 *   strict Zod validation + deterministic domain mapping + atomic repository transaction.
 * - Calibration progress persisted in IndexedDB NEVER contains API keys or credentials.
 */

const HABIT_COLORS = ['#0F766E', '#0284C7', '#B45309', '#059669', '#4F46E5'] as const;
const HABIT_ICONS = ['sparkles', 'book-open', 'footprints', 'sunset', 'target'] as const;

function createUniqueInitId(nowMs: number): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `calinit-${nowMs}-${rand}`;
}

function createMessageId(prefix: string, nowMs: number): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${nowMs}-${rand}`;
}

export function createInitialCalibrationSession(
  displayName = '',
  coachingTone: CoachingTone = 'direct',
  nowMs: number = Date.now(),
): CalibrationSessionState {
  const iso = new Date(nowMs).toISOString();
  return {
    id: 'primary',
    stage: 'intro',
    promptVersion: CALIBRATION_PROMPT_VERSION,
    displayName: displayName.trim(),
    coachingTone,
    currentTopicId: CALIBRATION_TOPICS[0].id,
    completedTopics: [],
    skippedTopics: [],
    confirmedFacts: [],
    messages: [],
    readyForReview: false,
    draftResultJson: null,
    initializationId: createUniqueInitId(nowMs),
    initializationStatus: 'idle',
    lastError: null,
    pausedAt: null,
    completedAt: null,
    updatedAt: iso,
  };
}

function getNextTopicId(
  currentTopicId: string,
  completed: readonly string[],
  skipped: readonly string[],
): CalibrationTopicId {
  const doneSet = new Set([...completed, ...skipped]);
  const nextUnvisited = CALIBRATION_TOPICS.find((t) => !doneSet.has(t.id));
  if (nextUnvisited) return nextUnvisited.id;
  const currentIdx = CALIBRATION_TOPICS.findIndex((t) => t.id === currentTopicId);
  if (currentIdx >= 0 && currentIdx + 1 < CALIBRATION_TOPICS.length) {
    return CALIBRATION_TOPICS[currentIdx + 1].id;
  }
  return CALIBRATION_TOPICS[CALIBRATION_TOPICS.length - 1].id;
}

function stripPartialMetaTag(raw: string): string {
  const idx = raw.lastIndexOf(CALIBRATION_META_PREFIX);
  if (idx !== -1) {
    return raw.slice(0, idx).trimEnd();
  }
  // Also guard partial opening brackets like "[[CALIBRATION" at the very tail during streaming
  const partialIdx = raw.lastIndexOf('[[');
  if (partialIdx !== -1 && raw.length - partialIdx < 24) {
    const tail = raw.slice(partialIdx);
    if (CALIBRATION_META_PREFIX.startsWith(tail)) {
      return raw.slice(0, partialIdx).trimEnd();
    }
  }
  return raw;
}

function extractConfirmedFact(topicId: string, userText: string): string {
  const topic = CALIBRATION_TOPICS.find((t) => t.id === topicId);
  const label = topic ? topic.shortLabel : 'Note';
  const cleaned = userText.replace(/\s+/g, ' ').trim().slice(0, 220);
  return `[${label}] ${cleaned}`;
}

function buildTranscriptForSynthesis(session: CalibrationSessionState): string {
  const lines: string[] = [];
  lines.push(`User Display Name: ${session.displayName || 'Explorer'}`);
  lines.push(`Preferred Coaching Tone: ${session.coachingTone}`);
  if (session.skippedTopics.length > 0) {
    lines.push(`Skipped Topics: ${session.skippedTopics.join(', ')}`);
  }
  lines.push('');
  lines.push('CALIBRATION CONVERSATION TRANSCRIPT:');
  for (const msg of session.messages) {
    const speaker = msg.role === 'assistant' ? 'Meridian AI Coach' : 'User';
    lines.push(`${speaker}: ${msg.content}`);
  }
  return lines.join('\n');
}

function pickLocalGroundedAffirmation(snapshot: AppDataSnapshot, todayKey: string): DailyAffirmation {
  const activeGoals = snapshot.goals.filter((g) => g.status === 'active');
  const activeHabits = snapshot.habits.filter((h) => !h.archived && !h.paused);
  const focusAreas = snapshot.profile.focusAreas ?? [];
  const name = snapshot.profile.displayName && snapshot.profile.displayName !== 'Explorer'
    ? snapshot.profile.displayName
    : '';

  // Deterministic rotation per local date so it refreshes cleanly each morning
  const daySeed = todayKey.split('-').reduce((sum, part) => sum + Number(part || 0), 0);

  if (activeGoals.length > 0) {
    const goal = activeGoals[daySeed % activeGoals.length];
    return {
      date: todayKey,
      affirmation: `${name ? `${name}, ` : ''}small deliberate progress toward "${goal.title}" compounds faster than waiting for a perfect day.`,
      focusCue: 'Complete one concrete milestone step today',
      groundedIn: `Goal: ${goal.title}`,
      generatedAt: new Date().toISOString(),
      source: 'local',
    };
  }

  if (activeHabits.length > 0) {
    const habit = activeHabits[daySeed % activeHabits.length];
    return {
      date: todayKey,
      affirmation: `Showing up calmly for "${habit.name}" builds self-trust even on busy days.`,
      focusCue: `Protect your window for ${habit.name}`,
      groundedIn: `Habit: ${habit.name}`,
      generatedAt: new Date().toISOString(),
      source: 'local',
    };
  }

  const area = focusAreas[daySeed % Math.max(1, focusAreas.length)] ?? 'Steady Focus';
  return {
    date: todayKey,
    affirmation: 'Clarity comes from choosing one meaningful priority and giving it your calm, undivided attention.',
    focusCue: `Anchor one calm block around ${area}`,
    groundedIn: `Focus: ${area}`,
    generatedAt: new Date().toISOString(),
    source: 'local',
  };
}

/**
 * Pure domain mapper: converts a validated `CalibrationResult` into deterministic,
 * real Meridian DB records ready for atomic transactional insertion.
 */
export function mapCalibrationResultToWorkspaceBundle(params: {
  result: CalibrationResult;
  session: CalibrationSessionState;
  todayKey?: string;
  nowIso?: string;
}): CalibrationWorkspaceBundle {
  const validated = CalibrationResultSchema.parse(params.result);
  const todayKey = params.todayKey ?? toDateKey();
  const nowIso = params.nowIso ?? new Date().toISOString();
  const initId = params.session.initializationId;

  const goalIdByTempId = new Map<string, string>();
  const goals: Goal[] = [];
  const milestones: GoalMilestone[] = [];

  validated.goals.forEach((g, idx) => {
    const goalId = `goal-${initId}-${idx + 1}`;
    goalIdByTempId.set(g.tempId, goalId);

    const defaultOffset = g.horizon === 'short' ? 21 : g.horizon === 'medium' ? 60 : 120;
    const targetDate = g.targetDate && g.targetDate >= todayKey ? g.targetDate : addDays(todayKey, defaultOffset);

    goals.push({
      id: goalId,
      title: g.title,
      description: g.description,
      category: g.category,
      horizon: g.horizon,
      targetDate,
      status: 'active',
      priority: g.priority,
      linkedHabitIds: [],
      notes: 'Initialized during AI Personal Calibration.',
      reflections: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    g.milestones.forEach((m, mIdx) => {
      milestones.push({
        id: `ms-${initId}-${idx + 1}-${mIdx + 1}`,
        goalId,
        title: m.title,
        completed: false,
        dueDate: m.dueDate ?? undefined,
        order: mIdx,
      });
    });
  });

  const habits: Habit[] = validated.habits.map((h, idx) => {
    const selectedWeekdays =
      h.frequencyType === 'daily'
        ? [0, 1, 2, 3, 4, 5, 6]
        : h.frequencyType === 'weekdays'
          ? [1, 2, 3, 4, 5]
          : h.selectedWeekdays.length > 0
            ? Array.from(new Set(h.selectedWeekdays)).sort((a, b) => a - b)
            : [1, 2, 3, 4, 5];

    const weeklyTarget =
      h.frequencyType === 'daily'
        ? 7
        : h.frequencyType === 'weekdays'
          ? 5
          : Math.min(7, Math.max(1, h.weeklyTarget));

    return {
      id: `hab-${initId}-${idx + 1}`,
      name: h.title,
      description: h.description,
      category: h.category,
      icon: HABIT_ICONS[idx % HABIT_ICONS.length],
      color: HABIT_COLORS[idx % HABIT_COLORS.length],
      frequencyType: h.frequencyType,
      selectedWeekdays,
      weeklyTarget,
      targetValue: h.targetValue,
      unit: h.unit,
      startDate: todayKey,
      reminderTime: h.preferredTime ?? undefined,
      notes: 'Initialized during AI Personal Calibration.',
      archived: false,
      paused: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });

  const blockOrderCounts: Record<'morning' | 'afternoon' | 'evening', number> = {
    morning: 0,
    afternoon: 0,
    evening: 0,
  };

  const tasks: Task[] = validated.initialPlans.map((p, idx) => {
    const order = blockOrderCounts[p.block];
    blockOrderCounts[p.block] += 1;
    const mappedGoalId = p.relatedGoalTempId ? goalIdByTempId.get(p.relatedGoalTempId) : undefined;
    return {
      id: `task-${initId}-${idx + 1}`,
      title: p.title,
      notes: p.description,
      date: todayKey,
      block: p.block,
      priority: p.priority,
      category: p.category,
      estimatedMinutes: p.estimatedMinutes,
      recurrence: p.recurrence,
      completed: false,
      goalId: mappedGoalId,
      order,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });

  const focusSettingsPatch = validated.focusSettings
    ? {
        preferredSessionMinutes: validated.focusSettings.preferredSessionMinutes,
        breakMinutes: validated.focusSettings.breakMinutes,
        dailyGoalMinutes: validated.focusSettings.dailyGoalMinutes,
        ...(validated.focusSettings.distractingSites.length > 0
          ? { distractingSites: validated.focusSettings.distractingSites }
          : {}),
        ...(validated.focusSettings.focusRoutineSteps.length > 0
          ? { focusRoutineSteps: validated.focusSettings.focusRoutineSteps }
          : {}),
      }
    : undefined;

  const resolvedDisplayName =
    validated.profile.displayName?.trim() || params.session.displayName.trim() || undefined;

  const completedSession: CalibrationSessionState = {
    ...params.session,
    stage: 'complete',
    draftResultJson: JSON.stringify(validated),
    initializationStatus: 'completed',
    lastError: null,
    pausedAt: null,
    completedAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    initializationId: initId,
    profilePatch: {
      displayName: resolvedDisplayName,
      bio: validated.profile.bio ?? undefined,
      focusAreas:
        validated.profile.primaryFocusAreas.length > 0
          ? validated.profile.primaryFocusAreas
          : undefined,
    },
    preferencesPatch: {
      coachingTone: validated.profile.coachingTone,
      enabledModules: Array.from(new Set(validated.enabledModules)),
    },
    focusSettingsPatch,
    goals,
    milestones,
    habits,
    tasks,
    completedSession,
  };
}

export class CalibrationService implements CalibrationServicePort {
  private readonly nowProvider: () => number;

  constructor(
    private readonly repository: MeridianRepository,
    private readonly aiService: AIService,
    options?: { now?: () => number },
  ) {
    this.nowProvider = options?.now ?? (() => Date.now());
  }

  async loadSession(): Promise<CalibrationSessionState | null> {
    return this.repository.getCalibrationSession();
  }

  async saveSession(session: CalibrationSessionState): Promise<CalibrationSessionState> {
    const updated: CalibrationSessionState = {
      ...session,
      updatedAt: new Date(this.nowProvider()).toISOString(),
    };
    await this.repository.saveCalibrationSession(updated);
    return updated;
  }

  async resetSession(displayName = '', coachingTone: CoachingTone = 'direct'): Promise<CalibrationSessionState> {
    const fresh = createInitialCalibrationSession(displayName, coachingTone, this.nowProvider());
    await this.repository.saveCalibrationSession(fresh);
    return fresh;
  }

  async pauseSession(session: CalibrationSessionState): Promise<CalibrationSessionState> {
    const nowIso = new Date(this.nowProvider()).toISOString();
    const paused: CalibrationSessionState = {
      ...session,
      pausedAt: nowIso,
      updatedAt: nowIso,
    };
    await this.repository.saveCalibrationSession(paused);
    return paused;
  }

  /**
   * Starts the interactive AI calibration conversation with a brief introduction
   * and the single opening question (persisted immediately in IndexedDB).
   */
  async startConversation(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState> {
    const baseSession: CalibrationSessionState = {
      ...params.session,
      stage: 'conversation',
      pausedAt: null,
      lastError: null,
    };

    if (baseSession.messages.length > 0) {
      return this.saveSession(baseSession);
    }

    const systemInstruction = buildCalibrationConversationPrompt({
      displayName: baseSession.displayName || 'Explorer',
      coachingTone: baseSession.coachingTone,
      currentTopicId: 'personal_context',
      completedTopics: [],
      skippedTopics: baseSession.skippedTopics as CalibrationTopicId[],
      confirmedFacts: [],
      turnCount: 0,
    });

    const openerMessages: AIChatTurn[] = [
      {
        role: 'user',
        content: `Please introduce yourself briefly in 1–2 sentences as my Meridian AI Coach and ask your first short personal calibration question for ${baseSession.displayName || 'me'}. Remember: ask only ONE primary question.`,
      },
    ];

    let rawAccumulated = '';
    const response = await this.aiService.streamCoachConversation({
      capabilityId: 'onboarding_calibration_chat',
      coachingTone: baseSession.coachingTone,
      systemInstructionFallback: systemInstruction,
      messages: openerMessages,
      signal: params.signal,
      onDelta: (chunk) => {
        rawAccumulated += chunk;
        params.onDelta?.(stripPartialMetaTag(rawAccumulated));
      },
    });

    const parsed = parseCalibrationAssistantReply(response.text || rawAccumulated);
    const nowMs = this.nowProvider();
    const assistantMsg: CalibrationMessage = {
      id: createMessageId('cal-ai', nowMs),
      role: 'assistant',
      content:
        parsed.visibleText ||
        `Welcome${baseSession.displayName ? `, ${baseSession.displayName}` : ''}. I'm your Meridian AI Coach—let's set up a calm, realistic starter workspace together. What is the main area of your life or work you'd most like to improve over the next month?`,
      topicId: parsed.nextTopic ?? 'personal_context',
      createdAt: new Date(nowMs).toISOString(),
    };

    const nextSession: CalibrationSessionState = {
      ...baseSession,
      currentTopicId: parsed.nextTopic ?? 'personal_context',
      messages: [assistantMsg],
      updatedAt: new Date(nowMs).toISOString(),
    };

    await this.repository.saveCalibrationSession(nextSession);
    return nextSession;
  }

  /**
   * Sends a user reply in the calibration conversation, streams the AI Coach's
   * adaptive single next question, and persists both turns safely to IndexedDB.
   */
  async sendUserReply(params: {
    session: CalibrationSessionState;
    userText: string;
    skippedTopic?: boolean;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState> {
    const trimmed = params.userText.trim();
    if (!trimmed) {
      throw new AIError('INVALID_INPUT', 'Please enter a short response before continuing.', false);
    }

    const nowMs = this.nowProvider();
    const currentTopic = (params.session.currentTopicId || 'personal_context') as CalibrationTopicId;

    const userMsg: CalibrationMessage = {
      id: createMessageId('cal-user', nowMs),
      role: 'user',
      content: trimmed,
      topicId: currentTopic,
      skippedTopic: Boolean(params.skippedTopic),
      createdAt: new Date(nowMs).toISOString(),
    };

    const nextSkipped = params.skippedTopic
      ? Array.from(new Set([...params.session.skippedTopics, currentTopic]))
      : [...params.session.skippedTopics];

    const nextCompleted = !params.skippedTopic
      ? Array.from(new Set([...params.session.completedTopics, currentTopic]))
      : [...params.session.completedTopics];

    const nextConfirmedFacts = !params.skippedTopic
      ? [...params.session.confirmedFacts, extractConfirmedFact(currentTopic, trimmed)]
      : [...params.session.confirmedFacts];

    const suggestedNextTopic = getNextTopicId(currentTopic, nextCompleted, nextSkipped);
    const messagesWithUser = [...params.session.messages, userMsg];

    // Persist user's answer immediately so even a mid-stream reload never loses it
    const intermediateSession: CalibrationSessionState = {
      ...params.session,
      stage: 'conversation',
      completedTopics: nextCompleted,
      skippedTopics: nextSkipped,
      confirmedFacts: nextConfirmedFacts,
      messages: messagesWithUser,
      lastError: null,
      pausedAt: null,
      updatedAt: new Date(nowMs).toISOString(),
    };
    await this.repository.saveCalibrationSession(intermediateSession);

    const userTurnsCount = messagesWithUser.filter((m) => m.role === 'user').length;
    const systemInstruction = buildCalibrationConversationPrompt({
      displayName: intermediateSession.displayName || 'Explorer',
      coachingTone: intermediateSession.coachingTone,
      currentTopicId: suggestedNextTopic,
      completedTopics: nextCompleted as CalibrationTopicId[],
      skippedTopics: nextSkipped as CalibrationTopicId[],
      confirmedFacts: nextConfirmedFacts,
      turnCount: userTurnsCount,
    });

    const chatTurns: AIChatTurn[] = messagesWithUser.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let rawAccumulated = '';
    const response = await this.aiService.streamCoachConversation({
      capabilityId: 'onboarding_calibration_chat',
      coachingTone: intermediateSession.coachingTone,
      systemInstructionFallback: systemInstruction,
      messages: chatTurns,
      signal: params.signal,
      onDelta: (chunk) => {
        rawAccumulated += chunk;
        params.onDelta?.(stripPartialMetaTag(rawAccumulated));
      },
    });

    const parsed = parseCalibrationAssistantReply(response.text || rawAccumulated);
    const mergedCompleted = parsed.completedTopics
      ? Array.from(new Set([...nextCompleted, ...parsed.completedTopics]))
      : nextCompleted;

    const resolvedTopic = parsed.nextTopic ?? suggestedNextTopic;
    const coreCovered = ['personal_context', 'goals', 'habits'].every(
      (id) => mergedCompleted.includes(id) || nextSkipped.includes(id),
    );
    const readyForReview = Boolean(
      parsed.readyForReview || (coreCovered && userTurnsCount >= 5),
    );

    const replyMs = this.nowProvider();
    const assistantMsg: CalibrationMessage = {
      id: createMessageId('cal-ai', replyMs),
      role: 'assistant',
      content: parsed.visibleText || 'Thanks — I have enough to draft your starter workspace whenever you are ready.',
      topicId: resolvedTopic,
      createdAt: new Date(replyMs).toISOString(),
    };

    const finalSession: CalibrationSessionState = {
      ...intermediateSession,
      currentTopicId: resolvedTopic,
      completedTopics: mergedCompleted,
      messages: [...messagesWithUser, assistantMsg],
      readyForReview,
      updatedAt: new Date(replyMs).toISOString(),
    };

    await this.repository.saveCalibrationSession(finalSession);
    return finalSession;
  }

  /**
   * Skips an optional topic cleanly and asks the coach to move to the next area.
   */
  async skipCurrentTopic(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState> {
    const topic = CALIBRATION_TOPICS.find((t) => t.id === params.session.currentTopicId);
    const label = topic?.label ?? 'this topic';
    return this.sendUserReply({
      session: params.session,
      userText: `Let's skip ${label} for now and move on.`,
      skippedTopic: true,
      signal: params.signal,
      onDelta: params.onDelta,
    });
  }

  /**
   * Rewinds the conversation to a previous user turn so the user can revise an answer
   * cleanly without losing earlier context.
   */
  async reviseFromUserMessage(params: {
    session: CalibrationSessionState;
    userMessageId: string;
    revisedText: string;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState> {
    const idx = params.session.messages.findIndex(
      (m) => m.id === params.userMessageId && m.role === 'user',
    );
    if (idx === -1) {
      throw new AIError('INVALID_INPUT', 'Could not locate the selected answer to revise.', false);
    }

    const keptMessages = params.session.messages.slice(0, idx);
    const targetTopic = params.session.messages[idx].topicId ?? 'personal_context';

    // Recompute completed/skipped/facts strictly from the kept messages
    const recomputedCompleted: string[] = [];
    const recomputedSkipped: string[] = [];
    const recomputedFacts: string[] = [];

    for (const m of keptMessages) {
      if (m.role !== 'user') continue;
      const tId = m.topicId ?? 'personal_context';
      if (m.skippedTopic) {
        if (!recomputedSkipped.includes(tId)) recomputedSkipped.push(tId);
      } else {
        if (!recomputedCompleted.includes(tId)) recomputedCompleted.push(tId);
        recomputedFacts.push(extractConfirmedFact(tId, m.content));
      }
    }

    const rewoundSession: CalibrationSessionState = {
      ...params.session,
      stage: 'conversation',
      currentTopicId: targetTopic,
      completedTopics: recomputedCompleted,
      skippedTopics: recomputedSkipped,
      confirmedFacts: recomputedFacts,
      messages: keptMessages,
      readyForReview: false,
      draftResultJson: null,
      lastError: null,
    };

    return this.sendUserReply({
      session: rewoundSession,
      userText: params.revisedText,
      signal: params.signal,
      onDelta: params.onDelta,
    });
  }

  /**
   * Synthesizes the conversation into a strict Zod-validated `CalibrationResult`.
   * Executes AT MOST ONE controlled correction retry if strict JSON validation fails.
   * Never writes corrupted records; preserves conversation on double failure for user retry.
   */
  async synthesizeCalibrationPlan(params: {
    session: CalibrationSessionState;
    todayKey?: string;
    signal?: AbortSignal;
  }): Promise<{ result: CalibrationResult; session: CalibrationSessionState; retriedCorrection: boolean }> {
    const todayKey = params.todayKey ?? toDateKey();
    const systemInstruction = buildCalibrationSynthesisPrompt({
      displayName: params.session.displayName || 'Explorer',
      coachingTone: params.session.coachingTone,
      todayDateKey: todayKey,
      skippedTopics: params.session.skippedTopics as CalibrationTopicId[],
    });

    const transcriptPrompt = buildTranscriptForSynthesis(params.session);

    const firstResponse = await this.aiService.generateRawJson({
      capabilityId: 'onboarding_calibration_synthesis',
      complexityOverride: 'complex',
      preferStrongestVerified: true,
      systemInstruction,
      prompt: transcriptPrompt,
      signal: params.signal,
    });

    const firstCheck = parseCalibrationJsonStrict(firstResponse.text);
    if (firstCheck.ok && firstCheck.data) {
      const updatedSession = await this.saveSession({
        ...params.session,
        stage: 'review',
        draftResultJson: JSON.stringify(firstCheck.data),
        lastError: null,
      });
      return { result: firstCheck.data, session: updatedSession, retriedCorrection: false };
    }

    // Controlled single correction request (max 1 retry)
    const correctionPrompt = [
      transcriptPrompt,
      '',
      buildCalibrationCorrectionPrompt(
        firstResponse.text,
        firstCheck.errorSummary ?? 'Invalid calibration JSON structure.',
      ),
    ].join('\n');

    const secondResponse = await this.aiService.generateRawJson({
      capabilityId: 'onboarding_calibration_synthesis',
      complexityOverride: 'complex',
      preferStrongestVerified: true,
      systemInstruction,
      prompt: correctionPrompt,
      signal: params.signal,
    });

    const secondCheck = parseCalibrationJsonStrict(secondResponse.text);
    if (secondCheck.ok && secondCheck.data) {
      const updatedSession = await this.saveSession({
        ...params.session,
        stage: 'review',
        draftResultJson: JSON.stringify(secondCheck.data),
        lastError: null,
      });
      return { result: secondCheck.data, session: updatedSession, retriedCorrection: true };
    }

    // Both attempts failed: preserve conversation & surface clear retryable error
    const errMsg = `Could not validate the generated setup plan (${secondCheck.errorSummary ?? 'malformed JSON'}). Your calibration conversation is preserved—please try generating again.`;
    await this.saveSession({
      ...params.session,
      lastError: errMsg,
    });
    throw new AIError('INVALID_RESPONSE', errMsg, true);
  }

  /**
   * Validates the (potentially user-edited) review plan with Zod and commits the
   * initial workspace atomically via `repository.applyCalibrationWorkspace`.
   *
   * Guarantees:
   * - Idempotent per `session.initializationId` (repeated clicks never create duplicates).
   * - Never overwrites existing user-created records.
   * - Marks `onboardingCompleted = true` ONLY after transaction commit succeeds.
   * - On failure, marks `initializationStatus = 'failed'` and preserves `draftResultJson` for retry.
   */
  async initializeWorkspaceFromCalibration(params: {
    session: CalibrationSessionState;
    plan: CalibrationResult;
    todayKey?: string;
  }): Promise<CalibrationApplyResult> {
    const validated = CalibrationResultSchema.safeParse(params.plan);
    if (!validated.success) {
      const details = validated.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join('.') || 'plan'}: ${i.message}`)
        .join('; ');
      throw new AIError('INVALID_INPUT', `Calibration plan contains invalid fields: ${details}`, false);
    }

    const nowIso = new Date(this.nowProvider()).toISOString();
    const inProgressSession: CalibrationSessionState = {
      ...params.session,
      stage: 'initializing',
      draftResultJson: JSON.stringify(validated.data),
      initializationStatus: 'in_progress',
      lastError: null,
      updatedAt: nowIso,
    };
    await this.repository.saveCalibrationSession(inProgressSession);

    const bundle = mapCalibrationResultToWorkspaceBundle({
      result: validated.data,
      session: inProgressSession,
      todayKey: params.todayKey ?? toDateKey(),
      nowIso,
    });

    try {
      return await this.repository.applyCalibrationWorkspace(bundle);
    } catch (err) {
      const failureMsg =
        err instanceof Error ? err.message : 'Workspace initialization transaction failed.';
      await this.repository.saveCalibrationSession({
        ...inProgressSession,
        stage: 'review',
        initializationStatus: 'failed',
        lastError: failureMsg,
        updatedAt: new Date(this.nowProvider()).toISOString(),
      });
      throw err;
    }
  }

  /**
   * Returns today's cached Daily Affirmation from the AI Coach, or generates a fresh
   * grounded affirmation via `daily_affirmation` routing (falling back gracefully to a
   * locally grounded affirmation if AI is offline or unconfigured).
   */
  async getOrGenerateDailyAffirmation(params: {
    snapshot: AppDataSnapshot;
    todayKey?: string;
    forceRefresh?: boolean;
    signal?: AbortSignal;
  }): Promise<DailyAffirmation> {
    const todayKey = params.todayKey ?? toDateKey();
    if (!params.forceRefresh) {
      const cached = await this.repository.getDailyAffirmation(todayKey);
      if (cached) return cached;
    }

    const activeGoals = params.snapshot.goals
      .filter((g) => g.status === 'active')
      .slice(0, 3)
      .map((g) => `${g.title} (${g.horizon})`);
    const activeHabits = params.snapshot.habits
      .filter((h) => !h.archived && !h.paused)
      .slice(0, 4)
      .map((h) => h.name);
    const focusAreas = (params.snapshot.profile.focusAreas ?? []).slice(0, 4);

    const contextBlock = [
      `Name: ${params.snapshot.profile.displayName}`,
      `Date: ${todayKey}`,
      `Focus areas: ${focusAreas.length > 0 ? focusAreas.join(', ') : 'General consistency'}`,
      `Active goals: ${activeGoals.length > 0 ? activeGoals.join('; ') : 'None recorded yet'}`,
      `Active habits: ${activeHabits.length > 0 ? activeHabits.join('; ') : 'None recorded yet'}`,
    ].join('\n');

    try {
      const { data, response } = await this.aiService.generateStructured({
        capabilityId: 'daily_affirmation',
        systemInstruction: buildDailyAffirmationPrompt(
          params.snapshot.preferences.coachingTone,
          contextBlock,
        ),
        prompt: params.forceRefresh
          ? 'Generate a fresh, distinct daily affirmation for today grounded in my current context.'
          : 'Generate today’s daily affirmation grounded in my current context.',
        schema: AIDailyAffirmationSchema,
        signal: params.signal,
      });

      const affirmation: DailyAffirmation = {
        date: todayKey,
        affirmation: data.affirmation,
        focusCue: data.focusCue,
        groundedIn: data.groundedIn,
        generatedAt: new Date(this.nowProvider()).toISOString(),
        model: response.model,
        source: 'ai',
      };
      await this.repository.saveDailyAffirmation(affirmation);
      return affirmation;
    } catch {
      const localFallback = pickLocalGroundedAffirmation(params.snapshot, todayKey);
      await this.repository.saveDailyAffirmation(localFallback);
      return localFallback;
    }
  }
}
