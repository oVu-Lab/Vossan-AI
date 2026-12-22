import React, { useEffect, useRef, useState } from 'react';

export interface ObsidianCoreWebGLProps {
  isOpen: boolean;
  isDark: boolean;
  coreTint: readonly [number, number, number];
  pulseNonce: number;
  reducedMotion: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number; active: boolean }>;
}

const VERT_300 = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// GPU WebGL2 Raymarched SDF Volcanic Cut-Obsidian Mecha Core (v3 — Awwwards Materiality)
// - Mirror-black volcanic glass outer faces (zero teal washout); cyan bounce strictly confined to concave inner cavities
// - Faceted refractive sapphire-cobalt plasma crystal core with incandescent nucleus & high-contrast Light Mode jewel look
// - Sculpted 3D beveled obsidian gyro-vanes + segmented 3D notched mecha gimbal ring + internal cleave plasma arcs
// - Premultiplied alpha + strict radial edge mask (0.000 alpha at canvas boundary)
const FRAG_300 = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_res;
uniform float u_time;
uniform float u_open;
uniform float u_dark;
uniform vec2 u_ptr;
uniform vec3 u_tint;
uniform float u_pulse;

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  float m = p.x + p.y + p.z - s;
  vec3 q;
  if (3.0 * p.x < m) q = p.xyz;
  else if (3.0 * p.y < m) q = p.yzx;
  else if (3.0 * p.z < m) q = p.zxy;
  else return m * 0.57735027;
  float k = clamp(0.5 * (q.z - q.y + s), 0.0, s);
  return length(vec3(q.x, q.y - s + k, q.z - k));
}

float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

// Smooth maximum for clean razor bevels without harsh triangular fold artifacts
float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}

// Sculpted cleaved obsidian armor quadrant with crisp chamfered planes
float sdArmorPlate(vec3 p) {
  vec3 q = p - vec3(0.30, 0.38, 0.0);
  float b = sdBox(q, vec3(0.23, 0.32, 0.27)) - 0.024;
  float cutOuter = (p.x * 0.72 + p.y * 0.46 + abs(p.z) * 0.64) - 0.88;
  float cutTop = (p.y * 0.84 + p.x * 0.34 + abs(p.z) * 0.42) - 0.92;
  float shell = smax(b, smax(cutOuter, cutTop, 0.03), 0.03);
  // Concave spherical inner cavity hugging the reactor core
  float cavity = -(length(p) - 0.39);
  return smax(shell, cavity, 0.025);
}

