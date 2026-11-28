import type { AIService, CoachTurnPhase } from './aiService';
export type { CoachTurnPhase } from './aiService';
import type { TargetedCoachingContextPlan } from './contextBuilders';
import type { AdProviderAdapter } from '../domain/adContracts';
import type { AIChatTurn, AICoachRoutingSummary } from '../domain/aiContracts';
import type { CalibrationResult } from '../domain/calibrationSchemas';
import type { PlatformCapabilityService } from '../domain/platformContracts';
import type { SocialService, SyncEngine } from '../domain/socialContracts';
import type {
  AIConversation,
  AIMessage,
  BreathingSession,
  CalendarEvent,
  CalibrationSessionState,
  Challenge,
  CoachActionProposalRecord,
  CoachContextSummary,
  CoachingTone,
  DailyAffirmation,
  DistractionEntry,
  Exercise,
  FocusSession,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  MealEntry,
  MeridianModuleId,
  OutfitEntry,
  ProgressSnapshot,
  Reflection,
  SocialSession,
  Task,
  UserAchievement,
  UserPreferences,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
  WorkoutTemplate,
} from '../domain/types';

export interface AppDataSnapshot {
  profile: UserProfile;
  preferences: UserPreferences;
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
  focusSettings: FocusSettings;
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
  calibrationSession?: CalibrationSessionState | null;
  dailyAffirmation?: DailyAffirmation | null;
}

export interface CalibrationWorkspaceBundle {
  initializationId: string;
  profilePatch: {
    displayName?: string;
    bio?: string;
    focusAreas?: string[];
  };
  preferencesPatch: {
    coachingTone: CoachingTone;
    enabledModules: MeridianModuleId[];
  };
  focusSettingsPatch?: Partial<Omit<FocusSettings, 'id'>>;
  goals: Goal[];
  milestones: GoalMilestone[];
  habits: Habit[];
  tasks: Task[];
  completedSession: CalibrationSessionState;
}

export interface CalibrationApplyResult {
  applied: boolean;
  alreadyApplied: boolean;
  snapshot: AppDataSnapshot;
}

export interface MeridianRepository {
  initialize(): Promise<AppDataSnapshot>;
  loadAll(): Promise<AppDataSnapshot>;
  saveProfile(profile: UserProfile): Promise<void>;
  savePreferences(prefs: UserPreferences): Promise<void>;

  upsertHabit(habit: Habit): Promise<void>;
  deleteHabit(habitId: string): Promise<void>;
  upsertHabitLog(log: HabitLog): Promise<void>;
  deleteHabitLog(logId: string): Promise<void>;

  upsertGoal(goal: Goal): Promise<void>;
  deleteGoal(goalId: string): Promise<void>;
  upsertMilestone(milestone: GoalMilestone): Promise<void>;
  deleteMilestone(milestoneId: string): Promise<void>;

  upsertTask(task: Task): Promise<void>;
  bulkUpsertTasks(tasks: Task[]): Promise<void>;
  deleteTask(taskId: string): Promise<void>;

  upsertCalendarEvent(event: CalendarEvent): Promise<void>;
  deleteCalendarEvent(id: string): Promise<void>;

  upsertExercise(exercise: Exercise): Promise<void>;
  upsertWorkoutTemplate(template: WorkoutTemplate): Promise<void>;
  deleteWorkoutTemplate(id: string): Promise<void>;
  upsertWorkoutSession(session: WorkoutSession): Promise<void>;
  deleteWorkoutSession(id: string): Promise<void>;

  upsertMeal(meal: MealEntry): Promise<void>;
  deleteMeal(id: string): Promise<void>;

  upsertFocusSession(session: FocusSession): Promise<void>;
  upsertDistraction(entry: DistractionEntry): Promise<void>;
  saveFocusSettings(settings: FocusSettings): Promise<void>;

  upsertReflection(reflection: Reflection): Promise<void>;
  deleteReflection(id: string): Promise<void>;

