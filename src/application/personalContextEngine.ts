import { APP_CONFIG } from '../config/appConfig';
import { computeAnalyticsRange, getPresetRange } from '../domain/analytics';
import { estimateInputTokens } from '../domain/aiRouting';
import { CALIBRATION_PROMPT_VERSION } from '../domain/calibrationPrompt';
import { CalibrationResultSchema, type CalibrationResult } from '../domain/calibrationSchemas';
import { addDays, getDateKeyInTimezone, getDefaultTimezone, resolveTimezone } from '../domain/dates';
import { buildDeterministicAIXpContext, formatAIXpContextLines } from '../domain/aiXpContext';
import { calculateGoalProgress } from '../domain/goals';
import { calculateHabitStats } from '../domain/habits';
import { computeXPProgressionSummary } from '../domain/xpLedger';
import type { AIChatTurn } from '../domain/aiContracts';
import type { CoachContextSummary, PriorityLevel } from '../domain/types';
import type {
  AppDataSnapshot,
  CalibrationContextReference,
  MeridianRepository,
  PersonalContextBudgetConfig,
  PersonalContextCategory,
  PersonalContextRequest,
  PersonalContextSelectionResult,
} from './ports';

export type {
  CalibrationContextReference,
  PersonalContextBudgetConfig,
  PersonalContextCategory,
  PersonalContextRequest,
  PersonalContextSelectionResult,
} from './ports';

/**
 * Centralized Local-First Personal Context Engine (L1 Application).
 *
 * Retrieves relevant records from Meridian's local IndexedDB database via `MeridianRepository`,
 * selects only categories relevant to the user's message, reuses Calibration answers with
 * explicit epistemic provenance ([CONFIRMED], [ACCEPTED_AI_RECOMMENDATION], [INFERRED], [UNKNOWN]),
 * summarizes older history, estimates token usage via `estimateInputTokens`, and enforces
 * configurable token budgets.
 *
 * Zero React, Dexie, Express, or @google/genai imports.
 */

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

interface CategoryPatterns {
  category: PersonalContextCategory;
  keywords: RegExp;
  basePriority: number;
}

const CATEGORY_SIGNAL_RULES: readonly CategoryPatterns[] = [
  {
    category: 'goals',
    keywords: /\b(goal|goals|milestone|milestones|objective|target|deadline|roadmap|achieve|horizon)\b/i,
    basePriority: 82,
  },
  {
    category: 'habits',
    keywords: /\b(habit|habits|routine|routines|streak|streaks|daily|weekday|archive|consistency|reminder|cadence)\b/i,
    basePriority: 82,
  },
  {
    category: 'plans',
    keywords: /\b(plan|plans|planner|task|tasks|todo|schedule|reschedule|today|tomorrow|week|weekly|morning|afternoon|evening|calendar|block|priority|complete|finish)\b/i,
    basePriority: 84,
  },
  {
    category: 'focus',
    keywords: /\b(focus|deep work|pomodoro|timer|distract|distraction|break|session|concentration|boundary)\b/i,
    basePriority: 70,
  },
  {
    category: 'workouts',
    keywords: /\b(workout|workouts|exercise|walk|walking|run|running|gym|strength|mobility|stretch|movement|cardio|fitness|recovery)\b/i,
    basePriority: 64,
  },
  {
    category: 'nutrition',
    keywords: /\b(meal|meals|food|eat|eating|nutrition|breakfast|lunch|dinner|snack|protein|diet|hydrat)\b/i,
    basePriority: 62,
  },
  {
    category: 'reflections',
    keywords: /\b(reflect|reflection|reflections|journal|energy|mood|stress|overwhelm|tired|burnout|gratitude|win|feeling)\b/i,
    basePriority: 66,
  },
  {
    category: 'experience',
    keywords: /\b(xp|experience|level|levels|pending|committed|settled|settlement|day close|standing|milestone|milestones|streak|streaks|achievement|achievements|daily feedback|feedback|check-?in|progress)\b/i,
    basePriority: 80,
  },
  {
    category: 'challenges_achievements',
    keywords: /\b(challenge|challenges|achievement|achievements|badge|badges|xp|level|shield|reward)\b/i,
    basePriority: 58,
  },
  {
    category: 'analytics',
    keywords: /\b(analytics|progress|trend|trends|report|stats|statistics|review|summary|rate|pattern|patterns|month|last week|30 days)\b/i,
    basePriority: 74,
  },
  {
    category: 'coach_history',
    keywords: /\b(earlier|previous|before|last time|remember|we talked|conversation|thread|history)\b/i,
    basePriority: 55,
  },
];

const MUTATION_INTENT_REGEX =
  /\b(add|create|new|make|set up|setup|update|edit|change|modify|rename|delete|remove|archive|restore|reschedule|move|shift|complete|mark|check off|finish|adjust|increase|decrease|turn into)\b/i;

const BROAD_OVERVIEW_REGEX =
  /\b(overview|check-?in|how am i doing|what should i|next step|priorit|catch up|status|day|week|help me|plan|coach)\b/i;

