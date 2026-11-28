# AI Prompt & Capability Registry

Every AI capability is registered in `src/domain/aiContracts.ts`, uses controlled, length-capped context builders (`src/application/contextBuilders.ts`), and validates structured outputs via Zod (`src/domain/schemas.ts`).

| Capability ID | Screen | Mode | Validation Schema | Context & Safety Rules |
|---|---|---|---|---|
| `daily_coach_chat` | AI Coach (`/coach`) | SSE Streaming | Text stream + opt-in action cards | Filtered by `preferences.aiPrivacy` toggles; capped at 4,000 chars |
| `daily_plan_assistant` | Daily Planner (`/planner`) | Structured JSON | `AIDailyPlanResponseSchema` | User approves suggested tasks before saving to IndexedDB |
| `goal_breakdown` | Goal Details (`/goals/:id`) | Structured JSON | `AIGoalBreakdownSchema` | Generates milestones, tasks, habits for user review & approval |
| `food_scanner` | Food Scanner (`/nutrition/scanner`) | Multimodal JSON | `AIFoodRecognitionSchema` | Reports `uncertaintyLevel` + editable draft; never claims medical precision |
| `social_roleplay` | Social Practice (`/social`) | SSE Streaming | Conversational stream | 8 realistic communication scenarios with calm practice framing |
| `social_feedback` | Social Practice (`/social`) | Structured JSON | `AISocialFeedbackSchema` | Evaluates clarity, relevance, listening, structure, and language confidence |
| `outfit_feedback` | Style Feedback (`/style`) | Multimodal / Text JSON | `AIOutfitFeedbackSchema` | Focuses strictly on color coordination, layering, and occasion—never body/appearance scoring |
| `weekly_progress_review` | Weekly Report (`/reports/weekly`) | Structured JSON | `AIWeeklyReviewSchema` | Grounded solely in user-supplied Recorded Facts; separated visually from verified metrics |
