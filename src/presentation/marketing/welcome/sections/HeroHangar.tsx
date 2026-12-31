import React, { useRef, useSyncExternalStore } from 'react';
import { ArrowDownRight } from 'lucide-react';
import { CommandCore } from '../../CommandCore';
import { LaunchCta } from '../../MarketingChrome';
import { TARGETS } from '../demoSeed';
import { getHeroBoardSnapshot, subscribeHeroBoard } from '../heroSnapshot';
import { useStageView } from '../stageBridge';

export interface HeroHangarProps { onLaunch: () => void }

export const HeroHangar: React.FC<HeroHangarProps> = ({ onLaunch }) => {
  const stage = useRef<HTMLElement>(null);
  useStageView('heroTrack', stage);
  const build = useSyncExternalStore(subscribeHeroBoard, getHeroBoardSnapshot, getHeroBoardSnapshot);
  const route = TARGETS[build.target].label;
  return (
    <section ref={stage} aria-labelledby="hero-title" className="wx-hero">
      <header className="wx-title" data-testid="hero-anchor-slab">
        <p className="wx-label">Personal growth OS</p>
        <h1 id="hero-title">Break<br />limits<span>.</span></h1>
        <p className="wx-intro">Build a streak. Lock in your focus.<br />Turn real progress into XP.</p>
        <div className="wx-actions">
          <LaunchCta onLaunch={onLaunch} label="Launch Vossan" size="lg" focalSweep
            testId="welcome-launch" className="wx-start" />
          <a href="#demo" data-testid="hero-try-live" data-linked={build.matched}>
            {build.matched ? 'Run ' + route : 'Play demo'} <ArrowDownRight size={18} aria-hidden />
          </a>
        </div>
      </header>
      <CommandCore />
      <div className="wx-caption">
        <ul data-testid="hero-outcomes-row" className="wx-benefits" aria-label="Product features">
          <li>Local-first</li><li>Free &amp; open source</li><li>BYOK AI</li><li>Optional E2EE</li>
        </ul>
        <span>Demo XP stays here. Your local workspace starts empty.</span>
        <a href="#modules">Explore modules <ArrowDownRight size={15} aria-hidden /></a>
      </div>
    </section>
  );
};

export default HeroHangar;
