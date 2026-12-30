import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { Crosshair, Flag, Moon, Repeat2, RefreshCw, Waves, Zap } from 'lucide-react';
import { HERO_CHIP_SEEDS, TARGETS } from './welcome/demoSeed';
import { cycleTarget, getHeroBoardSnapshot, pickSkill, subscribeHeroBoard } from './welcome/heroSessionState';
import { armPulse, pulse } from './welcome/pulse';

const glyphs = { focus: Crosshair, habits: Repeat2, rest: Moon, level: Flag };

function Energy({ drive, calm, goal }: { drive: number; calm: number; goal?: typeof TARGETS[number] }) {
  return (
    <span className="wx-energy">
      {(drive > 0 || goal) && <span><Zap size={15} fill="currentColor" aria-hidden />
        {drive}{goal && '/' + goal.drive}<span className="sr-only"> drive</span></span>}
      {(calm > 0 || goal) && <span><Waves size={16} aria-hidden />
        {calm}{goal && '/' + goal.calm}<span className="sr-only"> calm</span></span>}
    </span>
  );
}

export const CommandCore: React.FC = () => {
  const state = useSyncExternalStore(subscribeHeroBoard, getHeroBoardSnapshot, getHeroBoardSnapshot);
  const source = useRef<HTMLButtonElement | null>(null);
  const goal = TARGETS[state.target];
  const full = state.selected.length === 2;
  const diff = state.drive - goal.drive;
  const awarded = state.source === 'hero' && state.delta > 0;

  useEffect(() => subscribeHeroBoard(() => {
    const next = getHeroBoardSnapshot();
    if (next.source === 'hero' && source.current) {
      pulse(next.levelUp ? 4 : next.firstMatch ? 3 : next.selected.length === 2 ? 2 : 1, source.current);
    }
  }), []);

  function activate(e: React.MouseEvent<HTMLButtonElement>, skill?: string) {
    armPulse(e.nativeEvent);
    source.current = e.currentTarget;
    if (skill) pickSkill(skill);
    else cycleTarget();
  }

  return (
    <div data-command-core="true" data-testid="welcome-command-core"
      className="wx-orbit" data-match={state.matched} data-breakthrough={state.firstMatch || state.levelUp}>
      <button type="button" data-testid="armor-vault-trigger" className="wx-dial"
        onClick={e => activate(e)} aria-label={`${goal.label}. ${state.drive} of ${goal.drive} drive, ${state.calm} of ${goal.calm} calm. Switch target and clear skills`}>
        <span>{goal.label} <RefreshCw size={15} aria-hidden /></span>
        <Energy drive={state.drive} calm={state.calm} goal={goal} />
        <span className="wx-cycle">Switch target</span>
      </button>
      {HERO_CHIP_SEEDS.map(skill => {
        const Icon = glyphs[skill.suffix as keyof typeof glyphs];
        const active = state.selected.includes(skill.suffix);
        return (
          <button type="button" key={skill.suffix} className={'wx-skill wx-' + skill.suffix}
            data-testid={`core-satellite-${skill.suffix}`} aria-pressed={active}
            onClick={e => activate(e, skill.suffix)}>
            <span data-testid={`core-switch-led-${skill.suffix}`} className="wx-glyph">
              <Icon size={29} strokeWidth={1.8} aria-hidden />
            </span>
            <span>{skill.label}<Energy drive={skill.drive} calm={skill.calm} /></span>
          </button>
        );
      })}
      <div className="wx-result" aria-live="polite" aria-atomic="true">
        <span className="sr-only">{state.drive} of {goal.drive} drive, {state.calm} of {goal.calm} calm. </span>
        <strong key={state.revision}>
          {state.matched
            ? (state.levelUp && awarded ? 'Level up!' : goal.label + ' linked') + (awarded ? ' +' + state.delta + ' XP' : '')
            : full ? 'Swap a skill for ' + Math.abs(diff) + (diff > 0 ? ' more calm' : ' more drive')
            : state.selected.length ? 'Pick one more skill' : 'Link two skills to match the core'}
        </strong>
        <output data-testid="armor-vault-readout">Lv {state.level} <b>/</b> {state.xp} XP</output>
      </div>
    </div>
  );
};

export default CommandCore;
