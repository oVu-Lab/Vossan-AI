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
  let lock = 0;
  let flowTime = 0;
  let lastStrike = -Infinity;
  let ignition = -Infinity;
  const fine = window.matchMedia('(pointer: fine)');
  const pointer: [number, number] = [0, 0];
  const aim: [number, number] = [0, 0];
  const recenter = () => {
    aim[0] = aim[1] = 0;
    dirty = true;
  };
  const steer = (event: PointerEvent) => {
    if (!heroVisible || !fine.matches || preference === 'lite' || isReducedMotion()) return;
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
      if (!window.WebGL2RenderingContext || !stageCanvas.getContext('webgl2', { depth: false, preserveDrawingBuffer: verifyMode })) throw new Error('WebGL2 unavailable');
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
      const width = right - left;
      const height = bottom - top;
      const blend = 1 - Math.exp(-16 * dtSec);
      const parallax = fine.matches && preference !== 'lite' && motion;
      for (let i = 0; i < 2; i++) {
        pointer[i] = parallax ? pointer[i] + (aim[i] - pointer[i]) * blend : 0;
      }
      if (parallax && Math.hypot(aim[0] - pointer[0], aim[1] - pointer[1]) > .001) dirty = true;
      const target = state.lock && motion ? 1 : 0;
      lock += (target - lock) * blend;
      if (Math.abs(target - lock) < .001) lock = target;
      if (target !== lock || (lock && preference !== 'lite' && !resolved.isSoftwareRenderer)) dirty = true;
      const button = lock ? rootElement.querySelector('.wx-hero .wx-start')?.getBoundingClientRect() : null;
      const focus: [number, number] = button
        ? [(button.left + button.width / 2 - left) / width, (button.top + button.height / 2 - top) / height]
        : [.5, .5];
      // A cold tap starts on the first drawable frame. Verification uses the virtual clock.
      if (state.strikeAt !== lastStrike) {
        lastStrike = state.strikeAt;
        // Use this frame's timestamp. A later clock sample can give lite mode
        // a negative age and leave it waiting for another input to redraw.
        ignition = !Number.isFinite(lastStrike) ? -Infinity : verifyMode ? lastStrike / 1000 : timeSec;
      }
      const age = timeSec - ignition;
      const cutting = age >= 0 && age < 1.35 && motion > 0;
      if (cutting) dirty = true;
      if (!verifyMode) flowTime += dtSec * motion * (1 + 5 * lock + 4 * (state.charge ?? 0) + (cutting ? 7 * (1 - age / 1.35) : 0));
      dial[0] = left + width * state.x;
      dial[1] = top + height * state.y;
      dial[2] = 0;
      relayField.renderView({
        focus, lock, age: cutting ? age : -1, pointer,
        clipRect: phys.clipRect,
        scissor: [phys.sx, phys.sy, phys.sw, phys.sh],
        cssW: s.cssW, cssH: s.cssH, timeSec: verifyMode ? (timeSec - 1.2) * motion : flowTime, darkMix,
        motion, state,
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
    renderFrame(verifyMode ? 0 : welcomeClock.now() / 1000, 0);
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
    resetState: () => { impactGate.reset(); relayField?.reset(); energyFlow?.reset(); lock = flowTime = lastSec = 0; ignition = -Infinity; dirty = true; },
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
