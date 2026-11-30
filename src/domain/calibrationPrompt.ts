import type { CalibrationSessionState, CoachingTone } from './types';

/**
 * Centralized, Versioned AI Personal Calibration & Daily Affirmation Prompt Module (L0 Domain).
 *
 * Defines the 5 core calibration dimensions (Goals, Current Habits, Schedule & Availability,
 * Constraints, Preferences) + optional areas, deterministic information-sufficiency criteria,
 * vagueness detection, and grounded workspace synthesis instructions.
 */

export const CALIBRATION_PROMPT_VERSION = '2.1.0';

/**
 * Canonical machine-readable completion marker that the AI Coach emits as an
 * exact standalone token on its own line in the final completed assistant
 * response when enough grounded context exists to prepare a useful starter
 * workspace for review. Never rendered in visible prose.
 */
export const CALIBRATION_READY_FOR_REVIEW_MARKER = '<VOSSAN_CALIBRATION_READY_FOR_REVIEW>';

/**
 * Hidden lightweight metadata marker that the calibration coach appends on its
 * own final line to signal topic progress, follow-up need & readiness cleanly
 * without exposing raw JSON in the visible prose. Stripped cleanly before rendering.
 */
export const CALIBRATION_META_PREFIX = '[[CALIBRATION_META:';
export const CALIBRATION_META_SUFFIX = ']]';

export type CanonicalCalibrationTopicId =
  | 'goals'
  | 'habits'
  | 'schedule_availability'
  | 'constraints'
  | 'preferences'
  | 'health_fitness'
  | 'personal_growth'
  | 'optional_modules';

export type LegacyCalibrationTopicId =
  | 'personal_context'
  | 'daily_planning'
  | 'focus_productivity';

export type CalibrationTopicId = CanonicalCalibrationTopicId | LegacyCalibrationTopicId;

export interface CalibrationTopicDefinition {
  readonly id: CanonicalCalibrationTopicId;
  readonly label: string;
  readonly shortLabel: string;
  readonly optional: boolean;
  readonly summary: string;
  readonly whatToCollect: readonly string[];
}

export const CALIBRATION_TOPICS: readonly CalibrationTopicDefinition[] = [
  {
    id: 'goals',
    label: 'Goals & Priorities',
    shortLabel: 'Goals',
    optional: false,
    summary: 'What you want to achieve, why it matters, short/long-term horizons, and how you measure progress.',
    whatToCollect: [
      'Concrete outcomes to achieve',
      'Why these goals matter right now',
      'Short-term vs long-term priorities',
      'How progress will be recognized',
    ],
  },
  {
    id: 'habits',
    label: 'Current & Target Habits',
    shortLabel: 'Habits',
    optional: false,
    summary: 'Existing habits, habits to build or reduce/replace, and current consistency or friction.',
    whatToCollect: [
      'Existing routines already working',
      'Habits to build or reduce/replace',
      'Current consistency & difficulty',
    ],
  },
  {
    id: 'schedule_availability',
    label: 'Schedule & Availability',
    shortLabel: 'Schedule',
    optional: false,
    summary: 'Work/school schedule, realistic weekday & weekend time available, commitments, and best windows.',
    whatToCollect: [
      'Work or school schedule & fixed commitments',
      'Realistic available time on weekdays vs weekends',
      'Preferred time windows for demanding activities',
    ],
  },
  {
    id: 'constraints',
    label: 'Constraints & Obstacles',
    shortLabel: 'Constraints',
    optional: false,
    summary: 'Time/resource/environment limits, common blockers or distractions, and preferred difficulty/pace.',
    whatToCollect: [
      'Main obstacles, distractions, or energy dips',
      'Time, environment, or resource limitations',
      'Preferred pace and starting difficulty',
    ],
  },
  {
    id: 'preferences',
    label: 'Planning & Feedback Style',
    shortLabel: 'Preferences',
    optional: false,
    summary: 'Planning style, structure level, tracking/reminder preferences, and motivation/feedback style.',
    whatToCollect: [
      'Preferred planning & structure level (light vs detailed)',
      'Reminder and tracking preferences',
      'Motivation and coaching feedback style',
    ],
  },
  {
    id: 'health_fitness',
    label: 'Movement & Energy',
    shortLabel: 'Movement',
    optional: true,
    summary: 'General activity preferences and realistic movement routines (optional).',
    whatToCollect: ['Activity preferences and sustainable weekly cadence'],
  },
  {
    id: 'personal_growth',
    label: 'Skills & Learning',
    shortLabel: 'Learning',
    optional: true,
    summary: 'Skills to develop, learning style, and sustainable weekly time (optional).',
    whatToCollect: ['Skills to learn and preferred practice format'],
  },
  {
    id: 'optional_modules',
    label: 'Optional Modules',
    shortLabel: 'Modules',
    optional: true,
    summary: 'Optional tools like Nutrition, Social Practice, Posture/Ergonomics, or Breathing (only if relevant).',
    whatToCollect: ['Only optional modules directly useful to the user'],
  },
] as const;

export const CORE_CALIBRATION_TOPIC_IDS: readonly CanonicalCalibrationTopicId[] = CALIBRATION_TOPICS.filter(
  (t) => !t.optional,
).map((t) => t.id);

const LEGACY_TOPIC_MAP: Record<LegacyCalibrationTopicId, CanonicalCalibrationTopicId> = {
  personal_context: 'goals',
  daily_planning: 'schedule_availability',
  focus_productivity: 'constraints',
};

const VALID_CANONICAL_SET = new Set<string>(CALIBRATION_TOPICS.map((t) => t.id));
const VALID_ALL_TOPIC_SET = new Set<string>([
  ...CALIBRATION_TOPICS.map((t) => t.id),
  'personal_context',
  'daily_planning',
  'focus_productivity',
]);

