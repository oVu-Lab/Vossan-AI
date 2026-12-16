/**
 * Data for the "Systems online" module grid and the /features/:slug template.
 * Pure data (no React imports) so SEO, sitemap generation and tests can reuse it.
 */
export type FeatureIconKey =
  | 'coach'
  | 'habits'
  | 'goals'
  | 'planner'
  | 'focus'
  | 'workouts'
  | 'nutrition'
  | 'breathing';

export interface FeatureModule {
  slug: string;
  code: string;
  name: string;
  icon: FeatureIconKey;
  tagline: string;
  summary: string;
  /** Unique meta description (≤155 chars). */
  metaDescription: string;
  highlights: readonly string[];
  /** In-app route that opens the real module. */
  appRoute: string;
  privacyNote: string;
}

export const FEATURE_MODULES: readonly FeatureModule[] = [
  {
    slug: 'ai-coach',
    code: 'COM-01',
    name: 'AI Coach',
    icon: 'coach',
    tagline: 'A grounded coach that reads your HUD, not your inbox.',
    summary:
      'Ask for a plan, a nudge, or a weekly review. No AI provider is pre-selected by default; the coach sees only the context categories you allow and runs browser-direct by default. Not medical, mental health, or dietary advice.',
    metaDescription:
      'Vossan AI Coach: a private, grounded coach for habits, goals and focus. Bring your own AI key — requests go straight to your provider.',
    highlights: [
      'Per-request context controls — share habits, goals or focus data only when you choose',
      'Streaming answers with action proposals you approve before anything changes',
      'Optional BYOK: Google Gemini is Advanced (18+), hidden for 13–17 cloud accounts and disabled in restricted regions; on Google’s free tier, human reviewers may read prompts — do not submit sensitive data',
    ],
    appRoute: '/coach',
    privacyNote: 'Browser-direct by default (your API key stays in your browser in default mode). Not medical, mental health, or dietary advice.',
  },
  {
    slug: 'habits',
    code: 'HAB-02',
    name: 'Habits & Heatmaps',
    icon: 'habits',
    tagline: 'Streaks you can see from orbit.',
    summary:
      'Track daily, weekly or custom-schedule habits, log partial progress, and watch a 91-day heatmap light up as consistency compounds.',
    metaDescription:
      'Track habits with streaks, partial progress and 91-day heatmaps. Local-first, offline-ready and free in Vossan AI.',
    highlights: [
      'Flexible schedules, targets and partial progress logging',
      '91-day heatmap and streak analytics per habit',
      'XP rewards that feed your level and Daily Core',
    ],
    appRoute: '/habits',
    privacyNote: 'Habit logs live in IndexedDB on your device.',
  },
  {
    slug: 'goals',
    code: 'GOL-03',
    name: 'Goals & Milestones',
    icon: 'goals',
    tagline: 'Missions with waypoints, not wishlists.',
    summary:
      'Break long-term goals into milestones, link supporting habits and tasks, and see progress computed from the work you actually log.',
    metaDescription:
      'Turn goals into missions with milestones, linked habits and live progress. Private goal tracking in the free Vossan AI workspace.',
    highlights: [
      'Milestones with target dates and progress tracking',
      'Link habits and tasks so progress updates automatically',
      'Reflections to capture what worked and what to change',
    ],
    appRoute: '/goals',
    privacyNote: 'Goals never leave your device unless you enable encrypted sync.',
  },
  {
    slug: 'planner',
    code: 'SCH-04',
    name: 'Planner & Calendar',
    icon: 'planner',
    tagline: 'Today’s flight plan, block by block.',
    summary:
      'Plan your day with prioritized tasks and time blocks, then zoom out to a calendar view of everything scheduled across the week.',
    metaDescription:
      'Daily planner and calendar with priorities and time blocks. Plan your day locally and offline with Vossan AI.',
    highlights: [
      'Priority-sorted task list with quick capture',
      'Time blocks that drive the Next Action on your dashboard',
      'Calendar view across days and weeks',
    ],
    appRoute: '/planner',
    privacyNote: 'Works fully offline — no calendar account required.',
  },
  {
    slug: 'focus',
    code: 'FOC-05',
    name: 'Focus Chronometer',
    icon: 'focus',
    tagline: 'Deep work, measured to the second.',
    summary:
      'Run Pomodoro or custom focus sessions, link them to tasks or goals, and track focused minutes in your daily and weekly reports.',
    metaDescription:
      'Pomodoro and custom focus timer linked to your tasks and goals. Track deep-work minutes privately in Vossan AI.',
    highlights: ['Standard and deep-work session modes based on your preferred length', 'Session history and weekly focus totals', 'Focus minutes count toward your Daily Core'],
    appRoute: '/focus',
    privacyNote: 'Session history is stored locally.',
  },
  {
    slug: 'workouts',
    code: 'WRK-06',
    name: 'Workouts',
    icon: 'workouts',
    tagline: 'Sets, reps, and load progression.',
    summary:
      'Build workout templates, run guided sessions, and log sets and reps so your training history sits next to the rest of your life data.',
    metaDescription:
      'Log workouts, build templates and run guided sessions. Private, offline training history in the free Vossan AI workspace.',
    highlights: ['Workout templates and quick-start routines', 'Session mode with exercise logging', '7-day cadence and recent activity history'],
    appRoute: '/workouts',
    privacyNote: 'No fitness account or wearable cloud required.',
  },
  {
    slug: 'nutrition',
    code: 'NUT-07',
    name: 'Nutrition Scanner',
    icon: 'nutrition',
    tagline: 'Point, scan, log.',
    summary:
      'Keep a simple nutrition journal and optionally use the camera scanner with your own AI key to estimate meals before you log them. Not medical, mental health, or dietary advice.',
    metaDescription:
      'Simple nutrition journal with an optional AI meal scanner using your own key. Private food logging in Vossan AI.',
    highlights: ['Quick meal journal with daily totals', 'Optional camera scanner powered by your own AI provider', 'You review every estimate before it is saved'],
    appRoute: '/nutrition',
    privacyNote: 'Photos are sent only when you choose to scan. Not medical, mental health, or dietary advice.',
  },
  {
    slug: 'breathing',
    code: 'BRE-08',
    name: 'Breathing & Wellbeing',
    icon: 'breathing',
    tagline: 'Recalibrate in ninety seconds.',
    summary:
      'Guided breathing patterns, posture and wellness check-ins, and 2-minute desk resets help you notice how you feel — and recalibrate.',
    metaDescription:
      'Guided breathing, posture and wellness check-ins, and 2-minute desk resets. Calm, private self-care tools in the free Vossan AI workspace.',
    highlights: ['Guided patterns such as Box (4-4-4-4) and 4-7-8', 'Posture & wellness check-ins with an ergonomic checklist', '2-minute desk resets (non-medical)'],
    appRoute: '/breathing',
    privacyNote: 'Wellbeing entries stay on your device.',
  },
] as const;

export const EXTRA_SYSTEMS = ['XP & Levels', 'Challenges', 'Leaderboard', 'Community'] as const;

export function getFeatureBySlug(slug: string | undefined): FeatureModule | undefined {
  if (!slug) return undefined;
  return FEATURE_MODULES.find((m) => m.slug === slug);
}
