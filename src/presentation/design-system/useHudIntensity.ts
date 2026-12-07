import { useEffect, useState } from 'react';
import { shouldPauseEnvironmentAnimations } from './sciFiEnvModel';
import { useReducedMotionSafe } from './motion';

export type HudIntensityLevel = 'minimal' | 'standard' | 'max';

export interface HudEffects {
  scanSweep: boolean;
  dataTicks: boolean;
  parallax: boolean;
  glitchRoute: boolean;
  particles: boolean;
  ambientMotion: boolean;
  panelBoot: boolean;
  glowPulse: boolean;
}

export interface HudIntensityState {
  level: HudIntensityLevel;
  requestedLevel: HudIntensityLevel;
  cappedReason: string | null;
  paused: boolean;
  effects: HudEffects;
}

export interface HudIntensitySignals {
  reducedMotion?: boolean;
  reducedTransparency?: boolean;
  saveData?: boolean;
  lowBattery?: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  lowFrameRate?: boolean;
}

export const HUD_EFFECTS_BY_LEVEL: Readonly<Record<HudIntensityLevel, HudEffects>> = {
  minimal: {
    scanSweep: false,
    dataTicks: false,
    parallax: false,
    glitchRoute: false,
    particles: false,
    ambientMotion: false,
    panelBoot: false,
    glowPulse: false,
  },
  standard: {
    scanSweep: true,
    dataTicks: true,
    parallax: false,
    glitchRoute: false,
    particles: true,
    ambientMotion: false,
    panelBoot: true,
    glowPulse: false,
  },
  max: {
    scanSweep: true,
    dataTicks: true,
    parallax: true,
    glitchRoute: true,
    particles: true,
    ambientMotion: true,
    panelBoot: true,
    glowPulse: true,
  },
};

const INTENSITY_RANK: Record<HudIntensityLevel, number> = {
  minimal: 0,
  standard: 1,
  max: 2,
};

export function resolveHudIntensity(
  requestedLevel: HudIntensityLevel = 'standard',
  signals: HudIntensitySignals = {},
): Pick<HudIntensityState, 'level' | 'requestedLevel' | 'cappedReason' | 'effects'> {
  let cap: HudIntensityLevel = 'max';
  let cappedReason: string | null = null;

  if (signals.reducedMotion) {
    cap = 'minimal';
    cappedReason = 'reduced motion is on';
  } else if (signals.reducedTransparency) {
    cap = 'minimal';
    cappedReason = 'reduced transparency is on';
  } else if (signals.saveData) {
    cap = 'minimal';
    cappedReason = 'data saver is on';
  } else if (signals.lowBattery) {
    cap = 'minimal';
    cappedReason = 'low battery';
  } else if (
    (signals.hardwareConcurrency ?? 8) <= 4 ||
    (signals.deviceMemory ?? 8) <= 4
  ) {
    cap = 'standard';
    cappedReason = 'low-end hardware';
  } else if (signals.lowFrameRate) {
    cap = 'standard';
    cappedReason = 'low frame rate';
  }

  const level =
    INTENSITY_RANK[requestedLevel] <= INTENSITY_RANK[cap] ? requestedLevel : cap;
  return {
    level,
    requestedLevel,
    cappedReason: level === requestedLevel ? null : cappedReason,
    effects: HUD_EFFECTS_BY_LEVEL[level],
  };
}

interface BatteryManager extends EventTarget {
  charging: boolean;
  level: number;
}

interface NavigatorWithHudSignals extends Navigator {
  connection?: EventTarget & { saveData?: boolean };
  deviceMemory?: number;
  getBattery?: () => Promise<BatteryManager>;
}

let frameRateProbe: Promise<boolean> | null = null;

function probeLowFrameRate(): Promise<boolean> {
  if (frameRateProbe) return frameRateProbe;
  frameRateProbe = new Promise((resolve) => {
    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      /jsdom/i.test(navigator.userAgent) ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      resolve(false);
      return;
    }

    let startedAt = document.hidden ? 0 : performance.now();
    let frames = 0;
    let frameId: number | null = null;
    const cleanup = () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
    const measure = (now: number) => {
      if (document.hidden) {
        startedAt = 0;
        frames = 0;
        frameId = null;
        return;
      }
      if (startedAt === 0) startedAt = now;
      frames += 1;
      if (now - startedAt >= 2000) {
        cleanup();
        resolve(frames / ((now - startedAt) / 1000) < 50);
      } else {
        frameId = window.requestAnimationFrame(measure);
      }
    };
    const handleVisibility = () => {
      if (document.hidden) {
        if (frameId !== null) window.cancelAnimationFrame(frameId);
        frameId = null;
        startedAt = 0;
        frames = 0;
        return;
      }
      startedAt = 0;
      frames = 0;
      frameId = window.requestAnimationFrame(measure);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) frameId = window.requestAnimationFrame(measure);
  });
  return frameRateProbe;
}

export function useHudIntensity(
  userPreference?: HudIntensityLevel,
): HudIntensityState {
  const reducedMotion = useReducedMotionSafe();
  const requestedLevel = userPreference ?? 'standard';
  const [signals, setSignals] = useState<HudIntensitySignals>({});
  const [documentHidden, setDocumentHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

    const root = window.matchMedia?.('(prefers-reduced-transparency: reduce)');
    const connection = (navigator as NavigatorWithHudSignals).connection;
    const updateSignals = () => {
      setSignals((current) => ({
        ...current,
        reducedTransparency: root?.matches ?? false,
        saveData: connection?.saveData ?? false,
        hardwareConcurrency: navigator.hardwareConcurrency,
        deviceMemory: (navigator as NavigatorWithHudSignals).deviceMemory,
      }));
    };
    updateSignals();
    root?.addEventListener?.('change', updateSignals);
    connection?.addEventListener('change', updateSignals);

    let battery: BatteryManager | undefined;
    let updateBattery: (() => void) | undefined;
    let cancelled = false;
    void (navigator as NavigatorWithHudSignals).getBattery?.().then((result) => {
      if (cancelled) return;
      battery = result;
      updateBattery = () => {
        setSignals((current) => ({
          ...current,
          lowBattery: !result.charging && result.level < 0.2,
        }));
      };
      updateBattery();
      result.addEventListener('chargingchange', updateBattery);
      result.addEventListener('levelchange', updateBattery);
    }).catch(() => undefined);

    return () => {
      cancelled = true;
      root?.removeEventListener?.('change', updateSignals);
      connection?.removeEventListener('change', updateSignals);
      if (updateBattery) {
        battery?.removeEventListener('chargingchange', updateBattery);
        battery?.removeEventListener('levelchange', updateBattery);
      }
    };
  }, []);

  const autoCap = resolveHudIntensity('max', {
    ...signals,
    reducedMotion,
  });

  useEffect(() => {
    if (autoCap.level === 'minimal') return;
    let cancelled = false;
    void probeLowFrameRate().then((lowFrameRate) => {
      if (!cancelled) setSignals((current) => ({ ...current, lowFrameRate }));
    });
    return () => {
      cancelled = true;
    };
  }, [autoCap.level]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const updateVisibility = () => setDocumentHidden(document.hidden);
    updateVisibility();
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  const resolved = resolveHudIntensity(requestedLevel, {
    ...signals,
    reducedMotion,
  });
  const paused = shouldPauseEnvironmentAnimations({
    reducedMotion: false,
    documentHidden,
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.hudIntensity = resolved.level;
  }, [resolved.level]);

  return { ...resolved, paused };
}
