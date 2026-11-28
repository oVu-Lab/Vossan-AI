import type { AIService } from './aiService';
import type { AdProviderAdapter } from '../domain/adContracts';
import type { PlatformCapabilityService } from '../domain/platformContracts';
import type { SocialService, SyncEngine } from '../domain/socialContracts';
import type {
  AIConversation,
  AIMessage,
  BreathingSession,
  CalendarEvent,
  Challenge,
  DistractionEntry,
  Exercise,
  FocusSession,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  MealEntry,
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

  seedStarterSampleData(): Promise<AppDataSnapshot>;
  replaceAllData(snapshot: Partial<AppDataSnapshot>): Promise<AppDataSnapshot>;
  resetAllData(): Promise<AppDataSnapshot>;
}

export type { LocalRoutingStore } from '../domain/aiContracts';

export interface AppServices {
  repository: MeridianRepository;
  aiService: AIService;
  platform: PlatformCapabilityService;
  social: SocialService;
  sync: SyncEngine;
  ads: AdProviderAdapter;
}


