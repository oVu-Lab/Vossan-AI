/**
 * Singleton session store unifying the skill chain and #demo console.
 * Owns the single deadline timer via welcomeClock.schedule and pushes pure numeric scene state.
 */
import { welcomeClock } from '../../clock';
import { setStageSceneState } from '../../stageBridge';
import {
  createInitialDemoState,
  reduceDemoWithEffect,
  type DemoAction,
  type DemoState,
  type DemoTransition,
} from './demoEngine';

export interface DemoSession {
  getState(): DemoState;
  getLastTransition(): DemoTransition | null;
  subscribe(listener: () => void): () => void;
  subscribeTransition(listener: (t: DemoTransition, action: DemoAction) => void): () => void;
  dispatch(action: DemoAction): DemoTransition;
  resetSession(): void;
}

export function createDemoSession(): DemoSession {
  let state: DemoState = createInitialDemoState();
  let lastTransition: DemoTransition | null = null;
  let cancelDeadline: (() => void) | null = null;
  let displayInterval: ReturnType<typeof setInterval> | null = null;
  let visibilityBound = false;

  const stateListeners = new Set<() => void>();
  const txListeners = new Set<(t: DemoTransition, action: DemoAction) => void>();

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
      if (action.type === 'PICK_SKILL' || action.type === 'CYCLE_TARGET' || action.type === 'RESET') {
        setStageSceneState({ steps: state.build.selected.length });
      }
      for (const l of stateListeners) l();
    }
    if (changed || tx.rejected) {
      for (const l of txListeners) l(tx, action);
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