// Returns vec2(dist, matId): 1.0 = obsidian armor, 2.0 = plasma core, 3.0 = gyro-vane, 4.0 = segmented gimbal ring
vec2 mapScene(vec3 p) {
  vec3 q = p;
  q.y -= sin(u_time * 1.05) * 0.03;
  q.xz *= rot(u_time * 0.24 + u_ptr.x * 0.46);
  q.yz *= rot(-0.18 + u_ptr.y * 0.28);

  // 1. Four symmetric cleaved obsidian armor plates
  float split = 0.052 + u_open * 0.23 + u_pulse * 0.045;
  vec3 aq = vec3(abs(q.x), abs(q.y), q.z);
  float zStagger = sign(q.x * q.y) * (0.018 + u_open * 0.085);
  float armor = sdArmorPlate(aq - vec3(split, split * 0.92, zStagger));
  vec2 res = vec2(armor, 1.0);

  // 2. Faceted refractive sapphire-plasma crystal core
  vec3 cp = q;
  cp.xz *= rot(-u_time * 0.78);
  cp.xy *= rot(u_time * 0.36);
  float coreR = 0.34 + u_open * 0.085 + u_pulse * 0.045;
  float octA = sdOctahedron(cp * vec3(1.08, 0.80, 1.08), coreR);
  vec3 cp2 = cp;
  cp2.xz *= rot(0.785398);
  float octB = sdOctahedron(cp2 * vec3(1.12, 0.92, 1.12), coreR * 0.94);
  float core = max(octA, octB) - 0.012;
  if (core < res.x) res = vec2(core, 2.0);

  // 3. Four sculpted beveled 3D obsidian gyro-vanes (thick, crisp, zero sliver artifacts)
  vec3 rp = q;
  rp.xz *= rot(-u_time * 0.32 + 0.38);
  float ang = atan(rp.z, rp.x);
  float sector = 1.5707963;
  float id = floor((ang + sector * 0.5) / sector);
  vec3 sp = rp;
  sp.xz *= rot(-id * sector);
  float orbitR = 1.06 + u_open * 0.14 + u_pulse * 0.04;
  sp.x -= orbitR;
  sp.y -= sin(u_time * 1.25 + id * 1.57) * 0.09;
  sp.xy *= rot(0.36);
  // Chunky beveled fin: box intersected with octahedron (Lipschitz-safe)
  float vane = max(sdBox(sp, vec3(0.055, 0.145, 0.042)) - 0.012, sdOctahedron(sp * vec3(1.3, 0.75, 1.5), 0.16));
  if (vane < res.x) res = vec2(vane, 3.0);

  // 4. Segmented 3D notched mecha gimbal ring (true 3D depth occlusion + angular cutouts)
  vec3 hp = p;
  hp.y -= sin(u_time * 1.05) * 0.03;
  hp.xy *= rot(0.30);
  hp.yz *= rot(1.04 + u_ptr.y * 0.16);
  hp.xz *= rot(u_time * 0.18);
  float ringR = 1.22 + u_open * 0.08;
  float rAng = atan(hp.z, hp.x);
  // 4 symmetric architectural arc segments with clean gaps
  float arcGate = abs(sin(rAng * 2.0)) - 0.18;
  vec2 ringCross = vec2(abs(length(hp.xz) - ringR) - 0.014, abs(hp.y) - 0.007);
  float ringBox = length(max(ringCross, 0.0)) + min(max(ringCross.x, ringCross.y), 0.0);
  float ring = max(ringBox, -arcGate * 0.12);
  if (ring < res.x) res = vec2(ring, 4.0);

  return res;
}

