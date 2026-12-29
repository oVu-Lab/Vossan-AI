import { welcomeClock } from '../clock';
import type { CoreVisualState, StageImpactEvent, StageSceneState, WxTierCode } from '../stageBridge';

export interface WxVerifyStats {
  triangles: number;
  hdrFormat: string;
  bloomPasses: number;
  contrastCount: number;
  lastTime: number;
  phase: number;
}

export interface WxVerifyHandle {
  stepTo: (seconds: number) => Promise<void>;
  reset: () => void;
  ready: Promise<void>;
  tier: WxTierCode;
  contexts: number;
  setState: (patch: Partial<CoreVisualState>) => void;
  setSceneState?: (patch: Partial<StageSceneState>) => void;
  emitImpact?: (event: StageImpactEvent, atSeconds?: number) => void;
  getStats: () => WxVerifyStats;
}

export interface InstallVerifyDriverConfig {
  root: HTMLElement;
  ready: Promise<void>;
  getTier: () => WxTierCode;
  getContexts: () => number;
  renderAt: (seconds: number) => void;
  resetState: () => void;
  setState: (patch: Partial<CoreVisualState>) => void;
  setSceneState?: (patch: Partial<StageSceneState>) => void;
  emitImpact?: (event: StageImpactEvent, atSeconds?: number) => void;
  getStats: () => WxVerifyStats;
}

declare global {
  interface Window {
    __wxStage?: WxVerifyHandle;
  }
}

export function isVerifyMode(search?: string): boolean {
  const query = search !== undefined ? search : typeof window !== 'undefined' ? window.location.search : '';
  return new URLSearchParams(query).get('wxverify') === '1';
}

function getAnimationTargetNode(anim: Animation): Node | null {
  const effect = anim.effect as (AnimationEffect & { target?: unknown }) | null;
  const target = effect?.target;
  if (!target) return null;
  if (typeof Node !== 'undefined' && target instanceof Node) return target;
  if (typeof target === 'object' && 'element' in target) {
    const el = (target as { element?: unknown }).element;
    if (typeof Node !== 'undefined' && el instanceof Node) return el;
  }
  return null;
}

function waitOneFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => queueMicrotask(resolve));
    } else {
      queueMicrotask(resolve);
    }
  });
}

export function installVerifyDriver(config: InstallVerifyDriverConfig): () => void {
  if (typeof window === 'undefined' || !isVerifyMode()) {
    return () => {};
  }

  const handle: WxVerifyHandle = {
    ready: config.ready,
    get tier(): WxTierCode {
      return config.getTier();
    },
    get contexts(): number {
      return config.getContexts();
    },
    setState: config.setState,
    setSceneState: config.setSceneState,
    emitImpact: config.emitImpact,
    getStats: config.getStats,
    reset: () => {
      welcomeClock.resetVerifyClock();
      config.resetState();
    },
    stepTo: async (seconds: number): Promise<void> => {
      await config.ready;
      const targetMs = seconds * 1000;
      welcomeClock.seekVerify(targetMs);
      const doc = config.root.ownerDocument;
      if (doc && typeof doc.getAnimations === 'function') {
        for (const anim of doc.getAnimations()) {
          const targetNode = getAnimationTargetNode(anim);
          if (targetNode && (targetNode === config.root || config.root.contains(targetNode))) {
            anim.pause();
            anim.currentTime = targetMs;
          }
        }
      }
      config.renderAt(seconds);
      await waitOneFrame();
    },
  };

  window.__wxStage = handle;

  return () => {
    if (typeof window !== 'undefined' && window.__wxStage === handle) {
      delete window.__wxStage;
    }
  };
}
