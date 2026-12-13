import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppDataSnapshot,
  AppServices,
  CalibrationApplyResult,
  DayCloseResult,
  XPMutationResult,
} from '../../application/ports';
import type { CalibrationResult } from '../../domain/calibrationSchemas';
import {
  getDateKeyInTimezone,
  getDefaultTimezone,
  getMsUntilNextLocalMidnight,
  resolveTimezone,
} from '../../domain/dates';
import type { LevelInfo } from '../../domain/gamification';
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
import { computeXPProgressionSummary, type XPProgressionSummary } from '../../domain/xpLedger';
import { shouldSuppressLocalNotification } from '../../domain/quietHours';
import type { AgeBand } from '../../domain/ageBand';
import { resolveThemeColor } from '../../domain/pwaContracts';
import {
  describeStorageFailure,
  MERIDIAN_DB_BLOCKED_EVENT,
  MERIDIAN_DB_VERSIONCHANGE_EVENT,
} from '../../application/storageReliability';
import { playInterfaceSound } from '../design-system/sound';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'celebration' | 'error';
  /**
   * Reminder/notification toasts only. When true, pushToast drops the toast
   * for teen accounts (13-17) during quiet hours (22:00-07:00 local).
   * Feedback toasts (saves, errors) must NOT set this flag.
   */
  quietHoursSensitive?: boolean;
}

export interface AppContextValue {
  services: AppServices;
  data: AppDataSnapshot | null;
  loading: boolean;
  error: string | null;
  /** Authoritative permanent level computed strictly from committed XP */
  levelInfo: LevelInfo;
  /** Complete dual-balance Experience progression summary (committed, pending, displayed, provisional preview) */
  xpSummary: XPProgressionSummary;
  ascensionTriggerId: number;
  toasts: ToastItem[];
  levelUpBanner: { level: number; title: string } | null;
  dismissLevelUp: () => void;
  pushToast: (toast: Omit<ToastItem, 'id'>, opts?: { ageBand?: AgeBand | null; now?: Date }) => void;
  dismissToast: (id: string) => void;
  refreshData: () => Promise<void>;
  closeActiveDay: (targetDayId?: string) => Promise<DayCloseResult>;

  // Core state-mutating actions wired to IndexedDB + centralized XP Ledger service
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setAccent: (accent: AccentPalette) => Promise<void>;

  saveHabit: (habit: Habit) => Promise<void>;
  deleteHabit: (habitId: string, confirmed?: boolean) => Promise<void>;
  logHabitProgress: (habit: Habit, dateKey: string, value: number, note?: string) => Promise<void>;
  useStreakShield: (habitId: string, dateKey: string) => Promise<boolean>;

  saveGoal: (goal: Goal) => Promise<void>;
  deleteGoal: (goalId: string, confirmed?: boolean) => Promise<void>;
  saveMilestone: (milestone: GoalMilestone) => Promise<void>;
  toggleMilestone: (milestone: GoalMilestone) => Promise<void>;
  deleteMilestone: (milestoneId: string, confirmed?: boolean) => Promise<void>;

  saveTask: (task: Task) => Promise<void>;
  bulkSaveTasks: (tasks: Task[]) => Promise<void>;
  toggleTask: (task: Task) => Promise<void>;
  deleteTask: (taskId: string, confirmed?: boolean) => Promise<void>;

  saveCalendarEvent: (event: CalendarEvent) => Promise<void>;
  deleteCalendarEvent: (id: string, confirmed?: boolean) => Promise<void>;

  saveExercise: (exercise: Exercise) => Promise<void>;
  saveWorkoutTemplate: (template: WorkoutTemplate) => Promise<void>;
  deleteWorkoutTemplate: (id: string, confirmed?: boolean) => Promise<void>;
  logWorkoutSession: (session: WorkoutSession) => Promise<void>;
  deleteWorkoutSession: (id: string, confirmed?: boolean) => Promise<void>;

  saveMeal: (meal: MealEntry) => Promise<void>;
  deleteMeal: (id: string, confirmed?: boolean) => Promise<void>;

  logFocusSession: (session: FocusSession) => Promise<void>;
  logDistraction: (entry: DistractionEntry) => Promise<void>;
  saveFocusSettings: (settings: FocusSettings) => Promise<void>;

