import { HERO_CHIP_SEEDS, TARGETS, type Skill, type Target } from '../../demoSeed';

export type SkillAction = { type: 'PICK_SKILL'; suffix: string } | { type: 'CYCLE_TARGET' };
export interface Build {
  target: Target;
  selected: readonly Skill[];
  drive: number;
  calm: number;
  matched: boolean;
}

export function emptyBuild(target: Target = 0): Build {
  return { target, selected: [], drive: 0, calm: 0, matched: false };
}

export function link(build: Build, action: SkillAction): Build {
  if (action.type === 'CYCLE_TARGET') return emptyBuild(((build.target + 1) % TARGETS.length) as Target);
  const skill = HERO_CHIP_SEEDS.find(s => s.suffix === action.suffix);
  if (!skill) return build;
  const { selected: current, target } = build;
  const selected = current.includes(skill.suffix)
    ? current.filter(s => s !== skill.suffix)
    : [...current.slice(-1), skill.suffix];
  let drive = 0;
  let calm = 0;
  for (const s of HERO_CHIP_SEEDS) {
    if (!selected.includes(s.suffix)) continue;
    drive += s.drive;
    calm += s.calm;
  }
  const goal = TARGETS[target];
  return { target, selected, drive, calm, matched: selected.length === 2 && drive === goal.drive && calm === goal.calm };
}
