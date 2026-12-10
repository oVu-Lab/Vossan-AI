import React, { useEffect, useRef } from 'react';

export type CockpitFocusChannel =
  | 'overview'
  | 'planner'
  | 'habits'
  | 'focus'
  | 'goals'
  | 'workouts'
  | 'nutrition'
  | 'coach';

export interface CockpitCanvas3DProps {
  /** 'welcome' renders the full-bleed hero 3D orbital stage; 'cockpit' renders the deeper workspace backdrop. */
  mode?: 'welcome' | 'cockpit';
  /** Active semantic channel driving camera yaw/pitch, focal ring vector, and volumetric bloom hue. */
  focusChannel?: CockpitFocusChannel;
  /** Color theme for palette selection (dark aerospace vs light architectural ceramic). */
  theme?: 'dark' | 'light';
  /** When true (reduced-motion, minimal HUD, /breathing), renders one serene static frame with zero rAF loop. */
  staticFrame?: boolean;
  className?: string;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface ChannelPreset {
  yaw: number;
  pitch: number;
  ringTilt: number;
  accentDark: [number, number, number];
  secondaryDark: [number, number, number];
  accentLight: [number, number, number];
  secondaryLight: [number, number, number];
  beaconIdx: number;
}

const CHANNEL_PRESETS: Record<CockpitFocusChannel, ChannelPreset> = {
  overview: {
    yaw: 0.22,
    pitch: -0.14,
    ringTilt: 0.42,
    accentDark: [44, 246, 255],
    secondaryDark: [255, 107, 26],
    accentLight: [20, 86, 198],
    secondaryLight: [234, 88, 12],
    beaconIdx: 0,
  },
  planner: {
    yaw: 0.68,
    pitch: -0.22,
    ringTilt: 0.62,
    accentDark: [56, 189, 248],
    secondaryDark: [255, 107, 26],
    accentLight: [14, 116, 144],
    secondaryLight: [234, 88, 12],
    beaconIdx: 1,
  },
  habits: {
    yaw: -0.52,
    pitch: -0.08,
    ringTilt: 0.28,
    accentDark: [44, 246, 255],
    secondaryDark: [52, 211, 153],
    accentLight: [20, 86, 198],
    secondaryLight: [5, 150, 105],
    beaconIdx: 2,
  },
  focus: {
    yaw: 0.04,
    pitch: -0.32,
    ringTilt: 0.78,
    accentDark: [255, 107, 26],
    secondaryDark: [44, 246, 255],
    accentLight: [234, 88, 12],
    secondaryLight: [20, 86, 198],
    beaconIdx: 3,
  },
  goals: {
    yaw: -0.84,
    pitch: -0.24,
    ringTilt: 0.52,
    accentDark: [163, 255, 18],
    secondaryDark: [44, 246, 255],
    accentLight: [21, 128, 61],
    secondaryLight: [20, 86, 198],
    beaconIdx: 4,
  },
  workouts: {
    yaw: 0.92,
    pitch: -0.1,
    ringTilt: 0.35,
    accentDark: [255, 107, 26],
    secondaryDark: [56, 189, 248],
    accentLight: [234, 88, 12],
    secondaryLight: [20, 86, 198],
    beaconIdx: 1,
  },
  nutrition: {
    yaw: -0.3,
    pitch: -0.18,
    ringTilt: 0.48,
    accentDark: [52, 211, 153],
    secondaryDark: [44, 246, 255],
    accentLight: [5, 150, 105],
    secondaryLight: [20, 86, 198],
    beaconIdx: 2,
  },
  coach: {
    yaw: 0.44,
    pitch: -0.28,
    ringTilt: 0.66,
    accentDark: [99, 179, 255],
    secondaryDark: [44, 246, 255],
    accentLight: [37, 99, 235],
    secondaryLight: [14, 116, 144],
    beaconIdx: 3,
  },
};

/* Golden-ratio icosahedron vertices & edges (pure math, zero external deps) */
const PHI = (1 + Math.sqrt(5)) / 2;
const ICO_RAW: [number, number, number][] = [
  [-1, PHI, 0],
  [1, PHI, 0],
  [-1, -PHI, 0],
  [1, -PHI, 0],
  [0, -1, PHI],
  [0, 1, PHI],
  [0, -1, -PHI],
  [0, 1, -PHI],
  [PHI, 0, -1],
  [PHI, 0, 1],
  [-PHI, 0, -1],
  [-PHI, 0, 1],
];

const ICO_VERTS: Vec3[] = ICO_RAW.map(([x, y, z]) => {
  const len = Math.hypot(x, y, z);
  return { x: x / len, y: y / len, z: z / len };
});

const ICO_EDGES: [number, number][] = (() => {
  const edges: [number, number][] = [];
  for (let i = 0; i < ICO_VERTS.length; i += 1) {
    for (let j = i + 1; j < ICO_VERTS.length; j += 1) {
      const a = ICO_VERTS[i]!;
      const b = ICO_VERTS[j]!;
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (d < 1.15) edges.push([i, j]);
    }
  }
  return edges;
})();

const OCTA_VERTS: Vec3[] = [
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];

const OCTA_EDGES: [number, number][] = [
  [0, 2], [0, 3], [0, 4], [0, 5],
  [1, 2], [1, 3], [1, 4], [1, 5],
  [2, 4], [4, 3], [3, 5], [5, 2],
];

interface OrbitalDust {
  angle: number;
  radius: number;
  y: number;
  speed: number;
  size: number;
  label?: string;
}

const ORBITAL_DUST: OrbitalDust[] = Array.from({ length: 54 }, (_, i) => {
  const frac = (i * 0.61803398875) % 1;
  const angle = i * 2.399963229728653;
  const radius = 1.45 + frac * 3.1;
  const y = (((i * 17) % 23) / 22 - 0.5) * 3.2;
  const labels = ['VEC-01', 'ORB-42', '+14.8°', 'Z-094', 'NAV-07', 'SYS-00'];
  return {
    angle,
    radius,
    y,
    speed: 0.04 + (i % 5) * 0.014,
    size: i % 7 === 0 ? 2.2 : 1.25,
    label: i < labels.length ? labels[i] : undefined,
  };
});

function rotX(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
}

function rotY(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
}

function rotZ(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rgbStr(rgb: [number, number, number], alpha: number): string {
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha.toFixed(3)})`;
}

export const CockpitCanvas3D: React.FC<CockpitCanvas3DProps> = ({
  mode = 'cockpit',
  focusChannel = 'overview',
  theme = 'dark',
  staticFrame = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetChannelRef = useRef<CockpitFocusChannel>(focusChannel);
  const themeRef = useRef<'dark' | 'light'>(theme);
  const modeRef = useRef<'welcome' | 'cockpit'>(mode);
  const staticRef = useRef<boolean>(staticFrame);
  const redrawStaticRef = useRef<(() => void) | null>(null);

  targetChannelRef.current = focusChannel;
  themeRef.current = theme;
  modeRef.current = mode;
  staticRef.current = staticFrame;

  useEffect(() => {
    if (staticFrame) {
      redrawStaticRef.current?.();
    }
  }, [focusChannel, theme, staticFrame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let isHidden = typeof document !== 'undefined' ? document.hidden : false;
    let time = 1.65;
    let lastTs = performance.now();

    const pointerTarget = { x: 0, y: 0 };
    const pointerSmooth = { x: 0, y: 0 };

    const resolveIsDark = (): boolean => {
      if (typeof document !== 'undefined' && document.documentElement) {
        return document.documentElement.classList.contains('dark');
      }
      return themeRef.current === 'dark';
    };

    const initialPreset = CHANNEL_PRESETS[targetChannelRef.current] ?? CHANNEL_PRESETS.overview;
    const initialDark = resolveIsDark();
    const camState = {
      yaw: initialPreset.yaw,
      pitch: initialPreset.pitch,
      ringTilt: initialPreset.ringTilt,
      accent: [...(initialDark ? initialPreset.accentDark : initialPreset.accentLight)] as [
        number,
        number,
        number,
      ],
      secondary: [...(initialDark ? initialPreset.secondaryDark : initialPreset.secondaryLight)] as [
        number,
        number,
        number,
      ],
    };

    const resize = () => {
      const parent = canvas.parentElement;
      const rect = parent ? parent.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
      width = Math.max(1, Math.floor(rect.width || window.innerWidth));
      height = Math.max(1, Math.floor(rect.height || window.innerHeight));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (t: number) => {
      const isDark = resolveIsDark();
      const isWelcome = modeRef.current === 'welcome';
      const preset = CHANNEL_PRESETS[targetChannelRef.current] ?? CHANNEL_PRESETS.overview;

      ctx.clearRect(0, 0, width, height);

      // 1. Deep Atmospheric Spatial Void / Architectural Ceramic Sky
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      if (isDark) {
        bgGrad.addColorStop(0, '#040812');
        bgGrad.addColorStop(0.55, '#060C18');
        bgGrad.addColorStop(1, '#03060D');
      } else {
        bgGrad.addColorStop(0, '#EDF3FB');
        bgGrad.addColorStop(0.55, '#F4F7FC');
        bgGrad.addColorStop(1, '#E5EEF9');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const isNarrow = width < 768;
      // Focal sculpture anchor
      const cx = isWelcome
        ? isNarrow
          ? width * 0.5
          : width * 0.66
        : width * 0.5;
      const cy = isWelcome
        ? isNarrow
          ? height * 0.34
          : height * 0.48
        : height * 0.47;

      const scaleBase = Math.min(width, height) * (isWelcome ? (isNarrow ? 0.31 : 0.37) : 0.34);
      const fov = scaleBase * 3.1;
      const camDist = 4.25;

      // Subtle camera parallax + channel angle
      const camYaw = camState.yaw + pointerSmooth.x * (isWelcome ? 0.32 : 0.2);
      const camPitch = camState.pitch + pointerSmooth.y * (isWelcome ? 0.22 : 0.14);

      const project = (v: Vec3, offsetX = cx, offsetY = cy): { x: number; y: number; z: number; s: number } => {
        const p1 = rotY(v, camYaw);
        const p2 = rotX(p1, camPitch);
        const zDepth = p2.z + camDist;
        const safeZ = Math.max(0.4, zDepth);
        const s = fov / safeZ;
        return {
          x: offsetX + p2.x * s,
          y: offsetY + p2.y * s,
          z: p2.z,
          s,
        };
      };

      // 2. Volumetric Radial Light Bloom (Primary Cyan/Cobalt + Rim Signal Amber)
      const bloomIntensity = isWelcome ? (isDark ? 0.22 : 0.14) : isDark ? 0.15 : 0.09;
      const primaryBloom = ctx.createRadialGradient(
        cx - pointerSmooth.x * 28,
        cy - pointerSmooth.y * 20,
        scaleBase * 0.08,
        cx,
        cy,
        scaleBase * 2.35,
      );
      primaryBloom.addColorStop(0, rgbStr(camState.accent, bloomIntensity));
      primaryBloom.addColorStop(0.45, rgbStr(camState.accent, bloomIntensity * 0.32));
      primaryBloom.addColorStop(1, rgbStr(camState.accent, 0));
      ctx.fillStyle = primaryBloom;
      ctx.fillRect(0, 0, width, height);

      const rimX = isWelcome ? width * 0.18 : width * 0.84;
      const rimY = isWelcome ? height * 0.22 : height * 0.2;
      const rimBloom = ctx.createRadialGradient(rimX, rimY, 10, rimX, rimY, Math.max(width, height) * 0.65);
      rimBloom.addColorStop(0, rgbStr(camState.secondary, isDark ? (isWelcome ? 0.11 : 0.08) : 0.065));
      rimBloom.addColorStop(1, rgbStr(camState.secondary, 0));
      ctx.fillStyle = rimBloom;
      ctx.fillRect(0, 0, width, height);

      // 3. Receding 3D Perspective Orbital Hangar Deck (Floor + Upper Horizon Rails)
      const deckAlpha = isWelcome ? (isDark ? 0.31 : 0.25) : isDark ? 0.23 : 0.18;
      const floorY = 1.72;
      const horizonCenterX = width * 0.5 + pointerSmooth.x * 24;
      const horizonCenterY = height * (isWelcome ? 0.54 : 0.52) + pointerSmooth.y * 14;

      ctx.lineWidth = 1;
      // Longitudinal perspective rails receding into Z
      for (let i = -5; i <= 5; i += 1) {
        const xWorld = i * 0.82;
        const pNear = project({ x: xWorld, y: floorY, z: -2.1 }, horizonCenterX, horizonCenterY);
        const pFar = project({ x: xWorld, y: floorY, z: 7.5 }, horizonCenterX, horizonCenterY);
        const edgeFade = 1 - Math.abs(i) / 6.2;
        const railGrad = ctx.createLinearGradient(pNear.x, pNear.y, pFar.x, pFar.y);
        railGrad.addColorStop(0, rgbStr(camState.accent, deckAlpha * edgeFade * 0.95));
        railGrad.addColorStop(0.65, rgbStr(camState.accent, deckAlpha * edgeFade * 0.35));
        railGrad.addColorStop(1, rgbStr(camState.accent, 0));
        ctx.strokeStyle = railGrad;
        ctx.beginPath();
        ctx.moveTo(pNear.x, pNear.y);
        ctx.lineTo(pFar.x, pFar.y);
        ctx.stroke();
      }

      // Transverse depth arcs / crossbars drifting smoothly along Z
      const zScroll = (t * 0.35) % 1;
      for (let k = 0; k < 9; k += 1) {
        const zWorld = -1.6 + (k + (staticRef.current ? 0 : zScroll)) * 0.95;
        const depthFade = Math.max(0, 1 - (zWorld + 1.6) / 8.8);
        const pL = project({ x: -4.1, y: floorY, z: zWorld }, horizonCenterX, horizonCenterY);
        const pR = project({ x: 4.1, y: floorY, z: zWorld }, horizonCenterX, horizonCenterY);
        ctx.strokeStyle = rgbStr(camState.accent, deckAlpha * depthFade * 0.72);
        ctx.beginPath();
        ctx.moveTo(pL.x, pL.y);
        ctx.lineTo(pR.x, pR.y);
        ctx.stroke();
      }

      // Luminous 3D vanishing-horizon seam anchoring the receding bay floor
      const horizonY = project({ x: 0, y: floorY, z: 7.5 }, horizonCenterX, horizonCenterY).y;
      const horizonGrad = ctx.createLinearGradient(width * 0.08, horizonY, width * 0.92, horizonY);
      horizonGrad.addColorStop(0, rgbStr(camState.accent, 0));
      horizonGrad.addColorStop(0.5, rgbStr(camState.accent, deckAlpha * 0.95));
      horizonGrad.addColorStop(1, rgbStr(camState.accent, 0));
      ctx.strokeStyle = horizonGrad;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(width * 0.08, horizonY);
      ctx.lineTo(width * 0.92, horizonY);
      ctx.stroke();

      // Subtle upper canopy horizon arc
      const canopyY = -1.88;
      for (let i = -3; i <= 3; i += 2) {
        const xWorld = i * 1.15;
        const pNear = project({ x: xWorld, y: canopyY, z: -1.6 }, horizonCenterX, horizonCenterY);
        const pFar = project({ x: xWorld, y: canopyY, z: 6.5 }, horizonCenterX, horizonCenterY);
        const grad = ctx.createLinearGradient(pNear.x, pNear.y, pFar.x, pFar.y);
        grad.addColorStop(0, rgbStr(camState.accent, deckAlpha * 0.45));
        grad.addColorStop(1, rgbStr(camState.accent, 0));
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(pNear.x, pNear.y);
        ctx.lineTo(pFar.x, pFar.y);
        ctx.stroke();
      }

      // 4. Multi-Axis 3D Concentric Gimbal Rings
      const ringConfigs = [
        { radius: 1.56, tiltX: 1.08 + camState.ringTilt * 0.35, tiltZ: 0.24, speed: 0.18, segments: 96, dashed: false, secondary: false, ticks: true },
        { radius: 1.24, tiltX: 0.48 - camState.ringTilt * 0.25, tiltZ: -0.58, speed: -0.26, segments: 72, dashed: true, secondary: true, ticks: false },
        { radius: 1.92, tiltX: 1.38, tiltZ: 0.12, speed: 0.09, segments: 84, dashed: true, secondary: false, ticks: true },
      ];

      const ringOpacityScale = isWelcome ? (isDark ? 0.62 : 0.48) : isDark ? 0.34 : 0.25;

      ringConfigs.forEach((ring, ringIdx) => {
        const spin = t * ring.speed;
        const pts: { x: number; y: number; z: number }[] = [];
        for (let i = 0; i <= ring.segments; i += 1) {
          const theta = (i / ring.segments) * Math.PI * 2 + spin;
          let v: Vec3 = { x: Math.cos(theta) * ring.radius, y: 0, z: Math.sin(theta) * ring.radius };
          v = rotX(v, ring.tiltX);
          v = rotZ(v, ring.tiltZ);
          pts.push(project(v));
        }

        const baseColor = ring.secondary ? camState.secondary : camState.accent;
        for (let i = 0; i < ring.segments; i += 1) {
          if (ring.dashed && i % 4 === 0) continue;
          const a = pts[i]!;
          const b = pts[i + 1]!;
          const avgZ = (a.z + b.z) * 0.5;
          const depthFactor = Math.max(0.18, Math.min(1, 0.65 - avgZ * 0.22));
          ctx.strokeStyle = rgbStr(baseColor, ringOpacityScale * depthFactor);
          ctx.lineWidth = ringIdx === 0 ? 1.35 : 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }

        // Precision degree ticks on primary outer rings
        if (ring.ticks) {
          const tickCount = ringIdx === 0 ? 24 : 16;
          for (let k = 0; k < tickCount; k += 1) {
            const theta = (k / tickCount) * Math.PI * 2 + spin;
            const innerR = ring.radius - (k % 4 === 0 ? 0.11 : 0.055);
            let v1: Vec3 = { x: Math.cos(theta) * innerR, y: 0, z: Math.sin(theta) * innerR };
            let v2: Vec3 = { x: Math.cos(theta) * ring.radius, y: 0, z: Math.sin(theta) * ring.radius };
            v1 = rotZ(rotX(v1, ring.tiltX), ring.tiltZ);
            v2 = rotZ(rotX(v2, ring.tiltX), ring.tiltZ);
            const p1 = project(v1);
            const p2 = project(v2);
            const df = Math.max(0.16, Math.min(1, 0.62 - p1.z * 0.22));
            ctx.strokeStyle = rgbStr(baseColor, ringOpacityScale * df * 0.9);
            ctx.lineWidth = k % 4 === 0 ? 1.4 : 0.9;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }
      });

      // 5. Geodesic 3D Icosahedron + Inner Inverted Octahedron Core
      const coreScale = isWelcome ? 0.78 : 0.72;
      const coreRotY = t * 0.24;
      const coreRotX = t * 0.13 + 0.35;
      const coreAlpha = isWelcome ? (isDark ? 0.72 : 0.52) : isDark ? 0.34 : 0.26;

      const projIco = ICO_VERTS.map((v) => {
        const scaled = { x: v.x * coreScale, y: v.y * coreScale, z: v.z * coreScale };
        return project(rotX(rotY(scaled, coreRotY), coreRotX));
      });

      // Depth-sorted edges so foreground edges glow cleanly over rear edges
      const sortedIcoEdges = ICO_EDGES.map(([i, j]) => ({
        a: projIco[i]!,
        b: projIco[j]!,
        z: (projIco[i]!.z + projIco[j]!.z) * 0.5,
      })).sort((e1, e2) => e2.z - e1.z);

      for (const edge of sortedIcoEdges) {
        const frontness = Math.max(0.18, Math.min(1, 0.68 - edge.z * 0.42));
        ctx.strokeStyle = rgbStr(camState.accent, coreAlpha * frontness);
        ctx.lineWidth = frontness > 0.65 ? 1.45 : 0.9;
        ctx.beginPath();
        ctx.moveTo(edge.a.x, edge.a.y);
        ctx.lineTo(edge.b.x, edge.b.y);
        ctx.stroke();
      }

      // Vertex nodes on front hemisphere of geodesic core
      for (const p of projIco) {
        if (p.z < 0.25) {
          const glow = Math.max(0.2, 0.85 - p.z * 0.6);
          ctx.fillStyle = rgbStr(camState.accent, coreAlpha * glow);
          ctx.beginPath();
          ctx.arc(p.x, p.y, isWelcome ? 2.2 : 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Inner counter-rotating octahedron energy crystal
      const innerScale = coreScale * 0.48;
      const projOcta = OCTA_VERTS.map((v) => {
        const scaled = { x: v.x * innerScale, y: v.y * innerScale, z: v.z * innerScale };
        return project(rotZ(rotY(scaled, -coreRotY * 1.45), coreRotX * 0.9));
      });

      for (const [i, j] of OCTA_EDGES) {
        const a = projOcta[i]!;
        const b = projOcta[j]!;
        ctx.strokeStyle = rgbStr(camState.secondary, coreAlpha * 0.88);
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Central core energy singularity
      const coreCenter = project({ x: 0, y: 0, z: 0 });
      const coreGlow = ctx.createRadialGradient(
        coreCenter.x,
        coreCenter.y,
        1,
        coreCenter.x,
        coreCenter.y,
        scaleBase * 0.34,
      );
      coreGlow.addColorStop(0, rgbStr(camState.accent, isWelcome ? (isDark ? 0.55 : 0.32) : 0.22));
      coreGlow.addColorStop(0.45, rgbStr(camState.secondary, isWelcome ? (isDark ? 0.2 : 0.12) : 0.08));
      coreGlow.addColorStop(1, rgbStr(camState.accent, 0));
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(coreCenter.x, coreCenter.y, scaleBase * 0.34, 0, Math.PI * 2);
      ctx.fill();

      // 6. Active Channel 3D Lock-On Reticle Beacon (on primary orbital ring)
      const beaconAngle = (preset.beaconIdx / 5) * Math.PI * 2 + t * 0.18;
      let beaconVec: Vec3 = { x: Math.cos(beaconAngle) * 1.56, y: 0, z: Math.sin(beaconAngle) * 1.56 };
      beaconVec = rotZ(rotX(beaconVec, 1.08 + camState.ringTilt * 0.35), 0.24);
      const bp = project(beaconVec);
      const beaconAlpha = isWelcome ? (isDark ? 0.9 : 0.78) : isDark ? 0.5 : 0.4;

      ctx.strokeStyle = rgbStr(camState.secondary, beaconAlpha);
      ctx.lineWidth = 1.4;
      const rLock = isWelcome ? 11 : 7;
      ctx.beginPath();
      ctx.moveTo(bp.x, bp.y - rLock);
      ctx.lineTo(bp.x + rLock, bp.y);
      ctx.lineTo(bp.x, bp.y + rLock);
      ctx.lineTo(bp.x - rLock, bp.y);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = rgbStr(camState.secondary, beaconAlpha);
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // 7. Depth-Sorted 3D Floating Telemetry Coordinates & Orbital Dust
      const dustAlphaBase = isWelcome ? (isDark ? 0.55 : 0.38) : isDark ? 0.32 : 0.22;
      ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
      for (const d of ORBITAL_DUST) {
        const theta = d.angle + t * d.speed;
        const p = project({
          x: Math.cos(theta) * d.radius,
          y: d.y,
          z: Math.sin(theta) * d.radius,
        });
        if (p.x < -30 || p.x > width + 30 || p.y < -30 || p.y > height + 30) continue;
        const depthFade = Math.max(0.12, Math.min(1, 0.72 - p.z * 0.18));
        ctx.fillStyle = rgbStr(camState.accent, dustAlphaBase * depthFade);
        ctx.fillRect(p.x - d.size * 0.5, p.y - d.size * 0.5, d.size, d.size);

        const inSafeLabelZone =
          p.y > height * 0.19 &&
          p.y < height * 0.80 &&
          p.x > width * 0.48 &&
          p.x < width - 78 &&
          !(p.y < height * 0.28 && p.x > width * 0.66);
        if (d.label && isWelcome && !isNarrow && depthFade > 0.45 && inSafeLabelZone) {
          ctx.fillStyle = rgbStr(camState.accent, dustAlphaBase * depthFade * 0.75);
          ctx.fillText(d.label, p.x + 6, p.y + 3);
        }
      }
    };

    const tick = (now: number) => {
      if (isHidden || staticRef.current) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      time += dt;

      // Smooth spring interpolation for pointer parallax & channel camera lock
      const smooth = 1 - Math.exp(-dt * 4.5);
      pointerSmooth.x = lerp(pointerSmooth.x, pointerTarget.x, smooth);
      pointerSmooth.y = lerp(pointerSmooth.y, pointerTarget.y, smooth);

      const preset = CHANNEL_PRESETS[targetChannelRef.current] ?? CHANNEL_PRESETS.overview;
      const liveDark = resolveIsDark();
      const targetAccent = liveDark ? preset.accentDark : preset.accentLight;
      const targetSecondary = liveDark ? preset.secondaryDark : preset.secondaryLight;

      camState.yaw = lerp(camState.yaw, preset.yaw, smooth);
      camState.pitch = lerp(camState.pitch, preset.pitch, smooth);
      camState.ringTilt = lerp(camState.ringTilt, preset.ringTilt, smooth);
      for (let i = 0; i < 3; i += 1) {
        camState.accent[i] = lerp(camState.accent[i]!, targetAccent[i]!, smooth);
        camState.secondary[i] = lerp(camState.secondary[i]!, targetSecondary[i]!, smooth);
      }

      drawFrame(time);
      rafId = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (staticRef.current || e.pointerType === 'touch') return;
      pointerTarget.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerTarget.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };

    const onVisibilityChange = () => {
      isHidden = document.hidden;
      if (!isHidden && !staticRef.current && rafId === 0) {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      } else if (isHidden && rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onCustomFocus = (e: Event) => {
      const detail = (e as CustomEvent<{ channel?: CockpitFocusChannel }>).detail;
      if (detail?.channel && CHANNEL_PRESETS[detail.channel]) {
        targetChannelRef.current = detail.channel;
        if (staticRef.current) {
          drawFrame(time);
        }
      }
    };

    redrawStaticRef.current = () => {
      const p = CHANNEL_PRESETS[targetChannelRef.current] ?? CHANNEL_PRESETS.overview;
      camState.yaw = p.yaw;
      camState.pitch = p.pitch;
      camState.ringTilt = p.ringTilt;
      const liveDark = resolveIsDark();
      camState.accent = [...(liveDark ? p.accentDark : p.accentLight)] as [number, number, number];
      camState.secondary = [...(liveDark ? p.secondaryDark : p.secondaryLight)] as [number, number, number];
      drawFrame(time);
    };

    resize();
    drawFrame(time);

    if (!staticRef.current && !isHidden) {
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(tick);
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      resize();
      if (staticRef.current) drawFrame(time);
    }) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    const mo =
      typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement
        ? new MutationObserver(() => {
            const liveDark = resolveIsDark();
            const p = CHANNEL_PRESETS[targetChannelRef.current] ?? CHANNEL_PRESETS.overview;
            camState.accent = [...(liveDark ? p.accentDark : p.accentLight)] as [number, number, number];
            camState.secondary = [...(liveDark ? p.secondaryDark : p.secondaryLight)] as [number, number, number];
            if (staticRef.current) drawFrame(time);
          })
        : null;
    if (mo && document.documentElement) {
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('vossan:cockpit-focus', onCustomFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('vossan:cockpit-focus', onCustomFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [staticFrame, mode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="cockpit-canvas-3d"
      data-canvas-mode={staticFrame ? 'static' : 'animated'}
      data-focus-channel={focusChannel}
      className={`pointer-events-none block select-none ${className}`}
    />
  );
};

export function emitCockpitFocus(channel: CockpitFocusChannel): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('vossan:cockpit-focus', { detail: { channel } }));
}

export default CockpitCanvas3D;
