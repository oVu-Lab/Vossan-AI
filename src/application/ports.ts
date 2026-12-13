import type { AIService, CoachTurnPhase } from './aiService';
export type { CoachTurnPhase } from './aiService';
import type { TargetedCoachingContextPlan } from './contextBuilders';
import type { AdProviderAdapter } from '../domain/adContracts';
import type { AIChatTurn, AICoachRoutingSummary } from '../domain/aiContracts';
import type { CalibrationResult } from '../domain/calibrationSchemas';
import type { ProductCapabilityBoundaryPort } from '../domain/entitlements';
import type { PlatformCapabilityService } from '../domain/platformContracts';
import type { SocialService, SyncEngine } from '../domain/socialContracts';
import type { AIExperienceContext } from '../domain/aiXpContext';
export type { AIExperienceContext } from '../domain/aiXpContext';
import type { LevelInfo } from '../domain/gamification';
import type { StreakMilestoneAward, XPProgressionSummary } from '../domain/xpLedger';
import type { XPSyncEventMessage, XPSyncServicePort } from '../domain/xpSyncContracts';
export type { XPSyncEventMessage, XPSyncServicePort } from '../domain/xpSyncContracts';
import type {
  AchievementDefinition,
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
  DaySessionRecord,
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
  XPRewardRecord,
  XPSystemMeta,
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
  xpLedger?: XPRewardRecord[];
  daySessions?: DaySessionRecord[];
  xpMeta?: XPSystemMeta | null;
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
  upsertXpLedgerRecord?(record: XPRewardRecord): Promise<void>;
  upsertDaySessionRecord?(session: DaySessionRecord): Promise<void>;
  applyPulledSyncBatch?(batch: PulledSyncBatchMutation): Promise<void>;

  replaceAllData(snapshot: Partial<AppDataSnapshot>): Promise<AppDataSnapshot>;
  resetAllData(): Promise<AppDataSnapshot>;
}

