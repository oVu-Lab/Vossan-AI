import type {
  AppDataSnapshot,
  AtomicXpTx,
  CalibrationApplyResult,
  CalibrationWorkspaceBundle,
  MeridianRepository,
  XPLedgerRepositoryPort,
} from '../../application/ports';
import { getDateKeyInTimezone, getDefaultTimezone, resolveTimezone, toDateKey } from '../../domain/dates';
import { calculateLevelInfo } from '../../domain/gamification';
import {
  buildLegacyMigrationRecords,
  computeCommittedXp,
} from '../../domain/xpLedger';
import type {
  AIConversation,
  AIMessage,
  BreathingSession,
  CalendarEvent,
  CalibrationSessionState,
  Challenge,
  DailyAffirmation,
  DaySessionRecord,
  XPRewardRecord,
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
} from '../../domain/types';
import {
  createDefaultChallenges,
  createDefaultFocusSettings,
  createDefaultPreferences,
  createDefaultProfile,
  DEFAULT_EXERCISES,
  DEFAULT_TEMPLATES,
  meridianDb,
} from './meridianDb';
import { assertReplacementSnapshotSafe } from '../../application/dataPortability';

export class DexieMeridianRepository implements MeridianRepository, XPLedgerRepositoryPort {
  async initialize(): Promise<AppDataSnapshot> {
    try {
      await meridianDb.open();
    } catch (openError) {
      const error = openError instanceof Error ? openError : new Error(String(openError));
      const isQuotaError = /quota|disk full|storage exceeded/i.test(error.message);
      const isBlockedError = /blocked/i.test(error.message);
      const isVersionChangeError = /versionchange/i.test(error.message);
      if (isQuotaError) {
        throw new Error(
          'Storage quota exceeded. Please free up space in your browser or device, or reduce backup size.',
        );
      }
      if (isBlockedError) {
        throw new Error(
          'Database is blocked by another tab or process. Please close conflicting tabs and try again.',
        );
      }
      if (isVersionChangeError) {
        throw new Error('Database is being upgraded by another tab. Please wait a moment and try again.');
      }
      throw new Error(`Unable to open local Vossan AI storage: ${error.message}`);
    }

    await meridianDb.transaction(
      'rw',
      [
        meridianDb.profile,
        meridianDb.preferences,
        meridianDb.exercises,
        meridianDb.workoutTemplates,
        meridianDb.focusSettings,
        meridianDb.challenges,
        meridianDb.xpMeta,
      ],
      async () => {
        const existingProfile = await meridianDb.profile.get('primary');
        if (!existingProfile) {
          await meridianDb.profile.put(createDefaultProfile());
        }
        const existingPrefs = await meridianDb.preferences.get('primary');
        if (!existingPrefs) {
          await meridianDb.preferences.put(createDefaultPreferences());
        } else if (!existingPrefs.timeZone) {
          await meridianDb.preferences.put({
            ...existingPrefs,
            timeZone: getDefaultTimezone(),
            updatedAt: new Date().toISOString(),
          });
        }
        const exCount = await meridianDb.exercises.count();
        if (exCount === 0) {
          await meridianDb.exercises.bulkPut(DEFAULT_EXERCISES);
        }
        const tplCount = await meridianDb.workoutTemplates.count();
        if (tplCount === 0) {
          await meridianDb.workoutTemplates.bulkPut(DEFAULT_TEMPLATES);
        }
        const focusSet = await meridianDb.focusSettings.get('primary');
        if (!focusSet) {
          await meridianDb.focusSettings.put(createDefaultFocusSettings());
        }
        const chCount = await meridianDb.challenges.count();
        if (chCount === 0) {
          await meridianDb.challenges.bulkPut(createDefaultChallenges());
        }
      },
    );

    return this.loadAll();
  }

