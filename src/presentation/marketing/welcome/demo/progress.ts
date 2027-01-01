import { BASE_TOTAL_XP } from '../demoSeed';

// The footer can show a total without pulling the console into the cold bundle.
let xp = BASE_TOTAL_XP;
const listeners = new Set<() => void>();
export const readTotal = () => xp;
export function subscribeTotal(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function publishTotal(next: number) {
  if (next === xp) return;
  xp = next;
  listeners.forEach(fn => fn());
}
