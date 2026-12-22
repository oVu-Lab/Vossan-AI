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

  // Soft center-corridor attenuation on bright ridge catchlights so foreground typography stays >= 7:1 calm
  float centerCalm = smoothstep(0.18, 0.78, abs(uv.x - 0.5) * 2.0);
  float ridgeWeight = u_dark > 0.5 ? mix(0.24, 1.0, centerCalm) : mix(0.10, 0.82, centerCalm);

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
  float facetTone = planeId == 1.0 ? 0.92 : (planeId == 3.0 ? 0.64 : (planeId == 2.0 ? 0.38 : 0.14));

  vec3 color;
  if (u_dark > 0.5) {
    // Hand-cleaved volcanic black glass (#030407 -> #141E30) with razor optical cobalt-ice ridges
    vec3 voidBlack  = vec3(0.012, 0.016, 0.027); // #030407
    vec3 glassMid   = vec3(0.048, 0.068, 0.112); // #0C111C
    vec3 glassLit   = vec3(0.098, 0.142, 0.228); // #19243A
    vec3 cobalt     = vec3(0.114, 0.420, 1.000); // #1D6BFF
    vec3 cryo       = vec3(0.220, 0.741, 0.973); // #38BDF8
    vec3 ice        = vec3(0.929, 0.969, 1.000); // #EDF7FF

    float lit = clamp(facetTone * 0.55 + stripField * 0.36 + ndl * 0.22 - depth * 0.18, 0.0, 1.0);
    vec3 surf = mix(voidBlack, glassMid, smoothstep(0.05, 0.62, lit));
    surf = mix(surf, glassLit, smoothstep(0.55, 1.0, lit) * 0.72);

    // Soft top-left cobalt studio grazing wash + pointer caustic
    surf *= (1.0 - castShadow * 0.62);
    // Volumetric diagonal studio light shafts framing the obsidian abyss
    float shaftA = exp(-pow((p.x * 0.62 - p.y * 0.78 + 0.58 - scSin * 0.12) * 3.8, 2.0));
    float shaftB = exp(-pow((p.x * 0.58 + p.y * 0.81 - 0.64 + scCos * 0.10) * 4.4, 2.0));
    float wingMask = smoothstep(0.16, 0.72, abs(uv.x - 0.5) * 2.0);
    surf += cobalt * (stripField * facetTone * 0.14 + caustic * 0.22 + slabRim * 0.34 * ridgeWeight + (shaftA * 0.22 + shaftB * 0.16) * (0.45 + 0.55 * wingMask));
    surf += cryo * (slabRim * 0.16 * ridgeWeight + shaftA * 0.085 * wingMask);
    surf += cryo * (caustic * 0.08);

    // Razor-sharp cleaved ridge catchlight (calm in center, crisp in wings)
    vec3 ridgeCol = mix(cobalt, mix(cryo, ice, 0.35), stripField * 0.65 + 0.25);
    surf += ridgeCol * (ridge * 0.68 * ridgeWeight + pulseRidge * 0.95);
    surf += mix(cobalt, cryo, 0.55) * pulseSheen * 0.16;

    color = surf;
  } else {
    // Honed Studio Ceramic (#EEF1F5 -> #CFD8E6) with crisp graphite-sapphire cleavage lines
    vec3 ceramicBase   = vec3(0.933, 0.945, 0.961); // #EEF1F5
    vec3 ceramicMid    = vec3(0.878, 0.902, 0.937); // #E0E6EF
    vec3 ceramicShadow = vec3(0.812, 0.847, 0.898); // #CFD8E5
    vec3 sapphire      = vec3(0.059, 0.322, 0.910); // #0F52E8
    vec3 slateInk      = vec3(0.110, 0.155, 0.240); // #1C273D

    float lit = clamp(facetTone * 0.58 + stripField * 0.32 + ndl * 0.18, 0.0, 1.0);
    vec3 surf = mix(ceramicShadow, ceramicMid, smoothstep(0.08, 0.58, lit));
    surf = mix(surf, ceramicBase, smoothstep(0.52, 0.96, lit));

    surf *= (1.0 - castShadow * 0.14);
    surf = mix(surf, sapphire, caustic * 0.055 + slabRim * 0.045 * ridgeWeight);
    vec3 ridgeCol = mix(slateInk, sapphire, 0.48);
    surf = mix(surf, ridgeCol, clamp(ridge * 0.36 * ridgeWeight + pulseRidge * 0.42, 0.0, 0.52));
    surf = mix(surf, sapphire, pulseSheen * 0.10);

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