export interface PulledSyncBatchMutation {
  readonly upserts: {
    readonly goals: Goal[];
    readonly milestones: GoalMilestone[];
    readonly habits: Habit[];
    readonly habitLogs: HabitLog[];
    readonly tasks: Task[];
    readonly calendarEvents: CalendarEvent[];
    readonly preferences: UserPreferences | null;
    readonly focusSettings: FocusSettings | null;
    readonly reflections: Reflection[];
    readonly conversations: AIConversation[];
    readonly messages: AIMessage[];
  };
  readonly deletes: {
    readonly goalIds: string[];
    readonly milestoneIds: string[];
    readonly habitIds: string[];
    readonly habitLogIds: string[];
    readonly taskIds: string[];
    readonly calendarEventIds: string[];
    readonly reflectionIds: string[];
    readonly conversationIds: string[];
  };
  readonly mergedXpLedger?: XPRewardRecord[];
  readonly mergedDaySessions?: DaySessionRecord[];
  readonly authoritativeCommittedXp?: number;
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
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState>;
  sendUserReply(params: {
    session: CalibrationSessionState;
    userText: string;
    skippedTopic?: boolean;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState>;
  skipCurrentTopic(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState>;
  reviseFromUserMessage(params: {
    session: CalibrationSessionState;
    userMessageId: string;
    revisedText: string;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState>;
  retryPendingCoachReply(params: {
    session: CalibrationSessionState;
    signal?: AbortSignal;
    onDelta?: (visibleTextSoFar: string) => void;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<CalibrationSessionState>;
  synthesizeCalibrationPlan(params: {
    session: CalibrationSessionState;
    todayKey?: string;
    signal?: AbortSignal;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<{ result: CalibrationResult; session: CalibrationSessionState; retriedCorrection: boolean }>;
  completePendingReviewTransition(params: {
    session: CalibrationSessionState;
    todayKey?: string;
    signal?: AbortSignal;
    onSwitchingModel?: (info: { failedModel?: string; reason?: string }) => void;
  }): Promise<{
    transitioned: boolean;
    session: CalibrationSessionState;
    result?: CalibrationResult;
    retriedCorrection?: boolean;
  }>;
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
  | 'experience'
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
  xpContext?: AIExperienceContext;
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
    onDelta?: (visibleTextSoFar: string) => void;
    onResetStream?: (info: { failedModel: string; reason: string }) => void;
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

export interface AtomicXpTx {
  getProfile(): Promise<UserProfile>;
  putProfile(profile: UserProfile): Promise<void>;
  getPreferences(): Promise<UserPreferences>;
  putPreferences(prefs: UserPreferences): Promise<void>;

  getRewardByKey(idempotencyKey: string): Promise<XPRewardRecord | undefined>;
  getAllRewards(): Promise<XPRewardRecord[]>;
  putReward(record: XPRewardRecord): Promise<void>;
  bulkPutRewards(records: XPRewardRecord[]): Promise<void>;

  getDaySession(dayId: string): Promise<DaySessionRecord | undefined>;
  getAllDaySessions(): Promise<DaySessionRecord[]>;
  putDaySession(session: DaySessionRecord): Promise<void>;

  getXpMeta(): Promise<XPSystemMeta | undefined>;
  putXpMeta(meta: XPSystemMeta): Promise<void>;

  getUserAchievements(): Promise<UserAchievement[]>;
  unlockAchievements(items: UserAchievement[]): Promise<void>;

  getTask(id: string): Promise<Task | undefined>;
  getAllTasks(): Promise<Task[]>;
  putTask(task: Task): Promise<void>;
  deleteTask(id: string): Promise<void>;

  getHabit(id: string): Promise<Habit | undefined>;
  getAllHabits(): Promise<Habit[]>;
  deleteHabit(id: string): Promise<void>;
  getAllHabitLogs(): Promise<HabitLog[]>;
  putHabitLog(log: HabitLog): Promise<void>;
  deleteHabitLog(id: string): Promise<void>;
  deleteHabitLogsByHabit(habitId: string): Promise<void>;

  getGoal(id: string): Promise<Goal | undefined>;
  getAllGoals(): Promise<Goal[]>;
  putGoal(goal: Goal): Promise<void>;
  deleteGoal(id: string): Promise<void>;

  getMilestone(id: string): Promise<GoalMilestone | undefined>;
  getAllMilestones(): Promise<GoalMilestone[]>;
  putMilestone(milestone: GoalMilestone): Promise<void>;
  deleteMilestone(id: string): Promise<void>;
  deleteMilestonesByGoal(goalId: string): Promise<void>;

  getChallenge(id: string): Promise<Challenge | undefined>;
  getAllChallenges(): Promise<Challenge[]>;
  putChallenge(challenge: Challenge): Promise<void>;
  deleteChallenge(id: string): Promise<void>;

  getFocusSession(id: string): Promise<FocusSession | undefined>;
  getAllFocusSessions(): Promise<FocusSession[]>;
  putFocusSession(session: FocusSession): Promise<void>;

  getWorkoutSession(id: string): Promise<WorkoutSession | undefined>;
  getAllWorkoutSessions(): Promise<WorkoutSession[]>;
  putWorkoutSession(session: WorkoutSession): Promise<void>;
  deleteWorkoutSession(id: string): Promise<void>;

  getMeal(id: string): Promise<MealEntry | undefined>;
  getAllMeals(): Promise<MealEntry[]>;
  putMeal(meal: MealEntry): Promise<void>;
  deleteMeal(id: string): Promise<void>;

  getReflection(id: string): Promise<Reflection | undefined>;
  getAllReflections(): Promise<Reflection[]>;
  putReflection(reflection: Reflection): Promise<void>;
  deleteReflection(id: string): Promise<void>;

  getSocialSession(id: string): Promise<SocialSession | undefined>;
  getAllSocialSessions(): Promise<SocialSession[]>;
  putSocialSession(session: SocialSession): Promise<void>;
  deleteSocialSession(id: string): Promise<void>;

  getBreathingSession(id: string): Promise<BreathingSession | undefined>;
  getAllBreathingSessions(): Promise<BreathingSession[]>;
  putBreathingSession(session: BreathingSession): Promise<void>;
}

export interface XPLedgerRepositoryPort {
  runAtomicXpMutation<T>(fn: (tx: AtomicXpTx) => Promise<T>): Promise<T>;
  loadAll(): Promise<AppDataSnapshot>;
}

export type XPMutationOutcome =
  | 'committed_created'
  | 'committed_reactivated'
  | 'committed_reversed'
  | 'pending_created'
  | 'pending_reactivated'
  | 'pending_reversed'
  | 'already_pending'
  | 'already_committed'
  | 'closed_day_no_xp'
  | 'no_xp_change';

export interface XPMutationResult {
  outcome: XPMutationOutcome;
  xpDelta: number;
  reward: XPRewardRecord | null;
  summary: XPProgressionSummary;
  snapshot: AppDataSnapshot;
}

export interface DayCloseResult {
  dayId: string;
  alreadyClosed: boolean;
  recoveredFromCrash: boolean;
  committedCount: number;
  committedXp: number;
  invalidatedCount: number;
  achievementsUnlocked: AchievementDefinition[];
  streakMilestonesUnlocked: StreakMilestoneAward[];
  levelBefore: number;
  levelAfter: number;
  leveledUp: boolean;
  newPermanentLevel: LevelInfo;
  summary: XPProgressionSummary;
  snapshot: AppDataSnapshot;
}

export interface ReconcileSessionsResult {
  closedDays: DayCloseResult[];
  recoveredInterruptedDays: string[];
  migratedLegacy: boolean;
  activeDayId: string;
  timeZone: string;
  leveledUp: boolean;
  newPermanentLevel: LevelInfo | null;
  summary: XPProgressionSummary;
  snapshot: AppDataSnapshot;
}

export interface XPServicePort {
  reconcileSessions(now?: Date): Promise<ReconcileSessionsResult>;
  closeDaySession(targetDayId?: string, now?: Date): Promise<DayCloseResult>;

  toggleTask(taskId: string, explicitCompleted?: boolean, now?: Date): Promise<XPMutationResult>;
  saveTask(task: Task, now?: Date): Promise<XPMutationResult>;
  deleteTask(taskId: string, now?: Date): Promise<XPMutationResult>;

  logHabitProgress(
    habitId: string,
    dateKey: string,
    value: number,
    note?: string,
    now?: Date,
  ): Promise<XPMutationResult>;
  deleteHabit(habitId: string, now?: Date): Promise<XPMutationResult>;

  saveGoal(goal: Goal, now?: Date): Promise<XPMutationResult>;
  deleteGoal(goalId: string, now?: Date): Promise<XPMutationResult>;

  toggleMilestone(milestoneId: string, explicitCompleted?: boolean, now?: Date): Promise<XPMutationResult>;
  deleteMilestone(milestoneId: string, now?: Date): Promise<XPMutationResult>;

  incrementChallenge(challengeId: string, now?: Date): Promise<XPMutationResult>;
  deleteChallenge(challengeId: string, now?: Date): Promise<XPMutationResult>;

  logFocusSession(session: FocusSession, now?: Date): Promise<XPMutationResult>;
  logWorkoutSession(session: WorkoutSession, now?: Date): Promise<XPMutationResult>;
  deleteWorkoutSession(sessionId: string, now?: Date): Promise<XPMutationResult>;

  saveMeal(meal: MealEntry, now?: Date): Promise<XPMutationResult>;
  deleteMeal(mealId: string, now?: Date): Promise<XPMutationResult>;

  saveReflection(reflection: Reflection, now?: Date): Promise<XPMutationResult>;
  deleteReflection(reflectionId: string, now?: Date): Promise<XPMutationResult>;

  saveSocialSession(session: SocialSession, completedWithFeedback?: boolean, now?: Date): Promise<XPMutationResult>;
  deleteSocialSession(sessionId: string, now?: Date): Promise<XPMutationResult>;

  logBreathingSession(session: BreathingSession, now?: Date): Promise<XPMutationResult>;
}

export interface PremiumLocalState {
  readonly premiumModeEnabled: boolean;
  /**
   * Tri-state advertising consent. `unknown` means no explicit choice has been made
   * and must be treated as denied for script/network activity. `granted` is only set
   * by an explicit user action. `denied` records an explicit refusal.
   */
  readonly adConsentState?: 'unknown' | 'granted' | 'denied';
  /** Timestamp of the explicit advertising-consent decision, when one exists. */
  readonly adConsentDecidedAtIso?: string | null;
  readonly adConsentGranted: boolean;
  readonly multiDeviceSyncEnabled: boolean;
  readonly syncReflections: boolean;
  readonly syncCoachHistory: boolean;
  readonly deviceId: string;
  readonly deviceLabel: string;
  readonly devicePlatform?: import('../domain/premiumContracts').DevicePlatform;
  readonly syncEpoch: number;
  readonly lastServerSeq: number;
  readonly lastSyncedAtIso: string | null;
  readonly updatedAtIso: string;
}

/**
 * Durable IndexedDB-backed persistence port for Multi-Device Sync Engine (L1 Port).
 * Free Local-First users NEVER invoke write methods on this port.
 */
export interface SyncStoragePort {
  getAllOutboxEntries(): Promise<import('../domain/syncEngineContracts').SyncOutboxEntry[]>;
  putOutboxEntries(entries: readonly import('../domain/syncEngineContracts').SyncOutboxEntry[]): Promise<void>;
  deleteOutboxEntries(mutationIds: readonly string[]): Promise<void>;
  clearOutbox(): Promise<void>;

  getAllEntityVersions(): Promise<import('../domain/syncEngineContracts').SyncEntityVersionRecord[]>;
  putEntityVersions(records: readonly import('../domain/syncEngineContracts').SyncEntityVersionRecord[]): Promise<void>;
  deleteEntityVersions(entityKeys: readonly string[]): Promise<void>;
  clearEntityVersions(): Promise<void>;

  getConflicts(): Promise<import('../domain/premiumContracts').LocalSyncConflictEntry[]>;
  putConflict(entry: import('../domain/premiumContracts').LocalSyncConflictEntry): Promise<void>;
  deleteConflict(id: string): Promise<void>;
  clearConflicts(): Promise<void>;

  getXpConflicts(): Promise<import('../domain/syncEngineContracts').XpIntegrityConflictEntry[]>;
  putXpConflicts(entries: readonly import('../domain/syncEngineContracts').XpIntegrityConflictEntry[]): Promise<void>;
  acknowledgeXpConflict(id: string): Promise<void>;
  clearXpConflicts(): Promise<void>;

  getCursorState(): Promise<import('../domain/syncEngineContracts').DurableSyncCursorRecord | null>;
  saveCursorState(cursor: import('../domain/syncEngineContracts').DurableSyncCursorRecord): Promise<void>;

  getDeviceIdentity(): Promise<import('../domain/syncEngineContracts').DurableDeviceIdentityRecord | null>;
  saveDeviceIdentity(device: import('../domain/syncEngineContracts').DurableDeviceIdentityRecord): Promise<void>;

  acquireCrossTabLock(
    ownerId: string,
    ttlMs: number,
    nowMs?: number,
  ): Promise<{ acquired: boolean; fencingToken: number }>;
  renewCrossTabLock(ownerId: string, fencingToken: number, ttlMs: number, nowMs?: number): Promise<boolean>;
  isCrossTabLockHeld(ownerId: string, fencingToken: number, nowMs?: number): Promise<boolean>;
  releaseCrossTabLock(ownerId: string, fencingToken?: number): Promise<void>;
  saveCursorStateIfLockHeld(
    cursor: import('../domain/syncEngineContracts').DurableSyncCursorRecord,
    ownerId: string,
    fencingToken: number,
    nowMs?: number,
  ): Promise<boolean>;
  commitOutboxAndVersionsIfLockHeld(
    params: {
      putOutbox?: readonly import('../domain/syncEngineContracts').SyncOutboxEntry[];
      deleteOutboxIds?: readonly string[];
      putVersions?: readonly import('../domain/syncEngineContracts').SyncEntityVersionRecord[];
      deleteVersionKeys?: readonly string[];
    },
    ownerId: string,
    fencingToken: number,
    nowMs?: number,
  ): Promise<boolean>;
  commitRecoveryTransitionIfLockHeld(
    params: {
      cursor: import('../domain/syncEngineContracts').DurableSyncCursorRecord;
      putOutbox?: readonly import('../domain/syncEngineContracts').SyncOutboxEntry[];
      deleteOutboxIds?: readonly string[];
      putVersions?: readonly import('../domain/syncEngineContracts').SyncEntityVersionRecord[];
      deleteVersionKeys?: readonly string[];
      clearEntityVersions?: boolean;
      putConflicts?: readonly import('../domain/premiumContracts').LocalSyncConflictEntry[];
    },
    ownerId: string,
    fencingToken: number,
    nowMs?: number,
  ): Promise<boolean>;

  clearAllSyncData(): Promise<void>;
}

export interface PersistedDeviceKeyPairRecord {
  readonly deviceId: string;
  readonly accountIdHash: string;
  readonly privateKey: CryptoKey;
  readonly publicKey: CryptoKey;
  readonly publicKeyJwk: import('../domain/e2eeContracts').E2eePublicKeyJwk;
  readonly publicKeyFingerprint: string;
  readonly createdAtIso: string;
}

export interface E2eeKeyStoragePort {
  getDeviceKeyPair(deviceId: string): Promise<PersistedDeviceKeyPairRecord | null>;
  saveDeviceKeyPair(record: PersistedDeviceKeyPairRecord): Promise<void>;
  deleteDeviceKeyPair(deviceId: string): Promise<void>;
  clearAllDeviceKeyPairs(): Promise<void>;
}

export interface E2eeKeyRingHandle {
  readonly accountIdHash: string;
  readonly currentKeyVersion: number;
  readonly currentKeyId: string;
  getAvailableKeyVersions(): number[];
  deriveCurrentRecoveryVerifier(): Promise<{ recoveryVerifier: string; recoveryVerifierHash: string }>;
  rotateToNextVersion(): Promise<{ keyVersion: number; keyId: string }>;
  wrapForDevice(params: {
    targetDeviceId: string;
    targetPublicKeyJwk: import('../domain/e2eeContracts').E2eePublicKeyJwk;
  }): Promise<import('../domain/e2eeContracts').DeviceWrappedKeyEnvelope>;
  wrapForRecovery(params: {
    recoveryKey: string;
    iterations?: number;
  }): Promise<import('../domain/e2eeContracts').RecoveryKeyBlob>;
  encryptSensitivePayload(params: {
    entityType: 'reflection' | 'coach_conversation';
    entityId: string;
    syncEpoch: number;
    payload: Record<string, unknown>;
  }): Promise<import('../domain/syncContracts').EncryptedSyncEnvelope>;
  decryptSensitivePayload(
    envelope: import('../domain/syncContracts').EncryptedSyncEnvelope,
    expectedAad?: string,
  ): Promise<Record<string, unknown>>;
  wipe(): void;
}

export interface E2eeCryptoPort {
  checkSupport(): Promise<import('../domain/e2eeContracts').E2eeBrowserCompatibilityReport>;
  generateDeviceKeyPair(deviceId: string): Promise<{
    deviceId: string;
    privateKey: CryptoKey;
    publicKey: CryptoKey;
    publicKeyJwk: import('../domain/e2eeContracts').E2eePublicKeyJwk;
    publicKeyFingerprint: string;
  }>;
  generateRecoveryKey(): string;
  createInitialKeyRing(accountIdHash: string): Promise<E2eeKeyRingHandle>;
  unwrapKeyRingForDevice(params: {
    envelope: import('../domain/e2eeContracts').DeviceWrappedKeyEnvelope;
    accountIdHash: string;
    deviceId: string;
    devicePrivateKey: CryptoKey;
    expectedKeyVersion?: number;
  }): Promise<E2eeKeyRingHandle>;
  unwrapKeyRingFromRecovery(params: {
    blob: import('../domain/e2eeContracts').RecoveryKeyBlob;
    accountIdHash: string;
    recoveryKey: string;
    expectedKeyVersion?: number;
  }): Promise<E2eeKeyRingHandle>;
}

export interface E2eeClientStatusSnapshot {
  readonly loading: boolean;
  readonly compatibility: import('../domain/e2eeContracts').E2eeBrowserCompatibilityReport | null;
  readonly serverState: import('../domain/e2eeContracts').E2eeAccountStateResponse | null;
  readonly localDeviceFingerprint: string | null;
  readonly localDeviceSas: string | null;
  readonly deviceKeypairPersisted: boolean;
  readonly unlockedKeyVersions: readonly number[];
  readonly readiness: import('../domain/e2eeContracts').SensitiveSyncReadinessResult;
}

export interface E2eeClientServicePort {
  getStatus(): E2eeClientStatusSnapshot;
  subscribe(listener: (status: E2eeClientStatusSnapshot) => void): () => void;
  isSensitiveSyncReady(): boolean;
  refreshState(
    account: import('../domain/premiumContracts').AuthenticatedAccount,
    deviceId: string,
  ): Promise<E2eeClientStatusSnapshot>;
  prepareInitialEnrollment(
    account: import('../domain/premiumContracts').AuthenticatedAccount,
    deviceId: string,
  ): Promise<{ recoveryKey: string; deviceFingerprint: string; deviceSas: string }>;
  completeInitialEnrollment(params: {
    account: import('../domain/premiumContracts').AuthenticatedAccount;
    deviceId: string;
    recoveryKey: string;
    userConfirmedSaved: boolean;
  }): Promise<E2eeClientStatusSnapshot>;
  requestDeviceEnrollment(
    account: import('../domain/premiumContracts').AuthenticatedAccount,
    deviceId: string,
  ): Promise<{
    device: import('../domain/e2eeContracts').E2eeDeviceRecord;
    deviceSas: string;
    status: E2eeClientStatusSnapshot;
  }>;
  approvePendingDevice(params: {
    account: import('../domain/premiumContracts').AuthenticatedAccount;
    approverDeviceId: string;
    targetDevice: import('../domain/e2eeContracts').E2eeDeviceRecord;
  }): Promise<E2eeClientStatusSnapshot>;
  recoverWithRecoveryKey(params: {
    account: import('../domain/premiumContracts').AuthenticatedAccount;
    deviceId: string;
    recoveryKey: string;
  }): Promise<E2eeClientStatusSnapshot>;
  prepareKeyRotationRecoveryKey(): string;
  rotateAccountKeys(params: {
    account: import('../domain/premiumContracts').AuthenticatedAccount;
    actorDeviceId: string;
    recoveryKey: string;
    userConfirmedSaved: boolean;
    rotationIdempotencyKey?: string;
  }): Promise<E2eeClientStatusSnapshot>;
  clearInMemoryState(options?: { deleteLocalDeviceKey?: boolean; deviceId?: string }): Promise<void>;
}

export interface PremiumPreferencesStorePort {
  loadState(): PremiumLocalState;
  saveState(patch: Partial<PremiumLocalState>): PremiumLocalState;
  subscribe(listener: (state: PremiumLocalState) => void): () => void;
  loadOutbox(): import('../domain/syncContracts').SyncMutationEnvelope[];
  saveOutbox(items: import('../domain/syncContracts').SyncMutationEnvelope[]): void;
  loadConflicts(): import('../domain/premiumContracts').LocalSyncConflictEntry[];
  saveConflicts(items: import('../domain/premiumContracts').LocalSyncConflictEntry[]): void;
  loadEntitySyncState(): Record<string, { version: number; hash: string }>;
  saveEntitySyncState(map: Record<string, { version: number; hash: string }>): void;
  attachE2eeKeyRing?(ring: E2eeKeyRingHandle): void;
  detachE2eeKeyRing?(): void;
  hasActiveE2eeKeyRing?(accountIdHash?: string): boolean;
  setRequireE2eeKeyRing?(required: boolean): void;
  encryptSensitivePayload(
    accountIdHash: string,
    entityType: 'reflection' | 'coach_conversation',
    entityId: string,
    syncEpoch: number,
    payload: Record<string, unknown>,
  ): Promise<import('../domain/syncContracts').EncryptedSyncEnvelope>;
  decryptSensitivePayload(
    envelope: import('../domain/syncContracts').EncryptedSyncEnvelope,
    expectedAad?: string,
  ): Promise<Record<string, unknown> | null>;
  clearCloudSyncMetadata(): void;
}

export interface PremiumBackendPort {
  getSession(): Promise<{
    authenticated: boolean;
    user: import('../domain/premiumContracts').AuthenticatedAccount | null;
    deviceId?: string | null;
    previewModeFreeForAll: boolean;
  }>;
  register(params: {
    email: string;
    password: string;
    displayName: string;
    handle?: string;
    deviceId: string;
    deviceLabel: string;
    platform: import('../domain/premiumContracts').DevicePlatform;
    termsAcceptance?: import('../domain/legalConsent').TermsAcceptanceProof;
    birthYear?: number;
    birthMonth?: number;
    guardianConsentAttested?: boolean;
  }): Promise<{
    user: import('../domain/premiumContracts').AuthenticatedAccount;
    deviceId: string;
    previewModeFreeForAll: boolean;
  }>;
  login(params: {
    email: string;
    password: string;
    deviceId: string;
    deviceLabel: string;
    platform: import('../domain/premiumContracts').DevicePlatform;
  }): Promise<{
    user: import('../domain/premiumContracts').AuthenticatedAccount;
    deviceId: string;
    previewModeFreeForAll: boolean;
  }>;
  logout(): Promise<void>;
  updateAccountProfile(patch: {
    displayName?: string;
    publicBio?: string;
    equippedBadgeId?: string | null;
    healthDataSyncConsented?: boolean;
    leaderboardOptedIn?: boolean;
  }): Promise<import('../domain/premiumContracts').AuthenticatedAccount>;
  getEntitlements(): Promise<{
    entitlement: import('../domain/premiumContracts').ServerEntitlementSnapshot | null;
    paymentIntegrationStatus: string;
    note: string;
  }>;
  listSessions?(): Promise<import('../domain/premiumContracts').AuthenticatedSessionInfo[]>;
  revokeAllOtherSessions?(): Promise<{ revokedOtherSessions: number }>;
  requestEmailVerification?(email: string): Promise<{ requested: boolean; expiresAtIso: string }>;
  confirmEmailVerification?(token: string): Promise<{ verified: boolean }>;
  requestPasswordRecovery?(email: string): Promise<{ requested: boolean; expiresAtIso: string }>;
  confirmPasswordRecovery?(params: {
    token: string;
    newPassword: string;
  }): Promise<{ passwordReset: boolean }>;
  listDevices(): Promise<import('../domain/premiumContracts').RegisteredDeviceInfo[]>;
  registerDevice(params: {
    deviceId: string;
    label: string;
    platform: import('../domain/premiumContracts').DevicePlatform;
  }): Promise<import('../domain/premiumContracts').RegisteredDeviceInfo>;
  revokeDevice(
    deviceId: string,
  ): Promise<import('../domain/premiumContracts').DeviceRevokeResponse | void>;
  exportCloudAccount(): Promise<import('../domain/premiumContracts').CloudAccountExportPayload>;
  deleteCloudAccount(): Promise<import('../domain/premiumContracts').AccountDeletionResponse>;

  // Paid Monthly Billing & Customer Portal
  getBillingConfig?(): Promise<{ billing: import('../domain/premiumContracts').BillingPublicConfig }>;
  createBillingCheckout?(params?: {
    returnUrl?: string;
    premiumAgeDeclaration?: import('../domain/eligibility').PremiumAgeOfMajorityDeclaration;
  }): Promise<{ checkoutUrl: string; sessionId: string; provider: string }>;
  createBillingPortal?(params?: { returnUrl?: string }): Promise<{ portalUrl: string; provider: string }>;

  // Premium Cloud Backup & Restore
  listCloudBackups?(limit?: number): Promise<{ backups: import('../domain/premiumContracts').CloudBackupMetadata[] }>;
  createCloudBackup?(params: {
    deviceId: string;
    backupType: 'initial' | 'incremental';
    parentBackupId?: string | null;
    schemaVersion?: number;
    encrypted?: boolean;
    payload: Record<string, unknown>;
  }): Promise<{ backup: import('../domain/premiumContracts').CloudBackupMetadata }>;
  getCloudBackup?(
    backupId: string,
    options?: { preview?: boolean },
  ): Promise<{ backup: import('../domain/premiumContracts').CloudBackupRestorePayload | (import('../domain/premiumContracts').CloudBackupMetadata & { integrityVerified: boolean }) }>;
  deleteCloudBackup?(backupId: string): Promise<{ deleted: boolean; backupId: string }>;

  // Cross-Device E2EE Key Lifecycle (Window 3)
  bootstrapE2ee?(params: {
    deviceId: string;
    publicKeyJwk: import('../domain/e2eeContracts').E2eePublicKeyJwk;
    publicKeyFingerprint: string;
    selfWrappedKey: import('../domain/e2eeContracts').DeviceWrappedKeyEnvelope;
    recoveryBlob: import('../domain/e2eeContracts').RecoveryKeyBlob;
    recoveryVerifierHash: string;
  }): Promise<{
    initialized: boolean;
    keyVersion: number;
    keyId: string;
    stateVersion: number;
    idempotentReplay: boolean;
  }>;
  getE2eeState?(deviceId?: string): Promise<import('../domain/e2eeContracts').E2eeAccountStateResponse>;
  requestE2eeDeviceEnrollment?(params: {
    deviceId: string;
    publicKeyJwk: import('../domain/e2eeContracts').E2eePublicKeyJwk;
    publicKeyFingerprint: string;
  }): Promise<{
    device: import('../domain/e2eeContracts').E2eeDeviceRecord;
    idempotentReplay: boolean;
  }>;
  approveE2eeDeviceEnrollment?(params: {
    approverDeviceId: string;
    targetDeviceId: string;
    wrappedKey: import('../domain/e2eeContracts').DeviceWrappedKeyEnvelope;
    expectedStateVersion?: number;
  }): Promise<{
    device: import('../domain/e2eeContracts').E2eeDeviceRecord;
    stateVersion: number;
    idempotentReplay: boolean;
  }>;
  getE2eeRecoveryBlob?(deviceId?: string): Promise<{
    recoveryBlob: import('../domain/e2eeContracts').RecoveryKeyBlob;
    currentKeyVersion: number;
    stateVersion: number;
  }>;
  recoverE2eeDevice?(params: {
    deviceId: string;
    publicKeyJwk: import('../domain/e2eeContracts').E2eePublicKeyJwk;
    publicKeyFingerprint: string;
    selfWrappedKey: import('../domain/e2eeContracts').DeviceWrappedKeyEnvelope;
    recoveryVerifier: string;
  }): Promise<{
    device: import('../domain/e2eeContracts').E2eeDeviceRecord;
    keyVersion: number;
    stateVersion: number;
    idempotentReplay: boolean;
  }>;
  rotateE2eeKeys?(params: {
    actorDeviceId: string;
    expectedKeyVersion: number;
    expectedStateVersion: number;
    newKeyId: string;
    wrappedKeys: readonly import('../domain/e2eeContracts').DeviceWrappedKeyEnvelope[];
    recoveryBlob: import('../domain/e2eeContracts').RecoveryKeyBlob;
    recoveryVerifierHash: string;
    rotationIdempotencyKey?: string;
  }): Promise<{
    keyVersion: number;
    keyId: string;
    stateVersion: number;
    rotationRequired: boolean;
    idempotentReplay: boolean;
  }>;

  pushSyncBatch(
    batch: import('../domain/syncContracts').SyncPushBatchRequest,
  ): Promise<import('../domain/premiumContracts').SyncPushResponse>;
  pullSyncPage(params: {
    deviceId: string;
    syncEpoch: number;
    afterServerSeq: number;
    snapshotHighWatermarkSeq?: number;
    pageSize?: number;
  }): Promise<import('../domain/syncContracts').SyncPullResponse>;
  getSyncStatus(): Promise<{
    syncEpoch: number;
    maxServerSeq: number;
    totalSyncedRecords: number;
    xpLedgerCount: number;
    sensitiveRecordCount: number;
    devices: import('../domain/premiumContracts').RegisteredDeviceInfo[];
  }>;

  getLeaderboard(params: {
    period: import('../domain/premiumContracts').LeaderboardPeriod;
    page?: number;
    pageSize?: number;
  }): Promise<import('../domain/premiumContracts').LeaderboardPageResponse>;

  listCommunityPosts(params: {
    page?: number;
    pageSize?: number;
    category?: string;
  }): Promise<import('../domain/premiumContracts').CommunityFeedResponse>;
  getCommunityPostDetail(
    postId: string,
    commentsPage?: number,
  ): Promise<import('../domain/premiumContracts').CommunityPostDetailResponse>;
  createCommunityPost(params: {
    category: import('../domain/premiumContracts').CommunityPostCategory;
    title: string;
    body: string;
  }): Promise<import('../domain/premiumContracts').CommunityPostRecord>;
  updateCommunityPost(
    postId: string,
    patch: { title?: string; body?: string; category?: import('../domain/premiumContracts').CommunityPostCategory },
  ): Promise<import('../domain/premiumContracts').CommunityPostRecord>;
  deleteCommunityPost(postId: string): Promise<void>;
  createCommunityComment(
    postId: string,
    body: string,
  ): Promise<import('../domain/premiumContracts').CommunityCommentRecord>;
  updateCommunityComment(
    commentId: string,
    body: string,
  ): Promise<import('../domain/premiumContracts').CommunityCommentRecord>;
  deleteCommunityComment(commentId: string): Promise<void>;
  reportCommunityContent(params: {
    targetType: 'post' | 'comment';
    targetId: string;
    reason: import('../domain/premiumContracts').CommunityReportReason;
    details?: string;
  }): Promise<{ reportId: string; targetAutoHidden: boolean; alreadyReported: boolean; brigadingDetected: boolean }>;
  acceptCommunityGuidelines(): Promise<{
    guidelinesAcceptedAtIso: string;
    screeningNoticeShownAtIso?: string | null;
    aiModerationConsentedAtIso: string | null;
  }>;
  getCommunityStanding(): Promise<import('../domain/premiumContracts').CommunityStanding>;
  acknowledgeCommunityScreeningNotice(): Promise<{ screeningNoticeShownAtIso: string }>;
  listCommunityBlocks(): Promise<import('../domain/premiumContracts').CommunityBlock[]>;
  blockCommunityUser(blockedUserId: string): Promise<{ blockId: string }>;
  unblockCommunityUser(blockedUserId: string): Promise<{ removed: boolean }>;
  submitCommunityAppeal(
    strikeIdOrParams:
      | string
      | {
          strikeId?: string;
          targetType?: 'post' | 'comment';
          mappedCategory?: string;
          reason?: string;
        },
    reason?: string,
  ): Promise<{ appealId: string; strikeId: string | null }>;
  reportLeaderboardNickname(params: {
    targetUserId: string;
    reason: import('../domain/premiumContracts').CommunityReportReason;
    details?: string;
  }): Promise<{ reportId: string }>;
  getPublicCommunityProfile(
    handle: string,
  ): Promise<import('../domain/premiumContracts').PublicCommunityProfile>;
}

export interface AdAvailabilityPort {
  getConfig(consentGranted: boolean): import('../domain/adContracts').AdSenseSlotConfig;
  probeAvailability(params: {
    consentGranted: boolean;
    placementId?: import('../domain/adContracts').AdPlacementId;
  }): Promise<import('../domain/adContracts').AdBlockClassification>;
}

export interface ThirdPartyAIDisclosureGatePort {
  setConsentRecords(
    records: import('../domain/permissions').ThirdPartyDisclosureMap | undefined,
  ): void;
  setProviderEligibility?(
    records: Record<string, import('../domain/eligibility').ProviderEligibilityDeclaration> | undefined,
  ): void;
  getProviderEligibility?(
    providerKey: string,
  ): import('../domain/eligibility').ProviderEligibilityDeclaration | null;
  /** @deprecated Use setProviderEligibility. */
  setCustomProviderEligibility?(
    records: Record<string, import('../domain/eligibility').ProviderEligibilityDeclaration> | undefined,
  ): void;
  /** @deprecated Use getProviderEligibility. */
  getCustomProviderEligibility?(
    providerKey: string,
  ): import('../domain/eligibility').ProviderEligibilityDeclaration | null;
  evaluateAIProviderEligibility?(
    provider: import('../domain/permissions').ProviderIdentityInput,
    feature?: import('../domain/eligibility').PlatformFeatureId,
  ): import('../domain/eligibility').CombinedEligibilityDecision;
  assertAIProviderEligible?(
    provider: import('../domain/permissions').ProviderIdentityInput,
    feature?: import('../domain/eligibility').PlatformFeatureId,
  ): void;
  isAllowed(
    provider: import('../domain/permissions').ProviderIdentityInput,
    purpose: import('../domain/permissions').ThirdPartyDisclosurePurpose,
    feature?: import('../domain/eligibility').PlatformFeatureId,
  ): boolean;
  assertAllowed(
    provider: import('../domain/permissions').ProviderIdentityInput,
    purpose: import('../domain/permissions').ThirdPartyDisclosurePurpose,
    feature?: import('../domain/eligibility').PlatformFeatureId,
  ): void;
}

export interface SyncRunOutcome {
  readonly pushedCount: number;
  readonly replayedCount?: number;
  readonly pulledCount: number;
  readonly conflictCount: number;
  readonly xpConflictCount?: number;
  readonly serverSeq: number;
  readonly syncEpoch: number;
  readonly syncedAtIso: string;
  readonly recoveredViaCleanPull?: boolean;
  readonly skippedBecauseLocked?: boolean;
  readonly abortedBecauseLockLost?: boolean;
  readonly haltedReason?: string;
}

export interface PremiumServicePort {
  getLocalState(): PremiumLocalState;
  subscribeLocalState(listener: (state: PremiumLocalState) => void): () => void;
  setPremiumModeEnabled(enabled: boolean): PremiumLocalState;
  setAdConsentGranted(granted: boolean): PremiumLocalState;
  updateSyncConsents(patch: {
    multiDeviceSyncEnabled?: boolean;
    syncReflections?: boolean;
    syncCoachHistory?: boolean;
  }): PremiumLocalState;
  isSensitiveSyncReady?(): boolean;
  getOutboxCount(): number;
  getUnresolvedConflicts(): import('../domain/premiumContracts').LocalSyncConflictEntry[];
  getXpConflicts?(): import('../domain/syncEngineContracts').XpIntegrityConflictEntry[];
  acknowledgeXpConflict?(conflictId: string): Promise<import('../domain/syncEngineContracts').XpIntegrityConflictEntry[]>;
  getSyncUiStatus?(params?: {
    authenticated?: boolean;
    isOnline?: boolean;
  }): import('../domain/syncEngineContracts').SyncUserFacingStatus;
  subscribeSyncUiStatus?(listener: (status: import('../domain/syncEngineContracts').SyncUserFacingStatus) => void): () => void;
  activateDeviceForSync?(account: import('../domain/premiumContracts').AuthenticatedAccount): Promise<import('../domain/premiumContracts').RegisteredDeviceInfo>;
  checkSession(): Promise<{
    authenticated: boolean;
    user: import('../domain/premiumContracts').AuthenticatedAccount | null;
    deviceId?: string | null;
    previewModeFreeForAll: boolean;
  }>;
  registerAccount(params: {
    email: string;
    password: string;
    displayName: string;
    handle?: string;
    platform?: import('../domain/premiumContracts').DevicePlatform;
    termsAcceptance?: import('../domain/legalConsent').TermsAcceptanceProof;
    birthYear?: number;
    birthMonth?: number;
    guardianConsentAttested?: boolean;
  }): Promise<{
    user: import('../domain/premiumContracts').AuthenticatedAccount;
    deviceId: string;
    previewModeFreeForAll: boolean;
  }>;
  loginAccount(params: {
    email: string;
    password: string;
    platform?: import('../domain/premiumContracts').DevicePlatform;
  }): Promise<{
    user: import('../domain/premiumContracts').AuthenticatedAccount;
    deviceId: string;
    previewModeFreeForAll: boolean;
  }>;
  logoutAccount(): Promise<void>;
  syncPublicProfileMetadata(patch: {
    displayName?: string;
    publicBio?: string;
    equippedBadgeId?: string | null;
    healthDataSyncConsented?: boolean;
    leaderboardOptedIn?: boolean;
  }): Promise<import('../domain/premiumContracts').AuthenticatedAccount>;
  getEntitlements(): Promise<{
    entitlement: import('../domain/premiumContracts').ServerEntitlementSnapshot | null;
    paymentIntegrationStatus: string;
    note: string;
  }>;
  listSessions?(): Promise<import('../domain/premiumContracts').AuthenticatedSessionInfo[]>;
  revokeAllOtherSessions?(): Promise<{ revokedOtherSessions: number }>;
  requestEmailVerification?(email: string): Promise<{ requested: boolean; expiresAtIso: string }>;
  confirmEmailVerification?(token: string): Promise<{ verified: boolean }>;
  requestPasswordRecovery?(email: string): Promise<{ requested: boolean; expiresAtIso: string }>;
  confirmPasswordRecovery?(params: {
    token: string;
    newPassword: string;
  }): Promise<{ passwordReset: boolean }>;
  listDevices(): Promise<import('../domain/premiumContracts').RegisteredDeviceInfo[]>;
  revokeDevice(
    deviceId: string,
  ): Promise<import('../domain/premiumContracts').DeviceRevokeResponse | void>;
  exportCloudAccount(): Promise<import('../domain/premiumContracts').CloudAccountExportPayload>;
  deleteCloudAccount(): Promise<import('../domain/premiumContracts').AccountDeletionResponse>;
  getBillingConfig?(): Promise<import('../domain/premiumContracts').BillingPublicConfig | null>;
  createBillingCheckout?(params?: {
    returnUrl?: string;
    premiumAgeDeclaration?: import('../domain/eligibility').PremiumAgeOfMajorityDeclaration;
  }): Promise<{ checkoutUrl: string; sessionId: string; provider: string }>;
  createBillingPortal?(returnUrl?: string): Promise<{ portalUrl: string; provider: string }>;
  listCloudBackups?(limit?: number): Promise<import('../domain/premiumContracts').CloudBackupMetadata[]>;
  createCloudBackup?(params: {
    backupType: 'initial' | 'incremental';
    parentBackupId?: string | null;
    schemaVersion?: number;
    encrypted?: boolean;
    payload: Record<string, unknown>;
  }): Promise<import('../domain/premiumContracts').CloudBackupMetadata>;
  getCloudBackup?(
    backupId: string,
    options?: { preview?: boolean },
  ): Promise<import('../domain/premiumContracts').CloudBackupRestorePayload | (import('../domain/premiumContracts').CloudBackupMetadata & { integrityVerified: boolean })>;
  deleteCloudBackup?(backupId: string): Promise<{ deleted: boolean; backupId: string }>;
  runSyncNow(
    account: import('../domain/premiumContracts').AuthenticatedAccount,
    options?: { manualResume?: boolean; pageSize?: number },
  ): Promise<SyncRunOutcome>;
  resumeRetryExhaustedSync?(
    account: import('../domain/premiumContracts').AuthenticatedAccount,
  ): Promise<SyncRunOutcome>;
  resolveManualConflict(
    account: import('../domain/premiumContracts').AuthenticatedAccount,
    conflictId: string,
    choice: 'keep_local' | 'keep_server',
    customMergedPayload?: Record<string, unknown>,
  ): Promise<import('../domain/premiumContracts').LocalSyncConflictEntry[]>;
  hydrateSyncState?(): Promise<void>;
  getLeaderboard(params: {
    period: import('../domain/premiumContracts').LeaderboardPeriod;
    page?: number;
    pageSize?: number;
  }): Promise<import('../domain/premiumContracts').LeaderboardPageResponse>;
  listCommunityPosts(params: {
    page?: number;
    pageSize?: number;
    category?: string;
  }): Promise<import('../domain/premiumContracts').CommunityFeedResponse>;
  getCommunityPostDetail(
    postId: string,
    commentsPage?: number,
  ): Promise<import('../domain/premiumContracts').CommunityPostDetailResponse>;
  createCommunityPost(params: {
    category: import('../domain/premiumContracts').CommunityPostCategory;
    title: string;
    body: string;
  }): Promise<import('../domain/premiumContracts').CommunityPostRecord>;
  updateCommunityPost(
    postId: string,
    patch: { title?: string; body?: string; category?: import('../domain/premiumContracts').CommunityPostCategory },
  ): Promise<import('../domain/premiumContracts').CommunityPostRecord>;
  deleteCommunityPost(postId: string): Promise<void>;
  createCommunityComment(
    postId: string,
    body: string,
  ): Promise<import('../domain/premiumContracts').CommunityCommentRecord>;
  updateCommunityComment(
    commentId: string,
    body: string,
  ): Promise<import('../domain/premiumContracts').CommunityCommentRecord>;
  deleteCommunityComment(commentId: string): Promise<void>;
  reportCommunityContent(params: {
    targetType: 'post' | 'comment';
    targetId: string;
    reason: import('../domain/premiumContracts').CommunityReportReason;
    details?: string;
  }): Promise<{ reportId: string; targetAutoHidden: boolean; alreadyReported: boolean; brigadingDetected: boolean }>;
  acceptCommunityGuidelines(): Promise<{
    guidelinesAcceptedAtIso: string;
    screeningNoticeShownAtIso?: string | null;
    aiModerationConsentedAtIso: string | null;
  }>;
  getCommunityStanding(): Promise<import('../domain/premiumContracts').CommunityStanding>;
  acknowledgeCommunityScreeningNotice(): Promise<{ screeningNoticeShownAtIso: string }>;
  listCommunityBlocks(): Promise<import('../domain/premiumContracts').CommunityBlock[]>;
  blockCommunityUser(blockedUserId: string): Promise<{ blockId: string }>;
  unblockCommunityUser(blockedUserId: string): Promise<{ removed: boolean }>;
  submitCommunityAppeal(
    strikeIdOrParams:
      | string
      | {
          strikeId?: string;
          targetType?: 'post' | 'comment';
          mappedCategory?: string;
          reason?: string;
        },
    reason?: string,
  ): Promise<{ appealId: string; strikeId: string | null }>;
  reportLeaderboardNickname(params: {
    targetUserId: string;
    reason: import('../domain/premiumContracts').CommunityReportReason;
    details?: string;
  }): Promise<{ reportId: string }>;
  getPublicCommunityProfile(
    handle: string,
  ): Promise<import('../domain/premiumContracts').PublicCommunityProfile>;
}

export interface LegalConsentStorePort {
  loadState(): import('../domain/legalConsent').LegalConsentState;
  saveState(
    state: import('../domain/legalConsent').LegalConsentState,
  ): import('../domain/legalConsent').LegalConsentState;
  subscribe(
    listener: (state: import('../domain/legalConsent').LegalConsentState) => void,
  ): () => void;
  dispose(): void;
}

export interface LegalConsentServicePort {
  getState(): import('../domain/legalConsent').LegalConsentState;
  getCatalog(): readonly import('../domain/legalConsent').LegalPolicyDefinition[];
  evaluateTerms(): import('../domain/legalConsent').TermsAcceptanceEvaluation;
  acceptTerms(
    acceptanceType: import('../domain/legalConsent').AcceptanceType,
    acceptedAtIso?: string,
  ): import('../domain/legalConsent').LegalConsentState;
  acknowledgePrivacy(
    acceptedAtIso?: string,
  ): import('../domain/legalConsent').LegalConsentState;
  subscribe(
    listener: (state: import('../domain/legalConsent').LegalConsentState) => void,
  ): () => void;
  dispose(): void;
}

export interface EligibilitySyncPort {
  broadcast(state: {
    providerEligibility?: Record<string, import('../domain/eligibility').ProviderEligibilityDeclaration>;
    aiDisclosures?: import('../domain/permissions').ThirdPartyDisclosureMap;
  }): void;
  subscribe(
    listener: (state: {
      providerEligibility: Record<string, import('../domain/eligibility').ProviderEligibilityDeclaration>;
      aiDisclosures: import('../domain/permissions').ThirdPartyDisclosureMap;
      updatedAtIso: string;
    }) => void,
  ): () => void;
}

export interface PwaLifecyclePort {
  getUpdateState(): import('../domain/pwaContracts').PwaUpdateState;
  subscribeUpdateState(
    listener: (state: import('../domain/pwaContracts').PwaUpdateState) => void,
  ): () => void;
  start(): void;
  checkForUpdate(): Promise<boolean>;
  applyUpdate(): Promise<void>;
  dismissUpdatePrompt(): void;
  getStoragePersistenceInfo(): Promise<import('../domain/pwaContracts').StoragePersistenceInfo>;
  requestStoragePersistence(): Promise<boolean>;
  purgeNonStaticCachesOnLogout(): Promise<number>;
  dispose(): void;
}

/**
 * Platform-aware installation experience port (L2 infrastructure adapter).
 * Kept strictly separate from authentication, entitlement, and Premium state.
 */
export interface PwaInstallPort {
  getInstallState(): import('../domain/pwaContracts').PwaInstallState;
  subscribeInstallState(
    listener: (state: import('../domain/pwaContracts').PwaInstallState) => void,
  ): () => void;
  start(): void;
  promptInstall(): Promise<import('../domain/pwaContracts').PwaInstallOutcome>;
  dismissPromotion(): void;
  dispose(): void;
}

export interface AppServices {
  repository: MeridianRepository;
  xpService: XPServicePort;
  xpSync: XPSyncServicePort;
  aiService: AIService;
  calibrationService: CalibrationServicePort;
  personalContextEngine: PersonalContextEnginePort;
  coachActionService: CoachActionServicePort;
  capabilities: ProductCapabilityBoundaryPort;
  platform: PlatformCapabilityService;
  social: SocialService;
  sync: SyncEngine;
  ads: AdProviderAdapter;
  adAvailability: AdAvailabilityPort;
  /** Optional transmission-boundary disclosure gate; wired by the composition root. */
  aiDisclosureGate?: ThirdPartyAIDisclosureGatePort;
  /** Optional cross-tab local eligibility sync channel (zero network calls). */
  eligibilitySync?: EligibilitySyncPort;
  premiumService: PremiumServicePort;
  e2eeService?: E2eeClientServicePort;
  legalConsentService?: LegalConsentServicePort;
  /** Optional PWA Service Worker & storage lifecycle manager (L2 infrastructure). */
  pwaLifecycle?: PwaLifecyclePort;
  /** Optional platform-aware PWA installation controller (L2 infrastructure). */
  pwaInstall?: PwaInstallPort;
}
