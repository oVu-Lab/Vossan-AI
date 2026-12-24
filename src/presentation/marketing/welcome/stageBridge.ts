import { useEffect, type RefObject } from 'react';

export type WxTierCode = 't0p' | 't0s' | 't1' | 't2' | 't3';

export type CoreChannelId = 'habits' | 'focus' | 'level';

export type StageViewKind = 'vxCore';

export interface StageViewEntry {
  id: string;
  kind: StageViewKind;
  element: HTMLElement;
}

export interface CoreVisualState {
  channel: CoreChannelId;
  isOpen: boolean;
  charge: number;
  igniteAt: number | null;
  channelNonce: number;
  igniteNonce: number;
  pointer: { x: number; y: number; active: boolean };
}

export interface StageImpactEvent {
  kind: 'slash' | 'impact' | 'shockwave' | 'sparks';
  originX?: number;
  originY?: number;
  targetX?: number;
  targetY?: number;
  angle?: number;
  tone?: 'cobalt' | 'ice' | 'ignite';
  intensity?: number;
}

type VoidListener = () => void;
type BoolListener = (value: boolean) => void;
type ImpactListener = (event: StageImpactEvent) => void;
type TierListener = (tier: WxTierCode) => void;

const viewRegistryMap = new Map<string, StageViewEntry>();
const viewListeners = new Set<VoidListener>();
const coreListeners = new Set<VoidListener>();
const impactListeners = new Set<ImpactListener>();
const stageReadyListeners = new Set<BoolListener>();
const fastScrollListeners = new Set<BoolListener>();
const tierListeners = new Set<TierListener>();

let stageReady = false;
let fastScrolling = false;
let activeTier: WxTierCode = 't0p';

let coreState: CoreVisualState = {
  channel: 'habits',
  isOpen: false,
  charge: 0,
  igniteAt: null,
  channelNonce: 0,
  igniteNonce: 0,
  pointer: { x: 0, y: 0, active: false },
};

function notifyAll(listeners: Set<VoidListener>): void {
  for (const fn of listeners) fn();
}

export function registerStageView(entry: StageViewEntry): () => void {
  viewRegistryMap.set(entry.id, entry);
  notifyAll(viewListeners);
  return () => {
    const current = viewRegistryMap.get(entry.id);
    if (current && current.element === entry.element) {
      viewRegistryMap.delete(entry.id);
      notifyAll(viewListeners);
    }
  };
}

export function getRegisteredStageViews(): ReadonlyArray<StageViewEntry> {
  return Array.from(viewRegistryMap.values());
}

export function subscribeStageViews(listener: VoidListener): () => void {
  viewListeners.add(listener);
  return () => {
    viewListeners.delete(listener);
  };
}

/**
 * Registers a DOM anchor element with the lazy WebGL StageCanvas without
 * statically importing any WebGL/OGL code. Safe no-op during SSR.
 */
export function useStageView(
  ref: RefObject<HTMLElement | null>,
  id: string,
  kind: StageViewKind,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return registerStageView({ id, kind, element: el });
  }, [ref, id, kind]);
}

export function getCoreState(): Readonly<CoreVisualState> {
  return coreState;
}

export function setCoreState(patch: Partial<CoreVisualState>): void {
  coreState = {
    ...coreState,
    ...patch,
    pointer: patch.pointer ? { ...patch.pointer } : coreState.pointer,
  };
  notifyAll(coreListeners);
}

export function subscribeCoreState(listener: VoidListener): () => void {
  coreListeners.add(listener);
  return () => {
    coreListeners.delete(listener);
  };
}

export function emitStageImpact(event: StageImpactEvent): void {
  for (const fn of impactListeners) fn(event);
}

export function subscribeStageImpact(listener: ImpactListener): () => void {
  impactListeners.add(listener);
  return () => {
    impactListeners.delete(listener);
  };
}

export function isStageReady(): boolean {
  return stageReady;
}

export function setStageReady(ready: boolean): void {
  if (stageReady === ready) return;
  stageReady = ready;
  for (const fn of stageReadyListeners) fn(ready);
}

export function subscribeStageReady(listener: BoolListener): () => void {
  stageReadyListeners.add(listener);
  return () => {
    stageReadyListeners.delete(listener);
  };
}

export function isFastScrolling(): boolean {
  return fastScrolling;
}

export function setFastScrolling(value: boolean): void {
  if (fastScrolling === value) return;
  fastScrolling = value;
  for (const fn of fastScrollListeners) fn(value);
}

export function subscribeFastScrolling(listener: BoolListener): () => void {
  fastScrollListeners.add(listener);
  return () => {
    fastScrollListeners.delete(listener);
  };
}

export function getActiveTier(): WxTierCode {
  return activeTier;
}

export function setActiveTier(tier: WxTierCode): void {
  if (activeTier === tier) return;
  activeTier = tier;
  for (const fn of tierListeners) fn(tier);
}

export function subscribeActiveTier(listener: TierListener): () => void {
  tierListeners.add(listener);
  return () => {
    tierListeners.delete(listener);
  };
}
