import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Github, Menu, Moon, Rocket, Sun, Volume2, VolumeX } from 'lucide-react';
import { motion, type Variants } from 'motion/react';
import { LegalFooter } from '../components/LegalFooter';
import { MeridianMark } from '../design-system/BrandMark';
import { useReducedMotionSafe } from '../design-system/motion';
import { Sheet } from '../design-system/Sheet';
import { useSoundSettings } from '../design-system/sound';
import { FEATURE_MODULES } from './featuresData';
import { GITHUB_URL, LEGAL_DISCLAIMERS, LICENSE_NAME } from './marketingConfig';
import { WELCOME_OBSIDIAN_CSS } from './welcomeObsidianStyles';

export const MARKETING_NAV = [
  { to: '/about', label: 'About' },
  { to: '/welcome#modules', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/welcome#faq', label: 'FAQ' },
] as const;

const HERO_EASE = [0.16, 1, 0.3, 1] as const;

/* -------------------------------------------------------------------------- */
/* Launch CTA — Disciplined Orthogonal Precision Trigger (Zero skewX)         */
/* -------------------------------------------------------------------------- */
export const LaunchCta: React.FC<{
  onLaunch?: () => void;
  label?: string;
  size?: 'sm' | 'lg';
  focalBeam?: boolean;
  className?: string;
  testId?: string;
  magneticRef?: React.Ref<HTMLButtonElement>;
}> = ({
  onLaunch,
  label = 'LAUNCH VOSSAN',
  size = 'sm',
  focalBeam = false,
  className = '',
  testId,
  magneticRef,
}) => {
  const sizeCls =
    size === 'lg' ? 'min-h-[48px] px-7 text-sm sm:text-[15px]' : 'min-h-[44px] sm:min-h-[36px] px-4 text-xs';

  if (focalBeam) {
    const face = (
      <>
        <span aria-hidden="true" className="obsidian-cta-focal-beam" />
        <span className={`obsidian-cta-focal-face ${sizeCls}`}>
          <span aria-hidden="true" className="h-2.5 w-[3px] bg-[var(--obs-signal)] shrink-0" />
          <Rocket className="w-4 h-4 shrink-0 text-[#38e8ff]" aria-hidden="true" />
          <span>{label}</span>
        </span>
      </>
    );
    if (onLaunch) {
      return (
        <button
          ref={magneticRef}
          type="button"
          onClick={onLaunch}
          className={`obsidian-cta-focal whitespace-nowrap cursor-pointer select-none ${className}`}
          data-testid={testId}
        >
          {face}
        </button>
      );
    }
    return (
      <Link
        to="/welcome#launch"
        className={`obsidian-cta-focal whitespace-nowrap cursor-pointer select-none ${className}`}
        data-testid={testId}
      >
        {face}
      </Link>
    );
  }

  const cls = `obsidian-btn-primary whitespace-nowrap cursor-pointer select-none ${sizeCls} ${className}`;
  const inner = (
    <>
      <span aria-hidden="true" className="h-2.5 w-[2.5px] bg-[var(--obs-signal)] shrink-0" />
      <Rocket className="w-3.5 h-3.5 shrink-0 text-[#38e8ff]" aria-hidden="true" />
      <span>{label}</span>
    </>
  );
  if (onLaunch) {
    return (
      <button ref={magneticRef} type="button" onClick={onLaunch} className={cls} data-testid={testId}>
        {inner}
      </button>
    );
  }
  return (
    <Link to="/welcome#launch" className={cls} data-testid={testId}>
      {inner}
    </Link>
  );
};

/* -------------------------------------------------------------------------- */
/* Cut-Obsidian / Honed Ceramic Header + Theme & SFX Toggles                  */
/* -------------------------------------------------------------------------- */
export const MarketingHeader: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.documentElement.classList.contains('dark'),
  );
  const { soundEnabled, toggleSound } = useSoundSettings();
  const progressRef = useRef<HTMLSpanElement>(null);
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const toggleTheme = () => {
    if (typeof document === 'undefined') return;
    const nextDark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', nextDark);
    setIsDark(nextDark);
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
    `relative inline-flex items-center gap-1.5 min-h-[36px] px-2.5 font-mono text-xs uppercase tracking-[0.14em] whitespace-nowrap transition-colors after:content-[''] after:absolute after:left-2.5 after:right-2.5 after:bottom-0 after:h-[2px] after:bg-[var(--obs-cyan)] after:transition-transform after:duration-150 ${
      isActive
        ? 'text-[var(--obs-ink)] after:scale-x-100'
        : 'text-[var(--obs-ink-2)] hover:text-[var(--obs-ink)] after:scale-x-0 hover:after:scale-x-100'
    }`;

  return (
    <header className="sticky top-0 z-40 pt-safe border-b border-[var(--obs-hairline)] bg-[#edf1f6]/92 dark:bg-[#04060b]/92 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <Link
          to="/welcome"
          aria-label="Vossan home"
          className="group inline-flex items-center gap-2.5 min-h-[44px] shrink-0"
        >
          <MeridianMark className="w-6 h-6 transition-transform duration-150 group-hover:scale-105" />
          <span className="font-hud text-[14px] font-bold tracking-[0.22em] text-[var(--obs-ink)]">
            VOSSAN
          </span>
        </Link>

        <nav aria-label="Primary" className="hidden sm:flex items-center gap-3">
          {MARKETING_NAV.map((item) =>
            item.to.includes('#') ? (
              <Link key={item.to} to={item.to} className={linkCls({ isActive: false })}>
                {item.label}
              </Link>
            ) : (
              <NavLink key={item.to} to={item.to} className={linkCls}>
                {({ isActive }) => (
                  <>
                    {isActive && <span aria-hidden="true" className="h-[5px] w-[5px] bg-[var(--obs-signal)]" />}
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
            onClick={toggleSound}
            data-testid="welcome-sound-toggle"
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-pressed={soundEnabled}
            className="obsidian-btn-secondary min-h-[40px] sm:min-h-[36px] min-w-[40px] sm:min-w-[36px] px-2 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[var(--obs-cyan)]" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4 text-[var(--obs-ink-muted)]" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            data-testid="welcome-theme-toggle"
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="obsidian-btn-secondary min-h-[40px] sm:min-h-[36px] min-w-[40px] sm:min-w-[36px] px-2 cursor-pointer"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[var(--obs-signal)]" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-[var(--obs-ink)]" aria-hidden="true" />
            )}
          </button>
          <LaunchCta onLaunch={onLaunch} label="LAUNCH VOSSAN" testId="marketing-header-launch" className="hidden sm:inline-flex" />
          <button
            type="button"
            className="obsidian-btn-secondary sm:hidden min-h-[44px] min-w-[44px] cursor-pointer"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Crisp scroll-progress optical hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none block h-[1.5px] w-full bg-[var(--obs-hairline)] overflow-hidden"
      >
        <span
          ref={progressRef}
          className="block h-full w-full origin-left"
          style={{
            transform: 'scaleX(0)',
            background: 'linear-gradient(90deg, var(--obs-signal) 0%, var(--obs-cyan) 100%)',
          }}
        />
      </span>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Navigation">
        <nav aria-label="Mobile primary" className="flex flex-col gap-1.5">
          {[...MARKETING_NAV, { to: '/contact', label: 'Contact' }, { to: '/legal', label: 'Policies' }].map(
            (item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className="obsidian-btn-secondary justify-start min-h-[48px] px-3.5 text-sm"
              >
                {item.label}
              </Link>
            ),
          )}
          <div className="pt-3 mt-2 border-t border-[var(--obs-hairline)]">
            <LaunchCta
              onLaunch={onLaunch ? () => { setMenuOpen(false); onLaunch(); } : undefined}
              label="LAUNCH VOSSAN"
              className="w-full"
            />
          </div>
        </nav>
      </Sheet>
    </header>
  );
};

/* -------------------------------------------------------------------------- */
/* Architectural Obsidian Backdrop (0fps Idle, Pointer-Reactive Specular)     */
/* -------------------------------------------------------------------------- */
export const MarketingBackdrop: React.FC<{ spotlight?: boolean }> = () => {
  const ref = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    if (typeof window === 'undefined' || reducedMotion) return;
    let raf = 0;
    let lx = 50;
    let ly = 18;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      lx = Math.round((e.clientX / Math.max(1, window.innerWidth)) * 100);
      ly = Math.round((e.clientY / Math.max(1, window.innerHeight)) * 100);
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (ref.current) {
            ref.current.style.setProperty('--ptr-x', `${lx}%`);
            ref.current.style.setProperty('--ptr-y', `${ly}%`);
          }
        });
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  return <div ref={ref} aria-hidden="true" className="obsidian-backdrop-grid pointer-events-none fixed inset-0 z-0" />;
};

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
/* Section Header — Clean Human Kicker + Precision Drafting Rule              */
/* -------------------------------------------------------------------------- */
export const SectionTitle: React.FC<{ code?: string; title: string; id?: string; sub?: string; kicker?: string }> = ({
  code,
  title,
  id,
  sub,
  kicker,
}) => (
  <div className="space-y-2.5 max-w-3xl">
    {(kicker || code) && (
      <div className="flex items-center gap-3">
        <span className="obsidian-anchor-tag">{kicker ?? code}</span>
        <span
          aria-hidden="true"
          className="h-[1px] w-20 sm:w-28"
          style={{
            background: 'linear-gradient(90deg, var(--obs-signal) 0%, var(--obs-cyan) 60%, transparent 100%)',
          }}
        />
      </div>
    )}
    <h2 id={id} className="hud-h2 text-[var(--obs-ink)]">
      {title}
    </h2>
    {sub && <p className="text-base leading-relaxed text-[var(--obs-ink-2)]">{sub}</p>}
  </div>
);

/* -------------------------------------------------------------------------- */
/* Footer                                                                     */
/* -------------------------------------------------------------------------- */
export const MarketingFooter: React.FC = () => (
  <div className="relative z-10 border-t border-[var(--obs-hairline)] bg-[#edf1f6] dark:bg-[#04060b]">
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 inset-x-0 h-[1.5px] opacity-65"
      style={{
        background: 'linear-gradient(90deg, transparent 0%, var(--obs-signal) 25%, var(--obs-cyan) 55%, transparent 100%)',
      }}
    />
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] items-start">
        <nav aria-label="Feature pages">
          <p className="hud-micro text-[var(--obs-ink-muted)] mb-1.5">Modules</p>
          <ul className="flex flex-wrap gap-x-1 gap-y-0.5">
            {FEATURE_MODULES.map((m) => (
              <li key={m.slug}>
                <Link
                  to={`/features/${m.slug}`}
                  className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-2 text-sm text-[var(--obs-ink-2)] hover:text-[var(--obs-ink)] hover:bg-[var(--obs-plate-recess)] transition-colors"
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
          className="obsidian-btn-secondary min-h-[44px] sm:min-h-[36px] px-3.5 text-xs"
        >
          <Github className="w-4 h-4 text-[var(--obs-cyan)]" aria-hidden="true" />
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
  mainClassName?: string;
}> = ({ children, onLaunch, spotlight = false, mainClassName = '' }) => (
  <div className="obsidian-welcome-root relative min-h-screen flex flex-col overflow-x-clip">
    <style id="vossan-welcome-obsidian-css">{WELCOME_OBSIDIAN_CSS}</style>
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:px-3 focus:py-2 focus:bg-[var(--obs-plate)] focus:text-[var(--obs-ink)]"
    >
      Skip to content
    </a>
    <MarketingBackdrop spotlight={spotlight} />
    <MarketingHeader onLaunch={onLaunch} />
    <main id="main-content" className={`relative z-10 flex-1 w-full ${mainClassName}`}>
      {children}
    </main>
    <MarketingFooter />
  </div>
);
