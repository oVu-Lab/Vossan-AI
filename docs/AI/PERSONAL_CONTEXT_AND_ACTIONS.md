# Vossan AI — Personal Context Engine & Structured AI Action Execution

## Overview

Vossan AI extends the existing **AI Personal Calibration** structured-output pipeline to power ongoing **AI Personal Coach** conversations and user-confirmed workspace updates. All context selection, validation, and database writes execute **locally** against IndexedDB via `MeridianRepository`.

---

## Reused Calibration Components & Utilities

To avoid inventing a parallel AI action architecture, the Coach Action pipeline directly reuses and generalizes Calibration's core primitives:

| Layer | Reused Artifact | How It Is Reused |
| --- | --- | --- |
| **L0 Domain** | `src/domain/calibrationSchemas.ts` | Generalized strict raw-JSON + Zod parsing into shared `parseStrictJsonWithSchema<T>()` and reused `ValidDateStringSchema`, `isValidCalendarDate`, and `SafeShortText` inside `src/domain/coachActionSchemas.ts`. |
| **L0 Domain** | `src/domain/workspaceBuilders.ts` | Extracted `buildGoalRecord`, `buildMilestoneRecord`, `buildHabitRecord`, `buildTaskRecord`, `normalizeHabitSchedule`, `resolveGoalTargetDate`, `normalizeComparableTitle`, and `mergeFocusSettings` so both `CalibrationService` and `CoachActionService` produce identical normalized Vossan AI records. |
| **L0 Domain** | `src/domain/calibrationPrompt.ts` | Referenced `CALIBRATION_PROMPT_VERSION` inside `PersonalContextEngine` and `buildCoachActionSystemPrompt`, and mirrored Calibration's strict no-markdown-fence JSON rules and controlled single-retry correction prompt (`buildCoachActionCorrectionPrompt`). |
| **L0 Domain** | `src/domain/aiRouting.ts` | Reused `estimateInputTokens` to calculate and strictly enforce Personal Context Engine token budgets. |
| **L1 Application** | `src/application/aiService.ts` | Added `AIService.generateCoachStructuredTurn` reusing Decision 1 classification (`classifyCoachTurnWithCache` / `evaluateDecision1Classification`), Gemini model pool acquisition (`acquireGeminiCoachRoute`), `generateRawJson` single-retry pattern, custom provider routing, and fallback chain — while preserving `streamCoachConversation` untouched. |
| **L1 Application** | `src/application/calibrationService.ts` | Preserved existing Calibration synthesis & idempotent apply pipeline, refactored onto shared `workspaceBuilders.ts`. |
| **L1/L2 Persistence** | `src/application/ports.ts` & `MeridianRepository` | Executed every confirmed action strictly through existing `MeridianRepository` methods (`upsertGoal`, `deleteGoal`, `upsertMilestone`, `upsertHabit`, `upsertTask`, `saveFocusSettings`, `saveProfile`, `savePreferences`). No direct Dexie access or arbitrary DB queries exist in the AI layer. |

---

## 1. Personal Context Engine (`src/application/personalContextEngine.ts`)

For every AI Coach turn:
1. Reads current state locally from IndexedDB (`repository.loadAll()`).
2. Identifies relevant context categories across 12 domains:
   - `profile_preferences`, `calibration`, `goals`, `habits`, `plans`, `focus`, `workouts`, `nutrition`, `reflections`, `challenges_achievements`, `analytics`, `coach_history`.
3. Enforces user privacy toggles (`preferences.aiPrivacy`) and Decision 1 `contextPlan` signals.
4. **Reuses Calibration context** (`calibrationSession.confirmedFacts`, `draftResultJson`, `skippedTopics`, `promptVersion`, `schemaVersion`) with explicit epistemic provenance tags:
   - `[CONFIRMED]` — user-stated profile, preferences, calibration facts, and workspace records
   - `[ACCEPTED_AI_RECOMMENDATION]` — items initialized from confirmed Calibration or prior AI review
   - `[INFERRED]` — analytics trends, energy averages, and progression levels
   - `[UNKNOWN]` — skipped calibration topics and privacy-disabled modules
5. Summarizes older history (prior tasks, older workouts/meals, archived habits, prior coaching threads).
6. Estimates token usage via `estimateInputTokens` and enforces configurable `maxContextTokens` / `maxContextChars` budgets (`APP_CONFIG.ai.contextEngine`) using full → compact → omit fallback.

---

## 2. Versioned Action Schema & Registry (`src/domain/coachActionSchemas.ts`)

Schema version: **`1.0`**. Every response envelope is strictly validated with Zod (`.strict()`, rejecting unknown keys, fenced JSON, invalid calendar dates, script tags, and unsupported action types).

### Supported Actions (15 Total)

- **Goals**: `create_goal`, `update_goal`, `delete_goal` *(destructive)*, `create_milestone`, `update_milestone`
- **Habits**: `create_habit`, `update_habit`, `archive_habit` *(destructive)*, `update_habit_schedule`
- **Plans**: `create_plan`, `update_plan`, `reschedule_plan`, `complete_plan_item`
- **Focus**: `update_focus_settings`
- **Profile**: `update_confirmed_preferences`

Normal conversational replies return `"actions": []`. Raw JSON is never shown to the user.

---

## 3. Safe User-Confirmed Execution (`src/application/coachActionService.ts`)

1. AI generates structured JSON; `parseCoachActionEnvelopeStrict` validates schema & payloads (with at most 1 controlled correction retry).
2. Upfront reference, ownership (`ownerId === snapshot.profile.id`), and duplicate checks run before showing proposals.
3. `CoachActionProposalsPanel` renders human-readable change cards with explicit **Confirm & Apply** / **Reject** controls.
4. Destructive actions (`delete_goal`, `archive_habit`) require an explicit secondary confirmation (`destructiveConfirmed: true`).
5. On confirmation, `executeConfirmedAction` re-validates via Zod, enforces in-flight and persistent IndexedDB idempotency (`preferences.executedCoachActionIds`), re-checks live references, executes via `MeridianRepository`, and reports actual outcomes — isolating partial batch failures and never claiming success before storage commits.
6. During each Coach turn, `CoachActionService.runCoachTurn` emits explicit pipeline phases (`selecting_context` → `classifying` → `generating` → `validating` → optional single `correcting`) so `AICoachPage` surfaces live progress, honest routing provenance (`Decision 1` vs `Local fallback`), and privacy-omitted categories in **Context Lens**.

---

## 4. Automated & Controlled Real-API Verification

- **Default mocked test suite (`npm test`)**: Runs `personalContextAndActions.test.ts`, `coachSafetyMatrix.test.ts` (all 16 safety/failure matrix scenarios + all 15 registered operations), `localRoutingService.test.ts`, `aiService.test.ts`, and `aiGovernance.test.ts` with zero external API calls.
- **Opt-in controlled real Gemini E2E (`npm run test:real-ai`)**: Strictly guarded behind `MERIDIAN_RUN_REAL_AI_TESTS=1` (`scripts/real-gemini-e2e.test.ts`), capped at a strict request budget, using isolated fictional workspace fixtures (`Maya Lin`) and never logging API keys or private user data:
  - Against a running local Vossan AI dev server: `MERIDIAN_RUN_REAL_AI_TESTS=1 MERIDIAN_REAL_AI_BASE_URL=http://127.0.0.1:3000 npm run test:real-ai`
  - Or with a server env key directly: `MERIDIAN_RUN_REAL_AI_TESTS=1 GEMINI_API_KEY=... npm run test:real-ai`

