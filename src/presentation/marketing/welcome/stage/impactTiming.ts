/**
 * Photosensitivity & timing gate for Welcome v5.0 R3 impacts and waves (§2.4 / §5.4).
 * Strictly forbids `now < lastImpact` rewind bypass; only explicit reset() clears state.
 */

export const IMPACT_DURATION_MS = 16;
export const IMPACT_COOLDOWN_MS = 1800;
export const WAVE_MIN_INTERVAL_MS = 358;
export const IMPACT_MAX_UV_RADIUS = 0.211;
export const IMPACT_MAX_DELTA_Y = 0.08;

export interface ImpactRequest {
  nowMs: number;
  isT3: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  frameStable: boolean;
}

export class ImpactTimingGate {
  private lastImpactMs = -Infinity;
  private lastWaveMs = -Infinity;
  private activeImpactStartMs = -Infinity;

  canTriggerImpact(req: ImpactRequest): boolean {
    if (!req.isT3 || req.reducedMotion || req.highContrast || !req.frameStable) return false;
    if (!Number.isFinite(req.nowMs) || req.nowMs < this.lastImpactMs) return false;
    return req.nowMs - this.lastImpactMs >= IMPACT_COOLDOWN_MS;
  }

  triggerImpact(req: ImpactRequest): boolean {
    if (!this.canTriggerImpact(req)) return false;
    this.lastImpactMs = req.nowMs;
    this.activeImpactStartMs = req.nowMs;
    return true;
  }

  canTriggerWave(nowMs: number, reducedMotion: boolean): boolean {
    if (reducedMotion || !Number.isFinite(nowMs) || nowMs < this.lastWaveMs) return false;
    return nowMs - this.lastWaveMs >= WAVE_MIN_INTERVAL_MS;
  }

  triggerWave(nowMs: number, reducedMotion: boolean): boolean {
    if (!this.canTriggerWave(nowMs, reducedMotion)) return false;
    this.lastWaveMs = nowMs;
    return true;
  }

  getImpactAgeSec(nowMs: number): number {
    if (!Number.isFinite(this.activeImpactStartMs) || nowMs < this.activeImpactStartMs) return -1;
    const ageMs = nowMs - this.activeImpactStartMs;
    return ageMs >= 0 && ageMs < IMPACT_DURATION_MS ? ageMs * 0.001 : -1;
  }

  reset(): void {
    this.lastImpactMs = -Infinity;
    this.lastWaveMs = -Infinity;
    this.activeImpactStartMs = -Infinity;
  }
}

export function computeImpactUvDistance(
  uv: readonly [number, number],
  origin: readonly [number, number],
  cssW: number,
  cssH: number,
): number {
  const aspect = Math.max(1, cssW) / Math.max(1, cssH);
  const sx = Math.sqrt(aspect);
  const sy = 1 / sx;
  const dx = (uv[0] - origin[0]) * sx;
  const dy = (uv[1] - origin[1]) * sy;
  return Math.hypot(dx, dy);
}

export function limitImpactLuminanceDelta(
  preRgb: readonly [number, number, number],
  addRgb: readonly [number, number, number],
): [number, number, number] {
  const clamped: [number, number, number] = [
    Math.min(1 - preRgb[0], Math.max(0, addRgb[0])),
    Math.min(1 - preRgb[1], Math.max(0, addRgb[1])),
    Math.min(1 - preRgb[2], Math.max(0, addRgb[2])),
  ];
  const dy = 0.2126 * clamped[0] + 0.7152 * clamped[1] + 0.0722 * clamped[2];
  const scale = Math.min(1, IMPACT_MAX_DELTA_Y / Math.max(dy, 1e-6));
  return [clamped[0] * scale, clamped[1] * scale, clamped[2] * scale];
}