  async runAtomicXpMutation<T>(fn: (tx: AtomicXpTx) => Promise<T>): Promise<T> {
    return meridianDb.transaction(
      'rw',
      [
        meridianDb.profile,
        meridianDb.preferences,
        meridianDb.xpLedger,
        meridianDb.daySessions,
        meridianDb.xpMeta,
        meridianDb.userAchievements,
        meridianDb.tasks,
        meridianDb.habits,
        meridianDb.habitLogs,
        meridianDb.goals,
        meridianDb.milestones,
        meridianDb.challenges,
        meridianDb.focusSessions,
        meridianDb.workoutSessions,
        meridianDb.meals,
        meridianDb.reflections,
        meridianDb.socialSessions,
        meridianDb.breathingSessions,
      ],
      async () => {
        const tx: AtomicXpTx = {
          getProfile: async () => (await meridianDb.profile.get('primary')) ?? createDefaultProfile(),
          putProfile: async (profile) => {
            await meridianDb.profile.put(profile);
          },
          getPreferences: async () => (await meridianDb.preferences.get('primary')) ?? createDefaultPreferences(),
          putPreferences: async (prefs) => {
            await meridianDb.preferences.put(prefs);
          },

          getRewardByKey: async (idempotencyKey) =>
            meridianDb.xpLedger.where('idempotencyKey').equals(idempotencyKey).first(),
          getAllRewards: async () => meridianDb.xpLedger.toArray(),
          putReward: async (record) => {
            await meridianDb.xpLedger.put(record);
          },
          bulkPutRewards: async (records) => {
            if (records.length > 0) await meridianDb.xpLedger.bulkPut(records);
          },

          getDaySession: async (dayId) => meridianDb.daySessions.get(dayId),
          getAllDaySessions: async () => meridianDb.daySessions.toArray(),
          putDaySession: async (session) => {
            await meridianDb.daySessions.put(session);
          },

          getXpMeta: async () => meridianDb.xpMeta.get('primary'),
          putXpMeta: async (meta) => {
            await meridianDb.xpMeta.put(meta);
          },

          getUserAchievements: async () => meridianDb.userAchievements.toArray(),
          unlockAchievements: async (items) => {
            if (items.length > 0) await meridianDb.userAchievements.bulkPut(items);
          },

          getTask: async (id) => meridianDb.tasks.get(id),
          getAllTasks: async () => meridianDb.tasks.toArray(),
          putTask: async (task) => {
            await meridianDb.tasks.put(task);
          },
          deleteTask: async (id) => {
            await meridianDb.tasks.delete(id);
          },

          getHabit: async (id) => meridianDb.habits.get(id),
          getAllHabits: async () => meridianDb.habits.toArray(),
          deleteHabit: async (id) => {
            await meridianDb.habits.delete(id);
          },
          getAllHabitLogs: async () => meridianDb.habitLogs.toArray(),
          putHabitLog: async (log) => {
            await meridianDb.habitLogs.put(log);
          },
          deleteHabitLog: async (id) => {
            await meridianDb.habitLogs.delete(id);
          },
          deleteHabitLogsByHabit: async (habitId) => {
            await meridianDb.habitLogs.where('habitId').equals(habitId).delete();
          },

          getGoal: async (id) => meridianDb.goals.get(id),
          getAllGoals: async () => meridianDb.goals.toArray(),
          putGoal: async (goal) => {
            await meridianDb.goals.put(goal);
          },
          deleteGoal: async (id) => {
            await meridianDb.goals.delete(id);
          },

          getMilestone: async (id) => meridianDb.milestones.get(id),
          getAllMilestones: async () => meridianDb.milestones.toArray(),
          putMilestone: async (milestone) => {
            await meridianDb.milestones.put(milestone);
          },
          deleteMilestone: async (id) => {
            await meridianDb.milestones.delete(id);
          },
          deleteMilestonesByGoal: async (goalId) => {
            await meridianDb.milestones.where('goalId').equals(goalId).delete();
          },

          getChallenge: async (id) => meridianDb.challenges.get(id),
          getAllChallenges: async () => meridianDb.challenges.toArray(),
          putChallenge: async (challenge) => {
            await meridianDb.challenges.put(challenge);
          },
          deleteChallenge: async (id) => {
            await meridianDb.challenges.delete(id);
          },

          getFocusSession: async (id) => meridianDb.focusSessions.get(id),
          getAllFocusSessions: async () => meridianDb.focusSessions.toArray(),
          putFocusSession: async (session) => {
            await meridianDb.focusSessions.put(session);
          },

          getWorkoutSession: async (id) => meridianDb.workoutSessions.get(id),
          getAllWorkoutSessions: async () => meridianDb.workoutSessions.toArray(),
          putWorkoutSession: async (session) => {
            await meridianDb.workoutSessions.put(session);
          },
          deleteWorkoutSession: async (id) => {
            await meridianDb.workoutSessions.delete(id);
          },

          getMeal: async (id) => meridianDb.meals.get(id),
          getAllMeals: async () => meridianDb.meals.toArray(),
          putMeal: async (meal) => {
            await meridianDb.meals.put(meal);
          },
          deleteMeal: async (id) => {
            await meridianDb.meals.delete(id);
          },

          getReflection: async (id) => meridianDb.reflections.get(id),
          getAllReflections: async () => meridianDb.reflections.toArray(),
          putReflection: async (reflection) => {
            await meridianDb.reflections.put(reflection);
          },
          deleteReflection: async (id) => {
            await meridianDb.reflections.delete(id);
          },

          getSocialSession: async (id) => meridianDb.socialSessions.get(id),
          getAllSocialSessions: async () => meridianDb.socialSessions.toArray(),
          putSocialSession: async (session) => {
            await meridianDb.socialSessions.put(session);
          },
          deleteSocialSession: async (id) => {
            await meridianDb.socialSessions.delete(id);
          },

          getBreathingSession: async (id) => meridianDb.breathingSessions.get(id),
          getAllBreathingSessions: async () => meridianDb.breathingSessions.toArray(),
          putBreathingSession: async (session) => {
            await meridianDb.breathingSessions.put(session);
          },
        };

        return fn(tx);
      },
    );
  }

