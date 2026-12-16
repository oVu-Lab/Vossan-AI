import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowUpRight, Github, Menu, Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import { motion, type Variants } from 'motion/react';
import { LegalFooter } from '../components/LegalFooter';
import { MeridianMark } from '../design-system/BrandMark';
import { useReducedMotionSafe } from '../design-system/motion';
import { Sheet } from '../design-system/Sheet';
import { useSoundSettings } from '../design-system/sound';
import { FEATURE_MODULES } from './featuresData';
import { GITHUB_URL, LEGAL_DISCLAIMERS, LICENSE_NAME } from './marketingConfig';

export const MARKETING_NAV = [
  { to: '/about', label: 'About' },
  { to: '/welcome#modules', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/welcome#faq', label: 'FAQ' },
] as const;

const HERO_EASE = [0.16, 1, 0.3, 1] as const;

/* -------------------------------------------------------------------------- */
/* Launch CTA — Physical Recessed Mechanical Ignition Trigger                 */
/* -------------------------------------------------------------------------- */
export const LaunchCta: React.FC<{
  onLaunch?: () => void;
  label?: string;
  mobileLabel?: string;
  size?: 'sm' | 'lg';
  className?: string;
  testId?: string;
  magneticRef?: React.Ref<HTMLButtonElement>;
}> = ({ onLaunch, label = 'LAUNCH VOSSAN', mobileLabel, size = 'sm', className = '', testId, magneticRef }) => {
  const cls = `mo-ignition-btn group inline-flex items-center justify-center gap-2 font-mono uppercase tracking-[0.14em] font-extrabold whitespace-nowrap cursor-pointer select-none ${
    size === 'lg' ? 'min-h-[50px] px-7 text-[13px] sm:text-sm' : 'min-h-[36px] px-3 sm:px-4 text-[11px] sm:text-xs'
  } ${className}`;
  const inner = (
    <>
      <span aria-hidden="true" className="mo-ignition-safety-bar" />
      {mobileLabel ? (
        <>
          <span className="relative z-10 sm:hidden">{mobileLabel}</span>
          <span className="relative z-10 hidden sm:inline">{label}</span>
        </>
      ) : (
        <span className="relative z-10">{label}</span>
      )}
      <ArrowUpRight className="w-3.5 h-3.5 shrink-0 relative z-10 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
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
/* Monolith Obsidian Header — Theme & SFX Toggles + Zero-Overflow Mobile Nav  */
/* -------------------------------------------------------------------------- */
export const MarketingHeader: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const { soundEnabled, toggleSound } = useSoundSettings();
  const progressRef = useRef<HTMLSpanElement>(null);
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => setIsDark(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const toggleTheme = () => {
    if (typeof document === 'undefined') return;
    const nextDark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', nextDark);
    setIsDark(nextDark);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', nextDark ? '#050608' : '#EAECEF');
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
    `relative inline-flex items-center gap-1.5 min-h-[36px] px-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] whitespace-nowrap transition-colors after:content-[''] after:absolute after:left-2.5 after:right-2.5 after:bottom-0 after:h-[2px] after:bg-[var(--mo-ignite)] after:transition-transform after:duration-150 ${
      isActive
        ? 'text-[var(--mo-ink)] after:scale-x-100'
        : 'text-[var(--mo-ink-2)] hover:text-[var(--mo-ink)] after:scale-x-0 hover:after:scale-x-100'
    }`;

  return (
    <header className="mo-header sticky top-0 z-40 pt-safe">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
        <Link
          to="/welcome"
          aria-label="Vossan home"
          className="group inline-flex items-center gap-2 min-h-[44px] shrink-0"
        >
          <MeridianMark className="w-6 h-6 transition-transform duration-150 group-hover:scale-105" />
          <span className="font-hud text-[13px] sm:text-[14px] font-bold tracking-[0.22em] text-[var(--mo-ink)]">
            VOSSAN
          </span>
          <span className="hidden lg:inline-flex mo-invert-slab px-2 py-0.5 font-mono text-[9.5px] font-extrabold uppercase tracking-[0.14em]">
            LOCAL OS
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
                    {isActive && <span aria-hidden="true" className="h-[5px] w-[5px] bg-[var(--mo-ignite)]" />}
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            ),
          )}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="marketing-theme-toggle"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Light mode' : 'Dark mode'}
            className="mo-icon-switch min-h-[36px] min-w-[36px] inline-flex items-center justify-center cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
          </button>

          <button
            type="button"
            data-testid="marketing-sfx-toggle"
            onClick={toggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Mute interface sound effects' : 'Enable interface sound effects'}
            title={soundEnabled ? 'SFX on' : 'SFX off'}
            className="mo-icon-switch hidden min-[370px]:inline-flex min-h-[36px] min-w-[36px] items-center justify-center cursor-pointer"
            data-active={soundEnabled ? 'true' : 'false'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" aria-hidden="true" /> : <VolumeX className="w-4 h-4" aria-hidden="true" />}
          </button>

          <LaunchCta
            onLaunch={onLaunch}
            label="LAUNCH VOSSAN"
            mobileLabel="LAUNCH"
            testId="marketing-header-launch"
          />

          <button
            type="button"
            className="mo-icon-switch md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center cursor-pointer"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Razor Hyper-Vermilion scroll-progress hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none block h-[1.5px] w-full bg-[var(--mo-hairline)] overflow-hidden"
      >
        <span
          ref={progressRef}
          className="block h-full w-full origin-left bg-[var(--mo-ignite)]"
          style={{ transform: 'scaleX(0)' }}
        />
      </span>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Navigation">
        <nav aria-label="Mobile primary" className="flex flex-col gap-1.5">
          {[...MARKETING_NAV, { to: '/contact', label: 'Contact' }, { to: '/legal', label: 'Policies' }].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMenuOpen(false)}
              className="flex items-center min-h-[48px] px-3.5 border border-[var(--mo-hairline)] font-mono text-xs font-bold uppercase tracking-[0.14em] text-[var(--mo-ink)] hover:border-[var(--mo-ignite)]"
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
/* Clean Architectural Backdrop (ObsidianMonolithStage renders on /welcome)   */
/* -------------------------------------------------------------------------- */
export const MarketingBackdrop: React.FC<{ spotlight?: boolean }> = () => (
  <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
    <div className="mo-ambient-hairlines absolute inset-0" />
  </div>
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
      viewport={{ once: true, amount: 0.18 }}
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
/* Monolith Section Header — Stark Inverted Slab + Razor Vermilion Rule       */
/* -------------------------------------------------------------------------- */
export const SectionTitle: React.FC<{ code: string; title: string; id?: string; sub?: string; kicker?: string }> = ({
  code,
  title,
  id,
  sub,
  kicker,
}) => (
  <div className="space-y-3 max-w-3xl">
    <div className="flex items-center gap-3">
      <span className="mo-invert-slab px-2.5 py-0.5 font-mono text-[10.5px] font-extrabold uppercase tracking-[0.16em]">
        {kicker ? `${code} · ${kicker}` : code}
      </span>
      <span aria-hidden="true" className="h-[2px] w-14 bg-[var(--mo-ignite)]" />
      <span aria-hidden="true" className="h-[1px] flex-1 max-w-[120px] bg-[var(--mo-hairline)]" />
    </div>
    <h2
      id={id}
      className="font-display text-3xl sm:text-4xl font-black tracking-[-0.03em] leading-[1.08] text-[var(--mo-ink)]"
    >
      {title}
    </h2>
    {sub && <p className="text-base leading-relaxed text-[var(--mo-ink-2)]">{sub}</p>}
  </div>
);

/* -------------------------------------------------------------------------- */
/* Footer                                                                     */
/* -------------------------------------------------------------------------- */
export const MarketingFooter: React.FC = () => (
  <div className="relative z-10 border-t border-[var(--mo-hairline)] bg-[var(--mo-void)]">
    <span aria-hidden="true" className="pointer-events-none absolute top-0 left-0 w-36 h-[2px] bg-[var(--mo-ignite)]" />
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] items-start">
        <nav aria-label="Feature pages">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--mo-ink-3)] mb-2">
            Modules
          </p>
          <ul className="flex flex-wrap gap-x-1 gap-y-0.5">
            {FEATURE_MODULES.map((m) => (
              <li key={m.slug}>
                <Link
                  to={`/features/${m.slug}`}
                  className="inline-flex items-center min-h-[44px] sm:min-h-[34px] px-2 text-sm text-[var(--mo-ink-2)] hover:text-[var(--mo-ink)] transition-colors"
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
          className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[38px] px-3.5 border border-[var(--mo-hairline)] bg-[var(--mo-plane)] font-mono text-xs uppercase tracking-[0.1em] text-[var(--mo-ink)] hover:border-[var(--mo-ignite)] transition-colors"
        >
          <Github className="w-4 h-4 text-[var(--mo-ignite)]" aria-hidden="true" />
          <span>GitHub · Open source · {LICENSE_NAME}</span>
        </a>
      </div>
      <p className="text-xs leading-relaxed text-[var(--mo-ink-3)] max-w-4xl" data-testid="marketing-disclaimer-footnote">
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
}> = ({ children, onLaunch, spotlight = true, mainClassName = '' }) => (
  <div className="monolith-welcome relative min-h-screen flex flex-col bg-[var(--mo-void)] text-[var(--mo-ink)] overflow-x-clip">
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:px-3 focus:py-2 focus:bg-[var(--mo-plane)] focus:text-[var(--mo-ink)]"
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
