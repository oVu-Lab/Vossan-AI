/**
 * Pre-seeded FAKE data for the marketing "Vossan OS Live Terminal" interactive sandbox.
 * Static JSON only — this module must never import Dexie, AppContext, or any service.
 */
export type DemoTabId = 'planner' | 'focus' | 'habits';
export type DemoPhaseId = 'morning' | 'afternoon' | 'evening';
export type DemoPriority = 'high' | 'medium' | 'low';

export interface DemoTabMeta {
  id: DemoTabId;
  index: string;
  label: string;
  code: string;
  sublabel: string;
}

export interface DemoPlannerTask {
  id: string;
  code: string;
  title: string;
  phase: DemoPhaseId;
  timeSlot: string;
  minutes: number;
  priority: DemoPriority;
  category: string;
  completed: boolean;
}

export interface DemoHabitItem {
  id: string;
  code: string;
  name: string;
  kind: 'binary' | 'quantitative';
  unit?: string;
  step?: number;
  current: number;
  target: number;
  streak: number;
  schedule: string;
  done: boolean;
}

export const DEMO_TABS: readonly DemoTabMeta[] = [
  { id: 'planner', index: '01', label: 'PLANNER', code: 'PL-01', sublabel: 'Chrono-Ruler & Runway' },
  { id: 'focus', index: '02', label: 'FOCUS', code: 'FC-02', sublabel: 'Chrono-Reactor Stage' },
  { id: 'habits', index: '03', label: 'HABITS', code: 'HB-03', sublabel: 'Cadence & 35D Matrix' },
];

export const DEMO_PHASES: ReadonlyArray<{
  id: DemoPhaseId;
  code: 'AM' | 'PM' | 'EV';
  label: string;
  window: string;
  spanHours: number;
}> = [
  { id: 'morning', code: 'AM', label: 'Morning', window: '06:00–12:00', spanHours: 6 },
  { id: 'afternoon', code: 'PM', label: 'Afternoon', window: '12:00–18:00', spanHours: 6 },
  { id: 'evening', code: 'EV', label: 'Evening', window: '18:00–23:00', spanHours: 5 },
];

export const DEMO_XP_SEED = {
  level: 12,
  rank: 'WAYFINDER',
  baseXp: 680,
  levelCapXp: 1000,
  baseStreak: 21,
} as const;

export const DEMO_PLANNER_TASKS: readonly DemoPlannerTask[] = [
  {
    id: 't-arch',
    code: 'OP-01',
    title: 'Finalize Q2 architecture RFC & benchmarks',
    phase: 'morning',
    timeSlot: '09:00',
    minutes: 45,
    priority: 'high',
    category: 'Deep Work',
    completed: true,
  },
  {
    id: 't-plan',
    code: 'OP-02',
    title: 'Draft Q1 learning & execution blueprint',
    phase: 'afternoon',
    timeSlot: '14:30',
    minutes: 25,
    priority: 'high',
    category: 'Strategy',
    completed: false,
  },
  {
    id: 't-spec',
    code: 'OP-03',
    title: 'Review telemetry pipeline latency spec',
    phase: 'afternoon',
    timeSlot: '16:00',
    minutes: 25,
    priority: 'medium',
    category: 'Systems',
    completed: false,
  },
  {
    id: 't-shutdown',
    code: 'OP-04',
    title: 'Run evening shutdown & lock tomorrow top 3',
    phase: 'evening',
    timeSlot: '20:30',
    minutes: 15,
    priority: 'low',
    category: 'Ritual',
    completed: false,
  },
];

export const DEMO_FOCUS_DEFAULTS = {
  presetMinutes: 25 as 15 | 25 | 45,
  taskId: 't-plan',
  taskCode: 'OP-02',
  taskTitle: 'Draft Q1 learning & execution blueprint',
  todayMinutes: 134,
  sessions: 4,
} as const;

export const DEMO_HABITS: readonly DemoHabitItem[] = [
  {
    id: 'hydrate',
    code: 'HB-01',
    name: 'Hydrate 2.0 L',
    kind: 'quantitative',
    unit: 'L',
    step: 1,
    current: 1,
    target: 2,
    streak: 14,
    schedule: 'ALL DAY',
    done: false,
  },
  {
    id: 'mobility',
    code: 'HB-02',
    name: 'Morning mobility protocol',
    kind: 'binary',
    current: 1,
    target: 1,
    streak: 21,
    schedule: '06:50',
    done: true,
  },
  {
    id: 'read',
    code: 'HB-03',
    name: 'Read 20 pages technical non-fiction',
    kind: 'binary',
    current: 0,
    target: 1,
    streak: 9,
    schedule: '19:30',
    done: false,
  },
  {
    id: 'deep-blocks',
    code: 'HB-04',
    name: 'Deep work sprints',
    kind: 'quantitative',
    unit: 'BLK',
    step: 1,
    current: 2,
    target: 2,
    streak: 12,
    schedule: '09:00–17:00',
    done: true,
  },
];

/** 5 weeks × 7 days (35-day) cadence heat matrix (0–4), deterministic. Final index = TODAY. */
export const DEMO_HEATMAP: readonly number[] = [
  2, 3, 4, 1, 0, 3, 4,
  4, 2, 3, 4, 4, 1, 2,
  3, 4, 4, 2, 0, 3, 4,
  4, 3, 4, 4, 2, 3, 4,
  4, 4, 3, 4, 2, 3, 2,
];
