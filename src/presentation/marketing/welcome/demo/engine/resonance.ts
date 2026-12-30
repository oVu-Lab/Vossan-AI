import { TARGETS, type Target, type Build } from '../../demoSeed';

export type { Build };
export type SkillAction = { type: 'PICK_SKILL'; suffix: string } | { type: 'CYCLE_TARGET' };

export function emptyBuild(target: Target = 0): Build {
  return { target, selected: [], matched: false, broken: false };
}

/** The first move sets a route. Breaking a chain always releases its reversible reward. */
export function link(build: Build, action: SkillAction): Build {
  if (action.type === 'CYCLE_TARGET') return emptyBuild(((build.target + 1) % TARGETS.length) as Target);
  const { selected, target } = build;
  const { steps } = TARGETS[target];
  const index = selected.findIndex(s => s === action.suffix);
  if (index !== -1) {
    return { ...emptyBuild(target), selected: selected.slice(0, index) };
  }
  if (action.suffix === steps[selected.length]) {
    const next = steps.slice(0, selected.length + 1);
    return { target, selected: next, matched: next.length === steps.length, broken: false };
  }
  if (action.suffix === 'rest') return { ...emptyBuild(target), broken: true };

  const route = TARGETS.findIndex(t => t.steps[0] === action.suffix);
  if (route < 0) return build;
  return { ...emptyBuild(route as Target), selected: [TARGETS[route].steps[0]] };
}
