import { welcomeClock } from '../clock';

const OPENING_KEY = 'vossan.welcome.opening.v1', OPENING_DURATION_MS = 650;
const isVerify = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('wxverify') === '1';
const isReduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * <= 650ms opening ignition (0-100 seam, 100-340 8px plate shift, 340-560 align, 650 cutoff).
 * Registers with welcomeClock so stepTo(t) seeks WAAPI animations deterministically.
 */
export function initOpeningSequence(root: HTMLElement): () => void {
  if (typeof window === 'undefined' || isReduced()) return () => {};
  const verify = isVerify();
  if (!verify) { try { if (window.sessionStorage.getItem(OPENING_KEY) === '1') return () => {}; } catch { /* ignore */ } }
  const scan = root.querySelector<HTMLElement>('[data-wx-scanline]');
  const sweep = root.querySelector<HTMLElement>('[data-wx-sweep]');
  const anims: Animation[] = [];
  const ease = 'cubic-bezier(0.16, 1, 0.3, 1)';
  if (scan && typeof scan.animate === 'function') {
    anims.push(scan.animate(
      [{ transform: 'scaleX(0.06) translateY(0px)', opacity: 0.9 }, { transform: 'scaleX(1) translateY(8px)', opacity: 0.72, offset: 0.7 }, { transform: 'scaleX(1) translateY(8px)', opacity: 0 }],
      { duration: 240, delay: 100, easing: ease, fill: 'forwards' },
    ));
  }
  if (sweep && typeof sweep.animate === 'function') {
    anims.push(sweep.animate(
      [{ transform: 'translateX(-110%) skewX(-16deg)', opacity: 0 }, { transform: 'translateX(0%) skewX(-16deg)', opacity: 0.18, offset: 0.5 }, { transform: 'translateX(120%) skewX(-16deg)', opacity: 0 }],
      { duration: 220, delay: 340, easing: ease, fill: 'forwards' },
    ));
  }
  const unseek = welcomeClock.registerVerifySeekable((tMs) => {
    const clamped = Math.max(0, Math.min(OPENING_DURATION_MS, tMs));
    for (const a of anims) { a.pause(); a.currentTime = clamped; }
  });
  let finished = false;
  const cleanup = () => {
    window.removeEventListener('pointerdown', finishAll);
    window.removeEventListener('keydown', finishAll);
    window.removeEventListener('scroll', finishAll);
  };
  const finishAll = () => {
    if (finished) return;
    finished = true;
    for (const a of anims) { try { a.finish(); } catch { a.cancel(); } }
    if (!verify) { try { window.sessionStorage.setItem(OPENING_KEY, '1'); } catch { /* ignore */ } }
    cleanup();
  };
  if (verify) return () => { unseek(); for (const a of anims) a.cancel(); };
  window.addEventListener('pointerdown', finishAll, { passive: true, once: true });
  window.addEventListener('keydown', finishAll, { passive: true, once: true });
  window.addEventListener('scroll', finishAll, { passive: true, once: true });
  const endTimer = window.setTimeout(finishAll, OPENING_DURATION_MS);
  return () => { window.clearTimeout(endTimer); cleanup(); unseek(); for (const a of anims) a.cancel(); };
}
