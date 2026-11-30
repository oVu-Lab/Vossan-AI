# Vossan AI Product Specification

## Mission
Vossan AI helps people turn everyday intentions into sustainable habits, clear plans, and measurable long-term growth—without paywalls, manipulative engagement loops, or invasive data collection.

## Core Principles
1. **Free to Use**: All 30 screens, local tools, and analytics are accessible with zero paywalls.
2. **Local-First Ownership**: User journals, habits, goals, workouts, meals, and focus logs stay in on-device IndexedDB with full JSON backup/restore.
3. **Calm, Editorial Craft**: High-contrast warm parchment light mode and deep obsidian dark mode, generous spacing, tabular numerals, and tactile interactive visualizers (Orbital Daily Arc Dial, Focus Chronometer, Harmonic Petal Breathing Visualizer).
4. **Ethical & Non-Judgmental**: No punitive streak messaging (includes Streak Shields and Pause), no body/attractiveness ratings, no extreme fasting or sleep-deprivation challenges, and explicit separation of Recorded Facts from AI commentary.
5. **Honest Platform Boundaries**: Web/PWA capabilities are reported transparently without faking OS-level site blockers or remote multi-user sync.

## Monetization & Product Tiers

Vossan AI intentionally separates **local-first privacy**, **core Premium features**, and **advertising suppression**:

1. **Free Local-First Mode (Default)**: Zero account required, zero Worker `/api/*` calls, zero ads, IndexedDB primary storage, direct browser-to-provider BYOK Gemini AI.
2. **Free Premium (Ad-Supported, Production Default via `PREVIEW_PREMIUM_FREE_FOR_ALL=true`)**:
   - Opt-in Premium Mode in Profile with free access to **Multi-Device Sync**, **Leaderboard**, and **Community**.
   - Non-intrusive ad placeholders displayed in designated slots (`AdSenseSlot`) until Google AdSense is integrated.
   - Privacy-respecting AdBlock detection and user-facing AdBlock guidance (`AdBlockPremiumGate`), without blocking essential account, export, deletion, or privacy controls.
   - `hasPremiumEntitlement` is **not** a prerequisite for core Free Premium functionality.
3. **Paid Premium (Future Ad-Free Upgrade)**:
   - Includes all Free Premium functionality and removes advertisements (`shouldShowAds = showPremiumFeatures && !hasPremiumEntitlement`).
   - Payment purchases an ad-free experience rather than gating core Premium features.

## Screen Catalog (32 Screens)
1. Welcome (`/welcome`)
2. Guided Onboarding (`/onboarding`)
3. AI Setup & Diagnostics (`/ai-setup`)
4. Dashboard (`/`)
5. AI Coach (`/coach`)
6. Daily Planner (`/planner`)
7. Calendar (`/calendar`)
8. Habits (`/habits`)
9. Habit Details (`/habits/:id`)
10. Goals (`/goals`)
11. Goal Details (`/goals/:id`)
12. Workout Dashboard (`/workouts`)
13. Workout Library (`/workouts/library`)
14. Workout Session (`/workouts/session`, `/workouts/session/:templateId`)
15. Nutrition Journal (`/nutrition`)
16. Food Scanner (`/nutrition/scanner`)
17. Focus Workspace (`/focus`)
18. Social Practice (`/social`)
19. Posture & Ergonomics Wellness (`/wellness`)
20. Style & Outfit Feedback (`/style`)
21. Guided Breathing (`/breathing`)
22. Challenges (`/challenges`)
23. Achievements (`/achievements`)
24. Progress Analytics (`/analytics`)
25. Weekly Report (`/reports/weekly`)
26. User Profile & Premium Controls (`/profile`)
27. Settings (`/settings`)
28. Data Management (`/data`)
29. About (`/about`)
30. Privacy Information (`/privacy`)
31. Leaderboard (`/leaderboard`, Free Premium)
32. Community (`/community`, Free Premium)
