import { Renderer, type OGLRenderingContext } from 'ogl';
import { OBSIDIAN_PULSE_EVENT, type ObsidianPulseDetail } from '../../obsidianPulse';
import {
  getCoreState,
  getRegisteredStageViews,
  setActiveTier,
  setCoreState,
  setFastScrolling,
  setStageReady,
  subscribeCoreState,
  subscribeStageImpact,
  subscribeStageViews,
  type StageImpactEvent,
  type WxTierCode,
} from '../stageBridge';
import { createPostChain, type PostChain } from './gl/postChain';
import { createImpactOverlayController, type ImpactOverlayHandle } from './ImpactOverlay';
import { QualityGovernor, resolveInitialQuality, type ResolvedQuality } from './qualityGovernor';
import { createShaftBackdrop, type ShaftBackdropScene } from './scenes/shaftBackdrop';
import { createVxCoreScene, type VxCoreScene } from './scenes/vxCore';
import { installVerifyDriver, isVerifyMode, type WxVerifyStats } from './verifyDriver';
import { ViewRegistry } from './viewRegistry';

export interface StageSchedulerOptions {
  stageCanvas: HTMLCanvasElement;
  impactCanvas: HTMLCanvasElement;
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

function isDarkMode(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
}

function isHighContrast(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-contrast: more)').matches
  );
}

function isReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function getStoredVfx(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('vossan_wx_vfx_tier') : null;
  } catch {
    return null;
  }
}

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
    isMobileViewport: typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  });
}

