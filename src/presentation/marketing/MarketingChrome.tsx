import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Github, Menu, Rocket } from 'lucide-react';
import { motion, type Variants } from 'motion/react';
import { LegalFooter } from '../components/LegalFooter';
import { MeridianMark } from '../design-system/BrandMark';
import { CornerBrackets } from '../design-system/CornerBrackets';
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

const LEFT_TELEMETRY_LINES = [
  'PKT 0x9F2A · VAULT 0.2ms · E2EE READY',
  'SYS-01 · LOCAL INDEXEDDB · 0 BYTES SENT',
  'BUS 440Hz · CORE SYNC · NOMINAL',
  'KEYRING · BYOK DIRECT · ZERO PROXY',
  'PKT 0x4C11 · CSP STRICT · ISOLATED',
  'FRAME 0xA80 · HABIT ENGINE · ONLINE',
];

const RIGHT_TELEMETRY_LINES = [
  'RADAR SWEEP · SECTOR 04 · LOCK READY',
  'CHRONO · 25:00 / 50:00 · CALIBRATED',
  'AES-256-GCM · CLIENT DERIVED KEY',
  'XP ENGINE · DUAL-BALANCE · VERIFIED',
  'OFFLINE CACHE · PWA READY · LOCAL',
  'UPLINK · DIRECT PROVIDER · ARMED',
];

