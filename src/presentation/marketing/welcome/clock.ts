import type { Clock } from './juiceTypes';

interface ScheduledTask {
  id: number;
  atMs: number;
  fn: () => void;
  timer: ReturnType<typeof setTimeout> | null;
  cancelled: boolean;
}

export interface WelcomeClock extends Clock {
  seekVerify(tMs: number): void;
  resetVerifyClock(): void;
  isVerifySeeking(): boolean;
}

/**
 * Single monotonic millisecond clock shared by stage, fx, and verify scrubbing.
 * Zero React or OGL imports.
 */
export function createWelcomeClock(): WelcomeClock {
  let verifyMode = false;
  let verifyNowMs = 0;
  let nextId = 1;
  const tasks = new Map<number, ScheduledTask>();
  const seekables = new Set<(tMs: number) => void>();

  const rawNow = (): number =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  const clearTaskTimer = (task: ScheduledTask): void => {
    if (task.timer !== null) {
      clearTimeout(task.timer);
      task.timer = null;
    }
  };

  const now = (): number => (verifyMode ? verifyNowMs : rawNow());

  const schedule = (atMs: number, fn: () => void): (() => void) => {
    const id = nextId++;
    const task: ScheduledTask = { id, atMs, fn, timer: null, cancelled: false };
    tasks.set(id, task);

    if (!verifyMode) {
      const delay = Math.max(0, atMs - rawNow());
      task.timer = setTimeout(() => {
        if (task.cancelled) return;
        task.cancelled = true;
        task.timer = null;
        tasks.delete(id);
        fn();
      }, delay);
    }

    return () => {
      if (task.cancelled) return;
      task.cancelled = true;
      clearTaskTimer(task);
      tasks.delete(id);
    };
  };

  const registerVerifySeekable = (fn: (tMs: number) => void): (() => void) => {
    seekables.add(fn);
    return () => {
      seekables.delete(fn);
    };
  };

  const seekVerify = (tMs: number): void => {
    if (!verifyMode) {
      for (const task of tasks.values()) clearTaskTimer(task);
      verifyMode = true;
    }
    verifyNowMs = Number.isFinite(tMs) ? Math.max(0, tMs) : 0;

    const due = Array.from(tasks.values())
      .filter((t) => !t.cancelled && t.atMs <= verifyNowMs)
      .sort((a, b) => a.atMs - b.atMs || a.id - b.id);

    for (const task of due) {
      if (task.cancelled) continue;
      task.cancelled = true;
      tasks.delete(task.id);
      task.fn();
    }

    for (const fn of seekables) fn(verifyNowMs);
  };

  const resetVerifyClock = (): void => {
    for (const task of tasks.values()) clearTaskTimer(task);
    tasks.clear();
    verifyMode = true;
    verifyNowMs = 0;
    for (const fn of seekables) fn(0);
  };

  return {
    now,
    schedule,
    registerVerifySeekable,
    seekVerify,
    resetVerifyClock,
    isVerifySeeking: () => verifyMode,
  };
}

export const welcomeClock: WelcomeClock = createWelcomeClock();
