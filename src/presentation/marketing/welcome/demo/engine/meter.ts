import { getLevelFromXp, getXpPctFromXp } from './ledger';

export function meterFrame(from: number, to: number, ceremony: boolean, ms: number) {
  const level = getLevelFromXp(to);
  const pct = getXpPctFromXp(to);
  const before = getLevelFromXp(from);
  const cross = ceremony && before < level;
  const finish = { level, fill: pct, trail: pct, peak: false, done: true };
  if (to <= from || (before !== level && !cross)) return finish;
  const start = getXpPctFromXp(from);
  // Hold the old level at its cap before the new level rolls into place.
  if (cross && ms >= 410) {
    if (ms < 580) return { level: before, fill: 100, trail: 100, peak: true, done: false };
    if (ms >= 940) return finish;
    const t = (ms - 580) / 360;
    return { level, fill: pct + (100 - pct) * (1 - t) ** 3, trail: pct, peak: false, done: false };
  }
  if (ms >= 540) return finish;
  const end = cross ? 100 : pct;
  const u = Math.max(0, (ms - 65) / (cross ? 345 : 475)) - 1;
  const ease = 1 + 2.55 * u ** 3 + 1.55 * u ** 2;
  return { level: before, fill: Math.min(100, start + (end - start) * ease), trail: end, peak: false, done: false };
}
