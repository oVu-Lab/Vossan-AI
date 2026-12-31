import { getHeroBoardSnapshot } from './heroSnapshot';
export { getHeroBoardSnapshot, subscribeHeroBoard } from './heroSnapshot';

// Each queued gesture owns its callback, including when the demo is still loading.
type Demo = typeof import('./demo/welcome-demo');
type OnResult = (tier: 1 | 2 | 3 | 4, blocked: boolean) => void;
let ready: Demo | undefined;
let loading: Promise<Demo> | undefined;
function send(suffix: string | null, onResult?: OnResult) {
  const run = (demo: Demo) => {
    const previous = getHeroBoardSnapshot().selected.length;
    const tx = demo.handleSkill(suffix);
    const len = tx.state.build.selected.length;
    const blocked = tx.state.build.broken || (previous > 0 && len <= previous);
    onResult?.(tx.xpEffect?.forceCeremony ? 4 : tx.firstMatch ? 3 : !blocked && len >= 2 ? 2 : 1, blocked);
  };
  if (ready) return run(ready);
  loading ??= import('./demo/welcome-demo');
  void loading.then(mod => {
    ready = mod;
    run(mod);
  }, () => { loading = undefined; });
}
export const pickSkill = (suffix: string, onResult?: OnResult) => send(suffix, onResult);
export const cycleTarget = (onResult?: OnResult) => send(null, onResult);