  async loadAll(): Promise<AppDataSnapshot> {
    const todayKey = toDateKey();
    const [
      profile,
      preferences,
      habits,
      habitLogs,
      goals,
      milestones,
      tasks,
      calendarEvents,
      exercises,
      workoutTemplates,
      workoutSessions,
      meals,
      focusSessions,
      distractions,
      focusSettings,
      reflections,
      conversations,
      messages,
      socialSessions,
      wellnessEntries,
      outfitEntries,
      breathingSessions,
      challenges,
      userAchievements,
      progressSnapshots,
      calibrationSession,
      dailyAffirmation,
      xpLedger,
      daySessions,
      xpMeta,
    ] = await Promise.all([
      meridianDb.profile.get('primary'),
      meridianDb.preferences.get('primary'),
      meridianDb.habits.toArray(),
      meridianDb.habitLogs.toArray(),
      meridianDb.goals.toArray(),
      meridianDb.milestones.toArray(),
      meridianDb.tasks.toArray(),
      meridianDb.calendarEvents.toArray(),
      meridianDb.exercises.toArray(),
      meridianDb.workoutTemplates.toArray(),
      meridianDb.workoutSessions.toArray(),
      meridianDb.meals.toArray(),
      meridianDb.focusSessions.toArray(),
      meridianDb.distractions.toArray(),
      meridianDb.focusSettings.get('primary'),
      meridianDb.reflections.toArray(),
      meridianDb.conversations.toArray(),
      meridianDb.messages.toArray(),
      meridianDb.socialSessions.toArray(),
      meridianDb.wellnessEntries.toArray(),
      meridianDb.outfitEntries.toArray(),
      meridianDb.breathingSessions.toArray(),
      meridianDb.challenges.toArray(),
      meridianDb.userAchievements.toArray(),
      meridianDb.progressSnapshots.toArray(),
      meridianDb.calibrationSessions.get('primary'),
      meridianDb.dailyAffirmations.get(todayKey),
      meridianDb.xpLedger.toArray(),
      meridianDb.daySessions.toArray(),
      meridianDb.xpMeta.get('primary'),
    ]);

    return {
      profile: profile ?? createDefaultProfile(),
      preferences: preferences ?? createDefaultPreferences(),
      habits,
      habitLogs,
      goals,
      milestones,
      tasks,
      calendarEvents,
      exercises,
      workoutTemplates,
      workoutSessions,
      meals,
      focusSessions,
      distractions,
      focusSettings: focusSettings ?? createDefaultFocusSettings(),
      reflections,
      conversations: conversations.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      messages: messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      socialSessions: socialSessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      wellnessEntries: wellnessEntries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      outfitEntries: outfitEntries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      breathingSessions: breathingSessions.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      challenges,
      userAchievements,
      progressSnapshots: progressSnapshots.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      calibrationSession: calibrationSession ?? null,
      dailyAffirmation: dailyAffirmation ?? null,
      xpLedger: xpLedger.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      daySessions: daySessions.sort((a, b) => b.dayId.localeCompare(a.dayId)),
      xpMeta: xpMeta ?? null,
    };
  }

