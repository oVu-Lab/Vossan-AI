import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function useModalFocus(
  open: boolean,
  panelRef: React.RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const closeRef = useRef(onClose);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const activeElement = document.activeElement as HTMLElement | null;
    const restoreTarget =
      activeElement && activeElement !== document.body && !panelRef.current?.contains(activeElement)
        ? activeElement
        : null;
    restoreRef.current = restoreTarget;
    if (!panelRef.current?.contains(activeElement)) {
      const firstFocusable = typeof panelRef.current?.querySelector === 'function'
        ? panelRef.current.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
        : undefined;
      firstFocusable?.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(
        typeof panelRef.current?.querySelectorAll === 'function'
          ? panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
          : [],
      ).filter((element) => {
        if (typeof element.getClientRects === 'function') return element.getClientRects().length > 0;
        return true;
      });

      if (focusable.length === 0) {
        event.preventDefault();
        panelRef.current?.focus();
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
      if (restoreRef.current?.isConnected) restoreRef.current.focus();
    };
  }, [open, panelRef]);
}
