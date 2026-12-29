import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { ArrowDown } from 'lucide-react';
import { CommandCore } from '../../CommandCore';
import { LaunchCta } from '../../MarketingChrome';
import { DEFAULT_DEMO_CTA, DEFAULT_DEMO_CTA_MOBILE } from '../demoSeed';
import { getHeroBoardSnapshot, subscribeHeroBoard } from '../heroSessionState';
import { requestStageActivation } from '../stageBridge';

const HERO_OUTCOMES: ReadonlyArray<readonly [string, string, string]> = [
  ['01', 'Private locally', 'Stays on your device'],
  ['02', 'Zero lock-in', 'Bring your own AI key'],
  ['03', 'Encrypted sync', 'Optional encrypted sync'],
  ['04', 'Free forever', 'Free & open source'],
];

export interface HeroHangarProps {
  onLaunch: () => void;
}

export const HeroHangar: React.FC<HeroHangarProps> = ({ onLaunch }) => {
  const launchWrapRef = useRef<HTMLDivElement>(null);
  const snap = useSyncExternalStore(subscribeHeroBoard, getHeroBoardSnapshot, getHeroBoardSnapshot);

  useEffect(() => {
    const wrap = launchWrapRef.current;
    if (!wrap) return;
    let cancelled = false;
    let armed = false;
    let cleanup: (() => void) | undefined;

    const arm = () => {
      if (armed) return;
      armed = true;
      requestStageActivation();
      const btn = wrap.querySelector<HTMLElement>('[data-testid="welcome-launch"]');
      if (!btn) return;
      void import('../fx/welcome-fx')
        .then((mod) => {
          if (cancelled) return;
          cleanup = mod.attachHoldCharge(btn, onLaunch);
        })
        .catch(() => {
          /* Native click launch remains active without lazy hold-charge enhancement */
        });
    };

    wrap.addEventListener('pointerdown', arm, { once: true, passive: true });
    wrap.addEventListener('keydown', arm, { once: true });

    return () => {
      cancelled = true;
      wrap.removeEventListener('pointerdown', arm);
      wrap.removeEventListener('keydown', arm);
      cleanup?.();
    };
  }, [onLaunch]);

  const demoCtaLabel = snap.keptLabel ?? DEFAULT_DEMO_CTA;
  const demoCtaMobile = snap.keptLabel ?? DEFAULT_DEMO_CTA_MOBILE;

  return (
    <section aria-labelledby="hero-title" className="wx-hero">
      <div className="wx-hero-inner">
        <header data-testid="hero-anchor-slab" className="wx-hero-header">
          <h1 id="hero-title" className="wx-hero-h1">
            VOSSAN AI
          </h1>
          <p className="wx-hero-kicker">Personal growth OS</p>
        </header>

        <ul data-testid="hero-outcomes-row" className="wx-hero-outcomes" aria-label="Core benefits">
          {HERO_OUTCOMES.map(([idx, label, detail]) => (
            <li key={idx} className="wx-hero-outcome">
              <span className="wx-hero-outcome-idx">{idx}</span>
              <span className="wx-hero-outcome-label">{label}</span>
              <span className="wx-hero-outcome-detail">{detail}</span>
            </li>
          ))}
        </ul>

        <a href="#modules" className="wx-hero-modules-link">
          <span className="wx-hero-label-full">Explore 8 workspace modules</span>
          <span className="wx-hero-label-short">8 modules</span>
        </a>

        <div data-command-core="true" className="wx-hero-board-slot">
          <CommandCore poweredOn />
        </div>

        <div ref={launchWrapRef} className="wx-hero-actions">
          <LaunchCta
            onLaunch={onLaunch}
            label="LAUNCH VOSSAN"
            size="lg"
            focalSweep
            testId="welcome-launch"
            className="wx-hero-launch-btn"
          />
          <a href="#demo" data-testid="hero-try-live" className="wx-hero-secondary">
            <span className="wx-hero-label-full">{demoCtaLabel}</span>
            <span className="wx-hero-label-short">{demoCtaMobile}</span>
            <ArrowDown className="wx-hero-secondary-icon" aria-hidden="true" />
          </a>
        </div>

        <p className="wx-hero-note">Demo only. A new workspace is empty.</p>
      </div>
    </section>
  );
};

export default HeroHangar;
