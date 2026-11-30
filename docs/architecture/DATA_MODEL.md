# Data Model & Persistence

Vossan AI stores all user records locally in IndexedDB via Dexie (`MeridianDatabase`, defined in `src/infrastructure/db/meridianDb.ts`).

## Schema Versions
- **Version 1**: Initial 23 tables covering profile, preferences, habits, habitLogs, goals, milestones, tasks, calendarEvents, exercises, workoutTemplates, workoutSessions, meals, focusSessions, distractions, focusSettings, reflections, conversations, messages, socialSessions, wellnessEntries, outfitEntries, breathingSessions, challenges, userAchievements, and progressSnapshots.
- **Version 2**: Non-destructive upgrade adding `equippedBadgeId` support on `profile` and `developerAdPreview` / `usingSampleData` defaults on `preferences`.

## Primary Tables
- `profile` (`id: 'primary'`), `preferences` (`id: 'primary'`), `focusSettings` (`id: 'primary'`)
- `habits` (`id, category, archived`), `habitLogs` (`id, habitId, date, [habitId+date]`)
- `goals` (`id, status, horizon, targetDate`), `milestones` (`id, goalId, order`)
- `tasks` (`id, date, block, goalId, completed`), `calendarEvents` (`id, date`)
- `exercises`, `workoutTemplates`, `workoutSessions` (`id, date, activityType`)
- `meals` (`id, date, category`)
- `focusSessions` (`id, date, mode`), `distractions` (`id, date`)
- `reflections` (`id, date`)
- `conversations` (`id, updatedAt`), `messages` (`id, conversationId, createdAt`)
- `socialSessions`, `wellnessEntries`, `outfitEntries`, `breathingSessions`
- `challenges` (`id, scope, completed`), `userAchievements` (`id`), `progressSnapshots` (`id, weekStart`)

## Export / Import Portability
- Exported JSON files follow `MeridianExportPayload` (`schemaVersion`, `exportedAt`, `appName`, `data`) validated with `ExportPayloadSchema` (Zod).
- Secret-like keys (`/api[-_]?key|secret|token|password|passphrase/i`) are defensively stripped prior to export.
- Imports show a pre-write summary (record counts + duplicate IDs) and support `merge_keep_existing`, `merge_prefer_imported`, and `replace_all`.
