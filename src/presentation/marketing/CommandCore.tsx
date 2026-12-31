import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronRight, RotateCcw } from 'lucide-react';
import { HERO_CHIP_SEEDS, TARGETS, type Skill } from './welcome/demoSeed';
import { cycleTarget, getHeroBoardSnapshot, pickSkill, subscribeHeroBoard, demoUnavailable, subscribeAvailability } from './welcome/heroSessionState';
import { armPulse, pulse } from './welcome/pulse';
import { setStageSceneState, useStageView } from './welcome/stageBridge';

const roles = ['Set a target', 'Deep work', 'Daily wins', 'Finish chain'];
const readings = ['Target', 'Focus', 'Streak', 'Surge'];
const nameOf = (id: Skill) => HERO_CHIP_SEEDS.find(chip => chip.suffix === id)!.label;
const symbols = [
  'M-37 45V-47H44L31 -22L44 2H-17V-13H20L15 -22L20 -31H-21V45Z',
  'M-48 -15V-47H-15V-33H-33V-15ZM15 -47H48V-15H33V-33H15ZM48 15V47H15V33H33V15ZM-15 47H-48V15H-33V33H-15ZM0 -18L18 0L0 18L-18 0Z',
  'M-44 21L-8 -40H8L-28 21ZM-28 42L20 -40H36L-12 42ZM0 42L36 -18H52L16 42Z',
  'M4 -52H40L4 -7H37L-29 56L-8 10H-39Z',
];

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
  const offline = useSyncExternalStore(subscribeAvailability, demoUnavailable, demoUnavailable);
  const field = useRef<HTMLDivElement>(null);
  useStageView('heroTrack', field);
  const [preview, setPreview] = useState<Skill | null>(null);
  const route = TARGETS[state.target];
  const count = state.selected.length;
  const next = route.steps[count];
  const focus = state.matched ? 'rest' : preview ?? next;
  const index = HERO_CHIP_SEEDS.findIndex(chip => chip.suffix === focus);
  useEffect(() => { setStageSceneState({ cursor: index }); }, [index]);
  const reroute = state.matched ? 'Switch route and remove 65 XP' : 'Switch route and clear chain';
  const delta = state.source === 'hero' ? state.delta : 0;
  const hint = offline ? 'Demo offline. Reload to retry.' : state.matched
    ? state.levelUp ? 'LV ' + state.level + ' UNLOCKED' : route.label + (delta > 0 ? ' +' + delta + ' XP' : ' linked')
    : state.broken ? 'Chain broke. Pick a lead.'
    : count === 0 ? 'Choose your lead skill'
    : count === 1 ? nameOf(next) + ' next for ' + route.label
    : 'Fire Surge for +65 XP';

  return (
    <div data-command-core="true" data-testid="welcome-command-core"
      className="wx-engine" data-steps={count} data-match={state.matched} data-breakthrough={state.firstMatch || state.levelUp}>
      <div ref={field} className="wx-field" data-cursor={index}>
        <div className="wx-map-index" aria-hidden="true">0{index + 1}</div>
        <div className="wx-feed" aria-hidden="true">
          <span>SYS.0{index + 1} / {count === 3 ? 'MAX' : '0' + count}</span>
          <b>{state.matched ? route.label + ' locked' : readings[index]}</b>
        </div>
        <div className="wx-crosses" aria-hidden="true" />
        <svg className="wx-links" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden>
          {HERO_CHIP_SEEDS.map(({suffix}, i) => {
            const y = 50 + 100 * i;
            return <path key={suffix} data-lit={state.selected.includes(suffix)} data-focus={i === index}
              vectorEffect="non-scaling-stroke" d={`M360 ${y}H${388 + 14 * i}L${505 + i*13} 200H680`} />;
          })}
          <path className="wx-return" vectorEffect="non-scaling-stroke" d="M680 200L776 102H869L918 53V0" />
          <path className="wx-carrier" vectorEffect="non-scaling-stroke" pathLength="100" d="M680 200L776 102H869L918 53V0" />
          <path className="wx-climb" vectorEffect="non-scaling-stroke" d="M402 400L481 346H540L606 288H652L680 200" />
          <path className="wx-probe" vectorEffect="non-scaling-stroke" d={`M680 200L${770+13*index} ${280+index*16}H919`} />
        </svg>
        <div className="wx-node" aria-hidden="true">
          <svg viewBox="-60 -60 120 120">
            <path key={index} className="wx-sight" d="M-49 -26V-46H-27M27 -46H49V-26M49 26V46H27M-27 46H-49V26" />
            <path className="wx-pin" d="M0 -6V-88H4V-6M-6 0H6V4H-6ZM-10 13H10L0 20Z" />
            <path className="wx-flag" d="M0 -105H53L43 -89L53 -73H0Z" />
            <path className="wx-emblem" transform="translate(23 -89) scale(.23)" d={symbols[index]} />
          </svg>
        </div>
        <div className="wx-keys" role="group" aria-label="Chain skills in order. Pick an active skill to rewind."
          onKeyDown={e => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            const keys = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
            const i = keys.indexOf(e.target as HTMLButtonElement);
            keys[(i + (e.key === 'ArrowUp' ? -1 : 1) + keys.length) % keys.length]?.focus();
          }}
          onPointerLeave={() => setPreview(null)} onBlur={() => setPreview(null)}>
          {HERO_CHIP_SEEDS.map((skill, i) => {
            const active = state.selected.includes(skill.suffix);
            return (
              <button type="button" key={skill.suffix} data-focus={index === i} data-next={next === skill.suffix}
                aria-pressed={active} disabled={state.matched && skill.suffix !== 'rest'}
                aria-label={state.matched && skill.suffix === 'rest' ? 'Surge, unlink and remove 65 XP' : undefined}
                data-testid={`core-satellite-${skill.suffix}`}
                onPointerEnter={e => { if (e.pointerType === 'mouse') setPreview(skill.suffix); }}
                onFocus={() => setPreview(skill.suffix)}
                onClick={e => { setPreview(null); activate(e, skill.suffix); }}>
                <span className="wx-index" aria-hidden>0{i + 1}</span>
                <svg viewBox="-64 -64 128 128" className="wx-badge" aria-hidden>
                  <path d={symbols[i]} fill="currentColor" />
                </svg>
                <span className="wx-key-copy">
                  <span className="wx-key-name">{skill.label}</span>
                  <span className="wx-role">{state.matched && skill.suffix === 'rest' ? 'Unlink −65' : roles[i]}</span>
                </span>
                <span className="wx-notch" aria-hidden />
                <i data-testid={`core-switch-led-${skill.suffix}`} aria-hidden />
              </button>
            );
          })}
        </div>
        <div className="wx-tally" aria-hidden="true">
          <b>Chain</b>
          {route.steps.map((s,i) => <i key={s} data-lit={i < count}/>)}
          <span>{count} / 3</span>
        </div>
      </div>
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
        <button type="button" className="wx-reroute" data-testid="armor-vault-trigger" aria-label={reroute}
          title={reroute} onClick={e => { setPreview(null); activate(e); }}>
          <RotateCcw size={18} aria-hidden />
        </button>
      </div>
    </div>
  );
};
export default CommandCore;
