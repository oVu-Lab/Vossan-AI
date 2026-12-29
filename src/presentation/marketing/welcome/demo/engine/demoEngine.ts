/**
 * Pure state machine for the /welcome Make Room board and Live Demo Deck.
 * Zero React or DOM imports — safe for headless unit testing and SSR.
 */
import { DEMO_HABITS, type DemoHabitItem } from '../../../demoData';
import {
  BASE_TOTAL_XP,
  INITIAL_LEVEL,
  INITIAL_PCT,
  XP_PER_LEVEL,
  type Piece,
  type WindowId,
} from '../../demoSeed';
import type { Form, LinkMask } from '../../juiceTypes';
import type { SolutionMeta } from '../../heroTrackData';
import {
  cloneBoard,
  cloneDraft,
  createInitialDraft,
  edit,
  project,
  runKind,
  safeProject,
  swap,
  toggleSnap,
  type Board,
  type Draft,
  type Projection,
  type RunKind,
} from './board';
import { resolveKeptToolInfo } from './hints';
import {
  AWARDS,
  getLevelFromXp,
  getRankForLevel,
  getXpPctFromXp,
  inLevel,
  settle,
  type AwardKey,
  type Ledger,
  type Mutation,
} from './ledger';

export {
  AWARDS,
  BASE_TOTAL_XP,
  INITIAL_LEVEL,
  INITIAL_PCT,
  XP_PER_LEVEL,
  getLevelFromXp,
  getRankForLevel,
  getXpPctFromXp,
  inLevel,
  runKind,
  type AwardKey,
  type Board,
  type Draft,
  type Piece,
  type Projection,
  type RunKind,
  type WindowId,
};

export type ConsoleTabId = 'planner' | 'focus' | 'habits';

export interface ConsoleTask {
  id: string;
  title: string;
  block: string;
  slot: string;
  loadPct: number;
  done: boolean;
}

export interface KeptPlan {
  readonly board: Board;
  readonly form: Exclude<Form, 'none'>;
  readonly toolId: SolutionMeta['id'];
  readonly toolTitle: string;
  readonly ctaLabel: string;
  readonly hint: string;
  readonly cue: string;
  readonly runId: number;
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
  snapshot: Board | null;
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
  draft: Draft;
  undo: Draft[];
  kept: KeptPlan | null;
  ever: Partial<Record<AwardKey, true>>;
  seenEdges: number;
  shown13: boolean;
  epoch: number;
  revision: number;
}

export interface DemoXpEffect {
  delta: number;
  forceCeremony: boolean;
  color: string;
  source: 'task' | 'habit' | 'focus' | 'none';
  itemId?: string;
}

export interface DemoResult {
  readonly tx: string;
  readonly epoch: number;
  readonly revision: number;
  readonly runId: number | null;
  readonly projection: Projection;
  readonly actual: number;
  readonly ceremony: boolean;
  readonly firstFit: boolean;
  readonly qualified: boolean;
  readonly fresh: LinkMask;
  readonly rejected?: string;
}

export interface DemoTransition {
  state: DemoState;
  xpEffect: DemoXpEffect | null;
  result?: DemoResult;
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
  | { type: 'EDIT_PIECE'; piece: Piece }
  | { type: 'SELECT_WINDOW'; windowId: WindowId }
  | { type: 'TOGGLE_SNAP' }
  | { type: 'SWAP_WINDOWS' }
  | { type: 'UNDO_DRAFT' }
  | { type: 'RUN_DRAFT'; now: number }
  | { type: 'START_SPRINT'; now: number }
  | { type: 'CANCEL_DRAFT_RUN' }
  | { type: 'REMOVE_KEPT' }
  | { type: 'SET_KEPT_CUE'; cue: string }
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
export const INITIAL_FOCUS_TASK_TITLE = 'Draft Q1 learning roadmap';
export const INITIAL_FOCUS_TODAY_MIN = 110;
export const INITIAL_FOCUS_SESSIONS = 3;
export const SPRINT_DURATION_MS = 3000;
const MAX_UNDO = 16;
const TAB_ORDER: readonly ConsoleTabId[] = ['planner', 'focus', 'habits'];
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
      snapshot: null,
      justCompleted: false,
    },
    activeMode: 'planner',
    tabDir: 1,
    interacted: false,
    draft: createInitialDraft(),
    undo: [],
    kept: null,
    ever: {},
    seenEdges: 0,
    shown13: false,
    epoch: 1,
    revision: 0,
  };
}

