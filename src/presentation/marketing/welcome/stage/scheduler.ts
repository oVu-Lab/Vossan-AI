import { bladeFrame } from '../bladeFrame';
import { Renderer, type OGLRenderingContext } from 'ogl';
import { welcomeClock } from '../clock';
import {
  getRegisteredStageViews,
  getStageSceneState,
  setActiveTier,
  setCoreState,
  setFastScrolling,
  setStageReady,
  setStageSceneState,
  subscribeStageImpact,
  subscribeStageSceneState,
  subscribeStageViews,
  type StageImpactEvent,
  type WxTierCode,
} from '../stageBridge';
import { createPostChain, type PostChain } from './gl/postChain';
import { ImpactTimingGate } from './impactTiming';
import { QualityGovernor, resolveInitialQuality, type ResolvedQuality } from './qualityGovernor';
import { createEnergyFlowScene, type EnergyFlowScene } from './scenes/energyFlow';
import { createRelayFieldScene, DARK_PALETTE, LIGHT_PALETTE, mixRgb, type RelayFieldScene } from './scenes/relayField';
import { installVerifyDriver, isVerifyMode, type WxVerifyStats } from './verifyDriver';
import { ViewRegistry } from './viewRegistry';

// OGL also calls setSize from its constructor. Keep presentation entirely in CSS.
class StageRenderer extends Renderer {
  override setSize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.gl.canvas.width = Math.round(width * this.dpr);
    this.gl.canvas.height = Math.round(height * this.dpr);
  }
}

export interface StageSchedulerOptions {
  stageCanvas: HTMLCanvasElement;
  rootElement: HTMLElement;
  onReadyChange?: (ready: boolean) => void;
  onTierChange?: (tier: WxTierCode) => void;
}

export interface StageSchedulerHandle {
  dispose: () => void;
}

function getUnmaskedRenderer(gl: WebGL2RenderingContext): string {
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const val = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      if (typeof val === 'string') return val;
    }
    const fallback = gl.getParameter(gl.RENDERER);
    return typeof fallback === 'string' ? fallback : '';
  } catch {
    return '';
  }
}

const isDarkMode = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
const isHighContrast = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-contrast: more)').matches;
const isReducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const getStoredVfx = () => { try { return typeof localStorage !== 'undefined' ? localStorage.getItem('vossan_wx_vfx_tier') : null; } catch { return null; } };

function readQuality(rendererString: string): ResolvedQuality {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }) : undefined;
  return resolveInitialQuality({
    search: typeof window !== 'undefined' ? window.location.search : '',
    reducedMotion: isReducedMotion(),
    vfxAttr: typeof document !== 'undefined' ? document.documentElement.getAttribute('data-wx-vfx') : null,
    storedVfx: getStoredVfx(),
    saveData: Boolean(nav?.connection?.saveData),
    hardwareConcurrency: nav?.hardwareConcurrency,
    deviceMemory: nav?.deviceMemory,
    rendererString,
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    isMobileViewport: typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  });
}

