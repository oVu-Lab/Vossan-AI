import type { WxTierCode } from '../stageBridge';

export interface InitialQualityEnv {
  search: string;
  reducedMotion: boolean;
  vfxAttr?: string | null;
  storedVfx?: string | null;
  saveData?: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  rendererString?: string;
  devicePixelRatio?: number;
  isMobileViewport?: boolean;
}

export interface ResolvedQuality {
  tier: WxTierCode;
  dpr: number;
  renderScale: number;
  bloomLevels: number;
  maxSparks: number;
  governorEnabled: boolean;
  verifyMode: boolean;
  isSoftwareRenderer: boolean;
}

export const SOFTWARE_RENDERER_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

const DPR_LADDER = [2.0, 1.5, 1.0, 0.75] as const;
const TIER_ORDER: readonly WxTierCode[] = ['t0p', 't0s', 't1', 't2', 't3'];
const EMA_ALPHA = 2 / 91;
const STEP_DOWN_THRESHOLD_MS = 18;
const DEMAND_ONLY_THRESHOLD_MS = 40;
const STEP_UP_THRESHOLD_MS = 11;
const STEP_DOWN_HYSTERESIS_MS = 1000;
const DEMAND_ONLY_HYSTERESIS_MS = 1500;
const STEP_UP_HOLD_MS = 5000;

function clampDpr(rawDpr?: number): number {
  const value = typeof rawDpr === 'number' && Number.isFinite(rawDpr) ? rawDpr : 1;
  return Math.min(2.0, Math.max(0.75, value));
}

function resolvePreferenceTier(prefRaw: string): WxTierCode {
  const normalized = prefRaw.trim().toLowerCase();
  if (normalized === 'lite') return 't1';
  if (normalized === 'overdrive') return 't3';
  return 't2';
}

function getBloomLevels(tier: WxTierCode): number {
  return tier === 't2' || tier === 't3' ? 2 : 0;
}

function getMaxSparks(tier: WxTierCode, isMobile: boolean): number {
  if (tier === 't0s' || tier === 't0p') return 0;
  if (tier === 't1') return 18;
  if (tier === 't2') return 36;
  return isMobile ? 36 : 72;
}

export function resolveInitialQuality(env: InitialQualityEnv): ResolvedQuality {
  const params = new URLSearchParams(env.search);
  const isMobile = Boolean(env.isMobileViewport);
  const isSoftwareRenderer = Boolean(env.rendererString && SOFTWARE_RENDERER_RE.test(env.rendererString));

  let tier: WxTierCode;
  let dpr: number;
  const renderScale = 1;
  let governorEnabled: boolean;
  let verifyMode = false;

  if (params.get('wxverify') === '1') {
    const rawTier = params.get('wxtier');
    tier = rawTier === 't1' || rawTier === 't2' || rawTier === 't3' ? rawTier : 't2';
    dpr = 1;
    verifyMode = true;
    governorEnabled = false;
  } else if (params.get('vfx') === 'off' || env.reducedMotion) {
    tier = 't0s';
    dpr = clampDpr(env.devicePixelRatio);
    governorEnabled = false;
  } else {
    const preference = env.vfxAttr || env.storedVfx || 'standard';
    tier = resolvePreferenceTier(preference);
    const isLowSpec =
      typeof env.hardwareConcurrency === 'number' &&
      typeof env.deviceMemory === 'number' &&
      env.hardwareConcurrency <= 4 &&
      env.deviceMemory <= 4;
    if (tier !== 't1' && (env.saveData || isLowSpec || isSoftwareRenderer)) {
      tier = 't1';
    }
    if (isSoftwareRenderer) {
      dpr = 1;
      // Preserve one physical sample per CSS pixel; the scheduler lowers cadence instead.
    } else {
      dpr = clampDpr(env.devicePixelRatio);
    }
    governorEnabled = !isSoftwareRenderer;
  }

  return {
    tier,
    dpr,
    renderScale,
    bloomLevels: getBloomLevels(tier),
    maxSparks: getMaxSparks(tier, isMobile),
    governorEnabled,
    verifyMode,
    isSoftwareRenderer,
  };
}