const resolveTabDir = (from: ConsoleTabId, to: ConsoleTabId): 1 | -1 =>
  TAB_ORDER.indexOf(to) >= TAB_ORDER.indexOf(from) ? 1 : -1;

const isAwardKey = (key: string): key is AwardKey => Object.hasOwn(AWARDS, key);

const ledgerOf = (state: DemoState): Ledger => ({
  totalXp: state.totalXp,
  awardedItemXp: state.awardedItemXp,
  ever: state.ever,
  shown13: state.shown13,
  seenEdges: state.seenEdges,
});

const draftKey = (d: Draft): string =>
  `${d.mode}:${d.mode === 'snap' ? d.picks.join('') : ''}:${d.board.cut}:${d.board.a.join('')}/${d.board.b.join('')}`;

const pushUndo = (undo: Draft[], prev: Draft): Draft[] => {
  const next = [...undo, cloneDraft(prev)];
  return next.length > MAX_UNDO ? next.slice(next.length - MAX_UNDO) : next;
};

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
  snapshot: null,
  justCompleted: false,
});

function makeResult(
  state: DemoState,
  proj: Projection,
  settled?: { actual: number; ceremony: boolean; firstFit: boolean; qualified: boolean; fresh: LinkMask },
  rejected?: string,
): DemoResult {
  return {
    tx: `${state.epoch}:${state.revision}`,
    epoch: state.epoch,
    revision: state.revision,
    runId: state.focus.runId,
    projection: proj,
    actual: settled?.actual ?? 0,
    ceremony: settled?.ceremony ?? false,
    firstFit: settled?.firstFit ?? false,
    qualified: settled?.qualified ?? false,
    fresh: settled?.fresh ?? 0,
    ...(rejected ? { rejected } : {}),
  };
}

function effectFromDelta(
  actual: number,
  ceremony: boolean,
  source: DemoXpEffect['source'],
  itemId?: string,
): DemoXpEffect | null {
  if (actual === 0) return null;
  const color = actual < 0 ? '#94A3B8' : ceremony ? '#38BDF8' : '#00E599';
  return itemId !== undefined
    ? { delta: actual, forceCeremony: ceremony, color, source, itemId }
    : { delta: actual, forceCeremony: ceremony, color, source };
}

function applyItemLedger(
  state: DemoState,
  source: 'task' | 'habit',
  itemId: string,
  turningOn: boolean,
): { patch: Partial<DemoState>; xpEffect: DemoXpEffect | null; result: DemoResult } {
  const key = `${source}:${itemId}`;
  const changes: Mutation[] = isAwardKey(key) ? [[key, turningOn]] : [];
  const res = settle(ledgerOf(state), changes, 0);
  const revision = state.revision + 1;
  const patch: Partial<DemoState> = {
    totalXp: res.ledger.totalXp,
    awardedItemXp: res.ledger.awardedItemXp,
    ever: res.ledger.ever,
    shown13: res.ledger.shown13,
    seenEdges: res.ledger.seenEdges,
    revision,
    interacted: true,
  };
  const nextForResult = { ...state, ...patch };
  return {
    patch,
    xpEffect: effectFromDelta(res.actual, res.ceremony, source, itemId),
    result: makeResult(nextForResult, project(state.draft.board), res),
  };
}

