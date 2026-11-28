import type { MeridianExportPayload } from '../domain/types';
import type { AppDataSnapshot } from './ports';
import { ExportPayloadSchema } from '../domain/schemas';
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
  payload?: MeridianExportPayload;
}

/**
 * Strips any accidental secret-like keys defensively before export.
 */
function sanitizeRecord<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeRecord(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (/api[-_]?key|secret|token|password|passphrase/i.test(k)) {
      continue;
    }
    out[k] = sanitizeRecord(v);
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
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return { valid: false, error: 'Invalid JSON file. Please select a valid Meridian export file.' };
  }

  const check = ExportPayloadSchema.safeParse(parsed);
  if (!check.success) {
    return {
      valid: false,
      error: 'This file does not match the Meridian backup schema.',
    };
  }

  const payload = check.data as MeridianExportPayload;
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
    payload,
  };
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
