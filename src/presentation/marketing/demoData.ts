/**
 * Pre-seeded FAKE data for the marketing "Live Command Deck" interactive sandbox.
 * Static JSON only — this module must never import Dexie, AppContext or any service.
 */
export type DemoTabId = 'dashboard' | 'coach' | 'habits' | 'focus';

export interface DemoHabitItem {
  id: string;
  name: string;
  streak: number;
  done: boolean;
  schedule: string;
}

export interface DemoCoachPrompt {
  id: 'run' | 'sprint' | 'audit';
  label: string;
  userMessage: string;
  coachReply: string;
  deployLabel: string;
  deploySummary: string;
}

export const DEMO_TABS: ReadonlyArray<{ id: DemoTabId; label: string; code: string }> = [
  { id: 'dashboard', label: 'Dashboard', code: 'DC-01' },
  { id: 'habits', label: 'Habits', code: 'HAB-02' },
  { id: 'focus', label: 'Focus', code: 'FOC-05' },
  { id: 'coach', label: 'AI Coach', code: 'COM-05' },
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
  directives: [
    { id: 'd1', code: 'PRI-01', title: 'Draft Q1 learning plan', meta: 'Priority · 25 min block · 15:30', xp: 25 },
    { id: 'd2', code: 'PRI-02', title: 'Review architecture RFC notes', meta: 'Deep Work · 20 min block · 16:15', xp: 25 },
    { id: 'd3', code: 'PRI-03', title: 'Lock evening shutdown checklist', meta: 'Ritual · 10 min block · 17:45', xp: 25 },
  ],
  xp: { level: 12, rank: 'WAYFINDER', pct: 68 },
  week: [52, 70, 64, 88, 76, 40, 62],
} as const;

export const DEMO_COACH_EXCHANGE: ReadonlyArray<{ role: 'user' | 'coach'; text: string }> = [
  { role: 'user', text: 'I keep skipping my evening run. What should I change?' },
  {
    role: 'coach',
    text: 'You hit 4 of 5 morning habits but only 1 of 5 evening runs this week. Move the run to 07:10 right after Morning stretch so it inherits your 21-day anchor streak.',
  },
];

export const DEMO_COACH_PROMPTS: readonly DemoCoachPrompt[] = [
  {
    id: 'run',
    label: 'Fix my evening run',
    userMessage: 'I keep skipping my evening run. What should I change?',
    coachReply:
      'Your morning anchor is 80% reliable, while post-18:00 completion drops to 20%. Re-anchor Evening run to 07:10 right after Morning stretch to protect the streak.',
    deployLabel: 'Deploy to Demo · Reschedule + Lock In',
    deploySummary: 'Evening run re-anchored to 07:10 and logged (+1 streak).',
  },
  {
    id: 'sprint',
    label: 'Plan my next 2 hours',
    userMessage: 'Plan my next 2 hours for maximum deep work output.',
    coachReply:
      'Lock a 50-minute uninterrupted architecture sprint now, take a 10-minute reset, then close your Q1 learning plan objective while cognitive load is still high.',
    deployLabel: 'Deploy to Demo · Arm 50m Sprint',
    deploySummary: 'Focus chronometer armed to 50:00 and Primary Objective primed.',
  },
  {
    id: 'audit',
    label: 'Audit my week',
    userMessage: 'Audit my week and flag the fastest leverage point.',
    coachReply:
      'Focus throughput is up 18% and morning routines are nominal. Closing Journal tonight pushes your 5-week heatmap into peak density and adds +25 XP toward Level 13.',
    deployLabel: 'Deploy to Demo · Close Journal +25 XP',
    deploySummary: 'Journal habit logged and +25 XP credited to Wayfinder bar.',
  },
];

export const DEMO_HABITS: readonly DemoHabitItem[] = [
  { id: 'stretch', name: 'Morning stretch', streak: 21, done: true, schedule: '06:50' },
  { id: 'read', name: 'Read 20 pages', streak: 9, done: true, schedule: '07:25' },
  { id: 'hydrate', name: 'Hydrate 2L', streak: 14, done: true, schedule: 'ALL DAY' },
  { id: 'run', name: 'Evening run', streak: 2, done: false, schedule: '18:30' },
  { id: 'journal', name: 'Journal', streak: 5, done: false, schedule: '21:15' },
];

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
