import { useEffect, type RefObject } from 'react';
import { welcomeClock } from './clock';
import type { Tone } from './juiceTypes';

export type WxTierCode = 't0p' | 't0s' | 't1' | 't2' | 't3';
export type CoreChannelId = 'habits' | 'focus' | 'level';
export type UV = [number, number];
export type StageViewKind =
  | 'heroTrack'
  | 'demoPlanner'
  | 'demoFocus'
  | 'demoHabits'
  | 'modulesField'
  | 'finalCta'
  | 'vxCore';

export const STAGE_VIEW_SLOT: Record<StageViewKind, number> = {
  heroTrack: 0,
  vxCore: 0,
  demoPlanner: 1,
  demoFocus: 2,
  demoHabits: 3,
  modulesField: 4,
  finalCta: 5,
};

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

export interface StageSceneState {
  actionMask: number;
  cut: number;
  gapPx: number;
  activeSide: 0 | 1;
  rehearsalElapsedSec: number;
  linksMask: [number, number];
  sweep: [number, number];
  heat: number;
  charge: number;
  xpRatio: number;
  focusCoherence: number;
  winEnvelope: number;
  habitMask: [number, number];
  habitsRect: [number, number, number, number];
  activeNodeUv: UV;
  launchCenter: UV;
}

export interface StageImpactEvent {
  kind?: 'slash' | 'impact' | 'shockwave' | 'sparks';
  originX?: number;
  originY?: number;
  targetX?: number;
  targetY?: number;
  angle?: number;
  tone?: Tone;
  intensity?: number;
  srcUv?: UV;
  dstUv?: UV;
  durationMs?: number;
  isT3?: boolean;
}

type VoidListener = () => void;
type BoolListener = (value: boolean) => void;
type ImpactListener = (event: StageImpactEvent) => void;
type TierListener = (tier: WxTierCode) => void;

const viewRegistryMap = new Map<string, StageViewEntry>();
const viewListeners = new Set<VoidListener>();
const coreListeners = new Set<VoidListener>();
const sceneListeners = new Set<VoidListener>();
const impactListeners = new Set<ImpactListener>();
const stageReadyListeners = new Set<BoolListener>();
const fastScrollListeners = new Set<BoolListener>();
const tierListeners = new Set<TierListener>();
const activationListeners = new Set<VoidListener>();

let stageReady = false;
let stageActivated = false;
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

let sceneState: StageSceneState = {
  actionMask: 0,
  cut: 3,
  gapPx: 28,
  activeSide: 0,
  rehearsalElapsedSec: -1,
  linksMask: [0, 0],
  sweep: [0, 0],
  heat: 0,
  charge: 0,
  xpRatio: 0.8,
  focusCoherence: 0,
  winEnvelope: 0,
  habitMask: [0, 0],
  habitsRect: [0, 0, 0, 0],
  activeNodeUv: [-1, -1],
  launchCenter: [-1, -1],
};