  async saveProfile(profile: UserProfile): Promise<void> {
    await meridianDb.profile.put(profile);
  }
  async savePreferences(prefs: UserPreferences): Promise<void> {
    await meridianDb.preferences.put(prefs);
  }
  async upsertHabit(habit: Habit): Promise<void> {
    await meridianDb.habits.put(habit);
  }
  async deleteHabit(habitId: string): Promise<void> {
    await meridianDb.transaction('rw', [meridianDb.habits, meridianDb.habitLogs], async () => {
      await meridianDb.habits.delete(habitId);
      await meridianDb.habitLogs.where('habitId').equals(habitId).delete();
    });
  }
  async upsertHabitLog(log: HabitLog): Promise<void> {
    await meridianDb.habitLogs.put(log);
  }
  async deleteHabitLog(logId: string): Promise<void> {
    await meridianDb.habitLogs.delete(logId);
  }
  async upsertGoal(goal: Goal): Promise<void> {
    await meridianDb.goals.put(goal);
  }
  async deleteGoal(goalId: string): Promise<void> {
    await meridianDb.transaction('rw', [meridianDb.goals, meridianDb.milestones], async () => {
      await meridianDb.goals.delete(goalId);
      await meridianDb.milestones.where('goalId').equals(goalId).delete();
    });
  }
  async upsertMilestone(milestone: GoalMilestone): Promise<void> {
    await meridianDb.milestones.put(milestone);
  }
  async deleteMilestone(milestoneId: string): Promise<void> {
    await meridianDb.milestones.delete(milestoneId);
  }
  async upsertTask(task: Task): Promise<void> {
    await meridianDb.tasks.put(task);
  }
  async bulkUpsertTasks(tasks: Task[]): Promise<void> {
    await meridianDb.tasks.bulkPut(tasks);
  }
  async deleteTask(taskId: string): Promise<void> {
    await meridianDb.tasks.delete(taskId);
  }
  async upsertCalendarEvent(event: CalendarEvent): Promise<void> {
    await meridianDb.calendarEvents.put(event);
  }
  async deleteCalendarEvent(id: string): Promise<void> {
    await meridianDb.calendarEvents.delete(id);
  }
  async upsertExercise(exercise: Exercise): Promise<void> {
    await meridianDb.exercises.put(exercise);
  }
  async upsertWorkoutTemplate(template: WorkoutTemplate): Promise<void> {
    await meridianDb.workoutTemplates.put(template);
  }
  async deleteWorkoutTemplate(id: string): Promise<void> {
    await meridianDb.workoutTemplates.delete(id);
  }
  async upsertWorkoutSession(session: WorkoutSession): Promise<void> {
    await meridianDb.workoutSessions.put(session);
  }
  async deleteWorkoutSession(id: string): Promise<void> {
    await meridianDb.workoutSessions.delete(id);
  }
  async upsertMeal(meal: MealEntry): Promise<void> {
    await meridianDb.meals.put(meal);
  }
  async deleteMeal(id: string): Promise<void> {
    await meridianDb.meals.delete(id);
  }
  async upsertFocusSession(session: FocusSession): Promise<void> {
    await meridianDb.focusSessions.put(session);
  }
  async upsertDistraction(entry: DistractionEntry): Promise<void> {
    await meridianDb.distractions.put(entry);
  }
  async saveFocusSettings(settings: FocusSettings): Promise<void> {
    await meridianDb.focusSettings.put(settings);
  }
  async upsertReflection(reflection: Reflection): Promise<void> {
    await meridianDb.reflections.put(reflection);
  }
  async deleteReflection(id: string): Promise<void> {
    await meridianDb.reflections.delete(id);
  }
  async upsertConversation(conv: AIConversation): Promise<void> {
    await meridianDb.conversations.put(conv);
  }
  async deleteConversation(convId: string): Promise<void> {
    await meridianDb.transaction('rw', [meridianDb.conversations, meridianDb.messages], async () => {
      await meridianDb.conversations.delete(convId);
      await meridianDb.messages.where('conversationId').equals(convId).delete();
    });
  }
  async upsertMessage(msg: AIMessage): Promise<void> {
    await meridianDb.messages.put(msg);
  }
  async clearAllAIHistory(): Promise<void> {
    await meridianDb.transaction('rw', [meridianDb.conversations, meridianDb.messages, meridianDb.socialSessions], async () => {
      await meridianDb.conversations.clear();
      await meridianDb.messages.clear();
      await meridianDb.socialSessions.clear();
    });
  }
  async upsertSocialSession(session: SocialSession): Promise<void> {
    await meridianDb.socialSessions.put(session);
  }
  async deleteSocialSession(id: string): Promise<void> {
    await meridianDb.socialSessions.delete(id);
  }
  async upsertWellnessEntry(entry: WellnessEntry): Promise<void> {
    await meridianDb.wellnessEntries.put(entry);
  }
  async deleteWellnessEntry(id: string): Promise<void> {
    await meridianDb.wellnessEntries.delete(id);
  }
  async upsertOutfitEntry(entry: OutfitEntry): Promise<void> {
    await meridianDb.outfitEntries.put(entry);
  }
  async deleteOutfitEntry(id: string): Promise<void> {
    await meridianDb.outfitEntries.delete(id);
  }
  async upsertBreathingSession(session: BreathingSession): Promise<void> {
    await meridianDb.breathingSessions.put(session);
  }
  async upsertChallenge(challenge: Challenge): Promise<void> {
    await meridianDb.challenges.put(challenge);
  }
  async deleteChallenge(id: string): Promise<void> {
    await meridianDb.challenges.delete(id);
  }
  async unlockAchievements(items: UserAchievement[]): Promise<void> {
    if (items.length === 0) return;
    await meridianDb.userAchievements.bulkPut(items);
  }
  async upsertProgressSnapshot(snapshot: ProgressSnapshot): Promise<void> {
    await meridianDb.progressSnapshots.put(snapshot);
  }

