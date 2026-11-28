import type {
  AppDataSnapshot,
  CalibrationApplyResult,
  CalibrationWorkspaceBundle,
  MeridianRepository,
} from '../../application/ports';
import { toDateKey } from '../../domain/dates';
import type {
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
  UserAchievement,
  UserPreferences,
  UserProfile,
  WellnessEntry,
  WorkoutSession,
  WorkoutTemplate,
} from '../../domain/types';
import {
  buildSampleStarterData,
  createDefaultChallenges,
  createDefaultFocusSettings,
  createDefaultPreferences,
  createDefaultProfile,
  DEFAULT_EXERCISES,
  DEFAULT_TEMPLATES,
  meridianDb,
} from './meridianDb';

export class DexieMeridianRepository implements MeridianRepository {
  async initialize(): Promise<AppDataSnapshot> {
    await meridianDb.open();

    await meridianDb.transaction(
      'rw',
      [
        meridianDb.profile,
        meridianDb.preferences,
        meridianDb.exercises,
        meridianDb.workoutTemplates,
        meridianDb.focusSettings,
        meridianDb.challenges,
      ],
      async () => {
        const existingProfile = await meridianDb.profile.get('primary');
        if (!existingProfile) {
          await meridianDb.profile.put(createDefaultProfile());
        }
        const existingPrefs = await meridianDb.preferences.get('primary');
        if (!existingPrefs) {
          await meridianDb.preferences.put(createDefaultPreferences());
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

  async seedStarterSampleData(): Promise<AppDataSnapshot> {
    const sample = buildSampleStarterData();
    await meridianDb.transaction(
      'rw',
      [
        meridianDb.habits,
        meridianDb.habitLogs,
        meridianDb.goals,
        meridianDb.milestones,
        meridianDb.tasks,
        meridianDb.focusSessions,
        meridianDb.workoutSessions,
        meridianDb.meals,
        meridianDb.reflections,
        meridianDb.calendarEvents,
        meridianDb.challenges,
        meridianDb.preferences,
        meridianDb.profile,
      ],
      async () => {
        await meridianDb.habits.bulkPut(sample.habits);
        await meridianDb.habitLogs.bulkPut(sample.habitLogs);
        await meridianDb.goals.bulkPut(sample.goals);
        await meridianDb.milestones.bulkPut(sample.milestones);
        await meridianDb.tasks.bulkPut(sample.tasks);
        await meridianDb.focusSessions.bulkPut(sample.focusSessions);
        await meridianDb.workoutSessions.bulkPut(sample.workoutSessions);
        await meridianDb.meals.bulkPut(sample.meals);
        await meridianDb.reflections.bulkPut(sample.reflections);
        await meridianDb.calendarEvents.bulkPut(sample.calendarEvents);
        await meridianDb.challenges.bulkPut(sample.challenges);

        const prefs = (await meridianDb.preferences.get('primary')) ?? createDefaultPreferences();
        await meridianDb.preferences.put({ ...prefs, usingSampleData: true, updatedAt: new Date().toISOString() });

        const prof = (await meridianDb.profile.get('primary')) ?? createDefaultProfile();
        await meridianDb.profile.put({ ...prof, xp: Math.max(prof.xp, 240), updatedAt: new Date().toISOString() });
      },
    );
    return this.loadAll();
  }

  async replaceAllData(snapshot: Partial<AppDataSnapshot>): Promise<AppDataSnapshot> {
    await meridianDb.transaction('rw', meridianDb.tables, async () => {
      for (const table of meridianDb.tables) {
        await table.clear();
      }
      await meridianDb.profile.put(snapshot.profile ?? createDefaultProfile());
      await meridianDb.preferences.put(snapshot.preferences ?? createDefaultPreferences());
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
