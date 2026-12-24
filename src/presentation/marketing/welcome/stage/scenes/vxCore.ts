import { Camera, Geometry, Mesh, Program, Transform, type OGLRenderingContext } from 'ogl';
import type { CoreChannelId, CoreVisualState } from '../../stageBridge';
import {
  createArmorPetal,
  createBicone,
  createCoreCollar,
  createGimbalRing,
  createHydraulicStruts,
  createInnerCore,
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

interface PresetPose {
  openDeg: number;
  radial: number;
  gimbalTiltDeg: number;
  spinRate: number;
  seamBoost: number;
  staggerY: number;
}

function getTargetPose(channel: CoreChannelId, isOpen: boolean, isIgniting: boolean): PresetPose {
  if (isIgniting) {
    return { openDeg: 72, radial: 1.60, gimbalTiltDeg: 24, spinRate: 4.0, seamBoost: 1.85, staggerY: 0 };
  }
  if (!isOpen) {
    return { openDeg: 18, radial: 1.10, gimbalTiltDeg: 12, spinRate: 1.0, seamBoost: 1.0, staggerY: 0 };
  }
  if (channel === 'habits') {
    return { openDeg: 32, radial: 1.25, gimbalTiltDeg: 20, spinRate: 1.2, seamBoost: 1.15, staggerY: 0 };
  }
  if (channel === 'focus') {
    return { openDeg: 12, radial: 1.02, gimbalTiltDeg: 12, spinRate: 3.0, seamBoost: 1.30, staggerY: 0 };
  }
  return { openDeg: 48, radial: 1.40, gimbalTiltDeg: 16, spinRate: 1.5, seamBoost: 1.22, staggerY: 0.15 };
}

function buffersToGeometry(gl: OGLRenderingContext, buf: GeometryBuffers): Geometry {
  return new Geometry(gl, {
    position: { size: 3, data: buf.position },
    normal: { size: 3, data: buf.normal },
    uv: { size: 2, data: buf.uv },
    aMaterialId: { size: 1, data: buf.aMaterialId },
    index: { data: buf.index },
  });
}

function removeSafely(obj: unknown): void {
  if (obj && typeof obj === 'object' && 'remove' in obj && typeof (obj as { remove?: unknown }).remove === 'function') {
    (obj as { remove: () => void }).remove();
  }
}

const DEG2RAD = Math.PI / 180;

export function createVxCoreScene(gl: OGLRenderingContext, isMobileLod: boolean): VxCoreScene {
  const root = new Transform();
  const corePivot = new Transform();
  corePivot.setParent(root);

  const gimbalMountPivot = new Transform();
  gimbalMountPivot.setParent(corePivot);

  const gimbalPivot = new Transform();
  gimbalPivot.setParent(gimbalMountPivot);

  const camera = new Camera(gl, { fov: 34, aspect: 1, near: 0.1, far: 40 });

  const sharedUniforms = {
    u_time: { value: 0 },
    u_darkMix: { value: 1 },
    u_kickerIntensity: { value: 0 },
    u_seamBoost: { value: 1 },
    u_igniteMix: { value: 0 },
    u_charge: { value: 0 },
    u_viewportRect: { value: [0, 0, 0, 0] as [number, number, number, number] },
    u_featherPx: { value: 0 },
  };

  const program = new Program(gl, {
    vertex: HARD_SURFACE_VERT,
    fragment: HARD_SURFACE_FRAG,
    uniforms: sharedUniforms,
    depthTest: true,
    depthWrite: true,
    transparent: true,
    cullFace: false,
  });

  const geometries: Geometry[] = [];
  const makeMesh = (buf: GeometryBuffers, parent: Transform, renderOrder = 0): Mesh => {
    const geo = buffersToGeometry(gl, buf);
    geometries.push(geo);
    const mesh = new Mesh(gl, { geometry: geo, program, frustumCulled: false, renderOrder });
    mesh.setParent(parent);
    return mesh;
  };

  // Sculpted core assembly (§3.4)
  const innerCoreMesh = makeMesh(createInnerCore(0.22, 8, 12), corePivot, 0);
  const collarMesh = makeMesh(createCoreCollar(isMobileLod), corePivot, 1);
  const biconeMesh = makeMesh(createBicone(16, 2.2, 0.85, 0.18), corePivot, 2);
  const gimbalMesh = makeMesh(
    createGimbalRing(1.9, isMobileLod ? 0.08 : 0.068, isMobileLod ? 12 : 24, isMobileLod),
    gimbalPivot,
    3,
  );

  // Desktop-only articulated hydraulic struts clamped onto gimbalMountPivot (zero floating gap!)
  let strutsMesh: Mesh | null = null;
  if (!isMobileLod) {
    strutsMesh = makeMesh(createHydraulicStruts(), gimbalMountPivot, 4);
  }

  // 6 hinged armor petals at 60° radial intervals around Y axis (hinge radius 0.95)
  const petalBuf = createArmorPetal();
  const petalGeo = buffersToGeometry(gl, petalBuf);
  geometries.push(petalGeo);

  const petalSlots: Array<{ yawGroup: Transform; hingeGroup: Transform; mesh: Mesh; sign: number }> = [];
  for (let i = 0; i < 6; i++) {
    const yawGroup = new Transform();
    yawGroup.rotation.y = (i * 60) * DEG2RAD;
    yawGroup.setParent(corePivot);

    const hingeGroup = new Transform();
    hingeGroup.setParent(yawGroup);

    const mesh = new Mesh(gl, { geometry: petalGeo, program, frustumCulled: false, renderOrder: 5 });
    mesh.setParent(hingeGroup);

    petalSlots.push({ yawGroup, hingeGroup, mesh, sign: i % 2 === 0 ? 1 : -1 });
  }

  const meshes: Mesh[] = [
    innerCoreMesh,
    collarMesh,
    biconeMesh,
    gimbalMesh,
    ...(strutsMesh ? [strutsMesh] : []),
    ...petalSlots.map((p) => p.mesh),
  ];

  // Smooth kinematic state (snapped instantaneously in wxverify deterministic mode)
  let openDeg = 18;
  let radial = 1.10;
  let gimbalTiltDeg = 12;
  let staggerY = 0;
  let seamBoost = 1.0;
  let yaw = 0;
  let pitch = 0;

  const scene: VxCoreScene = {
    triangles: estimateVxCoreTriangles(isMobileLod),
    isMobileLod,
    currentOpenAngleDeg: openDeg,
    render(params) {
      const { viewport, dprScale, cssWidth, timeSec, dtSec, darkMix, core, kickerIntensity, igniteMix, reducedMotion, verifyMode } = params;
      if (!viewport.visible || viewport.vw <= 0 || viewport.vh <= 0) return;

      const isIgniting = igniteMix > 0.15;
      const target = getTargetPose(core.channel, core.isOpen, isIgniting);

      // Snap easing (~160ms mechanical bite) in live mode; instant deterministic pose in wxverify
      const snapAlpha = verifyMode || dtSec <= 0 ? 1 : 1 - Math.exp(-dtSec * 22);
      openDeg += (target.openDeg - openDeg) * snapAlpha;
      radial += (target.radial - radial) * snapAlpha;
      gimbalTiltDeg += (target.gimbalTiltDeg - gimbalTiltDeg) * snapAlpha;
      staggerY += (target.staggerY - staggerY) * snapAlpha;
      seamBoost += (target.seamBoost - seamBoost) * snapAlpha;

      // Subtle deterministic servo jitter (±0.6° idle, one-in-two stepped feel)
      const jitterStep = Math.floor(timeSec * 1.4);
      const jitter = !reducedMotion && !core.isOpen && !isIgniting
        ? Math.sin(jitterStep * 2.13) * 0.6
        : 0;
      const finalOpenDeg = openDeg + jitter;
      scene.currentOpenAngleDeg = Math.round(finalOpenDeg * 10) / 10;

      // Breakpoint camera presets (§3.4) — frames full gimbal + capped stabilizer knuckles cleanly
      const fov = cssWidth >= 1024 ? 34 : cssWidth >= 640 ? 36 : 34;
      const dist = cssWidth >= 1024 ? 6.8 : cssWidth >= 640 ? 6.9 : 6.0;
      const aspect = viewport.vw / Math.max(1, viewport.vh);
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();

      const camPitch = 6 * DEG2RAD;
      camera.position.set(0, Math.sin(camPitch) * dist, Math.cos(camPitch) * dist);
      camera.lookAt([0, 0, 0]);
      camera.updateMatrixWorld();

      // Pointer track (desktop fine pointers) or gentle mobile auto-cruise
      let targetYaw = -16 * DEG2RAD; // heroic 3/4 resting silhouette
      let targetPitch = 4 * DEG2RAD;
      if (cssWidth < 640) {
        if (!reducedMotion) {
          targetYaw += Math.sin(timeSec * 0.42) * 0.14;
          targetPitch += Math.cos(timeSec * 0.28) * 0.05;
        }
      } else if (core.pointer.active && !reducedMotion) {
        targetYaw += core.pointer.x * 8 * DEG2RAD;
        targetPitch += core.pointer.y * 5 * DEG2RAD;
      } else if (!reducedMotion) {
        targetYaw += Math.sin(timeSec * 0.35) * 0.04;
      }

      const trackAlpha = verifyMode || dtSec <= 0 ? 1 : 1 - Math.exp(-dtSec * 8);
      yaw += (targetYaw - yaw) * trackAlpha;
      pitch += (targetPitch - pitch) * trackAlpha;

      corePivot.rotation.set(pitch, yaw, 0);

      // Gimbal ring lies in XY plane: tilt on gimbalMountPivot (shared by hydraulic struts),
      // spin around Z so the circular ring stays permanently clamped to all 4 struts!
      const steppedTime = Math.floor(timeSec * 30) / 30;
      const chargeSpeed = 1 + core.charge * 2.5 + igniteMix * 3.0;
      gimbalMountPivot.rotation.set(
        gimbalTiltDeg * DEG2RAD,
        0,
        Math.sin(steppedTime * 0.5) * 0.04,
      );
      gimbalPivot.rotation.set(
        0,
        0,
        steppedTime * (6 * DEG2RAD) * target.spinRate * chargeSpeed,
      );

      // Crystal subtle counter-rotation inside containment collar
      biconeMesh.rotation.y = -steppedTime * 0.18 * (1 + core.charge * 1.6);
      innerCoreMesh.rotation.y = steppedTime * 0.85;
      const coreScale = 0.94 + 0.08 * Math.sin(timeSec * (Math.PI * 2 / 3.2)) + igniteMix * 0.22;
      innerCoreMesh.scale.set(coreScale, coreScale, coreScale);

      // Position & tilt 6 hinged armor petals
      const openRad = finalOpenDeg * DEG2RAD;
      for (let i = 0; i < petalSlots.length; i++) {
        const slot = petalSlots[i];
        const petalJitter = Math.sin(jitterStep * 3.17 + i * 1.9) * (reducedMotion ? 0 : 0.008);
        slot.hingeGroup.position.set(0, slot.sign * staggerY, Math.max(0.86, radial));
        slot.hingeGroup.rotation.x = openRad + petalJitter;
      }

      root.updateMatrixWorld(true);

      // Update shared hard-surface uniforms
      sharedUniforms.u_time.value = timeSec;
      sharedUniforms.u_darkMix.value = darkMix;
      sharedUniforms.u_kickerIntensity.value = kickerIntensity;
      sharedUniforms.u_seamBoost.value = seamBoost;
      sharedUniforms.u_igniteMix.value = igniteMix;
      sharedUniforms.u_charge.value = core.charge;
      sharedUniforms.u_viewportRect.value[0] = viewport.sx;
      sharedUniforms.u_viewportRect.value[1] = viewport.sy;
      sharedUniforms.u_viewportRect.value[2] = viewport.sw;
      sharedUniforms.u_viewportRect.value[3] = viewport.sh;
      sharedUniforms.u_featherPx.value = 0;

      // Render into active HDR FBO inside physical-pixel aligned viewport + 64px scissor
      gl.viewport(viewport.vx, viewport.vy, viewport.vw, viewport.vh);
      gl.renderer.enable(gl.SCISSOR_TEST);
      gl.scissor(viewport.sx, viewport.sy, viewport.sw, viewport.sh);
      gl.renderer.enable(gl.DEPTH_TEST);
      gl.renderer.setDepthFunc(gl.LEQUAL);
      gl.renderer.setDepthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.renderer.enable(gl.BLEND);
      gl.renderer.setBlendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      for (const m of meshes) {
        m.draw({ camera });
      }

      gl.renderer.disable(gl.SCISSOR_TEST);
      gl.renderer.disable(gl.BLEND);
      gl.renderer.disable(gl.DEPTH_TEST);
    },
    dispose() {
      for (const g of geometries) removeSafely(g);
      removeSafely(program);
    },
  };

  return scene;
}