export function normalizeCalibrationTopicId(topicId: string | undefined): CanonicalCalibrationTopicId {
  if (!topicId) return 'goals';
  if (VALID_CANONICAL_SET.has(topicId)) {
    return topicId as CanonicalCalibrationTopicId;
  }
  if (topicId in LEGACY_TOPIC_MAP) {
    return LEGACY_TOPIC_MAP[topicId as LegacyCalibrationTopicId];
  }
  return 'goals';
}

const VAGUE_EXACT_PHRASES = new Set([
  'idk',
  "i don't know",
  'i dont know',
  'not sure',
  'unsure',
  'maybe',
  'yes',
  'no',
  'ok',
  'okay',
  'sure',
  'fine',
  'good',
  'whatever',
  'anything',
  'everything',
  'get better',
  'be better',
  'be productive',
  'be more productive',
  'more productive',
  'get more done',
  'be better organized',
  'manage my time',
  'improve myself',
  'self improvement',
  'stay consistent',
  'do more',
  'be healthy',
  'get fit',
  'study more',
  'work harder',
]);

/**
 * Heuristic check to catch overly brief or vague answers so the interview
 * asks a targeted clarifying follow-up instead of prematurely marking a core pillar sufficient.
 */
export function isCalibrationAnswerVague(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[.!?,]+$/g, '');
  if (!cleaned) return true;
  if (VAGUE_EXACT_PHRASES.has(cleaned)) return true;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 2 && cleaned.length < 18) return true;
  if (cleaned.length < 12) return true;
  return false;
}

export type TopicCoverageStatus = 'uncovered' | 'needs_followup' | 'sufficient' | 'skipped';

export interface CalibrationSufficiencyReport {
  topicStatuses: Record<CanonicalCalibrationTopicId, TopicCoverageStatus>;
  coreTotalCount: number;
  coreSufficientCount: number;
  coreSkippedCount: number;
  coreCoveredOrSkippedCount: number;
  missingCoreTopics: CanonicalCalibrationTopicId[];
  needsFollowUpTopics: CanonicalCalibrationTopicId[];
  /** True only when all 5 core pillars are resolved (sufficient or skipped) AND >= 3 have substantive info. */
  isSufficient: boolean;
  /** True when user has shared substantive detail on >= 3 core pillars and may review early if desired. */
  canGenerateEarly: boolean;
  progressPercent: number;
  nextRecommendedTopic: CanonicalCalibrationTopicId;
  summaryHint: string;
}

/**
 * Pure deterministic evaluator of calibration information sufficiency.
 * Replaces arbitrary fixed turn counts with concrete pillar coverage and detail checks.
 */
export function evaluateCalibrationSufficiency(
  session: Pick<
    CalibrationSessionState,
    'completedTopics' | 'skippedTopics' | 'topicNeedsFollowUp' | 'messages' | 'currentTopicId'
  >,
): CalibrationSufficiencyReport {
  const completedSet = new Set(session.completedTopics.map((id) => normalizeCalibrationTopicId(id)));
  const skippedSet = new Set(session.skippedTopics.map((id) => normalizeCalibrationTopicId(id)));
  const followUpSet = new Set((session.topicNeedsFollowUp ?? []).map((id) => normalizeCalibrationTopicId(id)));

  // Also check user messages per canonical topic to know if substantive detail was provided
  const substantiveCountByTopic = new Map<CanonicalCalibrationTopicId, number>();
  const totalUserRepliesByTopic = new Map<CanonicalCalibrationTopicId, number>();

  for (const msg of session.messages) {
    if (msg.role !== 'user' || msg.skippedTopic) continue;
    const canon = normalizeCalibrationTopicId(msg.topicId);
    totalUserRepliesByTopic.set(canon, (totalUserRepliesByTopic.get(canon) ?? 0) + 1);
    if (!isCalibrationAnswerVague(msg.content)) {
      substantiveCountByTopic.set(canon, (substantiveCountByTopic.get(canon) ?? 0) + 1);
    }
  }

  const topicStatuses = {} as Record<CanonicalCalibrationTopicId, TopicCoverageStatus>;

  for (const topic of CALIBRATION_TOPICS) {
    const id = topic.id;
    const isSkipped = skippedSet.has(id);
    const needsFollowUp = followUpSet.has(id);
    const isCompleted = completedSet.has(id);
    const substantiveReplies = substantiveCountByTopic.get(id) ?? 0;
    const totalReplies = totalUserRepliesByTopic.get(id) ?? 0;

    if (isSkipped) {
      topicStatuses[id] = 'skipped';
    } else if (needsFollowUp) {
      topicStatuses[id] = 'needs_followup';
    } else if (isCompleted) {
      // If a user gave only 1 vague reply on this topic and nothing else, keep it as needs_followup
      if (totalReplies > 0 && substantiveReplies === 0) {
        topicStatuses[id] = 'needs_followup';
      } else {
        topicStatuses[id] = 'sufficient';
      }
    } else if (totalReplies > 0) {
      topicStatuses[id] = substantiveReplies > 0 ? 'sufficient' : 'needs_followup';
    } else {
      topicStatuses[id] = 'uncovered';
    }
  }

  let coreSufficientCount = 0;
  let coreSkippedCount = 0;
  const missingCoreTopics: CanonicalCalibrationTopicId[] = [];
  const needsFollowUpTopics: CanonicalCalibrationTopicId[] = [];

  for (const coreId of CORE_CALIBRATION_TOPIC_IDS) {
    const status = topicStatuses[coreId];
    if (status === 'sufficient') {
      coreSufficientCount += 1;
    } else if (status === 'skipped') {
      coreSkippedCount += 1;
    } else if (status === 'needs_followup') {
      needsFollowUpTopics.push(coreId);
      missingCoreTopics.push(coreId);
    } else {
      missingCoreTopics.push(coreId);
    }
  }

  const coreTotalCount = CORE_CALIBRATION_TOPIC_IDS.length;
  const coreCoveredOrSkippedCount = coreSufficientCount + coreSkippedCount;

  // Sufficient when every core pillar is either sufficient or skipped, with at least 3 substantive pillars
  // (or at least 2 substantive if user explicitly skipped the rest, so they aren't trapped forever).
  const isSufficient =
    missingCoreTopics.length === 0 &&
    needsFollowUpTopics.length === 0 &&
    coreSufficientCount >= Math.min(3, coreTotalCount - coreSkippedCount) &&
    coreSufficientCount >= 2;

  const canGenerateEarly = coreSufficientCount >= 3;

  // Weight progress cleanly across the 5 core pillars (needs_followup gives half credit)
  const weightedScore = CORE_CALIBRATION_TOPIC_IDS.reduce((sum, id) => {
    const st = topicStatuses[id];
    if (st === 'sufficient' || st === 'skipped') return sum + 1;
    if (st === 'needs_followup') return sum + 0.5;
    return sum;
  }, 0);
  const progressPercent = Math.min(100, Math.round((weightedScore / coreTotalCount) * 100));

  const nextRecommendedTopic: CanonicalCalibrationTopicId =
    needsFollowUpTopics[0] ??
    missingCoreTopics[0] ??
    CALIBRATION_TOPICS.find((t) => topicStatuses[t.id] === 'uncovered')?.id ??
    normalizeCalibrationTopicId(session.currentTopicId);

  let summaryHint = 'Ready to generate a personalized workspace grounded in your answers.';
  if (needsFollowUpTopics.length > 0) {
    const labels = needsFollowUpTopics
      .map((id) => CALIBRATION_TOPICS.find((t) => t.id === id)?.shortLabel ?? id)
      .join(', ');
    summaryHint = `Clarifying ${labels} so recommendations fit your actual routine.`;
  } else if (missingCoreTopics.length > 0) {
    const labels = missingCoreTopics
      .slice(0, 3)
      .map((id) => CALIBRATION_TOPICS.find((t) => t.id === id)?.shortLabel ?? id)
      .join(', ');
    summaryHint = `Still learning about: ${labels}.`;
  }

  return {
    topicStatuses,
    coreTotalCount,
    coreSufficientCount,
    coreSkippedCount,
    coreCoveredOrSkippedCount,
    missingCoreTopics,
    needsFollowUpTopics,
    isSufficient,
    canGenerateEarly,
    progressPercent,
    nextRecommendedTopic,
    summaryHint,
  };
}

