import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { animate, useInView, useMotionValue } from 'motion/react';
import { getLegalPolicyById } from '../../domain/legalConsent';
import { Dialog } from '../design-system/primitives';
import { useReducedMotionSafe } from '../design-system/motion';
import { BOOT_SEQUENCE_STORAGE_KEY } from './marketingConfig';

/* -------------------------------------------------------------------------- */
/* Boot sequence (first visit only, skippable, ≤ 1.6s, persisted)              */
/* -------------------------------------------------------------------------- */
export const BOOT_LINES = [
  '> INITIALIZING PERSONAL OS…',
  '> LOCAL VAULT: ONLINE (IndexedDB)',
  '> AI LINK: YOUR KEY, YOUR PROVIDER',
  '> SYSTEMS NOMINAL',
] as const;

const BOOT_TOTAL_MS = 1500;

function hasSeenBoot(): boolean {
  try {
    return window.localStorage.getItem(BOOT_SEQUENCE_STORAGE_KEY) === 'done';
  } catch {
    return true;
  }
}

function markBootSeen() {
  try {
    window.localStorage.setItem(BOOT_SEQUENCE_STORAGE_KEY, 'done');
  } catch {
    // storage unavailable: the intro simply replays next time
  }
}

/** Returns [booting, skip]. Reduced motion / repeat visits resolve immediately. */
export function useBootSequence(): [boolean, () => void] {
  const reducedMotion = useReducedMotionSafe();
  const [booting, setBooting] = useState(false);

  useEffect(() => {
    if (reducedMotion || hasSeenBoot()) {
      setBooting(false);
      return;
    }
    setBooting(true);
    const t = window.setTimeout(() => {
      markBootSeen();
      setBooting(false);
    }, BOOT_TOTAL_MS);
    return () => window.clearTimeout(t);
  }, [reducedMotion]);

  const skip = useCallback(() => {
    markBootSeen();
    setBooting(false);
  }, []);

  useEffect(() => {
    if (!booting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [booting, skip]);

  return [booting, skip];
}

export const BootTerminal: React.FC<{ onSkip: () => void }> = ({ onSkip }) => {
  const [chars, setChars] = useState(0);
  const full = BOOT_LINES.join('\n');

  useEffect(() => {
    const perChar = Math.max(8, Math.floor((BOOT_TOTAL_MS - 250) / full.length));
    const id = window.setInterval(() => {
      setChars((c) => {
        if (c >= full.length) {
          window.clearInterval(id);
          return c;
        }
        return c + 2;
      });
    }, perChar * 2);
    return () => window.clearInterval(id);
  }, [full.length]);

  return (
    <div className="hud-glass chamfer-md p-4 sm:p-5 w-full max-w-[420px] mx-auto" data-testid="welcome-boot-sequence">
      <div className="flex items-center justify-between gap-2 pb-2 mb-3 border-b border-[var(--border-subtle)]">
        <span className="hud-micro text-[var(--accent-strong)]">VOSSAN://BOOT</span>
        <button
          type="button"
          onClick={onSkip}
          className="min-h-[44px] sm:min-h-[36px] px-3 chamfer-xs border border-[var(--border-subtle)] font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
        >
          Skip intro
        </button>
      </div>
      <pre aria-hidden="true" className="font-mono text-[13px] leading-relaxed text-[var(--ink-primary)] whitespace-pre-wrap min-h-[7.5em]">
        {full.slice(0, chars)}
        <span className="hud-caret text-[var(--accent-primary)]">▍</span>
      </pre>
      <p className="sr-only" aria-live="polite">
        {BOOT_LINES.join('. ')}
      </p>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Magnetic CTA (desktop fine pointers, max 6px pull)                          */
/* -------------------------------------------------------------------------- */
export function useMagnetic<T extends HTMLElement>(maxPull = 6) {
  const ref = useRef<T>(null);
  const reducedMotion = useReducedMotionSafe();
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      const radius = Math.max(rect.width, rect.height) * 1.1;
      const k = dist < radius ? 1 - dist / radius : 0;
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const tx = Math.max(-maxPull, Math.min(maxPull, (dx / radius) * maxPull * 2 * k));
        const ty = Math.max(-maxPull, Math.min(maxPull, (dy / radius) * maxPull * 2 * k));
        el.style.transform = k > 0 ? `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)` : '';
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
      el.style.transform = '';
    };
  }, [maxPull, reducedMotion]);
  return ref;
}

/* -------------------------------------------------------------------------- */
/* Number counter (animates on view; reduced motion renders the final value)  */
/* -------------------------------------------------------------------------- */
export const Counter: React.FC<{ to: number; suffix?: string; prefix?: string; className?: string }> = ({
  to,
  suffix = '',
  prefix = '',
  className = '',
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const reducedMotion = useReducedMotionSafe();
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const mv = useMotionValue(0);
  const [display, setDisplay] = useState(to);

  useEffect(() => {
    if (reducedMotion) {
      setDisplay(to);
      return;
    }
    if (!inView) {
      setDisplay(0);
      return;
    }
    const unsub = mv.on('change', (v) => setDisplay(Math.round(v)));
    const controls = animate(mv, to, { duration: 0.9, ease: [0.16, 1, 0.3, 1] });
    return () => {
      controls.stop();
      unsub();
    };
  }, [inView, reducedMotion, to, mv]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`} aria-label={`${prefix}${to}${suffix}`}>
      <span aria-hidden="true">
        {prefix}
        {display}
        {suffix}
      </span>
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* Consent dialog — same checkbox + legal calls as the original inline gate    */
/* -------------------------------------------------------------------------- */
export interface WelcomeConsentDialogProps {
  open: boolean;
  onClose: () => void;
  termsVersion: string;
  hasInProgressCalibration: boolean;
  onboardingCompleted: boolean;
  onStartCalibration: () => void;
  onSkipToDashboard: () => void;
}

export const WelcomeConsentDialog: React.FC<WelcomeConsentDialogProps> = ({
  open,
  onClose,
  termsVersion,
  hasInProgressCalibration,
  onboardingCompleted,
  onStartCalibration,
  onSkipToDashboard,
}) => {
  const [termsChecked, setTermsChecked] = useState(false);
  const termsPolicy = getLegalPolicyById('terms');

  useEffect(() => {
    if (!open) setTermsChecked(false);
  }, [open]);

  const btnBase =
    'inline-flex items-center justify-center gap-2 w-full chamfer-sm min-h-[48px] px-4 text-sm font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Launch Vossan"
      description="One step before your HUD powers on."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4" data-testid="welcome-consent-dialog">
        <label className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-3 flex items-start gap-3 cursor-pointer min-h-[44px]">
          <input
            type="checkbox"
            data-testid="welcome-terms-checkbox"
            aria-label="I have read and accept the Terms of Service and Privacy Policy"
            checked={termsChecked}
            onChange={(e) => setTermsChecked(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
          />
          <span className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            I have read and accept the Terms of Service (v{termsPolicy?.version ?? termsVersion}) and acknowledge the
            Privacy Policy. Accepting does not upload local data or enable optional cloud, AI, or ad features.
          </span>
        </label>
        <ul className="flex flex-wrap gap-2" aria-label="Policies">
          <li>
            <Link
              to="/legal/terms"
              className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-3 chamfer-xs border border-[var(--border-subtle)] text-sm font-medium text-[var(--accent-strong)] hover:border-[var(--border-strong)]"
            >
              Terms of Service
            </Link>
          </li>
          <li>
            <Link
              to="/legal/privacy"
              className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-3 chamfer-xs border border-[var(--border-subtle)] text-sm font-medium text-[var(--accent-strong)] hover:border-[var(--border-strong)]"
            >
              Privacy Policy
            </Link>
          </li>
        </ul>
        <div className="grid gap-2">
          <button
            type="button"
            disabled={!termsChecked}
            onClick={onStartCalibration}
            data-testid="welcome-start-calibration"
            className={`${btnBase} hud-sheen bg-[var(--accent-primary)] text-[var(--accent-ink)] border border-[var(--accent-primary)] hover:bg-[var(--accent-hover)]`}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            {hasInProgressCalibration ? 'Accept & resume calibration' : 'Accept & start calibration'}
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!termsChecked}
            onClick={onSkipToDashboard}
            data-testid="welcome-skip-dashboard"
            className={`${btnBase} bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]`}
          >
            {onboardingCompleted ? 'Accept & return to dashboard' : 'Accept & open dashboard'}
          </button>
        </div>
      </div>
    </Dialog>
  );
};
