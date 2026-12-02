export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentPalette = 'pine' | 'cobalt' | 'sage' | 'slate';
export type CoachingTone = 'direct' | 'warm' | 'analytical';

export interface UserProfile {
  id: 'primary';
  displayName: string;
  bio: string;
  focusAreas: string[];
  onboardingCompleted: boolean;
  xp: number;
  streakShields: number;
  equippedBadgeId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPreference {
  enabled: boolean;
  habits: boolean;
  tasks: boolean;
  focus: boolean;
  reflections: boolean;
  weeklyReviews: boolean;
  challenges: boolean;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string;   // HH:mm
}

export interface AIContextPrivacy {
  includeGoals: boolean;
  includeHabits: boolean;
  includeTasks: boolean;
  includeReflections: boolean;
  includeWorkouts: boolean;
  includeNutrition: boolean;
}

export type DashboardWidgetId =
  | 'priorities'
  | 'habits'
  | 'goals'
  | 'focus'
  | 'coach'
  | 'achievements'
  | 'weekly';

export type MeridianModuleId =
  | 'nutrition'
  | 'social'
  | 'wellness'
  | 'style'
  | 'workouts'
  | 'breathing'
  | 'focus'
  | 'analytics';

import type {
  CustomProviderEligibilityDeclaration,
  PlatformEligibilityDeclaration,
} from './eligibility';

export interface AgePolicyConsentRecord {
  confirmed18Plus: boolean;
  policyVersion: number;
  acceptedAt: string;
}

export interface UserPreferences {
  id: 'primary';
  theme: ThemeMode;
  accent: AccentPalette;
  selectedModel: string;
  coachingTone: CoachingTone;
  aiPrivacy: AIContextPrivacy;
  /** Legacy 18+ self-declaration retained solely for safe migration */
  ageConsent?: AgePolicyConsentRecord | null;
  /** Jurisdiction-aware, data-minimizing platform eligibility declaration */
  platformEligibility?: PlatformEligibilityDeclaration | null;
  /** Append-only local history of platform eligibility declarations */
  eligibilityHistory?: PlatformEligibilityDeclaration[];
  /** Local per-provider eligibility declarations for custom OpenAI-compatible endpoints (keyed by providerKey) */
  customProviderEligibility?: Record<string, CustomProviderEligibilityDeclaration>;
  aiDisclosures?: Record<
    string,
    {
      providerKey: string;
      purpose: 'image_analysis' | 'audio_analysis' | 'coach_conversation';
      consentedAt: string;
      disclosureVersion: number;
    }
  >;
  notifications: NotificationPreference;
  dashboardOrder: DashboardWidgetId[];
  hiddenWidgets: DashboardWidgetId[];
  enabledModules?: MeridianModuleId[];
  appliedCalibrationInitIds?: string[];
  executedCoachActionIds?: string[];
  timeZone?: string;
  developerAdPreview: boolean;
  usingSampleData: boolean;
  updatedAt: string;
}

export type HabitFrequencyType = 'daily' | 'weekdays' | 'weekly_target' | 'custom';

export interface Habit {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  color: string;
  frequencyType: HabitFrequencyType;
  selectedWeekdays: number[]; // 0 (Sun) - 6 (Sat)
  weeklyTarget: number;       // e.g., 4 times per week
  customIntervalDays?: number;
  targetValue: number;
  unit: string;
  startDate: string;          // YYYY-MM-DD
  endDate?: string;           // YYYY-MM-DD
  reminderTime?: string;      // HH:mm
  notes: string;
  archived: boolean;
  paused: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HabitLog {
  id: string;
  habitId: string;
  date: string; // YYYY-MM-DD local date
  value: number;
  completed: boolean;
  shieldUsed?: boolean;
  note?: string;
  updatedAt: string;
}

export type GoalHorizon = 'short' | 'medium' | 'long';
export type GoalStatus = 'active' | 'completed' | 'paused';
export type PriorityLevel = 'low' | 'medium' | 'high';

export interface GoalMilestone {
  id: string;
  goalId: string;
  title: string;
  completed: boolean;
  dueDate?: string;
  order: number;
}

export interface GoalReflection {
  id: string;
  date: string;
  text: string;
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  category: string;
  horizon: GoalHorizon;
  targetDate: string;
  status: GoalStatus;
  priority: PriorityLevel;
  linkedHabitIds: string[];
  notes: string;
  reflections: GoalReflection[];
  createdAt: string;
  updatedAt: string;
}

export type DayBlock = 'morning' | 'afternoon' | 'evening';
export type RecurrenceRule = 'none' | 'daily' | 'weekdays' | 'weekly';

export interface Task {
  id: string;
  title: string;
  notes: string;
  date: string; // YYYY-MM-DD
  block: DayBlock;
  priority: PriorityLevel;
  category: string;
  estimatedMinutes: number;
  recurrence: RecurrenceRule;
  completed: boolean;
  completedAt?: string;
  goalId?: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  category: string;
  notes: string;
  createdAt: string;
}

export interface Exercise {
  id: string;
  name: string;
  category: 'strength' | 'cardio' | 'mobility' | 'balance' | 'bodyweight';
  muscleGroup: string;
  instructions: string;
  defaultSets: number;
  defaultReps: number;
  defaultRestSeconds: number;
  isCustom?: boolean;
}

export interface WorkoutTemplateExercise {
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  durationMinutes?: number;
  restSeconds: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  estimatedMinutes: number;
  exercises: WorkoutTemplateExercise[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutSetLog {
  setNumber: number;
  reps: number;
  weightKg?: number;
  completed: boolean;
}

export interface WorkoutExerciseLog {
  exerciseId: string;
  name: string;
  sets: WorkoutSetLog[];
}

export interface WorkoutSession {
  id: string;
  templateId?: string;
  title: string;
  activityType: 'workout' | 'walking' | 'running' | 'cycling' | 'movement' | 'sports' | 'stretching' | 'other';
  date: string; // YYYY-MM-DD
  durationMinutes: number;
  exercises: WorkoutExerciseLog[];
  notes: string;
  perceivedEffort: 'light' | 'moderate' | 'challenging';
  createdAt: string;
}

export type MealCategory = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface MealEntry {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  category: MealCategory;
  name: string;
  description: string;
  ingredients: string[];
  nutritionSummary: string;
  uncertaintyLevel?: 'low' | 'medium' | 'high';
  aiAnalyzed?: boolean;
  notes: string;
  createdAt: string;
}

export interface FocusSession {
  id: string;
  date: string; // YYYY-MM-DD
  startedAt: string;
  durationMinutes: number;
  mode: 'short' | 'deep' | 'custom' | 'break';
  intention: string;
  completed: boolean;
  distractionsCount: number;
}

export interface DistractionEntry {
  id: string;
  date: string;
  timestamp: string;
  source: string;
  note: string;
}

export interface FocusSettings {
  id: 'primary';
  distractingSites: string[];
  dailyGoalMinutes: number;
  preferredSessionMinutes?: number;
  breakMinutes?: number;
  focusRoutineSteps: string[];
  usageBoundaryNote: string;
}

export interface Reflection {
  id: string;
  date: string; // YYYY-MM-DD
  prompt: string;
  content: string;
  energyLevel: 1 | 2 | 3 | 4 | 5;
  gratitudeOrWin: string;
  createdAt: string;
}

export interface AIConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type CoachActionProposalStatus =
  | 'pending'
  | 'executed'
  | 'rejected'
  | 'skipped_duplicate'
  | 'failed'
  | 'invalid';

export interface CoachActionProposalRecord {
  id: string;
  idempotencyKey: string;
  type: string;
  domain: 'goals' | 'habits' | 'plans' | 'focus' | 'profile';
  label: string;
  summary: string;
  riskLevel: 'standard' | 'destructive';
  requiresConfirmation: boolean;
  payload: Record<string, unknown>;
  status: CoachActionProposalStatus;
  validationError?: string;
  resultMessage?: string;
  affectedRecordIds?: string[];
  decidedAt?: string;
}

export interface CoachContextSummary {
  selectedCategories: string[];
  omittedCategories: string[];
  summarizedCategories: string[];
  estimatedTokens: number;
  tokenBudget: number;
  calibrationReused: boolean;
  calibrationPromptVersion?: string;
}

export interface AIMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  suggestedActions?: Array<{
    type: 'task' | 'habit' | 'reflection';
    title: string;
    detail: string;
    applied?: boolean;
  }>;
  actionProposals?: CoachActionProposalRecord[];
  contextSummary?: CoachContextSummary;
  followUpPrompts?: string[];
  createdAt: string;
}

export interface SocialFeedback {
  clarity: string;
  relevance: string;
  listening: string;
  structure: string;
  confidenceInLanguage: string;
  improvements: string[];
  suggestedPractice: string;
}

export interface SocialSession {
  id: string;
  scenarioId: string;
  scenarioTitle: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string; timestamp: string }>;
  userReflection: string;
  feedback?: SocialFeedback;
  createdAt: string;
  updatedAt: string;
}

export interface WellnessEntry {
  id: string;
  date: string;
  method: 'manual' | 'camera-snapshot';
  checklist: {
    screenAtEyeLevel: boolean;
    shouldersRelaxed: boolean;
    feetSupported: boolean;
    tookMovementBreak: boolean;
    lightingComfortable: boolean;
  };
  observations: string[];
  notes: string;
  createdAt: string;
}

export interface OutfitEntry {
  id: string;
  date: string;
  occasion: string;
  description: string;
  feedback: {
    colorCoordination: string;
    combinations: string;
    contextSuitability: string;
    consistency: string;
    alternatives: string[];
  };
  createdAt: string;
}

export interface BreathingSession {
  id: string;
  date: string;
  pattern: 'box' | '4-7-8' | 'coherent' | 'calm';
  durationSeconds: number;
  reflection: string;
  createdAt: string;
}

export type ChallengeScope = 'daily' | 'weekly' | 'personal' | 'custom';

export interface Challenge {
  id: string;
  title: string;
  description: string;
  scope: ChallengeScope;
  category: string;
  targetCount: number;
  currentCount: number;
  xpReward: number;
  completed: boolean;
  completedAt?: string;
  startDate: string;
  endDate?: string;
  isCustom?: boolean;
}

export type AchievementCategory =
  | 'consistency'
  | 'focus'
  | 'learning'
  | 'planning'
  | 'reflection'
  | 'goals'
  | 'exploration';

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  xpReward: number;
  unlockConditionText: string;
  rewardTheme?: AccentPalette;
  badgeGlyph: string;
}

export interface UserAchievement {
  id: string; // matches achievementId
  unlockedAt: string;
}

export interface ProgressSnapshot {
  id: string;
  weekStart: string; // YYYY-MM-DD
  weekEnd: string;
  factsSummary: {
    habitsCompleted: number;
    tasksCompleted: number;
    focusMinutes: number;
    workoutsLogged: number;
    reflectionsWritten: number;
    goalsCompleted: number;
  };
  aiReview?: {
    recordedAchievements: string[];
    consistencyPatterns: string[];
    potentialObstacles: string[];
    practicalSuggestions: string[];
    nextWeekPriorities: string[];
  };
  createdAt: string;
}

export interface MeridianExportPayload {
  schemaVersion: number;
  exportedAt: string;
  appName: string;
  data: {
    profile: UserProfile | null;
    preferences: UserPreferences | null;
    habits: Habit[];
    habitLogs: HabitLog[];
    goals: Goal[];
    milestones: GoalMilestone[];
    tasks: Task[];
    calendarEvents: CalendarEvent[];
    exercises: Exercise[];
    workoutTemplates: WorkoutTemplate[];
    workoutSessions: WorkoutSession[];
    meals: MealEntry[];
    focusSessions: FocusSession[];
    distractions: DistractionEntry[];
    focusSettings: FocusSettings | null;
    reflections: Reflection[];
    conversations: AIConversation[];
    messages: AIMessage[];
    socialSessions: SocialSession[];
    wellnessEntries: WellnessEntry[];
    outfitEntries: OutfitEntry[];
    breathingSessions: BreathingSession[];
    challenges: Challenge[];
    userAchievements: UserAchievement[];
    progressSnapshots: ProgressSnapshot[];
    xpLedger?: XPRewardRecord[];
    daySessions?: DaySessionRecord[];
    xpMeta?: XPSystemMeta | null;
  };
}

export type CalibrationStage =
  | 'intro'
  | 'connect_ai'
  | 'conversation'
  | 'review'
  | 'initializing'
  | 'complete';

export type CalibrationInitStatus = 'idle' | 'in_progress' | 'completed' | 'failed';

export interface CalibrationMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  topicId?: string;
  skippedTopic?: boolean;
  createdAt: string;
}

