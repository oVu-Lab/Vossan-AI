import React, { useSyncExternalStore } from 'react';
import { ArrowDownRight } from 'lucide-react';
import { CommandCore } from '../../CommandCore';
import { LaunchCta } from '../../MarketingChrome';
import { TARGETS } from '../demoSeed';
import { getHeroBoardSnapshot, subscribeHeroBoard, resumeRoute } from '../heroSessionState';

export interface HeroHangarProps { onLaunch: () => void }

export const HeroHangar: React.FC<HeroHangarProps> = ({ onLaunch }) => {
  const build = useSyncExternalStore(subscribeHeroBoard, getHeroBoardSnapshot, getHeroBoardSnapshot);
  const route = TARGETS[build.target];
  return (
    <section aria-labelledby="hero-title" className="wx-hero" data-charge={build.selected.length}>
      <header className="wx-title" data-testid="hero-anchor-slab">
        <div>
          <p className="wx-label">Personal growth OS <span className="wx-version">V8.5</span></p>
          <h1 id="hero-title">Break limits<span>.</span></h1>
        </div>
        <output className="wx-xp" data-testid="armor-vault-readout" aria-label="Demo progress">
          <small>Demo profile</small>
          <strong>Lv {build.level}</strong>
          <span key={build.xp}>{build.xp} XP</span>
          <svg viewBox="0 0 240 10" width="240" height="10" preserveAspectRatio="none" aria-hidden>
            <path d="M0 5H240" stroke="var(--wx-seam)" strokeWidth="10" />
            <path d="M0 5H240" pathLength="100" stroke="currentColor" strokeWidth="10" strokeDasharray={build.xpPct+' 100'} />
            <path d="M0 5H240" stroke="var(--wx-canvas)" strokeDasharray="2 10" strokeWidth="10" />
          </svg>
        </output>
      </header>
      <CommandCore />
      <div className="wx-actions">
        <LaunchCta onLaunch={onLaunch} label="Launch Vossan" size="lg" focalSweep testId="welcome-launch" className="wx-start" />
        <a href="#demo" data-testid="hero-try-live" data-linked={build.matched} onClick={e => {
          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) resumeRoute();
        }}>
          {build.matched ? 'Run ' + route.label : 'Play demo'} <ArrowDownRight size={18} aria-hidden />
        </a>
      </div>
      <div className="wx-caption">
        <ul data-testid="hero-outcomes-row" className="wx-benefits" aria-label="Product features">
          <li>Local-first</li><li>Free &amp; open source</li><li>BYOK AI</li><li>Optional E2EE</li>
        </ul>
        <span>Demo XP stays here. Your local workspace starts empty.</span>
        <a href="#modules">Modules <ArrowDownRight size={15} aria-hidden /></a>
      </div>
    </section>
  );
};
export default HeroHangar;
