import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react';
import { useModalFocus } from './modalFocus';
import { INSTRUMENT_EASE, MOTION_TRANSITIONS, useReducedMotionSafe } from './motion';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: 'right' | 'bottom';
  fullScreen?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/** Glass side/bottom sheet: focus-trapped, Esc closes, rubber-band drag resistance, focus restored on close. */
export const Sheet: React.FC<SheetProps> = ({ open, onClose, title, side = 'right', fullScreen = false, maxWidthClass, children }) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const reducedMotion = useReducedMotionSafe();
  const dragControls = useDragControls();
  useModalFocus(open, panelRef, onClose);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (side === 'bottom') {
      if (info.offset.y > 72 || info.velocity.y > 420) onClose();
    } else {
      if (info.offset.x > 72 || info.velocity.x > 420) onClose();
    }
  };

  const offscreen =
    side === 'right'
      ? { x: 20, opacity: 0.4, clipPath: 'inset(0% 0% 0% 100%)' }
      : { y: 20, opacity: 0.4, clipPath: 'inset(100% 0% 0% 0%)' };
  const dragEnabled = !reducedMotion && !fullScreen;
  const overlay = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="hud-sheet"
          className="pointer-events-auto fixed inset-0 z-[70] bg-black/60"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.fast}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={reducedMotion ? { opacity: 0 } : offscreen}
            animate={
              reducedMotion
                ? { opacity: 1 }
                : { x: 0, y: 0, opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', transitionEnd: { clipPath: 'none' } }
            }
            exit={reducedMotion ? { opacity: 0 } : offscreen}
            transition={reducedMotion ? { duration: 0.12 } : { duration: 0.18, ease: INSTRUMENT_EASE }}
            drag={dragEnabled ? (side === 'bottom' ? 'y' : 'x') : false}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={side === 'bottom' ? { top: 0, bottom: 0 } : { left: 0, right: 0 }}
            dragElastic={side === 'bottom' ? { top: 0.08, bottom: 0.42 } : { left: 0.08, right: 0.42 }}
            dragMomentum={false}
            onDragEnd={dragEnabled ? handleDragEnd : undefined}
            className={`pointer-events-auto absolute flex flex-col p-4 gap-3 border-[var(--border-strong)] shadow-[var(--shadow-elevated)] ${
              fullScreen
                ? 'inset-0 h-full w-full pt-safe pb-safe'
                : side === 'right'
                ? `top-0 right-0 h-full border-l ${maxWidthClass ?? 'w-[min(86vw,360px)]'} pt-safe pb-safe`
                : 'left-0 right-0 bottom-0 border-t max-h-[85dvh] pb-safe-bottom'
            }`}
            style={{ position: 'absolute', backgroundColor: 'var(--surface-panel)', borderRadius: 0 }}
          >
            <span
              aria-hidden="true"
              className="mecha-dialog-blade pointer-events-none absolute top-0 left-0 right-0 h-[2px]"
              style={{ background: 'linear-gradient(90deg, var(--endfield-accent, var(--accent-primary)) 0%, transparent 78%)' }}
            />
            <div
              onPointerDown={(e) => {
                if (!dragEnabled || e.pointerType === 'mouse') return;
                if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
                dragControls.start(e);
              }}
              className={dragEnabled ? 'touch-none' : undefined}
            >
              {side === 'bottom' && !fullScreen && (
                <div aria-hidden="true" className="mx-auto -mt-1.5 mb-2 h-1 w-10 bg-[var(--border-strong)]/70" />
              )}
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--accent-primary)]" />
                <h2 id={titleId} className="hud-micro text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  {title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return typeof document === 'undefined' ? overlay : createPortal(overlay, document.body);
};