function settleFocusDone(state: DemoState): DemoTransition {
  const { focus } = state;
  const snapProj = focus.snapshot ? safeProject(focus.snapshot) : null;
  const validFit = Boolean(focus.snapshot && snapProj && snapProj.form !== 'none');
  const changes: Mutation[] = validFit
    ? [['focus:slot', true], ['plan:fit', true]]
    : [['focus:slot', true]];
  const mask: LinkMask = validFit && snapProj ? snapProj.mask : 0;
  const res = settle(ledgerOf(state), changes, mask);

  let nextKept = state.kept;
  if (validFit && focus.snapshot && snapProj && snapProj.form !== 'none') {
    const meta = resolveKeptToolInfo(focus.snapshot, snapProj.form);
    if (meta) {
      nextKept = {
        board: cloneBoard(focus.snapshot),
        form: snapProj.form,
        toolId: meta.id,
        toolTitle: meta.toolTitle,
        ctaLabel: meta.ctaLabel,
        hint: meta.hint,
        cue: state.kept?.cue || focus.taskTitle,
        runId: focus.runId ?? state.revision + 1,
      };
    }
  }

  const isSprint = focus.kind === 'sprint';
  const revision = state.revision + 1;
  const nextState: DemoState = {
    ...state,
    totalXp: res.ledger.totalXp,
    awardedItemXp: res.ledger.awardedItemXp,
    ever: res.ledger.ever,
    shown13: res.ledger.shown13,
    seenEdges: res.ledger.seenEdges,
    kept: nextKept,
    revision,
    focus: {
      ...focus,
      status: 'done',
      focusEndAt: null,
      justCompleted: true,
      snapshot: null,
      todayMin: isSprint ? focus.todayMin : focus.todayMin + focus.presetMin,
      sessions: isSprint ? focus.sessions : focus.sessions + 1,
      sprintCount: isSprint ? focus.sprintCount + 1 : focus.sprintCount,
      remainingMs: isSprint ? 0 : focus.presetMin * 60_000,
      remainingSec: isSprint ? 0 : focus.presetMin * 60,
    },
    interacted: true,
  };
  return {
    state: nextState,
    xpEffect: effectFromDelta(res.actual, res.ceremony, 'focus'),
    result: makeResult(nextState, snapProj ?? project(state.draft.board), res),
  };
}

function reject(state: DemoState, reason: string): DemoTransition {
  return { state, xpEffect: null, result: makeResult(state, project(state.draft.board), undefined, reason) };
}