/**
 * Persistent local calibration session state (stored in IndexedDB).
 * SECURITY INVARIANT: Must NEVER contain API keys or credentials.
 */
export interface CalibrationSessionState {
  id: 'primary';
  stage: CalibrationStage;
  promptVersion: string;
  displayName: string;
  coachingTone: CoachingTone;
  currentTopicId: string;
  completedTopics: string[];
  skippedTopics: string[];
  topicNeedsFollowUp?: string[];
  confirmedFacts: string[];
  messages: CalibrationMessage[];
  readyForReview: boolean;
  /**
   * True when a completed assistant response in this active calibration session emitted
   * the canonical `<VOSSAN_CALIBRATION_READY_FOR_REVIEW>` marker and essential synthesis
   * context is present. Persisted so page refresh mid-transition resumes synthesis cleanly.
   */
  pendingReviewTransition?: boolean;
  draftResultJson: string | null;
  initializationId: string;
  initializationStatus: CalibrationInitStatus;
  lastError: string | null;
  pausedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface DailyAffirmation {
  date: string; // YYYY-MM-DD local date key
  affirmation: string;
  focusCue: string;
  groundedIn: string;
  generatedAt: string;
  model?: string;
  source: 'ai' | 'local';
}

/* -------------------------------------------------------------------------- */
/* Central Experience (XP) Ledger & Day Session Lifecycle                     */
/* -------------------------------------------------------------------------- */

export type RewardSourceType =
  | 'planner_task'
  | 'habit_completion'
  | 'goal_milestone'
  | 'goal_completion'
  | 'challenge_completion'
  | 'focus_session'
  | 'workout_session'
  | 'daily_reflection'
  | 'social_practice'
  | 'breathing_session'
  | 'meal_logged'
  | 'streak_milestone'
  | 'achievement_unlock'
  | 'legacy_migration'
  | 'sample_seed';

export type RewardStatus = 'pending' | 'committed' | 'reversed';

export interface XPRewardRecord {
  id: string;
  idempotencyKey: string;
  sourceType: RewardSourceType;
  sourceEntityId: string;
  sessionDayId: string; // YYYY-MM-DD in user's configured local timezone
  xpAmount: number;
  status: RewardStatus;
  label: string;
  reversible: boolean;
  createdAt: string;
  updatedAt: string;
  committedAt?: string;
  reversedAt?: string;
  closingRunId?: string;
}

export type DaySessionCloseStatus = 'open' | 'closing' | 'closed';

export interface DaySessionRecord {
  dayId: string; // YYYY-MM-DD primary key
  timeZone: string;
  status: DaySessionCloseStatus;
  closingRunId?: string;
  startedClosingAt?: string;
  closedAt?: string;
  committedRewardCount: number;
  committedXpTotal: number;
  invalidatedRewardCount: number;
  achievementsUnlocked: string[];
  levelBefore: number;
  levelAfter: number;
  updatedAt: string;
}

export interface XPSystemMeta {
  id: 'primary';
  schemaVersion: number;
  migratedLegacyXp: number;
  migratedAt?: string;
  lastActiveDayId: string;
  lastTimeZone: string;
  lastCelebratedLevel: number;
  updatedAt: string;
}