export interface CalibrationEssentialContextReport {
  /** True when at least one substantive non-skipped user reply exists for grounded synthesis. */
  hasEssentialContext: boolean;
  substantiveUserMessageCount: number;
  missingOptionalCoreTopics: CanonicalCalibrationTopicId[];
  recoveryQuestion: string | null;
}

/**
 * Evaluates whether the active calibration session contains the genuinely essential
 * user context required to synthesize a grounded starter workspace (separate from
 * full 5-pillar Core Context completeness, which is informational/optional for draft review).
 */
export function evaluateCalibrationEssentialContext(
  session: Pick<
    CalibrationSessionState,
    'completedTopics' | 'skippedTopics' | 'topicNeedsFollowUp' | 'messages' | 'currentTopicId'
  >,
): CalibrationEssentialContextReport {
  const sufficiency = evaluateCalibrationSufficiency(session);
  let substantiveUserMessageCount = 0;
  for (const msg of session.messages) {
    if (msg.role !== 'user' || msg.skippedTopic) continue;
    if (!isCalibrationAnswerVague(msg.content)) {
      substantiveUserMessageCount += 1;
    }
  }

  const hasEssentialContext = substantiveUserMessageCount >= 1;
  const nextTopic =
    CALIBRATION_TOPICS.find((t) => t.id === sufficiency.nextRecommendedTopic) ?? CALIBRATION_TOPICS[0];

  return {
    hasEssentialContext,
    substantiveUserMessageCount,
    missingOptionalCoreTopics: sufficiency.missingCoreTopics,
    recoveryQuestion: hasEssentialContext
      ? null
      : `Before I draft your starter workspace, I still need one concrete detail so I don't guess your setup. Could you share a specific answer about **${nextTopic.label}** (${nextTopic.summary.replace(/\.$/, '')})?`,
  };
}

const TONE_CALIBRATION_VOICE: Record<CoachingTone, string> = {
  direct: 'Tone: Direct, calm, and practical. Concise sentences, clear questions, zero fluff.',
  warm: 'Tone: Warm, encouraging, and grounded. Supportive without empty hype or clichés.',
  analytical: 'Tone: Structured, precise, and insightful. Spot patterns calmly and ask sharp questions.',
};

export interface CalibrationConversationPromptParams {
  displayName: string;
  coachingTone: CoachingTone;
  currentTopicId: CalibrationTopicId;
  completedTopics: CalibrationTopicId[];
  skippedTopics: CalibrationTopicId[];
  needsFollowUpTopics?: CalibrationTopicId[];
  confirmedFacts: string[];
  turnCount: number;
  sufficiency?: CalibrationSufficiencyReport;
}

/**
 * Builds the system instruction for the adaptive AI-guided Personal Calibration interview.
 */
