/**
 * Singleton session store unifying Hero Make Room board and #demo console.
 * Owns the single deadline timer via welcomeClock.schedule and pushes pure numeric scene state.
 */
import { welcomeClock } from '../../clock';
import { setStageSceneState } from '../../stageBridge';
import { encodeActionMask, project } from './board';
import {
  createInitialDemoState,
  getXpPctFromXp,
  reduceDemoWithEffect,
  type DemoAction,
  type DemoState,
  type DemoTransition,
} from './demoEngine';

export interface DemoSession {
  getState(): DemoState;
  getLastTransition(): DemoTransition | null;
  subscribe(listener: () => void): () => void;
  subscribeTransition(listener: (t: DemoTransition) => void): () => void;
  dispatch(action: DemoAction): DemoTransition;
  resetSession(): void;
}

function computeHabitMask(state: DemoState): [number, number] {
  const doneCount = state.habits.filter((h) => h.done).length;
  const word0 = ((1 << Math.min(18, doneCount * 3)) - 1) >>> 0;
  return [word0, state.kept ? 1 : 0];
}

function pushSceneState(state: DemoState): void {
  const proj = project(state.draft.board);
  const running = state.focus.status === 'running';
  const totalMs = state.focus.kind === 'sprint' ? 3000 : state.focus.presetMin * 60_000;
  const elapsedMs = running && state.focus.focusEndAt !== null
    ? Math.max(0, totalMs - Math.max(0, state.focus.focusEndAt - welcomeClock.now()))
    : state.focus.status === 'done'
      ? totalMs
      : 0;
  setStageSceneState({
    actionMask: encodeActionMask(state.draft.board),
    cut: state.draft.board.cut,
    activeSide: state.draft.board.active === 'a' ? 0 : 1,
    rehearsalElapsedSec: state.focus.kind === 'sprint' && running ? elapsedMs / 1000 : -1,
    linksMask: [proj.mask, state.seenEdges],
    sweep: [running ? Math.min(1, elapsedMs / Math.max(1, totalMs)) : state.focus.status === 'done' ? 1 : 0, state.kept ? 1 : 0],
    xpRatio: getXpPctFromXp(state.totalXp) / 100,
    focusCoherence: running ? 1 : state.focus.status === 'done' ? 0.8 : 0,
    habitMask: computeHabitMask(state),
  });
}

export function createDemoSession(): DemoSession {
  let state: DemoState = createInitialDemoState();
  let lastTransition: DemoTransition | null = null;
  let cancelDeadline: (() => void) | null = null;
  let displayInterval: ReturnType<typeof setInterval> | null = null;
  let visibilityBound = false;

  const stateListeners = new Set<() => void>();
  const txListeners = new Set<(t: DemoTransition) => void>();

  const clearTimers = (): void => {
    cancelDeadline?.();
    cancelDeadline = null;
    if (displayInterval !== null) {
      clearInterval(displayInterval);
      displayInterval = null;
    }
  };

  const onVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (document.hidden && state.focus.status === 'running' && state.focus.kind === 'sprint') {
      dispatch({ type: 'TOGGLE_FOCUS', now: welcomeClock.now() });
    } else if (!document.hidden && state.focus.status === 'running') {
      dispatch({
        type: 'TICK_FOCUS',
        now: welcomeClock.now(),
        epoch: state.epoch,
        runId: state.focus.runId ?? undefined,
        revision: state.revision,
      });
    }
  };

  const ensureVisibility = (): void => {
    if (visibilityBound || typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', onVisibilityChange);
    visibilityBound = true;
  };

  const syncDeadlineTimer = (): void => {
    clearTimers();
    const { focus } = state;
    if (focus.status !== 'running' || focus.focusEndAt === null || focus.runId === null) return;
    ensureVisibility();
    const capturedEpoch = state.epoch;
    const capturedRunId = focus.runId;
    const capturedRev = state.revision;
    const endAt = focus.focusEndAt;

    cancelDeadline = welcomeClock.schedule(endAt, () => {
      cancelDeadline = null;
      dispatch({
        type: 'FOCUS_DONE',
        now: Math.max(welcomeClock.now(), endAt),
        epoch: capturedEpoch,
        runId: capturedRunId,
        revision: capturedRev,
      });
    });

    if (typeof setInterval === 'function' && !welcomeClock.isVerifySeeking()) {
      displayInterval = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        dispatch({
          type: 'TICK_FOCUS',
          now: welcomeClock.now(),
          epoch: capturedEpoch,
          runId: capturedRunId,
          revision: capturedRev,
        });
      }, 250);
    }
  };

  const dispatch = (action: DemoAction): DemoTransition => {
    const prevFocusKey = `${state.focus.status}:${state.focus.focusEndAt}:${state.revision}`;
    const tx = reduceDemoWithEffect(state, action);
    const changed = tx.state !== state;
    state = tx.state;
    lastTransition = tx;

    const nextFocusKey = `${state.focus.status}:${state.focus.focusEndAt}:${state.revision}`;
    if (prevFocusKey !== nextFocusKey) syncDeadlineTimer();

    if (changed) {
      pushSceneState(state);
      for (const l of stateListeners) l();
    }
    if (changed || tx.result?.rejected) {
      for (const l of txListeners) l(tx);
    }
    return tx;
  };

  const resetSession = (): void => {
    clearTimers();
    dispatch({ type: 'RESET' });
  };

  return {
    getState: () => state,
    getLastTransition: () => lastTransition,
    subscribe: (listener) => {
      stateListeners.add(listener);
      return () => {
        stateListeners.delete(listener);
      };
    },
    subscribeTransition: (listener) => {
      txListeners.add(listener);
      return () => {
        txListeners.delete(listener);
      };
    },
    dispatch,
    resetSession,
  };
}

export const demoSession: DemoSession = createDemoSession();
