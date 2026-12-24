import { useEffect, useRef } from 'react';

interface UseFocusClockOptions {
  running: boolean;
  focusEndAt: number | null;
  onTick: (now: number) => void;
}

/**
 * Top-level wall-clock tick driver owned exclusively by DemoConsole.
 * Switching demo tabs never unmounts this hook, and visibilitychange
 * immediately reconciles remaining time after backgrounding.
 */
export function useFocusClock({ running, focusEndAt, onTick }: UseFocusClockOptions): void {
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;

  useEffect(() => {
    if (!running || focusEndAt === null) return;

    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      onTickRef.current(Date.now());
    };

    const id = window.setInterval(tick, 1000);
    const onVisibilityChange = () => {
      if (!document.hidden) onTickRef.current(Date.now());
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [running, focusEndAt]);
}