export function startStageScheduler(opts: StageSchedulerOptions): StageSchedulerHandle {
  const { stageCanvas, rootElement } = opts;
  let disposed = false;
  let contextLostCount = 0;
  let rafId = 0;
  let lastSec = 0;
  let lastBreatheSec = -1;
  let heroVisible = false;
  let holdUntil = 0;
  let frozenTime = 0;
  let dirty = true;
  let preference = document.documentElement.dataset.wxVfx;
  let darkMix = isDarkMode() ? 1 : 0;
  let lastContrastCount = 0;
  let lastTriangles = 0;
  let burstOrigin: [number, number] = [0.5, 0.5];
  const baseRgb: [number, number, number] = [0, 0, 0];

  let renderer: Renderer | null = null;
  let gl: OGLRenderingContext | null = null;
  let postChain: PostChain | null = null;
  let relayField: RelayFieldScene | null = null;
  let energyFlow: EnergyFlowScene | null = null;
  let governor: QualityGovernor | null = null;
  let resolved: ResolvedQuality = readQuality('');
  const impactGate = new ImpactTimingGate();
  const verifyMode = isVerifyMode();

  let readyResolve: (() => void) | null = null;
  const readyPromise = new Promise<void>((resolve) => { readyResolve = resolve; });

  const viewRegistry = new ViewRegistry({
    root: rootElement,
    onFastScrollChange: (fast) => { setFastScrolling(fast); dirty = true; },
  });
  const fine = window.matchMedia('(pointer: fine)');
  const pointer: [number, number] = [0, 0];
  const aim: [number, number] = [0, 0];
  const recenter = () => {
    aim[0] = aim[1] = 0;
    dirty = true;
  };
  const steer = (event: PointerEvent) => {
    if (!heroVisible || verifyMode || !fine.matches || preference === 'lite' || isReducedMotion()) return;
    aim[0] = event.clientX / window.innerWidth - .5;
    aim[1] = event.clientY / window.innerHeight - .5;
    dirty = true;
  };
  const syncViews = () => { viewRegistry.setViews(getRegisteredStageViews()); dirty = true; };
  syncViews();

  const applyTier = (tier: WxTierCode) => {
    rootElement.setAttribute('data-wx-tier', tier);
    setActiveTier(tier);
    opts.onTierChange?.(tier);
  };

  const getSize = () => {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    const dpr = Math.min(1.5, Math.max(1, governor?.dpr ?? resolved.dpr));
    const isMobile = cssW < 768;
    const bufW = Math.max(1, Math.round(cssW * dpr * resolved.renderScale));
    const bufH = Math.max(1, Math.round(cssH * dpr * resolved.renderScale));
    const bloomEnabled = resolved.bloomLevels > 0 && !isHighContrast() && !isMobile;
    return { cssW, cssH, dpr, scale: dpr * resolved.renderScale, isMobile, bufW, bufH, bloomEnabled };
  };

  const disposeGl = () => {
    relayField?.dispose(); relayField = null;
    energyFlow?.dispose(); energyFlow = null;
    postChain?.dispose(); postChain = null;
    // Do not force context loss on a canvas React may remount in Strict Mode.
    renderer = null; gl = null;
  };

  const updateSizes = () => {
    if (!renderer || !gl || !postChain) return;
    const s = getSize();
    renderer.dpr = s.scale;
    renderer.setSize(s.cssW, s.cssH);
    postChain.resize(s.bufW, s.bufH, s.bloomEnabled, s.isMobile);
    viewRegistry.remeasure();
    dirty = true;
  };

  const initGl = (): boolean => {
    try {
      renderer = new StageRenderer({
        canvas: stageCanvas, webgl: 2, alpha: true, premultipliedAlpha: true,
        antialias: false, depth: false, stencil: false, powerPreference: 'default',
        preserveDrawingBuffer: verifyMode,
      });
      if (!renderer.isWebgl2) throw new Error('WebGL2 unavailable');
      gl = renderer.gl;
    } catch {
      applyTier('t0p'); setStageReady(false); opts.onReadyChange?.(false); readyResolve?.();
      return false;
    }
    resolved = readQuality(getUnmaskedRenderer(gl as unknown as WebGL2RenderingContext));
    governor = new QualityGovernor(resolved);
    applyTier(resolved.tier);
    const s = getSize();
    renderer.dpr = s.scale;
    renderer.setSize(s.cssW, s.cssH);
    postChain = createPostChain(gl, { width: s.bufW, height: s.bufH, bloomEnabled: s.bloomEnabled, isMobile: s.isMobile });
    if (!postChain) {
      disposeGl(); applyTier('t0p'); setStageReady(false); opts.onReadyChange?.(false); readyResolve?.();
      return false;
    }
    relayField = createRelayFieldScene(gl);
    energyFlow = createEnergyFlowScene(gl);
    setStageReady(true); opts.onReadyChange?.(true); readyResolve?.();
    return true;
  };

  const renderFrame = (timeSec: number, dtSec: number) => {
    if (disposed || !gl || !renderer || !postChain || !relayField || !energyFlow) return;
    lastSec = timeSec;
    const s = getSize();
    darkMix = isDarkMode() ? 1 : 0;
    const state = getStageSceneState();
    const contrast = viewRegistry.getContrastUniforms(s.cssW, s.cssH);
    lastContrastCount = contrast.count;
    const visibleRects = viewRegistry.getVisibleRects6(s.cssW, s.cssH);
    const intensity = preference === 'lite' ? .32 : preference === 'overdrive' ? 1 : .72;
    const motion = isReducedMotion() || resolved.tier === 't0s' || resolved.tier === 't0p' ? 0 : intensity;

    gl.renderer.bindFramebuffer(postChain.sceneTarget);
    gl.viewport(0, 0, postChain.sceneTarget.width, postChain.sceneTarget.height);
    gl.renderer.disable(gl.SCISSOR_TEST);
    gl.renderer.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    let tris = 0;
    const slots = viewRegistry.getSlotEntries();
    heroVisible = false;
    const dial: [number, number, number] = [0, 0, 0];
    for (const item of slots) {
      // The demo only receives transient XP effects. Keep its text plane clear.
      if (item.slot !== 0) continue;
      const phys = viewRegistry.getViewport(item.rect.id, s.cssW, s.cssH, s.scale, 64);
      if (!phys || !phys.visible) continue;
      heroVisible = true;
      const [left, top, right, bottom] = phys.clipRect;
      const frame = bladeFrame({ left, top, width: right - left, height: bottom - top });
      [dial[0], dial[1]] = frame.apex;
      dial[2] = frame.radius;
      const parallax = fine.matches && preference !== 'lite' && motion && !verifyMode;
      const blend = 1 - Math.exp(-12 * dtSec);
      for (let i = 0; i < 2; i++) {
        pointer[i] = parallax ? pointer[i] + (aim[i] - pointer[i]) * blend : 0;
      }
      if (parallax && Math.hypot(aim[0] - pointer[0], aim[1] - pointer[1]) > .002) {
        dirty = true;
      } else if (parallax) {
        [pointer[0], pointer[1]] = aim;
      }
      relayField.renderView({
        art: frame.art, pointer,
        clipRect: phys.clipRect,
        scissor: [phys.sx, phys.sy, phys.sw, phys.sh],
        cssW: s.cssW, cssH: s.cssH, timeSec: Math.max(0, timeSec - frozenTime + Math.max(0, holdUntil - timeSec)), dtSec: timeSec < holdUntil ? 0 : dtSec, darkMix,
        motion, state, contrastRects: contrast.data, contrastCount: contrast.count,
      });
      tris += 1;
    }

    if (energyFlow.hasActive(timeSec)) {
      tris += energyFlow.render({
        cssW: s.cssW, cssH: s.cssH, timeSec, darkMix, phase: relayField.getPhase(), dial,
        clipRect: [0, 0, s.cssW, s.cssH],
        scissor: [0, 0, postChain.sceneTarget.width, postChain.sceneTarget.height],
      });
    }

    mixRgb(LIGHT_PALETTE.base, DARK_PALETTE.base, darkMix, baseRgb);
    const impactAgeSec = impactGate.getImpactAgeSec(timeSec * 1000);
    postChain.render({
      cssW: s.cssW, cssH: s.cssH, baseRgb, darkMix, highContrast: isHighContrast(),
      contrastRects: contrast.data, contrastCount: contrast.count, visibleRects,
      burstOrigin, impactAgeSec, impactOn: impactAgeSec >= 0,
    });
    lastTriangles = tris + postChain.bloomPasses;
    if (verifyMode) gl.flush();
  };

  const loop = () => {
    if (disposed || verifyMode) return;
    rafId = requestAnimationFrame(loop);
    if (document.hidden || !gl || gl.isContextLost()) return;
    const nowSec = welcomeClock.now() * 0.001;
    const dtSec = lastSec > 0 ? Math.min(0.1, nowSec - lastSec) : 0.0167;
    viewRegistry.tickScroll(nowSec * 1000);
    const fps = preference === 'lite' ? 0 : resolved.isSoftwareRenderer ? 8 : resolved.tier === 't1' ? 12 : resolved.tier === 't2' ? 24 : 30;
    const breathing = heroVisible && !governor?.demandOnly && !isReducedMotion() && nowSec - lastBreatheSec >= 1 / fps;
    if (!dirty && !energyFlow?.hasActive(nowSec) && !breathing) return;
    if (breathing) lastBreatheSec = nowSec;
    dirty = false;
    const t0 = performance.now();
    renderFrame(nowSec, dtSec);
    if (governor && resolved.governorEnabled) {
      const res = governor.recordFrame(performance.now() - t0, nowSec * 1000);
      if (res.changed) { resolved = { ...resolved, tier: res.tier, dpr: res.dpr }; applyTier(res.tier); updateSizes(); }
    }
  };

  const handleImpact = (evt: StageImpactEvent, atSec?: number) => {
    if (!energyFlow || isReducedMotion() || document.hidden) return;
    const nowSec = atSec ?? welcomeClock.now() * 0.001;
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    const isMobile = cssW < 768;
    const tone = evt.tone ?? 'cobalt';
    const srcUv: [number, number] = evt.srcUv ?? [evt.originX ?? 0.5, evt.originY ?? 0.5];
    const dstUv: [number, number] = evt.dstUv ?? [evt.targetX ?? 0.5, evt.targetY ?? 0.5];
    const srcCss: [number, number] = [srcUv[0] * cssW, (1 - srcUv[1]) * cssH];
    const dstCss: [number, number] = [dstUv[0] * cssW, (1 - dstUv[1]) * cssH];
    if (evt.kind === 'sparks') {
      const count = evt.intensity === 4 ? resolved.maxSparks : Math.ceil(resolved.maxSparks * .65);
      energyFlow.spawnBurst(dstCss, tone, nowSec, count, isMobile);
    } else if (evt.kind === 'shockwave') {
      if (impactGate.triggerWave(nowSec * 1000, isReducedMotion())) energyFlow.spawnWave(dstCss, tone, nowSec, evt.intensity === 4);
    } else {
      const hold = evt.intensity === 4 ? .046 : evt.intensity === 3 ? .034 : .012;
      holdUntil = nowSec + hold;
      frozenTime += hold;
      energyFlow.spawnConduit(srcCss, dstCss, tone, nowSec, (evt.durationMs ?? 420) * 0.001);
      if (evt.isT3 && impactGate.triggerImpact({ nowMs: nowSec * 1000, isT3: true, reducedMotion: isReducedMotion(), highContrast: isHighContrast(), frameStable: !governor?.demandOnly })) {
        burstOrigin = [dstUv[0], dstUv[1]];
      }
    }
    dirty = true;
  };

  const onContextLost = (e: Event) => { e.preventDefault(); contextLostCount += 1; setStageReady(false); opts.onReadyChange?.(false); applyTier('t0p'); };
  const onContextRestored = () => { if (contextLostCount > 1) { applyTier('t0p'); return; } initGl(); dirty = true; };
  const onResize = () => updateSizes();
  const markDirty = () => { dirty = true; };
  const onVisibility = () => { if (document.hidden) energyFlow?.reset(); else markDirty(); };
  const preferences = new MutationObserver(() => {
    if (!gl) return;
    const next = readQuality(getUnmaskedRenderer(gl as unknown as WebGL2RenderingContext));
    const value = document.documentElement.dataset.wxVfx;
    if (next.tier !== resolved.tier || value !== preference) {
      preference = value;
      energyFlow?.reset();
      resolved = next;
      governor = new QualityGovernor(next);
      applyTier(next.tier);
      updateSizes();
    }
    markDirty();
  });
  preferences.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-wx-vfx'] });
  document.documentElement.addEventListener('pointerleave', recenter);
  window.addEventListener('blur', recenter);
  window.addEventListener('pointermove', steer, { passive: true });
  window.addEventListener('scroll', markDirty, { passive: true });
  const unsubViews = subscribeStageViews(syncViews);
  const unsubScene = subscribeStageSceneState(() => { dirty = true; });
  const unsubImpact = subscribeStageImpact((evt) => handleImpact(evt));
  stageCanvas.addEventListener('webglcontextlost', onContextLost, false);
  stageCanvas.addEventListener('webglcontextrestored', onContextRestored, false);
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  const ok = initGl();
  if (ok) {
    renderFrame(0, 0);
    if (!verifyMode) rafId = requestAnimationFrame(loop);
  }

  const getStats = (): WxVerifyStats => ({
    triangles: lastTriangles,
    hdrFormat: postChain?.caps.format ?? 'rgba8',
    bloomPasses: postChain?.bloomPasses ?? 0,
    contrastCount: lastContrastCount,
    lastTime: lastSec,
    phase: relayField?.getPhase() ?? 0,
  });

  const uninstallVerify = installVerifyDriver({
    root: rootElement,
    ready: readyPromise,
    getTier: () => resolved.tier,
    getContexts: () => (gl ? 1 : 0),
    renderAt: (seconds) => { viewRegistry.remeasure(); renderFrame(seconds, Math.max(0, seconds - lastSec)); },
    resetState: () => { impactGate.reset(); relayField?.reset(); energyFlow?.reset(); holdUntil = frozenTime = lastSec = 0; dirty = true; },
    setState: (patch) => setCoreState(patch),
    setSceneState: (patch) => setStageSceneState(patch),
    emitImpact: (event, atSeconds) => handleImpact(event, atSeconds),
    getStats,
  });

  return {
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      uninstallVerify();
      unsubViews(); unsubScene(); unsubImpact();
      preferences.disconnect();
      document.documentElement.removeEventListener('pointerleave', recenter);
      window.removeEventListener('blur', recenter);
      window.removeEventListener('pointermove', steer);
      window.removeEventListener('scroll', markDirty);
      viewRegistry.dispose();
      stageCanvas.removeEventListener('webglcontextlost', onContextLost, false);
      stageCanvas.removeEventListener('webglcontextrestored', onContextRestored, false);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      disposeGl();
      setStageReady(false);
    },
  };
}
