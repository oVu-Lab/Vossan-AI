import { emitObsidianPulse } from '../../obsidianPulse';
import { emitStageImpact, setCoreState } from '../stageBridge';

const HOLD_DURATION_MS = 650;
const HOLD_START_THRESHOLD_MS = 110;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function measurePrismTarget(): { targetX: number; targetY: number; targetCx: number; targetCy: number } {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const canvasRect = document
    .querySelector('[data-testid="monolith-canvas"]')
    ?.getBoundingClientRect();

  if (canvasRect && canvasRect.width > 0 && canvasRect.height > 0) {
    const targetCx = canvasRect.left + canvasRect.width / 2;
    const targetCy = canvasRect.top + canvasRect.height / 2;
    return {
      targetX: clamp01(targetCx / vw),
      targetY: clamp01(1 - targetCy / vh),
      targetCx,
      targetCy,
    };
  }

  const isMobile = vw < 640;
  const targetX = isMobile ? 0.50 : 0.70;
  const targetY = isMobile ? 0.30 : 0.50;
  return {
    targetX,
    targetY,
    targetCx: targetX * vw,
    targetCy: (1 - targetY) * vh,
  };
}

function measureButtonOrigin(button: HTMLElement): { originX: number; originY: number } {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const btnRect = button.getBoundingClientRect();
  if (btnRect.width > 0 && btnRect.height > 0) {
    const originCx = btnRect.left + btnRect.width / 2;
    const originCy = btnRect.top + btnRect.height / 2;
    return {
      originX: clamp01(originCx / vw),
      originY: clamp01(1 - originCy / vh),
    };
  }
  return { originX: 0.24, originY: 0.42 };
}

/**
 * Optional hold-to-charge enhancement for the primary `welcome-launch` trigger.
 * - Normal click / Enter / Space still triggers immediate ignition via the button's onClick.
 * - Holding pointer >= 110ms charges `--wx-charge` (0..1) and revs up `vxCore`.
 * - Completing the 650ms hold fires full 72° ignite + shockwave + `onIgnite()`.
 * - Releasing early after hold starts cancels cleanly back to 0 without firing.
 */
export function attachHoldCharge(button: HTMLElement, onIgnite: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return () => {};

  let rafId = 0;
  let holdStartMs = 0;
  let active = false;
  let chargingEngaged = false;
  let completedByHold = false;

  const resetVisual = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    active = false;
    chargingEngaged = false;
    button.style.setProperty('--wx-charge', '0');
    button.removeAttribute('data-wx-charging');
    setCoreState({ charge: 0 });
  };

  const step = (now: number) => {
    if (!active) return;
    const elapsed = now - holdStartMs;
    if (elapsed >= HOLD_START_THRESHOLD_MS) {
      chargingEngaged = true;
      button.setAttribute('data-wx-charging', 'true');
      const progress = Math.min(1, (elapsed - HOLD_START_THRESHOLD_MS) / (HOLD_DURATION_MS - HOLD_START_THRESHOLD_MS));
      button.style.setProperty('--wx-charge', progress.toFixed(3));
      setCoreState({ charge: progress });

      if (progress >= 1) {
        completedByHold = true;
        resetVisual();
        const { targetX, targetY, targetCx, targetCy } = measurePrismTarget();
        const { originX, originY } = measureButtonOrigin(button);
        setCoreState({ isOpen: true, igniteNonce: Date.now(), charge: 0 });
        emitObsidianPulse({ clientX: targetCx, clientY: targetCy });
        emitStageImpact({ kind: 'slash', originX, originY, targetX, targetY, tone: 'ignite', intensity: 1 });
        emitStageImpact({ kind: 'shockwave', originX: targetX, originY: targetY, tone: 'ignite', intensity: 1 });
        emitStageImpact({ kind: 'impact', originX: targetX, originY: targetY, tone: 'ignite', intensity: 0.9 });
        onIgnite();
        return;
      }
    }
    rafId = requestAnimationFrame(step);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    completedByHold = false;
    active = true;
    chargingEngaged = false;
    holdStartMs = performance.now();
    rafId = requestAnimationFrame(step);
  };

  const onPointerEnd = () => {
    if (!active) return;
    const suppressNextClick = chargingEngaged && !completedByHold;
    resetVisual();
    if (suppressNextClick) {
      const cancelClick = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      button.addEventListener('click', cancelClick, { capture: true, once: true });
      window.setTimeout(() => button.removeEventListener('click', cancelClick, true), 120);
    }
  };

  const onClickCapture = (ev: MouseEvent) => {
    if (completedByHold) {
      completedByHold = false;
      ev.preventDefault();
      ev.stopPropagation();
    }
  };

  button.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerEnd, { passive: true });
  window.addEventListener('pointercancel', onPointerEnd, { passive: true });
  button.addEventListener('click', onClickCapture, { capture: true });

  return () => {
    resetVisual();
    button.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerEnd);
    window.removeEventListener('pointercancel', onPointerEnd);
    button.removeEventListener('click', onClickCapture, true);
  };
}
