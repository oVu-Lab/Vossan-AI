import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExportPayload, resolveCloudRestoreSnapshot } from './dataPortability';
import type { AppDataSnapshot } from './ports';

function snapshot(): AppDataSnapshot {
  return {
    profile: {
      id: 'primary',
      displayName: 'Local User',
      bio: '',
      focusAreas: [],
      onboardingCompleted: true,
      xp: 0,
      streakShields: 2,
      equippedBadgeId: null,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    preferences: {
      id: 'primary',
      theme: 'dark',
      accent: 'pine',
      selectedModel: 'auto',
      coachingTone: 'direct',
      aiPrivacy: {
        includeGoals: true,
        includeHabits: true,
        includeTasks: true,
        includeReflections: true,
        includeWorkouts: true,
        includeNutrition: false,
      },
      notifications: {
        enabled: false,
        habits: true,
        tasks: true,
        focus: true,
        reflections: true,
        weeklyReviews: true,
        challenges: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:30',
      },
      dashboardOrder: ['priorities'],
      hiddenWidgets: [],
      developerAdPreview: false,
      usingSampleData: false,
      updatedAt: '2026-01-01',
    },
    habits: [],
    habitLogs: [],
    goals: [],
    milestones: [],
    tasks: [],
    calendarEvents: [],
    exercises: [],
    workoutTemplates: [],
    workoutSessions: [],
    meals: [],
    focusSessions: [],
    distractions: [],
    focusSettings: {
      id: 'primary',
      distractingSites: [],
      dailyGoalMinutes: 60,
      focusRoutineSteps: [],
      usageBoundaryNote: '',
    },
    reflections: [],
    conversations: [],
    messages: [],
    socialSessions: [],
    wellnessEntries: [],
    outfitEntries: [],
    breathingSessions: [],
    challenges: [],
    userAchievements: [],
    progressSnapshots: [],
  };
}

test('verified cloud payloads restore locally only after full schema validation', () => {
  const local = snapshot();
  const exported = buildExportPayload(local);
  (exported.data.profile as { displayName: string }).displayName = 'Cloud User';
  const resolved = resolveCloudRestoreSnapshot(exported as unknown as Record<string, unknown>, local);
  assert.equal(resolved.profile?.displayName, 'Cloud User');
  assert.equal(resolved.preferences?.theme, 'dark');
});

test('malformed verified cloud payloads are rejected before the destructive local replace', () => {
  const local = snapshot();
  const exported = buildExportPayload(local);
  (exported.data as unknown as Record<string, unknown>).goals = [{ id: '' }];
  assert.throws(
    () => resolveCloudRestoreSnapshot(exported as unknown as Record<string, unknown>, local),
    /schema/i,
  );
});

test('legacy top-level cloud payloads are accepted and normalized', () => {
  const local = snapshot();
  const exported = buildExportPayload(local);
  const legacy = { ...exported.data };
  const resolved = resolveCloudRestoreSnapshot(legacy as unknown as Record<string, unknown>, local);
  assert.equal(resolved.profile?.displayName, 'Local User');
  assert.ok(Array.isArray(resolved.habits));
});
