import { AIError, type AIChatTurn } from '../domain/aiContracts';
import {
  buildCalibrationConversationPrompt,
  buildCalibrationCorrectionPrompt,
  buildCalibrationSynthesisPrompt,
  buildDailyAffirmationPrompt,
  CALIBRATION_PROMPT_VERSION,
  CALIBRATION_TOPICS,
  evaluateCalibrationEssentialContext,
  evaluateCalibrationSufficiency,
  filterStreamingCalibrationPreview,
  isCalibrationAnswerVague,
  normalizeCalibrationTopicId,
  parseCalibrationAssistantReply,
  sanitizeCalibrationAssistantReply,
  stripPartialCalibrationControlTokens,
  type CalibrationTopicId,
} from '../domain/calibrationPrompt';
import {
  AIDailyAffirmationSchema,
  CalibrationResultSchema,
  parseCalibrationJsonStrict,
  type CalibrationResult,
} from '../domain/calibrationSchemas';
import { toDateKey } from '../domain/dates';
import {
  buildGoalRecord,
  buildHabitRecord,
  buildMilestoneRecord,
  buildTaskRecord,
} from '../domain/workspaceBuilders';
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
    topicNeedsFollowUp: [],
    confirmedFacts: [],
    messages: [],
    readyForReview: false,
    pendingReviewTransition: false,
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
  needsFollowUp: readonly string[] = [],
): CalibrationTopicId {
  if (needsFollowUp.length > 0) {
    return normalizeCalibrationTopicId(needsFollowUp[0]);
  }
  const doneSet = new Set([...completed, ...skipped].map((id) => normalizeCalibrationTopicId(id)));
  const nextUnvisited = CALIBRATION_TOPICS.find((t) => !doneSet.has(t.id));
  if (nextUnvisited) return nextUnvisited.id;
  const canonCurrent = normalizeCalibrationTopicId(currentTopicId);
  const currentIdx = CALIBRATION_TOPICS.findIndex((t) => t.id === canonCurrent);
  if (currentIdx >= 0 && currentIdx + 1 < CALIBRATION_TOPICS.length) {
    return CALIBRATION_TOPICS[currentIdx + 1].id;
  }
  return CALIBRATION_TOPICS[CALIBRATION_TOPICS.length - 1].id;
}

// Control-token streaming stripping (meta tags + completion marker) is handled
// deterministically in L0 Domain via `stripPartialCalibrationControlTokens`.