  upsertConversation(conv: AIConversation): Promise<void>;
  deleteConversation(convId: string): Promise<void>;
  upsertMessage(msg: AIMessage): Promise<void>;
  clearAllAIHistory(): Promise<void>;

  upsertSocialSession(session: SocialSession): Promise<void>;
  deleteSocialSession(id: string): Promise<void>;

  upsertWellnessEntry(entry: WellnessEntry): Promise<void>;
  deleteWellnessEntry(id: string): Promise<void>;

  upsertOutfitEntry(entry: OutfitEntry): Promise<void>;
  deleteOutfitEntry(id: string): Promise<void>;

  upsertBreathingSession(session: BreathingSession): Promise<void>;

  upsertChallenge(challenge: Challenge): Promise<void>;
  deleteChallenge(id: string): Promise<void>;

  unlockAchievements(items: UserAchievement[]): Promise<void>;
  upsertProgressSnapshot(snapshot: ProgressSnapshot): Promise<void>;

  getCalibrationSession(): Promise<CalibrationSessionState | null>;
  saveCalibrationSession(session: CalibrationSessionState): Promise<void>;
  clearCalibrationSession(): Promise<void>;
  applyCalibrationWorkspace(bundle: CalibrationWorkspaceBundle): Promise<CalibrationApplyResult>;

  getDailyAffirmation(dateKey: string): Promise<DailyAffirmation | null>;
  saveDailyAffirmation(item: DailyAffirmation): Promise<void>;

  seedStarterSampleData(): Promise<AppDataSnapshot>;
  replaceAllData(snapshot: Partial<AppDataSnapshot>): Promise<AppDataSnapshot>;
  resetAllData(): Promise<AppDataSnapshot>;
}

export type { LocalRoutingStore } from '../domain/aiContracts';

