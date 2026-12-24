import { Geometry, Mesh, Program, Renderer, Triangle, type OGLRenderingContext } from 'ogl';
import type { StageImpactEvent, WxTierCode } from '../stageBridge';

const FULL_VERT = `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

// Unified z=35 SDF Overlay for Slash crescent, Shockwave optical ring & WCAG-safe Impact Frame
const FX_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform vec2 u_slashOrigin;
uniform vec2 u_slashTarget;
uniform float u_slashProgress; // 0 = inactive, 0..1 active
uniform vec3 u_slashColor;
uniform vec2 u_shockOrigin;
uniform float u_shockProgress; // 0 = inactive, 0..1 active
uniform vec3 u_shockColor;
uniform float u_impactFlash;   // <= 0.35 luminance delta per WCAG 2.3.1
uniform vec3 u_impactColor;

float sdSegment(vec2 p, vec2 a, vec2 b, out float t) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * t);
}

void main() {
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 p = vec2(vUv.x * aspect, vUv.y);
  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // 1. SDF Crescent Slash (3-frame trail + 6-frame fade)
  if (u_slashProgress > 0.001 && u_slashProgress < 0.999) {
    vec2 a = vec2(u_slashOrigin.x * aspect, u_slashOrigin.y);
    vec2 b = vec2(u_slashTarget.x * aspect, u_slashTarget.y);
    float t;
    float d = sdSegment(p, a, b, t);
    float head = smoothstep(0.0, 0.32, u_slashProgress);
    float tail = smoothstep(0.28, 1.0, u_slashProgress);
    float segMask = smoothstep(tail - 0.14, tail + 0.04, t) * (1.0 - smoothstep(head - 0.02, head + 0.06, t));
    float taper = sin(clamp((t - tail) / max(head - tail, 0.05), 0.0, 1.0) * 3.14159265);
    float fade = 1.0 - smoothstep(0.55, 1.0, u_slashProgress);
    float bladeCore = exp(-d * 180.0) * segMask * taper * fade;
    float bladeGlow = exp(-d * 46.0) * segMask * taper * fade * 0.55;
    float slashVal = clamp(bladeCore * 1.4 + bladeGlow, 0.0, 1.0);
    vec3 sCol = mix(u_slashColor, vec3(1.0), smoothstep(0.45, 0.95, bladeCore));
    col += sCol * slashVal;
    alpha = max(alpha, slashVal);
  }

  // 2. Optical Shockwave Ring (razor-tight inside core bay, V9 orange <= 1.5% safe)
  if (u_shockProgress > 0.001 && u_shockProgress < 0.999) {
    vec2 c = vec2(u_shockOrigin.x * aspect, u_shockOrigin.y);
    float dist = length(p - c);
    float radius = mix(0.05, 0.24, 1.0 - pow(1.0 - u_shockProgress, 2.2));
    float ringW = mix(0.0055, 0.0018, u_shockProgress);
    float fade = (1.0 - u_shockProgress) * smoothstep(0.0, 0.08, u_shockProgress);
    float ring = exp(-pow((dist - radius) / max(ringW, 0.0015), 2.0)) * fade;
    float innerEcho = exp(-pow((dist - radius * 0.86) / max(ringW * 0.7, 0.0015), 2.0)) * fade * 0.14;
    float rVal = clamp(ring * 0.78 + innerEcho, 0.0, 0.78);
    col += mix(u_shockColor, vec3(0.95, 0.98, 1.0), ring * 0.55) * rVal;
    alpha = max(alpha, rVal * 0.58);
  }

  // 3. WCAG 2.3.1 Impact Frame (max 2 frames / 33ms, lum delta <= 0.35)
  if (u_impactFlash > 0.001) {
    float vignetteEdge = smoothstep(0.18, 0.88, length(vUv - 0.5) * 1.45);
    float f = min(u_impactFlash, 0.34) * mix(0.55, 1.0, vignetteEdge);
    col += u_impactColor * f;
    alpha = max(alpha, f);
  }

  fragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

const SPARK_VERT = `#version 300 es
in vec2 position;
in vec2 aOrigin;
in vec2 aVel;
in float aSeed;

uniform float u_time;
uniform float u_spawnTime;
uniform float u_aspect;
uniform float u_intensity;