  saveReflection: (reflection: Reflection) => Promise<void>;
  deleteReflection: (id: string, confirmed?: boolean) => Promise<void>;

  saveConversation: (conv: AIConversation) => Promise<void>;
  deleteConversation: (convId: string, confirmed?: boolean) => Promise<void>;
  saveMessage: (msg: AIMessage) => Promise<void>;
  clearAIHistory: () => Promise<void>;

  saveSocialSession: (session: SocialSession, isCompletion?: boolean) => Promise<void>;
  deleteSocialSession: (id: string, confirmed?: boolean) => Promise<void>;

  saveWellnessEntry: (entry: WellnessEntry) => Promise<void>;
  deleteWellnessEntry: (id: string, confirmed?: boolean) => Promise<void>;

  saveOutfitEntry: (entry: OutfitEntry) => Promise<void>;
  deleteOutfitEntry: (id: string, confirmed?: boolean) => Promise<void>;

  logBreathingSession: (session: BreathingSession) => Promise<void>;

  saveChallenge: (challenge: Challenge) => Promise<void>;
  incrementChallenge: (challenge: Challenge) => Promise<void>;
  deleteChallenge: (id: string, confirmed?: boolean) => Promise<void>;

  saveProgressSnapshot: (snapshot: ProgressSnapshot) => Promise<void>;

