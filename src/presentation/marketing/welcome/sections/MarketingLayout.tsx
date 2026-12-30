import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Menu, Moon, Sun, Volume2, VolumeX, Zap } from 'lucide-react';
import { LegalFooter } from '../../../components/LegalFooter';
import { MeridianMark } from '../../../design-system/BrandMark';
import { MARKETING_NAV, type WxVfxTier } from '../../MarketingChrome';
import { FEATURE_MODULES } from '../../featuresData';
import { GITHUB_URL, LEGAL_DISCLAIMERS, LICENSE_NAME } from '../../marketingConfig';
import { armPulse, getSound, pulse, subscribeSound, toggleSound } from '../pulse';

const VFX_KEY = 'vossan_wx_vfx_tier';
const TIERS = ['lite', 'standard', 'overdrive'] as const;
const iconButton = 'inline-flex items-center justify-center h-11 w-11 cursor-pointer';
const links = [...MARKETING_NAV, { to: '/contact', label: 'Contact' }, { to: '/legal', label: 'Policies' }];

function Header({ onLaunch }: { onLaunch: () => void }) {
  const sound = useSyncExternalStore(subscribeSound, getSound, () => false);
  const [dark, setDark] = useState(true);
  const [tier, setTier] = useState<WxVfxTier>('standard');

  useEffect(() => {
    const html = document.documentElement;
    const sync = () => setDark(html.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    try {
      const value = localStorage.getItem(VFX_KEY);
      if (value === 'lite' || value === 'overdrive') setTier(value);
    } catch { /* storage is optional */ }
    return () => observer.disconnect();
  }, []);

  const feedback = (e: React.MouseEvent<HTMLButtonElement>) => {
    armPulse(e.nativeEvent);
    pulse(1, e.currentTarget);
  };
  const effects = TIERS.map((value) => (
    <button key={value} role="radio" aria-checked={tier === value} className="block w-full capitalize"
      onClick={(e) => {
        setTier(value);
        document.documentElement.dataset.wxVfx = value;
        try { localStorage.setItem(VFX_KEY, value); } catch { /* retain for this visit */ }
        feedback(e);
        document.getElementById('wx-vfx-menu')?.hidePopover?.();
      }}>{value}</button>
  ));
  const soundLabel = sound ? 'Mute sound effects' : 'Enable sound effects';
  const soundIcon = sound ? <Volume2 size={18} /> : <VolumeX size={18} />;
  const soundAction = (e: React.MouseEvent) => toggleSound(e.nativeEvent);

  return (
    <header className="obs-header sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
        <Link to="/welcome" aria-label="Vossan home" className="inline-flex items-center gap-2 min-h-[44px] min-w-[44px] font-bold tracking-[0.14em] text-sm">
          <MeridianMark className="w-6 h-6" />VOSSAN
        </Link>
        <nav aria-label="Primary" className="hidden md:flex items-center gap-2">
          {MARKETING_NAV.map(item => <Link key={item.to} to={item.to}
            className="inline-flex items-center min-h-[44px] px-3 text-sm">{item.label}</Link>)}
        </nav>
        <div className="flex items-center">
          <button className={iconButton} data-testid="marketing-theme-toggle" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={e => {
              const next = document.documentElement.classList.toggle('dark');
              document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next ? '#090909' : '#faf9f6');
              feedback(e);
            }}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          <button className={iconButton} data-testid="marketing-sound-toggle" aria-label={soundLabel} aria-pressed={sound} onClick={soundAction}>
            <span data-testid="hero-sound-cue">{soundIcon}</span>
          </button>
          <button className="hidden sm:inline-flex items-center justify-center h-11 w-11" data-testid="marketing-vfx-toggle"
            popoverTarget="wx-vfx-menu" aria-label={`Visual effects tier: ${tier}`}><Zap size={18} /></button>
          <div id="wx-vfx-menu" popover="auto" role="radiogroup" aria-label="Visual effects tier" className="wx-menu">{effects}</div>
          <button onClick={onLaunch} className="wx-launch-link inline-flex items-center px-2 h-11 font-bold text-sm" data-testid="marketing-header-launch">Launch</button>
          <button className="md:hidden inline-flex items-center justify-center h-11 w-11" aria-label="Open menu" popoverTarget="wx-nav"><Menu size={20} /></button>
        </div>
      </div>
      <div id="wx-nav" popover="auto" className="wx-menu">
        <nav aria-label="Mobile primary">
          {links.map(item => <Link key={item.to} to={item.to} onClick={() => document.getElementById('wx-nav')?.hidePopover?.()}
            className="flex items-center px-3">{item.label}</Link>)}
        </nav>
        <button data-testid="marketing-sound-toggle-drawer" onClick={soundAction} aria-pressed={sound} className="flex items-center gap-2 px-3">{soundIcon}{soundLabel}</button>
        <div data-testid="marketing-vfx-toggle-drawer" role="radiogroup" aria-label="Visual effects tier">{effects}</div>
      </div>
    </header>
  );
}

/** The shared marketing shell injects decorative inline styles, so this route owns its composition. */
export function MarketingLayout({ children, backdrop, onLaunch, staticMode }: {
  children: React.ReactNode; backdrop: React.ReactNode; onLaunch: () => void; staticMode: boolean;
}) {
  return (
    <div className="obs-page wx-root relative min-h-screen" data-static={staticMode || undefined}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70]">Skip to content</a>
      {backdrop}
      <Header onLaunch={onLaunch} />
      <main id="main-content" className="relative z-10 w-full">{children}</main>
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
