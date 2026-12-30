import React, { useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { CommandCore } from '../../CommandCore';
import { LaunchCta } from '../../MarketingChrome';
import { useStageView } from '../stageBridge';

export interface HeroHangarProps {
  onLaunch: () => void;
}

export const HeroHangar: React.FC<HeroHangarProps> = ({ onLaunch }) => {
  const stage = useRef<HTMLElement>(null);
  useStageView('heroTrack', stage);

  return (
    <>
      <section aria-labelledby="hero-title" className="wx-hero" ref={stage}>
        <header data-testid="hero-anchor-slab" className="wx-title">
          <p>Personal growth OS</p>
          <h1 id="hero-title">VOSSAN <em>AI</em></h1>
        </header>
        <CommandCore />
        <div className="wx-actions">
          <LaunchCta
            onLaunch={onLaunch}
            label="Launch Vossan"
            size="lg"
            focalSweep
            testId="welcome-launch"
            className="wx-start"
          />
          <a href="#demo" data-testid="hero-try-live">Play demo <ArrowDown size={17} aria-hidden /></a>
          <p>Demo XP stays here. Your local workspace starts empty.</p>
        </div>
      </section>
      <aside data-testid="hero-outcomes-row" className="wx-traits" aria-label="Workspace benefits">
        <span>Local by default</span>
        <span>Bring your own AI key</span>
        <span>Optional encrypted sync</span>
        <span>Free &amp; open source</span>
        <a href="#modules">Explore modules ↓</a>
      </aside>
    </>
  );
};

export default HeroHangar;