function estimateTextTokens(text: string): number {
  return estimateInputTokens({ prompt: text });
}

function parseCalibrationDraft(rawJson: string | null | undefined): CalibrationResult | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson);
    const checked = CalibrationResultSchema.safeParse(parsed);
    return checked.success ? checked.data : null;
  } catch {
    return null;
  }
}

interface CandidateSection {
  category: PersonalContextCategory;
  score: number;
  required: boolean;
  fullText: string;
  compactText: string;
  recordCount: number;
}

export class PersonalContextEngine {
  constructor(private readonly repository: MeridianRepository) {}

  /**
   * Identifies relevant categories, retrieves targeted local records from IndexedDB,
   * summarizes older history, estimates tokens, and enforces token budgets.
   */
  async buildContext(request: PersonalContextRequest): Promise<PersonalContextSelectionResult> {
    const snapshot = request.snapshot ?? (await this.repository.loadAll());
    return this.selectContextFromSnapshot(snapshot, request);
  }

  selectContextFromSnapshot(
    snapshot: AppDataSnapshot,
    request: Omit<PersonalContextRequest, 'snapshot'>,
  ): PersonalContextSelectionResult {
    const configuredTz = resolveTimezone(snapshot.preferences.timeZone ?? getDefaultTimezone());
    const today = request.todayKey ?? getDateKeyInTimezone(new Date(), configuredTz);
    const tokenBudget = Math.max(
      120,
      request.budget?.maxContextTokens ?? APP_CONFIG.ai.contextEngine.defaultMaxContextTokens,
    );
    const charBudget = Math.max(
      400,
      request.budget?.maxContextChars ?? APP_CONFIG.ai.maxContextChars,
    );
    const maxPriorConversations =
      request.budget?.maxPriorConversations ?? APP_CONFIG.ai.contextEngine.maxPriorConversations;

    const signalText = [
      request.userMessage,
      ...(request.recentTurns?.slice(-2).map((t) => t.content) ?? []),
    ].join('\n');

    const hasMutationIntent = MUTATION_INTENT_REGEX.test(request.userMessage);
    const hasBroadOverviewIntent = BROAD_OVERVIEW_REGEX.test(request.userMessage);

    // Parse calibration data once for provenance & reuse
    const calSession = snapshot.calibrationSession ?? null;
    const calDraft = parseCalibrationDraft(calSession?.draftResultJson);
    const calibrationReference: CalibrationContextReference = {
      available: Boolean(
        calSession &&
          (calSession.confirmedFacts.length > 0 ||
            calSession.skippedTopics.length > 0 ||
            calDraft !== null),
      ),
      promptVersion: calSession?.promptVersion ?? (calDraft ? CALIBRATION_PROMPT_VERSION : undefined),
      schemaVersion: calDraft?.schemaVersion,
      confirmedFactCount: calSession?.confirmedFacts.length ?? 0,
      acceptedRecommendationsCount: calDraft
        ? calDraft.goals.length + calDraft.habits.length + calDraft.initialPlans.length
        : 0,
      skippedTopics: calSession?.skippedTopics ? [...calSession.skippedTopics] : [],
    };

    // Score category relevance for this user message
    const categoryScores = new Map<PersonalContextCategory, number>();
    categoryScores.set('profile_preferences', 100);
    if (calibrationReference.available) {
      categoryScores.set('calibration', 96);
    }

    let matchedSpecificCategories = 0;
    for (const rule of CATEGORY_SIGNAL_RULES) {
      const directMatch = rule.keywords.test(request.userMessage);
      const recentMatch = !directMatch && rule.keywords.test(signalText);
      if (directMatch) {
        matchedSpecificCategories += 1;
        categoryScores.set(rule.category, rule.basePriority + (hasMutationIntent ? 12 : 6));
      } else if (recentMatch) {
        categoryScores.set(rule.category, rule.basePriority - 8);
      }
    }

    // Incorporate Decision 1 context plan signals cleanly without overriding user privacy
    const decisionPlan = request.decisionContextPlan;
    if (decisionPlan) {
      if (decisionPlan.includeGoalsAndHabits) {
        categoryScores.set('goals', Math.max(categoryScores.get('goals') ?? 0, 76));
        categoryScores.set('habits', Math.max(categoryScores.get('habits') ?? 0, 76));
      }
      if (decisionPlan.includeMeridianRecords) {
        categoryScores.set('plans', Math.max(categoryScores.get('plans') ?? 0, 75));
        categoryScores.set('reflections', Math.max(categoryScores.get('reflections') ?? 0, 56));
        categoryScores.set('focus', Math.max(categoryScores.get('focus') ?? 0, 54));
      }
      if (decisionPlan.includeAdditionalRetrieval) {
        categoryScores.set('analytics', Math.max(categoryScores.get('analytics') ?? 0, 78));
        categoryScores.set('coach_history', Math.max(categoryScores.get('coach_history') ?? 0, 52));
      }
    }

    // If broad overview or no narrow category matched (and Decision 1 didn't say simple greeting with zero context),
    // include the primary workspace core (goals, habits, plans) so the coach understands the workspace.
    const decisionExplicitlyMinimal =
      decisionPlan !== undefined &&
      !decisionPlan.includeGoalsAndHabits &&
      !decisionPlan.includeMeridianRecords &&
      !decisionPlan.includeAdditionalRetrieval &&
      matchedSpecificCategories === 0 &&
      !hasMutationIntent;

    if (!decisionExplicitlyMinimal && (hasBroadOverviewIntent || matchedSpecificCategories === 0)) {
      categoryScores.set('goals', Math.max(categoryScores.get('goals') ?? 0, 74));
      categoryScores.set('habits', Math.max(categoryScores.get('habits') ?? 0, 74));
      categoryScores.set('plans', Math.max(categoryScores.get('plans') ?? 0, 75));
      categoryScores.set('experience', Math.max(categoryScores.get('experience') ?? 0, 76));
      if (hasBroadOverviewIntent) {
        categoryScores.set('focus', Math.max(categoryScores.get('focus') ?? 0, 58));
        categoryScores.set('analytics', Math.max(categoryScores.get('analytics') ?? 0, 60));
      }
    }

    // Build deterministic XP context once from authoritative ledger data
    const xpContext = buildDeterministicAIXpContext({
      ledger: snapshot.xpLedger,
      daySessions: snapshot.daySessions,
      habits: snapshot.habits,
      habitLogs: snapshot.habitLogs,
      userAchievements: snapshot.userAchievements,
      activeDayId: today,
      timeZone: snapshot.preferences.timeZone,
      fallbackProfileXp: snapshot.profile.xp,
    });

    // Build candidate sections respecting user privacy toggles strictly
    const candidates: CandidateSection[] = [];
    const privacyBlocked: PersonalContextCategory[] = [];
    const privacy = snapshot.preferences.aiPrivacy;

    // 1. Profile & Confirmed Preferences (Always included)
    candidates.push(this.buildProfileSection(snapshot, today, calDraft));

    // 2. Calibration Reuse & Epistemic Boundaries (Always included when present)
    if (calibrationReference.available && calSession) {
      candidates.push(this.buildCalibrationSection(calSession, calDraft));
    }

    // 2b. Authoritative Experience (XP) Context (Included when relevant or in daily feedback/overview)
    if (categoryScores.has('experience')) {
      const formattedXp = formatAIXpContextLines(xpContext);
      candidates.push({
        category: 'experience',
        score: categoryScores.get('experience')!,
        required: false,
        fullText: formattedXp.fullText,
        compactText: formattedXp.compactText,
        recordCount: xpContext.recentRewardActivity.length,
      });
    }

    // 3. Goals & Milestones
    if (categoryScores.has('goals')) {
      if (!privacy.includeGoals) {
        privacyBlocked.push('goals');
      } else {
        const sec = this.buildGoalsSection(snapshot, today, categoryScores.get('goals')!);
        if (sec) candidates.push(sec);
      }
    }

    // 4. Habits & Completion History
    if (categoryScores.has('habits')) {
      if (!privacy.includeHabits) {
        privacyBlocked.push('habits');
      } else {
        const sec = this.buildHabitsSection(snapshot, today, categoryScores.get('habits')!);
        if (sec) candidates.push(sec);
      }
    }

    // 5. Daily & Weekly Plans
    if (categoryScores.has('plans')) {
      if (!privacy.includeTasks) {
        privacyBlocked.push('plans');
      } else {
        const sec = this.buildPlansSection(snapshot, today, categoryScores.get('plans')!);
        if (sec) candidates.push(sec);
      }
    }

    // 6. Focus Settings & Sessions
    if (categoryScores.has('focus')) {
      const sec = this.buildFocusSection(snapshot, today, categoryScores.get('focus')!);
      if (sec) candidates.push(sec);
    }

    // 7. Workout Records
    if (categoryScores.has('workouts')) {
      if (!privacy.includeWorkouts) {
        privacyBlocked.push('workouts');
      } else {
        const sec = this.buildWorkoutsSection(snapshot, categoryScores.get('workouts')!);
        if (sec) candidates.push(sec);
      }
    }

    // 8. Nutrition Records
    if (categoryScores.has('nutrition')) {
      if (!privacy.includeNutrition) {
        privacyBlocked.push('nutrition');
      } else {
        const sec = this.buildNutritionSection(snapshot, categoryScores.get('nutrition')!);
        if (sec) candidates.push(sec);
      }
    }

    // 9. Reflections
    if (categoryScores.has('reflections')) {
      if (!privacy.includeReflections) {
        privacyBlocked.push('reflections');
      } else {
        const sec = this.buildReflectionsSection(snapshot, categoryScores.get('reflections')!);
        if (sec) candidates.push(sec);
      }
    }

    // 10. Challenges & Achievements
    if (categoryScores.has('challenges_achievements')) {
      const sec = this.buildChallengesSection(snapshot, categoryScores.get('challenges_achievements')!);
      if (sec) candidates.push(sec);
    }

    // 11. Progress Analytics (explicitly labeled [INFERRED])
    if (categoryScores.has('analytics')) {
      const sec = this.buildAnalyticsSection(snapshot, today, categoryScores.get('analytics')!);
      if (sec) candidates.push(sec);
    }

    // 12. Prior AI Coach Conversations
    if (categoryScores.has('coach_history')) {
      const sec = this.buildCoachHistorySection(
        snapshot,
        request.conversationId,
        maxPriorConversations,
        categoryScores.get('coach_history')!,
      );
      if (sec) candidates.push(sec);
    }

    // Sort by required first, then descending relevance score
    candidates.sort((a, b) => {
      if (a.required !== b.required) return a.required ? -1 : 1;
      return b.score - a.score;
    });

    const selectedBlocks: string[] = [];
    const selectedCategories: PersonalContextCategory[] = [];
    const omittedCategories: PersonalContextCategory[] = [...privacyBlocked];
    const summarizedCategories: PersonalContextCategory[] = [];
    const recordCounts: Partial<Record<PersonalContextCategory, number>> = {};

    for (const sec of candidates) {
      const fullCandidate = [...selectedBlocks, sec.fullText].join('\n\n');
      if (
        estimateTextTokens(fullCandidate) <= tokenBudget &&
        fullCandidate.length <= charBudget
      ) {
        selectedBlocks.push(sec.fullText);
        selectedCategories.push(sec.category);
        recordCounts[sec.category] = sec.recordCount;
        continue;
      }

      const compactCandidate = [...selectedBlocks, sec.compactText].join('\n\n');
      if (
        estimateTextTokens(compactCandidate) <= tokenBudget &&
        compactCandidate.length <= charBudget
      ) {
        selectedBlocks.push(sec.compactText);
        selectedCategories.push(sec.category);
        summarizedCategories.push(sec.category);
        recordCounts[sec.category] = sec.recordCount;
        continue;
      }

      if (sec.required && selectedBlocks.length === 0) {
        // Always retain a trimmed core header even under ultra-tight token budgets
        const maxAllowedChars = Math.max(120, Math.floor((tokenBudget - 55) * 3.2));
        selectedBlocks.push(sec.compactText.slice(0, maxAllowedChars));
        selectedCategories.push(sec.category);
        summarizedCategories.push(sec.category);
        recordCounts[sec.category] = sec.recordCount;
      } else {
        omittedCategories.push(sec.category);
      }
    }

    let contextBlock = selectedBlocks.join('\n\n');
    let estimatedTokens = estimateTextTokens(contextBlock);

    // Final hard guardrail so tokenBudget and charBudget are never exceeded
    if (estimatedTokens > tokenBudget || contextBlock.length > charBudget) {
      const targetChars = Math.min(
        charBudget,
        Math.max(120, Math.floor(Math.max(20, tokenBudget - 56) * 3.2)),
      );
      contextBlock = `${contextBlock.slice(0, Math.max(80, targetChars - 36))}\n[Context trimmed to token budget]`;
      estimatedTokens = estimateTextTokens(contextBlock);
    }

    const summary: CoachContextSummary = {
      selectedCategories: [...selectedCategories],
      omittedCategories: [...omittedCategories],
      summarizedCategories: [...summarizedCategories],
      estimatedTokens,
      tokenBudget,
      calibrationReused: calibrationReference.available,
      calibrationPromptVersion: calibrationReference.promptVersion,
    };

    return {
      contextBlock,
      selectedCategories,
      omittedCategories,
      summarizedCategories,
      estimatedTokens,
      tokenBudget,
      calibrationReference,
      recordCounts,
      xpContext,
      summary,
    };
  }