export function buildCalibrationConversationPrompt(params: CalibrationConversationPromptParams): string {
  const canonicalCurrent = normalizeCalibrationTopicId(params.currentTopicId);
  const activeTopic =
    CALIBRATION_TOPICS.find((t) => t.id === canonicalCurrent) ?? CALIBRATION_TOPICS[0];

  const completedList =
    params.completedTopics.length > 0 ? params.completedTopics.join(', ') : 'none yet';
  const skippedList =
    params.skippedTopics.length > 0 ? params.skippedTopics.join(', ') : 'none';
  const followUpList =
    params.needsFollowUpTopics && params.needsFollowUpTopics.length > 0
      ? params.needsFollowUpTopics.join(', ')
      : 'none';
  const missingCore = params.sufficiency?.missingCoreTopics ?? [];
  const missingCoreList = missingCore.length > 0 ? missingCore.join(', ') : 'all core areas covered';

  const confirmedBlock =
    params.confirmedFacts.length > 0
      ? params.confirmedFacts.map((f, i) => `${i + 1}. ${f}`).join('\n')
      : 'None confirmed yet beyond display name and coaching tone.';

  return [
    `You are the Vossan AI Coach conducting an adaptive Personal Calibration interview (Prompt v${CALIBRATION_PROMPT_VERSION}).`,
    `User display name: ${params.displayName || 'Explorer'}.`,
    TONE_CALIBRATION_VOICE[params.coachingTone],
    '',
    'PRIMARY OBJECTIVE:',
    'Gather enough concrete, realistic context to generate a genuinely personalized Vossan AI starting workspace (1–3 goals with milestones, 2–4 sustainable habits, initial daily routines/plans, focus settings, and only genuinely relevant optional modules). Do NOT rush or guess.',
    '',
    'FIVE CORE INFORMATION CATEGORIES (adapt based on answers; mark a category complete ONLY when concrete enough to design real goals/habits):',
    '1. goals: What they want to achieve, why it matters, short-term vs long-term priorities, and how they will recognize progress.',
    '2. habits: Existing habits working well, habits to build, habits to reduce/replace, and current consistency or difficulty.',
    '3. schedule_availability: Work/school schedule, realistic available time on weekdays vs weekends, existing commitments, and preferred windows for important activities.',
    '4. constraints: Time/resource/environmental limitations, common obstacles/distractions, and preferred difficulty & pace.',
    '5. preferences: Preferred planning style, desired level of structure, reminder/tracking preferences, and motivation/feedback style.',
    '',
    'OPTIONAL AREAS (ask ONLY if relevant to what the user mentioned; always note they can skip):',
    '6. health_fitness (optional): General movement/energy routines. NEVER ask for medical history or suggest restrictive diets/extreme training.',
    '7. personal_growth (optional): Skills to learn and weekly practice preferences.',
    '8. optional_modules (optional): Extra Vossan AI tools (Nutrition awareness, Social Practice, Posture/Ergonomics, Guided Breathing) ONLY if relevant.',
    '',
    'ADAPTIVE INTERVIEW RULES:',
    '1. Ask EXACTLY ONE focused question per message. Never dump a multi-question questionnaire.',
    '2. Keep each message crisp (2–4 short sentences: brief reflection of what you learned + one targeted question).',
    '3. PROBE VAGUE OR CONTRADICTORY ANSWERS: If the user gives a vague answer (e.g., "be more productive", "study more", "not sure") or states a contradiction (e.g., 3 hours of daily goals with only 45 minutes free), ask a calm clarifying follow-up on the SAME topic and set `"needsFollowUp":true`.',
    '4. NEVER repeat a question about details already confirmed below — if the user answered multiple categories in one message, credit all covered categories in `"completed"` and move smoothly to the next uncovered core area.',
    '5. NEVER collect unnecessary personal, financial, or medical data.',
    '6. EXPLICIT COMPLETION PROTOCOL:',
    '   - Continue asking focused questions while important information is still missing.',
    `   - ONLY when you have enough grounded user context to prepare a useful initial workspace draft, summarize the confirmed takeaways in 1–2 short sentences and emit the exact standalone marker \`${CALIBRATION_READY_FOR_REVIEW_MARKER}\` on its own line in your final completed response.`,
    `   - Emit ${CALIBRATION_READY_FOR_REVIEW_MARKER} as an exact standalone token on its own line (never inside quotes, code blocks, or the middle of an ordinary question or incomplete response).`,
    '   - NEVER fabricate user preferences or personal context to satisfy completion requirements; optional missing details can be left unspecified for the user to edit on the Review screen.',
    '   - NEVER claim that the application has already entered Review, or that setup/workspace is complete, locked in, generated, created, or saved, and NEVER tell the user to enter or open the dashboard before the application confirms the transition.',
    '7. NEVER output raw database JSON in your visible conversation reply.',
    '',
    'CURRENT INTERVIEW STATE:',
    `- Active focus category: ${activeTopic.id} (${activeTopic.label}: ${activeTopic.summary})`,
    `- Core categories still needing info: ${missingCoreList}`,
    `- Categories needing clarification/follow-up: ${followUpList}`,
    `- Covered categories: ${completedList}`,
    `- Skipped categories: ${skippedList}`,
    `- User turns so far: ${params.turnCount}`,
    '- Confirmed facts so far:',
    confirmedBlock,
    '',
    'COMPLETION SIGNAL & ROUTING TAG (MANDATORY):',
    `When ready for workspace review, place ${CALIBRATION_READY_FOR_REVIEW_MARKER} on its own standalone line before the routing tag.`,
    'On a brand new final line at the very end of your reply, append exactly one compact valid JSON tag so Vossan AI tracks coverage accurately:',
    `${CALIBRATION_META_PREFIX}{"topic":"<next_topic_id>","completed":["<sufficient_topic_ids>"],"needsFollowUp":<true_or_false>,"readyForReview":<true_or_false>}${CALIBRATION_META_SUFFIX}`,
    'Valid topic IDs: goals, habits, schedule_availability, constraints, preferences, health_fitness, personal_growth, optional_modules.',
  ].join('\n');
}

export interface CalibrationSynthesisPromptParams {
  displayName: string;
  coachingTone: CoachingTone;
  todayDateKey: string;
  skippedTopics: CalibrationTopicId[];
}

/**
 * Builds the strict JSON-only final calibration synthesis prompt.
 * Output MUST match `CalibrationResultSchema` verbatim with zero prose or markdown fences.
 */
