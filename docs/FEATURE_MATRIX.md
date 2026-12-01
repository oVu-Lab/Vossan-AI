# Vossan AI Feature Matrix

| Module | Route(s) | Storage | AI Capability | Status |
|---|---|---|---|---|
| Welcome & Onboarding | `/welcome`, `/onboarding` | IndexedDB (`profile`, `preferences`) | None (optional setup) | Implemented |
| AI Setup & Diagnostics | `/ai-setup` | IndexedDB (`preferences`) | Direct provider config/test by default; server proxy `/api/ai/*` only when explicitly selected | Implemented |
| Dashboard | `/` | All local tables | Quick Coach prompt link | Implemented |
| AI Coach | `/coach` | `conversations`, `messages` | Direct browser-to-provider streaming by default; explicit server proxy `/api/ai/chat/stream` opt-in | Implemented; disclosure-gated |
| Daily Planner & Calendar | `/planner`, `/calendar` | `tasks`, `calendarEvents`, `reflections` | Structured AI Daily Plan | Implemented |
| Habits & Heatmaps | `/habits`, `/habits/:id` | `habits`, `habitLogs` | Context summary (opt-in) | Implemented |
| Goals & Milestones | `/goals`, `/goals/:id` | `goals`, `milestones` | Structured AI Goal Breakdown | Implemented |
| Workouts & Movement | `/workouts`, `/workouts/library`, `/workouts/session` | `exercises`, `workoutTemplates`, `workoutSessions` | Context summary (opt-in) | Implemented |
| Nutrition & Food Scanner | `/nutrition`, `/nutrition/scanner` | `meals` | Multimodal Gemini food estimation | Implemented |
| Focus Workspace | `/focus` | `focusSessions`, `distractions`, `focusSettings` | None (Web Audio brown noise + Chronometer) | Implemented |
| Social Practice | `/social` | `socialSessions` | Roleplay chat + structured rubric | Implemented |
| Posture & Ergonomics | `/wellness` | `wellnessEntries` | Local-only camera mirror + checklist | Implemented |
| Style Feedback | `/style` | `outfitEntries` | Non-judgmental color/context feedback | Implemented |
| Guided Breathing | `/breathing` | `breathingSessions` | None (SVG Petal Visualizer + Web Audio chime) | Implemented |
| Challenges & Achievements | `/challenges`, `/achievements` | `challenges`, `userAchievements`, `profile` | Safety guardrail validation (pure domain) | Implemented |
| Analytics & Weekly Report | `/analytics`, `/reports/weekly` | `progressSnapshots` + computed metrics | Structured AI Weekly Progress Review | Implemented |
| Workspace, Backup & Privacy | `/profile`, `/settings`, `/data`, `/about`, `/privacy` | Full IndexedDB snapshot export/import | Context privacy toggles | Implemented |
| Free Premium Account & Multi-Device Sync | `/profile` (`/api/auth/*`, `/api/sync/*`) | IndexedDB + Cloudflare D1 + `UserSyncCoordinatorDO` | None (opt-in sync; E2EE for sensitive data) | Implemented in source + Worker config; deployed runtime NOT VERIFIED |
| Leaderboard | `/leaderboard` (`/api/leaderboard`) | Cloudflare D1 verified XP ledger | None | Implemented in source + Worker config; deployed runtime NOT VERIFIED |
| Community | `/community` (`/api/community/*`) | Cloudflare D1 posts, comments, reports | None | Implemented in source + Worker config; deployed runtime NOT VERIFIED |
| Ad Placeholders & AdBlock Detection | Designated slots (`AdSenseSlot`, `AdBlockPremiumGate`) | Local tri-state ad consent (`unknown`/`granted`/`denied`) | None (live AdSense disabled; Paid Premium removes ads) | Placeholders + detection implemented; live ads OFF |