  async getCalibrationSession(): Promise<CalibrationSessionState | null> {
    return (await meridianDb.calibrationSessions.get('primary')) ?? null;
  }

  async saveCalibrationSession(session: CalibrationSessionState): Promise<void> {
    await meridianDb.calibrationSessions.put(session);
  }

  async clearCalibrationSession(): Promise<void> {
    await meridianDb.calibrationSessions.delete('primary');
  }

  async applyCalibrationWorkspace(bundle: CalibrationWorkspaceBundle): Promise<CalibrationApplyResult> {
    let alreadyApplied = false;

    await meridianDb.transaction(
      'rw',
      [
        meridianDb.profile,
        meridianDb.preferences,
        meridianDb.focusSettings,
        meridianDb.goals,
        meridianDb.milestones,
        meridianDb.habits,
        meridianDb.tasks,
        meridianDb.calibrationSessions,
      ],
      async () => {
        const existingPrefs = (await meridianDb.preferences.get('primary')) ?? createDefaultPreferences();
        const appliedIds = new Set(existingPrefs.appliedCalibrationInitIds ?? []);

        if (appliedIds.has(bundle.initializationId)) {
          alreadyApplied = true;
          return;
        }

        const nowIso = new Date().toISOString();
        const existingProfile = (await meridianDb.profile.get('primary')) ?? createDefaultProfile();
        const existingFocus = (await meridianDb.focusSettings.get('primary')) ?? createDefaultFocusSettings();

        // Insert only new calibration records without overwriting any existing user-created records
        if (bundle.goals.length > 0) {
          const existingGoalIds = new Set((await meridianDb.goals.toArray()).map((g) => g.id));
          const newGoals = bundle.goals.filter((g) => !existingGoalIds.has(g.id));
          if (newGoals.length > 0) await meridianDb.goals.bulkAdd(newGoals);
        }

        if (bundle.milestones.length > 0) {
          const existingMsIds = new Set((await meridianDb.milestones.toArray()).map((m) => m.id));
          const newMilestones = bundle.milestones.filter((m) => !existingMsIds.has(m.id));
          if (newMilestones.length > 0) await meridianDb.milestones.bulkAdd(newMilestones);
        }

        if (bundle.habits.length > 0) {
          const existingHabitIds = new Set((await meridianDb.habits.toArray()).map((h) => h.id));
          const newHabits = bundle.habits.filter((h) => !existingHabitIds.has(h.id));
          if (newHabits.length > 0) await meridianDb.habits.bulkAdd(newHabits);
        }

        if (bundle.tasks.length > 0) {
          const existingTaskIds = new Set((await meridianDb.tasks.toArray()).map((t) => t.id));
          const newTasks = bundle.tasks.filter((t) => !existingTaskIds.has(t.id));
          if (newTasks.length > 0) await meridianDb.tasks.bulkAdd(newTasks);
        }

        if (bundle.focusSettingsPatch) {
          await meridianDb.focusSettings.put({
            ...existingFocus,
            ...bundle.focusSettingsPatch,
            id: 'primary',
          });
        }

        appliedIds.add(bundle.initializationId);
        await meridianDb.preferences.put({
          ...existingPrefs,
          coachingTone: bundle.preferencesPatch.coachingTone,
          enabledModules: bundle.preferencesPatch.enabledModules,
          appliedCalibrationInitIds: Array.from(appliedIds),
          usingSampleData: false,
          updatedAt: nowIso,
        });

        await meridianDb.profile.put({
          ...existingProfile,
          ...(bundle.profilePatch.displayName ? { displayName: bundle.profilePatch.displayName } : {}),
          ...(bundle.profilePatch.bio ? { bio: bundle.profilePatch.bio } : {}),
          ...(bundle.profilePatch.focusAreas && bundle.profilePatch.focusAreas.length > 0
            ? { focusAreas: bundle.profilePatch.focusAreas }
            : {}),
          onboardingCompleted: true,
          updatedAt: nowIso,
        });

        await meridianDb.calibrationSessions.put(bundle.completedSession);
      },
    );

    const snapshot = await this.loadAll();
    return {
      applied: !alreadyApplied,
      alreadyApplied,
      snapshot,
    };
  }