/* -------------------------------------------------------------------------- */
/* Launch CTA — Asymmetric 45° Mecha Trigger with Snap-In Lock Reticles       */
/* -------------------------------------------------------------------------- */
export const LaunchCta: React.FC<{
  onLaunch?: () => void;
  label?: string;
  size?: 'sm' | 'lg';
  className?: string;
  testId?: string;
  magneticRef?: React.Ref<HTMLButtonElement>;
}> = ({ onLaunch, label = 'Launch Vossan', size = 'sm', className = '', testId, magneticRef }) => {
  const cls = `group mecha-btn mecha-btn-primary hud-sheen inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap cursor-pointer select-none ${
    size === 'lg' ? 'min-h-[48px] px-7 text-base' : 'min-h-[44px] sm:min-h-[36px] px-4 text-sm'
  } ${className}`;
  const inner = (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[3px] top-[6px] bottom-[6px] w-[2.5px] bg-[#EFFBFF] opacity-80"
      />
      <span
        aria-hidden="true"
        className="mecha-vent-hatch pointer-events-none absolute right-[13px] top-[3px] h-[7px] w-7 opacity-70"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-[4px] top-[4px] h-[5px] w-[5px] bg-[var(--signal-tactical)] shadow-[0_0_7px_var(--signal-tactical)]"
      />
      <CornerBrackets color="#EFFBFF" size={6} snapOnHover inset={3} />
      <Rocket className="w-4 h-4 shrink-0 relative z-10" aria-hidden="true" />
      <span className="relative z-10">{label}</span>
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
/* Smoked-Obsidian Avionics Header + 2px Hue-Shifted Scroll-Progress Rail     */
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
    `mecha-keycap inline-flex items-center gap-1.5 min-h-[34px] px-3 font-mono text-[11px] uppercase tracking-[0.12em] whitespace-nowrap transition-colors ${
      isActive ? 'text-[var(--accent-strong)] dark:text-[#EFFBFF]' : 'text-[var(--ink-secondary)]'
    }`;

  return (
    <header className="sticky top-0 z-40 pt-safe border-b border-[var(--border-strong)]/60 bg-gradient-to-b from-[var(--surface-panel)] to-[var(--surface-elevated)] shadow-[0_10px_28px_-14px_rgba(0,0,0,0.92)]">
      {/* 1px top hue-shifted specular titanium hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-0 h-[1px] opacity-65"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(37, 117, 255, 0.55) 18%, rgba(44, 232, 255, 0.92) 50%, rgba(37, 117, 255, 0.55) 82%, transparent 100%)',
        }}
      />
      {!reducedMotion && <span aria-hidden="true" className="mecha-header-laser" />}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <Link
          to="/welcome"
          aria-label="Vossan home"
          className="group inline-flex items-center gap-2.5 min-h-[44px] shrink-0"
        >
          <span className="mecha-keycap inline-flex items-center gap-2 px-2.5 py-1.5">
            <MeridianMark className="w-6 h-6 transition-transform duration-150 group-hover:scale-105" />
            <span className="hidden min-[400px]:inline font-hud text-[14px] font-bold tracking-[0.22em] text-[var(--ink-primary)]">
              VOSSAN
            </span>
          </span>
          <span className="hidden md:inline-flex hud-panel-code" data-signal="titanium">
            OS // LOCAL
          </span>
        </Link>

        <nav aria-label="Primary" className="hidden sm:flex items-center gap-1.5">
          {MARKETING_NAV.map((item) =>
            item.to.includes('#') ? (
              <Link key={item.to} to={item.to} className={linkCls({ isActive: false })}>
                {item.label}
              </Link>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                className={linkCls}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="h-[5px] w-[5px] bg-[var(--accent-hover)] shadow-[0_0_6px_var(--accent-hover)]"
                      />
                    )}
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            ),
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <LaunchCta onLaunch={onLaunch} testId="marketing-header-launch" />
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

      {/* 2px vivid hue-shifted optical scroll-progress laser rail */}
      <span
        aria-hidden="true"
        className="pointer-events-none block h-[2px] w-full bg-[var(--border-subtle)]/70 overflow-hidden"
      >
        <span
          ref={progressRef}
          className="block h-full w-full origin-left"
          style={{
            transform: 'scaleX(0)',
            background: 'linear-gradient(90deg, #1858E8 0%, #2575FF 36%, #2CE8FF 78%, #EFFBFF 100%)',
            boxShadow: '0 0 12px rgba(44, 232, 255, 0.42)',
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
/* Obsidian 48px Tactical Mesh + 45° PCB Optical Rails + Visor Telemetry      */
/* -------------------------------------------------------------------------- */
export const MarketingBackdrop: React.FC<{ spotlight?: boolean }> = ({ spotlight = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const spotRef = useRef<HTMLDivElement>(null);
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
        spotRef.current?.style.setProperty('--spot-x', `${x}px`);
        spotRef.current?.style.setProperty('--spot-y', `${y}px`);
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
      <div className="hud-layer hud-horizon-glow" />
      <div
        className="hud-layer opacity-80"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(44, 232, 255, 0.065) 1px, transparent 1px), linear-gradient(to bottom, rgba(44, 232, 255, 0.065) 1px, transparent 1px), radial-gradient(circle at 0 0, rgba(239, 251, 255, 0.2) 1px, transparent 1.5px)',
          backgroundSize: '48px 48px',
        }}
      />
      <div className="hud-grid-floor">
        <div className="hud-bg-grid" />
      </div>
      {spotlight && fine && !reducedMotion && <div ref={spotRef} className="hud-layer hud-spotlight" />}
      <div className="hud-layer hud-scanlines" />
      <div className="hud-layer hud-vignette" />

      {/* Subtle 45°-elbow flanking PCB optical circuit rails (wide desktop) */}
      <svg
        viewBox="0 0 80 760"
        preserveAspectRatio="none"
        className="hidden xl:block fixed left-7 top-16 bottom-6 h-[calc(100vh-5.5rem)] w-12 opacity-40"
      >
        <path
          d="M 10 0 V 180 L 34 204 V 440 L 14 460 V 760"
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth="1"
          strokeOpacity="0.32"
        />
        <path
          d="M 10 0 V 180 L 34 204 V 440 L 14 460 V 760"
          fill="none"
          stroke="#2CE8FF"
          strokeWidth="1.6"
          strokeDasharray="24 220"
          className={reducedMotion ? undefined : 'mecha-packet-flow'}
        />
        <rect x="31" y="201" width="6" height="6" fill="var(--accent-hover)" fillOpacity="0.7" />
        <rect x="11" y="457" width="6" height="6" fill="var(--signal-emerald)" fillOpacity="0.7" />
      </svg>

      <svg
        viewBox="0 0 80 760"
        preserveAspectRatio="none"
        className="hidden xl:block fixed right-7 top-16 bottom-6 h-[calc(100vh-5.5rem)] w-12 opacity-40"
      >
        <path
          d="M 70 0 V 220 L 46 244 V 500 L 66 520 V 760"
          fill="none"
          stroke="var(--signal-emerald)"
          strokeWidth="1"
          strokeOpacity="0.28"
        />
        <path
          d="M 70 0 V 220 L 46 244 V 500 L 66 520 V 760"
          fill="none"
          stroke="var(--signal-emerald)"
          strokeWidth="1.6"
          strokeDasharray="20 240"
          className={reducedMotion ? undefined : 'mecha-packet-flow'}
        />
        <rect x="43" y="241" width="6" height="6" fill="var(--signal-emerald)" fillOpacity="0.7" />
        <rect x="63" y="517" width="6" height="6" fill="var(--accent-hover)" fillOpacity="0.7" />
      </svg>

      {/* Wide-desktop cockpit visor edge telemetry rulers (zero layout impact, zero React re-renders) */}
      <div className="hidden xl:flex fixed left-2 top-20 bottom-8 w-5 flex-col items-center justify-between opacity-55 overflow-hidden select-none">
        <span className="h-2 w-2 border-t border-l border-[var(--accent-hover)]" />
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
        <span className="h-2 w-2 border-b border-l border-[var(--signal-emerald)]" />
      </div>

      <div className="hidden xl:flex fixed right-2 top-20 bottom-8 w-5 flex-col items-center justify-between opacity-60 overflow-hidden select-none">
        <span
          ref={coordRef}
          className="font-mono text-[9px] tracking-[0.16em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-hover)] whitespace-nowrap"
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
        <span className="h-2 w-2 border-b border-r border-[var(--accent-hover)]" />
      </div>
    </div>
  );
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
/* Avionics Section Header — Angled Trapezoid Flange + 2px Hue-Shifted Bar    */
/* -------------------------------------------------------------------------- */
export const SectionTitle: React.FC<{ code: string; title: string; id?: string; sub?: string }> = ({
  code,
  title,
  id,
  sub,
}) => (
  <div className="space-y-2.5 max-w-3xl">
    <div className="flex items-center gap-3">
      <span className="hud-panel-code" data-signal="accent">
        {code}
      </span>
      <span
        aria-hidden="true"
        className="h-[2px] w-20 sm:w-28"
        style={{
          background: 'linear-gradient(90deg, #1858E8 0%, #2575FF 45%, #2CE8FF 82%, transparent 100%)',
        }}
      />
      <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-muted)] hidden sm:inline">
        SYS.BUS // ACTIVE
      </span>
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
  <div className="relative z-10 border-t border-[var(--border-strong)]/60 bg-gradient-to-b from-[var(--surface-panel)] to-[var(--surface-elevated)]">
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 inset-x-0 h-[1px] opacity-50"
      style={{
        background:
          'linear-gradient(90deg, transparent 0%, rgba(37, 117, 255, 0.5) 25%, rgba(44, 232, 255, 0.85) 50%, rgba(37, 117, 255, 0.5) 75%, transparent 100%)',
      }}
    />
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] items-start">
        <nav aria-label="Feature pages">
          <p className="hud-micro text-[var(--ink-muted)] mb-1.5">MODULES // FEATURES</p>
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
  <div className="relative min-h-screen flex flex-col bg-[var(--surface-canvas)] dark:bg-[#020305] text-[var(--ink-primary)] overflow-x-clip">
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
