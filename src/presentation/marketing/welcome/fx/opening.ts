import { emitStageImpact } from '../stageBridge';

const OPENING_SESSION_KEY = 'vossan.welcome.opening.v1';

function isVerifyMode(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('wxverify') === '1';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Orchestrates the <= 1.6s cinematic Hangar Bay opening sequence via Web Animations API
 * so `window.__wxStage.stepTo(t)` deterministically seeks DOM shutters, scan line, light
 * sweep, and ghost `00` numeral alongside WebGL2. Never sets H1 opacity to 0 or blocks input.
 */
export function initOpeningSequence(root: HTMLElement): () => void {
  if (typeof window === 'undefined' || prefersReducedMotion()) return () => {};

  const verifyMode = isVerifyMode();
  if (!verifyMode) {
    try {
      if (window.sessionStorage.getItem(OPENING_SESSION_KEY) === '1') return () => {};
    } catch {
      /* ignore storage restrictions */
    }
  }

  const topShutter = root.querySelector<HTMLElement>('[data-wx-shutter="top"]');
  const botShutter = root.querySelector<HTMLElement>('[data-wx-shutter="bottom"]');
  const scanLine = root.querySelector<HTMLElement>('[data-wx-scanline]');
  const lightSweep = root.querySelector<HTMLElement>('[data-wx-sweep]');
  const ghostIdx = document.querySelector<HTMLElement>('[data-wx-ghost-numeral]');

  const animations: Animation[] = [];
  const hydraulic = 'cubic-bezier(0.65, 0, 0.35, 1)';
  const snap = 'cubic-bezier(0.2, 0, 0, 1)';

  // 0..320ms: top/bottom framing shutters retract cleanly (<= 8vh desktop, 44px mobile)
  if (topShutter && typeof topShutter.animate === 'function') {
    animations.push(
      topShutter.animate(
        [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }],
        { duration: 320, easing: hydraulic, fill: 'forwards' },
      ),
    );
  }
  if (botShutter && typeof botShutter.animate === 'function') {
    animations.push(
      botShutter.animate(
        [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }],
        { duration: 320, easing: hydraulic, fill: 'forwards' },
      ),
    );
  }

  // 0..360ms: cobalt scanline expands from center and fades out
  if (scanLine && typeof scanLine.animate === 'function') {
    animations.push(
      scanLine.animate(
        [
          { transform: 'scaleX(0.08)', opacity: 0.95 },
          { transform: 'scaleX(1)', opacity: 0.85, offset: 0.65 },
          { transform: 'scaleX(1)', opacity: 0 },
        ],
        { duration: 360, easing: snap, fill: 'forwards' },
      ),
    );
  }

  // 420..1100ms: directional key light sweep across the hangar deck
  if (lightSweep && typeof lightSweep.animate === 'function') {
    animations.push(
      lightSweep.animate(
        [
          { transform: 'translateX(-110%) skewX(-12deg)', opacity: 0 },
          { transform: 'translateX(-20%) skewX(-12deg)', opacity: 0.24, offset: 0.35 },
          { transform: 'translateX(120%) skewX(-12deg)', opacity: 0 },
        ],
        { duration: 680, delay: 420, easing: hydraulic, fill: 'forwards' },
      ),
    );
  }

  // 1100..1580ms: ghost numeral `00` settles into position (never hidden permanently)
  if (ghostIdx && typeof ghostIdx.animate === 'function') {
    animations.push(
      ghostIdx.animate(
        [
          { transform: 'translateX(28px)', opacity: 0.12 },
          { transform: 'translateX(0px)', opacity: 1 },
        ],
        { duration: 480, delay: 980, easing: snap, fill: 'forwards' },
      ),
    );
  }

  let finished = false;
  let impactTimer = 0;

  const markPlayed = () => {
    if (verifyMode) return;
    try {
      window.sessionStorage.setItem(OPENING_SESSION_KEY, '1');
    } catch {
      /* ignore */
    }
  };

  const finishAll = () => {
    if (finished) return;
    finished = true;
    if (impactTimer) window.clearTimeout(impactTimer);
    for (const anim of animations) {
      try {
        anim.finish();
      } catch {
        anim.cancel();
      }
    }
    markPlayed();
    cleanupListeners();
  };

  const cleanupListeners = () => {
    window.removeEventListener('pointerdown', finishAll);
    window.removeEventListener('keydown', finishAll);
    window.removeEventListener('scroll', finishAll);
  };

  if (!verifyMode) {
    impactTimer = window.setTimeout(() => {
      if (!finished) {
        emitStageImpact({ kind: 'impact', originX: 0.72, originY: 0.52, tone: 'cobalt', intensity: 0.55 });
      }
    }, 320);

    window.addEventListener('pointerdown', finishAll, { passive: true, once: true });
    window.addEventListener('keydown', finishAll, { passive: true, once: true });
    window.addEventListener('scroll', finishAll, { passive: true, once: true });

    const endTimer = window.setTimeout(finishAll, 1600);
    return () => {
      window.clearTimeout(endTimer);
      if (impactTimer) window.clearTimeout(impactTimer);
      cleanupListeners();
      for (const anim of animations) anim.cancel();
    };
  }

  return () => {
    for (const anim of animations) anim.cancel();
  };
}