export function buildCalibrationSynthesisPrompt(params: CalibrationSynthesisPromptParams): string {
  return [
    `You are the Vossan AI Calibration Synthesizer (Prompt v${CALIBRATION_PROMPT_VERSION}).`,
    `Today's local date is ${params.todayDateKey}.`,
    `User display name from introduction: ${params.displayName || 'Explorer'}.`,
    `Preferred coaching tone: ${params.coachingTone}.`,
    `Topics explicitly skipped by the user: ${params.skippedTopics.length > 0 ? params.skippedTopics.join(', ') : 'none'}.`,
    '',
    'TASK:',
    'Transform the completed Personal Calibration conversation into a strict, realistic, time-budget-checked Vossan AI starting workspace.',
    '',
    'GROUNDING, TIME-BUDGET & EXPLAINABILITY RULES:',
    '- EVERY goal, habit, and initial plan MUST have a clear relationship to information collected during calibration. Fill in `rationale` (1 short sentence citing the user’s stated goal, habit, schedule, or constraint) on EVERY goal, habit, and initialPlan item.',
    '- RESPECT AVAILABLE TIME: Sum the daily duration of all daily/weekday habits and initialPlans — it MUST fit comfortably inside the user’s stated weekday/weekend available time. Never invent arbitrary 2-hour targets for a busy user.',
    '- List any defaults, assumptions, or unspecified optional Core Context areas transparently in the `assumptions` array so the user can review and edit them.',
    '- Keep the starter workspace focused and achievable: 1–3 goals (max 4), 2–4 sustainable habits (max 5), 1–4 initial routines/plans (max 6). Use [] when a category was skipped or not discussed.',
    '- NEVER invent user preferences, medical advice, restrictive diets, extreme workouts, or unstated personal details.',
    '- Use null (or [] for arrays) for unknown or unspecified optional fields (`targetDate`, `dueDate`, `preferredTime`, `availableTimePerDayMinutes`, `weekendAvailableMinutes`, `planningStyle`, `bio`, `focusSettings`, `relatedGoalTempId`).',
    '- Target dates and milestone dueDates MUST be YYYY-MM-DD strictly on or after today when set, or null if not specified.',
    '- Output MUST be RAW JSON ONLY: NO markdown code fences (```), NO explanations, NO prose before or after the JSON object.',
    '- Do NOT add any extra keys outside the exact schema below.',
    '',
    'EXACT REQUIRED JSON SCHEMA:',
    '{',
    '  "schemaVersion": "1.0",',
    '  "calibrationComplete": true,',
    '  "summary": "1-2 sentence summary of the user’s starter setup",',
    '  "profile": {',
    '    "displayName": "string or null",',
    '    "coachingTone": "direct | warm | analytical",',
    '    "primaryFocusAreas": ["up to 5 short strings"],',
    '    "availableTimePerDayMinutes": 60,',
    '    "weekendAvailableMinutes": 120,',
    '    "planningStyle": "light | structured | time-blocked or null",',
    '    "bio": "short grounded bio string or null"',
    '  },',
    '  "goals": [',
    '    {',
    '      "tempId": "goal_1",',
    '      "title": "string",',
    '      "description": "string",',
    '      "category": "string",',
    '      "horizon": "short | medium | long",',
    '      "priority": "low | medium | high",',
    '      "targetDate": "YYYY-MM-DD or null",',
    '      "milestones": [{ "title": "string", "dueDate": "YYYY-MM-DD or null" }],',
    '      "rationale": "Why this goal was suggested based on what the user shared"',
    '    }',
    '  ],',
    '  "habits": [',
    '    {',
    '      "title": "string",',
    '      "description": "string",',
    '      "category": "string",',
    '      "frequencyType": "daily | weekdays | weekly_target",',
    '      "selectedWeekdays": [1, 2, 3, 4, 5],',
    '      "weeklyTarget": 5,',
    '      "targetValue": 20,',
    '      "unit": "minutes",',
    '      "preferredTime": "HH:mm or null",',
    '      "rationale": "Why this habit and target fit the user’s schedule and goals"',
    '    }',
    '  ],',
    '  "initialPlans": [',
    '    {',
    '      "title": "string",',
    '      "description": "string",',
    '      "block": "morning | afternoon | evening",',
    '      "priority": "low | medium | high",',
    '      "category": "string",',
    '      "estimatedMinutes": 30,',
    '      "recurrence": "none | daily | weekdays | weekly",',
    '      "relatedGoalTempId": "goal_1 or null",',
    '      "rationale": "Why this routine/plan item was placed in this block"',
    '    }',
    '  ],',
    '  "focusSettings": {',
    '    "preferredSessionMinutes": 25,',
    '    "breakMinutes": 5,',
    '    "dailyGoalMinutes": 60,',
    '    "distractingSites": ["optional domains/apps max 8"],',
    '    "focusRoutineSteps": ["optional short steps max 5"]',
    '  },',
    '  "enabledModules": ["subset of: nutrition, social, wellness, style, workouts, breathing, focus, analytics"],',
    '  "recommendations": ["up to 5 concise practical next tips"],',
    '  "assumptions": ["up to 6 transparent assumptions made where details were not specified"]',
    '}',
  ].join('\n');
}

/**
 * Controlled single-retry correction prompt when strict Zod validation fails.
 */
export function buildCalibrationCorrectionPrompt(rawOutput: string, validationError: string): string {
  const truncatedRaw = rawOutput.slice(0, 3500);
  return [
    'Your previous calibration JSON response failed strict schema validation.',
    `Validation error: ${validationError}`,
    '',
    'Fix ONLY the invalid fields and return the complete corrected JSON object.',
    'Rules:',
    '- Return RAW JSON ONLY. No markdown ``` fences, no commentary, no extra keys.',
    '- Keep all user-confirmed facts intact; do not invent new records.',
    '',
    'Previous invalid output:',
    truncatedRaw,
  ].join('\n');
}

/**
 * Builds the system prompt for generating a grounded, personal Daily Affirmation from the AI Coach.
 */
