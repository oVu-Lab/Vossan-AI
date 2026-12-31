import { TARGETS } from '../demoSeed';
import { publishHeroSnapshot } from '../heroSnapshot';
import { demoSession } from './engine/demoSession';
import { getLevelFromXp, getRankForLevel, getXpPctFromXp, inLevel } from './engine/ledger';

export { DemoConsole, type ConsoleTabId, default } from './DemoConsole';

// Register on either lazy entry path, including a direct visit to /welcome#demo.
demoSession.subscribeTransition(({ state, xpEffect, firstMatch }, action) => {
  const hero = action.type === 'PICK_SKILL' || action.type === 'CYCLE_TARGET';
  if (!hero && !xpEffect && action.type !== 'RESET') return;
  const xp = state.totalXp;
  const level = getLevelFromXp(xp);
  publishHeroSnapshot({
    ...state.build,
    xp, level, inLevel: inLevel(xp), xpPct: getXpPctFromXp(xp), rank: getRankForLevel(level),
    firstMatch: !!firstMatch, levelUp: !!xpEffect?.forceCeremony, delta: xpEffect?.delta ?? 0,
    source: hero ? 'hero' : 'demo',
  });
});

export function handleSkill(suffix: string | null) {
  return demoSession.dispatch(suffix === null ? { type: 'CYCLE_TARGET' } : { type: 'PICK_SKILL', suffix });
}

export function resumeBuild() {
  const { build } = demoSession.getState();
  if (build.matched) demoSession.dispatch({ type: 'SELECT_TAB', tab: TARGETS[build.target].mode });
}
