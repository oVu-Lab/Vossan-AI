/**
 * Pure state machine for the /welcome Live Demo Deck.
 * Zero React or DOM imports — safe for headless unit testing and SSR.
 */
import { DEMO_HABITS, type DemoHabitItem } from '../../../demoData';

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
  taskTitle: string;
  presetMin: 25 | 50;
  remainingSec: number;
  focusEndAt: number | null;
  status: 'idle' | 'running' | 'paused' | 'done';
  todayMin: number;
  sessions: number;
  justCompleted: boolean;
}

export interface DemoState {
  tasks: ConsoleTask[];
  habits: DemoHabitItem[];
  totalXp: number;
  awardedItemXp: Record<string, number>;
  focus: FocusState;
  activeMode: ConsoleTabId;
  tabDir: 1 | -1;
  interacted: boolean;
}

export interface DemoXpEffect {
  delta: number;
  forceCeremony: boolean;
  color: string;
  source: 'task' | 'habit' | 'focus' | 'none';
  itemId?: string;
}

export interface DemoTransition {
  state: DemoState;
  xpEffect: DemoXpEffect | null;
}

export type DemoAction =
  | { type: 'SELECT_TAB'; tab: ConsoleTabId }
  | { type: 'TOGGLE_TASK'; taskId: string }
  | { type: 'ADD_TASK'; title: string; id: string }
  | { type: 'TOGGLE_HABIT'; habitId: string }
  | { type: 'FOCUS_HANDOFF'; taskTitle: string }
  | { type: 'SET_FOCUS_PRESET'; presetMin: 25 | 50 }
  | { type: 'TOGGLE_FOCUS'; now: number }
  | { type: 'TICK_FOCUS'; now: number }
  | { type: 'FOCUS_DONE' }
  | { type: 'RESET_FOCUS' }
  | { type: 'RESET' };

export const CONSOLE_TABS: ReadonlyArray<{ id: ConsoleTabId; code: string; label: string }> = [
  { id: 'planner', code: '01', label: 'Planner' },
  { id: 'focus', code: '02', label: 'Focus' },
  { id: 'habits', code: '03', label: 'Habits' },
];

export const INITIAL_TASKS: readonly ConsoleTask[] = [
  { id: 't1', title: 'Draft Q1 learning roadmap', block: '25m', slot: '09:00', loadPct: 78, done: false },
  { id: 't2', title: 'Review architecture RFC notes', block: '25m', slot: '11:30', loadPct: 68, done: false },
  { id: 't3', title: 'Evening shutdown checklist', block: '15m', slot: '17:00', loadPct: 44, done: true },
];

export const HABIT_SPARK_HISTORY: Readonly<Record<string, readonly number[]>> = {
  stretch: [1, 1, 1, 1, 1, 1],
  read: [1, 1, 0, 1, 1, 1],
  hydrate: [1, 1, 1, 1, 0, 1],
  run: [0, 1, 0, 0, 1, 1],
  journal: [1, 0, 1, 1, 1, 1],
};

export const HEAT_HEIGHTS = [5, 11, 19, 29, 41] as const;
export const BASE_TOTAL_XP = 12 * 100 + 68;
export const INITIAL_FOCUS_TASK_TITLE = 'Draft Q1 learning roadmap';
export const INITIAL_FOCUS_TODAY_MIN = 110;
export const INITIAL_FOCUS_SESSIONS = 3;

const TAB_ORDER: readonly ConsoleTabId[] = ['planner', 'focus', 'habits'];
const RANK_BY_LEVEL: Readonly<Record<number, string>> = {
  12: 'WAYFINDER',
  13: 'VANGUARD',
  14: 'ARCHITECT',
  15: 'SENTINEL',
  16: 'APEX',
};

export const getRankForLevel = (level: number): string => RANK_BY_LEVEL[level] ?? 'OVERDRIVE';
export const getLevelFromXp = (totalXp: number): number => Math.floor(totalXp / 100);
export const getXpPctFromXp = (totalXp: number): number => ((totalXp % 100) + 100) % 100;

export function createInitialDemoState(): DemoState {
  return {
    tasks: INITIAL_TASKS.map((t) => ({ ...t })),
    habits: DEMO_HABITS.map((h) => ({ ...h })),
    totalXp: BASE_TOTAL_XP,
    awardedItemXp: {},
    focus: {
      taskTitle: INITIAL_FOCUS_TASK_TITLE,
      presetMin: 25,
      remainingSec: 25 * 60,
      focusEndAt: null,
      status: 'idle',
      todayMin: INITIAL_FOCUS_TODAY_MIN,
      sessions: INITIAL_FOCUS_SESSIONS,
      justCompleted: false,
    },
    activeMode: 'planner',
    tabDir: 1,
    interacted: false,
  };
}

const resolveTabDir = (from: ConsoleTabId, to: ConsoleTabId): 1 | -1 =>
  TAB_ORDER.indexOf(to) >= TAB_ORDER.indexOf(from) ? 1 : -1;

const resetIdleFocus = (focus: FocusState, presetMin: 25 | 50, taskTitle = focus.taskTitle): FocusState => ({
  ...focus,
  taskTitle,
  presetMin,
  remainingSec: presetMin * 60,
  focusEndAt: null,
  status: 'idle',
  justCompleted: false,
});

