/** Pure state machine shared by the welcome skill chain and the interactive demo. */
import type { DemoHabitItem } from '../../../demoData';
import { BASE_TOTAL_XP, TARGETS, XP_PER_LEVEL } from '../../demoSeed';
import { emptyBuild, link, type Build, type SkillAction } from './resonance';
import { AWARDS, settle, type AwardKey, type Ledger } from './ledger';

export { BASE_TOTAL_XP, XP_PER_LEVEL };
export { getLevelFromXp, getRankForLevel, getXpPctFromXp, inLevel } from './ledger';

export type ConsoleTabId = 'planner' | 'focus' | 'habits';

export interface ConsoleTask {
  id: string;
  title: string;
  block: string;
  slot: string;
  loadPct: number;
  done: boolean;
}

export interface FocusState {
  kind: 'timer' | 'sprint';
  taskTitle: string;
  presetMin: 25 | 50;
  remainingMs: number;
  remainingSec: number;
  focusEndAt: number | null;
  status: 'idle' | 'running' | 'paused' | 'done';
  todayMin: number;
  sessions: number;
  runId: number | null;
  sprintCount: number;
  justCompleted: boolean;
}

export interface DemoState extends Ledger {
  tasks: ConsoleTask[];
  habits: DemoHabitItem[];
  focus: FocusState;
  activeMode: ConsoleTabId;
  interacted: boolean;
  build: Build;
  completedRoutes: number;
  levelCeremony: boolean;
  epoch: number;
  revision: number;
}

export function nextTaskId(state: Pick<DemoState, 'epoch' | 'revision'>): string {
  return `t-e${state.epoch}-${state.revision + 1}`;
}

export interface DemoXpEffect {
  delta: number;
  forceCeremony: boolean;
  source: 'task' | 'habit' | 'focus' | 'link';
  itemId?: string;
}

export interface DemoTransition {
  state: DemoState;
  xpEffect: DemoXpEffect | null;
  firstMatch?: boolean;
  rejected?: string;
}

export type DemoAction =
  | { type: 'SELECT_TAB'; tab: ConsoleTabId }
  | { type: 'TOGGLE_TASK'; taskId: string }
  | { type: 'ADD_TASK'; title: string; id: string }
  | { type: 'TOGGLE_HABIT'; habitId: string }
  | { type: 'FOCUS_HANDOFF'; taskTitle: string; confirmAbandon?: boolean }
  | { type: 'SET_FOCUS_PRESET'; presetMin: 25 | 50; confirmAbandon?: boolean }
  | { type: 'TOGGLE_FOCUS'; now: number }
  | { type: 'TICK_FOCUS'; now: number; epoch?: number; runId?: number; revision?: number }
  | { type: 'FOCUS_DONE'; now?: number; epoch?: number; runId?: number; revision?: number }
  | { type: 'RESET_FOCUS' }
  | SkillAction
  | { type: 'START_SPRINT'; now: number }
  | { type: 'RESET' };

export const CONSOLE_TABS: ReadonlyArray<{ id: ConsoleTabId; code: string; label: string }> = [
  { id: 'planner', code: '01', label: 'Quests' },
  { id: 'focus', code: '02', label: 'Focus' },
  { id: 'habits', code: '03', label: 'Habits' },
];

export const INITIAL_TASKS: readonly ConsoleTask[] = [
  { id: 't1', title: 'Ship a prototype', block: '25m', slot: '09:00', loadPct: 78, done: false },
  { id: 't2', title: 'Beat the speed test', block: '25m', slot: '11:30', loadPct: 68, done: false },
  { id: 't3', title: 'Set a launch date', block: '15m', slot: '17:00', loadPct: 44, done: true },
];

