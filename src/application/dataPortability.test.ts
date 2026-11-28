import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExportPayload, resolveImportSnapshot, validateAndPreviewImport } from './dataPortability';
import type { AppDataSnapshot } from './ports';

function emptySnapshot(): AppDataSnapshot {
  return {
    profile: {
      id: 'primary',
      displayName: 'Alex',
      bio: '',
      focusAreas: [],
      onboardingCompleted: true,
      xp: 100,
      streakShields: 2,
      equippedBadgeId: null,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
    },
    preferences: {
      id: 'primary',
      theme: 'light',
      accent: 'pine',
      selectedModel: 'gemini-4-hydrogen',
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
      dashboardOrder: ['priorities', 'habits', 'goals', 'focus', 'coach', 'weekly', 'achievements'],
      hiddenWidgets: [],
      developerAdPreview: false,
      usingSampleData: false,
      updatedAt: '2026-11-01',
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

test('export strips secret-like fields and validates cleanly on re-import', () => {
  const snap = emptySnapshot();
  (snap.profile as unknown as Record<string, unknown>).apiKey = 'SHOULD_NOT_EXPORT';
  const exported = buildExportPayload(snap);
  assert.equal((exported.data.profile as unknown as Record<string, unknown>).apiKey, undefined);

  const preview = validateAndPreviewImport(JSON.stringify(exported), snap);
  assert.equal(preview.valid, true);
  assert.equal(preview.counts?.habits, 0);
});

test('import preview rejects invalid JSON and detects duplicate IDs during merge', () => {
  const snap = emptySnapshot();
  const invalid = validateAndPreviewImport('{bad-json', snap);
  assert.equal(invalid.valid, false);

  snap.tasks.push({
    id: 't1',
    title: 'Local title',
    notes: '',
    date: '2026-11-27',
    block: 'morning',
    priority: 'medium',
    category: 'Work',
    estimatedMinutes: 25,
    recurrence: 'none',
    completed: false,
    order: 0,
    createdAt: '',
    updatedAt: '',
  });
  const exported = buildExportPayload(snap);
  exported.data.tasks[0].title = 'Imported title';

  const preview = validateAndPreviewImport(JSON.stringify(exported), snap);
  assert.equal(preview.valid, true);
  assert.equal(preview.duplicateIdsCount, 1);

  const kept = resolveImportSnapshot(snap, exported, 'merge_keep_existing');
  assert.equal(kept.tasks?.[0].title, 'Local title');

  const preferred = resolveImportSnapshot(snap, exported, 'merge_prefer_imported');
  assert.equal(preferred.tasks?.[0].title, 'Imported title');
});
