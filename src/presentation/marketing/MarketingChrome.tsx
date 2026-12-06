import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Github, Menu, Rocket } from 'lucide-react';
import { motion, type Variants } from 'motion/react';
import { LegalFooter } from '../components/LegalFooter';
import { MeridianMark } from '../design-system/BrandMark';
import { useReducedMotionSafe } from '../design-system/motion';
import { Sheet } from '../design-system/Sheet';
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
/* Launch CTA (button when a handler is provided, otherwise a link)           */
/* -------------------------------------------------------------------------- */
export const LaunchCta: React.FC<{
  onLaunch?: () => void;
  label?: string;
  size?: 'sm' | 'lg';
  className?: string;
  testId?: string;
  magneticRef?: React.Ref<HTMLButtonElement>;
}> = ({ onLaunch, label = 'Launch Vossan', size = 'sm', className = '', testId, magneticRef }) => {
  const cls = `hud-sheen inline-flex items-center justify-center gap-2 chamfer-sm font-semibold whitespace-nowrap bg-[var(--accent-primary)] text-[var(--accent-ink)] border border-[var(--accent-primary)] hover:bg-[var(--accent-hover)] transition-colors ${
    size === 'lg' ? 'min-h-[48px] px-6 text-base' : 'min-h-[44px] sm:min-h-[36px] px-3.5 text-sm'
  } ${className}`;
  if (onLaunch) {
    return (
      <button ref={magneticRef} type="button" onClick={onLaunch} className={cls} data-testid={testId}>
        <Rocket className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>
    );
  }
  return (
    <Link to="/welcome#launch" className={cls} data-testid={testId}>
      <Rocket className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
};

/* -------------------------------------------------------------------------- */
/* Header                                                                     */
/* -------------------------------------------------------------------------- */
export const MarketingHeader: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center min-h-[36px] px-3 chamfer-xs text-sm font-medium whitespace-nowrap transition-colors ${
      isActive
        ? 'text-[var(--accent-strong)] bg-[var(--accent-soft)]'
        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]'
    }`;
  return (
    <header className="sticky top-0 z-40 pt-safe border-b border-[var(--border-subtle)] bg-[var(--surface-scrim)] [backdrop-filter:blur(12px)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <Link to="/welcome" aria-label="Vossan home" className="inline-flex items-center gap-2 min-h-[44px] shrink-0">
          <MeridianMark className="w-7 h-7" />
          <span className="hidden min-[400px]:inline font-hud text-[15px] font-bold tracking-[0.18em] text-[var(--ink-primary)]">VOSSAN</span>
        </Link>

        <nav aria-label="Primary" className="hidden sm:flex items-center gap-1">
          {MARKETING_NAV.map((item) =>
            item.to.includes('#') ? (
              <Link key={item.to} to={item.to} className={linkCls({ isActive: false })}>
                {item.label}
              </Link>
            ) : (
              <NavLink key={item.to} to={item.to} className={linkCls}>
                {item.label}
              </NavLink>
            ),
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <LaunchCta onLaunch={onLaunch} testId="marketing-header-launch" />
          <button
            type="button"
            className="sm:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="// NAVIGATION">
        <nav aria-label="Mobile primary" className="flex flex-col gap-1">
          {[...MARKETING_NAV, { to: '/contact', label: 'Contact' }, { to: '/legal', label: 'Policies' }].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMenuOpen(false)}
              className="flex items-center min-h-[48px] px-3 chamfer-xs text-base font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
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
/* Layered HUD backdrop (+ cursor spotlight on fine pointers)                 */
/* -------------------------------------------------------------------------- */
export const MarketingBackdrop: React.FC<{ spotlight?: boolean }> = ({ spotlight = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const spotRef = useRef<HTMLDivElement>(null);
  const [fine, setFine] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    setFine(window.matchMedia('(pointer: fine)').matches);
  }, []);

  useEffect(() => {
    if (!spotlight || reducedMotion || !fine) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const onMove = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        spotRef.current?.style.setProperty('--spot-x', `${x}px`);
        spotRef.current?.style.setProperty('--spot-y', `${y}px`);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [spotlight, reducedMotion, fine]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="hud-layer hud-horizon-glow" />
      <div className="hud-grid-floor">
        <div className="hud-bg-grid" />
      </div>
      {spotlight && fine && !reducedMotion && <div ref={spotRef} className="hud-layer hud-spotlight" />}
      <div className="hud-layer hud-scanlines" />
      <div className="hud-layer hud-noise" />
      <div className="hud-layer hud-vignette" />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Section reveal (fade + translateY(16px) + blur(6px) → 0, stagger 60ms)      */
/* -------------------------------------------------------------------------- */
export function useRevealVariants(): { container: Variants; item: Variants } {
  const reducedMotion = useReducedMotionSafe();
  if (reducedMotion) {
    return {
      container: { hidden: { opacity: 0 }, visible: { opacity: 1, transition: { duration: 0.15 } } },
      item: { hidden: { opacity: 1 }, visible: { opacity: 1 } },
    };
  }
  return {
    container: { hidden: {}, visible: { transition: { staggerChildren: 0.06 } } },
    item: {
      hidden: { opacity: 0, y: 16, filter: 'blur(6px)' },
      visible: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.42, ease: HERO_EASE } },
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
      viewport={{ once: true, amount: 0.3 }}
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
/* Section heading                                                            */
/* -------------------------------------------------------------------------- */
export const SectionTitle: React.FC<{ code: string; title: string; id?: string; sub?: string }> = ({
  code,
  title,
  id,
  sub,
}) => (
  <div className="space-y-2 max-w-3xl">
    <p className="hud-micro text-[var(--accent-strong)]">
      <span className="font-hud font-semibold">{code}</span> {'//'}
    </p>
    <h2 id={id} className="hud-h2 text-[var(--ink-primary)]">
      {title}
    </h2>
    {sub && <p className="text-base leading-relaxed text-[var(--ink-secondary)]">{sub}</p>}
  </div>
);

/* -------------------------------------------------------------------------- */
/* Footer                                                                     */
/* -------------------------------------------------------------------------- */
export const MarketingFooter: React.FC = () => (
  <div className="relative z-10 border-t border-[var(--border-subtle)] bg-[var(--surface-scrim)]">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] items-start">
        <nav aria-label="Feature pages">
          <p className="hud-micro text-[var(--ink-muted)] mb-1">Features</p>
          <ul className="flex flex-wrap gap-x-1 gap-y-0">
            {FEATURE_MODULES.map((m) => (
              <li key={m.slug}>
                <Link
                  to={`/features/${m.slug}`}
                  className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-2 chamfer-xs text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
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
          className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[36px] px-3 chamfer-xs border border-[var(--border-subtle)] text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
        >
          <Github className="w-4 h-4" aria-hidden="true" />
          <span>GitHub · Open source · {LICENSE_NAME}</span>
        </a>
      </div>
      <p className="text-xs leading-relaxed text-[var(--ink-muted)] max-w-4xl" data-testid="marketing-disclaimer-footnote">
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
  <div className="relative min-h-screen flex flex-col bg-[var(--surface-canvas)] text-[var(--ink-primary)] overflow-x-clip">
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:px-3 focus:py-2 focus:bg-[var(--surface-panel)] focus:text-[var(--ink-primary)]"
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