function notifyAll(listeners: Set<VoidListener>): void {
  for (const fn of listeners) fn();
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Splits 35 habit cells directly into two Int32 words (18 + 17 bits).
 * Never packs all 35 cells into a single JS 32-bit bitwise integer.
 * All-lit result is [262143, 131071].
 */
export function pack35(levels: readonly number[]): Int32Array {
  const a = new Int32Array(2);
  for (let i = 0; i < 35; i++) {
    if ((levels[i] ?? 0) > 0) a[i < 18 ? 0 : 1] |= 1 << (i % 18);
  }
  return a;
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
 * Registers a DOM anchor with the lazy WebGL StageCanvas without static OGL imports.
 * Supports both v5 `(kind, ref)` and legacy W2-A `(ref, id, kind)` signatures.
 */
export function useStageView(kind: StageViewKind, ref: RefObject<HTMLElement | null>): void;
export function useStageView(ref: RefObject<HTMLElement | null>, id: string, kind: StageViewKind): void;
export function useStageView(
  a: StageViewKind | RefObject<HTMLElement | null>,
  b: RefObject<HTMLElement | null> | string,
  c?: StageViewKind,
): void {
  const isV5 = typeof a === 'string';
  const kind = (isV5 ? a : c) as StageViewKind;
  const ref = (isV5 ? b : a) as RefObject<HTMLElement | null>;
  const id = isV5 ? a : (b as string);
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

export function getStageSceneState(): Readonly<StageSceneState> {
  return sceneState;
}

export function setStageSceneState(patch: Partial<StageSceneState>): void {
  sceneState = {
    ...sceneState,
    ...patch,
    linksMask: patch.linksMask ? [patch.linksMask[0], patch.linksMask[1]] : sceneState.linksMask,
    sweep: patch.sweep ? [patch.sweep[0], patch.sweep[1]] : sceneState.sweep,
    habitMask: patch.habitMask ? [patch.habitMask[0], patch.habitMask[1]] : sceneState.habitMask,
    habitsRect: patch.habitsRect
      ? [patch.habitsRect[0], patch.habitsRect[1], patch.habitsRect[2], patch.habitsRect[3]]
      : sceneState.habitsRect,
    activeNodeUv: patch.activeNodeUv ? [patch.activeNodeUv[0], patch.activeNodeUv[1]] : sceneState.activeNodeUv,
    launchCenter: patch.launchCenter ? [patch.launchCenter[0], patch.launchCenter[1]] : sceneState.launchCenter,
  };
  notifyAll(sceneListeners);
}

export function subscribeStageSceneState(listener: VoidListener): () => void {
  sceneListeners.add(listener);
  return () => {
    sceneListeners.delete(listener);
  };
}

export function emitStageImpact(event: StageImpactEvent): void {
  for (const fn of impactListeners) fn(event);
}

export function emitEnergyConduit(p: { srcUv: UV; dstUv: UV; tone: Tone; durationMs?: number }): void {
  emitStageImpact({ kind: 'slash', srcUv: p.srcUv, dstUv: p.dstUv, originX: p.srcUv[0], originY: p.srcUv[1], targetX: p.dstUv[0], targetY: p.dstUv[1], tone: p.tone, durationMs: p.durationMs });
}

export function subscribeStageImpact(listener: ImpactListener): () => void {
  impactListeners.add(listener);
  return () => {
    impactListeners.delete(listener);
  };
}

export function requestStageActivation(): void {
  if (stageActivated) return;
  stageActivated = true;
  notifyAll(activationListeners);
}

export function isStageActivated(): boolean {
  return stageActivated;
}

export function subscribeStageActivation(listener: VoidListener): () => void {
  activationListeners.add(listener);
  return () => {
    activationListeners.delete(listener);
  };
}

export function registerVerifySeekable(fn: (tMs: number) => void): () => void {
  return welcomeClock.registerVerifySeekable(fn);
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

export function measureAnchorUv(testId: string): UV | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const el = document.querySelector(`[data-testid="${testId}"]`) ?? document.getElementById(testId);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  return [clamp01((rect.left + rect.width * 0.5) / vw), clamp01(1 - (rect.top + rect.height * 0.5) / vh)];
}

export interface MonolithTargetCoords {
  targetX: number;
  targetY: number;
  targetCx: number;
  targetCy: number;
}

export function measureMonolithCenterUv(): MonolithTargetCoords {
  const vw = Math.max(1, typeof window !== 'undefined' ? window.innerWidth : 1);
  const vh = Math.max(1, typeof window !== 'undefined' ? window.innerHeight : 1);
  const uv = measureAnchorUv('monolith-canvas');
  if (uv) {
    return { targetX: uv[0], targetY: uv[1], targetCx: uv[0] * vw, targetCy: (1 - uv[1]) * vh };
  }
  const isMobile = vw < 640;
  const targetX = isMobile ? 0.5 : 0.7;
  const targetY = isMobile ? 0.3 : 0.5;
  return { targetX, targetY, targetCx: targetX * vw, targetCy: (1 - targetY) * vh };
}
