import React, { useEffect, useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { HudTrigger } from '../HudTrigger';
import { armPulse, pulse } from '../pulse';
import { welcomeClock } from '../clock';
import { getStageSceneState, setStageSceneState, useStageView } from '../stageBridge';

export interface HeroHangarProps { onLaunch: () => void; staticMode?: boolean }

// A single sloped cut runs through all six hand-drawn glyphs.
export function Wordmark() {
  return <svg aria-hidden="true" viewBox="0 0 852 104" fill="currentColor">
    <g transform="translate(25 2) skewX(-13)">
      <path d="M0 0H43L70 66 99 0H141L91 100H48Z"/>
      <path fill="var(--wx-ignite)" d="M51 0H90L70 45Z"/>
      <path fillRule="evenodd" d="M164 0H249L267 17V81L246 100H157L138 83V23L150 0ZM187 27L177 36V72H220L228 64V27Z"/>
      <path id="wx-s" d="M295 0H399L390 26H316L312 30V36L383 43 397 56V82L378 100H270L279 73H353L358 69V63L288 56 274 43V19Z"/>
      <use href="#wx-s" x="130"/>
      <path d="M527 100L577 0H621L671 100H628L599 34 584 70H608L620 100Z"/>
      <path d="M675 100V0H717L778 55V0H816V100H775L713 45V100Z"/>
    </g>
  </svg>;
}

const reset = { lock:false, strikeAt:-Infinity, charge:0, impulse:0, bearing:0, x:.5, y:.5 };
const clamp = (x:number) => Math.max(0, Math.min(1, x));

function instrument(el: HTMLElement) {
  const reticle = el.querySelector<HTMLElement>('.wx-sight')!;
  const launch = el.querySelector<HTMLElement>('.wx-start')!;
  const velocity = el.querySelector('.wx-rail b')!;
  const load = el.querySelector('.wx-sight span')!;
  const heading = el.querySelector('samp')!;
  let id = -1, start = 0, x = .5, y = .5, ox = x, oy = y, power = 0;
  let speed = 0, frame = 0, last = 0, bearing = -.38, hovering = false, focused = false;
  let fired = -Infinity;
  const tick = () => {
    const now = welcomeClock.now();
    const dt = Math.min(70, now - last);
    last = now;
    const held = id !== -1;
    const locked = hovering || focused;
    const kick = Math.exp((fired - now) / 340);
    power = held ? clamp((now - start) / 950) : power * Math.exp(-dt / 130);
    speed *= Math.exp(-dt / 155);
    const thrust = clamp(.6 * +locked + speed + power + kick);
    velocity.textContent = String(Math.round(24 + thrust * 975)).padStart(3, '0');
    heading.textContent = String(Math.round((bearing * 180 / Math.PI + 360) % 360)).padStart(3, '0') + '°';
    el.style.setProperty('--thrust', thrust.toFixed(3));
    if (held) {
      setStageSceneState({ x, y, bearing, charge:power });
      load.textContent = Math.round(100 * power) + '%';
    }
    if (locked) {
      const a = launch.getBoundingClientRect(), b = el.getBoundingClientRect();
      reticle.style.left = a.left - b.left + a.width / 2 + 'px';
      reticle.style.top = a.top - b.top + a.height / 2 + 'px';
      reticle.style.width = a.width + 26 + 'px';
      reticle.style.height = a.height + 22 + 'px';
    } else {
      reticle.style.left = x * 100 + '%';
      reticle.style.top = y * 100 + '%';
      reticle.style.width = reticle.style.height = 56 + 110 * kick - 26 * power + 'px';
    }
    frame = held || speed + power + kick > .002 ? requestAnimationFrame(tick) : 0;
  };
  const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };
  const sync = () => {
    el.toggleAttribute('data-locked', hovering || focused);
    setStageSceneState({ lock:hovering || focused });
    wake();
  };
  const enter = () => { hovering = true; sync(); };
  const exit = () => { hovering = false; sync(); };
  const focus = () => { focused = true; sync(); };
  const blur = () => { focused = false; sync(); };
  const move = (e:PointerEvent) => {
    if (!e.isPrimary || (id !== -1 && e.pointerId !== id)) return;
    const box = el.getBoundingClientRect();
    const nx = clamp((e.clientX - box.left) / box.width), ny = clamp((e.clientY - box.top) / box.height);
    const dx = (nx - (id === -1 ? x : ox)) * box.width, dy = (ny - (id === -1 ? y : oy)) * box.height;
    speed = Math.min(.65, speed + .002 * Math.hypot((nx-x)*box.width,(ny-y)*box.height));
    if (Math.hypot(dx,dy) > 5) bearing = Math.atan2(dy,dx);
    x = nx; y = ny;
    el.toggleAttribute('data-aim', !(e.target as Element).closest('a,button'));
    wake();
  };
  const down = (e:PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || id !== -1 || (e.target as Element).closest('a,button')) return;
    move(e);
    ox = x; oy = y; bearing = Math.atan2(.5-y,.5-x);
    power = 0; start = welcomeClock.now(); id = e.pointerId;
    el.setPointerCapture(id);
    el.setAttribute('data-held','');
    armPulse(e);
  };
  const cancel = () => {
    id = -1;
    el.removeAttribute('data-held');
    el.removeAttribute('data-aim');
    setStageSceneState({ charge:0 });
    wake();
  };
  const up = (e:PointerEvent) => {
    if (id !== e.pointerId) return;
    move(e);
    cancel();
    const now = welcomeClock.now();
    if (now - getStageSceneState().strikeAt < 430) return;
    fired = now;
    setStageSceneState({ strikeAt:now, x, y, bearing, impulse:power });
    pulse(3, el);
  };
  const lost = () => { if (id !== -1) cancel(); };
  const leave = () => { if (id === -1) el.removeAttribute('data-aim'); };
  const abort = new AbortController();
  const opts = { signal:abort.signal };
  el.addEventListener('pointermove', move, opts);
  el.addEventListener('pointerdown', down, opts);
  el.addEventListener('pointerup', up, opts);
  el.addEventListener('pointercancel', cancel, opts);
  el.addEventListener('lostpointercapture', lost, opts);
  el.addEventListener('pointerleave', leave, opts);
  window.addEventListener('blur', cancel, opts);
  window.addEventListener('resize', wake, opts);
  launch.addEventListener('pointerenter', enter, opts);
  launch.addEventListener('pointerleave', exit, opts);
  launch.addEventListener('focus', focus, opts);
  launch.addEventListener('blur', blur, opts);
  return () => {
    abort.abort();
    cancelAnimationFrame(frame);
    for (const key of ['data-held','data-aim','data-locked']) el.removeAttribute(key);
    el.style.removeProperty('--thrust');
    setStageSceneState(reset);
  };
}

