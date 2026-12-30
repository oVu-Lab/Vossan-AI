export { getHeroBoardSnapshot, subscribeHeroBoard } from './heroSnapshot';

// One import, one callback per gesture. Promise handlers drain in registration order.
type Demo = typeof import('./demo/welcome-demo');
let ready: Demo | undefined;
let loading: Promise<Demo> | undefined;
function send(suffix: string | null) {
  if (ready) return ready.handleSkill(suffix);
  loading ??= import('./demo/welcome-demo');
  void loading.then((mod) => {
    ready = mod;
    mod.handleSkill(suffix);
  }, () => { loading = undefined; });
}
export const pickSkill = (suffix: string) => send(suffix);
export const cycleTarget = () => send(null);
