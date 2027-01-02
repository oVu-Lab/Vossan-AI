import { Geometry, Mesh, Program, type OGLRenderingContext } from 'ogl';
import type { Tone } from '../../juiceTypes';
import { createDeterministicRng, createSeqCounter } from '../deterministicRng';
import { FLOW_FRAG, FLOW_VERT } from '../shaders/energyFlow.glsl';
import { DARK_PALETTE, LIGHT_PALETTE } from './relayField';

const MAX_COMETS = 32; // 4 x 8 segments
const MAX_STRANDS = 64; // desktop max; mobile caps at 32
const MAX_BEAMS = 48; // desktop max; mobile caps at 24
const MAX_SPARKS = 72; // desktop max; mobile caps at 36
const MAX_WAVES = 2;
const MAX_INSTANCES = MAX_COMETS + MAX_STRANDS + MAX_BEAMS + MAX_SPARKS + MAX_WAVES;

interface PoolEntry {
  active: boolean;
  kind: number; // 0 comet, 1 strand, 2 spark, 3 wave, 4 beam
  birthSec: number;
  durSec: number;
  seed: number;
  p0x: number; p0y: number; p1x: number; p1y: number;
  p2x: number; p2y: number; p3x: number; p3y: number;
  s0: number; s1: number; width: number; alpha: number;
  r: number; g: number; b: number;
  kx: number; ky: number; kg: number; kw: number;
}

export interface EnergyFlowScene {
  spawnConduit(srcCss: [number, number], dstCss: [number, number], tone: Tone, nowSec: number, durSec?: number): void;
  spawnBurst(originCss: [number, number], tone: Tone, nowSec: number, count: number, isMobile: boolean): void;
  spawnWave(originCss: [number, number], tone: Tone, nowSec: number, levelUp: boolean): void;
  hasActive(nowSec: number): boolean;
  render(params: {
    cssW: number; cssH: number; timeSec: number; darkMix: number; phase: number;
    dial: [number, number, number];
    clipRect: readonly [number, number, number, number];
    scissor: readonly [number, number, number, number];
  }): number;
  getTriangles(nowSec: number): number;
  reset(): void;
  dispose(): void;
}

function toneLinear(tone: Tone, dark: boolean): [number, number, number] {
  const pal = dark ? DARK_PALETTE : LIGHT_PALETTE;
  if (tone === 'ignite') return pal.hot;
  if (tone === 'emerald' || tone === 'ice' && dark) return pal.mint;
  if (tone === 'gold') return pal.sun;
  return pal.blue;
}

