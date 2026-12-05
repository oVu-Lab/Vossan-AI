import React, { useEffect, useId, useRef } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { AdPlacementId, AdProviderAdapter } from '../../domain/adContracts';
import { CornerBrackets } from './hud';
import { DIALOG_VARIANTS, MOTION_TRANSITIONS, useReducedMotionSafe } from './motion';
import { playInterfaceSound } from './sound';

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
    'inline-flex items-center justify-center gap-1.5 font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.985] select-none';
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'chamfer-sm bg-[var(--accent-primary)] text-[var(--accent-ink)] font-semibold border border-[var(--accent-primary)] hover:bg-[var(--accent-hover)] shadow-[var(--shadow-subtle)]',
    secondary:
      'chamfer-xs bg-[var(--surface-elevated)] text-[var(--ink-primary)] border border-[var(--border-strong)] hud-interactive',
    ghost:
      'chamfer-xs bg-transparent text-[var(--ink-secondary)] border border-transparent hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] hover:border-[var(--border-subtle)]',
    danger:
      'chamfer-sm bg-[var(--state-danger)] text-white font-semibold border border-[var(--state-danger)] hover:opacity-90',
  };
  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'text-[11px] px-2.5 py-0.5 min-h-[44px] sm:min-h-[26px] tracking-[0.02em]',
    md: 'text-xs px-3 py-1 min-h-[40px] sm:min-h-[30px] tracking-[0.01em]',
    lg: 'text-xs px-3.5 py-1.5 min-h-[44px] sm:min-h-[34px] tracking-[0.02em]',
  };

  const handleClick: React.MouseEventHandler<HTMLButtonElement> = (e) => {
    if (variant === 'primary') {
      playInterfaceSound('confirm');
    }
    onClick?.(e);
  };

  return (
    <button
      type={type}
      onClick={handleClick}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {children}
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
    <div className="flex flex-col gap-0.5">
      {label && (
        <label htmlFor={inputId} className="text-[10px] font-mono tracking-[0.08em] uppercase text-[var(--ink-secondary)]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={describedBy}
        className={`w-full chamfer-xs border bg-[var(--surface-elevated)] px-2.5 py-1 text-sm sm:text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors min-h-[38px] sm:min-h-[30px] focus:outline-none ${
          error
            ? 'border-[var(--state-danger)]'
            : 'border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:bg-[var(--surface-hover)]'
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
    <div className="flex flex-col gap-0.5">
      {label && (
        <label htmlFor={inputId} className="text-[10px] font-mono tracking-[0.08em] uppercase text-[var(--ink-secondary)]">
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={describedBy}
        className={`w-full chamfer-xs border bg-[var(--surface-elevated)] px-2.5 py-1.5 text-sm sm:text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:outline-none ${
          error
            ? 'border-[var(--state-danger)]'
            : 'border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:bg-[var(--surface-hover)]'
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
        className={`w-full chamfer-xs border bg-[var(--surface-elevated)] px-2.5 py-1 text-sm sm:text-xs text-[var(--ink-primary)] min-h-[38px] sm:min-h-[30px] focus:outline-none ${
          error
            ? 'border-[var(--state-danger)]'
            : 'border-[var(--border-subtle)] focus:border-[var(--accent-primary)]'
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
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
            className={`relative w-full ${maxWidthClass} max-h-[90dvh] sm:max-h-[86dvh] overflow-y-auto overscroll-contain hud-surface chamfer-md p-3 sm:p-3.5 pb-safe shadow-[var(--shadow-elevated)]`}
          >
            <CornerBrackets size={8} />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 right-4 h-[1px]"
              style={{
                background: 'linear-gradient(90deg, var(--accent-primary) 0%, transparent 72%)',
                opacity: 0.78,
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
                className="min-h-[32px] min-w-[32px] flex items-center justify-center chamfer-xs border border-transparent text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors shrink-0"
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
      className="inline-flex items-center gap-0.5 chamfer-xs bg-[var(--surface-subtle)] p-0.5 border border-[var(--border-subtle)] max-w-full overflow-x-auto"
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
            className={`relative px-2 py-0.5 text-[10px] font-mono tracking-[0.06em] uppercase chamfer-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] sm:min-h-[25px] ${
              isSelected
                ? 'text-[var(--ink-primary)] font-semibold'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {isSelected && (
              <motion.span
                layoutId={`seg-tab-${groupId}`}
                transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.fast}
                className="absolute inset-0 chamfer-xs bg-[var(--surface-elevated)] border border-[var(--accent-primary)]/50 shadow-[var(--shadow-subtle)]"
                aria-hidden="true"
              />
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
    <div className="relative flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-2.5 border-b border-[var(--border-subtle)]">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[-1px] left-0 w-24 h-[1.5px]"
        style={{
          background: 'linear-gradient(90deg, var(--accent-primary) 0%, transparent 100%)',
          opacity: 0.8,
        }}
      />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h1 className="font-display text-base sm:text-lg lg:text-[20px] font-bold tracking-tight text-[var(--ink-primary)] leading-tight">
            {reducedMotion ? (
              title
            ) : (
              words.map((word, index) => (
                <motion.span
                  key={`${title}-${index}`}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.16,
                    delay: index * 0.04,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="inline-block mr-[0.24em] last:mr-0"
                >
                  {word}
                </motion.span>
              ))
            )}
          </h1>
          {kicker && (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono tracking-[0.12em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              <span aria-hidden="true" className="text-[var(--border-strong)]">/</span>
              {kicker}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)] max-w-3xl leading-snug">
            {subtitle}
          </p>
        )}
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
  <div className="flex items-center justify-between gap-2 mb-2">
    <div className="min-w-0">
      <h2 className="font-display text-[13px] sm:text-sm font-semibold tracking-tight text-[var(--ink-primary)] leading-snug">
        {title}
      </h2>
      {subtitle && <p className="text-[11px] text-[var(--ink-muted)] leading-tight mt-0.5">{subtitle}</p>}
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
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}> = ({ icon, title, description, action, compact = false, className = '' }) => (
  <div
    className={`relative flex flex-col items-center justify-center text-center ${compact ? 'py-3 px-3.5' : 'py-5 px-4'} hud-surface chamfer-sm border-dashed ${className}`}
  >
    <CornerBrackets size={6} />
    {icon && <div className="mb-1.5 text-[var(--accent-primary)]">{icon}</div>}
    <h3 className="font-display text-xs sm:text-[13px] font-semibold text-[var(--ink-primary)]">{title}</h3>
    {description && <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)] max-w-sm leading-snug">{description}</p>}
    {action && <div className="mt-2.5">{action}</div>}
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
