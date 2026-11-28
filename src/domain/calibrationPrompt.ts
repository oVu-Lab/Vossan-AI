import type { CoachingTone } from './types';

/**
 * Centralized, Versioned AI Personal Calibration & Daily Affirmation Prompt Module (L0 Domain).
 *
 * Kept strictly outside UI components so prompts can be audited, versioned,
 * tested, and evolved independently of presentation surfaces.
 */

export const CALIBRATION_PROMPT_VERSION = '1.0.0';

/**
 * Hidden lightweight metadata marker that the calibration coach may append on its
 * own final line to signal topic progress & readiness cleanly without exposing raw JSON
 * in the visible prose. Stripped cleanly before rendering to the user.
 */
export const CALIBRATION_META_PREFIX = '[[CALIBRATION_META:';
export const CALIBRATION_META_SUFFIX = ']]';

export type CalibrationTopicId =
  | 'personal_context'
  | 'goals'
  | 'habits'
  | 'daily_planning'
  | 'health_fitness'
  | 'focus_productivity'
  | 'personal_growth'
  | 'optional_modules';

export interface CalibrationTopicDefinition {
  readonly id: CalibrationTopicId;
  readonly label: string;
  readonly shortLabel: string;
  readonly optional: boolean;
  readonly summary: string;
}

export const CALIBRATION_TOPICS: readonly CalibrationTopicDefinition[] = [
  {
    id: 'personal_context',
    label: 'Personal Context',
    shortLabel: 'Context',
    optional: false,
    summary: 'Current priorities, main constraints, and realistic daily time available.',
  },
  {
    id: 'goals',
    label: 'Goals & Milestones',
    shortLabel: 'Goals',
    optional: false,
    summary: 'Short-term and longer-term outcomes that genuinely matter right now.',
  },
  {
    id: 'habits',
    label: 'Habits & Routines',
    shortLabel: 'Habits',
    optional: false,
    summary: 'Habits to build or reduce, frequency, and natural routine anchors.',
  },
  {
    id: 'daily_planning',
    label: 'Daily Rhythm',
    shortLabel: 'Planning',
    optional: false,
    summary: 'Typical schedule, commitments, and best productive windows.',
  },
  {
    id: 'focus_productivity',
    label: 'Focus & Attention',
    shortLabel: 'Focus',
    optional: false,
    summary: 'Preferred focus session length, distractions, and attention boundaries.',
  },
  {
    id: 'health_fitness',
    label: 'Movement & Energy',
    shortLabel: 'Movement',
    optional: true,
    summary: 'General activity preferences and realistic movement routines (optional).',
  },
  {
    id: 'personal_growth',
    label: 'Skills & Growth',
    shortLabel: 'Growth',
    optional: true,
    summary: 'Skills to learn, learning style, and sustainable weekly time (optional).',
  },
  {
    id: 'optional_modules',
    label: 'Optional Modules',
    shortLabel: 'Modules',
    optional: true,
    summary: 'Optional tools like Nutrition, Social Practice, Posture/Ergonomics, or Style (only if relevant).',
  },
] as const;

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
  confirmedFacts: string[];
  turnCount: number;
}

/**
 * Builds the system instruction for the interactive AI-guided Personal Calibration conversation.
 */