  async getDailyAffirmation(dateKey: string): Promise<DailyAffirmation | null> {
    return (await meridianDb.dailyAffirmations.get(dateKey)) ?? null;
  }

  async saveDailyAffirmation(item: DailyAffirmation): Promise<void> {
    await meridianDb.dailyAffirmations.put(item);
  }

  async upsertXpLedgerRecord(record: XPRewardRecord): Promise<void> {
    await meridianDb.transaction('rw', meridianDb.xpLedger, meridianDb.profile, async () => {
      const existing = await meridianDb.xpLedger.where('idempotencyKey').equals(record.idempotencyKey).first();
      if (existing) {
        // Append-only integrity: never downgrade a committed record
        if (existing.status === 'committed') return;
        await meridianDb.xpLedger.put({ ...existing, ...record, id: existing.id });
      } else {
        await meridianDb.xpLedger.put(record);
      }
      const allRewards = await meridianDb.xpLedger.toArray();
      const committedXp = computeCommittedXp(allRewards);
      const prof = await meridianDb.profile.get('primary');
      if (prof && prof.xp !== committedXp) {
        await meridianDb.profile.put({ ...prof, xp: committedXp, updatedAt: new Date().toISOString() });
      }
    });
  }

  async upsertDaySessionRecord(session: DaySessionRecord): Promise<void> {
    await meridianDb.daySessions.put(session);
  }