const DEMO_HABITS: readonly DemoHabitItem[] = [
  { id: 'build', name: 'Ship a build', streak: 21, done: true, schedule: '09:00' },
  { id: 'read', name: 'Read 20 pages', streak: 9, done: true, schedule: '07:25' },
  { id: 'sprint', name: 'Deep work', streak: 14, done: true, schedule: '11:30' },
  { id: 'run', name: 'Run 5 km', streak: 2, done: false, schedule: '18:30' },
  { id: 'journal', name: 'Review wins', streak: 5, done: false, schedule: '21:15' },
];

export const HABIT_SPARK_HISTORY: Readonly<Record<string, readonly number[]>> = {
  build: [1, 1, 1, 1, 1, 1],
  read: [1, 1, 1, 1, 1, 1],
  sprint: [1, 1, 1, 1, 1, 1],
  run: [0, 1, 0, 0, 1, 1],
  journal: [1, 0, 1, 1, 1, 1],
};

export const HEAT_HEIGHTS = [5, 11, 19, 29, 41] as const;
export const INITIAL_FOCUS_TASK_TITLE = 'Ship a prototype';
export const INITIAL_FOCUS_TODAY_MIN = 110;
export const INITIAL_FOCUS_SESSIONS = 3;
export const SPRINT_DURATION_MS = 3000;
const RESERVED_TASK_IDS: ReadonlySet<string> = new Set(['t1', 't2', 't3']);

export function createInitialDemoState(): DemoState {
  return {
    tasks: INITIAL_TASKS.map((t) => ({ ...t })),
    habits: DEMO_HABITS.map((h) => ({ ...h })),
    totalXp: BASE_TOTAL_XP,
    awardedItemXp: {},
    focus: {
      kind: 'timer',
      taskTitle: INITIAL_FOCUS_TASK_TITLE,
      presetMin: 25,
      remainingMs: 25 * 60_000,
      remainingSec: 25 * 60,
      focusEndAt: null,
      status: 'idle',
      todayMin: INITIAL_FOCUS_TODAY_MIN,
      sessions: INITIAL_FOCUS_SESSIONS,
      runId: null,
      sprintCount: 0,
      justCompleted: false,
    },
    activeMode: 'planner',
    interacted: false,
    build: emptyBuild(),
    completedRoutes: 0,
    levelCeremony: false,
    ever: {},
    shown13: false,
    epoch: 1,
    revision: 0,
  };
}

const resetIdleFocus = (focus: FocusState, presetMin: 25 | 50, taskTitle = focus.taskTitle): FocusState => ({
  ...focus,
  kind: 'timer',
  taskTitle,
  presetMin,
  remainingMs: presetMin * 60_000,
  remainingSec: presetMin * 60,
  focusEndAt: null,
  status: 'idle',
  runId: null,
  justCompleted: false,
});

function award(
  state: DemoState,
  source: DemoXpEffect['source'],
  key: string,
  active: boolean,
  itemId?: string,
): DemoTransition {
  const result = settle(state, Object.hasOwn(AWARDS, key) ? [[key as AwardKey, active]] : []);
  // Route discoveries can replay the visual payoff, never mint another XP slot.
  const route = source === 'link' && active ? 1 << state.build.target : 0;
  return {
    state: {
      ...state, ...result.ledger, revision: state.revision + 1, interacted: true,
      completedRoutes: state.completedRoutes | route,
      levelCeremony: result.actual ? result.ceremony : state.levelCeremony,
    },
    firstMatch: route !== 0 && (state.completedRoutes & route) === 0,
    xpEffect: result.actual === 0 ? null : {
      delta: result.actual,
      forceCeremony: result.ceremony,
      source,
      ...(itemId ? { itemId } : {}),
    },
  };
}