export function buildCalibrationConversationPrompt(params: CalibrationConversationPromptParams): string {
  const activeTopic =
    CALIBRATION_TOPICS.find((t) => t.id === params.currentTopicId) ?? CALIBRATION_TOPICS[0];

  const completedList =
    params.completedTopics.length > 0 ? params.completedTopics.join(', ') : 'none yet';
  const skippedList =
    params.skippedTopics.length > 0 ? params.skippedTopics.join(', ') : 'none';
  const confirmedBlock =
    params.confirmedFacts.length > 0
      ? params.confirmedFacts.map((f, i) => `${i + 1}. ${f}`).join('\n')
      : 'None confirmed yet beyond display name and coaching tone.';

  return [
    `You are the Meridian AI Coach conducting a Personal Calibration session (Prompt v${CALIBRATION_PROMPT_VERSION}).`,
    `User display name: ${params.displayName || 'Explorer'}.`,
    TONE_CALIBRATION_VOICE[params.coachingTone],
    '',
    'PRIMARY OBJECTIVE:',
    'Guide a calm, practical personal setup conversation so Meridian can initialize a focused, realistic starter workspace (profile, 1–3 meaningful goals with milestones, 2–4 sustainable habits, a few starter daily plans, focus settings, and only genuinely relevant optional modules).',
    '',
    'COVERAGE AREAS (adapt based on what the user shares; skip optional areas when irrelevant):',
    '1. personal_context: What they want to improve, current priorities, constraints, available time.',
    '2. goals: Short-term or longer-term goals, desired outcomes, why they matter, realistic milestones.',
    '3. habits: Habits to establish or reduce, current routines, preferred frequency/time.',
    '4. daily_planning: Typical daily schedule, work/school commitments, productive windows, planning style.',
    '5. focus_productivity: Common distractions, preferred focus block length, focus routines.',
    '6. health_fitness (optional): General movement/activity preferences and realistic routines. NEVER ask for medical details, NEVER suggest restrictive diets or extreme workout regimens.',
    '7. personal_growth (optional): Skills they want to learn and realistic weekly commitment.',
    '8. optional_modules (optional): Mention additional Meridian modules (Nutrition awareness, Social Practice, Posture & Ergonomics, Style Feedback, Guided Breathing) ONLY if relevant to what they said — never push all modules.',
    '',
    'STRICT CONVERSATION RULES:',
    '1. Ask EXACTLY ONE primary question per message. Never stack multiple unrelated questions or dump a questionnaire.',
    '2. Keep each message concise (2–4 short sentences max: 1 brief acknowledgment reflecting what they confirmed + 1 clear, easy-to-answer question).',
    '3. Adapt your next question directly from the user’s previous answer. Use a quick follow-up ONLY when an answer is too vague to build a concrete habit/goal.',
    '4. NEVER repeat questions about information already confirmed below.',
    '5. Distinguish confirmed facts from assumptions — never invent user preferences, schedules, or goals.',
    '6. Remind the user lightly when asking an optional topic that they can skip it.',
    '7. Prioritize a small, meaningful starter workspace rather than an overwhelming list.',
    '8. Once you have enough concrete context across core areas (typically 5–8 user turns, or earlier if the user gave rich answers), summarize briefly in 2 sentences and tell the user they can review and build their workspace now (or refine anything first).',
    '9. NEVER output raw JSON or database commands in the conversation.',
    '',
    'SESSION TELEMETRY:',
    `- Current topic focus: ${activeTopic.id} (${activeTopic.label}: ${activeTopic.summary})`,
    `- Completed topics: ${completedList}`,
    `- Skipped topics: ${skippedList}`,
    `- User turns so far: ${params.turnCount}`,
    '- Confirmed user statements so far:',
    confirmedBlock,
    '',
    'END-OF-MESSAGE ROUTING TAG (MANDATORY):',
    `On a brand new final line at the very end of your reply, append exactly one compact tag using valid JSON so Meridian can update the progress bar cleanly:`,
    `${CALIBRATION_META_PREFIX}{"topic":"<next_topic_id>","completed":["<topic_ids_covered>"],"readyForReview":<true_or_false>}${CALIBRATION_META_SUFFIX}`,
    'Valid topic IDs: personal_context, goals, habits, daily_planning, focus_productivity, health_fitness, personal_growth, optional_modules.',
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
    `You are the Meridian Calibration Synthesizer (Prompt v${CALIBRATION_PROMPT_VERSION}).`,
    `Today's local date is ${params.todayDateKey}.`,
    `User display name from introduction: ${params.displayName || 'Explorer'}.`,
    `Preferred coaching tone: ${params.coachingTone}.`,
    `Topics explicitly skipped by the user: ${params.skippedTopics.length > 0 ? params.skippedTopics.join(', ') : 'none'}.`,
    '',
    'TASK:',
    'Transform the completed Personal Calibration conversation into a strict, minimal, realistic initial Meridian workspace configuration.',
    '',
    'GROUNDING & SAFETY RULES:',
    '- Include ONLY goals, habits, plans, focus preferences, and optional modules grounded in what the user actually confirmed in the conversation.',
    '- NEVER invent goals, medical guidance, restrictive diets, extreme workout plans, or schedules the user did not express.',
    '- Keep the starter set calm and manageable: 1–3 goals (max 4), 1–4 habits (max 5), 1–4 initial daily plans (max 6). Use empty arrays [] when a category was skipped or not discussed.',
    '- Use null for unknown optional fields (such as targetDate, dueDate, preferredTime, availableTimePerDayMinutes, bio, focusSettings, relatedGoalTempId).',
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
    '      "milestones": [{ "title": "string", "dueDate": "YYYY-MM-DD or null" }]',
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
    '      "targetValue": 15,',
    '      "unit": "minutes",',
    '      "preferredTime": "HH:mm or null"',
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
    '      "relatedGoalTempId": "goal_1 or null"',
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
    '  "recommendations": ["up to 5 concise practical next tips"]',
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
    'You are the Meridian AI Coach crafting a single Daily Affirmation for the user.',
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
  nextTopic?: CalibrationTopicId;
  completedTopics?: CalibrationTopicId[];
  readyForReview?: boolean;
}

const VALID_TOPIC_SET = new Set<string>(CALIBRATION_TOPICS.map((t) => t.id));

/**
 * Strips the hidden routing metadata tag from an assistant message and extracts
 * safe validated progress hints.
 */
export function parseCalibrationAssistantReply(rawText: string): ParsedCalibrationAssistantMessage {
  const startIdx = rawText.lastIndexOf(CALIBRATION_META_PREFIX);
  if (startIdx === -1) {
    return { visibleText: rawText.trim() };
  }

  const endIdx = rawText.indexOf(CALIBRATION_META_SUFFIX, startIdx + CALIBRATION_META_PREFIX.length);
  const visibleText = rawText.slice(0, startIdx).trim();

  if (endIdx === -1) {
    // Still streaming the metadata tag at the end — hide partial tag cleanly
    return { visibleText };
  }

  const jsonPayload = rawText
    .slice(startIdx + CALIBRATION_META_PREFIX.length, endIdx)
    .trim();

  try {
    const parsed = JSON.parse(jsonPayload) as {
      topic?: unknown;
      completed?: unknown;
      readyForReview?: unknown;
    };
    const nextTopic =
      typeof parsed.topic === 'string' && VALID_TOPIC_SET.has(parsed.topic)
        ? (parsed.topic as CalibrationTopicId)
        : undefined;
    const completedTopics = Array.isArray(parsed.completed)
      ? (parsed.completed.filter(
          (id): id is CalibrationTopicId => typeof id === 'string' && VALID_TOPIC_SET.has(id),
        ) as CalibrationTopicId[])
      : undefined;
    const readyForReview = typeof parsed.readyForReview === 'boolean' ? parsed.readyForReview : undefined;

    return {
      visibleText,
      nextTopic,
      completedTopics,
      readyForReview,
    };
  } catch {
    return { visibleText };
  }
}