export function startStageScheduler(opts: StageSchedulerOptions): StageSchedulerHandle {
  const { stageCanvas, impactCanvas, rootElement } = opts;

  let disposed = false;
  let contextLostCount = 0;
  let rafId = 0;
  let lastNowMs = 0;
  let elapsedSec = 0;
  let dirty = true;
  let themeDarkTarget = isDarkMode() ? 1 : 0;
  let darkMix = themeDarkTarget;
  let lastRenderTimeSec = 0;
  let pulseStartSec = -10;
  let pulsePos: [number, number] = [0.72, 0.52];
  let igniteStartSec = -10;
  let lastIgniteNonce = getCoreState().igniteNonce;
  let lastChannelNonce = getCoreState().channelNonce;
  let pointerTarget: [number, number] = [0, 0];
  let pointerSmooth: [number, number] = [0, 0];
  let lastFrameIndex = -1;

  let renderer: Renderer | null = null;
  let gl: OGLRenderingContext | null = null;
  let postChain: PostChain | null = null;
  let shaft: ShaftBackdropScene | null = null;
  let vxCore: VxCoreScene | null = null;
  let impact: ImpactOverlayHandle | null = null;
  let governor: QualityGovernor | null = null;
  let resolved: ResolvedQuality = readQuality('');

  const verifyMode = isVerifyMode();

  let readyResolve: (() => void) | null = null;
  const readyPromise = new Promise<void>((resolve) => {
    readyResolve = resolve;
  });

  const viewRegistry = new ViewRegistry({
    root: rootElement,
    onFastScrollChange: (fast) => {
      setFastScrolling(fast);
      dirty = true;
    },
  });

  const syncViews = () => {
    viewRegistry.setViews(getRegisteredStageViews());
    dirty = true;
  };
  syncViews();

  const applyTier = (tier: WxTierCode) => {
    rootElement.setAttribute('data-wx-tier', tier);
    setActiveTier(tier);
    opts.onTierChange?.(tier);
  };

  const getEffectiveBufferSize = () => {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    const dpr = governor ? governor.dpr : resolved.dpr;
    const scale = resolved.renderScale;
    const isMobile = cssW < 640;
    const bloomLevels =
      resolved.tier === 't0s' || resolved.tier === 't0p' || resolved.tier === 't1'
        ? 0
        : resolved.tier === 't3'
          ? 5
          : isMobile
            ? 3
            : 4;
    const useStreak = bloomLevels >= 4 && !isMobile;
    return {
      cssW,
      cssH,
      dpr,
      scale,
      isMobile,
      bufW: Math.max(1, Math.round(cssW * dpr * scale)),
      bufH: Math.max(1, Math.round(cssH * dpr * scale)),
      bloomLevels,
      useStreak,
    };
  };

  const updateSizes = () => {
    if (!renderer || !gl || !postChain) return;
    const s = getEffectiveBufferSize();
    renderer.dpr = s.dpr * s.scale;
    renderer.setSize(s.cssW, s.cssH);
    // Keep canvas CSS layout pinned to full viewport regardless of renderScale
    stageCanvas.style.width = `${s.cssW}px`;
    stageCanvas.style.height = `${s.cssH}px`;
    postChain.resize(
      s.bufW,
      s.bufH,
      s.bloomLevels,
      s.useStreak,
      s.bloomLevels > 0,
    );
    impact?.resize(s.cssW, s.cssH, s.dpr);
    viewRegistry.remeasure();
    dirty = true;
  };

  const disposeGl = () => {
    if (vxCore) {
      vxCore.dispose();
      vxCore = null;
    }
    if (shaft) {
      shaft.dispose();
      shaft = null;
    }
    if (postChain) {
      postChain.dispose();
      postChain = null;
    }
    if (impact) {
      impact.dispose();
      impact = null;
    }
    if (gl) {
      const lose = gl.getExtension('WEBGL_lose_context');
      lose?.loseContext();
    }
    renderer = null;
    gl = null;
  };

  const initGl = (): boolean => {
    try {
      renderer = new Renderer({
        canvas: stageCanvas,
        webgl: 2,
        alpha: false,
        antialias: false,
        depth: true,
        stencil: false,
        powerPreference: 'default',
        preserveDrawingBuffer: verifyMode,
      });
      gl = renderer.gl;
    } catch {
      applyTier('t0p');
      setStageReady(false);
      opts.onReadyChange?.(false);
      readyResolve?.();
      return false;
    }

    const rendererStr = getUnmaskedRenderer(gl as unknown as WebGL2RenderingContext);
    resolved = readQuality(rendererStr);
    governor = new QualityGovernor(resolved);
    applyTier(resolved.tier);

    const s = getEffectiveBufferSize();
    renderer.dpr = s.dpr * s.scale;
    renderer.setSize(s.cssW, s.cssH);
    stageCanvas.style.width = `${s.cssW}px`;
    stageCanvas.style.height = `${s.cssH}px`;

    shaft = createShaftBackdrop(gl);
    vxCore = createVxCoreScene(gl, s.isMobile);
    postChain = createPostChain(gl, {
      width: s.bufW,
      height: s.bufH,
      bloomLevels: s.bloomLevels,
      useAnamorphicStreak: s.useStreak,
      useChromatic: s.bloomLevels > 0,
    });

    impact = createImpactOverlayController(impactCanvas);
    impact?.setQuality(resolved.tier, resolved.maxSparks, isReducedMotion());
    impact?.resize(s.cssW, s.cssH, s.dpr);

    setStageReady(true);
    opts.onReadyChange?.(true);
    readyResolve?.();
    return true;
  };

  const renderFrame = (timeSec: number, dtSec: number) => {
    if (disposed || !gl || !renderer || !postChain || !shaft) return;

    lastRenderTimeSec = timeSec;
    const s = getEffectiveBufferSize();

    // Smooth 150ms theme blend (instant in verify mode)
    if (verifyMode) {
      darkMix = themeDarkTarget;
      pointerSmooth[0] = pointerTarget[0];
      pointerSmooth[1] = pointerTarget[1];
    } else {
      const blendRate = dtSec > 0 ? Math.min(1, dtSec / 0.15) : 1;
      darkMix += (themeDarkTarget - darkMix) * blendRate;
      const ptrRate = dtSec > 0 ? Math.min(1, dtSec * 8) : 1;
      pointerSmooth[0] += (pointerTarget[0] - pointerSmooth[0]) * ptrRate;
      pointerSmooth[1] += (pointerTarget[1] - pointerSmooth[1]) * ptrRate;
    }

    const core = getCoreState();
    if (core.igniteNonce !== lastIgniteNonce) {
      lastIgniteNonce = core.igniteNonce;
      igniteStartSec = timeSec;
    }
    if (core.channelNonce !== lastChannelNonce) {
      lastChannelNonce = core.channelNonce;
    }

    const pulseElapsed = timeSec - pulseStartSec;
    const pulseProgress = pulseElapsed >= 0 && pulseElapsed < 0.58 ? pulseElapsed / 0.58 : 0;

    const igniteElapsed = core.igniteAt !== null ? timeSec - core.igniteAt : timeSec - igniteStartSec;
    const kicker = igniteElapsed >= 0 && igniteElapsed < 1.2
      ? Math.sin(Math.min(1, igniteElapsed / 1.2) * Math.PI)
      : 0;

    // 1. Render vertical hangar shaft into HDR scene FBO
    gl.renderer.bindFramebuffer(postChain.sceneTarget);
    gl.viewport(0, 0, postChain.sceneTarget.width, postChain.sceneTarget.height);
    gl.renderer.disable(gl.SCISSOR_TEST);
    gl.renderer.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    shaft.update({
      width: postChain.sceneTarget.width,
      height: postChain.sceneTarget.height,
      time: timeSec,
      scrollProgress: viewRegistry.getScrollProgress(),
      darkMix,
      pulseProgress,
      pulsePos,
      kicker,
      charge: core.charge,
      pointer: pointerSmooth,
      isMobile: s.isMobile,
    });
    shaft.mesh.draw({ camera: undefined });

    // 1b. Render sculpted vxCore inside hero-core physical-pixel aligned scissor rect
    const coreVp = viewRegistry.getViewport('hero-core', s.cssW, s.cssH, s.dpr * s.scale);
    if (vxCore && coreVp) {
      // Rebuild mobile/desktop LOD if viewport crosses 640px breakpoint
      if (vxCore.isMobileLod !== s.isMobile) {
        vxCore.dispose();
        vxCore = createVxCoreScene(gl, s.isMobile);
      }
      vxCore.render({
        viewport: coreVp,
        bufferWidth: postChain.sceneTarget.width,
        bufferHeight: postChain.sceneTarget.height,
        dprScale: s.dpr * s.scale,
        cssWidth: s.cssW,
        timeSec,
        dtSec,
        darkMix,
        core,
        kickerIntensity: kicker,
        igniteMix: kicker,
        reducedMotion: isReducedMotion(),
        verifyMode,
      });
    }

    // 2. Post-processing pyramid + ACES + Contrast Guard
    const contrast = viewRegistry.getContrastUniforms(s.cssW, s.cssH);
    postChain.render({
      darkMix,
      highContrast: isHighContrast(),
      time: timeSec,
      contrastRects: contrast.data,
      contrastCount: contrast.count,
      bloomBoost: 1 + kicker * 0.22 + core.charge * 0.14,
    });

    // 3. Impact Overlay (z=35)
    impact?.renderAt(timeSec);

    if (verifyMode) {
      gl.flush();
    }
  };

  const loop = (nowMs: number) => {
    if (disposed || verifyMode) return;
    rafId = requestAnimationFrame(loop);

    if (typeof document !== 'undefined' && document.hidden) {
      lastNowMs = nowMs;
      return;
    }

    const dtMs = lastNowMs > 0 ? Math.min(100, nowMs - lastNowMs) : 16.67;
    lastNowMs = nowMs;
    elapsedSec += dtMs * 0.001;

    viewRegistry.tickScroll(nowMs);

    const frameStart = performance.now();

    // T0-Static only renders on demand
    if (resolved.tier === 't0s' && !dirty) return;

    // T1-Lite runs background at half rate ("one in two")
    if (resolved.tier === 't1') {
      const idx = Math.floor(elapsedSec * 30);
      if (idx === lastFrameIndex && !dirty) return;
      lastFrameIndex = idx;
    }

    // Demand-only hysteresis mode under severe sustained load
    if (governor?.demandOnly && !dirty && !impact?.hasActiveEffects(elapsedSec)) {
      return;
    }

    dirty = false;
    renderFrame(elapsedSec, dtMs * 0.001);

    const frameMs = performance.now() - frameStart;
    if (governor) {
      const res = governor.recordFrame(frameMs, nowMs);
      if (res.changed) {
        resolved = { ...resolved, tier: res.tier, dpr: res.dpr };
        applyTier(res.tier);
        updateSizes();
      }
    }
  };

  const onPulse = (e: Event) => {
    const detail = (e as CustomEvent<ObsidianPulseDetail>).detail;
    pulseStartSec = verifyMode ? lastRenderTimeSec : elapsedSec;
    if (detail) {
      const nx = typeof detail.x === 'number'
        ? detail.x
        : typeof detail.clientX === 'number'
          ? detail.clientX / Math.max(1, window.innerWidth)
          : 0.72;
      const ny = typeof detail.y === 'number'
        ? detail.y
        : typeof detail.clientY === 'number'
          ? 1 - detail.clientY / Math.max(1, window.innerHeight)
          : 0.52;
      pulsePos = [Math.max(0, Math.min(1, nx)), Math.max(0, Math.min(1, ny))];
    }
    dirty = true;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || window.innerWidth < 640) return;
    pointerTarget = [
      (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      1 - (e.clientY / Math.max(1, window.innerHeight)) * 2,
    ];
    dirty = true;
  };

  const onResize = () => updateSizes();

  const onVisibility = () => {
    if (!document.hidden) {
      lastNowMs = 0;
      dirty = true;
    }
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLostCount += 1;
    setStageReady(false);
    opts.onReadyChange?.(false);
    applyTier('t0p');
  };

  const onContextRestored = () => {
    if (contextLostCount > 1) {
      applyTier('t0p');
      return;
    }
    initGl();
    dirty = true;
  };

  const classObserver = new MutationObserver(() => {
    const nextDark = isDarkMode() ? 1 : 0;
    if (nextDark !== themeDarkTarget) {
      themeDarkTarget = nextDark;
      dirty = true;
    }
    const nextVfx = document.documentElement.getAttribute('data-wx-vfx');
    if (nextVfx && gl) {
      const nextResolved = readQuality(getUnmaskedRenderer(gl as unknown as WebGL2RenderingContext));
      if (nextResolved.tier !== resolved.tier) {
        resolved = nextResolved;
        governor = new QualityGovernor(resolved);
        applyTier(resolved.tier);
        impact?.setQuality(resolved.tier, resolved.maxSparks, isReducedMotion());
        updateSizes();
      }
    }
  });
  classObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-wx-vfx'],
  });

  const unsubViews = subscribeStageViews(syncViews);
  const unsubCore = subscribeCoreState(() => {
    dirty = true;
  });
  const unsubImpact = subscribeStageImpact((evt: StageImpactEvent) => {
    impact?.pushEvent(evt, verifyMode ? lastRenderTimeSec : elapsedSec);
    if (evt.kind === 'impact' || evt.kind === 'shockwave') {
      igniteStartSec = verifyMode ? lastRenderTimeSec : elapsedSec;
    }
    dirty = true;
  });

  stageCanvas.addEventListener('webglcontextlost', onContextLost, false);
  stageCanvas.addEventListener('webglcontextrestored', onContextRestored, false);
  window.addEventListener(OBSIDIAN_PULSE_EVENT, onPulse);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  const ok = initGl();
  if (ok) {
    renderFrame(0, 0);
    if (!verifyMode) {
      rafId = requestAnimationFrame(loop);
    }
  }

  const getStats = (): WxVerifyStats => ({
    triangles: vxCore?.triangles ?? 0,
    hdrFormat: postChain?.caps.format ?? 'rgba8',
    bloomPasses: postChain?.bloomPasses ?? 0,
    coreAngleDeg: vxCore?.currentOpenAngleDeg ?? 18,
    lastTime: lastRenderTimeSec,
  });

  const uninstallVerify = installVerifyDriver({
    root: rootElement,
    ready: readyPromise,
    getTier: () => resolved.tier,
    getContexts: () => (gl ? 1 : 0) + (impact ? 1 : 0),
    renderAt: (seconds) => {
      themeDarkTarget = isDarkMode() ? 1 : 0;
      darkMix = themeDarkTarget;
      viewRegistry.remeasure();
      renderFrame(seconds, 0);
    },
    setState: (patch) => {
      setCoreState(patch);
    },
    emitImpact: (event, atSeconds) => {
      impact?.pushEvent(event, atSeconds ?? lastRenderTimeSec);
    },
    getStats,
  });

  return {
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      uninstallVerify();
      classObserver.disconnect();
      unsubViews();
      unsubCore();
      unsubImpact();
      viewRegistry.dispose();
      stageCanvas.removeEventListener('webglcontextlost', onContextLost, false);
      stageCanvas.removeEventListener('webglcontextrestored', onContextRestored, false);
      window.removeEventListener(OBSIDIAN_PULSE_EVENT, onPulse);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      disposeGl();
      setStageReady(false);
    },
  };
}
