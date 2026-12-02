import type { MeridianExportPayload } from '../domain/types';
import type { AppDataSnapshot } from './ports';
import {
  CURRENT_EXPORT_SCHEMA_VERSION,
  ExportPayloadSchema,
  MAX_LOCAL_BACKUP_BYTES,
} from '../domain/schemas';
import { APP_CONFIG } from '../config/appConfig';

export interface ImportPreviewSummary {
  valid: boolean;
  error?: string;
  schemaVersion?: number;
  exportedAt?: string;
  counts?: {
    habits: number;
    habitLogs: number;
    goals: number;
    tasks: number;
    workouts: number;
    meals: number;
    focusSessions: number;
    reflections: number;
    conversations: number;
    challenges: number;
  };
  duplicateIdsCount?: number;
  warnings?: string[];
  payload?: MeridianExportPayload;
}

/**
 * Strips any accidental secret-like values defensively before export.
 *
 * Two independent layers, applied at EVERY nesting depth (objects and arrays):
 *
 * 1. Key-name denylist — drops the whole property when its name looks credential-like.
 *    Covers: apiKey / api_key / X-Api-Key, secret, clientSecret, token, sessionToken,
 *    password, passphrase, authorization, cookie, privateKey, privateKeyJwk, jwk,
 *    recoveryKey, recoveryCode, wrappedKey, amk, masterKey, keyMaterial, credentials, and vault.
 *    Bare single-letter names (`d`, `k`) are intentionally NOT in the denylist because they
 *    are common data keys; raw JWK material is instead caught by shape detection below.
 *
 * 2. Shape detection — a JWK private-key object ({ kty, d }) or symmetric JWK ({ kty, k })
 *    is raw key material regardless of what property name it sits under.
 *
 * Legitimate sibling data is always preserved; only the credential-bearing property
 * (or the JWK object itself) is removed. This is defense-in-depth: the typed domain
 * (`src/domain/types.ts` SECURITY INVARIANT) currently has no credential fields, and
 * BYOK keys live in `localStorage`, outside the export snapshot. This guards against
 * future regressions and accidental embedding via free-form metadata.
 */
const SECRET_KEY_NAME_REGEX =
  /api[-_]?key|secret|token|password|passphrase|authorization|cookie|private[-_]?key|jwk|recovery[-_]?(key|code|blob)|wrapped[-_]?key|master[-_]?key|key[-_]?material|credentials|vault|^amk$/i;

function isPrivateKeyJwk(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return typeof obj.kty === 'string' && (typeof obj.d === 'string' || typeof obj.k === 'string');
}

function sanitizeRecord<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => !isPrivateKeyJwk(item))
      .map((item) => sanitizeRecord(item)) as unknown as T;
  }
  if (isPrivateKeyJwk(value)) {
    // Raw asymmetric/symmetric key material — drop the entire object.
    return undefined as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY_NAME_REGEX.test(k)) {
      continue;
    }
    const sanitizedChild = sanitizeRecord(v);
    if (sanitizedChild !== undefined) {
      out[k] = sanitizedChild;
    }
  }
  return out as T;
}

export function buildExportPayload(snapshot: AppDataSnapshot): MeridianExportPayload {
  const raw: MeridianExportPayload = {
    schemaVersion: APP_CONFIG.dbVersion,
    exportedAt: new Date().toISOString(),
    appName: APP_CONFIG.name,
    data: {
      profile: snapshot.profile,
      preferences: snapshot.preferences,
      habits: snapshot.habits,
      habitLogs: snapshot.habitLogs,
      goals: snapshot.goals,
      milestones: snapshot.milestones,
      tasks: snapshot.tasks,
      calendarEvents: snapshot.calendarEvents,
      exercises: snapshot.exercises,
      workoutTemplates: snapshot.workoutTemplates,
      workoutSessions: snapshot.workoutSessions,
      meals: snapshot.meals,
      focusSessions: snapshot.focusSessions,
      distractions: snapshot.distractions,
      focusSettings: snapshot.focusSettings,
      reflections: snapshot.reflections,
      conversations: snapshot.conversations,
      messages: snapshot.messages,
      socialSessions: snapshot.socialSessions,
      wellnessEntries: snapshot.wellnessEntries,
      outfitEntries: snapshot.outfitEntries,
      breathingSessions: snapshot.breathingSessions,
      challenges: snapshot.challenges,
      userAchievements: snapshot.userAchievements,
      progressSnapshots: snapshot.progressSnapshots,
      xpLedger: snapshot.xpLedger ?? [],
      daySessions: snapshot.daySessions ?? [],
      xpMeta: snapshot.xpMeta ?? null,
    },
  };
  return sanitizeRecord(raw);
}

