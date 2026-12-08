import React, { useEffect, useId, useRef } from 'react';
import { AlertTriangle, Crosshair, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { AdPlacementId, AdProviderAdapter } from '../../domain/adContracts';
import { CornerBrackets } from './CornerBrackets';
import { DIALOG_VARIANTS, MOTION_TRANSITIONS, useReducedMotionSafe } from './motion';
import { playInterfaceSound } from './sound';
import { triggerHudBurst } from '../effects/triggerHudBurst';

/* -------------------------------------------------------------------------- */
/* Button                                                                     */
/* -------------------------------------------------------------------------- */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  onClick,
  children,
  ...rest
}) => {
  const base =
    'group mecha-btn inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed select-none';
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'mecha-btn-primary hud-sheen font-semibold tracking-[0.01em]',
    secondary: 'mecha-btn-secondary font-medium',
    ghost: 'mecha-btn-ghost font-medium',
    danger: 'mecha-btn-danger font-semibold tracking-[0.01em]',
  };
  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'text-xs px-3 py-1 min-h-[44px] sm:min-h-[28px]',
    md: 'text-[13px] px-4 py-1.5 min-h-[44px] sm:min-h-[36px]',
    lg: 'text-sm px-5 py-2 min-h-[44px] sm:min-h-[42px]',
  };

  const handleClick: React.MouseEventHandler<HTMLButtonElement> = (e) => {
    if (variant === 'primary') {
      playInterfaceSound('confirm');
      if (typeof document !== 'undefined' && !document.hidden) {
        const level = (document.documentElement.dataset.hudIntensity as 'minimal' | 'standard' | 'max' | undefined) ?? 'standard';
        const prefersReduced =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (level !== 'minimal' && !prefersReduced) {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = e.clientX > 0 ? e.clientX : rect.left + rect.width / 2;
          const y = e.clientY > 0 ? e.clientY : rect.top + rect.height / 2;
          triggerHudBurst({ x, y, color: '#2CE8FF', count: 14, intensity: level });
          const btnEl = e.currentTarget;
          btnEl.classList.remove('mecha-btn-surge');
          void btnEl.offsetWidth;
          btnEl.classList.add('mecha-btn-surge');
          window.setTimeout(() => btnEl.classList.remove('mecha-btn-surge'), 220);
        }
      }
    }
    onClick?.(e);
  };

  return (
    <button
      type={type}
      onClick={handleClick}
      className={`${base} ${variants[variant]} ${sizes[size]} ${
        variant === 'primary' ? 'pr-6' : variant === 'secondary' ? 'pl-4 pr-3.5' : ''
      } ${className}`}
      {...rest}
    >
      {variant === 'primary' && (
        <>
          {/* Left tactical armed trigger notch + tactical vermilion armed micro-pip */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[3px] top-[5px] bottom-[5px] w-[2.5px] bg-[#EFFBFF] opacity-72 transition-opacity duration-150 group-hover:opacity-100"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-[4px] top-[4px] h-[4.5px] w-[4.5px] bg-[var(--signal-tactical)] shadow-[0_0_6px_var(--signal-tactical)]"
          />
          {/* Right diagonal industrial grip hatch */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-[10px] top-[5px] bottom-[5px] w-[10px] opacity-38"
            style={{
              backgroundImage:
                'repeating-linear-gradient(-45deg, #EFFBFF 0 1.5px, transparent 1.5px 4px)',
            }}
          />
          <CornerBrackets color="#EFFBFF" size={6} snapOnHover inset={3} />
        </>
      )}
      {variant === 'secondary' && (
        <>
          {/* Machined left blade: cold brushed titanium at rest -> ignites to cryo-cyan on hover */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[2px] top-[4px] bottom-[4px] w-[3.5px] bg-[rgba(195,216,242,0.62)] dark:bg-[rgba(210,230,255,0.58)] transition-[background-color,box-shadow,opacity] duration-150 group-hover:bg-[#2CE8FF] group-hover:shadow-[0_0_10px_#2CE8FF] group-focus-visible:bg-[#2CE8FF]"
          />
          {/* Crisp top-edge metallic silver specular hairline */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[1px] left-[8px] right-[12px] h-[1.5px] opacity-85"
            style={{
              background: 'linear-gradient(90deg, rgba(240, 250, 255, 0.78) 0%, rgba(175, 198, 228, 0.22) 100%)',
            }}
          />
          {/* Right micro-chevron hardware index */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-[5px] bottom-[3px] h-[4px] w-[4px] border-r border-b border-[var(--border-strong)] opacity-75 transition-colors duration-150 group-hover:border-[var(--accent-hover)]"
          />
          <CornerBrackets color="var(--accent-hover)" size={5} snapOnHover inset={2} />
        </>
      )}
      {variant === 'ghost' && (
        <span
          aria-hidden="true"
          className="pointer-events-none font-mono text-[11px] text-[var(--ink-primary)] opacity-0 -translate-x-1 transition-[opacity,transform] duration-150 group-hover:opacity-90 group-hover:translate-x-0 group-focus-visible:opacity-90 group-focus-visible:translate-x-0"
        >
          [
        </span>
      )}
      <span className="relative z-10 inline-flex items-center justify-center gap-1.5">{children}</span>
      {variant === 'ghost' && (
        <span
          aria-hidden="true"
          className="pointer-events-none font-mono text-[11px] text-[var(--ink-primary)] opacity-0 translate-x-1 transition-[opacity,transform] duration-150 group-hover:opacity-90 group-hover:translate-x-0 group-focus-visible:opacity-90 group-focus-visible:translate-x-0"
        >
          ]
        </span>
      )}
    </button>
  );
};

/* -------------------------------------------------------------------------- */
/* Inputs & Select                                                            */
/* -------------------------------------------------------------------------- */
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input: React.FC<InputProps> = ({ label, error, hint, id, className = '', ...rest }) => {
  const autoId = useId();
  const inputId = id || (label ? `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${autoId}` : undefined);
  const messageId = `${inputId ?? autoId}-message`;
  const describedBy = error || hint ? messageId : rest['aria-describedby'];
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={describedBy}
        className={`w-full mecha-input px-3 py-1.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] min-h-[40px] sm:min-h-[34px] focus:outline-none ${
          error ? '!border-[var(--state-danger)]' : ''
        } ${className}`}
        {...rest}
      />
      {(error || hint) && (
        <p
          id={messageId}
          role={error ? 'alert' : undefined}
          className={`text-xs ${error ? 'text-[var(--state-danger)]' : 'text-[var(--ink-muted)]'}`}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
};

export interface TextAreaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const TextArea: React.FC<TextAreaProps> = ({ label, error, hint, id, className = '', ...rest }) => {
  const autoId = useId();
  const inputId = id || (label ? `textarea-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${autoId}` : undefined);
  const messageId = `${inputId ?? autoId}-message`;
  const describedBy = error || hint ? messageId : rest['aria-describedby'];
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={describedBy}
        className={`w-full mecha-input px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none ${
          error ? '!border-[var(--state-danger)]' : ''
        } ${className}`}
        {...rest}
      />
      {(error || hint) && (
        <p
          id={messageId}
          role={error ? 'alert' : undefined}
          className={`text-[10.5px] ${error ? 'text-[var(--state-danger)]' : 'text-[var(--ink-muted)]'}`}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
};

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: Array<{ value: string; label: string }>;
  error?: string;
  hint?: string;
}

export const Select: React.FC<SelectProps> = ({ label, options, error, hint, id, className = '', ...rest }) => {
  const autoId = useId();
  const selectId = id || (label ? `select-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${autoId}` : undefined);
  const messageId = `${selectId ?? autoId}-message`;
  const describedBy = error || hint ? messageId : rest['aria-describedby'];
  return (
    <div className="flex flex-col gap-0.5">
      {label && (
        <label htmlFor={selectId} className="text-[10px] font-mono tracking-[0.08em] uppercase text-[var(--ink-secondary)]">
          {label}
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={describedBy}
        className={`w-full mecha-input px-2.5 py-1 text-sm sm:text-xs text-[var(--ink-primary)] min-h-[38px] sm:min-h-[30px] focus:outline-none ${
          error ? '!border-[var(--state-danger)]' : ''
        } ${className}`}
        {...rest}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {(error || hint) && (
        <p
          id={messageId}
          role={error ? 'alert' : undefined}
          className={`text-[10.5px] ${error ? 'text-[var(--state-danger)]' : 'text-[var(--ink-muted)]'}`}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Accessible Chamfered Dialog                                                */
/* -------------------------------------------------------------------------- */
export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const activeElement = document.activeElement as HTMLElement | null;
    previouslyFocusedRef.current =
      activeElement && activeElement !== document.body && !panelRef.current?.contains(activeElement)
        ? activeElement
        : previouslyFocusedRef.current;
    if (!panelRef.current?.contains(activeElement)) {
      closeRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      previouslyFocusedRef.current = null;
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => {
        if (typeof element.getClientRects === 'function') return element.getClientRects().length > 0;
        return true;
      });
      if (focusable.length === 0) {
        event.preventDefault();
        closeRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panelRef.current?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panelRef.current?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      const restoreTarget = previouslyFocusedRef.current;
      if (restoreTarget?.isConnected) restoreTarget.focus();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="meridian-dialog-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.fast}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/82 p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseRef.current();
          }}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            variants={reducedMotion ? undefined : DIALOG_VARIANTS}
            initial={reducedMotion ? undefined : 'hidden'}
            animate={reducedMotion ? undefined : 'visible'}
            exit={reducedMotion ? undefined : 'exit'}
            className={`relative w-full ${maxWidthClass} max-h-[90dvh] sm:max-h-[86dvh] overflow-y-auto overscroll-contain mecha-frame mecha-cut-md mecha-frame-hero p-3.5 sm:p-4 pb-safe shadow-[var(--shadow-elevated)]`}
          >
            <CornerBrackets size={9} allFour inset={3} color="var(--accent-strong)" />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-[1px] left-1 right-4 h-[1px]"
              style={{
                background: 'linear-gradient(90deg, rgba(140, 197, 255, 0.62) 0%, transparent 72%)',
              }}
            />
            <div className="flex items-start justify-between gap-2.5 pb-2 border-b border-[var(--border-subtle)]">
              <div className="min-w-0">
                <h2 id={titleId} className="font-display text-sm sm:text-[15px] font-semibold tracking-tight text-[var(--ink-primary)]">
                  {title}
                </h2>
                {description && <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">{description}</p>}
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center mecha-keycap cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="pt-2.5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* Destructive Action Confirmation Dialog                                      */
/* -------------------------------------------------------------------------- */
export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  busy = false,
  onConfirm,
  onCancel,
}) => (
  <Dialog
    open={open}
    onClose={() => {
      if (!busy) onCancel();
    }}
    title={title}
    maxWidthClass="max-w-sm"
  >
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-secondary)]" role="alert">
        {description}
      </p>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy} data-testid="confirm-dialog-confirm">
          {busy ? 'Working...' : confirmLabel}
        </Button>
      </div>
    </div>
  </Dialog>
);

/* -------------------------------------------------------------------------- */
/* Segmented Tabs                                                             */
/* -------------------------------------------------------------------------- */
export interface TabItem<T extends string> {
  id: T;
  label: string;
}

export function SegmentedTabs<T extends string>({
  items,
  active,
  onChange,
  ariaLabel = 'View selector',
}: {
  items: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}) {
  const groupId = useId();
  const reducedMotion = useReducedMotionSafe();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="mecha-trough relative inline-flex items-center gap-0.5 p-1 max-w-full overflow-x-auto"
    >
      {items.map((item) => {
        const isSelected = item.id === active;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={isSelected}
            onClick={() => {
              if (!isSelected) playInterfaceSound('toggle');
              onChange(item.id);
            }}
            className={`relative px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.09em] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] sm:min-h-[26px] ${
              isSelected
                ? 'text-[var(--ink-primary)] font-semibold'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {isSelected && (
              <motion.span
                layoutId={`seg-tab-${groupId}`}
                transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.fast}
                className="mecha-trough-slider absolute inset-0"
                aria-hidden="true"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-0.5 right-2 h-[2.5px] bg-[var(--accent-primary)] shadow-[0_0_9px_var(--accent-primary)]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-[1px] left-1 right-1 h-[1px] bg-[var(--border-strong)] opacity-55"
                />
              </motion.span>
            )}
            <span className="relative z-10">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page & Section Headers                                                     */
/* -------------------------------------------------------------------------- */
export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  kicker?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, kicker, actions }) => {
  const reducedMotion = useReducedMotionSafe();
  const words = title.split(/\s+/).filter(Boolean);

  return (
    <div className="relative flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between pb-2.5 border-b border-[var(--border-subtle)] shrink-0">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[-1px] left-0 flex items-center"
      >
        <span
          className="h-[2px] w-36 sm:w-44 block"
          style={{
            background: 'linear-gradient(90deg, #1858E8 0%, #2575FF 42%, #2CE8FF 84%, rgba(239, 251, 255, 0.92) 100%)',
          }}
        />
        <span
          className="mecha-tip-pulse ml-1 h-[4px] w-[4px] bg-[#2CE8FF] shadow-[0_0_8px_#2CE8FF] shrink-0"
        />
      </span>
      <div className="min-w-0 flex items-stretch gap-2.5">
        <span
          aria-hidden="true"
          className="hidden sm:flex flex-col justify-between py-0.5 shrink-0"
        >
          <span className="block w-[3px] flex-1 bg-[var(--accent-primary)] mecha-section-blade" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h1
            aria-label={reducedMotion ? undefined : title}
            className="font-display text-lg sm:text-[22px] font-bold tracking-tight text-[var(--ink-primary)] leading-tight"
          >
            {reducedMotion ? (
              title
            ) : (
              words.map((word, index) => (
                <React.Fragment key={`${title}-${index}`}>
                {index > 0 ? ' ' : null}
                <motion.span
                  aria-hidden="true"
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.16,
                    delay: index * 0.035,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="inline-block"
                >
                  {word}
                </motion.span>
                </React.Fragment>
              ))
            )}
          </h1>
          {kicker && (
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              / {kicker}
            </span>
          )}
        </div>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)] max-w-2xl leading-snug">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {actions && <div className="flex items-center gap-1.5 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
};

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div
    className="flex items-center justify-between gap-2.5 mb-2 pb-1.5 border-b border-[var(--border-subtle)] shrink-0"
    style={{
      backgroundImage: 'repeating-linear-gradient(90deg, rgba(205, 220, 240, 0.22) 0 1px, transparent 1px 14px)',
      backgroundRepeat: 'no-repeat',
      backgroundSize: '100% 3px',
      backgroundPosition: 'bottom left',
    }}
  >
    <div className="flex items-stretch gap-2 min-w-0">
      <span
        aria-hidden="true"
        className="w-[3px] shrink-0 mecha-section-blade bg-[var(--accent-hover)] shadow-[0_0_6px_var(--accent-glow)]"
      />
      <div className="min-w-0">
        <h2 className="font-display text-[13px] sm:text-[13.5px] font-bold uppercase tracking-[0.05em] text-[var(--ink-primary)] leading-snug">
          {title}
        </h2>
        {subtitle && <p className="text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5">{subtitle}</p>}
      </div>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

/* -------------------------------------------------------------------------- */
/* Precision Calibrated SVG Progress Ring                                     */
/* -------------------------------------------------------------------------- */
export const ProgressRing: React.FC<{
  percent: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  color?: string;
}> = ({ percent, size = 64, strokeWidth = 5, label, color = 'var(--accent-primary)' }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth - 4) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r + 2}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <span className="absolute text-xs font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
        {label ?? `${Math.round(clamped)}%`}
      </span>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Empty, Error, Loading Skeleton States                                      */
/* -------------------------------------------------------------------------- */
export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  kicker?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}> = ({ icon, kicker, title, description, action, compact = false, className = '' }) => (
  <div
    className={`mecha-empty-bay relative flex flex-col items-center justify-center text-center ${compact ? 'py-2.5 px-3 gap-1' : 'py-4 px-3.5 gap-1.5'} ${className}`}
  >
    <div className="inline-flex h-7 w-7 items-center justify-center chamfer-xs border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
      {icon ?? <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />}
    </div>
    <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
      {kicker ?? 'STANDBY // AWAITING INPUT'}
    </span>
    <h3 className="font-display text-[13.5px] font-bold tracking-tight text-[var(--ink-primary)] leading-snug">{title}</h3>
    {description && (
      <p className="text-[11.5px] text-[var(--ink-secondary)] max-w-sm leading-snug">{description}</p>
    )}
    {action && <div className="mt-1">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
  action?: React.ReactNode;
}> = ({ title = 'Something went wrong', message, onRetry, action }) => (
  <div
    role="alert"
    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 chamfer-xs border border-[var(--state-danger)] bg-[var(--state-danger-soft)]"
  >
    <div className="flex items-start gap-2.5">
      <AlertTriangle className="w-4 h-4 text-[var(--state-danger)] shrink-0 mt-0.5" />
      <div>
        <p className="text-xs font-semibold text-[var(--ink-primary)]">{title}</p>
        <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5">{message}</p>
      </div>
    </div>
    {(action || onRetry) && (
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {action}
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    )}
  </div>
);

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-20 w-full' }) => (
  <div className={`animate-pulse chamfer-sm bg-[var(--surface-subtle)] border border-[var(--border-subtle)] ${className}`} />
);

/* -------------------------------------------------------------------------- */
/* Safe Markdown Renderer (Re-exported from shared MarkdownView module)       */
/* -------------------------------------------------------------------------- */
export {
  InlineMarkdown,
  MarkdownView,
  sanitizeMarkdownUrl,
  type MarkdownViewProps,
} from './MarkdownView';

/* -------------------------------------------------------------------------- */
/* Isolated Ad Slot (AdSense adapter; bypassed whenever ADS_ENABLED is false)  */
/* -------------------------------------------------------------------------- */
export const AdSlot: React.FC<{
  placementId: AdPlacementId;
  adapter: AdProviderAdapter;
}> = ({ placementId, adapter }) => {
  if (!adapter.enabled) {
    return null;
  }

  const meta = adapter.getPlacement(placementId);
  return (
    <aside
      aria-label={meta.label}
      style={{ minHeight: meta.reservedHeightPx }}
      className="mt-6"
    />
  );
};