  async applyPulledSyncBatch(batch: import('../../application/ports').PulledSyncBatchMutation): Promise<void> {
    await meridianDb.transaction(
      'rw',
      [
        meridianDb.goals,
        meridianDb.milestones,
        meridianDb.habits,
        meridianDb.habitLogs,
        meridianDb.tasks,
        meridianDb.calendarEvents,
        meridianDb.preferences,
        meridianDb.focusSettings,
        meridianDb.reflections,
        meridianDb.conversations,
        meridianDb.messages,
        meridianDb.xpLedger,
        meridianDb.daySessions,
        meridianDb.profile,
      ],
      async () => {
        if (batch.upserts.goals.length > 0) await meridianDb.goals.bulkPut(batch.upserts.goals);
        if (batch.upserts.milestones.length > 0) await meridianDb.milestones.bulkPut(batch.upserts.milestones);
        if (batch.upserts.habits.length > 0) await meridianDb.habits.bulkPut(batch.upserts.habits);
        if (batch.upserts.habitLogs.length > 0) await meridianDb.habitLogs.bulkPut(batch.upserts.habitLogs);
        if (batch.upserts.tasks.length > 0) await meridianDb.tasks.bulkPut(batch.upserts.tasks);
        if (batch.upserts.calendarEvents.length > 0) await meridianDb.calendarEvents.bulkPut(batch.upserts.calendarEvents);
        if (batch.upserts.preferences) await meridianDb.preferences.put(batch.upserts.preferences);
        if (batch.upserts.focusSettings) await meridianDb.focusSettings.put(batch.upserts.focusSettings);
        if (batch.upserts.reflections.length > 0) await meridianDb.reflections.bulkPut(batch.upserts.reflections);
        if (batch.upserts.conversations.length > 0) await meridianDb.conversations.bulkPut(batch.upserts.conversations);
        if (batch.upserts.messages.length > 0) await meridianDb.messages.bulkPut(batch.upserts.messages);

        for (const id of batch.deletes.goalIds) {
          await meridianDb.goals.delete(id);
          await meridianDb.milestones.where('goalId').equals(id).delete();
        }
        if (batch.deletes.milestoneIds.length > 0) await meridianDb.milestones.bulkDelete(batch.deletes.milestoneIds);
        for (const id of batch.deletes.habitIds) {
          await meridianDb.habits.delete(id);
          await meridianDb.habitLogs.where('habitId').equals(id).delete();
        }
        if (batch.deletes.habitLogIds.length > 0) await meridianDb.habitLogs.bulkDelete(batch.deletes.habitLogIds);
        if (batch.deletes.taskIds.length > 0) await meridianDb.tasks.bulkDelete(batch.deletes.taskIds);
        if (batch.deletes.calendarEventIds.length > 0) {
          await meridianDb.calendarEvents.bulkDelete(batch.deletes.calendarEventIds);
        }
        if (batch.deletes.reflectionIds.length > 0) await meridianDb.reflections.bulkDelete(batch.deletes.reflectionIds);
        for (const id of batch.deletes.conversationIds) {
          await meridianDb.conversations.delete(id);
          await meridianDb.messages.where('conversationId').equals(id).delete();
        }

        if (batch.mergedXpLedger && batch.mergedXpLedger.length > 0) {
          await meridianDb.xpLedger.bulkPut(batch.mergedXpLedger);
        }
        if (batch.mergedDaySessions && batch.mergedDaySessions.length > 0) {
          await meridianDb.daySessions.bulkPut(batch.mergedDaySessions);
        }
        if (typeof batch.authoritativeCommittedXp === 'number') {
          const prof = await meridianDb.profile.get('primary');
          if (prof && prof.xp !== batch.authoritativeCommittedXp) {
            await meridianDb.profile.put({
              ...prof,
              xp: batch.authoritativeCommittedXp,
              updatedAt: new Date().toISOString(),
            });
          }
        }
      },
    );
  }

