import React, { useEffect, useRef } from 'react';

export const OBSIDIAN_PULSE_EVENT = 'vossan:obsidian-pulse';

export interface ObsidianPulseDetail {
  x?: number; // normalized 0..1 or clientX
  y?: number; // normalized 0..1 or clientY
  clientX?: number;
  clientY?: number;
}

export function emitObsidianPulse(detail?: ObsidianPulseDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ObsidianPulseDetail>(OBSIDIAN_PULSE_EVENT, { detail }));
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Genuine 3D perspective ray-cast full-depth cut-obsidian architectural canyon.
// 6 overlapping 3D beveled cut-obsidian blades/monoliths spanning foreground, midground & deep
// background across the entire viewport with smooth-beveled 3D edge normal perturbation,
// top-left studio strip key light, pointer-tracked 3D rim light, and sequential depth pulse wave.
const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_res;
uniform vec2 u_pointer;
uniform float u_dark;
uniform vec2 u_pulsePos;
uniform float u_pulseProgress;

mat3 rotY(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}

mat3 rotX(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
}

mat3 rotZ(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat3(c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0);
}

// Analytical ray vs oriented 3D beveled box (OBB) with smooth-chamfered normal perturbation near edges.
float hitBeveledOBB(
  vec3 ro,
  vec3 rd,
  vec3 center,
  mat3 invRot,
  vec3 halfSize,
  out vec3 outNormal,
  out float outEdge
) {
  vec3 rO = invRot * (ro - center);
  vec3 rD = invRot * rd;

  vec3 invD = 1.0 / (rD + vec3(
    abs(rD.x) < 1e-5 ? 1e-5 : 0.0,
    abs(rD.y) < 1e-5 ? 1e-5 : 0.0,
    abs(rD.z) < 1e-5 ? 1e-5 : 0.0
  ));
  vec3 t0 = (-halfSize - rO) * invD;
  vec3 t1 = (halfSize - rO) * invD;
  vec3 tmin = min(t0, t1);
  vec3 tmax = max(t0, t1);

  float tNear = max(max(tmin.x, tmin.y), tmin.z);
  float tFar = min(min(tmax.x, tmax.y), tmax.z);

  if (tFar < max(tNear, 0.001)) {
    outNormal = vec3(0.0, 0.0, 1.0);
    outEdge = 1.0;
    return -1.0;
  }

  vec3 localN = -sign(rD) * step(tmin.yzx, tmin.xyz) * step(tmin.zxy, tmin.xyz);
  vec3 localHit = rO + rD * tNear;
  vec3 d = abs(halfSize - abs(localHit));

  // Distance to nearest 3D edge (second smallest distance to box boundary)
  float m1 = min(d.x, min(d.y, d.z));
  float m2 = max(min(d.x, d.y), min(max(d.x, d.y), d.z));
  outEdge = max(m1, m2);

  // Smooth-beveled 3D edge normal perturbation: blend face normal toward adjacent face outward dir
  float bevelW = 0.095;
  vec3 adjMask = vec3(1.0) - abs(localN);
  vec3 bevelPush = sign(localHit) * adjMask * smoothstep(bevelW, 0.0, d);
  vec3 beveledLocalN = normalize(localN + bevelPush * 0.68);

  // transpose(invRot) = rot for orthonormal matrix
  outNormal = normalize(vec3(
    dot(vec3(invRot[0][0], invRot[1][0], invRot[2][0]), beveledLocalN),
    dot(vec3(invRot[0][1], invRot[1][1], invRot[2][1]), beveledLocalN),
    dot(vec3(invRot[0][2], invRot[1][2], invRot[2][2]), beveledLocalN)
  ));
  return tNear;
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, -(uv.y - 0.5));

  // Pointer-driven 3D camera parallax
  vec2 ptrN = vec2((u_pointer.x - 0.5) * 2.0, -(u_pointer.y - 0.5) * 2.0);
  vec3 ro = vec3(ptrN.x * 0.28, ptrN.y * 0.18, 3.85);
  vec3 rd = normalize(vec3(p.x - ptrN.x * 0.045, p.y - ptrN.y * 0.032, -1.62));

  float bestT = 1e6;
  vec3 bestN = vec3(0.0, 0.0, 1.0);
  float bestEdge = 1.0;
  float bestId = 0.0;

  vec3 nTmp;
  float eTmp;
  float tTmp;

  // 1. Left-foreground sweeping architectural obsidian fin
  mat3 inv1 = rotZ(-0.22) * rotX(0.14) * rotY(-0.54);
  tTmp = hitBeveledOBB(ro, rd, vec3(-1.72, 0.06, -0.78), inv1, vec3(0.76, 2.30, 0.36), nTmp, eTmp);
  if (tTmp > 0.0 && tTmp < bestT) { bestT = tTmp; bestN = nTmp; bestEdge = eTmp; bestId = 1.0; }

  // 2. Center-right hero-framing angled obsidian monolith plane (midground)
  mat3 inv2 = rotZ(-0.14) * rotX(0.16) * rotY(0.46);
  tTmp = hitBeveledOBB(ro, rd, vec3(0.68, -0.06, -1.65), inv2, vec3(0.84, 1.95, 0.34), nTmp, eTmp);
  if (tTmp > 0.0 && tTmp < bestT) { bestT = tTmp; bestN = nTmp; bestEdge = eTmp; bestId = 2.0; }

  // 3. Center-left deep stepped diagonal obsidian blade receding into canyon
  mat3 inv3 = rotZ(0.28) * rotX(-0.22) * rotY(-0.42);
  tTmp = hitBeveledOBB(ro, rd, vec3(-0.62, -0.22, -2.35), inv3, vec3(1.18, 1.55, 0.38), nTmp, eTmp);
  if (tTmp > 0.0 && tTmp < bestT) { bestT = tTmp; bestN = nTmp; bestEdge = eTmp; bestId = 3.0; }

  // 4. Upper-center cantilevered structural obsidian beam
  mat3 inv4 = rotZ(0.20) * rotX(-0.36) * rotY(0.28);
  tTmp = hitBeveledOBB(ro, rd, vec3(0.05, 1.32, -2.02), inv4, vec3(2.40, 0.56, 0.48), nTmp, eTmp);
  if (tTmp > 0.0 && tTmp < bestT) { bestT = tTmp; bestN = nTmp; bestEdge = eTmp; bestId = 4.0; }

  // 5. Right-midground sculpted obsidian tower
  mat3 inv5 = rotZ(0.11) * rotX(-0.12) * rotY(0.60);
  tTmp = hitBeveledOBB(ro, rd, vec3(2.08, -0.10, -1.18), inv5, vec3(0.80, 2.45, 0.44), nTmp, eTmp);
  if (tTmp > 0.0 && tTmp < bestT) { bestT = tTmp; bestN = nTmp; bestEdge = eTmp; bestId = 5.0; }

  // 6. Deep lower-center architectural obsidian plinth
  mat3 inv6 = rotZ(-0.10) * rotX(0.44) * rotY(-0.24);
  tTmp = hitBeveledOBB(ro, rd, vec3(-0.12, -1.48, -2.65), inv6, vec3(2.55, 0.62, 0.68), nTmp, eTmp);
  if (tTmp > 0.0 && tTmp < bestT) { bestT = tTmp; bestN = nTmp; bestEdge = eTmp; bestId = 6.0; }

  // Deep canyon backplane at z = -5.2 so every ray resolves cleanly in 3D space
  float tBack = (-5.2 - ro.z) / min(rd.z, -0.001);
  if (tBack > 0.0 && tBack < bestT) {
    bestT = tBack;
    bestN = normalize(vec3(0.05, -0.07, 0.99));
    bestEdge = 1.0;
    bestId = 0.0;
  }

  vec3 hitPos = ro + rd * bestT;
  vec3 V = -rd;

  // Studio strip key light (top-left) + pointer-tracked 3D rim light
  vec3 Lkey = normalize(vec3(-0.62, 0.74, 0.52));
  vec3 Hkey = normalize(Lkey + V);
  float ndlKey = max(dot(bestN, Lkey), 0.0);
  float specKey = pow(max(dot(bestN, Hkey), 0.0), 32.0);

  vec3 ptrLightPos = vec3(ptrN.x * 2.35, ptrN.y * 1.45, 1.75);
  vec3 LptrVec = ptrLightPos - hitPos;
  float ptrDist = length(LptrVec);
  vec3 Lptr = LptrVec / max(ptrDist, 0.001);
  vec3 Hptr = normalize(Lptr + V);
  float ptrAtten = 1.0 / (1.0 + ptrDist * ptrDist * 0.19);
  float ndlPtr = max(dot(bestN, Lptr), 0.0) * ptrAtten;
  float specPtr = pow(max(dot(bestN, Hptr), 0.0), 36.0) * ptrAtten;

  // Fresnel grazing sheen & razor smooth-beveled 3D edge reflection
  float fresnel = pow(1.0 - max(dot(bestN, V), 0.0), 3.0);
  float bevelSharp = bestId > 0.5 ? exp(-bestEdge * 44.0) : 0.0;
  float bevelGlow = bestId > 0.5 ? exp(-bestEdge * 11.5) : 0.0;

  // Architectural depth fog
  float depthFog = clamp((bestT - 2.6) / 6.8, 0.0, 1.0);

  // Sequential foreground -> background 3D specular wave on vossan:obsidian-pulse (600ms)
  float pulseWave = 0.0;
  float pulseBevel = 0.0;
  if (u_pulseProgress > 0.0 && u_pulseProgress < 1.0) {
    float normDepth = clamp((bestT - 3.2) / 5.4, 0.0, 1.0);
    float depthBand = exp(-pow((normDepth - u_pulseProgress * 1.15) * 9.5, 2.0));
    vec2 pulseScreen = vec2((u_pulsePos.x - 0.5) * aspect, -(u_pulsePos.y - 0.5));
    float dPulse = length(p - pulseScreen);
    float radialBand = exp(-pow((dPulse - u_pulseProgress * 1.65) * 20.0, 2.0));
    float fade = (1.0 - u_pulseProgress) * smoothstep(0.0, 0.07, u_pulseProgress);
    pulseWave = (depthBand * 0.62 + radialBand * 0.55) * fade;
    pulseBevel = depthBand * fade * (bevelSharp * 1.45 + bevelGlow * 0.55);
  }

  vec3 color;
  if (u_dark > 0.5) {
    vec3 voidBlack = vec3(0.012, 0.016, 0.027);      // #030407
    vec3 obsidianShadow = vec3(0.020, 0.026, 0.042); // #05070B
    vec3 obsidianGraze = vec3(0.114, 0.153, 0.231);  // #1D273B
    vec3 cobalt = vec3(0.114, 0.420, 1.000);         // #1D6BFF
    vec3 cryo = vec3(0.220, 0.741, 0.973);           // #38BDF8
    vec3 ice = vec3(0.957, 0.980, 1.000);            // #F4FAFF

    float faceLit = clamp(ndlKey * 0.50 + ndlPtr * 0.44 + fresnel * 0.34, 0.0, 1.0);
    vec3 surf = mix(obsidianShadow, obsidianGraze, smoothstep(0.08, 0.88, faceLit));
    if (bestId < 0.5) {
      surf = mix(voidBlack, vec3(0.026, 0.034, 0.052), clamp(ndlPtr * 0.6 + (1.0 - length(p) * 0.55) * 0.25, 0.0, 1.0));
    }

    float edgeLight = 0.36 + 0.64 * clamp(ndlKey + ptrAtten * 0.75, 0.0, 1.0);
    surf += cobalt * (specKey * 0.28 + specPtr * 0.44 + bevelGlow * 0.16 * edgeLight);
    surf += cryo * (bevelSharp * 0.38 * edgeLight + specPtr * 0.24 + pulseBevel * 0.75);
    surf += ice * (bevelSharp * 0.36 * edgeLight + pow(specKey, 2.0) * 0.24 + pulseBevel * 0.55);
    surf += mix(cobalt, ice, 0.45) * pulseWave * 0.42;

    color = mix(surf, voidBlack, depthFog * 0.62);
  } else {
    // Light Mode: Ceramic-Titanium (#E9EEF6) 3D canyon + sapphire bevel catchlights
    vec3 studioBg = vec3(0.914, 0.933, 0.965);       // #E9EEF6
    vec3 ceramicShadow = vec3(0.768, 0.816, 0.886);  // #C4D0E2
    vec3 ceramicLit = vec3(0.968, 0.978, 0.996);     // #F7FAFE
    vec3 sapphire = vec3(0.059, 0.322, 0.910);       // #0F52E8

    float faceLit = clamp(ndlKey * 0.54 + ndlPtr * 0.34 + fresnel * 0.22, 0.0, 1.0);
    vec3 surf = mix(ceramicShadow, ceramicLit, smoothstep(0.06, 0.86, faceLit));
    if (bestId < 0.5) {
      surf = mix(vec3(0.848, 0.880, 0.930), studioBg, clamp(0.45 + ndlPtr * 0.45, 0.0, 1.0));
    }

    float edgeLight = 0.42 + 0.58 * ptrAtten;
    surf = mix(surf, sapphire, clamp(bevelSharp * 0.36 * edgeLight + bevelGlow * 0.09 * edgeLight + pulseBevel * 0.48, 0.0, 0.58));
    surf += vec3(0.04, 0.05, 0.06) * (specKey * 0.35 + specPtr * 0.45);
    surf = mix(surf, sapphire, pulseWave * 0.20);

    color = mix(surf, studioBg, depthFog * 0.52);
  }

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function drawCanvas2DFallback(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isDark: boolean,
  px: number,
  py: number,
  pulseX: number,
  pulseY: number,
  pulseProgress: number,
) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = isDark ? '#030407' : '#E9EEF6';
  ctx.fillRect(0, 0, w, h);

  const shiftX = (px - 0.5) * w * 0.045;
  const shiftY = (py - 0.5) * h * 0.035;

  const slabs: Array<{ pts: [number, number][]; depth: number; lit: number }> = [
    { pts: [[-0.04, -0.05], [0.24, -0.05], [0.16, 1.05], [-0.04, 1.05]], depth: 1.0, lit: 0.65 },
    { pts: [[0.54, 0.04], [0.78, -0.02], [0.72, 0.96], [0.48, 0.90]], depth: 0.72, lit: 0.62 },
    { pts: [[0.20, 0.14], [0.48, 0.24], [0.42, 0.88], [0.14, 0.78]], depth: 0.48, lit: 0.44 },
    { pts: [[0.22, -0.04], [0.84, -0.04], [0.76, 0.24], [0.28, 0.16]], depth: 0.65, lit: 0.48 },
    { pts: [[0.78, -0.05], [1.05, -0.05], [1.05, 1.05], [0.84, 1.05]], depth: 0.9, lit: 0.72 },
    { pts: [[0.14, 0.80], [0.82, 0.72], [0.88, 1.05], [0.08, 1.05]], depth: 0.55, lit: 0.4 },
  ];

  for (const slab of slabs) {
    const ox = shiftX * slab.depth;
    const oy = shiftY * slab.depth;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (isDark) {
      grad.addColorStop(0, slab.lit > 0.6 ? '#182133' : '#101520');
      grad.addColorStop(0.55, '#080B12');
      grad.addColorStop(1, '#040508');
    } else {
      grad.addColorStop(0, '#F7FAFE');
      grad.addColorStop(0.6, '#DCE4F0');
      grad.addColorStop(1, '#C4D0E2');
    }

    ctx.beginPath();
    slab.pts.forEach(([x, y], i) => {
      const sx = x * w + ox;
      const sy = y * h + oy;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = isDark ? 'rgba(244, 250, 255, 0.24)' : 'rgba(15, 82, 232, 0.24)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  const lx = px * w;
  const ly = py * h;
  const rad = Math.max(w, h) * 0.44;
  const spec = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
  if (isDark) {
    spec.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
    spec.addColorStop(0.38, 'rgba(29, 107, 255, 0.08)');
    spec.addColorStop(1, 'rgba(3, 4, 7, 0)');
  } else {
    spec.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
    spec.addColorStop(0.45, 'rgba(15, 82, 232, 0.06)');
    spec.addColorStop(1, 'rgba(233, 238, 246, 0)');
  }
  ctx.fillStyle = spec;
  ctx.fillRect(0, 0, w, h);

  if (pulseProgress > 0 && pulseProgress < 1) {
    const r = pulseProgress * Math.hypot(w, h) * 0.72;
    const alpha = (1 - pulseProgress) * 0.55;
    ctx.beginPath();
    ctx.arc(pulseX * w, pulseY * h, r, 0, Math.PI * 2);
    ctx.strokeStyle = isDark
      ? `rgba(244, 250, 255, ${alpha.toFixed(3)})`
      : `rgba(15, 82, 232, ${(alpha * 0.65).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export const ObsidianPrismBackdrop: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl =
        (canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null) ||
        (canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null);
    } catch {
      gl = null;
    }

    let program: WebGLProgram | null = null;
    let uRes: WebGLUniformLocation | null = null;
    let uPointer: WebGLUniformLocation | null = null;
    let uDark: WebGLUniformLocation | null = null;
    let uPulsePos: WebGLUniformLocation | null = null;
    let uPulseProgress: WebGLUniformLocation | null = null;
    let ctx2d: CanvasRenderingContext2D | null = null;

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (vs && fs) {
        program = gl.createProgram();
        if (program) {
          gl.attachShader(program, vs);
          gl.attachShader(program, fs);
          gl.linkProgram(program);
          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            program = null;
          }
        }
      }
      if (program) {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
          gl.STATIC_DRAW,
        );
        const loc = gl.getAttribLocation(program, 'a_pos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.useProgram(program);
        uRes = gl.getUniformLocation(program, 'u_res');
        uPointer = gl.getUniformLocation(program, 'u_pointer');
        uDark = gl.getUniformLocation(program, 'u_dark');
        uPulsePos = gl.getUniformLocation(program, 'u_pulsePos');
        uPulseProgress = gl.getUniformLocation(program, 'u_pulseProgress');
      } else {
        gl = null;
      }
    }

    if (!gl) {
      ctx2d = canvas.getContext('2d');
    }

    let width = 0;
    let height = 0;
    let curX = 0.30;
    let curY = 0.24;
    let tgtX = 0.30;
    let tgtY = 0.24;
    let pulseStart = -1;
    let pulseX = 0.5;
    let pulseY = 0.5;
    const PULSE_DURATION_MS = 600;

    let rafId = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width || window.innerWidth));
      const cssH = Math.max(1, Math.round(rect.height || window.innerHeight));
      width = Math.round(cssW * dpr);
      height = Math.round(cssH * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    };

    const renderFrame = (now: number) => {
      rafId = 0;
      const isDark = document.documentElement.classList.contains('dark');

      let needsMore = false;
      if (!reducedMotion) {
        const dx = tgtX - curX;
        const dy = tgtY - curY;
        if (Math.abs(dx) + Math.abs(dy) > 0.0008) {
          curX += dx * 0.22;
          curY += dy * 0.22;
          needsMore = true;
        } else {
          curX = tgtX;
          curY = tgtY;
        }
      }

      let pulseProgress = 0;
      if (!reducedMotion && pulseStart >= 0) {
        const elapsed = now - pulseStart;
        if (elapsed < PULSE_DURATION_MS) {
          pulseProgress = Math.max(0.001, elapsed / PULSE_DURATION_MS);
          needsMore = true;
        } else {
          pulseStart = -1;
          pulseProgress = 0;
        }
      }

      if (gl && program) {
        gl.viewport(0, 0, width, height);
        gl.useProgram(program);
        gl.uniform2f(uRes, width, height);
        gl.uniform2f(uPointer, curX, curY);
        gl.uniform1f(uDark, isDark ? 1.0 : 0.0);
        gl.uniform2f(uPulsePos, pulseX, pulseY);
        gl.uniform1f(uPulseProgress, pulseProgress);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else if (ctx2d) {
        drawCanvas2DFallback(ctx2d, width, height, isDark, curX, curY, pulseX, pulseY, pulseProgress);
      }

      if (needsMore && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const scheduleRender = () => {
      if (!rafId && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      tgtX = Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth)));
      tgtY = Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight)));
      scheduleRender();
    };

    const onPulse = (e: Event) => {
      if (reducedMotion) return;
      const detail = (e as CustomEvent<ObsidianPulseDetail>).detail;
      if (detail?.clientX != null && detail?.clientY != null) {
        pulseX = Math.max(0, Math.min(1, detail.clientX / Math.max(1, window.innerWidth)));
        pulseY = Math.max(0, Math.min(1, detail.clientY / Math.max(1, window.innerHeight)));
      } else if (detail?.x != null && detail?.y != null) {
        pulseX = detail.x > 1 ? detail.x / Math.max(1, window.innerWidth) : detail.x;
        pulseY = detail.y > 1 ? detail.y / Math.max(1, window.innerHeight) : detail.y;
      } else {
        pulseX = 0.5;
        pulseY = 0.45;
      }
      pulseStart = performance.now();
      scheduleRender();
    };

    const onResize = () => {
      resize();
      renderFrame(performance.now());
    };

    const observer = new MutationObserver(() => {
      renderFrame(performance.now());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    resize();
    renderFrame(performance.now());

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener(OBSIDIAN_PULSE_EVENT, onPulse);
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener(OBSIDIAN_PULSE_EVENT, onPulse);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="obsidian-prism-backdrop"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
};

export default ObsidianPrismBackdrop;
