import { getHeroBoardSnapshot } from './heroSnapshot';
export { getHeroBoardSnapshot, subscribeHeroBoard } from './heroSnapshot';

type Demo = typeof import('./demo/welcome-demo');
type OnResult = (tier: 1 | 2 | 3 | 4, blocked: boolean) => void;
let ready: Demo | undefined;
let loading: Promise<Demo> | undefined;
const listeners = new Set<() => void>();
let unavailable = false;
export const demoUnavailable = () => unavailable;
export function subscribeAvailability(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function withDemo(run: (demo: Demo) => void) {
  if (ready) return run(ready);
  loading ??= import('./demo/welcome-demo');
  const request = loading;
  const failed = () => {
    if (loading !== request) return;
    loading = undefined;
    unavailable = true;
    listeners.forEach(notify => notify());
  };
  void request.then(mod => {
    if (!mod) return failed();
    ready = mod;
    unavailable = false;
    run(mod);
  }, failed);
}

function send(suffix: string | null, onResult?: OnResult) {
  const lockedAtInput = getHeroBoardSnapshot().matched;
  if (lockedAtInput && suffix !== null && suffix !== 'rest') return;
  // Promise handlers drain in order. Re-read the synchronous store before *each*
  // dispatch, including a fourth gesture queued before React disables the keys.
  withDemo(demo => {
    const previous = getHeroBoardSnapshot();
    // Only an explicit unlink made after the lock appeared may release XP.
    if (previous.matched && !lockedAtInput) return;
    const tx = demo.handleSkill(suffix);
    const len = tx.state.build.selected.length;
    const blocked = tx.state.build.broken || len < previous.selected.length;
    onResult?.(tx.xpEffect?.forceCeremony ? 4 : tx.firstMatch ? 3 : !blocked && len >= 2 ? 2 : 1, blocked);
  });
}
export const pickSkill = (suffix: string, onResult?: OnResult) => send(suffix, onResult);
export const cycleTarget = (onResult?: OnResult) => send(null, onResult);
export function resumeRoute() {
  if (getHeroBoardSnapshot().matched) withDemo(demo => demo.resumeBuild());
}
