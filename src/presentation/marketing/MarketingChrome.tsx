import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Github, Menu, Moon, Sun, Volume2, VolumeX, Zap } from 'lucide-react';
import { motion, type Variants } from 'motion/react';
import { LegalFooter } from '../components/LegalFooter';
import { MeridianMark } from '../design-system/BrandMark';
import { useReducedMotionSafe } from '../design-system/motion';
import { Sheet } from '../design-system/Sheet';
import { playInterfaceSound, useSoundSettings } from '../design-system/sound';
import { FEATURE_MODULES } from './featuresData';
import { GITHUB_URL, LEGAL_DISCLAIMERS, LICENSE_NAME } from './marketingConfig';

export type WxVfxTier = 'lite' | 'standard' | 'overdrive';
const VFX_STORAGE_KEY = 'vossan_wx_vfx_tier';
const VFX_OPTIONS: ReadonlyArray<{ id: WxVfxTier; label: string }> = [
  { id: 'lite', label: 'Lite' },
  { id: 'standard', label: 'Standard' },
  { id: 'overdrive', label: 'Overdrive' },
];

function readVfxTier(): WxVfxTier {
  try {
    if (typeof window === 'undefined') return 'standard';
    const v = window.localStorage.getItem(VFX_STORAGE_KEY);
    if (v === 'lite' || v === 'standard' || v === 'overdrive') return v;
  } catch {
    // ignore storage errors
  }
  return 'standard';
}

