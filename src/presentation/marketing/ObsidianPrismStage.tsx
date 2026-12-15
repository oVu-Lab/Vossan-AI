import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';

export const OBSIDIAN_PULSE_EVENT = 'vossan:obsidian-pulse';

export interface ObsidianPulseDetail {
  x?: number;
  y?: number;
}

export function emitObsidianPulse(x?: number, y?: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ObsidianPulseDetail>(OBSIDIAN_PULSE_EVENT, { detail: { x, y } }));
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;

uniform vec2 u_res;
uniform vec2 u_mouse;
uniform float u_time;
uniform float u_lightMode;
uniform vec2 u_pulsePos;
uniform float u_pulseTime;

void main() {
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = (v_uv - 0.5) * vec2(aspect, 1.0);
  vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);
  vec2 pulseCenter = (u_pulsePos - 0.5) * vec2(aspect, 1.0);

  // 6 sweeping macro architectural cut planes (razor diagonal obsidian facets, zero Voronoi clutter)
  float d1 = dot(p, normalize(vec2(0.86, 0.51))) + 0.34;
  float d2 = dot(p, normalize(vec2(-0.58, 0.81))) - 0.10;
  float d3 = dot(p, normalize(vec2(0.94, -0.34))) - 0.30;
  float d4 = dot(p, normalize(vec2(-0.32, -0.95))) - 0.36;
  float d5 = dot(p, normalize(vec2(0.45, 0.89))) - 0.42;
  float d6 = dot(p, normalize(vec2(-0.88, 0.47))) + 0.44;

  float s1 = step(0.0, d1);
  float s2 = step(0.0, d2);
  float s3 = step(0.0, d3);
  float s4 = step(0.0, d4);
  float s5 = step(0.0, d5);
  float s6 = step(0.0, d6);

  // Distinct 3D surface normal per macro facet (abruptly flips across cut seams)
  vec2 tilt = vec2(
    (s1 * 0.17 - 0.085) + (s3 * 0.14 - 0.07) + (s6 * 0.11 - 0.055),
    (s2 * 0.16 - 0.08) + (s4 * 0.13 - 0.065) + (s5 * 0.10 - 0.05)
  );

  // Ultra-subtle micro-brushed volcanic-glass anisotropy (< 2.5% normal perturbation)
  vec2 brushDir = mix(normalize(vec2(0.86, 0.51)), normalize(vec2(-0.58, 0.81)), s2);
  float microBrush = sin(dot(p, brushDir) * 340.0) * 0.016;
  vec3 N = normalize(vec3(tilt.x + microBrush, tilt.y - microBrush * 0.7, 1.0));

  // Moving 3D cursor light (z = 0.28)
  vec3 fragPos = vec3(p, 0.0);
  vec3 lightPos = vec3(m, 0.28);
  vec3 L = normalize(lightPos - fragPos);
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);

  float distToCursor = length(p - m);
  float cursorAtten = exp(-distToCursor * 1.45);
  float ndotl = max(dot(N, L), 0.0);
  float specSharp = pow(max(dot(N, H), 0.0), 64.0) * cursorAtten;
  float specBroad = pow(max(dot(N, H), 0.0), 16.0) * cursorAtten * 0.22;

  // Ambient architectural rim light from top-left for depth even when cursor is still
  vec3 L_amb = normalize(vec3(-0.65, 0.72, 0.85));
  float ambShade = clamp(dot(N, L_amb) * 0.5 + 0.5, 0.0, 1.0);

  // Knife-edge seam distance across the 6 macro cut planes
  float minSeam = min(min(abs(d1), abs(d2)), min(min(abs(d3), abs(d4)), min(abs(d5), abs(d6))));
  float seamMask = smoothstep(0.0026, 0.0004, minSeam);
  float cursorSeamProx = exp(-distToCursor * 2.65);

  // Click refractive shockwave (580ms expanding ring flaring every macro cut seam)
  float pulseActive = step(0.001, u_pulseTime) * step(u_pulseTime, 0.999);
  float pulseRadius = u_pulseTime * 1.65;
  float pulseFade = (1.0 - u_pulseTime) * (1.0 - u_pulseTime);
  float distToPulse = length(p - pulseCenter);
  float pulseRing = exp(-abs(distToPulse - pulseRadius) * 26.0) * pulseActive * pulseFade;
  float pulseSeamFlare = exp(-abs(distToPulse - pulseRadius) * 14.0) * pulseActive * pulseFade;

  // Determine cyan vs signal-orange seam accent by facet parity
  float orangeSeam = step(0.5, mod(s1 + s3 + s5, 2.0));

  // --- DARK MODE: Ultra-dark obsidian (#020408 - #070B14, luminance < 0.07 outside specular) ---
  vec3 darkBaseA = vec3(0.008, 0.015, 0.031);
  vec3 darkBaseB = vec3(0.024, 0.041, 0.072);
  vec3 darkFacet = mix(darkBaseA, darkBaseB, ambShade * 0.85 + 0.08 * (s1 * 0.4 + s2 * 0.3 + s3 * 0.3));
  vec3 darkSpecCol = mix(vec3(0.0, 0.941, 1.0), vec3(0.910, 0.965, 1.0), 0.58);
  vec3 darkSeamCol = mix(vec3(0.0, 0.941, 1.0), vec3(1.0, 0.302, 0.0), orangeSeam * 0.72);

  vec3 darkColor = darkFacet;
  darkColor += vec3(0.014, 0.036, 0.056) * ndotl * cursorAtten * 0.55;
  darkColor += darkSpecCol * (specSharp * 0.52 + specBroad * 0.34);
  darkColor += darkSeamCol * seamMask * (0.09 + cursorSeamProx * 0.78 + pulseSeamFlare * 1.35);
  darkColor += vec3(0.0, 0.941, 1.0) * pulseRing * 0.24;

  // --- LIGHT MODE: Honed titanium-ceramic (#E4EBF2 - #F6F9FC) with cobalt/orange glints ---
  vec3 lightBaseA = vec3(0.894, 0.922, 0.949);
  vec3 lightBaseB = vec3(0.965, 0.976, 0.988);
  vec3 lightFacet = mix(lightBaseA, lightBaseB, ambShade * 0.82 + 0.12 * (s1 * 0.4 + s2 * 0.3 + s3 * 0.3));
  vec3 lightGraphiteSeam = vec3(0.11, 0.16, 0.24);
  vec3 lightAccentSeam = mix(vec3(0.078, 0.337, 0.776), vec3(0.918, 0.345, 0.047), orangeSeam * 0.65);

  vec3 lightColor = lightFacet;
  lightColor = mix(lightColor, vec3(1.0), clamp(specSharp * 0.62 + specBroad * 0.28, 0.0, 0.75));
  lightColor = mix(lightColor, vec3(0.078, 0.337, 0.776), clamp(specSharp * 0.18, 0.0, 0.25));
  float lightSeamActive = clamp(cursorSeamProx * 0.82 + pulseSeamFlare * 1.25, 0.0, 1.0);
  vec3 lightSeamMix = mix(lightGraphiteSeam, lightAccentSeam, lightSeamActive);
  lightColor = mix(lightColor, lightSeamMix, seamMask * (0.20 + lightSeamActive * 0.62));
  lightColor = mix(lightColor, vec3(0.078, 0.337, 0.776), clamp(pulseRing * 0.22, 0.0, 0.35));

  vec3 col = mix(darkColor, lightColor, u_lightMode);
  // Subtle micro-shimmer drift so shader stays alive even at rest without noise
  col += (1.0 - u_lightMode) * vec3(0.0, 0.004, 0.006) * (0.5 + 0.5 * sin(u_time * 0.6 + d1 * 2.0)) * seamMask;
  gl_FragColor = vec4(col, 1.0);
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

function createProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function drawFallback2D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mx: number,
  my: number,
  lightMode: boolean,
  pulseProgress: number,
  pulseX: number,
  pulseY: number,
): void {
  ctx.clearRect(0, 0, w, h);
  // Base gradient
  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (lightMode) {
    bg.addColorStop(0, '#EEF3F8');
    bg.addColorStop(0.5, '#E6ECF3');
    bg.addColorStop(1, '#F6F9FC');
  } else {
    bg.addColorStop(0, '#020408');
    bg.addColorStop(0.5, '#050912');
    bg.addColorStop(1, '#070B14');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Macro diagonal crystal facet polygons
  const facets: Array<{ pts: Array<[number, number]>; alpha: number }> = [
    { pts: [[0, 0], [w * 0.56, 0], [w * 0.34, h * 0.62], [0, h * 0.42]], alpha: lightMode ? 0.42 : 0.32 },
    { pts: [[w * 0.56, 0], [w, 0], [w, h * 0.48], [w * 0.34, h * 0.62]], alpha: lightMode ? 0.25 : 0.22 },
    { pts: [[0, h * 0.42], [w * 0.34, h * 0.62], [w * 0.64, h], [0, h]], alpha: lightMode ? 0.35 : 0.26 },
    { pts: [[w * 0.34, h * 0.62], [w, h * 0.48], [w, h], [w * 0.64, h]], alpha: lightMode ? 0.18 : 0.16 },
  ];

  for (const facet of facets) {
    ctx.beginPath();
    facet.pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = lightMode
      ? `rgba(255, 255, 255, ${facet.alpha})`
      : `rgba(12, 22, 38, ${facet.alpha})`;
    ctx.fill();
    ctx.strokeStyle = lightMode ? 'rgba(20, 86, 198, 0.22)' : 'rgba(0, 240, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Cursor specular sheen
  const sx = mx * w;
  const sy = (1 - my) * h;
  const spec = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.max(w, h) * 0.38);
  if (lightMode) {
    spec.addColorStop(0, 'rgba(20, 86, 198, 0.14)');
    spec.addColorStop(0.45, 'rgba(255, 255, 255, 0.32)');
    spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
  } else {
    spec.addColorStop(0, 'rgba(232, 246, 255, 0.16)');
    spec.addColorStop(0.35, 'rgba(0, 240, 255, 0.10)');
    spec.addColorStop(1, 'rgba(0, 240, 255, 0)');
  }
  ctx.fillStyle = spec;
  ctx.fillRect(0, 0, w, h);

  // Pulse shockwave ring
  if (pulseProgress > 0 && pulseProgress < 1) {
    const px = pulseX * w;
    const py = (1 - pulseY) * h;
    const radius = pulseProgress * Math.hypot(w, h) * 0.85;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.strokeStyle = lightMode
      ? `rgba(20, 86, 198, ${(1 - pulseProgress) * 0.45})`
      : `rgba(0, 240, 255, ${(1 - pulseProgress) * 0.55})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export interface ObsidianPrismStageProps {
  className?: string;
}

/**
 * Macro Cut-Obsidian WebGL2/WebGL1/2D Architectural Stage.
 * Renders 6 sweeping macro crystal facets with 3D cursor specular reflection,
 * knife-edge seam glints, and click-triggered refractive shockwaves.
 */
const ObsidianPrismStage: React.FC<ObsidianPrismStageProps> = ({ className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotionSafe();
  const [renderer, setRenderer] = useState<'webgl2' | 'webgl1' | '2d'>('webgl2');
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;

    const gl2 = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    const gl1 = gl2 ? null : canvas.getContext('webgl', { alpha: false, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    const gl = (gl2 || gl1) as WebGLRenderingContext | null;
    const program = gl ? createProgram(gl) : null;
    const ctx2d = !gl || !program ? canvas.getContext('2d') : null;

    if (gl2 && program) setRenderer('webgl2');
    else if (gl1 && program) setRenderer('webgl1');
    else setRenderer('2d');

    // Setup WebGL quad if available
    let uRes: WebGLUniformLocation | null = null;
    let uMouse: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uLightMode: WebGLUniformLocation | null = null;
    let uPulsePos: WebGLUniformLocation | null = null;
    let uPulseTime: WebGLUniformLocation | null = null;
    let buffer: WebGLBuffer | null = null;

    if (gl && program) {
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.useProgram(program);
      const aPos = gl.getAttribLocation(program, 'a_pos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      uRes = gl.getUniformLocation(program, 'u_res');
      uMouse = gl.getUniformLocation(program, 'u_mouse');
      uTime = gl.getUniformLocation(program, 'u_time');
      uLightMode = gl.getUniformLocation(program, 'u_lightMode');
      uPulsePos = gl.getUniformLocation(program, 'u_pulsePos');
      uPulseTime = gl.getUniformLocation(program, 'u_pulseTime');
    }

    const state = {
      targetMouseX: 0.62,
      targetMouseY: 0.58,
      mouseX: 0.62,
      mouseY: 0.58,
      pulseStart: 0,
      pulseX: 0.5,
      pulseY: 0.5,
      visible: true,
      lightMode: !document.documentElement.classList.contains('dark'),
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round((rect.width || window.innerWidth) * dpr));
      const h = Math.max(1, Math.round((rect.height || window.innerHeight) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (gl && program) {
        gl.viewport(0, 0, w, h);
      }
    };

    const renderFrame = (now: number) => {
      const elapsed = now * 0.001;
      const pulseElapsed = state.pulseStart > 0 ? (now - state.pulseStart) / 580 : 0;
      const pulseNorm = pulseElapsed > 0 && pulseElapsed < 1 ? pulseElapsed : 0;
      if (pulseElapsed >= 1) state.pulseStart = 0;

      if (!reducedMotion) {
        state.mouseX += (state.targetMouseX - state.mouseX) * 0.14;
        state.mouseY += (state.targetMouseY - state.mouseY) * 0.14;
      }

      if (gl && program) {
        gl.useProgram(program);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform2f(uMouse, state.mouseX, state.mouseY);
        gl.uniform1f(uTime, reducedMotion ? 0 : elapsed);
        gl.uniform1f(uLightMode, state.lightMode ? 1.0 : 0.0);
        gl.uniform2f(uPulsePos, state.pulseX, state.pulseY);
        gl.uniform1f(uPulseTime, reducedMotion ? 0 : pulseNorm);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (ctx2d) {
        drawFallback2D(
          ctx2d,
          canvas.width,
          canvas.height,
          state.mouseX,
          state.mouseY,
          state.lightMode,
          reducedMotion ? 0 : pulseNorm,
          state.pulseX,
          state.pulseY,
        );
      }
    };

    resize();
    renderFrame(performance.now());

    let rafId = 0;
    const loop = (now: number) => {
      rafId = 0;
      if (!state.visible || document.hidden) return;
      renderFrame(now);
      if (!reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const schedule = () => {
      if (!rafId && state.visible && !document.hidden) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      state.targetMouseX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      state.targetMouseY = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
      if (reducedMotion) {
        state.mouseX = state.targetMouseX;
        state.mouseY = state.targetMouseY;
        renderFrame(performance.now());
      } else {
        schedule();
      }
    };

    const onPulse = (event: Event) => {
      if (reducedMotion) return;
      const detail = (event as CustomEvent<ObsidianPulseDetail>).detail;
      const rect = canvas.getBoundingClientRect();
      if (detail && typeof detail.x === 'number' && typeof detail.y === 'number' && rect.width > 0 && rect.height > 0) {
        state.pulseX = Math.max(0, Math.min(1, (detail.x - rect.left) / rect.width));
        state.pulseY = Math.max(0, Math.min(1, 1 - (detail.y - rect.top) / rect.height));
      } else {
        state.pulseX = state.mouseX;
        state.pulseY = state.mouseY;
      }
      state.pulseStart = performance.now();
      schedule();
    };

    const onThemeChange = () => {
      state.lightMode = !document.documentElement.classList.contains('dark');
      renderFrame(performance.now());
    };

    const onVisibility = () => {
      if (!document.hidden && state.visible) {
        if (reducedMotion) renderFrame(performance.now());
        else schedule();
      }
    };

    const onResize = () => {
      resize();
      renderFrame(performance.now());
    };

    const themeObs = new MutationObserver(onThemeChange);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        ([entry]) => {
          state.visible = entry?.isIntersecting ?? true;
          if (state.visible && !document.hidden) {
            if (reducedMotion) renderFrame(performance.now());
            else schedule();
          }
        },
        { threshold: 0 },
      );
      io.observe(canvas);
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener(OBSIDIAN_PULSE_EVENT, onPulse);
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    if (!reducedMotion) schedule();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener(OBSIDIAN_PULSE_EVENT, onPulse);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      themeObs.disconnect();
      io?.disconnect();
      if (gl && buffer) gl.deleteBuffer(buffer);
      if (gl && program) gl.deleteProgram(program);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="obsidian-prism-stage"
      data-renderer={renderer}
      data-theme={isDark ? 'dark' : 'light'}
      className={`pointer-events-none block w-full h-full ${className}`}
    />
  );
};

export default ObsidianPrismStage;
