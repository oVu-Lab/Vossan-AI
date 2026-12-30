import { Mesh, Program, Triangle, type OGLRenderingContext } from 'ogl';
import type { StageSceneState } from '../../stageBridge';
import { FIELD_VERT, RELAY_FIELD_FRAG } from '../shaders/relayField.glsl';

export interface PaletteLinear {
  base: [number, number, number];
  blue: [number, number, number];
  hot: [number, number, number];
  sun: [number, number, number];
  mint: [number, number, number];
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [
    srgbToLinear(((n >> 16) & 0xff) / 255),
    srgbToLinear(((n >> 8) & 0xff) / 255),
    srgbToLinear((n & 0xff) / 255),
  ];
}

export const DARK_PALETTE: PaletteLinear = {
  base: hexToLinear('#090909'),
  blue: hexToLinear('#FAFAFA'),
  hot: hexToLinear('#FF5928'),
  sun: hexToLinear('#FFD093'),
  mint: hexToLinear('#85FFDA'),
};

export const LIGHT_PALETTE: PaletteLinear = {
  base: hexToLinear('#FAF9F6'),
  blue: hexToLinear('#101010'),
  hot: hexToLinear('#B12C00'),
  sun: hexToLinear('#903A00'),
  mint: hexToLinear('#006348'),
};

