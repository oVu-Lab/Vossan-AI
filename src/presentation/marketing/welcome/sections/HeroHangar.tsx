import React, { useEffect, useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { LaunchCta } from '../../MarketingChrome';
import { armPulse, pulse } from '../pulse';
import { welcomeClock } from '../clock';
import { getStageSceneState, setStageSceneState, useStageView } from '../stageBridge';

export interface HeroHangarProps { onLaunch: () => void }

export const HeroHangar: React.FC<HeroHangarProps> = ({ onLaunch }) => {
  const hero = useRef<HTMLElement>(null);
  useStageView('heroTrack', hero);
  useEffect(() => () => setStageSceneState({ lock: false, strikeAt: -Infinity }), []);

  // Retain the first tap even when the shader is still loading.
  function cut(e: React.MouseEvent<HTMLElement>) {
    if ((e.target as Element).closest('button,a') || e.button !== 0 || !e.detail ||
      e.currentTarget.closest('[data-static=true]')) return;
    const at = welcomeClock.now();
    if (at - getStageSceneState().strikeAt < 420) return;
    const box = e.currentTarget.getBoundingClientRect();
    setStageSceneState({ strikeAt: at, x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height });
    armPulse(e.nativeEvent);
    pulse(3, e.currentTarget);
  }

  const lock = (active: boolean) => setStageSceneState({ lock: active });
  return (
    <section ref={hero} aria-labelledby="hero-title" className="wx-hero" onClick={cut}>
      <header className="wx-title" data-testid="hero-anchor-slab">
        <p className="wx-label">Personal growth OS <span>Local · Free · Open</span></p>
        <h1 id="hero-title">Break<br />limits<span>.</span></h1>
        <p>Turn daily focus into lasting progress.</p>
      </header>
      <div className="wx-actions">
        <div onPointerEnter={() => lock(true)} onPointerDown={() => lock(true)}
          onPointerLeave={() => lock(false)} onPointerCancel={() => lock(false)}
          onFocus={() => lock(true)} onBlur={() => lock(false)}>
          <LaunchCta onLaunch={() => { lock(false); onLaunch(); }} label="Launch Vossan" size="lg" focalSweep testId="welcome-launch" className="wx-start" />
        </div>
        <a href="#demo" data-testid="hero-try-live">Try live console <ArrowDown size={17} aria-hidden /></a>
      </div>
    </section>
  );
};
export default HeroHangar;