  async replaceAllData(snapshot: Partial<AppDataSnapshot>): Promise<AppDataSnapshot> {
    // Validate the complete shape before the destructive clear so a malformed
    // caller cannot leave IndexedDB empty or partially populated.
    assertReplacementSnapshotSafe(snapshot);
    await meridianDb.transaction('rw', meridianDb.tables, async () => {
      for (const table of meridianDb.tables) {
        await table.clear();
      }
      const importedProfile = snapshot.profile ?? createDefaultProfile();
      const importedPrefs = snapshot.preferences
        ? { ...createDefaultPreferences(), ...snapshot.preferences, timeZone: snapshot.preferences.timeZone || getDefaultTimezone() }
        : createDefaultPreferences();

      await meridianDb.profile.put(importedProfile);
      await meridianDb.preferences.put(importedPrefs);
      await meridianDb.focusSettings.put(snapshot.focusSettings ?? createDefaultFocusSettings());
      if (snapshot.habits?.length) await meridianDb.habits.bulkPut(snapshot.habits);
      if (snapshot.habitLogs?.length) await meridianDb.habitLogs.bulkPut(snapshot.habitLogs);
      if (snapshot.goals?.length) await meridianDb.goals.bulkPut(snapshot.goals);
      if (snapshot.milestones?.length) await meridianDb.milestones.bulkPut(snapshot.milestones);
      if (snapshot.tasks?.length) await meridianDb.tasks.bulkPut(snapshot.tasks);
      if (snapshot.calendarEvents?.length) await meridianDb.calendarEvents.bulkPut(snapshot.calendarEvents);
      if (snapshot.exercises?.length) await meridianDb.exercises.bulkPut(snapshot.exercises);
      else await meridianDb.exercises.bulkPut(DEFAULT_EXERCISES);
      if (snapshot.workoutTemplates?.length) await meridianDb.workoutTemplates.bulkPut(snapshot.workoutTemplates);
      else await meridianDb.workoutTemplates.bulkPut(DEFAULT_TEMPLATES);
      if (snapshot.workoutSessions?.length) await meridianDb.workoutSessions.bulkPut(snapshot.workoutSessions);
      if (snapshot.meals?.length) await meridianDb.meals.bulkPut(snapshot.meals);
      if (snapshot.focusSessions?.length) await meridianDb.focusSessions.bulkPut(snapshot.focusSessions);
      if (snapshot.distractions?.length) await meridianDb.distractions.bulkPut(snapshot.distractions);
      if (snapshot.reflections?.length) await meridianDb.reflections.bulkPut(snapshot.reflections);
      if (snapshot.conversations?.length) await meridianDb.conversations.bulkPut(snapshot.conversations);
      if (snapshot.messages?.length) await meridianDb.messages.bulkPut(snapshot.messages);
      if (snapshot.socialSessions?.length) await meridianDb.socialSessions.bulkPut(snapshot.socialSessions);
      if (snapshot.wellnessEntries?.length) await meridianDb.wellnessEntries.bulkPut(snapshot.wellnessEntries);
      if (snapshot.outfitEntries?.length) await meridianDb.outfitEntries.bulkPut(snapshot.outfitEntries);
      if (snapshot.breathingSessions?.length) await meridianDb.breathingSessions.bulkPut(snapshot.breathingSessions);
      if (snapshot.challenges?.length) await meridianDb.challenges.bulkPut(snapshot.challenges);
      else await meridianDb.challenges.bulkPut(createDefaultChallenges());
      if (snapshot.userAchievements?.length) await meridianDb.userAchievements.bulkPut(snapshot.userAchievements);
      if (snapshot.progressSnapshots?.length) await meridianDb.progressSnapshots.bulkPut(snapshot.progressSnapshots);

      if (snapshot.xpLedger && snapshot.xpLedger.length > 0) {
        await meridianDb.xpLedger.bulkPut(snapshot.xpLedger);
        if (snapshot.daySessions?.length) await meridianDb.daySessions.bulkPut(snapshot.daySessions);
        const committedXp = computeCommittedXp(snapshot.xpLedger);
        const level = calculateLevelInfo(committedXp).level;
        const nowIso = new Date().toISOString();
        const tz = resolveTimezone(importedPrefs.timeZone ?? getDefaultTimezone());
        await meridianDb.profile.put({ ...importedProfile, xp: committedXp, updatedAt: nowIso });
        await meridianDb.xpMeta.put(
          snapshot.xpMeta ?? {
            id: 'primary',
            schemaVersion: 5,
            migratedLegacyXp: 0,
            migratedAt: nowIso,
            lastActiveDayId: getDateKeyInTimezone(new Date(nowIso), tz),
            lastTimeZone: tz,
            lastCelebratedLevel: level,
            updatedAt: nowIso,
          },
        );
      } else {
        // Reconcile pre-v5 backup seamlessly into v5 ledger
        const migration = buildLegacyMigrationRecords({
          profileXp: importedProfile.xp,
          entities: {
            habits: snapshot.habits ?? [],
            habitLogs: snapshot.habitLogs ?? [],
            tasks: snapshot.tasks ?? [],
            goals: snapshot.goals ?? [],
            milestones: snapshot.milestones ?? [],
            challenges: snapshot.challenges ?? [],
            focusSessions: snapshot.focusSessions ?? [],
            workoutSessions: snapshot.workoutSessions ?? [],
            reflections: snapshot.reflections ?? [],
            socialSessions: snapshot.socialSessions ?? [],
            breathingSessions: snapshot.breathingSessions ?? [],
            meals: snapshot.meals ?? [],
          },
          userAchievements: snapshot.userAchievements ?? [],
          timeZone: importedPrefs.timeZone,
        });
        if (migration.newRecords.length > 0) {
          await meridianDb.xpLedger.bulkPut(migration.newRecords);
        }
        if (snapshot.daySessions?.length) await meridianDb.daySessions.bulkPut(snapshot.daySessions);
        await meridianDb.xpMeta.put(migration.meta);
        await meridianDb.profile.put({
          ...importedProfile,
          xp: migration.authoritativeCommittedXp,
          updatedAt: new Date().toISOString(),
        });
      }
    });
    return this.loadAll();
  }

  async resetAllData(): Promise<AppDataSnapshot> {
    await meridianDb.transaction('rw', meridianDb.tables, async () => {
      for (const table of meridianDb.tables) {
        await table.clear();
      }
    });
    return this.initialize();
  }
}