  private buildProfileSection(
    snapshot: AppDataSnapshot,
    today: string,
    calDraft: CalibrationResult | null,
  ): CandidateSection {
    const xpSummary = computeXPProgressionSummary({
      ledger: snapshot.xpLedger,
      daySessions: snapshot.daySessions,
      activeDayId: today,
      timeZone: snapshot.preferences.timeZone,
      fallbackProfileXp: snapshot.profile.xp,
    });
    const levelInfo = xpSummary.permanentLevel;
    const enabledModules = snapshot.preferences.enabledModules ?? [];
    const privacy = snapshot.preferences.aiPrivacy;
    const unknownAreas: string[] = [];
    if (!privacy.includeNutrition) unknownAreas.push('nutrition (disabled in privacy settings)');
    if (!privacy.includeWorkouts) unknownAreas.push('workouts (disabled in privacy settings)');
    if (!privacy.includeReflections) unknownAreas.push('reflections (disabled in privacy settings)');
    if (calDraft?.profile.availableTimePerDayMinutes == null) {
      unknownAreas.push('daily available minutes (not specified)');
    }

    const fullLines = [
      '## Profile & Preferences',
      `- [CONFIRMED] Local Date: ${today}`,
      `- [CONFIRMED] Display Name: ${snapshot.profile.displayName || 'Explorer'}`,
      `- [CONFIRMED] Coaching Tone: ${snapshot.preferences.coachingTone}`,
      `- [CONFIRMED] Focus Areas: ${snapshot.profile.focusAreas.length > 0 ? snapshot.profile.focusAreas.join(', ') : 'Not specified'}`,
      ...(snapshot.profile.bio ? [`- [CONFIRMED] Bio: ${snapshot.profile.bio.slice(0, 180)}`] : []),
      ...(enabledModules.length > 0 ? [`- [CONFIRMED] Enabled Modules: ${enabledModules.join(', ')}`] : []),
      ...(calDraft?.profile.availableTimePerDayMinutes
        ? [`- [CONFIRMED] Available Daily Time: ${calDraft.profile.availableTimePerDayMinutes} min/day`]
        : []),
      `- [INFERRED] Progression Level: Lv.${levelInfo.level} (${levelInfo.title}, ${xpSummary.committedXp} permanent XP, ${xpSummary.pendingXp} pending XP, ${snapshot.profile.streakShields} streak shields)`,
      ...(unknownAreas.length > 0 ? [`- [UNKNOWN] ${unknownAreas.join('; ')}`] : []),
    ];

    const compactLines = [
      '## Profile & Preferences',
      `- [CONFIRMED] Date: ${today} | Name: ${snapshot.profile.displayName || 'Explorer'} | Tone: ${snapshot.preferences.coachingTone} | Focus: ${snapshot.profile.focusAreas.slice(0, 3).join(', ') || 'General'}`,
    ];

    return {
      category: 'profile_preferences',
      score: 100,
      required: true,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: 1,
    };
  }

