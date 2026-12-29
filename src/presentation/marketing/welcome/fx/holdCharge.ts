import { welcomeClock } from '../clock';
import { setCoreState } from '../stageBridge';

const HOLD_START_MS = 120, HOLD_FULL_MS = 720, CANCEL_MOVE_PX = 12;

/**
 * T4 hold-to-charge enhancement for `welcome-launch` (120..720ms -> q in [0,1]).
 * Locks visually at q=1 WITHOUT calling onIgnite(); native click remains the sole launch trigger.
 */
export function attachHoldCharge(button: HTMLElement, _onIgnite: () => void): () => void {
  if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {};
  let rafId = 0, downAt = 0, downX = 0, downY = 0, active = false, locked = false, suppressClickSeq = 0, gestureSeq = 0;

  const resetVisual = (clearLock = true) => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0; active = false;
    button.style.setProperty('--wx-charge', '0');
    button.removeAttribute('data-wx-charging');
    if (clearLock) { locked = false; button.removeAttribute('data-wx-charge-locked'); }
    setCoreState({ charge: 0 });
  };
  const cancelGesture = () => {
    if (!active && !locked) return;
    suppressClickSeq = gestureSeq;
    resetVisual(true);
    window.setTimeout(() => { if (suppressClickSeq === gestureSeq) suppressClickSeq = 0; }, 120);
  };
  const step = () => {
    if (!active) return;
    const elapsed = welcomeClock.now() - downAt;
    if (elapsed >= HOLD_START_MS) {
      const q = Math.min(1, (elapsed - HOLD_START_MS) / (HOLD_FULL_MS - HOLD_START_MS));
      button.setAttribute('data-wx-charging', 'true');
      button.style.setProperty('--wx-charge', q.toFixed(3));
      setCoreState({ charge: q });
      if (q >= 1) { locked = true; active = false; rafId = 0; button.setAttribute('data-wx-charge-locked', 'true'); return; }
    }
    rafId = requestAnimationFrame(step);
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    gestureSeq += 1; suppressClickSeq = 0;
    downAt = welcomeClock.now(); downX = e.clientX; downY = e.clientY;
    active = true; locked = false;
    rafId = requestAnimationFrame(step);
  };
  const onMove = (e: PointerEvent) => { if (active && Math.hypot(e.clientX - downX, e.clientY - downY) > CANCEL_MOVE_PX) cancelGesture(); };
  const onUp = () => { if (active || locked) resetVisual(true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cancelGesture(); };
  const onClickCapture = (e: MouseEvent) => {
    if (suppressClickSeq && suppressClickSeq === gestureSeq) { suppressClickSeq = 0; e.preventDefault(); e.stopPropagation(); }
  };

  button.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('pointercancel', cancelGesture, { passive: true });
  window.addEventListener('scroll', cancelGesture, { passive: true });
  window.addEventListener('blur', cancelGesture);
  window.addEventListener('keydown', onKey);
  button.addEventListener('click', onClickCapture, { capture: true });
  return () => {
    resetVisual(true);
    button.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', cancelGesture);
    window.removeEventListener('scroll', cancelGesture);
    window.removeEventListener('blur', cancelGesture);
    window.removeEventListener('keydown', onKey);
    button.removeEventListener('click', onClickCapture, true);
  };
}