function applyToggleXp(
  state: DemoState,
  source: 'task' | 'habit',
  itemId: string,
  turningOn: boolean,
  allDone: boolean,
): { totalXp: number; awardedItemXp: Record<string, number>; xpEffect: DemoXpEffect | null } {
  const key = `${source}:${itemId}`;
  const nextAwarded = { ...state.awardedItemXp };
  if (turningOn) {
    if (nextAwarded[key] !== undefined) {
      return { totalXp: state.totalXp, awardedItemXp: nextAwarded, xpEffect: null };
    }
    const delta = allDone ? 25 : 15;
    nextAwarded[key] = delta;
    return {
      totalXp: Math.max(BASE_TOTAL_XP, state.totalXp + delta),
      awardedItemXp: nextAwarded,
      xpEffect: { delta, forceCeremony: allDone, color: allDone ? '#38BDF8' : '#00E599', source, itemId },
    };
  }
  const prev = nextAwarded[key] ?? 0;
  delete nextAwarded[key];
  return {
    totalXp: Math.max(BASE_TOTAL_XP, state.totalXp - prev),
    awardedItemXp: nextAwarded,
    xpEffect: prev > 0 ? { delta: -prev, forceCeremony: false, color: '#94A3B8', source, itemId } : null,
  };
}

function settleFocusDone(state: DemoState): DemoTransition {
  const { presetMin, todayMin, sessions } = state.focus;
  return {
    state: {
      ...state,
      totalXp: Math.max(BASE_TOTAL_XP, state.totalXp + 35),
      focus: {
        ...state.focus,
        status: 'done',
        focusEndAt: null,
        justCompleted: true,
        todayMin: todayMin + presetMin,
        sessions: sessions + 1,
        remainingSec: presetMin * 60,
      },
      interacted: true,
    },
    xpEffect: { delta: 35, forceCeremony: true, color: '#38BDF8', source: 'focus' },
  };
}

export function reduceDemoWithEffect(state: DemoState, action: DemoAction): DemoTransition {
  switch (action.type) {
    case 'SELECT_TAB':
      if (action.tab === state.activeMode) return { state, xpEffect: null };
      return {
        state: { ...state, activeMode: action.tab, tabDir: resolveTabDir(state.activeMode, action.tab), interacted: true },
        xpEffect: null,
      };
    case 'TOGGLE_TASK': {
      const target = state.tasks.find((t) => t.id === action.taskId);
      if (!target) return { state, xpEffect: null };
      const turningOn = !target.done;
      const tasks = state.tasks.map((t) => (t.id === action.taskId ? { ...t, done: turningOn } : t));
      const allDone = tasks.length > 0 && tasks.every((t) => t.done);
      const xp = applyToggleXp(state, 'task', action.taskId, turningOn, allDone);
      return {
        state: { ...state, tasks, totalXp: xp.totalXp, awardedItemXp: xp.awardedItemXp, interacted: true },
        xpEffect: xp.xpEffect,
      };
    }
    case 'ADD_TASK': {
      const title = action.title.trim();
      if (!title) return { state, xpEffect: null };
      const task: ConsoleTask = { id: action.id, title, block: '25m', slot: '19:00', loadPct: 64, done: false };
      return { state: { ...state, tasks: [task, ...state.tasks], interacted: true }, xpEffect: null };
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
      const allDone = habits.length > 0 && habits.every((h) => h.done);
      const xp = applyToggleXp(state, 'habit', action.habitId, turningOn, allDone);
      return {
        state: { ...state, habits, totalXp: xp.totalXp, awardedItemXp: xp.awardedItemXp, interacted: true },
        xpEffect: xp.xpEffect,
      };
    }
    case 'FOCUS_HANDOFF':
      return {
        state: {
          ...state,
          activeMode: 'focus',
          tabDir: resolveTabDir(state.activeMode, 'focus'),
          focus: resetIdleFocus(state.focus, 25, action.taskTitle),
          interacted: true,
        },
        xpEffect: null,
      };
    case 'SET_FOCUS_PRESET':
      return {
        state: { ...state, focus: resetIdleFocus(state.focus, action.presetMin), interacted: true },
        xpEffect: null,
      };
    case 'TOGGLE_FOCUS': {
      const { focus } = state;
      if (focus.status === 'running') {
        const remainingSec = focus.focusEndAt !== null
          ? Math.max(0, Math.ceil((focus.focusEndAt - action.now) / 1000))
          : focus.remainingSec;
        return {
          state: { ...state, focus: { ...focus, status: 'paused', remainingSec, focusEndAt: null, justCompleted: false }, interacted: true },
          xpEffect: null,
        };
      }
      const remainingSec = focus.remainingSec > 0 ? focus.remainingSec : focus.presetMin * 60;
      return {
        state: { ...state, focus: { ...focus, status: 'running', remainingSec, focusEndAt: action.now + remainingSec * 1000, justCompleted: false }, interacted: true },
        xpEffect: null,
      };
    }
    case 'TICK_FOCUS': {
      if (state.focus.status !== 'running' || state.focus.focusEndAt === null) return { state, xpEffect: null };
      const remainingSec = Math.max(0, Math.ceil((state.focus.focusEndAt - action.now) / 1000));
      if (remainingSec <= 0) return settleFocusDone(state);
      if (remainingSec === state.focus.remainingSec) return { state, xpEffect: null };
      return { state: { ...state, focus: { ...state.focus, remainingSec } }, xpEffect: null };
    }
    case 'FOCUS_DONE':
      return state.focus.status === 'running' ? settleFocusDone(state) : { state, xpEffect: null };
    case 'RESET_FOCUS':
      return { state: { ...state, focus: resetIdleFocus(state.focus, state.focus.presetMin) }, xpEffect: null };
    case 'RESET':
      return { state: { ...createInitialDemoState(), activeMode: state.activeMode, tabDir: state.tabDir }, xpEffect: null };
  }
}

export const demoReducer = (state: DemoState, action: DemoAction): DemoState =>
  reduceDemoWithEffect(state, action).state;
