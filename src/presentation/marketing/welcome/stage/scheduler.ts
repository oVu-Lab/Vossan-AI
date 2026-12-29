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
  let dirty = true;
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
    const dpr = governor ? governor.dpr : resolved.dpr;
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
    if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
    renderer = null; gl = null;
  };

  const updateSizes = () => {
    if (!renderer || !gl || !postChain) return;
    const s = getSize();
    renderer.dpr = s.scale;
    renderer.setSize(s.cssW, s.cssH);
    stageCanvas.style.width = `${s.cssW}px`;
    stageCanvas.style.height = `${s.cssH}px`;
    postChain.resize(s.bufW, s.bufH, s.bloomEnabled, s.isMobile);
    viewRegistry.remeasure();
    dirty = true;
  };

  const initGl = (): boolean => {
    try {
      renderer = new Renderer({
        canvas: stageCanvas, webgl: 2, alpha: true, premultipliedAlpha: true,
        antialias: false, depth: false, stencil: false, powerPreference: 'default',
        preserveDrawingBuffer: verifyMode,
      });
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
    stageCanvas.style.width = `${s.cssW}px`;
    stageCanvas.style.height = `${s.cssH}px`;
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
    const motion = isReducedMotion() || resolved.tier === 't0s' || resolved.tier === 't0p' ? 0 : 1;

    gl.renderer.bindFramebuffer(postChain.sceneTarget);
    gl.viewport(0, 0, postChain.sceneTarget.width, postChain.sceneTarget.height);
    gl.renderer.disable(gl.SCISSOR_TEST);
    gl.renderer.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    let tris = 0;
    const slots = viewRegistry.getSlotEntries();
    for (const item of slots) {
      const phys = viewRegistry.getViewport(item.rect.id, s.cssW, s.cssH, s.scale, 64);
      if (!phys || !phys.visible) continue;
      relayField.renderView({
        viewIndex: item.slot,
        viewRect: [phys.clipRect[0], phys.clipRect[1], phys.clipRect[2] - phys.clipRect[0], phys.clipRect[3] - phys.clipRect[1]],
        clipRect: phys.clipRect,
        scissor: [phys.sx, phys.sy, phys.sw, phys.sh],
        cssW: s.cssW, cssH: s.cssH, timeSec, dtSec, darkMix,
        highContrast: isHighContrast(),
        quality: resolved.tier === 't3' ? 2 : resolved.tier === 't2' ? 1 : 0,
        motion, state, contrastRects: contrast.data, contrastCount: contrast.count,
      });
      tris += 1;
    }

    if (energyFlow.hasActive(timeSec)) {
      tris += energyFlow.render({
        cssW: s.cssW, cssH: s.cssH, timeSec, darkMix, phase: relayField.getPhase(),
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
    if (document.hidden) return;
    const nowSec = welcomeClock.now() * 0.001;
    const dtSec = lastSec > 0 ? Math.min(0.1, nowSec - lastSec) : 0.0167;
    viewRegistry.tickScroll(nowSec * 1000);
    const breathing = resolved.tier === 't3' && !isReducedMotion() && nowSec - lastBreatheSec >= 1 / 24;
    if (!dirty && !energyFlow?.hasActive(nowSec) && !breathing) return;
    if (breathing) lastBreatheSec = nowSec;
    dirty = false;
    const t0 = performance.now();
    renderFrame(nowSec, dtSec);
    if (governor) {
      const res = governor.recordFrame(performance.now() - t0, nowSec * 1000);
      if (res.changed) { resolved = { ...resolved, tier: res.tier, dpr: res.dpr }; applyTier(res.tier); updateSizes(); }
    }
  };

  const handleImpact = (evt: StageImpactEvent, atSec?: number) => {
    if (!energyFlow) return;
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
      energyFlow.spawnBurst(dstCss, tone, nowSec, resolved.maxSparks, isMobile);
    } else if (evt.kind === 'shockwave') {
      if (impactGate.triggerWave(nowSec * 1000, isReducedMotion())) energyFlow.spawnWave(dstCss, tone, nowSec);
    } else {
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
  const onVisibility = () => { if (!document.hidden) dirty = true; };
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
    resetState: () => { impactGate.reset(); relayField?.reset(); energyFlow?.reset(); lastSec = 0; dirty = true; },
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
