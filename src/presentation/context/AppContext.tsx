import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AppDataSnapshot, AppServices, CalibrationApplyResult } from '../../application/ports';
import type { CalibrationResult } from '../../domain/calibrationSchemas';
import type {
  AccentPalette,
  AIConversation,
  AIMessage,
  BreathingSession,
  CalendarEvent,
  CalibrationSessionState,
  Challenge,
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
  OutfitEntry,
  ProgressSnapshot,
  Reflection,
  SocialSession,
  Task,
  ThemeMode,
  UserPreferences,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
  WorkoutTemplate,
} from '../../domain/types';
import {
  calculateLevelInfo,
  evaluateNewAchievements,
  getXpForAction,
  type LevelInfo,
  type XPActionType,
} from '../../domain/gamification';
import { toDateKey } from '../../domain/dates';
import { playInterfaceSound } from '../design-system/sound';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'celebration' | 'error';
}

export interface AppContextValue {
  services: AppServices;
  data: AppDataSnapshot | null;
  loading: boolean;
  error: string | null;
  levelInfo: LevelInfo;
  ascensionTriggerId: number;
  toasts: ToastItem[];
  levelUpBanner: { level: number; title: string } | null;
  dismissLevelUp: () => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  refreshData: () => Promise<void>;

  // Core state-mutating actions wired to IndexedDB + XP/Achievement engine
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setAccent: (accent: AccentPalette) => Promise<void>;

  saveHabit: (habit: Habit) => Promise<void>;
  deleteHabit: (habitId: string) => Promise<void>;
  logHabitProgress: (habit: Habit, dateKey: string, value: number, note?: string) => Promise<void>;
  useStreakShield: (habitId: string, dateKey: string) => Promise<boolean>;

  saveGoal: (goal: Goal) => Promise<void>;
  deleteGoal: (goalId: string) => Promise<void>;
  saveMilestone: (milestone: GoalMilestone) => Promise<void>;
  toggleMilestone: (milestone: GoalMilestone) => Promise<void>;
  deleteMilestone: (milestoneId: string) => Promise<void>;

  saveTask: (task: Task) => Promise<void>;
  bulkSaveTasks: (tasks: Task[]) => Promise<void>;
  toggleTask: (task: Task) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;

  saveCalendarEvent: (event: CalendarEvent) => Promise<void>;
  deleteCalendarEvent: (id: string) => Promise<void>;

  saveExercise: (exercise: Exercise) => Promise<void>;
  saveWorkoutTemplate: (template: WorkoutTemplate) => Promise<void>;
  deleteWorkoutTemplate: (id: string) => Promise<void>;
  logWorkoutSession: (session: WorkoutSession) => Promise<void>;
  deleteWorkoutSession: (id: string) => Promise<void>;

  saveMeal: (meal: MealEntry) => Promise<void>;
  deleteMeal: (id: string) => Promise<void>;

  logFocusSession: (session: FocusSession) => Promise<void>;
  logDistraction: (entry: DistractionEntry) => Promise<void>;
  saveFocusSettings: (settings: FocusSettings) => Promise<void>;

  saveReflection: (reflection: Reflection) => Promise<void>;
  deleteReflection: (id: string) => Promise<void>;

  saveConversation: (conv: AIConversation) => Promise<void>;
  deleteConversation: (convId: string) => Promise<void>;
  saveMessage: (msg: AIMessage) => Promise<void>;
  clearAIHistory: () => Promise<void>;

  saveSocialSession: (session: SocialSession, isCompletion?: boolean) => Promise<void>;
  deleteSocialSession: (id: string) => Promise<void>;

  saveWellnessEntry: (entry: WellnessEntry) => Promise<void>;
  deleteWellnessEntry: (id: string) => Promise<void>;

  saveOutfitEntry: (entry: OutfitEntry) => Promise<void>;
  deleteOutfitEntry: (id: string) => Promise<void>;

  logBreathingSession: (session: BreathingSession) => Promise<void>;

  saveChallenge: (challenge: Challenge) => Promise<void>;
  incrementChallenge: (challenge: Challenge) => Promise<void>;
  deleteChallenge: (id: string) => Promise<void>;

  saveProgressSnapshot: (snapshot: ProgressSnapshot) => Promise<void>;

  applyCalibrationPlan: (
    session: CalibrationSessionState,
    plan: CalibrationResult,
  ) => Promise<CalibrationApplyResult>;
  refreshDailyAffirmation: (forceRefresh?: boolean) => Promise<DailyAffirmation | null>;

