import React, { useEffect, useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { CommandCore } from '../../CommandCore';
import { LaunchCta } from '../../MarketingChrome';
import { POSITIONING } from '../../marketingConfig';
import { useMagnetic } from '../../WelcomeHeroParts';

const HERO_OUTCOMES = [
  { idx: '01', label: 'Private locally', detail: 'Stays on your device' },
  { idx: '02', label: 'Zero lock-in', detail: 'Bring your own AI key' },
  { idx: '03', label: 'Encrypted sync', detail: 'Optional encrypted sync' },
  { idx: '04', label: 'Free forever', detail: 'Free & open source' },
] as const;

export interface HeroHangarProps {
  onLaunch: () => void;
}

/**
 * Deck 0 — Launch Deck Hero Hangar.
 * Desktop (1440px): open sculptural layout over StageCanvas with D0 Saira Condensed 700
 * (>= 10x scale ratio vs 11px JetBrains Mono label), attached telemetry datum, and -12° slash horizon.
 * Mobile (390px): dedicated top vxCore bay (svh-bounded, zero 2.39:1 letterbox) + lower-third
 * solid ceramic/obsidian armor plate keeping H1 and primary CTA visible above the fold.
 */
export const HeroHangar: React.FC<HeroHangarProps> = ({ onLaunch }) => {
  const magneticRef = useMagnetic<HTMLButtonElement>(6);
  const launchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = launchWrapRef.current;
    if (!wrap) return;
    const btn = wrap.querySelector<HTMLElement>('[data-testid="welcome-launch"]');
    if (!btn) return;

    let cancelled = false;
    let cleanup: (() => void) | undefined;

    void import('../fx/welcome-fx')
      .then((mod) => {
        if (cancelled) return;
        cleanup = mod.attachHoldCharge(btn, onLaunch);
      })
      .catch(() => {
        /* Click launch remains active without lazy hold-charge enhancement */
      });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [onLaunch]);

  const [beforeHighlight, afterHighlight] = POSITIONING.oneLiner.split('heads-up');

  return (
    <section aria-labelledby="hero-title" className="wx-hero-deck">
      <div data-wx-ghost-numeral="true" aria-hidden="true" className="wx-hero-ghost-num">
        00
      </div>

      <div className="wx-hero-grid">
        {/* Left Reading Column (Protected by StageCanvas Contrast Guard) */}
        <div data-wx-contrast="true" className="wx-hero-copy">
          <div className="wx-hero-datum-row">
            <span data-testid="hero-anchor-slab" className="wx-hero-badge">
              FREE · NO ACCOUNT
            </span>
            <span className="wx-hero-sortie">
              <span aria-hidden="true" className="wx-hero-sortie-tick" />
              <span>SORTIE 00 · HANGAR DECK</span>
            </span>
          </div>

          <h1 id="hero-title" className="wx-hero-h1">
            {beforeHighlight}
            <span className="wx-hero-accent">heads-up{afterHighlight}</span>
          </h1>

          <p className="wx-hero-sub">{POSITIONING.sub}</p>

          <div ref={launchWrapRef} className="wx-hero-actions">
            <LaunchCta
              onLaunch={onLaunch}
              label="LAUNCH VOSSAN"
              size="lg"
              focalSweep
              testId="welcome-launch"
              magneticRef={magneticRef}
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

        {/* Right Hangar Bay: Transparent Anchor for Sculpted vxCore + SVG HUD */}
        <div data-command-core="true" className="wx-hero-core-slot">
          <CommandCore poweredOn />
        </div>
      </div>

      {/* -12° Slash Horizon separating Deck 0 Launch Bay from Deck 1 Ops Room */}
      <div aria-hidden="true" className="wx-slash-horizon">
        <div className="wx-slash-horizon-line" />
      </div>
    </section>
  );
};

export default HeroHangar;
