import { Camera, Geometry, Mesh, Program, Transform, type OGLRenderingContext } from 'ogl';
import type { CoreChannelId, CoreVisualState } from '../../stageBridge';
import {
  createInnerCrystalCore,
  createMicroCrystalShard,
  createOpticalOrbitArc,
  createOuterCrystalShell,
  createPrismShard,
  estimateVxCoreTriangles,
  type GeometryBuffers,
} from '../geometry/primitives';
import { HARD_SURFACE_FRAG, HARD_SURFACE_VERT } from '../shaders/hardSurface.glsl';
import type { PhysicalViewport } from '../viewRegistry';

export interface VxCoreScene {
  triangles: number;
  isMobileLod: boolean;
  currentOpenAngleDeg: number;
  render: (params: {
    viewport: PhysicalViewport;
    bufferWidth: number;
    bufferHeight: number;
    dprScale: number;
    cssWidth: number;
    timeSec: number;
    dtSec: number;
    darkMix: number;
    core: Readonly<CoreVisualState>;
    kickerIntensity: number;
    igniteMix: number;
    reducedMotion: boolean;
    verifyMode: boolean;
  }) => void;
  dispose: () => void;
}

type RGB = readonly [number, number, number];
// [split, flareDeg, staggerY, liftY, twistDeg, arcScale, spinRate, splitGlow, igniteGlint, darkRGB, lightRGB]
type Preset = readonly [number, number, number, number, number, number, number, number, number, RGB, RGB];

const PRESETS: Record<'standby' | CoreChannelId | 'ignite', Preset> = {
  standby: [0.08, 8, 0, 0, 0, 1, 1, 0.36, 0, [0.302, 0.569, 1], [0.114, 0.31, 0.878]],
  habits: [0.3, 22, 0, 0, 8, 1.12, 1.25, 0.82, 0, [0.282, 0.941, 0.784], [0.043, 0.478, 0.459]],
  focus: [0.14, 12, 0.16, 0, -6, 0.86, 2.8, 0.68, 0, [0.302, 0.51, 1], [0.114, 0.31, 0.878]],
  level: [0.42, 34, 0.16, 0.1, 32, 1.22, 2.1, 1, 0.84, [0.52, 0.78, 1], [0.06, 0.36, 0.84]],
  ignite: [0.56, 52, 0, 0.14, 22, 1.28, 4, 1, 0.68, [0.498, 0.91, 1], [0.114, 0.31, 0.878]],
};

// [rx, rz, yAmp, inclX, inclZ, phase0, speed, tilt]
const MICRO_ORBITS: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
  [1.56, 1.24, 0.18, 18, -12, 0.15, 0.42, 0.4],
  [1.72, 1.38, 0.24, -24, 16, 1.05, -0.36, -0.6],
  [1.32, 1.12, 0.14, 36, 22, 1.85, 0.54, 0.8],
  [1.64, 1.28, 0.22, -14, -28, 2.65, -0.48, 0.2],
  [1.46, 1.18, 0.28, 28, -20, 3.45, 0.39, -0.5],
  [1.78, 1.42, 0.16, -32, 12, 4.25, -0.44, 0.7],
  [1.38, 1.16, 0.2, 12, 34, 5.05, 0.51, -0.3],
  [1.62, 1.3, 0.26, -20, -16, 5.85, -0.38, 0.5],
];

const DEG2RAD = Math.PI / 180;
const makeGeo = (gl: OGLRenderingContext, b: GeometryBuffers) =>
  new Geometry(gl, {
    position: { size: 3, data: b.position },
    normal: { size: 3, data: b.normal },
    uv: { size: 2, data: b.uv },
    aMaterialId: { size: 1, data: b.aMaterialId },
    index: { data: b.index },
  });
const disposeObj = (o: { remove?: () => void }) => o?.remove?.();