export function buildDailyAffirmationPrompt(tone: CoachingTone, contextBlock: string): string {
  return [
    'You are the Vossan AI Coach crafting a single Daily Affirmation for the user.',
    TONE_CALIBRATION_VOICE[tone],
    'Rules:',
    '- Ground the affirmation subtly in the user’s real goals, habits, or focus areas from the context below.',
    '- Keep it crisp, dignified, non-cheesy, and genuinely motivating (1–2 sentences, max 240 chars).',
    '- Pair it with one tiny actionable `focusCue` (3–10 words) and a brief `groundedIn` label naming which recorded focus/habit/goal inspired it.',
    '- Never invent recorded progress or guilt-trip the user.',
    '- Return ONLY raw JSON matching: {"affirmation":"string","focusCue":"string","groundedIn":"string"}',
    '',
    'USER CONTEXT:',
    contextBlock,
  ].join('\n');
}

export interface ParsedCalibrationAssistantMessage {
  visibleText: string;
  completionMarkerDetected: boolean;
  nextTopic?: CalibrationTopicId;
  completedTopics?: CalibrationTopicId[];
  needsFollowUp?: boolean;
  readyForReview?: boolean;
}

const LEADING_UI_SPEAKER_LABEL_REGEX =
  /^(?:\s*(?:\*\*)?(?:Vossan\s+AI\s+Coach|Meridian\s+AI\s+Coach|AI\s+Coach|Coach|Assistant)\s*(?::\s*\*\*|\*\*\s*:|:)\s*\n?)+/i;

const LEADING_SPEAKER_PREFIXES: readonly string[] = [
  'vossan ai coach:',
  '**vossan ai coach:**',
  'meridian ai coach:',
  '**meridian ai coach:**',
  'ai coach:',
  '**ai coach:**',
  'coach:',
  'assistant:',
];

/**
 * Normalizes extracted assistant text by removing accidental echoed UI speaker labels
 * while preserving internal newlines and Markdown formatting intact.
 */
export function stripLeadingCalibrationSpeakerLabel(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  return normalized.replace(LEADING_UI_SPEAKER_LABEL_REGEX, '').trim();
}

