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

// 6 sweeping macro diagonal obsidian crystal planes with distinct 3D normals N_facet,
// 3D pointer specular point light, cool top-left directional rim light, razor ice-blue/cobalt
// refraction ridges along cut seams, and expanding 560ms refractive shockwave.
const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_res;
uniform vec2 u_pointer;
uniform float u_dark;
uniform vec2 u_pulsePos;
uniform float u_pulseProgress;

float signedLineDist(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  vec2 n = normalize(vec2(-ab.y, ab.x));
  return dot(p - a, n);
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  // 5 architectural diagonal cut planes carving 6 sweeping macro obsidian crystal facets
  float d1 = signedLineDist(p, vec2(-0.95, -0.45), vec2(0.45, 0.72));
  float d2 = signedLineDist(p, vec2(-0.32, -0.68), vec2(0.92, 0.34));
  float d3 = signedLineDist(p, vec2(0.18, -0.62), vec2(-0.62, 0.66));
  float d4 = signedLineDist(p, vec2(0.68, -0.58), vec2(-0.14, 0.72));
  float d5 = signedLineDist(p, vec2(-0.82, 0.14), vec2(0.88, -0.18));

  // Assign each region a distinct tilted 3D obsidian facet normal & base reflectance
  vec3 N = normalize(vec3(-0.18, -0.14, 0.97));
  float facetId = 0.0;

  if (d1 < 0.0 && d3 > 0.0) {
    N = normalize(vec3(-0.34, -0.24, 0.91));
    facetId = 1.0;
  } else if (d2 > 0.0 && d4 > 0.0) {
    N = normalize(vec3(0.32, -0.22, 0.92));
    facetId = 2.0;
  } else if (d3 <= 0.0 && d5 > 0.0) {
    N = normalize(vec3(-0.26, 0.28, 0.92));
    facetId = 3.0;
  } else if (d4 <= 0.0 && d5 <= 0.0) {
    N = normalize(vec3(0.38, 0.22, 0.90));
    facetId = 4.0;
  } else if (d2 <= 0.0 && d1 >= 0.0) {
    N = normalize(vec3(0.12, -0.34, 0.93));
    facetId = 5.0;
  } else {
    N = normalize(vec3(-0.12, 0.16, 0.98));
    facetId = 6.0;
  }

  // Distance to nearest crystal seam for razor ice-blue / cobalt refraction ridge
  float seamDist = min(abs(d1), min(abs(d2), min(abs(d3), min(abs(d4), abs(d5)))));
  float ridgeSharp = exp(-seamDist * 260.0);
  float ridgeGlow = exp(-seamDist * 38.0);

  // View vector & 3D directional rim light (cool top-left)
  vec3 V = normalize(vec3(0.0, 0.0, 1.0));
  vec3 Ldir = normalize(vec3(-0.56, -0.52, 0.65));
  vec3 Hdir = normalize(Ldir + V);
  float ndlDir = max(dot(N, Ldir), 0.0);
  float specDir = pow(max(dot(N, Hdir), 0.0), 18.0);

  // 3D pointer-tracked specular point light
  vec2 ptr = vec2((u_pointer.x - 0.5) * aspect, u_pointer.y - 0.5);
  vec3 LptrVec = vec3(ptr - p, 0.52);
  float ptrDist = length(LptrVec);
  vec3 Lptr = LptrVec / max(ptrDist, 0.0001);
  vec3 Hptr = normalize(Lptr + V);
  float atten = 1.0 / (1.0 + ptrDist * ptrDist * 2.2);
  float ndlPtr = max(dot(N, Lptr), 0.0) * atten;
  float specPtr = pow(max(dot(N, Hptr), 0.0), 26.0) * atten;

  // Refractive shockwave on vossan:obsidian-pulse (560ms)
  float shockRing = 0.0;
  if (u_pulseProgress > 0.0 && u_pulseProgress < 1.0) {
    vec2 pulseP = vec2((u_pulsePos.x - 0.5) * aspect, u_pulsePos.y - 0.5);
    float distPulse = length(p - pulseP);
    float radius = u_pulseProgress * 1.45;
    float band = exp(-pow((distPulse - radius) * 26.0, 2.0));
    float fade = (1.0 - u_pulseProgress) * smoothstep(0.0, 0.08, u_pulseProgress);
    shockRing = band * fade;
  }

  // Facet-dependent contrast bias so adjacent obsidian crystal planes flip cleanly across seams
  float facetShift = (facetId == 1.0) ? 0.14 :
                     (facetId == 2.0) ? 0.24 :
                     (facetId == 3.0) ? 0.05 :
                     (facetId == 4.0) ? 0.19 :
                     (facetId == 5.0) ? 0.28 : 0.09;

  vec3 color;
  if (u_dark > 0.5) {
    // Dark Mode: Cut-Obsidian (#040814 -> #0D1C36 -> #172E54) + Electric Cobalt (#1D6BFF) + Ice-Blue (#7CE8FF)
    vec3 obsidianDeep = vec3(0.014, 0.026, 0.068);
    vec3 obsidianMid = vec3(0.044, 0.094, 0.184);
    vec3 obsidianLit = vec3(0.078, 0.156, 0.288);
    vec3 cobalt = vec3(0.114, 0.420, 1.000);
    vec3 iceBlue = vec3(0.486, 0.910, 1.000);

    float shade = clamp(facetShift + ndlDir * 0.38 + ndlPtr * 0.40, 0.0, 1.0);
    vec3 base = mix(obsidianDeep, obsidianMid, smoothstep(0.06, 0.64, shade));
    base = mix(base, obsidianLit, smoothstep(0.58, 1.0, shade));

    // Specular sheen & cobalt refraction ridges
    float ridgeMod = 0.36 + 0.64 * atten;
    color = base
      + cobalt * (specDir * 0.16 + specPtr * 0.26 + ridgeGlow * 0.12 * ridgeMod)
      + iceBlue * (ridgeSharp * 0.48 * ridgeMod + specPtr * 0.13)
      + mix(cobalt, iceBlue, 0.55) * shockRing * 0.48;

    // Subtle edge vignette to preserve crisp obsidian void framing
    float vig = smoothstep(1.35, 0.32, length(p));
    color *= mix(0.68, 1.0, vig);
  } else {
    // Light Mode: Honed Ceramic-Titanium (#E8EFF8) + Sapphire Glass reflections (#0F52E8 / #0284C7)
    vec3 ceramicShadow = vec3(0.745, 0.816, 0.918);
    vec3 ceramicBase = vec3(0.892, 0.928, 0.972);
    vec3 ceramicLit = vec3(0.976, 0.988, 1.000);
    vec3 sapphire = vec3(0.059, 0.322, 0.910);
    vec3 skySapphire = vec3(0.008, 0.518, 0.780);

    float shade = clamp(facetShift * 1.15 + ndlDir * 0.48 + ndlPtr * 0.38, 0.0, 1.0);
    vec3 base = mix(ceramicShadow, ceramicBase, smoothstep(0.04, 0.56, shade));
    base = mix(base, ceramicLit, smoothstep(0.54, 1.0, shade));

    float ridgeMod = 0.45 + 0.55 * atten;
    color = base
      - (vec3(1.0) - sapphire) * (ridgeSharp * 0.30 * ridgeMod + ridgeGlow * 0.09 * ridgeMod)
      + vec3(0.03, 0.05, 0.07) * (specPtr * 0.45 + specDir * 0.22)
      - (vec3(1.0) - skySapphire) * shockRing * 0.22;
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

  // Base void / ceramic fill
  ctx.fillStyle = isDark ? '#040814' : '#E8EFF8';
  ctx.fillRect(0, 0, w, h);

  // 6 macro diagonal obsidian crystal planes
  const planes: Array<{ pts: [number, number][]; shift: number }> = [
    { pts: [[0, 0], [0.52, 0], [0.22, 0.58], [0, 0.44]], shift: 0.16 },
    { pts: [[0.52, 0], [1, 0], [1, 0.42], [0.46, 0.66], [0.22, 0.58]], shift: 0.28 },
    { pts: [[0, 0.44], [0.22, 0.58], [0.38, 1], [0, 1]], shift: 0.07 },
    { pts: [[0.22, 0.58], [0.46, 0.66], [0.76, 1], [0.38, 1]], shift: 0.22 },
    { pts: [[0.46, 0.66], [1, 0.42], [1, 0.82], [0.76, 1]], shift: 0.12 },
    { pts: [[0.76, 1], [1, 0.82], [1, 1]], shift: 0.24 },
  ];

  const lx = px * w;
  const ly = py * h;

  for (const plane of planes) {
    let cx = 0;
    let cy = 0;
    for (const [x, y] of plane.pts) {
      cx += x * w;
      cy += y * h;
    }
    cx /= plane.pts.length;
    cy /= plane.pts.length;
    const dist = Math.hypot(cx - lx, cy - ly) / Math.max(w, h);
    const atten = 1 / (1 + dist * dist * 3.5);

    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (isDark) {
      const k = Math.min(1, plane.shift + atten * 0.42);
      const r = Math.round(5 + k * 21);
      const g = Math.round(10 + k * 42);
      const b = Math.round(22 + k * 70);
      grad.addColorStop(0, `rgb(${r + 5}, ${g + 10}, ${b + 16})`);
      grad.addColorStop(1, `rgb(${Math.max(4, r - 3)}, ${Math.max(8, g - 6)}, ${Math.max(18, b - 10)})`);
    } else {
      const k = Math.min(1, plane.shift + atten * 0.35);
      const r = Math.round(209 + k * 34);
      const g = Math.round(222 + k * 26);
      const b = Math.round(239 + k * 14);
      grad.addColorStop(0, `rgb(${Math.min(250, r + 5)}, ${Math.min(252, g + 4)}, ${Math.min(255, b + 2)})`);
      grad.addColorStop(1, `rgb(${r}, ${g}, ${b})`);
    }

    ctx.beginPath();
    plane.pts.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x * w, y * h);
      else ctx.lineTo(x * w, y * h);
    });
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Razor ice-blue / sapphire refraction ridge along facet seams
    ctx.strokeStyle = isDark
      ? `rgba(124, 232, 255, ${(0.18 + atten * 0.34).toFixed(3)})`
      : `rgba(15, 82, 232, ${(0.14 + atten * 0.22).toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  // Pointer-tracked 3D specular reflection bloom
  const rad = Math.max(w, h) * 0.42;
  const specGrad = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
  if (isDark) {
    specGrad.addColorStop(0, 'rgba(46, 230, 255, 0.20)');
    specGrad.addColorStop(0.4, 'rgba(29, 107, 255, 0.11)');
    specGrad.addColorStop(1, 'rgba(4, 8, 20, 0)');
  } else {
    specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    specGrad.addColorStop(0.5, 'rgba(15, 82, 232, 0.06)');
    specGrad.addColorStop(1, 'rgba(232, 239, 248, 0)');
  }
  ctx.fillStyle = specGrad;
  ctx.fillRect(0, 0, w, h);

  // Expanding refractive shockwave on vossan:obsidian-pulse
  if (pulseProgress > 0 && pulseProgress < 1) {
    const r = pulseProgress * Math.hypot(w, h) * 0.72;
    const alpha = (1 - pulseProgress) * 0.55;
    ctx.beginPath();
    ctx.arc(pulseX * w, pulseY * h, r, 0, Math.PI * 2);
    ctx.strokeStyle = isDark
      ? `rgba(124, 232, 255, ${alpha.toFixed(3)})`
      : `rgba(15, 82, 232, ${(alpha * 0.65).toFixed(3)})`;
    ctx.lineWidth = 2.5;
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
    let curX = 0.28;
    let curY = 0.26;
    let tgtX = 0.28;
    let tgtY = 0.26;
    let pulseStart = -1;
    let pulseX = 0.5;
    let pulseY = 0.5;
    const PULSE_DURATION_MS = 560;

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