  applyCalibrationPlan: (
    session: CalibrationSessionState,
    plan: CalibrationResult,
  ) => Promise<CalibrationApplyResult>;
  refreshDailyAffirmation: (forceRefresh?: boolean) => Promise<DailyAffirmation | null>;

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
  const [activeDayClockKey, setActiveDayClockKey] = useState(() =>
    getDateKeyInTimezone(new Date(), getDefaultTimezone()),
  );

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>, opts?: { ageBand?: AgeBand | null; now?: Date }) => {
    // Teen quiet hours (22:00-07:00 local): reminder/notification toasts are
    // dropped, never queued. Callers with account knowledge pass ageBand;
    // without it the toast is delivered (fail-open: never hide feedback).
    if (
      toast.quietHoursSensitive &&
      shouldSuppressLocalNotification({ ageBand: opts?.ageBand, now: opts?.now })
    ) {
      return;
    }
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const syncInFlightRef = useRef(false);
  const syncPendingRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const syncRefreshErrorShownRef = useRef(false);
  const hasDataRef = useRef(false);

  useEffect(() => {
    hasDataRef.current = Boolean(data);
  }, [data]);

  useEffect(() => {
    if (!data || data.preferences.hudIntensity !== undefined) return;
    setData((current) =>
      current && current.preferences.hudIntensity === undefined
        ? {
            ...current,
            preferences: { ...current.preferences, hudIntensity: 'standard' },
          }
        : current,
    );
  }, [data]);

  const refreshData = useCallback(async () => {
    const shouldShowLoading = !hasDataRef.current;
    if (shouldShowLoading) setLoading(true);
    try {
      // After a failed initial open, `loadAll()` alone cannot recover because the
      // database was never opened. Retry the full initialization path instead.
      const snap = hasDataRef.current
        ? await services.repository.loadAll()
        : await services.repository.initialize();
      services.aiDisclosureGate?.setConsentRecords(snap.preferences.aiDisclosures);
      services.aiDisclosureGate?.setProviderEligibility?.(snap.preferences.providerEligibility ?? {});
      setData(snap);
      setError(null);
      const tz = resolveTimezone(snap.preferences.timeZone ?? getDefaultTimezone());
      setActiveDayClockKey(getDateKeyInTimezone(new Date(), tz));
    } catch (err) {
      setError(describeStorageFailure(err));
      throw err;
    } finally {
      if (shouldShowLoading) setLoading(false);
    }
  }, [services]);

  useEffect(() => {
    services.aiDisclosureGate?.setConsentRecords(data?.preferences.aiDisclosures);
    services.aiDisclosureGate?.setProviderEligibility?.(data?.preferences.providerEligibility ?? {});
  }, [
    services,
    data?.preferences.aiDisclosures,
    data?.preferences.providerEligibility,
  ]);

  /**
   * Coalesced single-flight authoritative reload from IndexedDB.
   * Ensures rapid cross-tab events from a single settlement (e.g., XP_DAY_SETTLED +
   * XP_LEVEL_CHANGED + XP_ACHIEVEMENT_UNLOCKED) trigger at most ONE IndexedDB read.
   */
  const scheduleAuthoritativeSyncRefresh = useCallback(() => {
    if (syncTimerRef.current !== null) {
      return;
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      if (syncInFlightRef.current) {
        syncPendingRef.current = true;
        return;
      }
      const run = async () => {
        syncInFlightRef.current = true;
        try {
          const snap = await services.repository.loadAll();
          setData(snap);
          const tz = resolveTimezone(snap.preferences.timeZone ?? getDefaultTimezone());
          setActiveDayClockKey(getDateKeyInTimezone(new Date(), tz));
          syncRefreshErrorShownRef.current = false;
        } catch (err) {
          // Keep current state safely; next focus/visibility event will retry.
          // Surface the failure once so data-loss risk is never silent.
          if (!syncRefreshErrorShownRef.current) {
            syncRefreshErrorShownRef.current = true;
            pushToast({
              title: 'Could not refresh local data',
              description: describeStorageFailure(err),
              tone: 'error',
            });
          }
        } finally {
          syncInFlightRef.current = false;
          if (syncPendingRef.current) {
            syncPendingRef.current = false;
            void run();
          }
        }
      };
      void run();
    }, 35);
  }, [services, pushToast]);

  const presentXpMutationFeedback = useCallback(
    (res: XPMutationResult, options?: { silent?: boolean; closedNotice?: boolean }) => {
      setData(res.snapshot);
      if (options?.silent) return;

      if (
        res.outcome === 'committed_created' ||
        res.outcome === 'committed_reactivated' ||
        res.outcome === 'pending_created' ||
        res.outcome === 'pending_reactivated'
      ) {
        playInterfaceSound('xp');
        pushToast({
          title: `+${res.xpDelta} XP`,
          description: 'Added to your permanent XP total.',
          tone: 'success',
        });
      } else if ((res.outcome === 'committed_reversed' || res.outcome === 'pending_reversed') && res.xpDelta < 0) {
        playInterfaceSound('toggle');
        pushToast({
          title: `${res.xpDelta} XP reversed`,
          description: 'XP updated after reversing completion.',
          tone: 'info',
        });
      } else if (res.outcome === 'closed_day_no_xp' && options?.closedNotice) {
        pushToast({
          title: 'Saved without additional XP',
          description: 'Past-day backfill records are saved without retroactive XP.',
          tone: 'info',
        });
      }
    },
    [pushToast],
  );

  const presentDayCloseFeedback = useCallback(
    (res: DayCloseResult, options?: { quietIfEmpty?: boolean }) => {
      setData(res.snapshot);
      if (res.alreadyClosed) {
        if (!options?.quietIfEmpty) {
          pushToast({
            title: `Daily Debrief already logged (${res.dayId})`,
            description: 'You can still log tasks and earn XP anytime today.',
            tone: 'info',
          });
        }
        return;
      }

      for (const ach of res.achievementsUnlocked) {
        pushToast({
          title: `Achievement Unlocked: ${ach.title}`,
          description: `+${ach.xpReward} permanent XP · ${ach.description}`,
          tone: 'celebration',
        });
      }
      for (const ms of res.streakMilestonesUnlocked) {
        pushToast({
          title: `Streak Milestone: ${ms.label}`,
          description: `+${ms.xpReward} permanent XP committed.`,
          tone: 'celebration',
        });
      }

      if (res.leveledUp) {
        playInterfaceSound('levelUp');
        setAscensionTriggerId((n) => n + 1);
        setLevelUpBanner({ level: res.newPermanentLevel.level, title: res.newPermanentLevel.title });
      } else if (res.committedXp > 0) {
        playInterfaceSound('complete');
        pushToast({
          title: `Daily Debrief logged · +${res.committedXp} XP`,
          description: 'You can still log tasks and earn XP anytime today.',
          tone: 'success',
        });
      } else if (!options?.quietIfEmpty) {
        pushToast({
          title: `Daily Debrief logged (${res.dayId})`,
          description: 'You can still log tasks and earn XP anytime today.',
          tone: 'info',
        });
      }
    },
    [pushToast],
  );

  /**
   * Central guard for destructive entity deletion: surfaces IndexedDB / XP
   * service failures as an error toast instead of an unhandled rejection, and
   * never proceeds when the user has not explicitly confirmed the action.
   */
  const guardedEntityDelete = useCallback(
    async (options: { entityLabel: string; confirmLabel: string; confirmed: boolean; run: () => Promise<void> }) => {
      if (!options.confirmed) return;
      try {
        await options.run();
      } catch (err) {
        pushToast({
          title: `Could not delete ${options.entityLabel}`,
          description: err instanceof Error ? err.message : `${options.confirmLabel} was not completed. Please try again.`,
          tone: 'error',
        });
      }
    },
    [pushToast],
  );

  // Startup initialization + automatic reconciliation of missed / interrupted day closures
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        await services.repository.initialize();
        const reconciled = await services.xpService.reconcileSessions();
        if (!active) return;

        services.aiDisclosureGate?.setConsentRecords(reconciled.snapshot.preferences.aiDisclosures);
        services.aiDisclosureGate?.setProviderEligibility?.(
          reconciled.snapshot.preferences.providerEligibility ?? {},
        );
        setData(reconciled.snapshot);
        setActiveDayClockKey(reconciled.activeDayId);
        setError(null);

        const totalSettledXp = reconciled.closedDays.reduce((sum, d) => sum + d.committedXp, 0);
        if (reconciled.leveledUp && reconciled.newPermanentLevel) {
          playInterfaceSound('levelUp');
          setAscensionTriggerId((n) => n + 1);
          setLevelUpBanner({
            level: reconciled.newPermanentLevel.level,
            title: reconciled.newPermanentLevel.title,
          });
        } else if (totalSettledXp > 0) {
          pushToast({
            title: `Previous day settled · +${totalSettledXp} permanent XP`,
            description: `${reconciled.closedDays.length} ${reconciled.closedDays.length === 1 ? 'day' : 'days'} committed cleanly.`,
            tone: 'success',
          });
        }
      } catch (err) {
        if (active) {
          setError(describeStorageFailure(err));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [services, pushToast]);

  // Surface cross-tab database lifecycle conditions instead of failing silently.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onBlocked = () => {
      pushToast({
        title: 'Local database is blocked',
        description:
          'Another Vossan AI tab is holding the database open. Close other Vossan AI tabs so data can be saved safely.',
        tone: 'error',
      });
    };
    const onVersionChange = () => {
      pushToast({
        title: 'Reload required',
        description:
          'Vossan AI was upgraded in another tab and this tab released the local database. Reload to continue with your data.',
        tone: 'info',
      });
    };
    window.addEventListener(MERIDIAN_DB_BLOCKED_EVENT, onBlocked);
    window.addEventListener(MERIDIAN_DB_VERSIONCHANGE_EVENT, onVersionChange);
    return () => {
      window.removeEventListener(MERIDIAN_DB_BLOCKED_EVENT, onBlocked);
      window.removeEventListener(MERIDIAN_DB_VERSIONCHANGE_EVENT, onVersionChange);
    };
  }, [pushToast]);

  // Timezone-aware midnight boundary & tab-visibility rollover reconciliation
  const configuredTimeZone = resolveTimezone(data?.preferences.timeZone ?? getDefaultTimezone());

  useEffect(() => {
    if (!data) return;
    let cancelled = false;

    const checkAndReconcileBoundary = async (forceReloadFromDb = false) => {
      const nowDayKey = getDateKeyInTimezone(new Date(), configuredTimeZone);
      if (nowDayKey !== activeDayClockKey) {
        setActiveDayClockKey(nowDayKey);
        const reconciled = await services.xpService.reconcileSessions();
        if (cancelled) return;
        setData(reconciled.snapshot);
        const totalSettledXp = reconciled.closedDays.reduce((sum, d) => sum + d.committedXp, 0);
        if (reconciled.leveledUp && reconciled.newPermanentLevel) {
          playInterfaceSound('levelUp');
          setAscensionTriggerId((n) => n + 1);
          setLevelUpBanner({
            level: reconciled.newPermanentLevel.level,
            title: reconciled.newPermanentLevel.title,
          });
        } else if (totalSettledXp > 0) {
          pushToast({
            title: `Midnight settlement · +${totalSettledXp} permanent XP`,
            description: 'Pending XP from the previous day is now committed.',
            tone: 'success',
          });
        }
        return;
      }
      // Fallback & post-suspension guarantee: always reload authoritative IndexedDB state on resume
      if (forceReloadFromDb && !cancelled) {
        scheduleAuthoritativeSyncRefresh();
      }
    };

    const msUntilMidnight = getMsUntilNextLocalMidnight(new Date(), configuredTimeZone);
    const delayMs = Math.min(Math.max(1000, msUntilMidnight + 1200), 21_600_000);
    const timer = window.setTimeout(() => {
      void checkAndReconcileBoundary(true);
    }, delayMs);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkAndReconcileBoundary(true);
      }
    };
    const handleFocus = () => {
      void checkAndReconcileBoundary(true);
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void checkAndReconcileBoundary(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [data, configuredTimeZone, activeDayClockKey, services, pushToast, scheduleAuthoritativeSyncRefresh]);

  // Cross-tab BroadcastChannel invalidation subscription (StrictMode-safe; zero BroadcastChannel logic in UI)
  useEffect(() => {
    const unsubscribeXp = services.xpSync.subscribe(() => {
      scheduleAuthoritativeSyncRefresh();
    });
    const unsubscribeEligibility = services.eligibilitySync?.subscribe((mirror) => {
      services.aiDisclosureGate?.setProviderEligibility?.(mirror.providerEligibility ?? {});
      services.aiDisclosureGate?.setConsentRecords(mirror.aiDisclosures ?? {});
      scheduleAuthoritativeSyncRefresh();
    });
    return () => {
      unsubscribeXp();
      unsubscribeEligibility?.();
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [services, scheduleAuthoritativeSyncRefresh]);

  // Apply theme & accent tokens to documentElement
  useEffect(() => {
    const theme = data?.preferences.theme ?? 'dark';
    const accent = data?.preferences.accent ?? 'pine';
    const root = document.documentElement;

    const applyDark = (isDark: boolean) => {
      root.classList.toggle('dark', isDark);
      const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', resolveThemeColor(isDark));
      }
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

  const closeActiveDay = useCallback(
    async (targetDayId?: string) => {
      const res = await services.xpService.closeDaySession(targetDayId);
      presentDayCloseFeedback(res);
      return res;
    },
    [services, presentDayCloseFeedback],
  );

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const snap = await services.repository.loadAll();
      // Guard: permanent XP cannot be directly mutated via updateProfile
      const { xp: _ignoredXp, ...safePatch } = patch;
      await services.repository.saveProfile({
        ...snap.profile,
        ...safePatch,
        updatedAt: new Date().toISOString(),
      });
      await refreshData();
    },
    [services, refreshData],
  );

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const snap = await services.repository.loadAll();
      const nextPrefs: UserPreferences = {
        ...snap.preferences,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      if (patch.aiDisclosures !== undefined) {
        services.aiDisclosureGate?.setConsentRecords(patch.aiDisclosures);
      }
      if (patch.providerEligibility !== undefined) {
        services.aiDisclosureGate?.setProviderEligibility?.(patch.providerEligibility ?? {});
      }
      if (patch.aiDisclosures !== undefined) {
        services.eligibilitySync?.broadcast({
          aiDisclosures: nextPrefs.aiDisclosures ?? {},
        });
      }
      await services.repository.savePreferences(nextPrefs);
      if (patch.providerEligibility !== undefined) {
        services.eligibilitySync?.broadcast({
          providerEligibility: nextPrefs.providerEligibility ?? {},
        });
      }
      if (patch.timeZone && patch.timeZone !== snap.preferences.timeZone) {
        const reconciled = await services.xpService.reconcileSessions();
        setActiveDayClockKey(reconciled.activeDayId);
        setData(reconciled.snapshot);
      } else {
        await refreshData();
      }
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
    async (habitId: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'habit',
        confirmLabel: 'Habit deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteHabit(habitId);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
  );

  const logHabitProgress = useCallback(
    async (habit: Habit, dateKey: string, value: number, note?: string) => {
      const res = await services.xpService.logHabitProgress(habit.id, dateKey, value, note);
      presentXpMutationFeedback(res);
    },
    [services, presentXpMutationFeedback],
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
      const res = await services.xpService.saveGoal(goal);
      presentXpMutationFeedback(res);
    },
    [services, presentXpMutationFeedback],
  );

  const deleteGoal = useCallback(
    async (goalId: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'goal',
        confirmLabel: 'Goal deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteGoal(goalId);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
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
      const res = await services.xpService.toggleMilestone(milestone.id, !milestone.completed);
      presentXpMutationFeedback(res);
    },
    [services, presentXpMutationFeedback],
  );

  const deleteMilestone = useCallback(
    async (milestoneId: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'milestone',
        confirmLabel: 'Milestone deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteMilestone(milestoneId);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
  );

  const saveTask = useCallback(
    async (task: Task) => {
      const res = await services.xpService.saveTask(task);
      presentXpMutationFeedback(res, { silent: true });
    },
    [services, presentXpMutationFeedback],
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
      const res = await services.xpService.toggleTask(task.id);
      presentXpMutationFeedback(res, { closedNotice: true });
    },
    [services, presentXpMutationFeedback],
  );

  const deleteTask = useCallback(
    async (taskId: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'task',
        confirmLabel: 'Task deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteTask(taskId);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
  );

  const saveCalendarEvent = useCallback(
    async (event: CalendarEvent) => {
      await services.repository.upsertCalendarEvent(event);
      await refreshData();
    },
    [services, refreshData],
  );

  const deleteCalendarEvent = useCallback(
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'calendar event',
        confirmLabel: 'Event deletion',
        confirmed,
        run: async () => {
          await services.repository.deleteCalendarEvent(id);
          await refreshData();
        },
      });
    },
    [services, refreshData, guardedEntityDelete],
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
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'workout template',
        confirmLabel: 'Workout template deletion',
        confirmed,
        run: async () => {
          await services.repository.deleteWorkoutTemplate(id);
          await refreshData();
        },
      });
    },
    [services, refreshData, guardedEntityDelete],
  );

  const logWorkoutSession = useCallback(
    async (session: WorkoutSession) => {
      const res = await services.xpService.logWorkoutSession(session);
      presentXpMutationFeedback(res);
    },
    [services, presentXpMutationFeedback],
  );

  const deleteWorkoutSession = useCallback(
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'workout session',
        confirmLabel: 'Workout deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteWorkoutSession(id);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
  );

  const saveMeal = useCallback(
    async (meal: MealEntry) => {
      const res = await services.xpService.saveMeal(meal);
      setData(res.snapshot);
      if (
        res.outcome === 'committed_created' ||
        res.outcome === 'committed_reactivated' ||
        res.outcome === 'pending_created' ||
        res.outcome === 'pending_reactivated'
      ) {
        playInterfaceSound('xp');
        pushToast({
          title: `Meal saved · +${res.xpDelta} XP`,
          description: 'Added to your permanent XP total.',
          tone: 'success',
        });
      } else {
        pushToast({ title: 'Meal saved to journal', tone: 'success' });
      }
    },
    [services, pushToast],
  );

  const deleteMeal = useCallback(
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'meal entry',
        confirmLabel: 'Meal deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteMeal(id);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
  );

  const logFocusSession = useCallback(
    async (session: FocusSession) => {
      const res = await services.xpService.logFocusSession(session);
      presentXpMutationFeedback(res);
    },
    [services, presentXpMutationFeedback],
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
      const res = await services.xpService.saveReflection(reflection);
      if (res.outcome === 'already_pending' || res.outcome === 'already_committed') {
        setData(res.snapshot);
        pushToast({
          title: 'Reflection saved',
          description: 'Daily reflection XP is already recorded for this day.',
          tone: 'success',
        });
      } else {
        presentXpMutationFeedback(res, { closedNotice: true });
      }
    },
    [services, presentXpMutationFeedback, pushToast],
  );

  const deleteReflection = useCallback(
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'reflection',
        confirmLabel: 'Reflection deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteReflection(id);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
  );

  const saveConversation = useCallback(
    async (conv: AIConversation) => {
      await services.repository.upsertConversation(conv);
      await refreshData();
    },
    [services, refreshData],
  );

  const deleteConversation = useCallback(
    async (convId: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'conversation',
        confirmLabel: 'Conversation deletion',
        confirmed,
        run: async () => {
          await services.repository.deleteConversation(convId);
          await refreshData();
        },
      });
    },
    [services, refreshData, guardedEntityDelete],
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
      const res = await services.xpService.saveSocialSession(session, isCompletion);
      if (isCompletion) {
        presentXpMutationFeedback(res);
      } else {
        setData(res.snapshot);
      }
    },
    [services, presentXpMutationFeedback],
  );

  const deleteSocialSession = useCallback(
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'social practice session',
        confirmLabel: 'Session deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteSocialSession(id);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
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
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'ergonomic check-in',
        confirmLabel: 'Check-in deletion',
        confirmed,
        run: async () => {
          await services.repository.deleteWellnessEntry(id);
          await refreshData();
        },
      });
    },
    [services, refreshData, guardedEntityDelete],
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
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'style feedback entry',
        confirmLabel: 'Entry deletion',
        confirmed,
        run: async () => {
          await services.repository.deleteOutfitEntry(id);
          await refreshData();
        },
      });
    },
    [services, refreshData, guardedEntityDelete],
  );

  const logBreathingSession = useCallback(
    async (session: BreathingSession) => {
      const res = await services.xpService.logBreathingSession(session);
      presentXpMutationFeedback(res);
    },
    [services, presentXpMutationFeedback],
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
      const res = await services.xpService.incrementChallenge(challenge.id);
      if (
        res.outcome === 'committed_created' ||
        res.outcome === 'committed_reactivated' ||
        res.outcome === 'pending_created' ||
        res.outcome === 'pending_reactivated'
      ) {
        presentXpMutationFeedback(res);
      } else {
        setData(res.snapshot);
        const updated = res.snapshot.challenges.find((c) => c.id === challenge.id);
        if (updated && !updated.completed) {
          pushToast({
            title: `Progress logged (${updated.currentCount}/${updated.targetCount})`,
            tone: 'info',
          });
        }
      }
    },
    [services, presentXpMutationFeedback, pushToast],
  );

  const deleteChallenge = useCallback(
    async (id: string, confirmed = true) => {
      await guardedEntityDelete({
        entityLabel: 'challenge',
        confirmLabel: 'Challenge deletion',
        confirmed,
        run: async () => {
          const res = await services.xpService.deleteChallenge(id);
          presentXpMutationFeedback(res);
        },
      });
    },
    [services, presentXpMutationFeedback, guardedEntityDelete],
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
          title: 'Vossan AI Workspace Initialized',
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

  const importSnapshot = useCallback(
    async (partial: Partial<AppDataSnapshot>) => {
      await services.repository.replaceAllData(partial);
      const reconciled = await services.xpService.reconcileSessions();
      setActiveDayClockKey(reconciled.activeDayId);
      setData(reconciled.snapshot);
      services.xpSync.publish({
        eventType: 'XP_LEDGER_CHANGED',
        affectedDayId: reconciled.activeDayId,
        ledgerRevision: reconciled.snapshot.xpMeta?.updatedAt ?? new Date().toISOString(),
      });
      pushToast({ title: 'Backup imported successfully', tone: 'success' });
    },
    [services, pushToast],
  );

  const resetAllData = useCallback(async () => {
    await services.repository.resetAllData();
    const reconciled = await services.xpService.reconcileSessions();
    setActiveDayClockKey(reconciled.activeDayId);
    setData(reconciled.snapshot);
    services.xpSync.publish({
      eventType: 'XP_LEDGER_CHANGED',
      affectedDayId: reconciled.activeDayId,
      ledgerRevision: reconciled.snapshot.xpMeta?.updatedAt ?? new Date().toISOString(),
    });
    pushToast({ title: 'All local data cleared', tone: 'info' });
  }, [services, pushToast]);

  const xpSummary = useMemo(
    () =>
      computeXPProgressionSummary({
        ledger: data?.xpLedger,
        daySessions: data?.daySessions,
        activeDayId: activeDayClockKey,
        timeZone: configuredTimeZone,
        fallbackProfileXp: data?.profile.xp ?? 0,
      }),
    [data?.xpLedger, data?.daySessions, data?.profile.xp, activeDayClockKey, configuredTimeZone],
  );

  const levelInfo = xpSummary.permanentLevel;

  const value: AppContextValue = {
    services,
    data,
    loading,
    error,
    levelInfo,
    xpSummary,
    ascensionTriggerId,
    toasts,
    levelUpBanner,
    dismissLevelUp: () => setLevelUpBanner(null),
    pushToast,
    dismissToast,
    refreshData,
    closeActiveDay,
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