  private buildCalibrationSection(
    calSession: NonNullable<AppDataSnapshot['calibrationSession']>,
    calDraft: CalibrationResult | null,
  ): CandidateSection {
    const promptVer = calSession.promptVersion || CALIBRATION_PROMPT_VERSION;
    const schemaVer = calDraft?.schemaVersion ?? '1.0';
    const fullLines: string[] = [
      `## Calibration Context Reuse (Prompt v${promptVer}, Schema v${schemaVer})`,
    ];

    if (calSession.confirmedFacts.length > 0) {
      fullLines.push('- [CONFIRMED] User calibration statements (do not re-ask):');
      for (const fact of calSession.confirmedFacts.slice(0, 8)) {
        fullLines.push(`  * ${fact.slice(0, 180)}`);
      }
    }

    if (calDraft) {
      const acceptedSummaryParts: string[] = [];
      if (calDraft.goals.length > 0) {
        acceptedSummaryParts.push(`Goals: ${calDraft.goals.map((g) => g.title).join('; ')}`);
      }
      if (calDraft.habits.length > 0) {
        acceptedSummaryParts.push(`Habits: ${calDraft.habits.map((h) => h.title).join('; ')}`);
      }
      if (calDraft.initialPlans.length > 0) {
        acceptedSummaryParts.push(`Starter Plans: ${calDraft.initialPlans.map((p) => p.title).join('; ')}`);
      }
      if (acceptedSummaryParts.length > 0) {
        fullLines.push(
          `- [ACCEPTED_AI_RECOMMENDATION] Initialized from Calibration: ${acceptedSummaryParts.join(' | ').slice(0, 320)}`,
        );
      }
    }

    if (calSession.skippedTopics.length > 0) {
      fullLines.push(
        `- [UNKNOWN] Skipped calibration topics (do not assume preferences): ${calSession.skippedTopics.join(', ')}`,
      );
    }

    const compactLines = [
      `## Calibration Reuse (Prompt v${promptVer}, Schema v${schemaVer})`,
      ...(calSession.confirmedFacts.length > 0
        ? [`- [CONFIRMED] ${calSession.confirmedFacts.slice(0, 4).join(' | ').slice(0, 260)}`]
        : []),
      ...(calSession.skippedTopics.length > 0
        ? [`- [UNKNOWN] Skipped: ${calSession.skippedTopics.join(', ')}`]
        : []),
    ];

    return {
      category: 'calibration',
      score: 96,
      required: true,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: calSession.confirmedFacts.length,
    };
  }