export function createVxCoreScene(gl: OGLRenderingContext, isMobileLod: boolean): VxCoreScene {
  const root = new Transform();
  const pivot = new Transform();
  pivot.setParent(root);
  const camera = new Camera(gl, { fov: 35, aspect: 1, near: 0.1, far: 40 });
  const cc: [number, number, number] = [...PRESETS.standby[9]];
  const vr: [number, number, number, number] = [0, 0, 0, 0];
  const u = {
    u_time: { value: 0 },
    u_darkMix: { value: 1 },
    u_kickerIntensity: { value: 0 },
    u_seamBoost: { value: 1 },
    u_igniteMix: { value: 0 },
    u_charge: { value: 0 },
    u_channelColor: { value: cc },
    u_splitGlow: { value: 0.36 },
    u_viewportRect: { value: vr },
    u_featherPx: { value: 0 },
  };
  const program = new Program(gl, {
    vertex: HARD_SURFACE_VERT,
    fragment: HARD_SURFACE_FRAG,
    uniforms: u,
    depthTest: true,
    depthWrite: true,
    transparent: true,
    cullFace: false,
  });

  const geos: Geometry[] = [];
  const meshes: Mesh[] = [];
  const addMesh = (geo: Geometry, parent: Transform, order: number) => {
    const m = new Mesh(gl, { geometry: geo, program, frustumCulled: false, renderOrder: order });
    m.setParent(parent);
    meshes.push(m);
    return m;
  };
  const mk = (buf: GeometryBuffers, parent: Transform, order: number) => {
    const g = makeGeo(gl, buf);
    geos.push(g);
    return addMesh(g, parent, order);
  };
  const mkPivot = (parent: Transform, rx = 0, ry = 0, rz = 0) => {
    const t = new Transform();
    if (rx || ry || rz) t.rotation.set(rx * DEG2RAD, ry * DEG2RAD, rz * DEG2RAD);
    t.setParent(parent);
    return t;
  };

  const innerCore = mk(createInnerCrystalCore(0.3, isMobileLod), pivot, 0);
  const outerShell = mk(createOuterCrystalShell(0.46, isMobileLod), pivot, 1);

  const arcR = isMobileLod ? 0.022 : 0.018;
  const arcOuterP = mkPivot(pivot, 28, 0, -18);
  const arcOuter = mk(createOpticalOrbitArc(1.66, arcR, 250, isMobileLod), arcOuterP, 2);
  const arcInnerP = mkPivot(pivot, -32, 0, 24);
  const arcInner = mk(createOpticalOrbitArc(1.38, arcR, 242, isMobileLod), arcInnerP, 3);

  const shards: [Transform, Transform][] = [];
  for (let i = 0; i < 4; i++) {
    const yG = mkPivot(pivot, 0, i * 90 + 45);
    const sP = mkPivot(yG);
    mk(createPrismShard(isMobileLod, i), sP, 4);
    shards.push([yG, sP]);
  }

  const microGeo = makeGeo(gl, createMicroCrystalShard(0.14, isMobileLod));
  geos.push(microGeo);
  const micros = MICRO_ORBITS.map((s) => {
    const g = mkPivot(pivot, s[3], 0, s[4]);
    return [g, addMesh(microGeo, g, 5)] as const;
  });

  const cur = PRESETS.standby.slice(0, 9) as number[];
  let yaw = -14 * DEG2RAD;
  let pitch = 4 * DEG2RAD;
  let phase = 0;

  const scene: VxCoreScene = {
    triangles: estimateVxCoreTriangles(isMobileLod),
    isMobileLod,
    currentOpenAngleDeg: cur[1],
    render({ viewport: v, cssWidth, timeSec: t, dtSec: dt, darkMix, core, kickerIntensity, igniteMix, reducedMotion: rm, verifyMode }) {
      if (!v.visible || v.vw <= 0 || v.vh <= 0) return;
      const ign = igniteMix > 0.15;
      const p = ign ? PRESETS.ignite : core.isOpen ? PRESETS[core.channel] : PRESETS.standby;
      const snap = verifyMode || dt <= 0;
      const a = snap ? 1 : 1 - Math.exp(-dt * 12);
      for (let i = 0; i < 9; i++) cur[i] += ((p[i] as number) - cur[i]) * a;
      const dk = p[9];
      const lt = p[10];
      for (let i = 0; i < 3; i++) cc[i] += (lt[i] + (dk[i] - lt[i]) * darkMix - cc[i]) * a;

      const ch = ign ? 0 : Math.min(1, Math.max(0, core.charge));
      const tremor = ch > 0 && !rm ? Math.sin(t * 58) * 0.018 * ch : 0;
      const split = Math.max(0.02, cur[0] + (0.03 - cur[0]) * ch + tremor);
      const flareDeg = cur[1] + (2 - cur[1]) * ch;
      const spin = cur[6] + (4 - cur[6]) * ch;
      const rScale = (1 - 0.28 * ch) * (0.94 + cur[5] * 0.08);
      scene.currentOpenAngleDeg = Math.round(flareDeg * 10) / 10;

      camera.fov = cssWidth >= 1024 ? 35 : cssWidth >= 640 ? 36 : 35;
      const dist = cssWidth >= 1024 ? 6.2 : cssWidth >= 640 ? 6.4 : 5.8;
      camera.aspect = v.vw / Math.max(1, v.vh);
      camera.updateProjectionMatrix();
      const cp = 6 * DEG2RAD;
      camera.position.set(0, Math.sin(cp) * dist, Math.cos(cp) * dist);
      camera.lookAt([0, 0, 0]);
      camera.updateMatrixWorld();

      let ty = -14 * DEG2RAD;
      let tp = 4 * DEG2RAD;
      let px = 0;
      let py = 0;
      if (cssWidth < 640) {
        if (!rm) {
          ty += Math.sin(t * 0.42) * 0.14;
          tp += Math.cos(t * 0.28) * 0.05;
        }
      } else if (core.pointer.active && !rm) {
        px = core.pointer.x;
        py = core.pointer.y;
        ty += px * 9 * DEG2RAD;
        tp += py * 6 * DEG2RAD;
      } else if (!rm) {
        ty += Math.sin(t * 0.34) * 0.05;
      }

      const ta = snap ? 1 : 1 - Math.exp(-dt * 8);
      yaw += (ty - yaw) * ta;
      pitch += (tp - pitch) * ta;
      pivot.rotation.set(pitch, yaw, 0);

      if (snap) phase = t * spin;
      else if (!rm) phase += dt * spin;

      innerCore.rotation.set(0, phase * 0.95, phase * 0.42);
      const cs = 0.94 + 0.06 * Math.sin(t * 2.1) + ch * 0.14 + igniteMix * 0.22;
      innerCore.scale.set(cs, cs, cs);
      outerShell.rotation.set(phase * 0.36, -phase * 0.68, 0);
      const ss = 1 + cur[7] * 0.08 + igniteMix * 0.16;
      outerShell.scale.set(ss, ss, ss);

      arcOuterP.scale.set(cur[5], cur[5], cur[5]);
      arcOuter.rotation.y = phase * 0.28;
      const is = cur[5] * (1 - 0.06 * ch);
      arcInnerP.scale.set(is, is, is);
      arcInner.rotation.y = -phase * 0.36;

      const flare = flareDeg * DEG2RAD;
      const flt = rm ? 0 : Math.sin(t * 1.15) * 0.025;
      for (let i = 0; i < 4; i++) {
        const sgn = i % 2 ? -1 : 1;
        shards[i][0].rotation.y = (i * 90 + 45 + cur[4]) * DEG2RAD;
        shards[i][1].position.set(0, sgn * cur[2] + cur[3] + flt * sgn * (1 - ch), split);
        shards[i][1].rotation.set(flare, 0, rm ? 0 : Math.sin(t * 0.65 + i * 1.57) * 0.012);
      }

      for (let i = 0; i < 8; i++) {
        const s = MICRO_ORBITS[i];
        const ang = s[5] + phase * s[6];
        micros[i][0].rotation.set((s[3] + py * 7) * DEG2RAD, px * 10 * DEG2RAD, s[4] * DEG2RAD);
        micros[i][1].position.set(Math.cos(ang) * s[0] * rScale, Math.sin(ang * 2) * s[2], Math.sin(ang) * s[1] * rScale);
        micros[i][1].rotation.set(s[7] + phase * 0.6, ang, s[7] * 0.7 - phase * 0.4);
      }

      root.updateMatrixWorld(true);
      u.u_time.value = t;
      u.u_darkMix.value = darkMix;
      u.u_kickerIntensity.value = kickerIntensity;
      u.u_seamBoost.value = 1 + cur[7] * 0.3;
      u.u_igniteMix.value = Math.max(igniteMix, cur[8]);
      u.u_charge.value = ch;
      u.u_splitGlow.value = cur[7];
      vr[0] = v.sx;
      vr[1] = v.sy;
      vr[2] = v.sw;
      vr[3] = v.sh;

      const rd = gl.renderer;
      gl.viewport(v.vx, v.vy, v.vw, v.vh);
      rd.enable(gl.SCISSOR_TEST);
      gl.scissor(v.sx, v.sy, v.sw, v.sh);
      rd.enable(gl.DEPTH_TEST);
      rd.setDepthFunc(gl.LEQUAL);
      rd.setDepthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      rd.enable(gl.BLEND);
      rd.setBlendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (const m of meshes) m.draw({ camera });
      rd.disable(gl.SCISSOR_TEST);
      rd.disable(gl.BLEND);
      rd.disable(gl.DEPTH_TEST);
    },
    dispose() {
      geos.forEach(disposeObj);
      disposeObj(program);
    },
  };
  return scene;
}