export const MARKETING_NAV = [
  { to: '/about', label: 'About' },
  { to: '/welcome#modules', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/welcome#faq', label: 'FAQ' },
] as const;

const HERO_EASE = [0.16, 1, 0.3, 1] as const;

/* -------------------------------------------------------------------------- */
/* Launch CTA — Sealed Asymmetric 2-Corner Chamfer Ignition Trigger           */
/* -------------------------------------------------------------------------- */
export const LaunchCta: React.FC<{
  onLaunch?: () => void;
  label?: string;
  mobileLabel?: string;
  size?: 'sm' | 'lg';
  focalSweep?: boolean;
  className?: string;
  testId?: string;
  magneticRef?: React.Ref<HTMLButtonElement>;
}> = ({
  onLaunch,
  label = 'LAUNCH VOSSAN',
  mobileLabel,
  size = 'sm',
  focalSweep = false,
  className = '',
  testId,
  magneticRef,
}) => {
  const outerCls = `group relative inline-flex cursor-pointer select-none ${
    focalSweep ? 'obs-cta obs-cta-focal' : size === 'lg' ? 'obs-cta' : 'obs-cta-header'
  } ${className}`;

  const faceCls = `obs-cta-face obs-stack-tight relative z-10 inline-flex w-full items-center justify-center font-mono uppercase tracking-[0.12em] font-bold whitespace-nowrap ${
    size === 'lg' ? 'min-h-[48px] px-8 text-sm' : 'min-h-[44px] px-3 sm:px-4 text-[11px] sm:text-xs'
  }`;

  const inner = (
    <>
      {focalSweep && (
        <span
          aria-hidden="true"
          data-testid="hero-focal-beam"
          className="obs-focal-beam pointer-events-none"
        />
      )}
      <span className={faceCls}>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1 top-2 bottom-2 w-[3px] bg-[#FF5A1F] shadow-[0_0_8px_rgba(255,90,31,0.65)]"
        />
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0 relative z-10 text-[var(--obs-cryo)]" aria-hidden="true">
          <path d="M2.5 3L9 8L2.5 13V10.4L5.6 8L2.5 5.6V3Z" fill="currentColor" />
          <path d="M8.5 3L15 8L8.5 13V10.4L11.6 8L8.5 5.6V3Z" fill="currentColor" fillOpacity="0.85" />
        </svg>
        {mobileLabel ? (
          <>
            <span className="sm:hidden relative z-10">{mobileLabel}</span>
            <span className="hidden sm:inline relative z-10">{label}</span>
          </>
        ) : (
          <span className="relative z-10">{label}</span>
        )}
      </span>
    </>
  );

  if (onLaunch) {
    return (
      <button ref={magneticRef} type="button" onClick={onLaunch} className={outerCls} data-testid={testId}>
        {inner}
      </button>
    );
  }
  return (
    <Link to="/welcome#launch" className={outerCls} data-testid={testId}>
      {inner}
    </Link>
  );
};

/* -------------------------------------------------------------------------- */
/* Obsidian-Cobalt Header + Theme/SFX Controls + Optical Scroll Rail          */
/* -------------------------------------------------------------------------- */
export const MarketingHeader: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const [vfxTier, setVfxTier] = useState<WxVfxTier>('standard');
  const { soundEnabled, toggleSound } = useSoundSettings();
  const progressRef = useRef<HTMLSpanElement>(null);
  const vfxMenuRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    const initial = readVfxTier();
    setVfxTier(initial);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.wxVfx = initial;
    }
  }, []);

  const handleSelectVfx = (next: WxVfxTier) => {
    setVfxTier(next);
    try {
      window.localStorage.setItem(VFX_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.wxVfx = next;
    }
    playInterfaceSound('toggle');
    vfxMenuRef.current?.hidePopover?.();
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => setIsDark(document.documentElement.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const handleToggleTheme = () => {
    if (typeof document === 'undefined') return;
    const nextDark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', nextDark);
    setIsDark(nextDark);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', nextDark ? '#030407' : '#E9EEF6');
    playInterfaceSound('toggle');
  };

  useEffect(() => {
    if (typeof window === 'undefined' || reducedMotion) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.max(0, Math.min(1, window.scrollY / max));
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [reducedMotion]);

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `relative inline-flex items-center gap-2 min-h-[44px] px-3 font-mono text-xs uppercase tracking-[0.14em] whitespace-nowrap transition-colors after:content-[''] after:absolute after:left-3 after:right-3 after:bottom-0 after:h-[2px] after:bg-[var(--obs-cryo)] after:transition-transform after:duration-150 ${
      isActive
        ? 'text-[var(--obs-ink)] after:scale-x-100'
        : 'text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)] after:scale-x-0 hover:after:scale-x-100'
    }`;

  return (
    <header className="obs-header sticky top-0 z-40 pt-safe border-b border-[var(--obs-hairline)] backdrop-blur-md">
      {/* Top razor specular catchlight hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-0 h-[1px]"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(237, 249, 255, 0.35) 22%, rgba(46, 230, 255, 0.78) 50%, rgba(29, 107, 255, 0.45) 78%, transparent 100%)',
        }}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
        <Link
          to="/welcome"
          aria-label="Vossan home"
          className="group inline-flex items-center justify-center sm:justify-start gap-2 min-h-[44px] min-w-[44px] shrink-0"
        >
          <MeridianMark className="w-6 h-6 transition-transform duration-150 group-hover:scale-105" />
          <span className="hidden min-[400px]:inline font-hud text-sm font-bold tracking-[0.12em] sm:tracking-[0.2em] text-[var(--obs-ink)]">
            VOSSAN
          </span>
        </Link>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-2">
          {MARKETING_NAV.map((item) =>
            item.to.includes('#') ? (
              <Link key={item.to} to={item.to} className={linkCls({ isActive: false })}>
                {item.label}
              </Link>
            ) : (
              <NavLink key={item.to} to={item.to} className={linkCls}>
                {({ isActive }) => (
                  <>
                    {isActive && <span aria-hidden="true" className="h-2 w-2 bg-[#FF5A1F]" />}
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            ),
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="marketing-theme-toggle"
            onClick={handleToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="obs-switch inline-flex h-11 w-11 items-center justify-center cursor-pointer"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[var(--obs-cryo)]" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-[#0F52E8]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            data-testid="marketing-sound-toggle"
            onClick={toggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            className="obs-switch hidden sm:inline-flex h-11 w-11 items-center justify-center cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[var(--obs-accent)]" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4 text-[var(--obs-ink-muted)]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            data-testid="marketing-vfx-toggle"
            popoverTarget="wx-vfx-menu"
            aria-haspopup="menu"
            aria-label={`Visual effects tier: ${vfxTier}`}
            className="obs-switch hidden sm:inline-flex h-11 w-11 items-center justify-center cursor-pointer"
          >
            <Zap className="w-4 h-4 text-[var(--obs-accent)]" aria-hidden="true" />
          </button>

          <div
            ref={vfxMenuRef}
            id="wx-vfx-menu"
            popover="auto"
            role="radiogroup"
            aria-label="Visual effects tier"
            className="obs-vfx-popover"
          >
            {VFX_OPTIONS.map((opt) => {
              const checked = vfxTier === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => handleSelectVfx(opt.id)}
                  className={`flex w-full items-center justify-between min-h-[44px] px-3 font-mono text-xs uppercase tracking-[0.12em] cursor-pointer ${
                    checked ? 'text-[var(--obs-cryo)] font-bold' : 'text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {checked && <span aria-hidden="true">●</span>}
                </button>
              );
            })}
          </div>

          <LaunchCta
            onLaunch={onLaunch}
            label="LAUNCH VOSSAN"
            mobileLabel="LAUNCH"
            testId="marketing-header-launch"
          />

          <button
            type="button"
            className="obs-switch md:hidden h-11 w-11 inline-flex items-center justify-center cursor-pointer"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Cobalt-to-Cryo optical scroll progress rail */}
      <span
        aria-hidden="true"
        className="pointer-events-none block h-[2px] w-full bg-[var(--obs-hairline)] overflow-hidden"
      >
        <span
          ref={progressRef}
          className="block h-full w-full origin-left"
          style={{
            transform: 'scaleX(0)',
            background: 'linear-gradient(90deg, #1D6BFF 0%, #2563EB 60%, #38BDF8 100%)',
            boxShadow: '0 0 8px rgba(46, 230, 255, 0.55)',
          }}
        />
      </span>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Navigation">
        <div className="mb-4 pb-4 border-b border-[var(--obs-hairline)] flex flex-col gap-3">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
            System Controls
          </p>
          <button
            type="button"
            data-testid="marketing-sound-toggle-drawer"
            onClick={toggleSound}
            aria-pressed={soundEnabled}
            className="obs-switch flex items-center justify-between min-h-[44px] px-4 font-mono text-xs uppercase tracking-[0.12em] cursor-pointer"
          >
            <span>Sound Effects</span>
            <span className="inline-flex items-center gap-2 text-[var(--obs-accent)]">
              {soundEnabled ? <Volume2 className="w-4 h-4" aria-hidden="true" /> : <VolumeX className="w-4 h-4" aria-hidden="true" />}
              <span>{soundEnabled ? 'ON' : 'OFF'}</span>
            </span>
          </button>
          <div
            data-testid="marketing-vfx-toggle-drawer"
            role="radiogroup"
            aria-label="Visual effects tier"
            className="grid grid-cols-3 gap-2"
          >
            {VFX_OPTIONS.map((opt) => {
              const checked = vfxTier === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => handleSelectVfx(opt.id)}
                  className={`obs-switch flex items-center justify-center min-h-[44px] px-2 font-mono text-[11px] uppercase tracking-[0.08em] cursor-pointer ${
                    checked ? 'text-[var(--obs-cryo)] font-bold border-[var(--obs-cryo)]' : 'text-[var(--obs-ink-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
        <nav aria-label="Mobile primary" className="obs-stack-tight flex flex-col">
          {[...MARKETING_NAV, { to: '/contact', label: 'Contact' }, { to: '/legal', label: 'Policies' }].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMenuOpen(false)}
              className="obs-switch flex items-center min-h-[48px] px-4 text-sm font-mono uppercase tracking-[0.12em]"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </Sheet>
    </header>
  );
};

/* -------------------------------------------------------------------------- */
/* Default Subtle Backdrop for Secondary Public Routes (/about, /pricing...)  */
/* -------------------------------------------------------------------------- */
export const MarketingBackdrop: React.FC<{ spotlight?: boolean }> = () => (
  <div aria-hidden="true" className="obs-route-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden" />
);

/* -------------------------------------------------------------------------- */
/* Section reveal (fade + translateY(14px) → 0, zero blur repaints)           */
/* -------------------------------------------------------------------------- */
export function useRevealVariants(): { container: Variants; item: Variants } {
  const reducedMotion = useReducedMotionSafe();
  if (reducedMotion) {
    return {
      container: { hidden: { opacity: 1 }, visible: { opacity: 1 } },
      item: { hidden: { opacity: 1 }, visible: { opacity: 1 } },
    };
  }
  return {
    container: { hidden: {}, visible: { transition: { staggerChildren: 0.05 } } },
    item: {
      hidden: { opacity: 0, y: 14 },
      visible: { opacity: 1, y: 0, transition: { duration: 0.34, ease: HERO_EASE } },
    },
  };
}

export const Reveal: React.FC<{
  as?: 'section' | 'div' | 'ul';
  className?: string;
  id?: string;
  children: React.ReactNode;
  'aria-labelledby'?: string;
}> = ({ as = 'div', className = '', id, children, ...rest }) => {
  const { container } = useRevealVariants();
  const Comp = as === 'section' ? motion.section : as === 'ul' ? motion.ul : motion.div;
  return (
    <Comp
      id={id}
      className={className}
      variants={container}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.2 }}
      {...rest}
    >
      {children}
    </Comp>
  );
};

export const RevealItem: React.FC<{ className?: string; children: React.ReactNode; as?: 'div' | 'li' }> = ({
  className = '',
  children,
  as = 'div',
}) => {
  const { item } = useRevealVariants();
  const Comp = as === 'li' ? motion.li : motion.div;
  return (
    <Comp className={className} variants={item}>
      {children}
    </Comp>
  );
};

/* -------------------------------------------------------------------------- */
/* Section Header — Inverted Anchor Slab + Optical Hairline                   */
/* -------------------------------------------------------------------------- */
export type SectionTitleVariant = 'default' | 'datum' | 'split' | 'monument';

export const SectionTitle: React.FC<{
  code: string;
  title: string;
  id?: string;
  sub?: string;
  kicker?: string;
  variant?: SectionTitleVariant;
}> = ({ code, title, id, sub, kicker, variant = 'default' }) => {
  const blade = (
    <span className="obs-index-blade font-mono text-[11px] font-bold uppercase tracking-[0.14em]">
      <span className="obs-index-code">{code}</span>
      {kicker && (
        <>
          <span aria-hidden="true" className="opacity-40">·</span>
          <span>{kicker}</span>
        </>
      )}
    </span>
  );

  if (variant === 'datum') {
    return (
      <div className="obs-entry-datum w-full pb-5 border-b border-[var(--obs-hairline)] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-3">
            {blade}
            <span aria-hidden="true" className="obs-datum-rule shrink-0" />
          </div>
          <h2 id={id} className="hud-h2 tracking-tight text-[var(--obs-ink)]">
            {title}
          </h2>
        </div>
        {sub && (
          <p className="text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)] lg:max-w-lg lg:text-right lg:pb-1 text-balance">
            {sub}
          </p>
        )}
      </div>
    );
  }

  if (variant === 'split') {
    return (
      <div className="obs-entry-split w-full grid lg:grid-cols-12 gap-4 lg:gap-8 items-end pb-5 border-b border-[var(--obs-hairline)]">
        <div className="lg:col-span-7 flex items-start gap-4 min-w-0">
          <span
            aria-hidden="true"
            className="hidden sm:inline-block font-mono text-4xl lg:text-[44px] font-bold tracking-tighter text-[var(--obs-accent)] opacity-30 select-none leading-none pt-0.5 shrink-0"
          >
            {code}
          </span>
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex items-center gap-3">
              <span className="obs-index-blade font-mono text-[11px] font-bold uppercase tracking-[0.14em]">
                <span>{kicker ?? code}</span>
              </span>
            </div>
            <h2 id={id} className="hud-h2 tracking-tight text-[var(--obs-ink)]">
              {title}
            </h2>
          </div>
        </div>
        {sub && (
          <div className="lg:col-span-5 flex flex-col gap-2 lg:pl-6 lg:border-l lg:border-[var(--obs-hairline)]">
            <p className="text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)]">{sub}</p>
          </div>
        )}
      </div>
    );
  }

  if (variant === 'monument') {
    return (
      <div className="obs-entry-monument w-full max-w-3xl mx-auto text-center flex flex-col items-center gap-3">
        <div className="flex items-center justify-center gap-3">
          <span aria-hidden="true" className="obs-datum-rule obs-datum-rule-rev shrink-0" />
          {blade}
          <span aria-hidden="true" className="obs-datum-rule shrink-0" />
        </div>
        <h2 id={id} className="hud-h2 tracking-tight text-[var(--obs-ink)]">
          {title}
        </h2>
        {sub && <p className="text-base leading-relaxed text-[var(--obs-ink-secondary)] max-w-2xl">{sub}</p>}
      </div>
    );
  }

  return (
    <div className="obs-stack-group flex flex-col max-w-3xl">
      <div className="obs-stack-group flex items-center">
        {blade}
        <span aria-hidden="true" className="obs-datum-rule shrink-0" />
      </div>
      <h2 id={id} className="hud-h2 tracking-tight text-[var(--obs-ink)]">
        {title}
      </h2>
      {sub && <p className="text-base leading-relaxed text-[var(--obs-ink-secondary)]">{sub}</p>}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Footer                                                                     */
/* -------------------------------------------------------------------------- */
export const MarketingFooter: React.FC = () => (
  <div className="obs-footer relative z-10 border-t border-[var(--obs-hairline)]">
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 inset-x-0 h-[1.5px]"
      style={{
        background:
          'linear-gradient(90deg, transparent 0%, rgba(29, 107, 255, 0.55) 28%, rgba(46, 230, 255, 0.78) 56%, transparent 100%)',
      }}
    />
    <div className="obs-stack-group max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col">
      <div className="obs-stack-group grid sm:grid-cols-[1fr_auto] items-start">
        <nav aria-label="Feature pages">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)] mb-2">
            Modules
          </p>
          <ul className="obs-stack-micro flex flex-wrap">
            {FEATURE_MODULES.map((m) => (
              <li key={m.slug}>
                <Link
                  to={`/features/${m.slug}`}
                  className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-2 text-sm text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)] transition-colors"
                >
                  {m.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="obs-switch obs-stack-tight inline-flex items-center min-h-[44px] sm:min-h-[36px] px-4 font-mono text-xs uppercase tracking-[0.1em]"
        >
          <Github className="w-4 h-4 text-[var(--obs-accent)]" aria-hidden="true" />
          <span>GitHub · Open source · {LICENSE_NAME}</span>
        </a>
      </div>
      <p className="text-xs leading-relaxed text-[var(--obs-ink-muted)] max-w-4xl" data-testid="marketing-disclaimer-footnote">
        {LEGAL_DISCLAIMERS.notProvider} {LEGAL_DISCLAIMERS.noAgeDeclaration}
      </p>
      <LegalFooter />
    </div>
  </div>
);

/* -------------------------------------------------------------------------- */
/* Public page layout (header + backdrop + footer)                            */
/* -------------------------------------------------------------------------- */
export const MarketingLayout: React.FC<{
  children: React.ReactNode;
  onLaunch?: () => void;
  spotlight?: boolean;
  backdrop?: React.ReactNode;
  mainClassName?: string;
  rootClassName?: string;
}> = ({ children, onLaunch, spotlight = true, backdrop, mainClassName = '', rootClassName = '' }) => {
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    let rafId = 0;
    let lastLit: HTMLElement | null = null;
    let pendingTarget: HTMLElement | null = null;
    let pendingX = 0;
    let pendingY = 0;

    const flush = () => {
      rafId = 0;
      if (lastLit && lastLit !== pendingTarget) {
        lastLit.removeAttribute('data-pointer-lit');
      }
      if (pendingTarget) {
        const rect = pendingTarget.getBoundingClientRect();
        pendingTarget.style.setProperty('--mx', `${(pendingX - rect.left).toFixed(1)}px`);
        pendingTarget.style.setProperty('--my', `${(pendingY - rect.top).toFixed(1)}px`);
        pendingTarget.setAttribute('data-pointer-lit', 'true');
      }
      lastLit = pendingTarget;
    };

    const onPointerMove = (e: PointerEvent) => {
      const target = e.target instanceof Element ? (e.target.closest('.obs-pointer-reactive') as HTMLElement | null) : null;
      if (!target && !lastLit) return;
      pendingTarget = target;
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (!rafId) rafId = requestAnimationFrame(flush);
    };

    const onPointerLeave = () => {
      pendingTarget = null;
      if (lastLit) {
        lastLit.removeAttribute('data-pointer-lit');
        lastLit = null;
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (lastLit) lastLit.removeAttribute('data-pointer-lit');
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [reducedMotion]);

  return (
    <div className={`obs-page relative min-h-screen flex flex-col text-[var(--obs-ink)] overflow-x-clip ${rootClassName}`.trim()}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:px-4 focus:py-2 focus:bg-[var(--obs-l2-bg)] focus:text-[var(--obs-ink)]"
      >
        Skip to content
      </a>
      {backdrop ?? <MarketingBackdrop spotlight={spotlight} />}
      <MarketingHeader onLaunch={onLaunch} />
      <main id="main-content" className={`relative z-10 flex-1 w-full ${mainClassName}`}>
        {children}
      </main>
      <MarketingFooter />
    </div>
  );
};
