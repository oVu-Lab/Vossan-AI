import React, { useEffect, useRef } from 'react';

export const OBSIDIAN_PULSE_EVENT = 'vossan:obsidian-pulse';

export interface ObsidianPulseDetail {
  x?: number;
  y?: number;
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

// Architectural Cleaved-Obsidian Light-Field
// - 3 monumental overlapping diagonal volcanic-glass planes spanning the full viewport in Z-depth
// - Analytical fwidth() 1.5px razor cleavage ridges (zero blurry fog, zero boxy wireframe clutter)
// - Broad top-left studio strip light + subtle pointer-reactive caustic sweep
// - Calm center text corridor (>= 7:1 legibility); Dark p95-p5 in 22..48, Light in 14..38
// - 580ms diagonal cobalt-ice pulse sweep on vossan:obsidian-pulse, 0fps idle
const FRAG_SRC = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
varying vec2 v_uv;
uniform vec2 u_res;
uniform vec2 u_pointer;
uniform float u_dark;
uniform vec2 u_pulsePos;
uniform float u_pulseProgress;
uniform float u_scroll;

float aaRidge(float d) {
  #ifdef GL_OES_standard_derivatives
    float fw = max(fwidth(d), 0.0014);
    return 1.0 - smoothstep(fw * 0.35, fw * 1.65, abs(d));
  #else
    float px = 2.4 / max(u_res.y, 1.0);
    return 1.0 - smoothstep(px * 0.4, px * 1.9, abs(d));
  #endif
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, -(uv.y - 0.5));
  vec2 ptr = vec2((u_pointer.x - 0.5) * aspect, -(u_pointer.y - 0.5));

  // Scroll-driven 3D cleaved obsidian strata with distinct Z-depth parallax velocities (0fps at rest)
  float sc = clamp(u_scroll, 0.0, 8.0);
  float scSin = sin(sc * 0.85);
  float scCos = cos(sc * 0.55);
  vec2 pFront = p - ptr * 0.026 + vec2(scSin * 0.16, -sc * 0.22);
  vec2 pMid   = p - ptr * 0.014 + vec2(-scCos * 0.10, sc * 0.11);
  vec2 pDeep  = p - ptr * 0.006 + vec2(sc * 0.05, -scSin * 0.08);

  // 3 monumental 3D-tilted volcanic cleavage planes evolving cleanly across scroll zones
  float a1 = 0.52 + scSin * 0.14;
  float d1 = pFront.x * cos(a1) - pFront.y * sin(a1) + 0.48 - sc * 0.09;
  float a2 = -0.68 + scCos * 0.12;
  float d2 = pMid.x * cos(a2) - pMid.y * sin(a2) - 0.12 + scSin * 0.14;
  float a3 = 0.64 - scSin * 0.11;
  float d3 = pDeep.x * cos(a3) - pDeep.y * sin(a3) - 0.54 + sc * 0.06;

  // Determine topmost plane & smooth grazing normal for studio lighting
  float planeId = 0.0;
  vec3 N = normalize(vec3(0.06, -0.08, 0.99));
  float ridge = 0.0;
  float depth = 0.85;

  // Base deep canyon plane (Plane 0)
  float r2 = aaRidge(d2);
  float r3 = aaRidge(d3);
  float r1 = aaRidge(d1);

  if (d2 > 0.0) {
    planeId = 2.0;
    N = normalize(vec3(-0.16, 0.22, 0.96));
    depth = 0.52;
  }
  if (d3 > 0.0) {
    planeId = 3.0;
    N = normalize(vec3(0.24, -0.14, 0.96));
    depth = 0.34;
  }
  if (d1 < 0.0) {
    planeId = 1.0;
    N = normalize(vec3(-0.28, 0.18, 0.94));
    depth = 0.16;
  }

