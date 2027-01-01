import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Menu, Moon, Sun, Volume2, VolumeX, Zap } from 'lucide-react';
import { LegalFooter } from '../../../components/LegalFooter';
import { MeridianMark } from '../../../design-system/BrandMark';
import { MARKETING_NAV, type WxVfxTier } from '../../MarketingChrome';
import { FEATURE_MODULES } from '../../featuresData';
import { GITHUB_URL, LEGAL_DISCLAIMERS, LICENSE_NAME } from '../../marketingConfig';
import { armPulse, getSound, pulse, subscribeSound, toggleSound } from '../pulse';
import { HudTrigger } from '../HudTrigger';
import { applyPublicTheme } from '../routeStyles';

export const VFX_KEY = 'vossan_wx_vfx_tier';
export const StaticHud = React.createContext(true);
const TIERS = ['lite', 'standard', 'overdrive'] as const;
const links = [...MARKETING_NAV, { to: '/contact', label: 'Contact' }, { to: '/legal', label: 'Policies' }];

type Controls = { tier: WxVfxTier; onTier: (value: WxVfxTier) => void; onLaunch: () => void };

function Header({ onLaunch, tier, onTier }: Controls) {
  const sound = useSyncExternalStore(subscribeSound, getSound, () => false);
  const [dark, setDark] = useState(true);
  const [open, setOpen] = useState<'wx-nav' | 'wx-vfx-menu' | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    const sync = () => setDark(html.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  function dismiss() {
    setOpen(null);
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open) return;
    const selector = open === 'wx-nav' ? 'a' : '[aria-checked=true]';
    panel.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
    const outside = (e: Event) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); dismiss(); }
    };
    const resize = () => { if (!trigger.current?.getClientRects().length) setOpen(null); };
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  const toggle = (id: Exclude<typeof open, null>) => ({
    'aria-expanded': open === id,
    'aria-controls': id,
    onClick(e: React.MouseEvent<HTMLButtonElement>) {
      feedback(e);
      trigger.current = e.currentTarget;
      setOpen(open === id ? null : id);
    },
  });
  const feedback = (e: React.MouseEvent<HTMLButtonElement>) => {
    armPulse(e.nativeEvent);
    pulse(1, e.currentTarget);
  };
  const effects = (
    <div role="radiogroup" aria-label="Visual effects tier"
      onKeyDown={e => {
        const moves = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1, Home: -TIERS.indexOf(tier), End: 2 - TIERS.indexOf(tier) };
        if (!(e.key in moves)) return;
        e.preventDefault();
        const index = (TIERS.indexOf(tier) + moves[e.key as keyof typeof moves] + 3) % 3;
        onTier(TIERS[index]);
        e.currentTarget.querySelectorAll('button')[index]?.focus();
      }}>
      {TIERS.map(value => (
        <button key={value} role="radio" aria-checked={tier === value} tabIndex={tier === value ? 0 : -1}
          onClick={e => { onTier(value);
            armPulse(e.nativeEvent);
            pulse(1, trigger.current ?? e.currentTarget);
            dismiss(); }}>{value}</button>
      ))}
    </div>
  );
  const soundLabel = sound ? 'Mute sound effects' : 'Enable sound effects';
  const soundIcon = sound ? <Volume2 size={18} /> : <VolumeX size={18} />;
  const soundAction = (e: React.MouseEvent) => toggleSound(e.nativeEvent);
  return (
    <header className="obs-header sticky top-0 z-40">
      <div className="wx-top">
        <Link to="/welcome" aria-label="Vossan home"><MeridianMark className="w-7 h-7" />VOSSAN</Link>
        <nav aria-label="Primary">
          {MARKETING_NAV.map(item => <Link key={item.to} to={item.to}>{item.label}</Link>)}
        </nav>
        <div>
          <button className="wx-switch" data-state={dark ? "dark" : "light"} data-testid="marketing-theme-toggle" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={e => {
              applyPublicTheme(!document.documentElement.classList.contains('dark'));
              feedback(e);
            }}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          <button className="wx-switch" data-testid="marketing-sound-toggle" aria-label={soundLabel} aria-pressed={sound} onClick={soundAction}>
            <span data-testid="hero-sound-cue">{soundIcon}</span>
          </button>
          <button className="wx-switch" data-tier={tier} data-testid="marketing-vfx-toggle" aria-label={`Visual effects tier: ${tier}`} {...toggle('wx-vfx-menu')}><Zap size={18} /><span aria-hidden="true">{tier}</span></button>
          {open === 'wx-vfx-menu' && <div id={open} ref={panel} className="wx-menu"><span className="wx-datum">Visual effects</span>{effects}</div>}
          <HudTrigger onLaunch={e => { feedback(e); onLaunch(); }} className="wx-launch-link" testId="marketing-header-launch" label="Launch" />
          <button className="wx-hamburger" aria-label={open === 'wx-nav' ? 'Close menu' : 'Open menu'} {...toggle('wx-nav')}><Menu size={20} /></button>
        </div>
        {open === 'wx-nav' && (
          <div id={open} ref={panel} className="wx-menu">
            <span className="wx-datum">Navigation</span>
            <nav aria-label="Mobile primary">
              {links.map(item => <Link key={item.to} to={item.to} onClick={dismiss}>{item.label}</Link>)}
            </nav>
            <button data-testid="marketing-sound-toggle-drawer" onClick={soundAction} aria-pressed={sound}>{soundIcon}{soundLabel}</button>
            <div data-testid="marketing-vfx-toggle-drawer"><span className="wx-datum">Visual effects</span>{effects}</div>
          </div>
        )}
      </div>
    </header>
  );
}

/** The shared marketing shell injects decorative inline styles, so this route owns its composition. */
export function MarketingLayout({ children, backdrop, onLaunch, staticMode, tier, onTier }: Controls & {
  children: React.ReactNode; backdrop: React.ReactNode; staticMode: boolean;
}) {
  return (
    <div className="obs-page wx-root relative min-h-screen" data-static={staticMode || undefined} data-wx-vfx={tier}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70]">Skip to content</a>
      {backdrop}
      <Header onLaunch={onLaunch} tier={tier} onTier={onTier} />
      <main id="main-content" className="relative z-10 w-full"><StaticHud.Provider value={staticMode || tier === 'lite'}>{children}</StaticHud.Provider></main>
      <div className="obs-footer relative z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 text-sm">
          <nav aria-label="Feature pages" className="flex flex-wrap items-center">
            {FEATURE_MODULES.map(m => <Link key={m.slug} to={`/features/${m.slug}`} className="inline-flex items-center px-2">{m.name}</Link>)}
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center px-2">GitHub · Open source · {LICENSE_NAME}</a>
          </nav>
          <p data-testid="marketing-disclaimer-footnote" className="text-xs leading-relaxed my-4">
            {LEGAL_DISCLAIMERS.notProvider} {LEGAL_DISCLAIMERS.noAgeDeclaration}
          </p>
          <LegalFooter />
        </div>
      </div>
    </div>
  );
}
