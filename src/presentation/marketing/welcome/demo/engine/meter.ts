import { getLevelFromXp, getXpPctFromXp } from './ledger';

const easeOut = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

export function meterFrame(from: number, to: number, ceremony: boolean, ms: number) {
  const level = getLevelFromXp(to);
  const pct = getXpPctFromXp(to);
  const before = getLevelFromXp(from);
  const cross = ceremony && before < level;
  const finish = { level, fill: pct, trail: pct, peak: false, done: true };
  if (to <= from || (before !== level && !cross)) return finish;
  if (cross && ms >= 410) {
    if (ms < 580) return { level: before, fill: 100, trail: 100, peak: true, done: false };
    if (pct === 0 || ms >= 940) return finish;
    return { ...finish, fill: pct * easeOut((ms - 580) / 360), done: false };
  }
  if (ms >= 540) return finish;
  const start = getXpPctFromXp(from);
  const end = cross ? 100 : pct;
  const fill = start + (end - start) * easeOut((ms - 65) / (cross ? 345 : 475));
  return { level: before, fill, trail: end, peak: false, done: false };
}