  private buildGoalsSection(
    snapshot: AppDataSnapshot,
    today: string,
    score: number,
  ): CandidateSection | null {
    const activeGoals = snapshot.goals
      .filter((g) => g.status !== 'completed')
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        if (PRIORITY_RANK[b.priority] !== PRIORITY_RANK[a.priority]) {
          return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        }
        return a.targetDate.localeCompare(b.targetDate);
      });

    const completedCount = snapshot.goals.filter((g) => g.status === 'completed').length;
    if (activeGoals.length === 0 && completedCount === 0) return null;

    const topGoals = activeGoals.slice(0, 6);
    const fullLines = ['## Goals & Milestones [CONFIRMED records]'];
    for (const g of topGoals) {
      const prog = calculateGoalProgress(g, snapshot.milestones, snapshot.tasks, today);
      fullLines.push(
        `- [goalId=${g.id}] "${g.title}" | status=${g.status}, priority=${g.priority}, horizon=${g.horizon}, category=${g.category}, target=${g.targetDate}, progress=${prog.percentComplete}%`,
      );
      const goalMilestones = snapshot.milestones
        .filter((m) => m.goalId === g.id)
        .sort((a, b) => a.order - b.order)
        .slice(0, 4);
      for (const m of goalMilestones) {
        fullLines.push(
          `  * [milestoneId=${m.id}] [${m.completed ? 'x' : ' '}] ${m.title}${m.dueDate ? ` (due ${m.dueDate})` : ''}`,
        );
      }
    }
    if (activeGoals.length > topGoals.length || completedCount > 0) {
      fullLines.push(
        `- Summary: ${activeGoals.length - topGoals.length} more active/paused goals, ${completedCount} completed goals.`,
      );
    }

    const compactLines = [
      '## Goals [CONFIRMED]',
      ...topGoals.slice(0, 4).map((g) => `- [${g.id}] ${g.title} (${g.priority}, due ${g.targetDate})`),
    ];

    return {
      category: 'goals',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: topGoals.length,
    };
  }

  private buildHabitsSection(
    snapshot: AppDataSnapshot,
    today: string,
    score: number,
  ): CandidateSection | null {
    const activeHabits = snapshot.habits
      .filter((h) => !h.archived)
      .sort((a, b) => Number(a.paused) - Number(b.paused));
    const archivedCount = snapshot.habits.filter((h) => h.archived).length;
    if (activeHabits.length === 0 && archivedCount === 0) return null;

    const topHabits = activeHabits.slice(0, 8);
    const fullLines = ['## Habits & Consistency [CONFIRMED records + INFERRED rates]'];
    for (const h of topHabits) {
      const stats = calculateHabitStats(h, snapshot.habitLogs, today);
      fullLines.push(
        `- [habitId=${h.id}] "${h.name}" | category=${h.category}, schedule=${h.frequencyType} (${h.weeklyTarget}x/wk${h.reminderTime ? ` @ ${h.reminderTime}` : ''}), target=${h.targetValue} ${h.unit}, today=${stats.todayCompleted ? 'done' : 'pending'}, streak=${stats.currentStreak} ${stats.streakUnit}, 30d=${stats.completionRate30d}%${h.paused ? ' [PAUSED]' : ''}`,
      );
    }
    if (activeHabits.length > topHabits.length || archivedCount > 0) {
      fullLines.push(
        `- History summary: ${activeHabits.length - topHabits.length} additional active habits, ${archivedCount} archived habits, ${snapshot.habitLogs.length} total check-in logs.`,
      );
    }

    const compactLines = [
      '## Habits [CONFIRMED]',
      ...topHabits.slice(0, 5).map((h) => {
        const stats = calculateHabitStats(h, snapshot.habitLogs, today);
        return `- [${h.id}] ${h.name} (${h.frequencyType}, today ${stats.todayCompleted ? 'done' : 'pending'}, streak ${stats.currentStreak})`;
      }),
    ];

    return {
      category: 'habits',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: topHabits.length,
    };
  }

  private buildPlansSection(
    snapshot: AppDataSnapshot,
    today: string,
    score: number,
  ): CandidateSection | null {
    const weekEnd = addDays(today, 7);
    const upcomingTasks = snapshot.tasks
      .filter((t) => t.date >= today && t.date <= weekEnd)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
        return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      });

    const olderTasksCount = snapshot.tasks.filter((t) => t.date < today).length;
    const olderCompletedCount = snapshot.tasks.filter((t) => t.date < today && t.completed).length;
    const upcomingEvents = snapshot.calendarEvents
      .filter((e) => e.date >= today && e.date <= weekEnd)
      .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
      .slice(0, 4);

    if (upcomingTasks.length === 0 && upcomingEvents.length === 0 && olderTasksCount === 0) {
      return null;
    }

    const topTasks = upcomingTasks.slice(0, 10);
    const fullLines = [`## Daily & Weekly Plans (${today} to ${weekEnd}) [CONFIRMED records]`];
    for (const t of topTasks) {
      fullLines.push(
        `- [planId=${t.id}] [${t.completed ? 'x' : ' '}] ${t.date} (${t.block}, ${t.priority}, ${t.estimatedMinutes}m) "${t.title}"${t.goalId ? ` [goalId=${t.goalId}]` : ''}`,
      );
    }
    if (upcomingEvents.length > 0) {
      fullLines.push('Upcoming Calendar Events:');
      for (const e of upcomingEvents) {
        fullLines.push(`- ${e.date} ${e.startTime}-${e.endTime}: ${e.title}`);
      }
    }
    if (olderTasksCount > 0 || upcomingTasks.length > topTasks.length) {
      fullLines.push(
        `- Older plan history summary: ${olderCompletedCount}/${olderTasksCount} prior tasks completed; ${Math.max(0, upcomingTasks.length - topTasks.length)} more upcoming items.`,
      );
    }

    const compactLines = [
      '## Plans [CONFIRMED]',
      ...topTasks.slice(0, 5).map(
        (t) => `- [${t.id}] [${t.completed ? 'x' : ' '}] ${t.date} ${t.block}: ${t.title}`,
      ),
    ];

    return {
      category: 'plans',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: topTasks.length + upcomingEvents.length,
    };
  }

  private buildFocusSection(
    snapshot: AppDataSnapshot,
    today: string,
    score: number,
  ): CandidateSection {
    const fs = snapshot.focusSettings;
    const recentSessions = [...snapshot.focusSessions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 4);
    const last7Start = addDays(today, -6);
    const weeklyFocusMins = snapshot.focusSessions
      .filter((s) => s.date >= last7Start && s.completed && s.mode !== 'break')
      .reduce((sum, s) => sum + s.durationMinutes, 0);

    const fullLines = [
      '## Focus Settings & Sessions',
      `- [CONFIRMED] Settings: session=${fs.preferredSessionMinutes ?? 25}m, break=${fs.breakMinutes ?? 5}m, dailyGoal=${fs.dailyGoalMinutes}m`,
      ...(fs.distractingSites.length > 0
        ? [`- [CONFIRMED] Distracting sites list: ${fs.distractingSites.slice(0, 5).join(', ')}`]
        : []),
      ...(fs.focusRoutineSteps.length > 0
        ? [`- [CONFIRMED] Pre-focus routine: ${fs.focusRoutineSteps.slice(0, 4).join(' -> ')}`]
        : []),
      `- [INFERRED] Last 7d completed focus: ${weeklyFocusMins}m across ${snapshot.focusSessions.length} total recorded sessions.`,
      ...recentSessions.map(
        (s) => `- Recent session (${s.date}): ${s.durationMinutes}m ${s.mode} "${s.intention}" (${s.completed ? 'completed' : 'stopped'})`,
      ),
    ];

    const compactLines = [
      '## Focus',
      `- [CONFIRMED] ${fs.preferredSessionMinutes ?? 25}m/${fs.breakMinutes ?? 5}m, dailyGoal=${fs.dailyGoalMinutes}m | 7d logged=${weeklyFocusMins}m`,
    ];

    return {
      category: 'focus',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: recentSessions.length + 1,
    };
  }

  private buildWorkoutsSection(
    snapshot: AppDataSnapshot,
    score: number,
  ): CandidateSection | null {
    if (snapshot.workoutSessions.length === 0) return null;
    const sorted = [...snapshot.workoutSessions].sort((a, b) => b.date.localeCompare(a.date));
    const recent = sorted.slice(0, 4);
    const older = sorted.slice(4);
    const avgOlderMin =
      older.length > 0
        ? Math.round(older.reduce((sum, w) => sum + w.durationMinutes, 0) / older.length)
        : 0;

    const fullLines = [
      '## Movement & Workout Records [CONFIRMED]',
      ...recent.map(
        (w) => `- ${w.date}: ${w.title} (${w.activityType}, ${w.durationMinutes}m, effort=${w.perceivedEffort})`,
      ),
      ...(older.length > 0
        ? [`- Older workout summary: ${older.length} prior sessions (avg ${avgOlderMin}m).`]
        : []),
    ];

    const compactLines = [
      '## Workouts',
      `- ${sorted.length} total sessions; latest: ${recent[0].date} ${recent[0].title} (${recent[0].durationMinutes}m)`,
    ];

    return {
      category: 'workouts',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: recent.length,
    };
  }

  private buildNutritionSection(
    snapshot: AppDataSnapshot,
    score: number,
  ): CandidateSection | null {
    if (snapshot.meals.length === 0) return null;
    const sorted = [...snapshot.meals].sort((a, b) => b.date.localeCompare(a.date));
    const recent = sorted.slice(0, 4);
    const fullLines = [
      '## Nutrition Records [CONFIRMED]',
      ...recent.map((m) => `- ${m.date} ${m.category}: ${m.name}`),
      ...(sorted.length > recent.length
        ? [`- Older meal notes summarized: ${sorted.length - recent.length} earlier entries.`]
        : []),
    ];
    const compactLines = [
      '## Nutrition',
      `- ${sorted.length} logged meals; latest: ${recent[0].date} ${recent[0].category} (${recent[0].name})`,
    ];

    return {
      category: 'nutrition',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: recent.length,
    };
  }

  private buildReflectionsSection(
    snapshot: AppDataSnapshot,
    score: number,
  ): CandidateSection | null {
    if (snapshot.reflections.length === 0) return null;
    const sorted = [...snapshot.reflections].sort((a, b) => b.date.localeCompare(a.date));
    const recent = sorted.slice(0, 3);
    const avgEnergy = (
      sorted.slice(0, 14).reduce((sum, r) => sum + r.energyLevel, 0) /
      Math.min(14, sorted.length)
    ).toFixed(1);

    const fullLines = [
      '## Recent Reflections [CONFIRMED entries + INFERRED energy average]',
      `- [INFERRED] Recent avg energy: ${avgEnergy}/5 across ${Math.min(14, sorted.length)} entries.`,
      ...recent.map((r) => `- ${r.date} (energy ${r.energyLevel}/5): ${r.content.slice(0, 160)}`),
    ];
    const compactLines = [
      '## Reflections',
      `- Avg energy ${avgEnergy}/5; latest (${recent[0].date}): ${recent[0].content.slice(0, 110)}`,
    ];

    return {
      category: 'reflections',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: recent.length,
    };
  }

  private buildChallengesSection(
    snapshot: AppDataSnapshot,
    score: number,
  ): CandidateSection | null {
    const active = snapshot.challenges.filter((c) => !c.completed).slice(0, 4);
    const completedCount = snapshot.challenges.filter((c) => c.completed).length;
    const unlockedCount = snapshot.userAchievements.length;
    if (active.length === 0 && completedCount === 0 && unlockedCount === 0) return null;

    const fullLines = [
      '## Challenges & Achievements [CONFIRMED]',
      ...active.map((c) => `- Challenge "${c.title}" (${c.scope}): ${c.currentCount}/${c.targetCount}`),
      `- Completed challenges: ${completedCount} | Unlocked achievements: ${unlockedCount}`,
    ];
    const compactLines = [
      '## Challenges & Achievements',
      `- Active challenges: ${active.length}, completed: ${completedCount}, achievements unlocked: ${unlockedCount}`,
    ];

    return {
      category: 'challenges_achievements',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: active.length + unlockedCount,
    };
  }

  private buildAnalyticsSection(
    snapshot: AppDataSnapshot,
    today: string,
    score: number,
  ): CandidateSection {
    const r7 = getPresetRange('7d', today);
    const r30 = getPresetRange('30d', today);
    const analyticsInput = {
      habits: snapshot.habits,
      habitLogs: snapshot.habitLogs,
      tasks: snapshot.tasks,
      goals: snapshot.goals,
      milestones: snapshot.milestones,
      focusSessions: snapshot.focusSessions,
      workoutSessions: snapshot.workoutSessions,
      reflections: snapshot.reflections,
      challenges: snapshot.challenges,
    };
    const stats7 = computeAnalyticsRange(analyticsInput, r7.start, r7.end);
    const stats30 = computeAnalyticsRange(analyticsInput, r30.start, r30.end);

    const fullLines = [
      '## Progress Analytics [INFERRED from recorded local logs — never state as confirmed user preference]',
      `- Last 7d (${r7.start}..${r7.end}): habitConsistency=${stats7.avgHabitConsistency}%, tasks=${stats7.tasksCompleted}/${stats7.tasksTotal} (${stats7.taskCompletionRate}%), focus=${stats7.totalFocusMinutes}m, workouts=${stats7.workoutsCount} (${stats7.workoutTotalMinutes}m), reflections=${stats7.reflectionsCount}`,
      `- Last 30d (${r30.start}..${r30.end}): habitConsistency=${stats30.avgHabitConsistency}%, tasks=${stats30.tasksCompleted}/${stats30.tasksTotal}, focus=${stats30.totalFocusMinutes}m, activeGoalsAvgProgress=${stats30.avgGoalProgress}%`,
      ...(snapshot.progressSnapshots[0]?.aiReview?.nextWeekPriorities?.length
        ? [
            `- Prior Weekly Review Priorities [ACCEPTED_AI_RECOMMENDATION]: ${snapshot.progressSnapshots[0].aiReview.nextWeekPriorities
              .slice(0, 3)
              .join('; ')}`,
          ]
        : []),
    ];

    const compactLines = [
      '## Analytics [INFERRED]',
      `- 7d: habits ${stats7.avgHabitConsistency}%, tasks ${stats7.tasksCompleted}/${stats7.tasksTotal}, focus ${stats7.totalFocusMinutes}m | 30d habits ${stats30.avgHabitConsistency}%`,
    ];

    return {
      category: 'analytics',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: 2,
    };
  }

  private buildCoachHistorySection(
    snapshot: AppDataSnapshot,
    activeConversationId: string | undefined,
    maxPriorConversations: number,
    score: number,
  ): CandidateSection | null {
    const priorConvs = snapshot.conversations
      .filter((c) => c.id !== activeConversationId)
      .slice(0, maxPriorConversations);
    if (priorConvs.length === 0) return null;

    const fullLines = ['## Previous AI Coach Threads (Summarized)'];
    for (const conv of priorConvs) {
      const convMsgs = snapshot.messages.filter((m) => m.conversationId === conv.id);
      const lastUser = [...convMsgs].reverse().find((m) => m.role === 'user');
      fullLines.push(
        `- Thread "${conv.title}" (${conv.updatedAt.slice(0, 10)}, ${convMsgs.length} msgs)${
          lastUser ? `: last asked "${lastUser.content.replace(/\s+/g, ' ').slice(0, 110)}"` : ''
        }`,
      );
    }

    const compactLines = [
      '## Prior Coach Threads',
      `- ${priorConvs.map((c) => `"${c.title}"`).join(', ')}`,
    ];

    return {
      category: 'coach_history',
      score,
      required: false,
      fullText: fullLines.join('\n'),
      compactText: compactLines.join('\n'),
      recordCount: priorConvs.length,
    };
  }
}
