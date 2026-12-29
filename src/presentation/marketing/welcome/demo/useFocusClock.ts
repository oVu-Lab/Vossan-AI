import { useEffect } from 'react';
import { demoSession } from './engine/demoSession';

interface UseFocusClockOptions {
  running: boolean;
  focusEndAt: number | null;
  onTick?: (now: number) => void;
}

/**
 * Passive subscription bridge to the single deadline timer owned by demoSession.
 * Never spawns a second setInterval or setTimeout.
 */
export function useFocusClock({ running, focusEndAt }: UseFocusClockOptions): void {
  useEffect(() => {
    if (!running || focusEndAt === null) return;
    return demoSession.subscribe(() => {
      /* demoSession drives deadline and UI ticks centrally */
    });
  }, [running, focusEndAt]);
}