export function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
  out: [number, number, number],
): void {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

export interface RelayFieldScene {
  renderView(params: {
    viewIndex: number;
    viewRect: readonly [number, number, number, number];
    clipRect: readonly [number, number, number, number];
    scissor: readonly [number, number, number, number];
    cssW: number;
    cssH: number;
    timeSec: number;
    dtSec: number;
    darkMix: number;
    highContrast: boolean;
    quality: number;
    motion: number;
    state: Readonly<StageSceneState>;
    contrastRects: Float32Array;
    contrastCount: number;
  }): void;
  getPhase(): number;
  reset(): void;
  dispose(): void;
}

const HEAT_SPEED = [1, 1.12, 1.6, 2.35] as const;

export function createRelayFieldScene(gl: OGLRenderingContext): RelayFieldScene {
  const geometry = new Triangle(gl);
  const uniforms = {
    u_css: { value: [1, 1] as [number, number] },
    u_viewRect: { value: [0, 0, 1, 1] as [number, number, number, number] },
    u_habitsRect: { value: [0, 0, 0, 0] as [number, number, number, number] },
    u_clip: { value: [0, 0, 1, 1] as [number, number, number, number] },
    u_feather: { value: 24 },
    u_view: { value: 0 },
    u_quality: { value: 2 },
    u_time: { value: 0 },
    u_darkMix: { value: 1 },
    u_highContrast: { value: 0 },
    u_base: { value: [...DARK_PALETTE.base] as [number, number, number] },
    u_blue: { value: [...DARK_PALETTE.blue] as [number, number, number] },
    u_hot: { value: [...DARK_PALETTE.hot] as [number, number, number] },
    u_sun: { value: [...DARK_PALETTE.sun] as [number, number, number] },
    u_mint: { value: [...DARK_PALETTE.mint] as [number, number, number] },
    u_heat: { value: 0 },
    u_charge: { value: 0 },
    u_xp: { value: 0.8 },
    u_focusCoherence: { value: 0 },
    u_phase: { value: 0 },
    u_motion: { value: 1 },
    u_win: { value: 0 },
    u_pointerUv: { value: [-1, -1] as [number, number] },
    u_activeNodeUv: { value: [-1, -1] as [number, number] },
    u_launchCenter: { value: [-1, -1] as [number, number] },
    u_habitMask: { value: [0, 0] as [number, number] },
    u_actionMask: { value: 0 },
    u_layout: { value: [3, 28, 0, -1] as [number, number, number, number] },
    u_links: { value: [0, 0] as [number, number] },
    u_sweep: { value: [0, 0] as [number, number] },
    u_contrastCount: { value: 0 },
    u_contrastRects: { value: new Array<number>(32).fill(0) },
  };
  const program = new Program(gl, { vertex: FIELD_VERT, fragment: RELAY_FIELD_FRAG, uniforms, depthTest: false, depthWrite: false, transparent: true });
  const mesh = new Mesh(gl, { geometry, program });
  let phase = 0;

  return {
    renderView(p) {
      if (p.scissor[2] <= 0 || p.scissor[3] <= 0) return;
      const heatIdx = p.state.heat >= 1 ? 3 : p.state.heat >= 0.6 ? 2 : p.state.heat >= 0.25 ? 1 : 0;
      const q = p.state.rehearsalElapsedSec >= 0 ? Math.min(1, p.state.rehearsalElapsedSec / 3) : -1;
      const speed = q >= 0 ? 1 + 0.6 * q : HEAT_SPEED[heatIdx];
      if (p.dtSec > 0 && p.motion > 0) phase += 0.12 * speed * p.motion * p.dtSec;

      uniforms.u_css.value[0] = p.cssW; uniforms.u_css.value[1] = p.cssH;
      uniforms.u_viewRect.value[0] = p.viewRect[0]; uniforms.u_viewRect.value[1] = p.viewRect[1];
      uniforms.u_viewRect.value[2] = p.viewRect[2]; uniforms.u_viewRect.value[3] = p.viewRect[3];
      uniforms.u_clip.value[0] = p.clipRect[0]; uniforms.u_clip.value[1] = p.clipRect[1];
      uniforms.u_clip.value[2] = p.clipRect[2]; uniforms.u_clip.value[3] = p.clipRect[3];
      uniforms.u_habitsRect.value[0] = p.state.habitsRect[0]; uniforms.u_habitsRect.value[1] = p.state.habitsRect[1];
      uniforms.u_habitsRect.value[2] = p.state.habitsRect[2]; uniforms.u_habitsRect.value[3] = p.state.habitsRect[3];
      uniforms.u_view.value = p.viewIndex; uniforms.u_quality.value = p.quality;
      uniforms.u_time.value = p.timeSec; uniforms.u_darkMix.value = p.darkMix;
      uniforms.u_highContrast.value = p.highContrast ? 1 : 0;
      mixRgb(LIGHT_PALETTE.base, DARK_PALETTE.base, p.darkMix, uniforms.u_base.value);
      mixRgb(LIGHT_PALETTE.blue, DARK_PALETTE.blue, p.darkMix, uniforms.u_blue.value);
      mixRgb(LIGHT_PALETTE.hot, DARK_PALETTE.hot, p.darkMix, uniforms.u_hot.value);
      mixRgb(LIGHT_PALETTE.sun, DARK_PALETTE.sun, p.darkMix, uniforms.u_sun.value);
      mixRgb(LIGHT_PALETTE.mint, DARK_PALETTE.mint, p.darkMix, uniforms.u_mint.value);
      uniforms.u_heat.value = p.state.heat; uniforms.u_charge.value = p.state.charge;
      uniforms.u_xp.value = p.state.xpRatio; uniforms.u_focusCoherence.value = p.state.focusCoherence;
      uniforms.u_phase.value = phase; uniforms.u_motion.value = p.motion; uniforms.u_win.value = p.state.winEnvelope;
      uniforms.u_activeNodeUv.value[0] = p.state.activeNodeUv[0]; uniforms.u_activeNodeUv.value[1] = p.state.activeNodeUv[1];
      uniforms.u_launchCenter.value[0] = p.state.launchCenter[0]; uniforms.u_launchCenter.value[1] = p.state.launchCenter[1];
      uniforms.u_habitMask.value[0] = p.state.habitMask[0]; uniforms.u_habitMask.value[1] = p.state.habitMask[1];
      uniforms.u_actionMask.value = p.state.actionMask;
      uniforms.u_layout.value[0] = p.state.cut; uniforms.u_layout.value[1] = p.state.gapPx;
      uniforms.u_layout.value[2] = p.state.activeSide; uniforms.u_layout.value[3] = p.state.rehearsalElapsedSec;
      uniforms.u_links.value[0] = p.state.linksMask[0]; uniforms.u_links.value[1] = p.state.linksMask[1];
      uniforms.u_sweep.value[0] = p.state.sweep[0]; uniforms.u_sweep.value[1] = p.state.sweep[1];
      uniforms.u_contrastCount.value = p.contrastCount;
      Object.assign(uniforms.u_contrastRects.value, p.contrastRects);

      gl.renderer.enable(gl.SCISSOR_TEST);
      gl.scissor(p.scissor[0], p.scissor[1], p.scissor[2], p.scissor[3]);
      gl.renderer.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      mesh.draw({ camera: undefined });
    },
    getPhase: () => phase,
    reset: () => { phase = 0; },
    dispose: () => { geometry.remove(); program.remove(); },
  };
}
