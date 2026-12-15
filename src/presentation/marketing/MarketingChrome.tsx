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
import { PlasmaConduit } from './ObsidianCyberKit';

export const MARKETING_NAV = [
  { to: '/about', label: 'About' },
  { to: '/welcome#modules', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/welcome#faq', label: 'FAQ' },
] as const;

const HERO_EASE = [0.16, 1, 0.3, 1] as const;

const LEFT_TELEMETRY_LINES = [
  'PKT 0x9F2A · VAULT 0.2ms · E2EE READY',
  'SYS-01 · LOCAL INDEXEDDB · 0 BYTES SENT',
  'BUS 440Hz · CORE SYNC · NOMINAL',
  'KEYRING · BROWSER-DIRECT BYOK',
  'PKT 0x4C11 · CSP STRICT · ISOLATED',
  'FRAME 0xA80 · HABIT ENGINE · ONLINE',
];

const RIGHT_TELEMETRY_LINES = [
  'RADAR SWEEP · SECTOR 04 · LOCK READY',
  'CHRONO · 25:00 / 50:00 · CALIBRATED',
  'AES-256-GCM · CLIENT DERIVED KEY',
  'XP ENGINE · REAL-TIME · VERIFIED',
  'OFFLINE CACHE · PWA READY · LOCAL',
  'UPLINK · DIRECT PROVIDER · ARMED',
];

/* -------------------------------------------------------------------------- */
/* Launch CTA — Physical Cut-Obsidian Ignition Trigger (+ Optional Conduit)   */
/* -------------------------------------------------------------------------- */
export const LaunchCta: React.FC<{
  onLaunch?: () => void;
  label?: string;
  size?: 'sm' | 'lg';
  className?: string;
  testId?: string;
  focalConduit?: boolean;
  magneticRef?: React.Ref<HTMLButtonElement>;
}> = ({
  onLaunch,
  label = 'LAUNCH VOSSAN',
  size = 'sm',
  className = '',
  testId,
  focalConduit = false,
  magneticRef,
}) => {
  const cls = `group relative hud-sheen inline-flex items-center justify-center gap-2 font-mono uppercase tracking-[0.14em] font-extrabold whitespace-nowrap cursor-pointer select-none transition-transform duration-150 active:translate-y-[2px] ${
    focalConduit
      ? 'w-full bg-[#070A12] text-[#E8F6FF] dark:bg-[#0B1424] dark:text-[#E8F6FF] shadow-[inset_0_-3px_0_rgba(0,0,0,0.55)] hover:bg-[#0E182B]'
      : 'mecha-btn mecha-btn-primary'
  } ${
    size === 'lg' ? 'min-h-[50px] px-7 text-sm sm:text-[15px]' : 'min-h-[44px] sm:min-h-[36px] px-4 text-xs'
  } ${focalConduit ? '' : className}`;

  const inner = (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[4px] top-[7px] bottom-[7px] w-[3px] bg-[#FF4D00]"
      />
      <Rocket className={`w-4 h-4 shrink-0 relative z-10 ${focalConduit ? "text-[#00F0FF]" : "text-current"}`} aria-hidden="true" />
      <span className="relative z-10">{label}</span>
    </>
  );

  const buttonEl = onLaunch ? (
    <button ref={magneticRef} type="button" onClick={onLaunch} className={cls} data-testid={testId}>
      {inner}
    </button>
  ) : (
    <Link to="/welcome#launch" className={cls} data-testid={testId}>
      {inner}
    </Link>
  );

  if (focalConduit) {
    return (
      <PlasmaConduit active tone="cyan" chamferPx={10} className={className}>
        {buttonEl}
      </PlasmaConduit>
    );
  }
  return buttonEl;
};

/* -------------------------------------------------------------------------- */
/* Cut-Obsidian / Porcelain-Titanium Header + Optical Scroll-Progress Rail    */
/* -------------------------------------------------------------------------- */
export const MarketingHeader: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const progressRef = useRef<HTMLSpanElement>(null);
  const reducedMotion = useReducedMotionSafe();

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
    `relative inline-flex items-center gap-1.5 min-h-[36px] px-2.5 font-mono text-xs uppercase tracking-[0.14em] whitespace-nowrap transition-colors after:content-[''] after:absolute after:left-2.5 after:right-2.5 after:bottom-0 after:h-[2px] after:bg-[#1456C6] dark:after:bg-[#00F0FF] after:transition-transform after:duration-150 ${
      isActive
        ? 'text-[var(--ink-primary)] after:scale-x-100'
        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] after:scale-x-0 hover:after:scale-x-100'
    }`;

  return (
    <header className="sticky top-0 z-40 pt-safe border-b border-[var(--border-subtle)] bg-[#E6ECF3]/95 dark:bg-[#03050A]/95 backdrop-blur-md">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-0 h-[1px] opacity-65"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(232, 246, 255, 0.35) 26%, rgba(0, 240, 255, 0.72) 50%, rgba(232, 246, 255, 0.35) 74%, transparent 100%)',
        }}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-13 flex items-center justify-between gap-3">
        <Link
          to="/welcome"
          aria-label="Vossan home"
          className="group inline-flex items-center gap-2.5 min-h-[44px] shrink-0"
        >
          <MeridianMark className="w-6 h-6 transition-transform duration-150 group-hover:scale-105" />
          <span className="hidden min-[400px]:inline font-hud text-[14px] font-bold tracking-[0.22em] text-[var(--ink-primary)]">
            VOSSAN
          </span>
          <span
            className="hidden md:inline-flex items-center px-2 py-0.5 font-mono text-[9.5px] font-extrabold uppercase tracking-[0.16em] bg-[#070A12] text-[#E8F6FF] dark:bg-[#E8F6FF] dark:text-[#03050A]"
            style={{ transform: 'skewX(-12deg)' }}
          >
            <span style={{ transform: 'skewX(12deg)' }}>LOCAL OS</span>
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
                    {isActive && <span aria-hidden="true" className="h-[5px] w-[5px] bg-[#FF4D00]" />}
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            ),
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <LaunchCta onLaunch={onLaunch} label="LAUNCH VOSSAN" testId="marketing-header-launch" />
          <button
            type="button"
            className="mecha-keycap sm:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--ink-primary)] cursor-pointer"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Optical scroll-progress hairline */}
      <span aria-hidden="true" className="pointer-events-none block h-[1.5px] w-full bg-[var(--border-subtle)]/45 overflow-hidden">
        <span
          ref={progressRef}
          className="block h-full w-full origin-left"
          style={{
            transform: 'scaleX(0)',
            background: 'linear-gradient(90deg, rgba(0, 240, 255, 0.32) 0%, #00F0FF 86%, #E8F6FF 100%)',
          }}
        />
      </span>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="// NAVIGATION">
        <nav aria-label="Mobile primary" className="flex flex-col gap-1.5">
          {[...MARKETING_NAV, { to: '/contact', label: 'Contact' }, { to: '/legal', label: 'Policies' }].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMenuOpen(false)}
              className="mecha-keycap flex items-center min-h-[48px] px-3.5 text-sm font-mono uppercase tracking-[0.12em] text-[var(--ink-primary)]"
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
/* Obsidian Void / Titanium Studio Backdrop + Subtle Edge Telemetry           */
/* -------------------------------------------------------------------------- */
export const MarketingBackdrop: React.FC<{ spotlight?: boolean }> = ({ spotlight = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const coordRef = useRef<HTMLSpanElement>(null);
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
        if (coordRef.current) {
          coordRef.current.textContent = `X: ${String(Math.round(x)).padStart(4, '0')} · Y: ${String(Math.round(y)).padStart(4, '0')}`;
        }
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
      {/* Subtle wide-desktop cockpit visor edge telemetry rulers */}
      <div className="hidden xl:flex fixed left-2.5 top-20 bottom-8 w-5 flex-col items-center justify-between opacity-35 overflow-hidden select-none">
        <span className="h-2 w-2 border-t border-l border-[#1456C6] dark:border-[#00F0FF]/70" />
        <div className="relative flex-1 w-full overflow-hidden my-3">
          <div
            className={`flex flex-col gap-6 whitespace-nowrap font-mono text-[9px] tracking-[0.18em] uppercase text-[var(--ink-muted)] ${
              reducedMotion ? '' : 'mecha-telemetry-scroll'
            }`}
            style={{ writingMode: 'vertical-rl' }}
          >
            {[...LEFT_TELEMETRY_LINES, ...LEFT_TELEMETRY_LINES].map((line, idx) => (
              <span key={idx}>{line}</span>
            ))}
          </div>
        </div>
        <span className="h-2 w-2 border-b border-l border-[#EA580C] dark:border-[#FF4D00]/70" />
      </div>

      <div className="hidden xl:flex fixed right-2.5 top-20 bottom-8 w-5 flex-col items-center justify-between opacity-35 overflow-hidden select-none">
        <span
          ref={coordRef}
          className="font-mono text-[9px] tracking-[0.16em] uppercase text-[var(--ink-secondary)] whitespace-nowrap"
          style={{ writingMode: 'vertical-rl' }}
        >
          X: 0742 · Y: 0318
        </span>
        <div className="relative flex-1 w-full overflow-hidden my-3">
          <div
            className={`flex flex-col gap-6 whitespace-nowrap font-mono text-[9px] tracking-[0.18em] uppercase text-[var(--ink-muted)] ${
              reducedMotion ? '' : 'mecha-telemetry-scroll-rev'
            }`}
            style={{ writingMode: 'vertical-rl' }}
          >
            {[...RIGHT_TELEMETRY_LINES, ...RIGHT_TELEMETRY_LINES].map((line, idx) => (
              <span key={idx}>{line}</span>
            ))}
          </div>
        </div>
        <span className="h-2 w-2 border-b border-r border-[#1456C6] dark:border-[#00F0FF]/70" />
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Section reveal (fade + translateY(14px) -> 0, zero blur repaints)          */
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
      visible: { opacity: 1, y: 0, transition: { duration: 0.36, ease: HERO_EASE } },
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
      viewport={{ once: true, amount: 0.25 }}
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
/* Section Header — Stark Inverted Micro-Plate + Drafting Rule                */
/* -------------------------------------------------------------------------- */
export const SectionTitle: React.FC<{ code: string; title: string; id?: string; sub?: string; kicker?: string }> = ({
  code,
  title,
  id,
  sub,
  kicker,
}) => (
  <div className="space-y-2.5 max-w-3xl">
    <div className="flex items-center gap-3">
      <span
        className="inline-flex items-center px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.16em] bg-[#070A12] text-[#E8F6FF] dark:bg-[#E8F6FF] dark:text-[#03050A]"
        style={{ transform: 'skewX(-12deg)' }}
      >
        <span style={{ transform: 'skewX(12deg)' }}>{kicker ? `${code} · ${kicker}` : code}</span>
      </span>
      <span
        aria-hidden="true"
        className="h-[1px] w-20 sm:w-32"
        style={{
          background: 'linear-gradient(90deg, #FF4D00 0%, #00F0FF 55%, transparent 100%)',
        }}
      />
    </div>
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
  <div className="relative z-10 border-t border-[var(--border-subtle)] bg-[#E6ECF3] dark:bg-[#03050A]">
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 inset-x-0 h-[1.5px] opacity-70"
      style={{
        background:
          'linear-gradient(90deg, transparent 0%, rgba(255, 77, 0, 0.58) 25%, rgba(0, 240, 255, 0.78) 55%, transparent 100%)',
      }}
    />
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] items-start">
        <nav aria-label="Feature pages">
          <p className="hud-micro text-[var(--ink-muted)] mb-1.5">Modules</p>
          <ul className="flex flex-wrap gap-x-1 gap-y-0.5">
            {FEATURE_MODULES.map((m) => (
              <li key={m.slug}>
                <Link
                  to={`/features/${m.slug}`}
                  className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-2 text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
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
          className="mecha-keycap inline-flex items-center gap-2 min-h-[44px] sm:min-h-[36px] px-3.5 font-mono text-xs uppercase tracking-[0.1em] text-[var(--ink-primary)]"
        >
          <Github className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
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
  <div className="relative min-h-screen flex flex-col bg-[#E6ECF3] dark:bg-[#03050A] text-[var(--ink-primary)] overflow-x-clip">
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
