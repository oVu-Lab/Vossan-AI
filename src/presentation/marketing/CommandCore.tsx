import React, { useSyncExternalStore } from 'react';
import { ChevronRight, Crosshair, Flag, Flame, RotateCcw, Zap } from 'lucide-react';
import { HERO_CHIP_SEEDS, TARGETS, type Skill } from './welcome/demoSeed';
import { cycleTarget, getHeroBoardSnapshot, pickSkill, subscribeHeroBoard } from './welcome/heroSessionState';
import { armPulse, pulse } from './welcome/pulse';

const glyphs = { focus: Crosshair, habits: Flame, rest: Zap, level: Flag };
const nameOf = (id: Skill) => HERO_CHIP_SEEDS.find(chip => chip.suffix === id)!.label;

function activate(e: React.MouseEvent<HTMLButtonElement>, skill?: Skill) {
  armPulse(e.nativeEvent);
  const source = e.currentTarget;
  const onResult = (tier: 1 | 2 | 3 | 4, blocked: boolean) => {
    if (source.isConnected) pulse(tier, source, blocked);
  };
  if (skill) pickSkill(skill, onResult);
  else cycleTarget(onResult);
}

export const CommandCore: React.FC = () => {
  const state = useSyncExternalStore(subscribeHeroBoard, getHeroBoardSnapshot, getHeroBoardSnapshot);
  const route = TARGETS[state.target];
  const count = state.selected.length;
  const next = route.steps[count];
  const reroute = state.matched ? 'Switch route and remove 65 XP' : 'Switch route and clear chain';
  const delta = state.source === 'hero' ? state.delta : 0;
  const hint = state.matched
    ? state.levelUp ? 'LV ' + state.level + ' UNLOCKED' : route.label + (delta > 0 ? ' +' + delta + ' XP' : ' linked')
    : state.broken ? 'Chain broke. Pick a lead.'
    : count === 0 ? 'Choose your lead skill'
    : count === 1 ? nameOf(next) + ' next for ' + route.label
    : 'Fire Surge for +65 XP';

  return (
    <div data-command-core="true" data-testid="welcome-command-core"
      className="wx-engine" data-steps={count} data-match={state.matched} data-breakthrough={state.firstMatch || state.levelUp}>
      <div className="wx-chain" aria-live="polite" aria-atomic="true">
        <span className="wx-sequence">
          {route.steps.map((id, i) => (
            <React.Fragment key={id}>
              {i > 0 && <ChevronRight size={16} aria-hidden />}
              <span data-active={i < count} data-next={next === id}>{nameOf(id)}</span>
            </React.Fragment>
          ))}
        </span>
        <strong className="wx-hint" key={state.revision}>{hint}</strong>
        {state.matched && <small className="wx-rewind">Surge to unlink (−65 XP)</small>}
        <output className="wx-xp" data-testid="armor-vault-readout">
          Lv {state.level} <b>/</b> <span key={state.xp}>{state.xp} XP</span>
        </output>
        <button type="button" className="wx-reroute" data-testid="armor-vault-trigger" aria-label={reroute}
          title={reroute} onClick={e => activate(e)}>
          <RotateCcw size={18} aria-hidden />
        </button>
      </div>
      <div className="wx-keys" role="group" aria-label="Build a chain. Pick an active skill to rewind.">
        {HERO_CHIP_SEEDS.map((skill, i) => {
          const Icon = glyphs[skill.suffix];
          const active = state.selected.includes(skill.suffix);
          return (
            <button type="button" key={skill.suffix} data-next={next === skill.suffix} aria-pressed={active}
              disabled={state.matched && skill.suffix !== 'rest'}
              aria-label={state.matched && skill.suffix === 'rest' ? 'Surge, unlink and remove 65 XP' : undefined}
              data-testid={`core-satellite-${skill.suffix}`} onClick={e => activate(e, skill.suffix)}>
              <span data-testid={`core-switch-led-${skill.suffix}`} className="wx-glyph">
                <Icon size={26} strokeWidth={2} aria-hidden />
              </span>
              <span className="wx-key-name">{skill.label}</span>
              <span className="wx-index" aria-hidden>0{i + 1}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default CommandCore;
