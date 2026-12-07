import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useModalFocus } from './modalFocus';
import { MOTION_TRANSITIONS, useReducedMotionSafe } from './motion';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: 'right' | 'bottom';
  fullScreen?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/** Glass side/bottom sheet: focus-trapped, Esc closes, focus restored on close. */
export const Sheet: React.FC<SheetProps> = ({ open, onClose, title, side = 'right', fullScreen = false, maxWidthClass, children }) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const reducedMotion = useReducedMotionSafe();
  useModalFocus(open, panelRef, onClose);

  const offscreen = side === 'right' ? { x: '100%' } : { y: '100%' };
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
            animate={reducedMotion ? { opacity: 1 } : { x: 0, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : offscreen}
            transition={reducedMotion ? { duration: 0.12 } : { duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className={`hud-glass pointer-events-auto absolute flex flex-col p-4 gap-3 ${
              fullScreen
                ? 'inset-0 h-full w-full pt-safe pb-safe'
                : side === 'right'
                ? `top-0 right-0 h-full ${maxWidthClass ?? 'w-[min(86vw,360px)]'} pt-safe pb-safe`
                : 'left-0 right-0 bottom-0 max-h-[85dvh] pb-safe-bottom'
            }`}
            style={{ position: 'absolute', backgroundColor: 'var(--surface-panel)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id={titleId} className="hud-micro text-[var(--accent-strong)]">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center chamfer-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return typeof document === 'undefined' ? overlay : createPortal(overlay, document.body);
};
