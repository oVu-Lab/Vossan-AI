/**
 * Pre-seeded FAKE data for the marketing "Live Command Deck" demo.
 * Static JSON only — this module must never import Dexie, AppContext or any service.
 */
export type DemoTabId = 'dashboard' | 'coach' | 'habits' | 'focus';

export const DEMO_TABS: ReadonlyArray<{ id: DemoTabId; label: string; code: string }> = [
  { id: 'dashboard', label: 'Dashboard', code: 'DC-01' },
  { id: 'coach', label: 'AI Coach', code: 'COM-05' },
  { id: 'habits', label: 'Habits', code: 'HAB-02' },
  { id: 'focus', label: 'Focus', code: 'FOC-05' },
];

export const DEMO_DASHBOARD = {
  greeting: 'Good afternoon, Pilot',
  dailyCorePct: 62,
  rows: [
    { label: 'Habits', value: '3 / 5', pct: 60, color: 'var(--accent-primary)' },
    { label: 'Tasks', value: '2 / 4', pct: 50, color: 'var(--highlight-primary)' },
    { label: 'Focus', value: '40 / 90 min', pct: 44, color: 'var(--signal-emerald)' },
  ],
  nextAction: { title: 'Draft Q1 learning plan', meta: 'Priority · 25 min block · 15:30' },
  xp: { level: 12, rank: 'WAYFINDER', pct: 68 },
  week: [52, 70, 64, 88, 76, 40, 62],
} as const;

export const DEMO_COACH_EXCHANGE: ReadonlyArray<{ role: 'user' | 'coach'; text: string }> = [
  { role: 'user', text: 'I keep skipping my evening run. What should I change?' },
  {
    role: 'coach',
    text: 'You hit 4 of 5 morning habits but only 1 of 5 evening runs this week. Try moving the run to 07:10, right after your stretch habit — it inherits that streak. Want me to propose the change?',
  },
];

export const DEMO_HABITS = [
  { name: 'Morning stretch', streak: 21, done: true },
  { name: 'Read 20 pages', streak: 9, done: true },
  { name: 'Hydrate 2L', streak: 14, done: true },
  { name: 'Evening run', streak: 2, done: false },
  { name: 'Journal', streak: 5, done: false },
] as const;

/** 5 weeks × 7 days intensity grid (0–4), deterministic. */
export const DEMO_HEATMAP: readonly number[] = [
  2, 3, 4, 1, 0, 3, 4, 4, 2, 3, 4, 4, 1, 2, 3, 4, 4, 2, 0, 3, 4, 4, 3, 4, 4, 2, 3, 4, 4, 4, 3, 4, 2, 1, 3,
];

export const DEMO_FOCUS = {
  task: 'Deep work · Thesis chapter 3',
  totalSeconds: 25 * 60,
  remainingSeconds: 14 * 60 + 12,
  todayMinutes: 134,
  sessions: 4,
} as const;