export const HeroHangar: React.FC<HeroHangarProps> = ({ onLaunch, staticMode }) => {
  const hero = useRef<HTMLElement>(null);
  useStageView('heroTrack', hero);
  useEffect(() => {
    if (!staticMode && hero.current) return instrument(hero.current);
  }, [staticMode]);
  return (
    <section ref={hero} aria-labelledby="hero-title" className="wx-hero">
      <div className="wx-instruments" aria-hidden="true">
        <div className="wx-compass"><span>330</span><span>345</span><i/><span>015</span><span>030</span></div>
        <div className="wx-rail">VEL<b>024</b><i/></div>
        <div className="wx-rail wx-az">AZ<samp>338°</samp><i/></div>
        <div className="wx-base"><span>Local · Free · Open</span>
          <span className="wx-hint">Hold &amp; drag to charge</span><span>SYS <em/> ONLINE</span>
        </div>
      </div>
      <header className="wx-title" data-testid="hero-anchor-slab">
        <p className="wx-label">Personal growth OS</p>
        <h1 id="hero-title" aria-label="Vossan"><Wordmark /></h1>
      </header>
      <div className="wx-actions">
        <HudTrigger onLaunch={onLaunch} label="Launch Vossan" focalSweep testId="welcome-launch" className="wx-start" />
        <a className="wx-track" href="#demo" data-testid="hero-try-live">Try live demo <ArrowDown size={17} aria-hidden /></a>
      </div>
      <div aria-hidden="true" className="wx-sight"><span/></div>
    </section>
  );
};
export default HeroHangar;