vec3 calcNormal(vec3 p) {
  const vec2 e = vec2(0.0020, -0.0020);
  return normalize(
    e.xyy * mapScene(p + e.xyy).x +
    e.yyx * mapScene(p + e.yyx).x +
    e.yxy * mapScene(p + e.yxy).x +
    e.xxx * mapScene(p + e.xxx).x
  );
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
  float radial = length(uv);
  float edgeMask = smoothstep(0.49, 0.30, radial);

  vec3 ro = vec3(0.0, 0.0, 5.15);
  vec3 rd = normalize(vec3(uv, -2.05));

  vec3 tint = u_tint;
  vec3 cobalt = vec3(0.114, 0.420, 1.0);
  vec3 deepCobalt = vec3(0.035, 0.165, 0.62);
  vec3 cryo = vec3(0.180, 0.890, 1.0);
  vec3 ice = vec3(0.940, 0.978, 1.0);

  float b = dot(ro, rd);
  float c = dot(ro, ro) - 1.72 * 1.72;
  float h = b * b - c;

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float accCoreGlow = 0.0;
  float accArcGlow = 0.0;

  if (h >= 0.0) {
    float tMin = max(0.0, -b - sqrt(h));
    float tMax = -b + sqrt(h);
    float t = tMin;
    float hitMat = 0.0;

    for (int i = 0; i < 40; i++) {
      vec3 pos = ro + rd * t;
      vec2 d = mapScene(pos);
      float coreDist = max(length(pos) - 0.34, 0.0);
      accCoreGlow += 0.008 / (0.028 + coreDist * coreDist * 10.5);
      // Electric cleave arcs bridging the X/Y split channels when cleaved
      if (u_open > 0.12 && length(pos) < 0.78) {
        float jitterX = sin(pos.y * 22.0 + u_time * 14.0) * 0.024;
        float jitterY = cos(pos.x * 22.0 - u_time * 12.0) * 0.024;
        float seamArc = min(abs(pos.x + jitterX), abs(pos.y + jitterY)) + abs(pos.z) * 0.55;
        accArcGlow += (0.0022 * (u_open + u_pulse * 0.8)) / (0.006 + seamArc * seamArc * 38.0);
      }
      if (d.x < 0.0016) {
        hitMat = d.y;
        break;
      }
      t += d.x * 0.85;
      if (t > tMax) break;
    }

    if (hitMat > 0.5) {
      vec3 pos = ro + rd * t;
      vec3 N = calcNormal(pos);
      vec3 V = -rd;
      vec3 R = reflect(rd, N);
      float ndv = clamp(dot(N, V), 0.0, 1.0);
      float fresnel = pow(1.0 - ndv, 4.2);

      vec3 L1 = normalize(vec3(-0.62, 0.74, 0.50));
      vec3 L2 = normalize(vec3(0.78, -0.28, 0.55));
      vec3 H1 = normalize(L1 + V);
      vec3 H2 = normalize(L2 + V);

      if (hitMat < 1.5 || (hitMat > 2.5 && hitMat < 3.5)) {
        // True mirror-black volcanic cut-obsidian glass (zero teal front-face washout!)
        vec3 baseGlass = u_dark > 0.5 ? vec3(0.009, 0.013, 0.022) : vec3(0.018, 0.026, 0.048);
        float diff1 = max(dot(N, L1), 0.0);
        // Knife-edge specular glints along 45-degree chamfers
        float spec1 = pow(max(dot(N, H1), 0.0), 180.0);
        float spec2 = pow(max(dot(N, H2), 0.0), 90.0);
        float clearcoat = smoothstep(0.86, 0.99, dot(R, L1)) * 0.78;

        // Confine cyan/cobalt bounce strictly to concave inner cavity walls facing the core!
        vec3 toCenter = normalize(-pos);
        float facesCore = smoothstep(0.08, 0.65, dot(N, toCenter));
        float innerBounce = facesCore * smoothstep(0.76, 0.30, length(pos)) * (0.75 + u_open * 1.15 + u_pulse * 0.7);

        col = baseGlass * (0.45 + diff1 * 0.55);
        // Subtle dark studio horizon reflection
        col += mix(deepCobalt, cobalt, 0.5) * exp(-abs(R.y - 0.15) * 9.0) * (0.14 + fresnel * 0.55);
        // Razor chamfer speculars
        col += ice * (spec1 * 1.45 + clearcoat * (0.25 + fresnel * 0.75));
        col += mix(cryo, tint, 0.55) * spec2 * 0.55;
        // Electric Fresnel knife-edge rim
        col += mix(cobalt, mix(cryo, ice, 0.55), fresnel) * fresnel * (1.35 + u_open * 0.35);
        // Tightly confined internal cavity plasma bounce
        col += mix(cobalt, cryo, 0.55) * innerBounce * 0.95;
        alpha = 1.0;
      } else if (hitMat < 2.5) {
        // Faceted refractive sapphire-plasma crystal (incandescent core + crisp dark-sapphire facets)
        float facetPattern = sin(pos.x * 24.0 + u_time * 3.2) * cos(pos.y * 24.0 - u_time * 2.6) * sin(pos.z * 24.0);
        float nucleus = pow(ndv, 2.2);
        float rimDisp = pow(1.0 - ndv, 2.4);
        if (u_dark > 0.5) {
          vec3 outerCrystal = mix(deepCobalt, cobalt, 0.55 + facetPattern * 0.25);
          vec3 hotCore = mix(cryo, ice, 0.78) * (1.75 + u_open * 0.65 + u_pulse * 0.9);
          col = mix(outerCrystal, hotCore, clamp(nucleus * 0.85 + 0.15, 0.0, 1.0));
          col += mix(tint, ice, 0.4) * rimDisp * 1.25;
        } else {
          // Light Mode: high-contrast deep faceted sapphire jewel with razor ice-cyan inner fire
          vec3 sapphire = mix(vec3(0.02, 0.12, 0.46), cobalt, 0.5 + facetPattern * 0.3);
          vec3 innerFire = mix(cryo, ice, 0.55) * (1.25 + u_open * 0.45);
          col = mix(sapphire, innerFire, nucleus * 0.72);
          col += ice * pow(max(dot(N, H1), 0.0), 64.0) * 1.3;
        }
        alpha = 1.0;
      } else {
        // Segmented 3D notched mecha gimbal ring (metallic obsidian + emissive cryo-cobalt edge)
        float rimLit = pow(1.0 - ndv, 1.8);
        vec3 ringBase = u_dark > 0.5 ? vec3(0.05, 0.12, 0.24) : vec3(0.04, 0.10, 0.22);
        col = mix(ringBase, mix(cobalt, cryo, 0.65), 0.55 + rimLit * 0.45) * (1.05 + u_open * 0.4);
        alpha = 0.94;
      }
    } else {
      // Volumetric plasma spill + internal electric cleave arcs
      float vGlow = min(accCoreGlow * (0.12 + u_open * 0.14), 0.68) * edgeMask;
      float arc = min(accArcGlow, 0.95) * edgeMask;
      col = mix(cobalt, cryo, 0.55) * vGlow + mix(cryo, ice, 0.65) * arc;
      alpha = clamp((vGlow + arc) * (u_dark > 0.5 ? 0.95 : 0.48), 0.0, 0.95);
    }
  }

  float aura = exp(-radial * radial * 11.0) * edgeMask;
  float shockRing = u_pulse > 0.001
    ? exp(-pow((radial - (1.0 - u_pulse) * 0.44) * 32.0, 2.0)) * u_pulse * edgeMask * 1.25
    : 0.0;

  if (u_dark > 0.5) {
    vec3 bgGlow = mix(cobalt, tint, 0.42) * aura * (0.30 + u_open * 0.24);
    col = col + bgGlow * (1.0 - alpha * 0.85) + mix(cryo, ice, 0.55) * shockRing;
    alpha = clamp(max(alpha, aura * 0.48 + shockRing * 0.88), 0.0, 1.0);
  } else {
    col = col + mix(cobalt, cryo, 0.4) * shockRing;
    alpha = clamp(max(alpha, shockRing * 0.78), 0.0, 1.0);
  }

  // ACES highlight rolloff + premultiplied alpha output
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = clamp(col, 0.0, 1.0);
  fragColor = vec4(col * alpha, alpha);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export const ObsidianCoreWebGL: React.FC<ObsidianCoreWebGLProps> = ({
  isOpen,
  isDark,
  coreTint,
  pulseNonce,
  reducedMotion,
  pointerRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  const stateRef = useRef({
    targetOpen: isOpen ? 1 : 0,
    currOpen: isOpen ? 1 : 0,
    isDark,
    tint: [coreTint[0] / 255, coreTint[1] / 255, coreTint[2] / 255] as [number, number, number],
    pulse: 0,
    lastPulseNonce: pulseNonce,
  });

  useEffect(() => {
    stateRef.current.targetOpen = isOpen ? 1 : 0;
  }, [isOpen]);

  useEffect(() => {
    stateRef.current.isDark = isDark;
  }, [isDark]);

  useEffect(() => {
    stateRef.current.tint = [coreTint[0] / 255, coreTint[1] / 255, coreTint[2] / 255];
  }, [coreTint]);

  useEffect(() => {
    if (pulseNonce !== stateRef.current.lastPulseNonce) {
      stateRef.current.lastPulseNonce = pulseNonce;
      stateRef.current.pulse = 1.0;
    }
  }, [pulseNonce]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;

    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        depth: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      gl = null;
    }

    if (!gl) {
      setFallback(true);
      return;
    }

    const vs = compile(gl, gl.VERTEX_SHADER, VERT_300);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_300);
    if (!vs || !fs) {
      setFallback(true);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      setFallback(true);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      setFallback(true);
      return;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uOpen = gl.getUniformLocation(prog, 'u_open');
    const uDark = gl.getUniformLocation(prog, 'u_dark');
    const uPtr = gl.getUniformLocation(prog, 'u_ptr');
    const uTint = gl.getUniformLocation(prog, 'u_tint');
    const uPulse = gl.getUniformLocation(prog, 'u_pulse');

    let inView = true;
    let disposed = false;
    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let smoothPtrX = 0;
    let smoothPtrY = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round((rect.width || 460) * dpr));
      const h = Math.max(1, Math.round((rect.height || 420) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl!.viewport(0, 0, canvas.width, canvas.height);
    };

    const renderFrame = (now: number) => {
      rafId = 0;
      if (disposed || document.hidden || !inView) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (!reducedMotion) elapsed += dt;

      const st = stateRef.current;
      st.currOpen += (st.targetOpen - st.currOpen) * (reducedMotion ? 1 : Math.min(1, dt * 8.5));
      if (st.pulse > 0.001) {
        st.pulse = Math.max(0, st.pulse - dt * 1.9);
      }

      const tgtX = pointerRef.current.active ? pointerRef.current.x : 0;
      const tgtY = pointerRef.current.active ? pointerRef.current.y : 0;
      smoothPtrX += (tgtX - smoothPtrX) * (reducedMotion ? 1 : Math.min(1, dt * 6));
      smoothPtrY += (tgtY - smoothPtrY) * (reducedMotion ? 1 : Math.min(1, dt * 6));

      gl!.useProgram(prog);
      gl!.bindVertexArray(vao);
      gl!.clearColor(0, 0, 0, 0);
      gl!.clear(gl!.COLOR_BUFFER_BIT);
      gl!.uniform2f(uRes, canvas.width, canvas.height);
      gl!.uniform1f(uTime, reducedMotion ? 0.65 : elapsed);
      gl!.uniform1f(uOpen, st.currOpen);
      gl!.uniform1f(uDark, st.isDark ? 1.0 : 0.0);
      gl!.uniform2f(uPtr, smoothPtrX, smoothPtrY);
      gl!.uniform3f(uTint, st.tint[0], st.tint[1], st.tint[2]);
      gl!.uniform1f(uPulse, st.pulse);
      gl!.drawArrays(gl!.TRIANGLES, 0, 6);

      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      } else if (Math.abs(st.targetOpen - st.currOpen) > 0.01 || st.pulse > 0.01) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const kick = () => {
      if (disposed || document.hidden || !inView || rafId) return;
      lastTs = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };

    resize();
    kick();

    const ro = new ResizeObserver(() => {
      resize();
      kick();
    });
    ro.observe(canvas);

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? true;
        if (inView) kick();
        else if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      },
      { threshold: 0.02 },
    );
    io.observe(canvas);

    const onVis = () => {
      if (!document.hidden && inView) kick();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      gl?.deleteBuffer(buf);
      gl?.deleteVertexArray(vao);
      gl?.deleteProgram(prog);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
    };
  }, [reducedMotion, pointerRef]);

  if (fallback) {
    return (
      <svg
        viewBox="0 0 460 420"
        aria-hidden="true"
        className="pointer-events-none block h-full w-full"
      >
        <defs>
          <radialGradient id="obs-core-fb-glow" cx="50%" cy="50%" r="45%">
            <stop offset="0%" stopColor="#EDF7FF" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#38BDF8" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#1D6BFF" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="230" cy="210" r="128" fill="url(#obs-core-fb-glow)" />
        <polygon
          points="230,68 332,148 310,278 230,352 150,278 128,148"
          fill={isDark ? '#070A12' : '#0F172A'}
          stroke="#38BDF8"
          strokeWidth="1.5"
        />
        <polygon points="230,144 276,210 230,276 184,210" fill="#1D6BFF" fillOpacity="0.92" />
      </svg>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid="monolith-canvas"
      data-webgl-core="true"
      aria-hidden="true"
      className="pointer-events-none block h-full w-full"
    />
  );
};

export default ObsidianCoreWebGL;