export interface QualityGovernorOptions {
  tier: WxTierCode;
  dpr: number;
  enabled?: boolean;
  governorEnabled?: boolean;
}

export interface FrameRecordResult {
  changed: boolean;
  tier: WxTierCode;
  dpr: number;
  demandOnly: boolean;
  emaMs: number;
}

export class QualityGovernor {
  tier: WxTierCode;
  dpr: number;
  emaMs = 0;
  demandOnly = false;
  belowStepUpMs = 0;
  private readonly enabled: boolean;
  private readonly ceiling: WxTierCode;
  private aboveStepDownMs = 0;
  private aboveDemandOnlyMs = 0;
  private lastTimestampMs: number | null = null;

  constructor(opts: QualityGovernorOptions) {
    this.tier = opts.tier;
    this.ceiling = opts.tier;
    this.dpr = clampDpr(opts.dpr);
    this.enabled = opts.enabled ?? opts.governorEnabled ?? true;
  }

  recordFrame(frameMs: number, nowMs: number): FrameRecordResult {
    const dtMs = this.lastTimestampMs === null ? 0 : Math.max(0, nowMs - this.lastTimestampMs);
    this.lastTimestampMs = nowMs;
    this.emaMs = this.emaMs === 0 ? frameMs : this.emaMs + EMA_ALPHA * (frameMs - this.emaMs);
    if (!this.enabled) {
      return { changed: false, tier: this.tier, dpr: this.dpr, demandOnly: this.demandOnly, emaMs: this.emaMs };
    }

    let changed = false;
    if (this.emaMs > STEP_DOWN_THRESHOLD_MS) {
      this.aboveStepDownMs += dtMs;
      this.belowStepUpMs = 0;
      if (this.aboveStepDownMs >= STEP_DOWN_HYSTERESIS_MS) {
        const idx = DPR_LADDER.indexOf(this.dpr as (typeof DPR_LADDER)[number]);
        const nextDpr = idx >= 0 && idx < DPR_LADDER.length - 1 ? DPR_LADDER[idx + 1] : null;
        if (nextDpr !== null && this.dpr > 0.75) {
          this.dpr = nextDpr;
          this.aboveStepDownMs = 0;
          changed = true;
        } else if (this.tier === 't3' || this.tier === 't2') {
          this.tier = TIER_ORDER[TIER_ORDER.indexOf(this.tier) - 1];
          this.aboveStepDownMs = 0;
          changed = true;
        }
      }
    } else {
      this.aboveStepDownMs = 0;
    }

    if (this.tier === 't1' && !this.demandOnly && this.emaMs > DEMAND_ONLY_THRESHOLD_MS) {
      this.aboveDemandOnlyMs += dtMs;
      if (this.aboveDemandOnlyMs >= DEMAND_ONLY_HYSTERESIS_MS) {
        this.demandOnly = true;
        this.aboveDemandOnlyMs = 0;
        changed = true;
      }
    } else {
      this.aboveDemandOnlyMs = 0;
    }

    if (this.emaMs < STEP_UP_THRESHOLD_MS) {
      this.belowStepUpMs += dtMs;
      if (this.belowStepUpMs >= STEP_UP_HOLD_MS) {
        if (this.demandOnly) {
          this.demandOnly = false;
          this.belowStepUpMs = 0;
          changed = true;
        } else if (TIER_ORDER.indexOf(this.tier) < TIER_ORDER.indexOf(this.ceiling)) {
          this.tier = TIER_ORDER[TIER_ORDER.indexOf(this.tier) + 1];
          this.belowStepUpMs = 0;
          changed = true;
        } else if (this.dpr < 2.0) {
          const idx = DPR_LADDER.indexOf(this.dpr as (typeof DPR_LADDER)[number]);
          this.dpr = idx > 0 ? DPR_LADDER[idx - 1] : 2.0;
          this.belowStepUpMs = 0;
          changed = true;
        }
      }
    } else {
      this.belowStepUpMs = 0;
    }

    return { changed, tier: this.tier, dpr: this.dpr, demandOnly: this.demandOnly, emaMs: this.emaMs };
  }
}
