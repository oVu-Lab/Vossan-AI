import { emitStageImpact, measureMonolithCenterUv } from '../stageBridge';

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
 * Orchestrates the <= 700ms Cyber-OS instant ignition sequence via Web Animations API
 * so `window.__wxStage.stepTo(t)` deterministically scrubs the scanline and optical sweep
 * alongside WebGL2. Never hides the H1 or blocks pointer input.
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

  const scanLine = root.querySelector<HTMLElement>('[data-wx-scanline]');
  const lightSweep = root.querySelector<HTMLElement>('[data-wx-sweep]');

  const animations: Animation[] = [];
  const ignitionEase = 'cubic-bezier(0.16, 1, 0.3, 1)';

  // 0..340ms: sharp ice-cyan center horizontal light-cut expands and dissolves
  if (scanLine && typeof scanLine.animate === 'function') {
    animations.push(
      scanLine.animate(
        [
          { transform: 'scaleX(0.06)', opacity: 0.95 },
          { transform: 'scaleX(1)', opacity: 0.78, offset: 0.58 },
          { transform: 'scaleX(1)', opacity: 0 },
        ],
        { duration: 340, easing: ignitionEase, fill: 'forwards' },
      ),
    );
  }

  // 60..680ms: subtle diagonal lens flare sheen sweeping across the lobby
  if (lightSweep && typeof lightSweep.animate === 'function') {
    animations.push(
      lightSweep.animate(
        [
          { transform: 'translateX(-110%) skewX(-16deg)', opacity: 0 },
          { transform: 'translateX(-12%) skewX(-16deg)', opacity: 0.2, offset: 0.36 },
          { transform: 'translateX(120%) skewX(-16deg)', opacity: 0 },
        ],
        { duration: 620, delay: 60, easing: ignitionEase, fill: 'forwards' },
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
        const { targetX, targetY } = measureMonolithCenterUv();
        emitStageImpact({ kind: 'impact', originX: targetX, originY: targetY, tone: 'cobalt', intensity: 0.48 });
      }
    }, 180);

    window.addEventListener('pointerdown', finishAll, { passive: true, once: true });
    window.addEventListener('keydown', finishAll, { passive: true, once: true });
    window.addEventListener('scroll', finishAll, { passive: true, once: true });

    const endTimer = window.setTimeout(finishAll, 720);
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
