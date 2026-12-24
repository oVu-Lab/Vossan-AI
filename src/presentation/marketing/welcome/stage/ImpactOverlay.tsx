import { Renderer, type OGLRenderingContext } from 'ogl';
import type { StageImpactEvent } from '../stageBridge';
import type { WxTierCode } from '../stageBridge';

export interface ImpactOverlayHandle {
  renderAt: (seconds: number) => void;
  pushEvent: (event: StageImpactEvent, nowSeconds: number) => void;
  resize: (width: number, height: number, dpr: number) => void;
  hasActiveEffects: (nowSeconds: number) => boolean;
  setQuality: (tier: WxTierCode, maxSparks: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

/**
 * P4a clean WebGL2 skeleton for the z=35 Impact Overlay canvas.
 * Full Slash / Sparks / Shockwave / Impact Frame shaders activate in Phase 4b.
 */
export function createImpactOverlayController(canvas: HTMLCanvasElement): ImpactOverlayHandle | null {
  let renderer: Renderer | null = null;
  let gl: OGLRenderingContext | null = null;
  try {
    renderer = new Renderer({
      canvas,
      webgl: 2,
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
      preserveDrawingBuffer: false,
    });
    gl = renderer.gl;
  } catch {
    return null;
  }

  let disposed = false;
  let dpr = 1;
  let cssW = 1;
  let cssH = 1;

  const clear = () => {
    if (disposed || !gl) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };

  return {
    renderAt(_seconds: number) {
      clear();
    },
    pushEvent(_event: StageImpactEvent, _nowSeconds: number) {
      // Activated in Phase 4b
    },
    resize(width: number, height: number, nextDpr: number) {
      if (disposed || !renderer) return;
      cssW = Math.max(1, width);
      cssH = Math.max(1, height);
      dpr = Math.max(0.5, nextDpr);
      renderer.dpr = dpr;
      renderer.setSize(cssW, cssH);
      clear();
    },
    hasActiveEffects(_nowSeconds: number) {
      return false;
    },
    setQuality(_tier: WxTierCode, _maxSparks: number, _reducedMotion: boolean) {
      // Activated in Phase 4b
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (gl) {
        const lose = gl.getExtension('WEBGL_lose_context');
        lose?.loseContext();
      }
      renderer = null;
      gl = null;
    },
  };
}