  loadSampleData: () => Promise<void>;
  importSnapshot: (partial: Partial<AppDataSnapshot>) => Promise<void>;
  resetAllData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ services: AppServices; children: React.ReactNode }> = ({
  services,
  children,
}) => {
  const [data, setData] = useState<AppDataSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [levelUpBanner, setLevelUpBanner] = useState<{ level: number; title: string } | null>(null);
  const [ascensionTriggerId, setAscensionTriggerId] = useState(0);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshData = useCallback(async () => {
    const snap = await services.repository.loadAll();
    setData(snap);
  }, [services]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const snap = await services.repository.initialize();
        if (active) {
          setData(snap);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to open local Meridian storage.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [services]);

  // Apply theme & accent tokens to documentElement
  useEffect(() => {
    const theme = data?.preferences.theme ?? 'dark';
    const accent = data?.preferences.accent ?? 'pine';
    const root = document.documentElement;

    const applyDark = (isDark: boolean) => {
      root.classList.toggle('dark', isDark);
    };

    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      applyDark(mq.matches);
      const handler = (e: MediaQueryListEvent) => applyDark(e.matches);
      mq.addEventListener('change', handler);
      root.dataset.accent = accent;
      return () => mq.removeEventListener('change', handler);
    }

    applyDark(theme === 'dark');
    root.dataset.accent = accent;
    return undefined;
  }, [data?.preferences.theme, data?.preferences.accent]);

  // Centralized XP + achievement reward pipeline
  const awardProgression = useCallback(
    async (action: XPActionType, customXp?: number, silent = false) => {
      const snap = await services.repository.loadAll();
      const prevLevel = calculateLevelInfo(snap.profile.xp).level;
      let earned = getXpForAction(action, customXp);

      const newlyUnlocked = evaluateNewAchievements({
        habitLogs: snap.habitLogs,
        tasks: snap.tasks,
        focusSessions: snap.focusSessions,
        reflections: snap.reflections,
        goals: snap.goals,
        workouts: snap.workoutSessions,
        socialSessions: snap.socialSessions,
        breathingSessions: snap.breathingSessions,
        challenges: snap.challenges,
        existing: snap.userAchievements,
      });

      if (newlyUnlocked.length > 0) {
        const now = new Date().toISOString();
        await services.repository.unlockAchievements(
          newlyUnlocked.map((a) => ({ id: a.id, unlockedAt: now })),
        );
        for (const ach of newlyUnlocked) {
          earned += ach.xpReward;
          pushToast({
            title: `Achievement Unlocked: ${ach.title}`,
            description: `+${ach.xpReward} XP · ${ach.description}`,
            tone: 'celebration',
          });
        }
      }

      const nextXp = snap.profile.xp + earned;
      const updatedProfile: UserProfile = {
        ...snap.profile,
        xp: nextXp,
        updatedAt: new Date().toISOString(),
      };
      await services.repository.saveProfile(updatedProfile);

      const nextLevel = calculateLevelInfo(nextXp);
      if (nextLevel.level > prevLevel) {
        playInterfaceSound('levelUp');
        setAscensionTriggerId((n) => n + 1);
        setLevelUpBanner({ level: nextLevel.level, title: nextLevel.title });
      } else if (newlyUnlocked.length > 0) {
        playInterfaceSound('complete');
      } else if (!silent && earned > 0) {
        playInterfaceSound('xp');
        pushToast({ title: `+${earned} XP earned`, tone: 'success' });
      }

      const fresh = await services.repository.loadAll();
      setData(fresh);
    },
    [services, pushToast],
  );

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const snap = await services.repository.loadAll();
      await services.repository.saveProfile({
        ...snap.profile,
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      await refreshData();
    },
    [services, refreshData],
  );

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const snap = await services.repository.loadAll();
      await services.repository.savePreferences({
        ...snap.preferences,
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      await refreshData();
    },
    [services, refreshData],
  );

  const setTheme = useCallback((theme: ThemeMode) => updatePreferences({ theme }), [updatePreferences]);
  const setAccent = useCallback((accent: AccentPalette) => updatePreferences({ accent }), [updatePreferences]);

  const saveHabit = useCallback(
    async (habit: Habit) => {
      await services.repository.upsertHabit(habit);
      await refreshData();
    },
    [services, refreshData],
  );

  const deleteHabit = useCallback(
    async (habitId: string) => {
      await services.repository.deleteHabit(habitId);
      await refreshData();
    },
    [services, refreshData],
  );

  const logHabitProgress = useCallback(
    async (habit: Habit, dateKey: string, value: number, note?: string) => {
      const snap = await services.repository.loadAll();
      const existing = snap.habitLogs.find((l) => l.habitId === habit.id && l.date === dateKey);
      const wasCompleted = Boolean(existing?.completed);
      const nowCompleted = value >= habit.targetValue;

      const log: HabitLog = {
        id: existing?.id ?? `hlog-${habit.id}-${dateKey}`,
        habitId: habit.id,
        date: dateKey,
        value: Math.max(0, value),
        completed: nowCompleted,
        shieldUsed: existing?.shieldUsed,
        note: note ?? existing?.note,
        updatedAt: new Date().toISOString(),
      };
      await services.repository.upsertHabitLog(log);

      if (!wasCompleted && nowCompleted) {
        await awardProgression('habitComplete');
      } else {
        await refreshData();
      }
    },
    [services, awardProgression, refreshData],
  );

  const useStreakShield = useCallback(
    async (habitId: string, dateKey: string) => {
      const snap = await services.repository.loadAll();
      if (snap.profile.streakShields <= 0) {
        pushToast({ title: 'No streak shields available', tone: 'error' });
        return false;
      }
      const existing = snap.habitLogs.find((l) => l.habitId === habitId && l.date === dateKey);
      await services.repository.upsertHabitLog({
        id: existing?.id ?? `hlog-${habitId}-${dateKey}`,
        habitId,
        date: dateKey,
        value: existing?.value ?? 0,
        completed: existing?.completed ?? false,
        shieldUsed: true,
        note: 'Streak protection applied',
        updatedAt: new Date().toISOString(),
      });
      await services.repository.saveProfile({
        ...snap.profile,
        streakShields: snap.profile.streakShields - 1,
        updatedAt: new Date().toISOString(),
      });
      pushToast({ title: 'Streak shield applied', description: `Protected ${dateKey} calmly.`, tone: 'info' });
      await refreshData();
      return true;
    },
    [services, pushToast, refreshData],
  );

  const saveGoal = useCallback(
    async (goal: Goal) => {
      const snap = await services.repository.loadAll();
      const prev = snap.goals.find((g) => g.id === goal.id);
      await services.repository.upsertGoal(goal);
      if (prev?.status !== 'completed' && goal.status === 'completed') {
        await awardProgression('goalComplete');
      } else {
        await refreshData();
      }
    },
    [services, awardProgression, refreshData],
  );

  const deleteGoal = useCallback(
    async (goalId: string) => {
      await services.repository.deleteGoal(goalId);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveMilestone = useCallback(
    async (milestone: GoalMilestone) => {
      await services.repository.upsertMilestone(milestone);
      await refreshData();
    },
    [services, refreshData],
  );

  const toggleMilestone = useCallback(
    async (milestone: GoalMilestone) => {
      const next = { ...milestone, completed: !milestone.completed };
      await services.repository.upsertMilestone(next);
      if (next.completed) {
        await awardProgression('goalMilestoneComplete');
      } else {
        await refreshData();
      }
    },
    [services, awardProgression, refreshData],
  );

  const deleteMilestone = useCallback(
    async (milestoneId: string) => {
      await services.repository.deleteMilestone(milestoneId);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveTask = useCallback(
    async (task: Task) => {
      await services.repository.upsertTask(task);
      await refreshData();
    },
    [services, refreshData],
  );

  const bulkSaveTasks = useCallback(
    async (tasks: Task[]) => {
      await services.repository.bulkUpsertTasks(tasks);
      await refreshData();
    },
    [services, refreshData],
  );

  const toggleTask = useCallback(
    async (task: Task) => {
      const nowCompleted = !task.completed;
      await services.repository.upsertTask({
        ...task,
        completed: nowCompleted,
        completedAt: nowCompleted ? new Date().toISOString() : undefined,
        updatedAt: new Date().toISOString(),
      });
      if (nowCompleted) {
        await awardProgression('taskComplete');
      } else {
        await refreshData();
      }
    },
    [services, awardProgression, refreshData],
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      await services.repository.deleteTask(taskId);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveCalendarEvent = useCallback(
    async (event: CalendarEvent) => {
      await services.repository.upsertCalendarEvent(event);
      await refreshData();
    },
    [services, refreshData],
  );

  const deleteCalendarEvent = useCallback(
    async (id: string) => {
      await services.repository.deleteCalendarEvent(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveExercise = useCallback(
    async (exercise: Exercise) => {
      await services.repository.upsertExercise(exercise);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveWorkoutTemplate = useCallback(
    async (template: WorkoutTemplate) => {
      await services.repository.upsertWorkoutTemplate(template);
      await refreshData();
    },
    [services, refreshData],
  );

  const deleteWorkoutTemplate = useCallback(
    async (id: string) => {
      await services.repository.deleteWorkoutTemplate(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const logWorkoutSession = useCallback(
    async (session: WorkoutSession) => {
      await services.repository.upsertWorkoutSession(session);
      await awardProgression('workoutComplete');
    },
    [services, awardProgression],
  );

  const deleteWorkoutSession = useCallback(
    async (id: string) => {
      await services.repository.deleteWorkoutSession(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveMeal = useCallback(
    async (meal: MealEntry) => {
      await services.repository.upsertMeal(meal);
      await awardProgression('mealLogged', undefined, true);
      pushToast({ title: 'Meal saved to journal', tone: 'success' });
    },
    [services, awardProgression, pushToast],
  );

  const deleteMeal = useCallback(
    async (id: string) => {
      await services.repository.deleteMeal(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const logFocusSession = useCallback(
    async (session: FocusSession) => {
      await services.repository.upsertFocusSession(session);
      if (session.completed && session.mode !== 'break') {
        await awardProgression('focusSessionComplete');
      } else {
        await refreshData();
      }
    },
    [services, awardProgression, refreshData],
  );

  const logDistraction = useCallback(
    async (entry: DistractionEntry) => {
      await services.repository.upsertDistraction(entry);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveFocusSettings = useCallback(
    async (settings: FocusSettings) => {
      await services.repository.saveFocusSettings(settings);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveReflection = useCallback(
    async (reflection: Reflection) => {
      await services.repository.upsertReflection(reflection);
      await awardProgression('reflectionWritten');
    },
    [services, awardProgression],
  );

  const deleteReflection = useCallback(
    async (id: string) => {
      await services.repository.deleteReflection(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveConversation = useCallback(
    async (conv: AIConversation) => {
      await services.repository.upsertConversation(conv);
      await refreshData();
    },
    [services, refreshData],
  );

  const deleteConversation = useCallback(
    async (convId: string) => {
      await services.repository.deleteConversation(convId);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveMessage = useCallback(
    async (msg: AIMessage) => {
      await services.repository.upsertMessage(msg);
      await refreshData();
    },
    [services, refreshData],
  );

  const clearAIHistory = useCallback(async () => {
    await services.repository.clearAllAIHistory();
    await refreshData();
    pushToast({ title: 'AI conversation history cleared', tone: 'info' });
  }, [services, refreshData, pushToast]);

  const saveSocialSession = useCallback(
    async (session: SocialSession, isCompletion = false) => {
      await services.repository.upsertSocialSession(session);
      if (isCompletion) {
        await awardProgression('socialPracticeComplete');
      } else {
        await refreshData();
      }
    },
    [services, awardProgression, refreshData],
  );

  const deleteSocialSession = useCallback(
    async (id: string) => {
      await services.repository.deleteSocialSession(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveWellnessEntry = useCallback(
    async (entry: WellnessEntry) => {
      await services.repository.upsertWellnessEntry(entry);
      await refreshData();
      pushToast({ title: 'Ergonomic check-in saved', tone: 'success' });
    },
    [services, refreshData, pushToast],
  );

  const deleteWellnessEntry = useCallback(
    async (id: string) => {
      await services.repository.deleteWellnessEntry(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveOutfitEntry = useCallback(
    async (entry: OutfitEntry) => {
      await services.repository.upsertOutfitEntry(entry);
      await refreshData();
      pushToast({ title: 'Style feedback saved', tone: 'success' });
    },
    [services, refreshData, pushToast],
  );

  const deleteOutfitEntry = useCallback(
    async (id: string) => {
      await services.repository.deleteOutfitEntry(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const logBreathingSession = useCallback(
    async (session: BreathingSession) => {
      await services.repository.upsertBreathingSession(session);
      await awardProgression('breathingSessionComplete');
    },
    [services, awardProgression],
  );

  const saveChallenge = useCallback(
    async (challenge: Challenge) => {
      await services.repository.upsertChallenge(challenge);
      await refreshData();
    },
    [services, refreshData],
  );

  const incrementChallenge = useCallback(
    async (challenge: Challenge) => {
      if (challenge.completed) return;
      const nextCount = Math.min(challenge.targetCount, challenge.currentCount + 1);
      const isNowDone = nextCount >= challenge.targetCount;
      await services.repository.upsertChallenge({
        ...challenge,
        currentCount: nextCount,
        completed: isNowDone,
        completedAt: isNowDone ? toDateKey() : undefined,
      });
      if (isNowDone) {
        await awardProgression('challengeCompleteDefault', challenge.xpReward);
      } else {
        await refreshData();
        pushToast({ title: `Progress logged (${nextCount}/${challenge.targetCount})`, tone: 'info' });
      }
    },
    [services, awardProgression, refreshData, pushToast],
  );

  const deleteChallenge = useCallback(
    async (id: string) => {
      await services.repository.deleteChallenge(id);
      await refreshData();
    },
    [services, refreshData],
  );

  const saveProgressSnapshot = useCallback(
    async (snapshot: ProgressSnapshot) => {
      await services.repository.upsertProgressSnapshot(snapshot);
      await refreshData();
    },
    [services, refreshData],
  );

  const applyCalibrationPlan = useCallback(
    async (session: CalibrationSessionState, plan: CalibrationResult) => {
      const result = await services.calibrationService.initializeWorkspaceFromCalibration({
        session,
        plan,
      });
      setData(result.snapshot);
      if (result.applied) {
        playInterfaceSound('complete');
        pushToast({
          title: 'Meridian Workspace Initialized',
          description: 'Your calibrated goals, habits, and daily anchors are ready.',
          tone: 'celebration',
        });
      }
      return result;
    },
    [services, pushToast],
  );

  const refreshDailyAffirmation = useCallback(
    async (forceRefresh = false) => {
      const snap = await services.repository.loadAll();
      const item = await services.calibrationService.getOrGenerateDailyAffirmation({
        snapshot: snap,
        forceRefresh,
      });
      const fresh = await services.repository.loadAll();
      setData(fresh);
      return item;
    },
    [services],
  );

  const loadSampleData = useCallback(async () => {
    const snap = await services.repository.seedStarterSampleData();
    setData(snap);
    pushToast({ title: 'Starter sample data loaded', description: 'You can clear or edit any item anytime.', tone: 'info' });
  }, [services, pushToast]);

  const importSnapshot = useCallback(
    async (partial: Partial<AppDataSnapshot>) => {
      const snap = await services.repository.replaceAllData(partial);
      setData(snap);
      pushToast({ title: 'Backup imported successfully', tone: 'success' });
    },
    [services, pushToast],
  );

  const resetAllData = useCallback(async () => {
    const snap = await services.repository.resetAllData();
    setData(snap);
    pushToast({ title: 'All local data cleared', tone: 'info' });
  }, [services, pushToast]);

  const levelInfo = useMemo(() => calculateLevelInfo(data?.profile.xp ?? 0), [data?.profile.xp]);

  const value: AppContextValue = {
    services,
    data,
    loading,
    error,
    levelInfo,
    ascensionTriggerId,
    toasts,
    levelUpBanner,
    dismissLevelUp: () => setLevelUpBanner(null),
    pushToast,
    dismissToast,
    refreshData,
    updateProfile,
    updatePreferences,
    setTheme,
    setAccent,
    saveHabit,
    deleteHabit,
    logHabitProgress,
    useStreakShield,
    saveGoal,
    deleteGoal,
    saveMilestone,
    toggleMilestone,
    deleteMilestone,
    saveTask,
    bulkSaveTasks,
    toggleTask,
    deleteTask,
    saveCalendarEvent,
    deleteCalendarEvent,
    saveExercise,
    saveWorkoutTemplate,
    deleteWorkoutTemplate,
    logWorkoutSession,
    deleteWorkoutSession,
    saveMeal,
    deleteMeal,
    logFocusSession,
    logDistraction,
    saveFocusSettings,
    saveReflection,
    deleteReflection,
    saveConversation,
    deleteConversation,
    saveMessage,
    clearAIHistory,
    saveSocialSession,
    deleteSocialSession,
    saveWellnessEntry,
    deleteWellnessEntry,
    saveOutfitEntry,
    deleteOutfitEntry,
    logBreathingSession,
    saveChallenge,
    incrementChallenge,
    deleteChallenge,
    saveProgressSnapshot,
    applyCalibrationPlan,
    refreshDailyAffirmation,
    loadSampleData,
    importSnapshot,
    resetAllData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