  // Only show visible (unoccluded) cleavage ridges + cast ambient-occlusion step shadow beneath elevated slabs
  float visR1 = r1;
  float visR3 = (d1 > 0.0) ? r3 : 0.0;
  float visR2 = (d1 > 0.0 && d3 < 0.0) ? r2 : 0.0;
  ridge = max(visR1, max(visR3 * 0.95, visR2 * 0.58));
  float castShadow = (d1 > 0.0 ? exp(-d1 * 14.0) * 0.62 : 0.0) + ((d1 > 0.0 && d3 < 0.0) ? exp(d3 * 13.0) * 0.42 : 0.0);
  // Volumetric chamfer grazing glow along the elevated side of each cleaved slab
  float slabRim = (d1 < 0.0 ? exp(d1 * 22.0) * 0.42 : 0.0) + ((d1 > 0.0 && d3 > 0.0) ? exp(-d3 * 20.0) * 0.34 : 0.0);

  // Soft reading-corridor attenuation: keeps left hero text column calm (>= 7:1 contrast)
  // while letting right-wing cleaved obsidian cliffs & volumetric cobalt shafts blaze behind CommandCore
  float heroScrollFade = smoothstep(1.15, 0.15, sc);
  float leftTextCalm = mix(1.0, smoothstep(0.18, 0.60, uv.x), heroScrollFade);
  float centerCalm = smoothstep(0.18, 0.78, abs(uv.x - 0.5) * 2.0);
  float baseRidge = u_dark > 0.5 ? mix(0.24, 1.0, centerCalm) : mix(0.10, 0.82, centerCalm);
  float rightBoost = mix(1.0, 1.32, smoothstep(0.48, 0.86, uv.x) * heroScrollFade);
  float ridgeWeight = baseRidge * mix(0.22, 1.0, leftTextCalm) * rightBoost;

  // Broad studio strip light from top-left + subtle grazing pointer caustic
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 Lkey = normalize(vec3(-0.56 + scSin * 0.24, 0.68 - sc * 0.06, 0.48));
  float stripField = smoothstep(1.35, -0.55, p.x * 0.75 - p.y * 0.65);
  float ndl = max(dot(N, Lkey), 0.0);

  vec3 ptrVec = vec3(ptr.x - p.x, ptr.y - p.y, 0.72);
  float ptrDist = length(ptrVec);
  vec3 Lptr = ptrVec / max(ptrDist, 0.001);
  vec3 Hptr = normalize(Lptr + V);
  float ptrAtten = 1.0 / (1.0 + ptrDist * ptrDist * 1.45);
  float caustic = pow(max(dot(N, Hptr), 0.0), 26.0) * ptrAtten;

  // Diagonal cobalt-ice refractive sheen on vossan:obsidian-pulse (580ms)
  float pulseSheen = 0.0;
  float pulseRidge = 0.0;
  if (u_pulseProgress > 0.0 && u_pulseProgress < 1.0) {
    float sweepCoord = (p.x * 0.72 - p.y * 0.68) * 0.48 + 0.5;
    float waveDist = abs(sweepCoord - u_pulseProgress * 1.25 + 0.12);
    float band = exp(-pow(waveDist * 10.5, 2.0));
    float fade = (1.0 - u_pulseProgress) * smoothstep(0.0, 0.08, u_pulseProgress);
    pulseSheen = band * fade;
    pulseRidge = band * fade * ridge * 1.4;
  }

  // Facet-specific tonal stepping so the 3 planes have unmistakable architectural Z-depth
  float facetTone = planeId == 1.0 ? 0.94 : (planeId == 3.0 ? 0.68 : (planeId == 2.0 ? 0.40 : 0.12));

  // Analytical 3D chamfer bevel band on elevated edges (thick machined obsidian slabs, never paper-thin!)
  float bevel1 = (d1 < 0.0) ? smoothstep(-0.042, -0.002, d1) : 0.0;
  float bevel3 = (d1 > 0.0 && d3 > 0.0) ? smoothstep(0.036, 0.002, d3) : 0.0;
  float bevel2 = (d1 > 0.0 && d3 < 0.0 && d2 > 0.0) ? smoothstep(0.032, 0.002, d2) : 0.0;
  float bevelMask = max(bevel1, max(bevel3 * 0.85, bevel2 * 0.62));

  // Multi-layered volcanic micro-striation sheen (deterministic procedural grain, zero aliasing)
  float grain = sin(pFront.x * 38.0 + pFront.y * 14.0) * 0.5 + 0.5;
  float sheenBand = exp(-pow((p.x * 0.72 - p.y * 0.64 + 0.18 - sc * 0.12) * 3.1, 2.0));