export interface CalibrationServicePort {
  loadSession(): Promise<CalibrationSessionState | null>;
  saveSession(session: CalibrationSessionState): Promise<CalibrationSessionState>;
  resetSession(displayName?: string, coachingTone?: CoachingTone): Promise<CalibrationSessionState>;
  pauseSession(session: CalibrationSessionState): Promise<CalibrationSessionState>;
  startConversation(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState>;
  sendUserReply(params: {
    session: CalibrationSessionState;
    userText: string;
    skippedTopic?: boolean;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState>;
  skipCurrentTopic(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState>;
  reviseFromUserMessage(params: {
    session: CalibrationSessionState;
    userMessageId: string;
    revisedText: string;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState>;
  retryPendingCoachReply(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
  }): Promise<CalibrationSessionState>;
  synthesizeCalibrationPlan(params: {
    session: CalibrationSessionState;
    todayKey?: string;
    signal?: AbortSignal;
  }): Promise<{ result: CalibrationResult; session: CalibrationSessionState; retriedCorrection: boolean }>;
  initializeWorkspaceFromCalibration(params: {
    session: CalibrationSessionState;
    plan: CalibrationResult;
    todayKey?: string;
  }): Promise<CalibrationApplyResult>;
  getOrGenerateDailyAffirmation(params: {
    snapshot: AppDataSnapshot;
    todayKey?: string;
    forceRefresh?: boolean;
    signal?: AbortSignal;
  }): Promise<DailyAffirmation>;
}

export type PersonalContextCategory =
  | 'profile_preferences'
  | 'calibration'
  | 'goals'
  | 'habits'
  | 'plans'
  | 'focus'
  | 'workouts'
  | 'nutrition'
  | 'reflections'
  | 'challenges_achievements'
  | 'analytics'
  | 'coach_history';

export interface PersonalContextBudgetConfig {
  maxContextTokens?: number;
  maxContextChars?: number;
  maxPriorConversations?: number;
}

export interface PersonalContextRequest {
  userMessage: string;
  conversationId?: string;
  recentTurns?: AIChatTurn[];
  decisionContextPlan?: TargetedCoachingContextPlan;
  todayKey?: string;
  budget?: PersonalContextBudgetConfig;
  /** Optional pre-loaded snapshot (defaults to reading fresh from IndexedDB via repository.loadAll()) */
  snapshot?: AppDataSnapshot;
}

export interface CalibrationContextReference {
  available: boolean;
  promptVersion?: string;
  schemaVersion?: string;
  confirmedFactCount: number;
  acceptedRecommendationsCount: number;
  skippedTopics: string[];
}

export interface PersonalContextSelectionResult {
  contextBlock: string;
  selectedCategories: PersonalContextCategory[];
  omittedCategories: PersonalContextCategory[];
  summarizedCategories: PersonalContextCategory[];
  estimatedTokens: number;
  tokenBudget: number;
  calibrationReference: CalibrationContextReference;
  recordCounts: Partial<Record<PersonalContextCategory, number>>;
  summary: CoachContextSummary;
}

export interface CoachStructuredReplyResult {
  responseText: string;
  followUpPrompts: string[];
  proposals: CoachActionProposalRecord[];
  contextSelection: PersonalContextSelectionResult;
  model: string;
  coachRouting: AICoachRoutingSummary;
  retriedCorrection: boolean;
}

export interface ActionExecutionRequest {
  proposal: CoachActionProposalRecord;
  /** Must be explicitly true — AI proposals are NEVER executed without user confirmation */
  userConfirmed: boolean;
  /** Must be explicitly true for destructive actions (delete_goal, archive_habit) */
  destructiveConfirmed?: boolean;
  /** Expected local workspace owner (defaults to 'primary') */
  ownerId?: string;
}

export interface SingleActionExecutionResult {
  proposalId: string;
  idempotencyKey: string;
  type: string;
  status: 'executed' | 'rejected' | 'skipped_duplicate' | 'failed';
  message: string;
  affectedRecordIds: string[];
  errorCode?:
    | 'CONFIRMATION_REQUIRED'
    | 'DESTRUCTIVE_CONFIRMATION_REQUIRED'
    | 'UNSUPPORTED_ACTION'
    | 'VALIDATION_ERROR'
    | 'RECORD_NOT_FOUND'
    | 'OWNERSHIP_MISMATCH'
    | 'DUPLICATE_RECORD'
    | 'ALREADY_EXECUTED'
    | 'EXECUTION_FAILED';
  executedAt?: string;
}

export interface BatchActionExecutionResult {
  results: SingleActionExecutionResult[];
  succeededCount: number;
  failedCount: number;
  skippedCount: number;
  snapshot: AppDataSnapshot;
}

export interface PersonalContextEnginePort {
  buildContext(request: PersonalContextRequest): Promise<PersonalContextSelectionResult>;
  selectContextFromSnapshot(
    snapshot: AppDataSnapshot,
    request: Omit<PersonalContextRequest, 'snapshot'>,
  ): PersonalContextSelectionResult;
}

export interface CoachActionServicePort {
  runCoachTurn(params: {
    conversationId: string;
    messageId: string;
    userMessage: string;
    historyTurns: AIChatTurn[];
    todayKey?: string;
    contextBudget?: PersonalContextBudgetConfig;
    onPhaseChange?: (phase: CoachTurnPhase) => void;
    signal?: AbortSignal;
  }): Promise<CoachStructuredReplyResult>;
  executeConfirmedAction(
    request: ActionExecutionRequest,
    todayKey?: string,
  ): Promise<{ result: SingleActionExecutionResult; snapshot: AppDataSnapshot }>;
  executeConfirmedBatch(
    requests: ActionExecutionRequest[],
    todayKey?: string,
  ): Promise<BatchActionExecutionResult>;
  rejectProposal(proposal: CoachActionProposalRecord): CoachActionProposalRecord;
}

export interface AppServices {
  repository: MeridianRepository;
  aiService: AIService;
  calibrationService: CalibrationServicePort;
  personalContextEngine: PersonalContextEnginePort;
  coachActionService: CoachActionServicePort;
  platform: PlatformCapabilityService;
  social: SocialService;
  sync: SyncEngine;
  ads: AdProviderAdapter;
}