export function validateAndPreviewImport(
  rawJsonText: string,
  existing: AppDataSnapshot,
): ImportPreviewSummary {
  const byteSize = new TextEncoder().encode(rawJsonText).byteLength;
  if (byteSize > MAX_LOCAL_BACKUP_BYTES) {
    return {
      valid: false,
      error: `This backup is ${Math.ceil(byteSize / (1024 * 1024))} MB, which exceeds the ${Math.floor(
        MAX_LOCAL_BACKUP_BYTES / (1024 * 1024),
      )} MB local import limit. Export a smaller backup or remove large AI history before retrying.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return { valid: false, error: 'Invalid JSON file. Please select a valid Meridian export file.' };
  }

  const check = ExportPayloadSchema.safeParse(parsed);
  if (!check.success) {
    const firstIssue = check.error.issues[0];
    const detail = firstIssue?.message ? ` ${firstIssue.message}` : '';
    return {
      valid: false,
      error: `This file does not match the Meridian backup schema.${detail}`,
    };
  }

  const payload = check.data as unknown as MeridianExportPayload;
  if (payload.schemaVersion > CURRENT_EXPORT_SCHEMA_VERSION) {
    return {
      valid: false,
      error: `This backup was created by a newer version of Vossan AI (schema ${payload.schemaVersion}). Update the app before importing.`,
    };
  }

  const duplicateWithinPayload = countDuplicateIdsWithinPayload(payload);
  if (duplicateWithinPayload > 0) {
    return {
      valid: false,
      error: `This backup contains ${duplicateWithinPayload} duplicate record id${
        duplicateWithinPayload === 1 ? '' : 's'
      }. It may be corrupted and was not imported.`,
    };
  }

  const warnings = collectIntegrityWarnings(payload);
  const existingIds = new Set<string>([
    ...existing.habits.map((h) => h.id),
    ...existing.goals.map((g) => g.id),
    ...existing.tasks.map((t) => t.id),
    ...existing.workoutSessions.map((w) => w.id),
    ...existing.meals.map((m) => m.id),
    ...existing.reflections.map((r) => r.id),
  ]);

  const incomingIds = [
    ...payload.data.habits.map((h) => h.id),
    ...payload.data.goals.map((g) => g.id),
    ...payload.data.tasks.map((t) => t.id),
    ...payload.data.workoutSessions.map((w) => w.id),
    ...payload.data.meals.map((m) => m.id),
    ...payload.data.reflections.map((r) => r.id),
  ];

  const duplicateIdsCount = incomingIds.filter((id) => existingIds.has(id)).length;

  return {
    valid: true,
    schemaVersion: payload.schemaVersion,
    exportedAt: payload.exportedAt,
    counts: {
      habits: payload.data.habits.length,
      habitLogs: payload.data.habitLogs.length,
      goals: payload.data.goals.length,
      tasks: payload.data.tasks.length,
      workouts: payload.data.workoutSessions.length,
      meals: payload.data.meals.length,
      focusSessions: payload.data.focusSessions.length,
      reflections: payload.data.reflections.length,
      conversations: payload.data.conversations.length,
      challenges: payload.data.challenges.length,
    },
    duplicateIdsCount,
    warnings,
    payload,
  };
}

function countDuplicateIdsWithinPayload(payload: MeridianExportPayload): number {
  const collections: Array<Array<{ id?: unknown }>> = [
    payload.data.habits,
    payload.data.habitLogs,
    payload.data.goals,
    payload.data.milestones,
    payload.data.tasks,
    payload.data.calendarEvents,
    payload.data.exercises,
    payload.data.workoutTemplates,
    payload.data.workoutSessions,
    payload.data.meals,
    payload.data.focusSessions,
    payload.data.distractions,
    payload.data.reflections,
    payload.data.conversations,
    payload.data.messages,
    payload.data.socialSessions,
    payload.data.wellnessEntries,
    payload.data.outfitEntries,
    payload.data.breathingSessions,
    payload.data.challenges,
    payload.data.userAchievements,
    payload.data.progressSnapshots,
    payload.data.xpLedger ?? [],
  ];

  let duplicates = 0;
  for (const collection of collections) {
    const seen = new Set<string>();
    for (const record of collection) {
      const id = typeof record.id === 'string' ? record.id : '';
      if (!id) continue;
      if (seen.has(id)) duplicates += 1;
      else seen.add(id);
    }
  }
  return duplicates;
}

/**
 * Non-blocking integrity signals. A live workspace can legitimately contain
 * orphaned references (for example a task whose goal was deleted), so these are
 * surfaced as warnings rather than rejecting an otherwise valid backup.
 */
function collectIntegrityWarnings(payload: MeridianExportPayload): string[] {
  const warnings: string[] = [];
  const habitIds = new Set(payload.data.habits.map((h) => h.id));
  const goalIds = new Set(payload.data.goals.map((g) => g.id));
  const conversationIds = new Set(payload.data.conversations.map((c) => c.id));

  const orphanHabitLogs = payload.data.habitLogs.filter((log) => !habitIds.has(log.habitId)).length;
  if (orphanHabitLogs > 0) {
    warnings.push(`${orphanHabitLogs} habit log${orphanHabitLogs === 1 ? '' : 's'} reference a missing habit.`);
  }
  const orphanMilestones = payload.data.milestones.filter((m) => !goalIds.has(m.goalId)).length;
  if (orphanMilestones > 0) {
    warnings.push(`${orphanMilestones} milestone${orphanMilestones === 1 ? '' : 's'} reference a missing goal.`);
  }
  const orphanMessages = payload.data.messages.filter((m) => !conversationIds.has(m.conversationId)).length;
  if (orphanMessages > 0) {
    warnings.push(`${orphanMessages} AI message${orphanMessages === 1 ? '' : 's'} reference a missing conversation.`);
  }
  return warnings;
}

function mergeById<T extends { id: string }>(existing: T[], incoming: T[], preferIncoming: boolean): T[] {
  const map = new Map<string, T>();
  for (const item of existing) map.set(item.id, item);
  for (const item of incoming) {
    if (preferIncoming || !map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function mergeByDayId<T extends { dayId: string }>(
  existing: T[],
  incoming: T[],
  preferIncoming: boolean,
): T[] {
  const map = new Map<string, T>();
  for (const item of existing) map.set(item.dayId, item);
  for (const item of incoming) {
    if (preferIncoming || !map.has(item.dayId)) {
      map.set(item.dayId, item);
    }
  }
  return Array.from(map.values());
}

export function resolveImportSnapshot(
  existing: AppDataSnapshot,
  payload: MeridianExportPayload,
  strategy: 'merge_keep_existing' | 'merge_prefer_imported' | 'replace_all',
): Partial<AppDataSnapshot> {
  if (strategy === 'replace_all') {
    return {
      ...payload.data,
      profile: payload.data.profile ?? existing.profile,
      preferences: payload.data.preferences ?? existing.preferences,
      focusSettings: payload.data.focusSettings ?? existing.focusSettings,
    };
  }

  const preferIncoming = strategy === 'merge_prefer_imported';
  const mergedLedger = mergeById(
    existing.xpLedger ?? [],
    payload.data.xpLedger ?? [],
    preferIncoming,
  );
  const mergedDaySessions = mergeByDayId(
    existing.daySessions ?? [],
    payload.data.daySessions ?? [],
    preferIncoming,
  );

  return {
    profile: preferIncoming && payload.data.profile ? payload.data.profile : existing.profile,
    preferences: preferIncoming && payload.data.preferences ? payload.data.preferences : existing.preferences,
    habits: mergeById(existing.habits, payload.data.habits, preferIncoming),
    habitLogs: mergeById(existing.habitLogs, payload.data.habitLogs, preferIncoming),
    goals: mergeById(existing.goals, payload.data.goals, preferIncoming),
    milestones: mergeById(existing.milestones, payload.data.milestones, preferIncoming),
    tasks: mergeById(existing.tasks, payload.data.tasks, preferIncoming),
    calendarEvents: mergeById(existing.calendarEvents, payload.data.calendarEvents, preferIncoming),
    exercises: mergeById(existing.exercises, payload.data.exercises, preferIncoming),
    workoutTemplates: mergeById(existing.workoutTemplates, payload.data.workoutTemplates, preferIncoming),
    workoutSessions: mergeById(existing.workoutSessions, payload.data.workoutSessions, preferIncoming),
    meals: mergeById(existing.meals, payload.data.meals, preferIncoming),
    focusSessions: mergeById(existing.focusSessions, payload.data.focusSessions, preferIncoming),
    distractions: mergeById(existing.distractions, payload.data.distractions, preferIncoming),
    focusSettings: preferIncoming && payload.data.focusSettings ? payload.data.focusSettings : existing.focusSettings,
    reflections: mergeById(existing.reflections, payload.data.reflections, preferIncoming),
    conversations: mergeById(existing.conversations, payload.data.conversations, preferIncoming),
    messages: mergeById(existing.messages, payload.data.messages, preferIncoming),
    socialSessions: mergeById(existing.socialSessions, payload.data.socialSessions, preferIncoming),
    wellnessEntries: mergeById(existing.wellnessEntries, payload.data.wellnessEntries, preferIncoming),
    outfitEntries: mergeById(existing.outfitEntries, payload.data.outfitEntries, preferIncoming),
    breathingSessions: mergeById(existing.breathingSessions, payload.data.breathingSessions, preferIncoming),
    challenges: mergeById(existing.challenges, payload.data.challenges, preferIncoming),
    userAchievements: mergeById(existing.userAchievements, payload.data.userAchievements, preferIncoming),
    progressSnapshots: mergeById(existing.progressSnapshots, payload.data.progressSnapshots, preferIncoming),
    xpLedger: mergedLedger,
    daySessions: mergedDaySessions,
    xpMeta: preferIncoming && payload.data.xpMeta ? payload.data.xpMeta : existing.xpMeta ?? null,
  };
}

const REPLACEMENT_ARRAY_FIELDS = [
  'habits',
  'habitLogs',
  'goals',
  'milestones',
  'tasks',
  'calendarEvents',
  'exercises',
  'workoutTemplates',
  'workoutSessions',
  'meals',
  'focusSessions',
  'distractions',
  'reflections',
  'conversations',
  'messages',
  'socialSessions',
  'wellnessEntries',
  'outfitEntries',
  'breathingSessions',
  'challenges',
  'userAchievements',
  'progressSnapshots',
  'xpLedger',
] as const;

/**
 * Defense-in-depth guard before a destructive replace. The transaction itself is
 * atomic, but this prevents a malformed programmatic snapshot from clearing
 * IndexedDB and then inserting partial/undefined collections.
 */
export function assertReplacementSnapshotSafe(snapshot: Partial<AppDataSnapshot>): void {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('Backup payload must be an object. Local data was not changed.');
  }
  const record = snapshot as Record<string, unknown>;

  for (const field of REPLACEMENT_ARRAY_FIELDS) {
    const value = record[field];
    if (value === undefined) continue;
    if (!Array.isArray(value)) {
      throw new Error(`Backup field "${field}" must be an array. Local data was not changed.`);
    }
    for (const item of value) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new Error(`Backup field "${field}" contains an invalid record. Local data was not changed.`);
      }
      const id = (item as Record<string, unknown>).id;
      if (typeof id !== 'string' || id.trim().length === 0) {
        throw new Error(`Backup field "${field}" contains a record without a valid id. Local data was not changed.`);
      }
    }
  }

  if (record.daySessions !== undefined) {
    if (!Array.isArray(record.daySessions)) {
      throw new Error('Backup field "daySessions" must be an array. Local data was not changed.');
    }
    for (const item of record.daySessions) {
      const dayId = item && typeof item === 'object' ? (item as Record<string, unknown>).dayId : undefined;
      if (typeof dayId !== 'string' || dayId.trim().length === 0) {
        throw new Error('Backup field "daySessions" contains a record without a valid dayId. Local data was not changed.');
      }
    }
  }

  for (const field of ['profile', 'preferences', 'focusSettings', 'xpMeta'] as const) {
    const value = record[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`Backup field "${field}" must be an object. Local data was not changed.`);
    }
  }
}

/**
 * Resolves a server-verified cloud backup payload into a validated replacement
 * snapshot. Supports both the current export envelope and legacy raw snapshots.
 */
export function resolveCloudRestoreSnapshot(
  payload: Record<string, unknown>,
  existing: AppDataSnapshot,
): Partial<AppDataSnapshot> {
  const hasExportEnvelope =
    payload &&
    typeof payload === 'object' &&
    typeof payload.schemaVersion === 'number' &&
    payload.data !== null &&
    typeof payload.data === 'object' &&
    !Array.isArray(payload.data);

  const exportEnvelope = hasExportEnvelope
    ? payload
    : {
        schemaVersion: CURRENT_EXPORT_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        appName: APP_CONFIG.name,
        data: {
          ...payload,
          profile: payload.profile ?? null,
          preferences: payload.preferences ?? null,
          focusSettings: payload.focusSettings ?? null,
        },
      };

  const preview = validateAndPreviewImport(JSON.stringify(exportEnvelope), existing);
  if (!preview.valid || !preview.payload) {
    throw new Error(preview.error ?? 'Cloud backup payload is invalid. Local data was not changed.');
  }

  const snapshot = resolveImportSnapshot(existing, preview.payload, 'replace_all');
  assertReplacementSnapshotSafe(snapshot);
  return snapshot;
}
