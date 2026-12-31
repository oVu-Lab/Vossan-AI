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
  base: hexToLinear('#05070B'),
  blue: hexToLinear('#005bff'),
  hot: hexToLinear('#ff5120'),
  sun: hexToLinear('#ffbc44'),
  mint: hexToLinear('#32eaff'),
};

export const LIGHT_PALETTE: PaletteLinear = {
  base: hexToLinear('#f6fbff'),
  blue: hexToLinear('#005bff'),
  hot: hexToLinear('#ff5120'),
  sun: hexToLinear('#ffbc44'),
  mint: hexToLinear('#32eaff'),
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
    pointer: [number, number];
    art: readonly [number, number, number, number];
    clipRect: readonly [number, number, number, number];
    scissor: readonly [number, number, number, number];
    cssW: number;
    cssH: number;
    timeSec: number;
    dtSec: number;
    darkMix: number;
    motion: number;
    state: Readonly<StageSceneState>;
    contrastRects: Float32Array;
    contrastCount: number;
  }): void;
  getPhase(): number;
  reset(): void;
  dispose(): void;
}

export function createRelayFieldScene(gl: OGLRenderingContext): RelayFieldScene {
  const geometry = new Triangle(gl);
  const uniforms = {
    u_css: { value: [1, 1] as [number, number] },
    u_art: { value: [0, 0, 1, 1] as readonly number[] },
    u_steps: { value: 0 },
    u_cursor: { value: 0 },
    u_pointer: { value: [0, 0] },
    u_clip: { value: [0, 0, 1, 1] as [number, number, number, number] },
    u_feather: { value: 24 },
    u_time: { value: 0 },
    u_darkMix: { value: 1 },
    u_base: { value: [...DARK_PALETTE.base] as [number, number, number] },
    u_heat: { value: 0 },
    u_motion: { value: 1 },
    u_win: { value: 0 },
    u_contrastCount: { value: 0 },
    u_contrastRects: { value: new Array<number>(32).fill(0) },
  };
  const program = new Program(gl, { vertex: FIELD_VERT, fragment: RELAY_FIELD_FRAG, uniforms, depthTest: false, depthWrite: false, transparent: true });
  const mesh = new Mesh(gl, { geometry, program });
  let phase = 0;

  return {
    renderView(p) {
      if (p.scissor[2] <= 0 || p.scissor[3] <= 0) return;
      if (p.dtSec > 0 && p.motion > 0) phase += .12 * (1 + p.state.steps * .36) * p.motion * p.dtSec;
      uniforms.u_steps.value = p.state.steps;
      uniforms.u_cursor.value = p.state.cursor;
      uniforms.u_pointer.value = p.pointer;
      uniforms.u_art.value = p.art;
      uniforms.u_css.value[0] = p.cssW; uniforms.u_css.value[1] = p.cssH;
      uniforms.u_clip.value[0] = p.clipRect[0]; uniforms.u_clip.value[1] = p.clipRect[1];
      uniforms.u_clip.value[2] = p.clipRect[2]; uniforms.u_clip.value[3] = p.clipRect[3];
      uniforms.u_time.value = p.timeSec; uniforms.u_darkMix.value = p.darkMix;
      mixRgb(LIGHT_PALETTE.base, DARK_PALETTE.base, p.darkMix, uniforms.u_base.value);
      uniforms.u_heat.value = p.state.heat;
      uniforms.u_motion.value = p.motion;
      uniforms.u_win.value = p.state.winEnvelope;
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