function extractConfirmedFact(topicId: string, userText: string): string {
  const canon = normalizeCalibrationTopicId(topicId);
  const topic = CALIBRATION_TOPICS.find((t) => t.id === canon);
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

    goals.push(
      buildGoalRecord({
        id: goalId,
        title: g.title,
        description: g.description,
        category: g.category,
        horizon: g.horizon,
        priority: g.priority,
        targetDate: g.targetDate,
        notes: g.rationale
          ? `Calibration rationale: ${g.rationale}`
          : 'Initialized during AI Personal Calibration.',
        todayKey,
        nowIso,
      }),
    );

    g.milestones.forEach((m, mIdx) => {
      milestones.push(
        buildMilestoneRecord({
          id: `ms-${initId}-${idx + 1}-${mIdx + 1}`,
          goalId,
          title: m.title,
          dueDate: m.dueDate,
          order: mIdx,
          completed: false,
        }),
      );
    });
  });

  const habits: Habit[] = validated.habits.map((h, idx) =>
    buildHabitRecord({
      id: `hab-${initId}-${idx + 1}`,
      title: h.title,
      description: h.description,
      category: h.category,
      frequencyType: h.frequencyType,
      selectedWeekdays: h.selectedWeekdays,
      weeklyTarget: h.weeklyTarget,
      targetValue: h.targetValue,
      unit: h.unit,
      preferredTime: h.preferredTime,
      notes: h.rationale
        ? `Calibration rationale: ${h.rationale}`
        : 'Initialized during AI Personal Calibration.',
      styleIndex: idx,
      todayKey,
      nowIso,
    }),
  );

  const blockOrderCounts: Record<'morning' | 'afternoon' | 'evening', number> = {
    morning: 0,
    afternoon: 0,
    evening: 0,
  };

  const tasks: Task[] = validated.initialPlans.map((p, idx) => {
    const order = blockOrderCounts[p.block];
    blockOrderCounts[p.block] += 1;
    const mappedGoalId = p.relatedGoalTempId ? goalIdByTempId.get(p.relatedGoalTempId) : undefined;
    const taskNotes = p.rationale ? `${p.description}\nWhy: ${p.rationale}` : p.description;
    return buildTaskRecord({
      id: `task-${initId}-${idx + 1}`,
      title: p.title,
      notes: taskNotes,
      date: todayKey,
      block: p.block,
      priority: p.priority,
      category: p.category,
      estimatedMinutes: p.estimatedMinutes,
      recurrence: p.recurrence,
      goalId: mappedGoalId,
      order,
      nowIso,
    });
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
  private readonly inFlightSynthesisByInitId = new Map<
    string,
    Promise<{ result: CalibrationResult; session: CalibrationSessionState; retriedCorrection: boolean }>
  >();
  private readonly inFlightInitByInitId = new Map<string, Promise<CalibrationApplyResult>>();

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
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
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

    const openingSufficiency = evaluateCalibrationSufficiency(baseSession);
    const systemInstruction = buildCalibrationConversationPrompt({
      displayName: baseSession.displayName || 'Explorer',
      coachingTone: baseSession.coachingTone,
      currentTopicId: 'goals',
      completedTopics: [],
      skippedTopics: baseSession.skippedTopics as CalibrationTopicId[],
      needsFollowUpTopics: [],
      confirmedFacts: [],
      turnCount: 0,
      sufficiency: openingSufficiency,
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
      onPhaseChange: (phase) => {
        if (phase === 'switching_model') {
          params.onSwitchingModel?.({});
        }
      },
      onResetStream: (info) => {
        rawAccumulated = '';
        params.onDelta?.('');
        params.onSwitchingModel?.(info);
      },
      onDelta: (chunk) => {
        rawAccumulated += chunk;
        params.onDelta?.(
          filterStreamingCalibrationPreview(stripPartialCalibrationControlTokens(rawAccumulated)),
        );
      },
    });

    const parsed = parseCalibrationAssistantReply(response.text || rawAccumulated);
    if (!parsed.visibleText.trim()) {
      throw new AIError(
        'INVALID_RESPONSE',
        'The AI Coach returned an empty opening response. Please try again.',
        true,
      );
    }

    const guardedOpening = sanitizeCalibrationAssistantReply({
      visibleText: parsed.visibleText,
      sufficiency: openingSufficiency,
    });

    const nowMs = this.nowProvider();
    const openingTopic = parsed.nextTopic ?? 'goals';
    const assistantMsg: CalibrationMessage = {
      id: createMessageId('cal-ai', nowMs),
      role: 'assistant',
      content: guardedOpening.text,
      topicId: openingTopic,
      createdAt: new Date(nowMs).toISOString(),
    };

    const nextSession: CalibrationSessionState = {
      ...baseSession,
      currentTopicId: openingTopic,
      messages: [assistantMsg],
      lastError: null,
      updatedAt: new Date(nowMs).toISOString(),
    };

    await this.repository.saveCalibrationSession(nextSession);
    return nextSession;
  }

  private async streamNextCoachTurn(params: {
    session: CalibrationSessionState;
    suggestedNextTopic: CalibrationTopicId;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState> {
    const messagesWithUser = params.session.messages;
    const userTurnsCount = messagesWithUser.filter((m) => m.role === 'user').length;
    const preSufficiency = evaluateCalibrationSufficiency(params.session);
    const systemInstruction = buildCalibrationConversationPrompt({
      displayName: params.session.displayName || 'Explorer',
      coachingTone: params.session.coachingTone,
      currentTopicId: params.suggestedNextTopic,
      completedTopics: params.session.completedTopics as CalibrationTopicId[],
      skippedTopics: params.session.skippedTopics as CalibrationTopicId[],
      needsFollowUpTopics: (params.session.topicNeedsFollowUp ?? []) as CalibrationTopicId[],
      confirmedFacts: params.session.confirmedFacts,
      turnCount: userTurnsCount,
      sufficiency: preSufficiency,
    });

    const chatTurns: AIChatTurn[] = messagesWithUser.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let rawAccumulated = '';
    const response = await this.aiService.streamCoachConversation({
      capabilityId: 'onboarding_calibration_chat',
      coachingTone: params.session.coachingTone,
      systemInstructionFallback: systemInstruction,
      messages: chatTurns,
      signal: params.signal,
      onPhaseChange: (phase) => {
        if (phase === 'switching_model') {
          params.onSwitchingModel?.({});
        }
      },
      onResetStream: (info) => {
        rawAccumulated = '';
        params.onDelta?.('');
        params.onSwitchingModel?.(info);
      },
      onDelta: (chunk) => {
        rawAccumulated += chunk;
        params.onDelta?.(
          filterStreamingCalibrationPreview(stripPartialCalibrationControlTokens(rawAccumulated)),
        );
      },
    });

    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Calibration response was interrupted before completion.', false, undefined, {
        errorOrigin: 'client',
      });
    }

    // Verify the completed response still belongs to the active calibration session
    const persistedBeforeCommit = await this.repository.getCalibrationSession();
    const belongsToActiveSession =
      params.session.stage === 'conversation' &&
      params.session.initializationStatus !== 'completed' &&
      (!persistedBeforeCommit ||
        (persistedBeforeCommit.initializationId === params.session.initializationId &&
          persistedBeforeCommit.stage === 'conversation' &&
          persistedBeforeCommit.initializationStatus !== 'completed'));

    const parsed = parseCalibrationAssistantReply(response.text || rawAccumulated);
    if (!parsed.visibleText.trim()) {
      throw new AIError(
        'INVALID_RESPONSE',
        'The AI Coach returned an empty response. Your answer is saved—please retry.',
        true,
      );
    }

    const aiCompletedNormalized = (parsed.completedTopics ?? []).map((id) =>
      normalizeCalibrationTopicId(id),
    );
    let mergedCompleted = Array.from(
      new Set([...params.session.completedTopics, ...aiCompletedNormalized]),
    );
    let mergedFollowUps = [...(params.session.topicNeedsFollowUp ?? [])];

    const resolvedTopic = parsed.nextTopic ?? params.suggestedNextTopic;
    const resolvedCanon = normalizeCalibrationTopicId(resolvedTopic);

    if (parsed.needsFollowUp === true) {
      // Keep topic in needsFollowUp and do not mark it completed yet
      mergedCompleted = mergedCompleted.filter((id) => normalizeCalibrationTopicId(id) !== resolvedCanon);
      if (!mergedFollowUps.some((id) => normalizeCalibrationTopicId(id) === resolvedCanon)) {
        mergedFollowUps.push(resolvedCanon);
      }
    } else if (parsed.needsFollowUp === false) {
      // AI confirmed clarification is satisfied; clear follow-up flag for topics AI marked completed
      const doneCanon = new Set(aiCompletedNormalized);
      mergedFollowUps = mergedFollowUps.filter((id) => !doneCanon.has(normalizeCalibrationTopicId(id)));
    }

    const candidateSessionForEval: CalibrationSessionState = {
      ...params.session,
      currentTopicId: resolvedTopic,
      completedTopics: mergedCompleted,
      topicNeedsFollowUp: mergedFollowUps,
      messages: messagesWithUser,
    };

    const postSufficiency = evaluateCalibrationSufficiency(candidateSessionForEval);
    const essentialContext = evaluateCalibrationEssentialContext(candidateSessionForEval);

    // Application owns Calibration readiness & completion:
    // - Natural-language claims NEVER trigger Review.
    // - Explicit standalone `<VOSSAN_CALIBRATION_READY_FOR_REVIEW>` in a completed assistant
    //   response for the active session triggers Review once essential synthesis context exists,
    //   even if optional Core Context fields remain unspecified.
    const completionMarkerAccepted =
      belongsToActiveSession &&
      parsed.completionMarkerDetected &&
      essentialContext.hasEssentialContext;
    const missingEssentialOnMarker =
      belongsToActiveSession &&
      parsed.completionMarkerDetected &&
      !essentialContext.hasEssentialContext;

    const readyForReview = Boolean(postSufficiency.isSufficient || completionMarkerAccepted);
    const guardedReply = sanitizeCalibrationAssistantReply({
      visibleText: parsed.visibleText,
      sufficiency: postSufficiency,
      completionMarkerAccepted,
    });

    let finalAssistantText = guardedReply.text;
    if (missingEssentialOnMarker && essentialContext.recoveryQuestion) {
      finalAssistantText = essentialContext.recoveryQuestion;
    }

    const effectiveTopic =
      (guardedReply.guardedPrematureCompletion && !postSufficiency.isSufficient && !completionMarkerAccepted) ||
      missingEssentialOnMarker
        ? postSufficiency.nextRecommendedTopic
        : resolvedTopic;

    const replyMs = this.nowProvider();
    const assistantMsg: CalibrationMessage = {
      id: createMessageId('cal-ai', replyMs),
      role: 'assistant',
      content: finalAssistantText,
      topicId: effectiveTopic,
      createdAt: new Date(replyMs).toISOString(),
    };

    const finalSession: CalibrationSessionState = {
      ...params.session,
      stage: 'conversation',
      currentTopicId: effectiveTopic,
      completedTopics: mergedCompleted,
      topicNeedsFollowUp: mergedFollowUps,
      messages: [...messagesWithUser, assistantMsg],
      readyForReview,
      pendingReviewTransition: completionMarkerAccepted,
      lastError: null,
      pausedAt: null,
      updatedAt: new Date(replyMs).toISOString(),
    };

    if (belongsToActiveSession) {
      await this.repository.saveCalibrationSession(finalSession);
    }
    return finalSession;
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
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState> {
    const trimmed = params.userText.trim();
    if (!trimmed) {
      throw new AIError('INVALID_INPUT', 'Please enter a short response before continuing.', false);
    }

    const nowMs = this.nowProvider();
    const currentTopic = (params.session.currentTopicId || 'goals') as CalibrationTopicId;
    const currentCanon = normalizeCalibrationTopicId(currentTopic);
    const vagueReply = !params.skippedTopic && isCalibrationAnswerVague(trimmed);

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

    const existingFollowUps = [...(params.session.topicNeedsFollowUp ?? [])];
    let nextFollowUps = existingFollowUps;
    let nextCompleted = [...params.session.completedTopics];

    if (params.skippedTopic) {
      nextFollowUps = existingFollowUps.filter((id) => normalizeCalibrationTopicId(id) !== currentCanon);
    } else if (vagueReply) {
      // Do not mark vague answers as completed — keep topic open for clarifying follow-up
      if (!existingFollowUps.some((id) => normalizeCalibrationTopicId(id) === currentCanon)) {
        nextFollowUps = [...existingFollowUps, currentCanon];
      }
      nextCompleted = nextCompleted.filter((id) => normalizeCalibrationTopicId(id) !== currentCanon);
    } else {
      nextFollowUps = existingFollowUps.filter((id) => normalizeCalibrationTopicId(id) !== currentCanon);
      if (!nextCompleted.some((id) => normalizeCalibrationTopicId(id) === currentCanon)) {
        nextCompleted.push(currentCanon);
      }
    }

    const nextConfirmedFacts = !params.skippedTopic
      ? [...params.session.confirmedFacts, extractConfirmedFact(currentTopic, trimmed)]
      : [...params.session.confirmedFacts];

    const suggestedNextTopic = vagueReply
      ? currentCanon
      : getNextTopicId(currentCanon, nextCompleted, nextSkipped, nextFollowUps);
    const messagesWithUser = [...params.session.messages, userMsg];

    // Persist user's answer immediately so even a mid-stream failure, cancellation, or reload never loses it
    const intermediateSession: CalibrationSessionState = {
      ...params.session,
      stage: 'conversation',
      completedTopics: nextCompleted,
      skippedTopics: nextSkipped,
      topicNeedsFollowUp: nextFollowUps,
      confirmedFacts: nextConfirmedFacts,
      messages: messagesWithUser,
      lastError: null,
      pausedAt: null,
      updatedAt: new Date(nowMs).toISOString(),
    };
    await this.repository.saveCalibrationSession(intermediateSession);

    return this.streamNextCoachTurn({
      session: intermediateSession,
      suggestedNextTopic,
      signal: params.signal,
      onDelta: params.onDelta,
      onSwitchingModel: params.onSwitchingModel,
    });
  }

  /**
   * Idempotently retries the pending AI Coach reply after a failed, timed-out,
   * or cancelled request WITHOUT duplicating previously committed user messages,
   * confirmed facts, or topic progress.
   */
  async retryPendingCoachReply(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState> {
    const persisted = await this.repository.getCalibrationSession();
    const effectiveSession =
      persisted && persisted.messages.length >= params.session.messages.length
        ? persisted
        : params.session;

    if (effectiveSession.messages.length === 0) {
      return this.startConversation({
        session: effectiveSession,
        signal: params.signal,
        onDelta: params.onDelta,
        onSwitchingModel: params.onSwitchingModel,
      });
    }

    const lastMessage = effectiveSession.messages[effectiveSession.messages.length - 1];
    if (lastMessage.role === 'assistant') {
      // Coach reply is already committed; do not duplicate or re-send.
      return effectiveSession;
    }

    const lastTopic = (lastMessage.topicId || effectiveSession.currentTopicId || 'goals') as CalibrationTopicId;
    const suggestedNextTopic = getNextTopicId(
      lastTopic,
      effectiveSession.completedTopics,
      effectiveSession.skippedTopics,
      effectiveSession.topicNeedsFollowUp ?? [],
    );

    const cleanSession: CalibrationSessionState = {
      ...effectiveSession,
      stage: 'conversation',
      lastError: null,
      pausedAt: null,
    };

    return this.streamNextCoachTurn({
      session: cleanSession,
      suggestedNextTopic,
      signal: params.signal,
      onDelta: params.onDelta,
      onSwitchingModel: params.onSwitchingModel,
    });
  }

  /**
   * Skips a topic cleanly and asks the coach to move to the next area.
   */
  async skipCurrentTopic(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState> {
    const canon = normalizeCalibrationTopicId(params.session.currentTopicId);
    const topic = CALIBRATION_TOPICS.find((t) => t.id === canon);
    const label = topic?.label ?? 'this topic';
    return this.sendUserReply({
      session: params.session,
      userText: `Let's skip ${label} for now and move on.`,
      skippedTopic: true,
      signal: params.signal,
      onDelta: params.onDelta,
      onSwitchingModel: params.onSwitchingModel,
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
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState> {
    const idx = params.session.messages.findIndex(
      (m) => m.id === params.userMessageId && m.role === 'user',
    );
    if (idx === -1) {
      throw new AIError('INVALID_INPUT', 'Could not locate the selected answer to revise.', false);
    }

    const keptMessages = params.session.messages.slice(0, idx);
    const targetTopic = params.session.messages[idx].topicId ?? 'goals';

    // Recompute completed/skipped/follow-ups/facts strictly from the kept messages
    const recomputedCompleted: string[] = [];
    const recomputedSkipped: string[] = [];
    const recomputedFollowUps: string[] = [];
    const recomputedFacts: string[] = [];

    for (const m of keptMessages) {
      if (m.role !== 'user') continue;
      const tId = normalizeCalibrationTopicId(m.topicId);
      if (m.skippedTopic) {
        if (!recomputedSkipped.includes(tId)) recomputedSkipped.push(tId);
      } else {
        if (isCalibrationAnswerVague(m.content)) {
          if (!recomputedFollowUps.includes(tId)) recomputedFollowUps.push(tId);
        } else {
          if (!recomputedCompleted.includes(tId)) recomputedCompleted.push(tId);
        }
        recomputedFacts.push(extractConfirmedFact(tId, m.content));
      }
    }

    const rewoundSession: CalibrationSessionState = {
      ...params.session,
      stage: 'conversation',
      currentTopicId: targetTopic,
      completedTopics: recomputedCompleted,
      skippedTopics: recomputedSkipped,
      topicNeedsFollowUp: recomputedFollowUps,
      confirmedFacts: recomputedFacts,
      messages: keptMessages,
      readyForReview: false,
      pendingReviewTransition: false,
      draftResultJson: null,
      lastError: null,
    };

    return this.sendUserReply({
      session: rewoundSession,
      userText: params.revisedText,
      signal: params.signal,
      onDelta: params.onDelta,
      onSwitchingModel: params.onSwitchingModel,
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
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<{ result: CalibrationResult; session: CalibrationSessionState; retriedCorrection: boolean }> {
    const initId = params.session.initializationId;
    const existing = this.inFlightSynthesisByInitId.get(initId);
    if (existing && !params.signal?.aborted) {
      return existing;
    }

    const runPromise = this.runCalibrationPlanSynthesis(params);
    this.inFlightSynthesisByInitId.set(initId, runPromise);
    try {
      return await runPromise;
    } finally {
      if (this.inFlightSynthesisByInitId.get(initId) === runPromise) {
        this.inFlightSynthesisByInitId.delete(initId);
      }
    }
  }

  /**
   * Application-owned state transition executed after a completed assistant response
   * emitted `<VOSSAN_CALIBRATION_READY_FOR_REVIEW>` (including recovery after page refresh).
   *
   * - Verifies the session is active and has `pendingReviewTransition === true`.
   * - Deduplicates concurrent synthesis requests via `synthesizeCalibrationPlan`.
   * - Returns idempotently if Review draft already exists or workspace is already initialized.
   * - Transitions to `stage: 'review'` ONLY after strict Zod validation succeeds.
   */
  async completePendingReviewTransition(params: {
    session: CalibrationSessionState;
    todayKey?: string;
    signal?: AbortSignal;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<{
    transitioned: boolean;
    session: CalibrationSessionState;
    result?: CalibrationResult;
    retriedCorrection?: boolean;
  }> {
    const persisted = await this.repository.getCalibrationSession();
    if (persisted && persisted.initializationId !== params.session.initializationId) {
      return { transitioned: false, session: persisted };
    }

    const effectiveSession =
      persisted && persisted.initializationId === params.session.initializationId
        ? persisted
        : params.session;

    if (effectiveSession.stage === 'complete' || effectiveSession.initializationStatus === 'completed') {
      return { transitioned: false, session: effectiveSession };
    }

    if (effectiveSession.stage === 'review' && effectiveSession.draftResultJson) {
      const parsedDraft = parseCalibrationJsonStrict(effectiveSession.draftResultJson);
      if (parsedDraft.ok && parsedDraft.data) {
        return {
          transitioned: true,
          session: effectiveSession,
          result: parsedDraft.data,
          retriedCorrection: false,
        };
      }
    }

    if (!effectiveSession.pendingReviewTransition) {
      return { transitioned: false, session: effectiveSession };
    }

    const synthesized = await this.synthesizeCalibrationPlan({
      session: effectiveSession,
      todayKey: params.todayKey,
      signal: params.signal,
      onSwitchingModel: params.onSwitchingModel,
    });

    return {
      transitioned: true,
      session: synthesized.session,
      result: synthesized.result,
      retriedCorrection: synthesized.retriedCorrection,
    };
  }

  private async runCalibrationPlanSynthesis(params: {
    session: CalibrationSessionState;
    todayKey?: string;
    signal?: AbortSignal;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<{ result: CalibrationResult; session: CalibrationSessionState; retriedCorrection: boolean }> {
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Plan generation cancelled.', false, undefined, {
        errorOrigin: 'client',
      });
    }

    const hasUserContext = params.session.messages.some((m) => m.role === 'user' && m.content.trim().length > 0);
    if (!hasUserContext) {
      throw new AIError(
        'INVALID_INPUT',
        'Share at least one answer in calibration before generating your workspace plan.',
        false,
      );
    }

    const todayKey = params.todayKey ?? toDateKey();
    const systemInstruction = buildCalibrationSynthesisPrompt({
      displayName: params.session.displayName || 'Explorer',
      coachingTone: params.session.coachingTone,
      todayDateKey: todayKey,
      skippedTopics: params.session.skippedTopics as CalibrationTopicId[],
    });

    const transcriptPrompt = buildTranscriptForSynthesis(params.session);

    let firstResponse;
    try {
      firstResponse = await this.aiService.generateRawJson({
        capabilityId: 'onboarding_calibration_synthesis',
        complexityOverride: 'complex',
        preferStrongestVerified: true,
        systemInstruction,
        prompt: transcriptPrompt,
        signal: params.signal,
        onPhaseChange: (phase) => {
          if (phase === 'switching_model') {
            params.onSwitchingModel?.({});
          }
        },
        onFallbackSwitch: (info) => {
          params.onSwitchingModel?.({ failedModel: info.failedModel, reason: info.reason });
        },
      });
    } catch (err) {
      if (!(err instanceof AIError && err.code === 'CANCELLED') && !params.signal?.aborted) {
        const msg = err instanceof Error ? err.message : 'Unable to generate your workspace plan.';
        await this.saveSession({
          ...params.session,
          pendingReviewTransition: false,
          lastError: msg,
        });
      }
      throw err;
    }

    const firstCheck = parseCalibrationJsonStrict(firstResponse.text);
    if (firstCheck.ok && firstCheck.data) {
      const updatedSession = await this.saveSession({
        ...params.session,
        stage: 'review',
        pendingReviewTransition: false,
        draftResultJson: JSON.stringify(firstCheck.data),
        lastError: null,
      });
      return { result: firstCheck.data, session: updatedSession, retriedCorrection: false };
    }

    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Plan generation cancelled.', false, undefined, {
        errorOrigin: 'client',
      });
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

    let secondResponse;
    try {
      secondResponse = await this.aiService.generateRawJson({
        capabilityId: 'onboarding_calibration_synthesis',
        complexityOverride: 'complex',
        preferStrongestVerified: true,
        systemInstruction,
        prompt: correctionPrompt,
        signal: params.signal,
        onPhaseChange: (phase) => {
          if (phase === 'switching_model') {
            params.onSwitchingModel?.({});
          }
        },
        onFallbackSwitch: (info) => {
          params.onSwitchingModel?.({ failedModel: info.failedModel, reason: info.reason });
        },
      });
    } catch (err) {
      if (!(err instanceof AIError && err.code === 'CANCELLED') && !params.signal?.aborted) {
        const msg = err instanceof Error ? err.message : 'Unable to validate your workspace plan.';
        await this.saveSession({
          ...params.session,
          pendingReviewTransition: false,
          lastError: msg,
        });
      }
      throw err;
    }

    const secondCheck = parseCalibrationJsonStrict(secondResponse.text);
    if (secondCheck.ok && secondCheck.data) {
      const updatedSession = await this.saveSession({
        ...params.session,
        stage: 'review',
        pendingReviewTransition: false,
        draftResultJson: JSON.stringify(secondCheck.data),
        lastError: null,
      });
      return { result: secondCheck.data, session: updatedSession, retriedCorrection: true };
    }

    // Both attempts failed: preserve conversation & surface clear retryable error (never enter Review)
    const errMsg = `Could not validate the generated setup plan (${secondCheck.errorSummary ?? 'malformed JSON'}). Your calibration conversation is preserved—please try generating again.`;
    await this.saveSession({
      ...params.session,
      stage: 'conversation',
      pendingReviewTransition: false,
      lastError: errMsg,
    });
    throw new AIError('INVALID_RESPONSE', errMsg, true);
  }

  /**
   * Validates the (potentially user-edited) review plan with Zod and commits the
   * initial workspace atomically via `repository.applyCalibrationWorkspace`.
   *
   * Guarantees:
   * - Idempotent per `session.initializationId` (repeated or concurrent clicks never create duplicates).
   * - Never overwrites existing user-created records.
   * - Marks `onboardingCompleted = true` and `stage = 'complete'` ONLY after transaction commit succeeds.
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

    const initId = params.session.initializationId;
    const existingInFlight = this.inFlightInitByInitId.get(initId);
    if (existingInFlight) {
      return existingInFlight;
    }

    const runInit = (async (): Promise<CalibrationApplyResult> => {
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
    })();

    this.inFlightInitByInitId.set(initId, runInit);
    try {
      return await runInit;
    } finally {
      if (this.inFlightInitByInitId.get(initId) === runInit) {
        this.inFlightInitByInitId.delete(initId);
      }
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

    // Avoid firing doomed /api/ai/generate requests when no AI provider is configured yet
    try {
      const cfg = await this.aiService.getConfig();
      const isConfigured =
        cfg.provider === 'gemini' ? cfg.gemini.configured : cfg.custom.configured;
      if (!isConfigured) {
        const localFallback = pickLocalGroundedAffirmation(params.snapshot, todayKey);
        await this.repository.saveDailyAffirmation(localFallback);
        return localFallback;
      }
    } catch {
      // If config lookup fails or is unmocked in unit tests, proceed to generateStructured and let its fallback handle errors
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