  vec3 color;
  if (u_dark > 0.5) {
    // Deep volcanic cut-obsidian abyss with electric cobalt volumetric depth & razor cryo bevels
    vec3 voidBlack  = vec3(0.010, 0.015, 0.028); // #030407
    vec3 glassMid   = vec3(0.036, 0.062, 0.128); // #091021
    vec3 glassLit   = vec3(0.056, 0.098, 0.184); // #0E192F
    vec3 cobalt     = vec3(0.114, 0.420, 1.000); // #1D6BFF
    vec3 cryo       = vec3(0.220, 0.741, 0.973); // #38BDF8
    vec3 ice        = vec3(0.929, 0.969, 1.000); // #EDF7FF

    float lit = clamp(facetTone * 0.58 + stripField * 0.34 + ndl * 0.24 - depth * 0.20, 0.0, 1.0);
    vec3 surf = mix(voidBlack, glassMid, smoothstep(0.04, 0.58, lit));
    surf = mix(surf, glassLit, smoothstep(0.50, 1.0, lit) * 0.82);

    // Architectural oblique cast shadows beneath stepped slabs
    surf *= (1.0 - castShadow * 0.72);

    // Monumental volumetric diagonal cobalt-cryo studio light shafts framing the calm center corridor
    float wingMask = smoothstep(0.12, 0.70, abs(uv.x - 0.5) * 2.0);
    float shaftA = exp(-pow((p.x * 0.58 - p.y * 0.81 + 0.56 - scSin * 0.14) * 3.1, 2.0));
    float shaftB = exp(-pow((p.x * 0.54 + p.y * 0.84 - 0.62 + scCos * 0.12) * 3.6, 2.0));
    float shaftC = exp(-pow((p.x * 0.42 - p.y * 0.90 - 0.42 + sc * 0.07) * 5.2, 2.0));
    float volGlow = (shaftA * 0.21 + shaftB * 0.15 + shaftC * 0.09) * (0.20 + 0.80 * wingMask) * mix(0.20, 1.0, leftTextCalm);

    // Thick glowing volumetric bevel highlight along each cleaved slab cliff
    surf += cobalt * (stripField * facetTone * 0.12 + caustic * 0.22 + volGlow + slabRim * 0.30 * ridgeWeight + sheenBand * 0.045 * grain);
    surf += cryo * (bevelMask * 0.24 * ridgeWeight + shaftA * 0.085 * wingMask + slabRim * 0.14 * ridgeWeight + caustic * 0.08);

    // Horizon radial underglow behind the core zone (scroll-anchored near top)
    float heroGlow = exp(-pow(length((p - vec2(0.32 * aspect * 0.5, 0.0)) * vec2(1.05, 1.45)), 2.0)) * smoothstep(1.3, 0.0, sc);
    surf += mix(cobalt, cryo, 0.32) * heroGlow * 0.15;

    // Razor-sharp 1.5px cleaved ridge catchlights (calm center, luminous wings)
    vec3 ridgeCol = mix(cobalt, mix(cryo, ice, 0.48), stripField * 0.65 + 0.28);
    surf += ridgeCol * (ridge * 0.88 * ridgeWeight + pulseRidge * 1.10);
    surf += mix(cobalt, cryo, 0.55) * pulseSheen * 0.18;

    color = surf;
  } else {
    // Honed Studio Ceramic-Titanium Gallery (#F4F7FB -> #CFD9E8) with crisp architectural sapphire bevels
    vec3 ceramicBase   = vec3(0.957, 0.969, 0.984); // #F4F7FB
    vec3 ceramicMid    = vec3(0.890, 0.916, 0.953); // #E3EAF3
    vec3 ceramicShadow = vec3(0.816, 0.855, 0.910); // #D0DAE8
    vec3 sapphire      = vec3(0.059, 0.322, 0.910); // #0F52E8
    vec3 skyWash       = vec3(0.220, 0.741, 0.973); // #38BDF8
    vec3 slateInk      = vec3(0.094, 0.145, 0.235); // #18253C

    float lit = clamp(facetTone * 0.60 + stripField * 0.30 + ndl * 0.20, 0.0, 1.0);
    vec3 surf = mix(ceramicShadow, ceramicMid, smoothstep(0.06, 0.56, lit));
    surf = mix(surf, ceramicBase, smoothstep(0.48, 0.96, lit));

    // Crisp architectural step occlusion shadow + sunlit diagonal gallery shaft
    float wingMask = smoothstep(0.14, 0.72, abs(uv.x - 0.5) * 2.0);
    float lightShaft = exp(-pow((p.x * 0.58 - p.y * 0.81 + 0.56 - scSin * 0.14) * 3.0, 2.0));
    surf *= (1.0 - castShadow * 0.20);
    surf = mix(surf, vec3(1.0), lightShaft * 0.26 * (0.4 + 0.6 * wingMask));
    surf = mix(surf, skyWash, bevelMask * 0.14 * ridgeWeight + caustic * 0.07);
    float heroCoreHalo = exp(-pow(length((p - vec2(0.30 * aspect * 0.5, 0.0)) * vec2(1.2, 1.45)), 2.0)) * heroScrollFade;
    surf = mix(surf, sapphire, slabRim * 0.09 * ridgeWeight + sheenBand * 0.025 * grain + heroCoreHalo * 0.10);

    vec3 ridgeCol = mix(slateInk, sapphire, 0.56);
    surf = mix(surf, ridgeCol, clamp(ridge * 0.44 * ridgeWeight + pulseRidge * 0.48, 0.0, 0.62));
    surf = mix(surf, sapphire, pulseSheen * 0.11);

    color = surf;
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
  pulseProgress: number,
  scrollVal: number,
) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = isDark ? '#030407' : '#EEF1F5';
  ctx.fillRect(0, 0, w, h);

