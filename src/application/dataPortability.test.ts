import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertReplacementSnapshotSafe,
  buildExportPayload,
  resolveCloudRestoreSnapshot,
  resolveImportSnapshot,
  validateAndPreviewImport,
} from './dataPortability';
import { MAX_LOCAL_BACKUP_BYTES } from '../domain/schemas';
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

test('export strips credential-like values at every nesting depth (objects and arrays) while preserving legitimate sibling data', () => {
  const snap = emptySnapshot();
  const secretMarker = 'NEVER_EXPORT_THIS_CREDENTIAL';
  const legitMarker = 'LEGITIMATE_USER_DATA_MUST_SURVIVE';

  // Nested object inside a nested array inside a top-level record.
  (snap.goals as unknown as Record<string, unknown>[]).push({
    id: 'g-nested',
    title: legitMarker,
    providerConfig: {
      apiKey: `gemini-${secretMarker}`,
      auth: {
        sessionToken: `sess-${secretMarker}`,
        recoveryKey: `rk-${secretMarker}`,
        privateKeyJwk: { kty: 'EC', d: secretMarker },
        note: legitMarker,
      },
      customProviders: [
        {
          baseUrl: 'https://api.example.com/v1',
          apiKey: `cust-${secretMarker}`,
          password: `pw-${secretMarker}`,
          model: legitMarker,
        },
      ],
    },
  });
  // Top-level array of messages with nested metadata.
  (snap.messages as unknown as Record<string, unknown>[]).push({
    id: 'm-nested',
    role: 'user',
    content: legitMarker,
    metadata: {
      api_key: `snake-${secretMarker}`,
      'X-Api-Key': `header-${secretMarker}`,
      passphrase: `pp-${secretMarker}`,
      tags: [legitMarker, { clientSecret: `cs-${secretMarker}` }],
    },
  });
  // Shape-based detection: raw JWK material is stripped regardless of its property name.
  (snap.messages as unknown as Record<string, unknown>[]).push({
    id: 'm-jwk',
    role: 'user',
    content: legitMarker,
    metadata: {
      deviceKey: { kty: 'EC', crv: 'P-256', x: 'PUB_X', y: 'PUB_Y', d: secretMarker }, // EC private
      vault: [{ kty: 'oct', k: secretMarker, alg: 'A256GCM' }], // symmetric
      authorization: `Bearer ${secretMarker}`,
      cookie: `sid=${secretMarker}`,
      recoveryCode: secretMarker,
      masterKey: secretMarker,
      keyMaterial: secretMarker,
      amk: secretMarker,
      jwk: { kty: 'EC', d: secretMarker },
      // Legitimate fields that merely *contain* sensitive-looking substrings must survive.
      keyboardShortcuts: 'Ctrl+K',
      dateKey: '2026-12-01',
      note: legitMarker,
    },
  });

  const serialized = JSON.stringify(buildExportPayload(snap));

  // No credential marker survives at any depth.
  assert.equal(serialized.includes(secretMarker), false, 'credential-like values leaked into export');
  // No credential-like KEY survives at any depth (so even an empty value cannot be re-introduced).
  for (const keyName of [
    'apiKey',
    'sessionToken',
    'recoveryKey',
    'privateKeyJwk',
    'password',
    'api_key',
    'X-Api-Key',
    'passphrase',
    'clientSecret',
    'deviceKey',
    'vault',
    'authorization',
    'cookie',
    'recoveryCode',
    'masterKey',
    'keyMaterial',
    'amk',
    'jwk',
  ]) {
    assert.equal(serialized.includes(`"${keyName}"`), false, `credential-like key "${keyName}" survived export`);
  }
  // Legitimate user data on the same records is preserved.
  assert.equal(serialized.includes(legitMarker), true, 'legitimate sibling data was wrongly stripped');
  assert.ok(serialized.includes('"id":"g-nested"'));
  assert.ok(serialized.includes('"id":"m-nested"'));
  assert.ok(serialized.includes('"id":"m-jwk"'));
  assert.ok(serialized.includes('https://api.example.com/v1'), 'non-secret provider base URL should survive');
  assert.ok(serialized.includes('Ctrl+K'), 'legitimate keyboard shortcut must survive');
  assert.ok(serialized.includes('2026-12-01'), 'legitimate date key must survive');

  // Export remains re-importable after sanitization.
  const preview = validateAndPreviewImport(serialized, emptySnapshot());
  assert.equal(preview.valid, true, preview.error);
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

test('import preview rejects truncated JSON and malformed records', () => {
  const snap = emptySnapshot();
  const exported = buildExportPayload(snap);
  const text = JSON.stringify(exported);
  assert.equal(validateAndPreviewImport(text.slice(0, text.length / 2), snap).valid, false);

  exported.data.habits.push({ title: 'Missing id' } as never);
  const malformed = validateAndPreviewImport(JSON.stringify(exported), snap);
  assert.equal(malformed.valid, false);
  assert.match(malformed.error ?? '', /schema/i);
});

test('import preview rejects unsupported versions, duplicate ids, and oversized payloads', () => {
  const snap = emptySnapshot();
  const exported = buildExportPayload(snap);

  exported.schemaVersion = 99;
  const newer = validateAndPreviewImport(JSON.stringify(exported), snap);
  assert.equal(newer.valid, false);
  assert.match(newer.error ?? '', /newer version/i);

  exported.schemaVersion = 1;
  const duplicate = { id: 'habit-duplicate', name: 'Duplicate', createdAt: '', updatedAt: '' };
  exported.data.habits.push(duplicate as never);
  exported.data.habits.push({ ...duplicate } as never);
  const dupPreview = validateAndPreviewImport(JSON.stringify(exported), snap);
  assert.equal(dupPreview.valid, false);
  assert.match(dupPreview.error ?? '', /duplicate record/i);

  const oversized = validateAndPreviewImport('x'.repeat(MAX_LOCAL_BACKUP_BYTES + 1), snap);
  assert.equal(oversized.valid, false);
  assert.match(oversized.error ?? '', /exceeds/i);
});

test('import preview surfaces integrity warnings without rejecting valid data', () => {
  const snap = emptySnapshot();
  const exported = buildExportPayload(snap);
  exported.data.habitLogs.push({
    id: 'hlog-orphan',
    habitId: 'missing-habit',
    date: '2026-12-01',
    value: 1,
    completed: true,
    updatedAt: '2026-12-01',
  } as never);
  const preview = validateAndPreviewImport(JSON.stringify(exported), snap);
  assert.equal(preview.valid, true);
  assert.ok(preview.warnings?.some((warning) => warning.includes('missing habit')));
});

test('replacement snapshot guard rejects malformed data before a destructive clear', () => {
  const snap = emptySnapshot();
  assert.doesNotThrow(() => assertReplacementSnapshotSafe({ habits: snap.habits }));
  assert.throws(
    () => assertReplacementSnapshotSafe({ habits: [{ title: 'No id' }] as never }),
    /not changed/i,
  );
  assert.throws(
    () => assertReplacementSnapshotSafe({ profile: 'not-an-object' as never }),
    /not changed/i,
  );
  assert.throws(
    () => assertReplacementSnapshotSafe({ habitLogs: 'not-an-array' as never }),
    /not changed/i,
  );
});

test('cloud restore resolves both export envelopes and legacy raw snapshots deterministically', () => {
  const snap = emptySnapshot();
  const exported = buildExportPayload(snap);
  const fromEnvelope = resolveCloudRestoreSnapshot(exported as unknown as Record<string, unknown>, snap);
  assert.equal(fromEnvelope.profile?.displayName, 'Alex');

  const legacy = { ...exported.data };
  const fromLegacy = resolveCloudRestoreSnapshot(legacy as unknown as Record<string, unknown>, snap);
  assert.equal(fromLegacy.profile?.displayName, 'Alex');

  const tampered = { ...legacy, habits: [{ title: 'Invalid' }] };
  assert.throws(
    () => resolveCloudRestoreSnapshot(tampered as unknown as Record<string, unknown>, snap),
    /schema|invalid/i,
  );
});