export function reduceDemoWithEffect(state: DemoState, action: DemoAction): DemoTransition {
  switch (action.type) {
    case 'SELECT_TAB':
      if (action.tab === state.activeMode) return { state, xpEffect: null };
      return {
        state: {
          ...state,
          activeMode: action.tab,
          tabDir: resolveTabDir(state.activeMode, action.tab),
          interacted: true,
        },
        xpEffect: null,
      };
    case 'TOGGLE_TASK': {
      const target = state.tasks.find((t) => t.id === action.taskId);
      if (!target) return { state, xpEffect: null };
      const turningOn = !target.done;
      const tasks = state.tasks.map((t) => (t.id === action.taskId ? { ...t, done: turningOn } : t));
      const applied = applyItemLedger(state, 'task', action.taskId, turningOn);
      return { state: { ...state, ...applied.patch, tasks }, xpEffect: applied.xpEffect, result: applied.result };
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
      const applied = applyItemLedger(state, 'habit', action.habitId, turningOn);
      return { state: { ...state, ...applied.patch, habits }, xpEffect: applied.xpEffect, result: applied.result };
    }
    case 'FOCUS_HANDOFF': {
      if (state.focus.status === 'running' && !action.confirmAbandon) {
        return reject(state, 'Pause or cancel the active clock first.');
      }
      return {
        state: {
          ...state,
          activeMode: 'focus',
          tabDir: resolveTabDir(state.activeMode, 'focus'),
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
    case 'EDIT_PIECE': {
      if (state.focus.status === 'running' || state.focus.status === 'paused') {
        return reject(state, 'Cancel the run to edit.');
      }
      let nextDraft: Draft;
      try {
        nextDraft = edit(state.draft, action.piece);
      } catch {
        return reject(state, 'Invalid piece.');
      }
      const nextProj = safeProject(nextDraft.board);
      if (!nextProj) return reject(state, 'Invalid draft layout.');
      if (draftKey(nextDraft) === draftKey(state.draft)) {
        return reject(state, 'No space left in this window.');
      }
      const revision = state.revision + 1;
      const nextState: DemoState = {
        ...state,
        draft: nextDraft,
        undo: pushUndo(state.undo, state.draft),
        revision,
        interacted: true,
      };
      return { state: nextState, xpEffect: null, result: makeResult(nextState, nextProj) };
    }
    case 'SELECT_WINDOW': {
      if (state.draft.board.active === action.windowId) return { state, xpEffect: null };
      const nextDraft: Draft =
        state.draft.mode === 'snap'
          ? { mode: 'snap', picks: [...state.draft.picks], board: { ...state.draft.board, active: action.windowId } }
          : { mode: 'manual', board: { ...state.draft.board, active: action.windowId } };
      return {
        state: { ...state, draft: nextDraft, interacted: true },
        xpEffect: null,
        result: makeResult(state, project(nextDraft.board)),
      };
    }
    case 'TOGGLE_SNAP': {
      if (state.focus.status === 'running' || state.focus.status === 'paused') {
        return reject(state, 'Cancel the run to switch mode.');
      }
      const nextDraft = toggleSnap(state.draft);
      const nextProj = safeProject(nextDraft.board);
      if (!nextProj) return reject(state, 'Invalid layout transition.');
      const nextState: DemoState = {
        ...state,
        draft: nextDraft,
        undo: pushUndo(state.undo, state.draft),
        revision: state.revision + 1,
        interacted: true,
      };
      return { state: nextState, xpEffect: null, result: makeResult(nextState, nextProj) };
    }
    case 'SWAP_WINDOWS': {
      if (state.focus.status === 'running' || state.focus.status === 'paused') {
        return reject(state, 'Cancel the run to swap windows.');
      }
      const nextDraft: Draft = { mode: 'manual', board: swap(state.draft.board) };
      const nextProj = safeProject(nextDraft.board);
      if (!nextProj) return reject(state, 'Invalid swap layout.');
      const nextState: DemoState = {
        ...state,
        draft: nextDraft,
        undo: pushUndo(state.undo, state.draft),
        revision: state.revision + 1,
        interacted: true,
      };
      return { state: nextState, xpEffect: null, result: makeResult(nextState, nextProj) };
    }
    case 'UNDO_DRAFT': {
      if (state.focus.status === 'running' || state.focus.status === 'paused') {
        return reject(state, 'Use Cancel while running.');
      }
      if (state.undo.length === 0) return { state, xpEffect: null };
      const prev = cloneDraft(state.undo[state.undo.length - 1]);
      const nextState: DemoState = {
        ...state,
        draft: prev,
        undo: state.undo.slice(0, -1),
        revision: state.revision + 1,
        interacted: true,
      };
      return { state: nextState, xpEffect: null, result: makeResult(nextState, project(prev.board)) };
    }
    case 'RUN_DRAFT': {
      if (!Number.isFinite(action.now)) return reject(state, 'Invalid clock timestamp.');
      if (state.focus.status !== 'idle' && state.focus.status !== 'done') {
        return reject(state, 'A timer is already active.');
      }
      const proj = safeProject(state.draft.board);
      if (!proj) return reject(state, 'Invalid draft layout.');
      const kind = runKind(state.draft);
      if (kind === 'check') return reject(state, proj.playable ? 'Keep Plan or Rest?' : 'Focus needs 10m together.');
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
          snapshot: cloneBoard(state.draft.board),
          justCompleted: false,
        },
      };
      return { state: nextState, xpEffect: null, result: makeResult(nextState, proj) };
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
          snapshot: null,
          justCompleted: false,
        },
      };
      return { state: nextState, xpEffect: null, result: makeResult(nextState, project(state.draft.board)) };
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
    case 'CANCEL_DRAFT_RUN': {
      if (state.focus.status !== 'running' && state.focus.status !== 'paused') {
        return { state, xpEffect: null };
      }
      return {
        state: {
          ...state,
          revision: state.revision + 1,
          focus: resetIdleFocus(state.focus, state.focus.presetMin),
        },
        xpEffect: null,
      };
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
    case 'REMOVE_KEPT': {
      if (!state.kept) return { state, xpEffect: null };
      const res = settle(ledgerOf(state), [['plan:fit', false]], 0);
      const revision = state.revision + 1;
      const nextState: DemoState = {
        ...state,
        totalXp: res.ledger.totalXp,
        awardedItemXp: res.ledger.awardedItemXp,
        ever: res.ledger.ever,
        shown13: res.ledger.shown13,
        seenEdges: res.ledger.seenEdges,
        kept: null,
        revision,
        interacted: true,
      };
      return {
        state: nextState,
        xpEffect: effectFromDelta(res.actual, false, 'none'),
        result: makeResult(nextState, project(state.draft.board), res),
      };
    }
    case 'SET_KEPT_CUE': {
      if (!state.kept) return { state, xpEffect: null };
      return {
        state: {
          ...state,
          kept: { ...state.kept, cue: action.cue },
          interacted: true,
        },
        xpEffect: null,
      };
    }
    case 'RESET':
      return {
        state: {
          ...createInitialDemoState(),
          activeMode: state.activeMode,
          tabDir: state.tabDir,
          epoch: state.epoch + 1,
          revision: 0,
        },
        xpEffect: null,
      };
  }
}

export const demoReducer = (state: DemoState, action: DemoAction): DemoState =>
  reduceDemoWithEffect(state, action).state;