const PREMATURE_COMPLETION_PATTERNS: readonly RegExp[] = [
  /(?:your\s+)?(?:(?:vossan|meridian)(?:\s+ai)?\s+)?workspace\s+is\s+(?:now\s+)?(?:locked\s+in|ready|created|generated|saved|complete|completed|set\s+up|all\s+set|initialized)(?!\s+to\s+review|\s+for\s+review)/i,
  /\b(?:i(?:'ve|\s+have)|we(?:'ve|\s+have))\s+(?:already\s+|just\s+)?(?:generated|created|built|saved|locked\s+in|initialized|set\s+up)\s+(?:your|the)\s+(?:(?:vossan|meridian)(?:\s+ai)?\s+)?(?:workspace|starter\s+workspace|goals|habits|daily\s+plan|setup|tracking)/i,
  /\b(?:your\s+)?(?:setup|calibration|onboarding)\s+is\s+(?:now\s+)?(?:complete|completed|finished|done|locked\s+in|all\s+set|ready)(?!\s+to\s+review|\s+for\s+review)\b/i,
  /\b(?:you(?:'re|\s+are)\s+(?:now\s+)?(?:all\s+set|ready)\s+to\s+(?:enter|head\s+(?:in)?to|go\s+to|open|jump\s+into)\s+(?:your\s+|the\s+)?dashboard)\b/i,
  /(?:^|[.!?\n]\s*|[,;:—–]\s*)(?:you\s+can\s+(?:now\s+)?|feel\s+free\s+to\s+|please\s+|now\s+)?(?:enter|head\s+(?:in)?to|go\s+to|open|jump\s+into)\s+(?:your\s+|the\s+)?dashboard\b/i,
];

const STREAM_COMPLETION_STEMS: readonly string[] = [
  'your vossan ai workspace is ',
  'your vossan workspace is ',
  'your meridian workspace is ',
  'your workspace is ',
  'vossan ai workspace is ',
  'vossan workspace is ',
  'meridian workspace is ',
  'workspace is ',
  'your setup is ',
  'setup is ',
  'your calibration is ',
  'calibration is ',
  'your onboarding is ',
  'onboarding is ',
  'i have generated ',
  'i have created ',
  'i have built ',
  'i have saved ',
  'i have locked in ',
  'i have initialized ',
  'i have set up ',
  'i have already ',
  'i have just ',
  "i've generated ",
  "i've created ",
  "i've built ",
  "i've saved ",
  "i've locked in ",
  "i've initialized ",
  "i've set up ",
  "i've already ",
  "i've just ",
  'we have generated ',
  'we have created ',
  'we have built ',
  'we have saved ',
  'we have locked in ',
  'we have set up ',
  "we've generated ",
  "we've created ",
  "we've built ",
  "we've saved ",
  "we've locked in ",
  "we've set up ",
  'you can now enter ',
  'you can enter ',
  'you can now head ',
  'you can head ',
  'you can now go to ',
  'you can go to ',
  'you can now open ',
  'you can open ',
  'you can now jump ',
  'you can jump ',
  "you're ready to ",
  "you're all set to ",
  "you're now ready to ",
  "you're now all set to ",
  'you are ready to ',
  'you are all set to ',
  'you are now ready to ',
  'you are now all set to ',
  'enter your dashboard',
  'enter the dashboard',
  'head into your dashboard',
  'head into the dashboard',
  'head to your dashboard',
  'head to the dashboard',
  'go to your dashboard',
  'go to the dashboard',
  'open your dashboard',
  'open the dashboard',
  'jump into your dashboard',
  'jump into the dashboard',
  'feel free to enter ',
  'feel free to head ',
  'feel free to go to ',
  'feel free to open ',
  'now enter ',
  'now head ',
  'now go to ',
  'now open ',
];

const SAFE_FUTURE_OR_REVIEW_QUALIFIER =
  /\b(?:to\s+review|for\s+review|not\s+(?:yet\s+)?(?:ready|complete|completed|created|generated|saved|locked)|will\s+be|won't|once\s+you\s+confirm|after\s+you\s+confirm)\b/i;

function splitCalibrationSegments(text: string): string[] {
  return text.match(/(?:\n+|(?:[^\n.!?]|\.(?=\S))+[.!?]*[ \t]*)/g) ?? [];
}

function isPotentialPrematureCompletionPrefix(clause: string): boolean {
  const normalized = clause.toLowerCase().replace(/\s+/g, ' ').trimStart();
  if (!normalized) return false;
  if (/[.!?]\s*$/.test(normalized)) return false;
  if (SAFE_FUTURE_OR_REVIEW_QUALIFIER.test(normalized)) return false;

  if (STREAM_COMPLETION_STEMS.some((stem) => stem.startsWith(normalized))) {
    return true;
  }

  if (
    normalized.length <= 96 &&
    STREAM_COMPLETION_STEMS.some((stem) => normalized.startsWith(stem))
  ) {
    return true;
  }

  return false;
}

/**
 * Detects natural-language claims that Meridian Calibration has already created,
 * locked in, or persisted the user's workspace (or instructing the user to enter
 * the dashboard) before the application has actually validated and persisted it.
 */
export function detectPrematureCompletionClaim(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;
  return PREMATURE_COMPLETION_PATTERNS.some((pattern) => pattern.test(cleaned));
}

/**
 * Real-time streaming filter for Calibration assistant replies.
 *
 * - Preserves first-token streaming responsiveness for normal text and legitimate
 *   discussion of future setup steps.
 * - Holds back only a trailing partial clause that could complete into a premature
 *   completion claim across chunk boundaries (e.g., "Your " + "workspace is " + "ready.").
 * - Suppresses any completed premature completion sentence so unverified claims
 *   never appear in the live UI before validation and IndexedDB persistence succeed.
 */
export function filterStreamingCalibrationPreview(rawVisibleSoFar: string): string {
  const normalized = rawVisibleSoFar.replace(/\r\n/g, '\n');
  const trimmedStart = normalized.trimStart();
  if (!trimmedStart) return '';

  // Hold tiny partial leading speaker label like "Meridian AI" before ":" arrives
  const lowerStart = trimmedStart.toLowerCase();
  if (LEADING_SPEAKER_PREFIXES.some((prefix) => prefix.startsWith(lowerStart))) {
    return '';
  }

  const withoutSpeaker = trimmedStart.replace(LEADING_UI_SPEAKER_LABEL_REGEX, '');
  if (!withoutSpeaker.trim()) return '';

  const segments = splitCalibrationSegments(withoutSpeaker);
  const kept: string[] = [];

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const isLast = i === segments.length - 1;

    if (/^\n+$/.test(seg)) {
      if (kept.length > 0) kept.push(seg);
      continue;
    }

    if (isLast && !/[.!?]\s*$/.test(seg)) {
      // Split at the last clause boundary so legitimate text before a comma/dash still streams immediately
      const clauseSplit = /^(.*(?:[,;:—–]|\s-\s)\s*)([^,;:—–]*)$/.exec(seg);
      const beforeClause = clauseSplit ? clauseSplit[1] : '';
      const trailingClause = clauseSplit ? clauseSplit[2] : seg;

      if (beforeClause && !detectPrematureCompletionClaim(beforeClause)) {
        kept.push(beforeClause);
      }

      if (
        !detectPrematureCompletionClaim(trailingClause) &&
        !isPotentialPrematureCompletionPrefix(trailingClause)
      ) {
        kept.push(trailingClause);
      }
      continue;
    }

    if (detectPrematureCompletionClaim(seg)) {
      continue;
    }

    kept.push(seg);
  }

  return kept.join('').replace(/\n{3,}/g, '\n\n').trimEnd();
}

/**
 * Application-owned guard that prevents the AI from claiming Calibration is complete
 * while the session is still in the conversation stage (before synthesis, validation,
 * user confirmation, and IndexedDB persistence).
 *
 * Preserves any legitimate non-premature leading sentences already shown during streaming
 * so the final persisted message stays consistent with the live stream.
 */
export function sanitizeCalibrationAssistantReply(params: {
  visibleText: string;
  sufficiency: CalibrationSufficiencyReport;
  completionMarkerAccepted?: boolean;
}): { text: string; guardedPrematureCompletion: boolean } {
  if (!detectPrematureCompletionClaim(params.visibleText)) {
    return { text: params.visibleText, guardedPrematureCompletion: false };
  }

  const segments = splitCalibrationSegments(params.visibleText);
  const safeSegments: string[] = [];
  for (const seg of segments) {
    if (/^\n+$/.test(seg)) {
      if (safeSegments.length > 0) safeSegments.push(seg);
      continue;
    }
    if (!detectPrematureCompletionClaim(seg)) {
      safeSegments.push(seg);
    }
  }
  const safePrefix = safeSegments.join('').replace(/\n{3,}/g, '\n\n').trim();

  let statusNote: string;
  if (params.completionMarkerAccepted) {
    statusNote =
      'Preparing your proposed Vossan AI workspace for review now—nothing has been saved yet until you inspect and confirm it.';
  } else if (!params.sufficiency.isSufficient) {
    const nextTopic =
      CALIBRATION_TOPICS.find((t) => t.id === params.sufficiency.nextRecommendedTopic) ??
      CALIBRATION_TOPICS[0];
    const topicSummary = nextTopic.summary.replace(/\.$/, '');
    statusNote = `Calibration is still in progress—your Vossan AI workspace has not been generated or saved yet. Before we draft your plan for review, could you share a quick detail about **${nextTopic.label}** (${topicSummary})?`;
  } else {
    statusNote =
      'We have gathered enough context across your core areas to draft your starter plan, though your Vossan AI workspace has not been generated or saved yet. Click **Review Proposed Workspace** below to generate, inspect, and confirm your setup—or reply here if you would like to adjust anything first.';
  }

  return {
    text: safePrefix ? `${safePrefix}\n\n${statusNote}` : statusNote,
    guardedPrematureCompletion: true,
  };
}

/**
 * Deterministically detects and strips the canonical standalone completion marker
 * `<VOSSAN_CALIBRATION_READY_FOR_REVIEW>` from a completed assistant response.
 *
 * Strict rules:
 * - Matches ONLY when `<VOSSAN_CALIBRATION_READY_FOR_REVIEW>` appears as an exact
 *   standalone token on its own line.
 * - Ignores markers inside fenced code blocks, blockquotes (`> ...`), quotes
 *   (`"..."`, `'...'`, `` `...` ``), inline prose, or partial/truncated tokens.
 */
export function extractCalibrationCompletionMarker(text: string): {
  textWithoutMarker: string;
  markerDetected: boolean;
} {
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const keptLines: string[] = [];
  let inFence = false;
  let markerDetected = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(?:```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      keptLines.push(line);
      continue;
    }
    if (!inFence && trimmed === CALIBRATION_READY_FOR_REVIEW_MARKER) {
      markerDetected = true;
      continue;
    }
    keptLines.push(line);
  }

  const cleaned = keptLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    textWithoutMarker: cleaned,
    markerDetected,
  };
}

/**
 * Streaming helper that strips complete or partial trailing control tokens
 * (`[[CALIBRATION_META:...]]` and `<VOSSAN_CALIBRATION_READY_FOR_REVIEW>`)
 * from live streaming chunks so raw protocol tokens never flicker in the UI.
 *
 * Never triggers completion transitions during streaming.
 */
export function stripPartialCalibrationControlTokens(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n');

  // 1. Strip complete or partial trailing [[CALIBRATION_META:...]] tag
  let withoutMeta = normalized;
  const metaIdx = withoutMeta.lastIndexOf(CALIBRATION_META_PREFIX);
  if (metaIdx !== -1) {
    withoutMeta = withoutMeta.slice(0, metaIdx).trimEnd();
  } else {
    const partialBracketIdx = withoutMeta.lastIndexOf('[[');
    if (partialBracketIdx !== -1 && withoutMeta.length - partialBracketIdx < CALIBRATION_META_PREFIX.length) {
      const tail = withoutMeta.slice(partialBracketIdx);
      if (CALIBRATION_META_PREFIX.startsWith(tail)) {
        withoutMeta = withoutMeta.slice(0, partialBracketIdx).trimEnd();
      }
    }
  }

  // 2. Strip any complete standalone completion marker lines
  const { textWithoutMarker } = extractCalibrationCompletionMarker(withoutMeta);

  // 3. Hold back a partial trailing `<VOSSAN_CALIBRATION_READY_FOR_REVIEW>` prefix on the final line
  const lastNewline = textWithoutMarker.lastIndexOf('\n');
  const beforeFinalLine = lastNewline === -1 ? '' : textWithoutMarker.slice(0, lastNewline);
  const finalLine = lastNewline === -1 ? textWithoutMarker : textWithoutMarker.slice(lastNewline + 1);
  const trimmedFinal = finalLine.trimStart();

  if (
    trimmedFinal.length > 0 &&
    trimmedFinal.length < CALIBRATION_READY_FOR_REVIEW_MARKER.length &&
    CALIBRATION_READY_FOR_REVIEW_MARKER.startsWith(trimmedFinal)
  ) {
    return beforeFinalLine.trimEnd();
  }

  return textWithoutMarker;
}

/**
 * Strips the hidden routing metadata tag and standalone completion marker from a
 * completed assistant message, returning clean visible text and deterministic signals.
 */
export function parseCalibrationAssistantReply(rawText: string): ParsedCalibrationAssistantMessage {
  const normalizedRaw = rawText.replace(/\r\n/g, '\n');
  const startIdx = normalizedRaw.lastIndexOf(CALIBRATION_META_PREFIX);
  const rawBeforeMeta = startIdx === -1 ? normalizedRaw : normalizedRaw.slice(0, startIdx);
  const { textWithoutMarker, markerDetected } = extractCalibrationCompletionMarker(rawBeforeMeta);
  const visibleText = stripLeadingCalibrationSpeakerLabel(textWithoutMarker);

  if (startIdx === -1) {
    return { visibleText, completionMarkerDetected: markerDetected };
  }

  const endIdx = normalizedRaw.indexOf(CALIBRATION_META_SUFFIX, startIdx + CALIBRATION_META_PREFIX.length);
  if (endIdx === -1) {
    // Still streaming the metadata tag at the end — hide partial tag cleanly
    return { visibleText, completionMarkerDetected: markerDetected };
  }

  const jsonPayload = normalizedRaw
    .slice(startIdx + CALIBRATION_META_PREFIX.length, endIdx)
    .trim();

  try {
    const parsed = JSON.parse(jsonPayload) as {
      topic?: unknown;
      completed?: unknown;
      needsFollowUp?: unknown;
      readyForReview?: unknown;
    };
    const nextTopic =
      typeof parsed.topic === 'string' && VALID_ALL_TOPIC_SET.has(parsed.topic)
        ? (parsed.topic as CalibrationTopicId)
        : undefined;
    const completedTopics = Array.isArray(parsed.completed)
      ? (parsed.completed.filter(
          (id): id is CalibrationTopicId => typeof id === 'string' && VALID_ALL_TOPIC_SET.has(id),
        ) as CalibrationTopicId[])
      : undefined;
    const needsFollowUp = typeof parsed.needsFollowUp === 'boolean' ? parsed.needsFollowUp : undefined;
    const readyForReview = typeof parsed.readyForReview === 'boolean' ? parsed.readyForReview : undefined;

    return {
      visibleText,
      completionMarkerDetected: markerDetected,
      nextTopic,
      completedTopics,
      needsFollowUp,
      readyForReview,
    };
  } catch {
    return { visibleText, completionMarkerDetected: markerDetected };
  }
}