out float vLife;

void main() {
  float age = u_time - u_spawnTime;
  float lifeDur = 0.28 + aSeed * 0.22;
  float p = clamp(age / lifeDur, 0.0, 1.0);
  vLife = (age >= 0.0 && age < lifeDur) ? (1.0 - p) * u_intensity : 0.0;

  vec2 vel = aVel * (1.0 - p * 0.55);
  vec2 center = aOrigin + vel * age + vec2(0.0, -0.35 * age * age);
  float speed = max(length(vel), 0.001);
  vec2 dir = vel / speed;
  vec2 perp = vec2(-dir.y, dir.x);

  float len = (0.012 + speed * 0.036) * (1.0 - p * 0.65);
  float wid = 0.0014;
  vec2 offset = dir * (position.x * len) + perp * (position.y * wid);
  vec2 pos = center + vec2(offset.x / max(u_aspect, 0.1), offset.y);
  vec2 clip = pos * 2.0 - 1.0;

  gl_Position = vec4(clip, 0.0, 1.0);
}
`;

const SPARK_FRAG = `#version 300 es
precision highp float;
in float vLife;
out vec4 fragColor;
uniform vec3 u_color;

void main() {
  if (vLife <= 0.005) discard;
  vec3 c = mix(u_color, vec3(1.0, 0.98, 0.92), smoothstep(0.45, 0.95, vLife));
  fragColor = vec4(c * vLife, vLife);
}
`;

function toneToRgb(tone: StageImpactEvent['tone']): [number, number, number] {
  if (tone === 'ignite') return [1.0, 0.42, 0.1];
  if (tone === 'ice') return [0.5, 0.91, 1.0];
  return [0.3, 0.51, 1.0];
}

function removeSafely(obj: unknown): void {
  if (obj && typeof obj === 'object' && 'remove' in obj && typeof (obj as { remove?: unknown }).remove === 'function') {
    (obj as { remove: () => void }).remove();
  }
}

export interface ImpactOverlayHandle {
  renderAt: (seconds: number) => void;
  pushEvent: (event: StageImpactEvent, nowSeconds: number) => void;
  resize: (width: number, height: number, dpr: number) => void;
  hasActiveEffects: (nowSeconds: number) => boolean;
  setQuality: (tier: WxTierCode, maxSparks: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

const SLASH_DURATION = 0.24;     // ~14 frames total (3 trail + fade)
const SHOCK_DURATION = 0.52;
const IMPACT_DURATION = 0.034;   // <= 2 frames @ 60fps
const IMPACT_COOLDOWN = 1.5;     // WCAG 2.3.1
const SPARK_MAX_CAPACITY = 128;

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
      preserveDrawingBuffer: true,
    });
    gl = renderer.gl;
  } catch {
    return null;
  }

  let disposed = false;
  let reducedMotion = false;
  let maxSparks = 96;
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;

  // Effect state slots
  let slashStart = -10;
  let slashOrigin: [number, number] = [0.76, 0.34];
  let slashTarget: [number, number] = [0.68, 0.62];
  let slashColor: [number, number, number] = toneToRgb('ice');

  let shockStart = -10;
  let shockOrigin: [number, number] = [0.72, 0.52];
  let shockColor: [number, number, number] = toneToRgb('cobalt');

  let impactStart = -10;
  let lastImpactAccepted = -10;
  let impactColor: [number, number, number] = toneToRgb('cobalt');

  let sparkStart = -10;
  let sparkColor: [number, number, number] = toneToRgb('ice');
  let sparkIntensity = 1;

  const fxQuad = new Triangle(gl);
  const fxUniforms = {
    u_resolution: { value: [1, 1] as [number, number] },
    u_slashOrigin: { value: [0.76, 0.34] as [number, number] },
    u_slashTarget: { value: [0.68, 0.62] as [number, number] },
    u_slashProgress: { value: 0 },
    u_slashColor: { value: [0.5, 0.91, 1.0] as [number, number, number] },
    u_shockOrigin: { value: [0.72, 0.52] as [number, number] },
    u_shockProgress: { value: 0 },
    u_shockColor: { value: [0.3, 0.51, 1.0] as [number, number, number] },
    u_impactFlash: { value: 0 },
    u_impactColor: { value: [0.3, 0.51, 1.0] as [number, number, number] },
  };
  const fxMesh = new Mesh(gl, {
    geometry: fxQuad,
    program: new Program(gl, {
      vertex: FULL_VERT,
      fragment: FX_FRAG,
      uniforms: fxUniforms,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  });

  // Instanced spark streaks (up to 128)
  const sparkOrigins = new Float32Array(SPARK_MAX_CAPACITY * 2);
  const sparkVels = new Float32Array(SPARK_MAX_CAPACITY * 2);
  const sparkSeeds = new Float32Array(SPARK_MAX_CAPACITY);

  const seedSparks = (originX: number, originY: number, baseAngle: number, seedBase: number) => {
    for (let i = 0; i < SPARK_MAX_CAPACITY; i++) {
      const h1 = Math.sin((i + 1) * 12.9898 + seedBase * 78.233) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin((i + 1) * 39.3468 + seedBase * 11.135) * 24634.6345;
      const r2 = h2 - Math.floor(h2);
      const h3 = Math.sin((i + 1) * 73.156 + seedBase * 52.891) * 19283.4712;
      const r3 = h3 - Math.floor(h3);

      const spread = (r1 - 0.5) * 2.6;
      const angle = baseAngle + spread;
      const speed = 0.25 + r2 * 0.95;
      sparkOrigins[i * 2] = originX;
      sparkOrigins[i * 2 + 1] = originY;
      sparkVels[i * 2] = Math.cos(angle) * speed;
      sparkVels[i * 2 + 1] = Math.sin(angle) * speed;
      sparkSeeds[i] = r3;
    }
  };
  seedSparks(0.72, 0.52, 0.9, 1);

  const sparkGeo = new Geometry(gl, {
    position: {
      size: 2,
      data: new Float32Array([-0.5, -1, 0.5, -1, 0.5, 1, -0.5, -1, 0.5, 1, -0.5, 1]),
    },
    aOrigin: { instanced: 1, size: 2, data: sparkOrigins },
    aVel: { instanced: 1, size: 2, data: sparkVels },
    aSeed: { instanced: 1, size: 1, data: sparkSeeds },
  });

  const sparkUniforms = {
    u_time: { value: 0 },
    u_spawnTime: { value: -10 },
    u_aspect: { value: 1.6 },
    u_intensity: { value: 1 },
    u_color: { value: [0.5, 0.91, 1.0] as [number, number, number] },
  };
  const sparkMesh = new Mesh(gl, {
    geometry: sparkGeo,
    program: new Program(gl, {
      vertex: SPARK_VERT,
      fragment: SPARK_FRAG,
      uniforms: sparkUniforms,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  });

  const hasActive = (nowSeconds: number): boolean => {
    if (reducedMotion) return false;
    return (
      (nowSeconds >= slashStart && nowSeconds - slashStart < SLASH_DURATION) ||
      (nowSeconds >= shockStart && nowSeconds - shockStart < SHOCK_DURATION) ||
      (nowSeconds >= impactStart && nowSeconds - impactStart < IMPACT_DURATION) ||
      (maxSparks > 0 && nowSeconds >= sparkStart && nowSeconds - sparkStart < 0.52)
    );
  };

  const renderAt = (seconds: number) => {
    if (disposed || !gl || !renderer) return;
    gl.renderer.bindFramebuffer({ target: gl.FRAMEBUFFER });
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.renderer.disable(gl.SCISSOR_TEST);
    gl.renderer.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (reducedMotion || !hasActive(seconds)) return;

    gl.renderer.enable(gl.BLEND);
    gl.renderer.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const slashP = seconds >= slashStart && seconds - slashStart < SLASH_DURATION
      ? (seconds - slashStart) / SLASH_DURATION
      : 0;
    const shockP = seconds >= shockStart && seconds - shockStart < SHOCK_DURATION
      ? (seconds - shockStart) / SHOCK_DURATION
      : 0;
    const impactAge = seconds - impactStart;
    const flash = impactAge >= 0 && impactAge < IMPACT_DURATION
      ? (1 - impactAge / IMPACT_DURATION) * 0.32
      : 0;

    fxUniforms.u_resolution.value[0] = Math.max(1, cssW);
    fxUniforms.u_resolution.value[1] = Math.max(1, cssH);
    fxUniforms.u_slashOrigin.value[0] = slashOrigin[0];
    fxUniforms.u_slashOrigin.value[1] = slashOrigin[1];
    fxUniforms.u_slashTarget.value[0] = slashTarget[0];
    fxUniforms.u_slashTarget.value[1] = slashTarget[1];
    fxUniforms.u_slashProgress.value = slashP;
    fxUniforms.u_slashColor.value = slashColor;
    fxUniforms.u_shockOrigin.value[0] = shockOrigin[0];
    fxUniforms.u_shockOrigin.value[1] = shockOrigin[1];
    fxUniforms.u_shockProgress.value = shockP;
    fxUniforms.u_shockColor.value = shockColor;
    fxUniforms.u_impactFlash.value = flash;
    fxUniforms.u_impactColor.value = impactColor;

    fxMesh.draw({ camera: undefined });

    if (maxSparks > 0 && seconds >= sparkStart && seconds - sparkStart < 0.52) {
      sparkUniforms.u_time.value = seconds;
      sparkUniforms.u_spawnTime.value = sparkStart;
      sparkUniforms.u_aspect.value = cssW / Math.max(1, cssH);
      sparkUniforms.u_intensity.value = sparkIntensity;
      sparkUniforms.u_color.value = sparkColor;
      sparkGeo.instancedCount = Math.min(maxSparks, 44);
      sparkMesh.draw({ camera: undefined });
    }
  };

  return {
    renderAt,
    pushEvent(event: StageImpactEvent, nowSeconds: number) {
      if (disposed || reducedMotion) return;
      const color = toneToRgb(event.tone);
      const ox = event.originX ?? 0.72;
      const oy = event.originY ?? 0.52;

      if (event.kind === 'slash') {
        slashStart = nowSeconds;
        slashOrigin = [ox, oy];
        if (typeof event.targetX === 'number' && typeof event.targetY === 'number') {
          slashTarget = [event.targetX, event.targetY];
        } else {
          const ang = event.angle ?? -0.58;
          slashTarget = [ox + Math.cos(ang) * 0.28, oy + Math.sin(ang) * 0.28];
        }
        slashColor = color;
      } else if (event.kind === 'shockwave') {
        shockStart = nowSeconds;
        shockOrigin = [ox, oy];
        shockColor = color;
      } else if (event.kind === 'impact') {
        if (nowSeconds - lastImpactAccepted >= IMPACT_COOLDOWN || nowSeconds < lastImpactAccepted) {
          impactStart = nowSeconds;
          lastImpactAccepted = nowSeconds;
          impactColor = color;
        }
      }

      if (event.kind === 'sparks' || event.kind === 'slash' || event.kind === 'shockwave') {
        if (maxSparks > 0 && gl) {
          seedSparks(ox, oy, event.angle ?? 0.65, nowSeconds * 13.7 + 1.0);
          sparkGeo.attributes.aOrigin.needsUpdate = true;
          sparkGeo.attributes.aVel.needsUpdate = true;
          sparkGeo.attributes.aSeed.needsUpdate = true;
          sparkStart = nowSeconds;
          sparkColor = color;
          sparkIntensity = Math.min(1, event.intensity ?? 0.9);
        }
      }
    },
    resize(width: number, height: number, nextDpr: number) {
      if (disposed || !renderer) return;
      cssW = Math.max(1, width);
      cssH = Math.max(1, height);
      dpr = Math.max(0.5, nextDpr);
      renderer.dpr = dpr;
      renderer.setSize(cssW, cssH);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    },
    hasActiveEffects: hasActive,
    setQuality(_tier: WxTierCode, nextMaxSparks: number, nextReducedMotion: boolean) {
      maxSparks = Math.max(0, Math.min(SPARK_MAX_CAPACITY, nextMaxSparks));
      reducedMotion = nextReducedMotion;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      removeSafely(fxQuad);
      removeSafely(fxMesh.program);
      removeSafely(sparkGeo);
      removeSafely(sparkMesh.program);
      if (gl) {
        const lose = gl.getExtension('WEBGL_lose_context');
        lose?.loseContext();
      }
      renderer = null;
      gl = null;
    },
  };
}