export function createEnergyFlowScene(gl: OGLRenderingContext): EnergyFlowScene {
  const seq = createSeqCounter();
  const entries: PoolEntry[] = Array.from({ length: MAX_INSTANCES }, () => ({
    active: false, kind: 0, birthSec: -10, durSec: 0, seed: 0,
    p0x: 0, p0y: 0, p1x: 0, p1y: 0, p2x: 0, p2y: 0, p3x: 0, p3y: 0,
    s0: 0, s1: 1, width: 1, alpha: 0, r: 1, g: 1, b: 1, kx: 0, ky: 0, kg: 0, kw: 0,
  }));

  const p01 = new Float32Array(MAX_INSTANCES * 4);
  const p23 = new Float32Array(MAX_INSTANCES * 4);
  const life = new Float32Array(MAX_INSTANCES * 4);
  const shape = new Float32Array(MAX_INSTANCES * 4);
  const color = new Float32Array(MAX_INSTANCES * 3);
  const kick = new Float32Array(MAX_INSTANCES * 4);

  const quadPos = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
  const quadIdx = new Uint16Array([0, 1, 2, 0, 2, 3]);

  const geometry = new Geometry(gl, {
    position: { size: 2, data: quadPos },
    index: { data: quadIdx },
    a_p01: { instanced: 1, size: 4, data: p01 },
    a_p23: { instanced: 1, size: 4, data: p23 },
    a_life: { instanced: 1, size: 4, data: life },
    a_shape: { instanced: 1, size: 4, data: shape },
    a_color: { instanced: 1, size: 3, data: color },
    a_kick: { instanced: 1, size: 4, data: kick },
  });

  const uniforms = {
    u_css: { value: [1, 1] as [number, number] },
    u_time: { value: 0 },
    u_dial: { value: [0, 0, 0] },
    u_darkMix: { value: 1 },
    u_phase: { value: 0 },
    u_clip: { value: [0, 0, 1, 1] as [number, number, number, number] },
    u_feather: { value: 24 },
  };
  const program = new Program(gl, { vertex: FLOW_VERT, fragment: FLOW_FRAG, uniforms, depthTest: false, depthWrite: false, transparent: true, cullFace: false });
  const mesh = new Mesh(gl, { geometry, program });

  const allocSlot = (kind: number, nowSec: number): PoolEntry => {
    for (const e of entries) if (!e.active || nowSec >= e.birthSec + e.durSec) return e;
    // Evict decorative beams (4) before oldest sparks (2), never active comets (0) if possible
    const preferOrder = [4, 1, 2, 3, 0];
    for (const k of preferOrder) {
      let oldest: PoolEntry | null = null;
      for (const e of entries) if (e.kind === k && (!oldest || e.birthSec < oldest.birthSec)) oldest = e;
      if (oldest) return oldest;
    }
    return entries[kind % entries.length];
  };

  return {
    spawnConduit(src, dst, tone, nowSec, durSec = 0.42) {
      const rgb = toneLinear(tone, document.documentElement.classList.contains('dark'));
      const midX = (src[0] + dst[0]) * 0.5;
      const lift = Math.max(-40, Math.min(40, (src[1] - dst[1]) * 0.25 - 18));
      for (let i = 0; i < 8; i++) {
        const e = allocSlot(0, nowSec);
        e.active = true; e.kind = 0; e.birthSec = nowSec; e.durSec = durSec; e.seed = i / 8;
        e.p0x = src[0]; e.p0y = src[1]; e.p1x = midX; e.p1y = src[1] + lift;
        e.p2x = midX; e.p2y = dst[1] + lift; e.p3x = dst[0]; e.p3y = dst[1];
        e.s0 = i / 8; e.s1 = (i + 1) / 8; e.width = 0.65 + 4.25 * ((i + 1) / 8);
        e.alpha = 0.2 + 0.8 * Math.pow((i + 1) / 8, 2);
        e.r = rgb[0]; e.g = rgb[1]; e.b = rgb[2];
        e.kx = 0; e.ky = 0; e.kg = 0; e.kw = 0;
      }
    },
    spawnBurst(origin, tone, nowSec, count, isMobile) {
      const cap = isMobile ? 36 : MAX_SPARKS;
      const n = Math.max(0, Math.min(cap, count));
      const baseSeq = seq.nextSeq();
      const rgb = toneLinear(tone, document.documentElement.classList.contains('dark'));
      for (let i = 0; i < n; i++) {
        const rng = createDeterministicRng(baseSeq, i);
        const angle = (i % 2 ? Math.PI : 0) - .45 + rng.range(-.48, .48);
        const speed = rng.range(520, isMobile ? 910 : 1500);
        const grav = rng.range(240, 560);
        const len = rng.range(5, 18);
        const wid = rng.range(1, 2.5);
        const dur = rng.range(.32, .68);
        const e = allocSlot(2, nowSec);
        e.active = true; e.kind = 2; e.birthSec = nowSec; e.durSec = dur; e.seed = i / Math.max(1, n);
        e.p0x = origin[0]; e.p0y = origin[1]; e.p1x = 0; e.p1y = 0; e.p2x = 0; e.p2y = 0; e.p3x = 0; e.p3y = 0;
        e.s0 = len; e.s1 = dur; e.width = wid; e.alpha = 0.9;
        e.r = rgb[0]; e.g = rgb[1]; e.b = rgb[2];
        e.kx = Math.cos(angle) * speed; e.ky = Math.sin(angle) * speed; e.kg = grav; e.kw = 0;
      }
    },
    spawnWave(origin, tone, nowSec, levelUp) {
      const rgb = toneLinear(tone, document.documentElement.classList.contains('dark'));
      const e = allocSlot(3, nowSec);
      e.active = true; e.kind = 3; e.birthSec = nowSec; e.durSec = levelUp ? .72 : .52; e.seed = 0;
      e.p0x = origin[0]; e.p0y = origin[1]; e.p1x = 0; e.p1y = 0; e.p2x = 0; e.p2y = 0; e.p3x = 0; e.p3y = 0;
      e.s0 = 0; e.s1 = 1; e.width = 1.2; e.alpha = 0.72;
      e.r = rgb[0]; e.g = rgb[1]; e.b = rgb[2]; e.kx = 0; e.ky = 0; e.kg = 0; e.kw = levelUp ? 1 : 0;
    },
    hasActive(nowSec) {
      for (const e of entries) if (e.active && nowSec >= e.birthSec && nowSec < e.birthSec + e.durSec) return true;
      return false;
    },
    getTriangles(nowSec) {
      let count = 0;
      for (const e of entries) if (e.active && nowSec >= e.birthSec && nowSec < e.birthSec + e.durSec) count++;
      return count * 2;
    },
    render(p) {
      let count = 0;
      for (const e of entries) {
        if (!e.active || p.timeSec < e.birthSec || p.timeSec >= e.birthSec + e.durSec) { e.active = false; continue; }
        const o4 = count * 4; const o3 = count * 3;
        p01[o4] = e.p0x; p01[o4 + 1] = e.p0y; p01[o4 + 2] = e.p1x; p01[o4 + 3] = e.p1y;
        p23[o4] = e.p2x; p23[o4 + 1] = e.p2y; p23[o4 + 2] = e.p3x; p23[o4 + 3] = e.p3y;
        life[o4] = e.birthSec; life[o4 + 1] = e.durSec; life[o4 + 2] = e.seed; life[o4 + 3] = e.kind;
        shape[o4] = e.s0; shape[o4 + 1] = e.s1; shape[o4 + 2] = e.width; shape[o4 + 3] = e.alpha;
        color[o3] = e.r; color[o3 + 1] = e.g; color[o3 + 2] = e.b;
        kick[o4] = e.kx; kick[o4 + 1] = e.ky; kick[o4 + 2] = e.kg; kick[o4 + 3] = e.kw;
        count++;
      }
      if (count === 0 || p.scissor[2] <= 0 || p.scissor[3] <= 0) return 0;
      geometry.instancedCount = count;
      geometry.attributes.a_p01.needsUpdate = true;
      geometry.attributes.a_p23.needsUpdate = true;
      geometry.attributes.a_life.needsUpdate = true;
      geometry.attributes.a_shape.needsUpdate = true;
      geometry.attributes.a_color.needsUpdate = true;
      geometry.attributes.a_kick.needsUpdate = true;
      uniforms.u_css.value[0] = p.cssW; uniforms.u_css.value[1] = p.cssH;
      uniforms.u_dial.value = p.dial;
      uniforms.u_time.value = p.timeSec; uniforms.u_darkMix.value = p.darkMix; uniforms.u_phase.value = p.phase;
      uniforms.u_clip.value[0] = p.clipRect[0]; uniforms.u_clip.value[1] = p.clipRect[1];
      uniforms.u_clip.value[2] = p.clipRect[2]; uniforms.u_clip.value[3] = p.clipRect[3];
      gl.renderer.enable(gl.SCISSOR_TEST);
      gl.scissor(p.scissor[0], p.scissor[1], p.scissor[2], p.scissor[3]);
      gl.renderer.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      mesh.draw({ camera: undefined });
      return count * 2;
    },
    reset() {
      seq.reset();
      for (const e of entries) e.active = false;
    },
    dispose() { geometry.remove(); program.remove(); },
  };
}
