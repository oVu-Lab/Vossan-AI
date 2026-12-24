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
  useAnamorphicStreak: boolean;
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

function getBloomLevels(tier: WxTierCode, isMobile: boolean): number {
  if (tier === 't0s' || tier === 't0p' || tier === 't1') return 0;
  if (tier === 't2') return isMobile ? 3 : 4;
  return 5;
}

function getMaxSparks(tier: WxTierCode): number {
  if (tier === 't0s' || tier === 't0p') return 0;
  if (tier === 't1') return 32;
  if (tier === 't2') return 96;
  return 128;
}

export function resolveInitialQuality(env: InitialQualityEnv): ResolvedQuality {
  const params = new URLSearchParams(env.search);
  const isMobile = Boolean(env.isMobileViewport);
  const isSoftwareRenderer = Boolean(
    env.rendererString && SOFTWARE_RENDERER_RE.test(env.rendererString),
  );

  let tier: WxTierCode;
  let dpr: number;
  let renderScale = 1;
  let governorEnabled: boolean;
  let verifyMode = false;

  if (params.get('wxverify') === '1') {
    const rawTier = params.get('wxtier');
    tier =
      rawTier === 't1' || rawTier === 't2' || rawTier === 't3'
        ? rawTier
        : 't2';
    dpr = 1;
    verifyMode = true;
    governorEnabled = false;
    if (tier === 't2' && isMobile) {
      renderScale = 0.75;
    }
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
      renderScale = 0.5;
    } else {
      dpr = clampDpr(env.devicePixelRatio);
      if (tier === 't2' && isMobile) {
        renderScale = 0.75;
      }
    }

    governorEnabled = true;
  }

  return {
    tier,
    dpr,
    renderScale,
    bloomLevels: getBloomLevels(tier, isMobile),
    useAnamorphicStreak: (tier === 't2' && !isMobile) || tier === 't3',
    maxSparks: getMaxSparks(tier),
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

export interface QualityGovernorSnapshot {
  changed: boolean;
  tier: WxTierCode;
  dpr: number;
  demandOnly: boolean;
}

function buildDprLadder(initialDpr: number): number[] {
  const clamped = clampDpr(initialDpr);
  const steps: number[] = DPR_LADDER.filter((step) => step <= clamped && step >= 0.75);
  if (!steps.includes(clamped)) {
    steps.unshift(clamped);
  }
  if (!steps.includes(0.75)) {
    steps.push(0.75);
  }
  return steps;
}

export class QualityGovernor {
  readonly initialTier: WxTierCode;
  readonly initialDpr: number;
  private readonly dprLadder: number[];

  tier: WxTierCode;
  dpr: number;
  emaMs = 16.67;
  demandOnly = false;
  belowStepUpMs = 0;
  enabled: boolean;

  private lastNowMs: number | null = null;
  private aboveStepDownMs = 0;
  private aboveDemandOnlyMs = 0;

  constructor(options: QualityGovernorOptions) {
    this.initialTier = options.tier;
    this.initialDpr = clampDpr(options.dpr);
    this.dprLadder = buildDprLadder(this.initialDpr);
    this.tier = options.tier;
    this.dpr = this.initialDpr;
    this.enabled = options.enabled ?? options.governorEnabled ?? true;
  }

  recordFrame(frameMs: number, nowMs: number): QualityGovernorSnapshot {
    if (!Number.isFinite(frameMs) || frameMs < 0) {
      return {
        changed: false,
        tier: this.tier,
        dpr: this.dpr,
        demandOnly: this.demandOnly,
      };
    }

    const dt =
      this.lastNowMs === null ? 0 : Math.max(0, nowMs - this.lastNowMs);
    this.lastNowMs = nowMs;

    this.emaMs = frameMs * EMA_ALPHA + this.emaMs * (1 - EMA_ALPHA);

    if (!this.enabled) {
      return {
        changed: false,
        tier: this.tier,
        dpr: this.dpr,
        demandOnly: this.demandOnly,
      };
    }

    let changed = false;

    if (this.emaMs > STEP_DOWN_THRESHOLD_MS) {
      this.belowStepUpMs = 0;
      this.aboveStepDownMs += dt;

      if (this.emaMs > DEMAND_ONLY_THRESHOLD_MS && this.tier === 't1' && this.dpr <= 0.75) {
        this.aboveDemandOnlyMs += dt;
      } else {
        this.aboveDemandOnlyMs = 0;
      }

      if (this.aboveStepDownMs >= STEP_DOWN_HYSTERESIS_MS) {
        const nextDpr = this.dprLadder.find((step) => step < this.dpr);
        if (nextDpr !== undefined) {
          this.dpr = nextDpr;
          this.aboveStepDownMs = 0;
          changed = true;
        } else if (this.tier === 't3') {
          this.tier = 't2';
          this.aboveStepDownMs = 0;
          changed = true;
        } else if (this.tier === 't2') {
          this.tier = 't1';
          this.aboveStepDownMs = 0;
          changed = true;
        } else if (
          this.tier === 't1' &&
          !this.demandOnly &&
          this.aboveDemandOnlyMs >= DEMAND_ONLY_HYSTERESIS_MS
        ) {
          this.demandOnly = true;
          this.aboveStepDownMs = 0;
          this.aboveDemandOnlyMs = 0;
          changed = true;
        }
      }
    } else if (this.emaMs < STEP_UP_THRESHOLD_MS) {
      this.aboveStepDownMs = 0;
      this.aboveDemandOnlyMs = 0;
      this.belowStepUpMs += dt;

      if (this.belowStepUpMs >= STEP_UP_HOLD_MS) {
        this.belowStepUpMs = 0;
        if (this.demandOnly) {
          this.demandOnly = false;
          changed = true;
        } else if (TIER_ORDER.indexOf(this.tier) < TIER_ORDER.indexOf(this.initialTier)) {
          if (this.tier === 't1') this.tier = 't2';
          else if (this.tier === 't2') this.tier = 't3';
          changed = true;
        } else if (this.dpr < this.initialDpr) {
          const higherSteps = this.dprLadder.filter((step) => step > this.dpr);
          const nextDpr = higherSteps[higherSteps.length - 1];
          if (nextDpr !== undefined) {
            this.dpr = nextDpr;
            changed = true;
          }
        }
      }
    } else {
      this.belowStepUpMs = 0;
      this.aboveStepDownMs = 0;
      this.aboveDemandOnlyMs = 0;
    }

    return {
      changed,
      tier: this.tier,
      dpr: this.dpr,
      demandOnly: this.demandOnly,
    };
  }
}
