import React, { useEffect, useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { CommandCore } from '../../CommandCore';
import { LaunchCta } from '../../MarketingChrome';
import { POSITIONING } from '../../marketingConfig';
import { requestStageActivation } from '../stageBridge';

const HERO_OUTCOMES = [
  { idx: '01', label: 'Private locally', detail: 'Stays on your device' },
  { idx: '02', label: 'Zero lock-in', detail: 'Bring your own AI key' },
  { idx: '03', label: 'Encrypted sync', detail: 'Optional encrypted sync' },
  { idx: '04', label: 'Free forever', detail: 'Free & open source' },
] as const;

export interface HeroHangarProps {
  onLaunch: () => void;
}

export const HeroHangar: React.FC<HeroHangarProps> = ({ onLaunch }) => {
  const launchWrapRef = useRef<HTMLDivElement>(null);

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

  const [beforeHighlight, afterHighlight] = POSITIONING.oneLiner.split('heads-up');

  return (
    <section aria-labelledby="hero-title" className="wx-hero-deck">
      <div className="wx-hero-grid">
        <div data-wx-contrast="true" className="wx-hero-copy">
          <div className="wx-hero-datum-row">
            <span data-testid="hero-anchor-slab" className="wx-hero-badge">
              FREE · NO ACCOUNT
            </span>
            <span className="wx-hero-os-tag">
              <span aria-hidden="true" className="wx-hero-os-pip" />
              GAMIFIED PERSONAL OS
            </span>
          </div>

          <h1 id="hero-title" className="wx-hero-h1">
            {beforeHighlight}
            <span className="wx-hero-accent">
              <span className="wx-hero-nowrap">heads-up</span>
              {afterHighlight}
            </span>
          </h1>

          <p className="wx-hero-sub">
            <span className="wx-hero-sub-full">
              Vossan AI is a free, local-first personal OS for learning, focus, habits, and leveling up — stays on your device unless you opt into Cloud Sync or BYOK AI.
            </span>
            <span className="wx-hero-sub-short">Free, local-first OS for learning, focus, habits &amp; growth.</span>
          </p>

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
              <span>TRY IT LIVE</span>
              <ArrowDown className="wx-hero-secondary-icon" aria-hidden="true" />
            </a>
          </div>

          <ul data-testid="hero-outcomes-row" className="wx-hero-outcomes" aria-label="Core benefits">
            {HERO_OUTCOMES.map((item) => (
              <li key={item.label} className="wx-hero-outcome">
                <div className="wx-hero-outcome-head">
                  <span aria-hidden="true" className="wx-hero-outcome-bar" />
                  <span className="wx-hero-outcome-idx">{item.idx}</span>
                  <span className="wx-hero-outcome-label">{item.label}</span>
                </div>
                <span className="wx-hero-outcome-detail">{item.detail}</span>
              </li>
            ))}
          </ul>
        </div>

        <div data-command-core="true" className="wx-hero-core-slot">
          <CommandCore poweredOn />
        </div>
      </div>

      <div aria-hidden="true" className="wx-slash-horizon">
        <div className="wx-slash-horizon-line" />
      </div>
    </section>
  );
};

export default HeroHangar;
