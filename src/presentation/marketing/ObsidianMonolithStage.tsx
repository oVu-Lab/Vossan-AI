import './monolith-obsidian.css';
import React, { useEffect, useRef } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';

export const OBSIDIAN_PULSE_EVENT = 'vossan:obsidian-pulse';

export interface ObsidianPulseDetail {
  x?: number;
  y?: number;
  strength?: number;
}

export function emitObsidianPulse(detail: ObsidianPulseDetail = {}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ObsidianPulseDetail>(OBSIDIAN_PULSE_EVENT, { detail }));
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 vUv;
uniform vec2 uRes;
uniform vec2 uPointer;
uniform vec2 uPulseOrigin;
uniform float uPulseAge;
uniform float uPulseStrength;
uniform float uDark;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
  vec2 ptr = (uPointer - 0.5) * 0.08;

  // Base void
  vec3 voidCol = mix(vec3(0.918, 0.925, 0.937), vec3(0.020, 0.024, 0.031), uDark);
  vec3 planeA  = mix(vec3(0.865, 0.878, 0.898), vec3(0.055, 0.068, 0.094), uDark);
  vec3 planeB  = mix(vec3(0.955, 0.961, 0.973), vec3(0.086, 0.106, 0.145), uDark);
  vec3 planeC  = mix(vec3(0.835, 0.851, 0.875), vec3(0.035, 0.043, 0.059), uDark);
  vec3 seamCol = mix(vec3(0.76, 0.79, 0.83),    vec3(0.008, 0.012, 0.020), uDark);
  vec3 shaftCol = mix(vec3(1.0, 1.0, 1.0),      vec3(0.910, 0.969, 1.0),   uDark);
  vec3 igniteCol = mix(vec3(0.878, 0.169, 0.0), vec3(1.0, 0.231, 0.114),   uDark);

  vec3 col = voidCol;

  // Plane 1: Massive sweeping upper-right monolith slab
  float d1 = (p.x - ptr.x * 0.7) * 0.62 + (p.y + ptr.y * 0.5) * 0.78 - 0.18;
  float m1 = smoothstep(0.0, 0.004, d1);
  col = mix(col, planeA, m1 * 0.88);
  float edge1 = exp(-abs(d1) * 240.0);
  col = mix(col, shaftCol, edge1 * mix(0.32, 0.16, uDark));

  // Plane 2: Secondary counter-angled lower-left obsidian mass
  float d2 = -(p.x - ptr.x * 0.45) * 0.48 - (p.y + ptr.y * 0.35) * 0.88 - 0.24;
  float m2 = smoothstep(0.0, 0.004, d2);
  col = mix(col, planeC, m2 * 0.85);
  float edge2 = exp(-abs(d2) * 260.0);
  col = mix(col, seamCol, edge2 * 0.55);

  // Plane 3: Broad diagonal architectural titanium terrace across midground
  float d3 = (p.x - ptr.x * 1.1) * 0.86 - (p.y + ptr.y * 0.6) * 0.51 - 0.26;
  float m3 = smoothstep(0.0, 0.004, d3);
  col = mix(col, planeB, m3 * 0.72);

  // Razor diagonal light-cut shaft along Plane 3 seam
  float shaftCore = exp(-abs(d3) * 290.0);
  float shaftBloom = exp(-abs(d3) * 18.0) * smoothstep(-0.7, 0.55, p.y);
  col += shaftCol * shaftCore * mix(0.26, 0.18, uDark);
  col += shaftCol * shaftBloom * mix(0.05, 0.032, uDark);

  // Plane 4: Far-right vertical architectural flank with crisp recessed seam
  float d4 = (p.x - ptr.x * 0.35) - (aspect * 0.34);
  float m4 = smoothstep(0.0, 0.003, d4);
  col = mix(col, planeA, m4 * 0.62);
  col = mix(col, seamCol, exp(-abs(d4) * 320.0) * 0.65);

  // Surgical Hyper-Vermilion architectural hairline seam (10% kinetic energy accent)
  float vSeam = exp(-abs(d1 - 0.014) * 360.0) * smoothstep(-0.15, 0.45, p.x);
  col = mix(col, igniteCol, vSeam * mix(0.28, 0.36, uDark));

  // Click shockwave ripple (vossan:obsidian-pulse)
  if (uPulseStrength > 0.001 && uPulseAge < 1.15) {
    vec2 po = vec2((uPulseOrigin.x - 0.5) * aspect, (1.0 - uPulseOrigin.y) - 0.5);
    float dist = length(p - po);
    float radius = uPulseAge * 1.35;
    float ring = exp(-pow((dist - radius) * 28.0, 2.0));
    float fade = (1.0 - uPulseAge / 1.15) * (1.0 - uPulseAge / 1.15) * uPulseStrength;
    col = mix(col, igniteCol, ring * fade * mix(0.32, 0.42, uDark));
    col += shaftCol * exp(-pow((dist - radius * 0.92) * 55.0, 2.0)) * fade * 0.16;
  }

  // Ultra-fine titanium micro-grain to eliminate banding without noise
  float grain = (hash12(gl_FragCoord.xy) - 0.5) * mix(0.014, 0.022, uDark);
  col += grain;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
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
  px: number,
  py: number,
  isDark: boolean,
  pulse: { x: number; y: number; age: number; strength: number },
) {
  const ox = (px - 0.5) * w * 0.05;
  const oy = (py - 0.5) * h * 0.04;

  ctx.fillStyle = isDark ? '#050608' : '#EAECEF';
  ctx.fillRect(0, 0, w, h);

  // Plane 1: Upper-right massive sweeping monolith slab
  ctx.fillStyle = isDark ? '#0E1118' : '#DCE0E8';
  ctx.beginPath();
  ctx.moveTo(w * 0.34 + ox, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.72 + oy);
  ctx.lineTo(w * 0.62 + ox, h * 0.34 + oy);
  ctx.closePath();
  ctx.fill();

  // Plane 2: Counter-angled lower-left obsidian mass
  ctx.fillStyle = isDark ? '#090B10' : '#D5DAE4';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.56 - oy * 0.5);
  ctx.lineTo(w * 0.44 - ox * 0.6, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Plane 3: Diagonal titanium terrace
  ctx.fillStyle = isDark ? '#141923' : '#F4F6FA';
  ctx.beginPath();
  ctx.moveTo(w * 0.56 + ox * 1.1, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h);
  ctx.lineTo(w * 0.78 + ox * 1.1, h);
  ctx.closePath();
  ctx.fill();

  // Razor diagonal light-cut shaft
  const shaftGrad = ctx.createLinearGradient(w * 0.52 + ox, 0, w * 0.84 + ox, h);
  shaftGrad.addColorStop(0, isDark ? 'rgba(232,247,255,0.22)' : 'rgba(255,255,255,0.65)');
  shaftGrad.addColorStop(0.55, isDark ? 'rgba(232,247,255,0.08)' : 'rgba(255,255,255,0.25)');
  shaftGrad.addColorStop(1, 'rgba(232,247,255,0)');
  ctx.strokeStyle = shaftGrad;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.56 + ox * 1.1, 0);
  ctx.lineTo(w * 0.78 + ox * 1.1, h);
  ctx.stroke();

  // Surgical Hyper-Vermilion architectural seam
  ctx.strokeStyle = isDark ? 'rgba(255, 59, 29, 0.34)' : 'rgba(224, 43, 0, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w * 0.34 + ox, 0);
  ctx.lineTo(w * 0.62 + ox, h * 0.34 + oy);
  ctx.lineTo(w, h * 0.72 + oy);
  ctx.stroke();

  // Shockwave pulse ring
  if (pulse.strength > 0.001 && pulse.age < 1.15) {
    const fade = Math.pow(1 - pulse.age / 1.15, 2) * pulse.strength;
    const radius = pulse.age * Math.max(w, h) * 0.85;
    ctx.strokeStyle = isDark
      ? `rgba(255, 59, 29, ${(fade * 0.42).toFixed(3)})`
      : `rgba(224, 43, 0, ${(fade * 0.32).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pulse.x * w, pulse.y * h, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Interactive Macro Obsidian Light-Field (WebGL2 -> WebGL1 -> Canvas 2D fallback).
 * - Renders 4 sweeping obsidian architectural shadow-planes + razor diagonal light shafts.
 * - Responds to pointer movement and `vossan:obsidian-pulse` shockwaves.
 * - Strictly sleeps at 0fps when idle; static single crisp frame under prefers-reduced-motion.
 */
const ObsidianMonolithStage: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;

    let gl: WebGLRenderingContext | null = null;
    let ctx2d: CanvasRenderingContext2D | null = null;
    let program: WebGLProgram | null = null;
    let uRes: WebGLUniformLocation | null = null;
    let uPointer: WebGLUniformLocation | null = null;
    let uPulseOrigin: WebGLUniformLocation | null = null;
    let uPulseAge: WebGLUniformLocation | null = null;
    let uPulseStrength: WebGLUniformLocation | null = null;
    let uDark: WebGLUniformLocation | null = null;

    try {
      const attrs: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true };
      gl = (canvas.getContext('webgl2', attrs) as WebGLRenderingContext | null) ??
           (canvas.getContext('webgl', attrs) as WebGLRenderingContext | null);
    } catch {
      gl = null;
    }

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
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }
      if (program) {
        gl.useProgram(program);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(program, 'aPos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        uRes = gl.getUniformLocation(program, 'uRes');
        uPointer = gl.getUniformLocation(program, 'uPointer');
        uPulseOrigin = gl.getUniformLocation(program, 'uPulseOrigin');
        uPulseAge = gl.getUniformLocation(program, 'uPulseAge');
        uPulseStrength = gl.getUniformLocation(program, 'uPulseStrength');
        uDark = gl.getUniformLocation(program, 'uDark');
      } else {
        gl = null;
      }
    }

    if (!gl) {
      ctx2d = canvas.getContext('2d');
    }

    let width = 1;
    let height = 1;
    let ptrTargetX = 0.5;
    let ptrTargetY = 0.5;
    let ptrX = 0.5;
    let ptrY = 0.5;
    let pulseStartMs = -10000;
    let pulseX = 0.5;
    let pulseY = 0.4;
    let pulseStrength = 0;
    let rafId: number | null = null;

    const isDarkTheme = () => document.documentElement.classList.contains('dark');

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width || window.innerWidth));
      height = Math.max(1, Math.round(rect.height || window.innerHeight));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (gl) {
        gl.viewport(0, 0, canvas.width, canvas.height);
      } else if (ctx2d) {
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    const renderFrame = (now: number) => {
      rafId = null;
      const dark = isDarkTheme();
      const pulseAge = Math.max(0, (now - pulseStartMs) / 1000);
      const pulseActive = !reducedMotion && pulseStrength > 0.001 && pulseAge < 1.15;

      if (!reducedMotion) {
        ptrX += (ptrTargetX - ptrX) * 0.12;
        ptrY += (ptrTargetY - ptrY) * 0.12;
      }

      if (gl && program) {
        gl.useProgram(program);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform2f(uPointer, ptrX, ptrY);
        gl.uniform2f(uPulseOrigin, pulseX, pulseY);
        gl.uniform1f(uPulseAge, pulseActive ? pulseAge : 2.0);
        gl.uniform1f(uPulseStrength, pulseActive ? pulseStrength : 0.0);
        gl.uniform1f(uDark, dark ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (ctx2d) {
        drawCanvas2DFallback(ctx2d, width, height, ptrX, ptrY, dark, {
          x: pulseX,
          y: pulseY,
          age: pulseActive ? pulseAge : 2.0,
          strength: pulseActive ? pulseStrength : 0.0,
        });
      }

      // Strictly sleep at 0fps once pointer settles and pulse finishes
      const pointerMoving = !reducedMotion && (Math.abs(ptrTargetX - ptrX) > 0.0005 || Math.abs(ptrTargetY - ptrY) > 0.0005);
      if ((pointerMoving || pulseActive) && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const scheduleRender = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    resize();
    renderFrame(performance.now());

    const onResize = () => {
      resize();
      scheduleRender();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion || e.pointerType !== 'mouse') return;
      ptrTargetX = Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth)));
      ptrTargetY = Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight)));
      scheduleRender();
    };

    const onPulse = (e: Event) => {
      if (reducedMotion) return;
      const detail = (e as CustomEvent<ObsidianPulseDetail>).detail ?? {};
      const rect = canvas.getBoundingClientRect();
      pulseX =
        typeof detail.x === 'number'
          ? Math.max(0, Math.min(1, detail.x > 1 ? (detail.x - rect.left) / Math.max(1, rect.width) : detail.x))
          : 0.5;
      pulseY =
        typeof detail.y === 'number'
          ? Math.max(0, Math.min(1, detail.y > 1 ? (detail.y - rect.top) / Math.max(1, rect.height) : detail.y))
          : 0.4;
      pulseStrength = detail.strength ?? 1.0;
      pulseStartMs = performance.now();
      scheduleRender();
    };

    const themeObserver = new MutationObserver(() => {
      scheduleRender();
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener(OBSIDIAN_PULSE_EVENT, onPulse);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      themeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener(OBSIDIAN_PULSE_EVENT, onPulse);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="obsidian-monolith-stage"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
};

export default ObsidianMonolithStage;