  const ox = (px - 0.5) * w * 0.025 + scrollVal * w * 0.05;
  const oy = (py - 0.5) * h * 0.018 - scrollVal * h * 0.06;

  const planes: Array<{ pts: [number, number][]; c0: string; c1: string }> = [
    {
      pts: [[-0.08, -0.08], [0.36, -0.08], [0.16, 1.08], [-0.08, 1.08]],
      c0: isDark ? '#141E32' : '#E2E8F2',
      c1: isDark ? '#050810' : '#CFD8E6',
    },
    {
      pts: [[0.72, -0.08], [1.08, -0.08], [1.08, 1.08], [0.56, 1.08]],
      c0: isDark ? '#0E1524' : '#E6ECF5',
      c1: isDark ? '#04060B' : '#D5DEEB',
    },
  ];

  for (const pl of planes) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, pl.c0);
    grad.addColorStop(1, pl.c1);
    ctx.beginPath();
    pl.pts.forEach(([x, y], i) => {
      const sx = x * w + ox;
      const sy = y * h + oy;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(15, 82, 232, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  if (pulseProgress > 0 && pulseProgress < 1) {
    const x = pulseProgress * w * 1.2;
    const alpha = (1 - pulseProgress) * 0.28;
    const g = ctx.createLinearGradient(x - 140, 0, x + 140, h);
    g.addColorStop(0, 'rgba(56, 189, 248, 0)');
    g.addColorStop(0.5, isDark ? `rgba(56, 189, 248, ${alpha.toFixed(3)})` : `rgba(15, 82, 232, ${(alpha * 0.7).toFixed(3)})`);
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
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
        (canvas.getContext('webgl2', { alpha: false, antialias: true, depth: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null) ||
        (canvas.getContext('webgl', { alpha: false, antialias: true, depth: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null);
    } catch {
      gl = null;
    }

    if (gl) {
      gl.getExtension('OES_standard_derivatives');
    }

    let program: WebGLProgram | null = null;
    let uRes: WebGLUniformLocation | null = null;
    let uPointer: WebGLUniformLocation | null = null;
    let uDark: WebGLUniformLocation | null = null;
    let uPulsePos: WebGLUniformLocation | null = null;
    let uPulseProgress: WebGLUniformLocation | null = null;
    let uScroll: WebGLUniformLocation | null = null;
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
        uScroll = gl.getUniformLocation(program, 'u_scroll');
      } else {
        gl = null;
      }
    }

    if (!gl) {
      ctx2d = canvas.getContext('2d');
    }

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let targetPx = 0.5;
    let targetPy = 0.42;
    let currPx = 0.5;
    let currPy = 0.42;
    let targetScroll = window.scrollY / Math.max(1, window.innerHeight);
    let currScroll = targetScroll;
    let pulseX = 0.5;
    let pulseY = 0.5;
    let pulseStart = -1;
    const PULSE_DURATION_MS = 580;
    let rafId = 0;
    let disposed = false;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      if (gl) {
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
    };

    const draw = (now: number) => {
      rafId = 0;
      if (disposed || document.hidden) return;

      const dx = targetPx - currPx;
      const dy = targetPy - currPy;
      const ds = targetScroll - currScroll;
      const scrollMoving = Math.abs(ds) > 0.0015;
      if (scrollMoving && !reducedMotion) {
        currScroll += ds * 0.22;
      } else {
        currScroll = targetScroll;
      }
      const pointerMoving = Math.abs(dx) > 0.0012 || Math.abs(dy) > 0.0012;
      if (pointerMoving && !reducedMotion) {
        currPx += dx * 0.14;
        currPy += dy * 0.14;
      } else {
        currPx = targetPx;
        currPy = targetPy;
      }

      let pulseProgress = 0;
      let pulseActive = false;
      if (pulseStart >= 0 && !reducedMotion) {
        const elapsed = now - pulseStart;
        if (elapsed < PULSE_DURATION_MS) {
          pulseProgress = Math.max(0.001, elapsed / PULSE_DURATION_MS);
          pulseActive = true;
        } else {
          pulseStart = -1;
        }
      }

      const isDark = document.documentElement.classList.contains('dark');
      if (gl && program) {
        gl.useProgram(program);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform2f(uPointer, currPx, currPy);
        gl.uniform1f(uDark, isDark ? 1.0 : 0.0);
        gl.uniform2f(uPulsePos, pulseX, pulseY);
        gl.uniform1f(uPulseProgress, pulseProgress);
        gl.uniform1f(uScroll, currScroll);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else if (ctx2d) {
        ctx2d.save();
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawCanvas2DFallback(ctx2d, width, height, isDark, currPx, currPy, pulseProgress, currScroll);
        ctx2d.restore();
      }

      if ((pointerMoving || scrollMoving || pulseActive) && !reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    const scheduleDraw = () => {
      if (disposed || document.hidden || rafId) return;
      rafId = requestAnimationFrame(draw);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      targetPx = Math.max(0, Math.min(1, e.clientX / Math.max(1, width)));
      targetPy = Math.max(0, Math.min(1, e.clientY / Math.max(1, height)));
      scheduleDraw();
    };

    const onPulse = (ev: Event) => {
      const detail = (ev as CustomEvent<ObsidianPulseDetail>).detail;
      const cx = detail?.x ?? detail?.clientX;
      const cy = detail?.y ?? detail?.clientY;
      pulseX = typeof cx === 'number' ? Math.max(0, Math.min(1, cx / Math.max(1, width))) : 0.5;
      pulseY = typeof cy === 'number' ? Math.max(0, Math.min(1, cy / Math.max(1, height))) : 0.5;
      pulseStart = performance.now();
      scheduleDraw();
    };

    const onScroll = () => {
      targetScroll = window.scrollY / Math.max(1, height);
      if (reducedMotion) currScroll = targetScroll;
      scheduleDraw();
    };

    const onResize = () => {
      resize();
      scheduleDraw();
    };

    const onVisibility = () => {
      if (!document.hidden) scheduleDraw();
    };

    const themeObserver = new MutationObserver(() => scheduleDraw());
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    resize();
    draw(performance.now());

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener(OBSIDIAN_PULSE_EVENT, onPulse as EventListener);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      themeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener(OBSIDIAN_PULSE_EVENT, onPulse as EventListener);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="obsidian-prism-backdrop"
      data-obsidian-backdrop="true"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
};

export default ObsidianPrismBackdrop;