function settleFocusDone(state: DemoState): DemoTransition {
  const { focus } = state;
  const isSprint = focus.kind === 'sprint';
  return award({
    ...state,
    focus: {
      ...focus,
      status: 'done',
      focusEndAt: null,
      justCompleted: true,
      todayMin: isSprint ? focus.todayMin : focus.todayMin + focus.presetMin,
      sessions: isSprint ? focus.sessions : focus.sessions + 1,
      sprintCount: isSprint ? focus.sprintCount + 1 : focus.sprintCount,
      remainingMs: isSprint ? 0 : focus.presetMin * 60_000,
      remainingSec: isSprint ? 0 : focus.presetMin * 60,
    },
  }, 'focus', 'focus:slot', true);
}

const reject = (state: DemoState, rejected: string): DemoTransition => ({ state, xpEffect: null, rejected });

export function reduceDemoWithEffect(state: DemoState, action: DemoAction): DemoTransition {
  switch (action.type) {
    case 'SELECT_TAB':
      if (action.tab === state.activeMode) return { state, xpEffect: null };
      return {
        state: {
          ...state,
          activeMode: action.tab,
          interacted: true,
        },
        xpEffect: null,
      };
    case 'TOGGLE_TASK': {
      const target = state.tasks.find((t) => t.id === action.taskId);
      if (!target) return { state, xpEffect: null };
      const turningOn = !target.done;
      const tasks = state.tasks.map((t) => (t.id === action.taskId ? { ...t, done: turningOn } : t));
      return award({ ...state, tasks }, 'task', `task:${target.id}`, turningOn, target.id);
    }
    case 'ADD_TASK': {
      const title = action.title.trim();
      const id = action.id.trim();
      if (!title || !id) return reject(state, 'Enter a task title.');
      if (RESERVED_TASK_IDS.has(id) || state.tasks.some((t) => t.id === id)) {
        return reject(state, 'Duplicate or reserved task ID.');
      }
      const task: ConsoleTask = { id, title, block: '25m', slot: '19:00', loadPct: 64, done: false };
      return {
        state: { ...state, tasks: [task, ...state.tasks], revision: state.revision + 1, interacted: true },
        xpEffect: null,
      };
    }
    case 'TOGGLE_HABIT': {
      const target = state.habits.find((h) => h.id === action.habitId);
      if (!target) return { state, xpEffect: null };
      const turningOn = !target.done;
      const habits = state.habits.map((h) =>
        h.id === action.habitId
          ? { ...h, done: turningOn, streak: turningOn ? h.streak + 1 : Math.max(0, h.streak - 1) }
          : h,
      );
      return award({ ...state, habits }, 'habit', `habit:${target.id}`, turningOn, target.id);
    }
    case 'FOCUS_HANDOFF': {
      if (state.focus.status === 'running' && !action.confirmAbandon) {
        return reject(state, 'Pause or cancel the active clock first.');
      }
      return {
        state: {
          ...state,
          activeMode: 'focus',
          focus: resetIdleFocus(state.focus, 25, action.taskTitle),
          revision: state.revision + 1,
          interacted: true,
        },
        xpEffect: null,
      };
    }
    case 'SET_FOCUS_PRESET': {
      if (state.focus.status === 'running' && !action.confirmAbandon) {
        return reject(state, 'Pause or cancel the active clock first.');
      }
      return {
        state: {
          ...state,
          focus: resetIdleFocus(state.focus, action.presetMin),
          revision: state.revision + 1,
          interacted: true,
        },
        xpEffect: null,
      };
    }
    case 'PICK_SKILL':
    case 'CYCLE_TARGET': {
      const build = link(state.build, action);
      if (build === state.build) return { state, xpEffect: null };
      const activeMode = build.matched ? TARGETS[build.target].mode : state.activeMode;
      return award({ ...state, build, activeMode }, 'link', 'build:link', build.matched);
    }
    case 'START_SPRINT': {
      if (!Number.isFinite(action.now)) return reject(state, 'Invalid clock timestamp.');
      if (state.focus.status !== 'idle' && state.focus.status !== 'done') {
        return reject(state, 'A timer is already active.');
      }
      const revision = state.revision + 1;
      const runId = revision;
      const nextState: DemoState = {
        ...state,
        revision,
        interacted: true,
        focus: {
          ...state.focus,
          kind: 'sprint',
          remainingMs: SPRINT_DURATION_MS,
          remainingSec: 3,
          focusEndAt: action.now + SPRINT_DURATION_MS,
          status: 'running',
          runId,
          justCompleted: false,
        },
      };
      return { state: nextState, xpEffect: null };
    }
    case 'TOGGLE_FOCUS': {
      if (!Number.isFinite(action.now)) return reject(state, 'Invalid clock timestamp.');
      const { focus } = state;
      if (focus.status === 'running') {
        const remainingMs = focus.focusEndAt !== null ? Math.max(0, focus.focusEndAt - action.now) : focus.remainingMs;
        if (remainingMs <= 0) return settleFocusDone(state);
        return {
          state: {
            ...state,
            revision: state.revision + 1,
            focus: {
              ...focus,
              status: 'paused',
              remainingMs,
              remainingSec: Math.ceil(remainingMs / 1000),
              focusEndAt: null,
              justCompleted: false,
            },
            interacted: true,
          },
          xpEffect: null,
        };
      }
      const baseMs = focus.kind === 'sprint' ? SPRINT_DURATION_MS : focus.presetMin * 60_000;
      const remainingMs = focus.remainingMs > 0 ? focus.remainingMs : baseMs;
      const revision = state.revision + 1;
      const runId = focus.status === 'paused' && focus.runId !== null ? focus.runId : revision;
      return {
        state: {
          ...state,
          revision,
          focus: {
            ...focus,
            status: 'running',
            remainingMs,
            remainingSec: Math.ceil(remainingMs / 1000),
            focusEndAt: action.now + remainingMs,
            runId,
            justCompleted: false,
          },
          interacted: true,
        },
        xpEffect: null,
      };
    }
    case 'TICK_FOCUS': {
      const { focus } = state;
      if (focus.status !== 'running' || focus.focusEndAt === null || !Number.isFinite(action.now)) {
        return { state, xpEffect: null };
      }
      if (action.epoch !== undefined && action.epoch !== state.epoch) return { state, xpEffect: null };
      if (action.runId !== undefined && action.runId !== focus.runId) return { state, xpEffect: null };
      if (action.revision !== undefined && action.revision !== state.revision) return { state, xpEffect: null };
      const remainingMs = Math.max(0, focus.focusEndAt - action.now);
      if (remainingMs <= 0) return settleFocusDone(state);
      if (remainingMs > focus.remainingMs) return { state, xpEffect: null };
      const remainingSec = Math.ceil(remainingMs / 1000);
      if (remainingMs === focus.remainingMs && remainingSec === focus.remainingSec) {
        return { state, xpEffect: null };
      }
      return { state: { ...state, focus: { ...focus, remainingMs, remainingSec } }, xpEffect: null };
    }
    case 'FOCUS_DONE': {
      const { focus } = state;
      if (
        focus.status !== 'running' ||
        focus.focusEndAt === null ||
        typeof action.now !== 'number' ||
        !Number.isFinite(action.now) ||
        action.epoch !== state.epoch ||
        action.runId !== focus.runId ||
        action.revision !== state.revision ||
        action.now < focus.focusEndAt
      ) {
        return { state, xpEffect: null };
      }
      return settleFocusDone(state);
    }
    case 'RESET_FOCUS':
      return {
        state: {
          ...state,
          revision: state.revision + 1,
          focus: resetIdleFocus(state.focus, state.focus.presetMin),
        },
        xpEffect: null,
      };
    case 'RESET':
      return {
        state: {
          ...createInitialDemoState(),
          activeMode: state.activeMode,
          epoch: state.epoch + 1,
          revision: 0,
        },
        xpEffect: null,
      };
  }
}

export const demoReducer = (state: DemoState, action: DemoAction): DemoState =>
  reduceDemoWithEffect(state, action).state;
