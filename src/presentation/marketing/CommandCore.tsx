import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';

export type VaultChannelId = 'habits' | 'focus' | 'level';

interface VaultChannel {
  id: VaultChannelId;
  label: string;
  value: string;
  primary: string;
  subtitle: string;
  detail: string;
  accent: string;
  accentLight: string;
  pct: number;
}

const CHANNELS: readonly VaultChannel[] = [
  {
    id: 'habits',
    label: 'HABITS',
    value: '87%',
    primary: '87%',
    subtitle: '21-day streak',
    detail: '5 of 5 daily anchors on track',
    accent: '#2EE6FF',
    accentLight: '#0F52E8',
    pct: 87,
  },
  {
    id: 'focus',
    label: 'FOCUS',
    value: '2h 14m',
    primary: '2h 14m',
    subtitle: '4 deep sessions',
    detail: 'Zero distractions · Local vault',
    accent: '#00E599',
    accentLight: '#047857',
    pct: 76,
  },
  {
    id: 'level',
    label: 'LEVEL',
    value: 'LV 12',
    primary: 'LV 12',
    subtitle: 'Wayfinder · 68%',
    detail: '+320 XP earned this week',
    accent: '#1D6BFF',
    accentLight: '#0F52E8',
    pct: 68,
  },
];

// Parametric vertical interlocking center seam: strictly orthogonal + exact 45° segments (|dx| === |dy|)
const SEAM_WAYPOINTS: readonly [number, number][] = [
  [180, 16],
  [180, 52],
  [194, 66],  // dx=+14, dy=+14
  [194, 112],
  [166, 140], // dx=-28, dy=+28
  [166, 172],
  [194, 200], // dx=+28, dy=+28
  [194, 246],
  [180, 260], // dx=-14, dy=+14
  [180, 296],
];

const SEAM_GAP = 2;
const HALF_GAP = SEAM_GAP / 2;

// Mathematically derive BOTH interlocking armor doors from the single parametric seam
const LEFT_DOOR_POINTS = [
  [28, 16],
  ...SEAM_WAYPOINTS.map(([x, y]) => [x - HALF_GAP, y] as const),
  [16, 296],
  [16, 28],
]
  .map(([x, y]) => `${x},${y}`)
  .join(' ');

const RIGHT_DOOR_POINTS = [
  ...SEAM_WAYPOINTS.map(([x, y]) => [x + HALF_GAP, y] as const),
  [332, 296],
  [344, 284],
  [344, 16],
]
  .map(([x, y]) => `${x},${y}`)
  .join(' ');

const SEAM_POLYLINE_POINTS = SEAM_WAYPOINTS.map(([x, y]) => `${x},${y}`).join(' ');

// Calibrated vertical vernier graduations along left & right vault edges
const VERNIER_TICKS = Array.from({ length: 19 }, (_, idx) => {
  const y = 32 + idx * 14;
  const major = idx % 3 === 0;
  return { y, major };
});

// 3D perspective-projected tilted gyroscopic ring helper
function project3DPoint(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  cx: number,
  cy: number,
  fov: number,
): { x: number; y: number; scale: number; z: number } {
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = x * cz - y * sz;
  const y1 = x * sz + y * cz;
  const z1 = z;
  const cxr = Math.cos(rx);
  const sxr = Math.sin(rx);
  const y2 = y1 * cxr - z1 * sxr;
  const z2 = y1 * sxr + z1 * cxr;
  const cyr = Math.cos(ry);
  const syr = Math.sin(ry);
  const x3 = x1 * cyr + z2 * syr;
  const z3 = -x1 * syr + z2 * cyr;

  const scale = fov / Math.max(80, fov + z3);
  return { x: cx + x3 * scale, y: cy + y2 * scale, scale, z: z3 };
}

function drawGyroCanvasFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  isDark: boolean,
  accentHex: string,
  progressPct: number,
) {
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);
  const fov = minDim * 1.9;

  ctx.save();
  ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

  // Full continuous 3D perspective-projected tilted rotating sapphire & cryo-blue gyroscopic rings
  const rings = [
    {
      radius: minDim * 0.43,
      rx: 0.92 + Math.sin(timeSec * 0.7) * 0.14,
      ry: timeSec * 0.85,
      rz: 0.25,
      color: isDark ? '#1D6BFF' : '#0F52E8',
      width: 2.0,
      alpha: isDark ? 0.84 : 0.68,
    },
    {
      radius: minDim * 0.38,
      rx: -0.78 + Math.cos(timeSec * 0.6) * 0.12,
      ry: -timeSec * 1.15,
      rz: -0.42,
      color: accentHex,
      width: 1.75,
      alpha: isDark ? 0.92 : 0.78,
    },
    {
      radius: minDim * 0.47,
      rx: 1.18,
      ry: timeSec * 0.42 + 1.1,
      rz: 0.65,
      color: isDark ? '#7CE8FF' : '#0284C7',
      width: 1.2,
      alpha: isDark ? 0.54 : 0.48,
    },
  ];

  const segments = 72;
  for (const ring of rings) {
    ctx.beginPath();
    for (let i = 0; i <= segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      const pt = project3DPoint(
        Math.cos(a) * ring.radius,
        Math.sin(a) * ring.radius,
        0,
        ring.rx,
        ring.ry,
        ring.rz,
        cx,
        cy,
        fov,
      );
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = ring.alpha;
    ctx.lineWidth = ring.width;
    ctx.stroke();
  }

  // Cobalt plasma arcs snapping between outer left & right chamber emitters (strictly peripheral)
  const emitterYPositions = [h * 0.22, h * 0.78];
  for (let eIdx = 0; eIdx < emitterYPositions.length; eIdx += 1) {
    const ey = emitterYPositions[eIdx];
    const xStart = w * 0.10;
    const xEnd = w * 0.90;
    const steps = 14;
    ctx.beginPath();
    for (let s = 0; s <= steps; s += 1) {
      const frac = s / steps;
      const px = xStart + (xEnd - xStart) * frac;
      const jitter =
        s === 0 || s === steps
          ? 0
          : Math.sin(timeSec * 14 + s * 2.3 + eIdx * 5) * 6.5 * Math.sin(frac * Math.PI);
      const py = ey + jitter;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = isDark ? '#2EE6FF' : '#0F52E8';
    ctx.globalAlpha = isDark ? 0.42 : 0.34;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = isDark ? '#EDF9FF' : '#0F52E8';
    ctx.globalAlpha = 0.85;
    ctx.fillRect(xStart - 2.5, ey - 2.5, 5, 5);
    ctx.fillRect(xEnd - 2.5, ey - 2.5, 5, 5);
  }

  // Clean peripheral telemetry bars strictly outside the central readout zone
  const barCount = 12;
  const activeBars = Math.round((progressPct / 100) * barCount);
  const barW = 4;
  const barGap = 4;
  const leftBarX = 18;
  const rightBarX = w - 22;
  const startY = cy - (barCount * (barW + barGap)) / 2;

  for (let i = 0; i < barCount; i += 1) {
    const by = startY + i * (barW + barGap);
    const lit = barCount - 1 - i < activeBars;
    const pulse = lit ? 0.78 + 0.22 * Math.sin(timeSec * 3.5 + i * 0.5) : 0.2;
    ctx.fillStyle = lit ? accentHex : isDark ? '#1D355C' : '#94A3B8';
    ctx.globalAlpha = pulse;
    ctx.fillRect(leftBarX, by, 8, barW);
    ctx.fillRect(rightBarX - 4, by, 8, barW);
  }

  // Soft radial destination-out depth vignette around central readout (zero harsh rectangular ring-chop)
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = 1;
  const maskR = minDim * 0.35;
  const radialMask = ctx.createRadialGradient(cx, cy, minDim * 0.16, cx, cy, maskR);
  radialMask.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
  radialMask.addColorStop(0.62, 'rgba(0, 0, 0, 0.68)');
  radialMask.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = radialMask;
  ctx.beginPath();
  ctx.arc(cx, cy, maskR, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const chassisRef = useRef<HTMLDivElement>(null);
  const gyroCanvasRef = useRef<HTMLCanvasElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const [activeId, setActiveId] = useState<VaultChannelId>('habits');
  const activeChannel = CHANNELS.find((c) => c.id === activeId) ?? CHANNELS[0];

  // Track dark/light theme for switch indicator LEDs
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => setIsDark(document.documentElement.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Desktop fine-pointer 2.5D tilt (±4deg) & pointer-tracked rim specular (--mx/--my), zero React setState
  useEffect(() => {
    const el = chassisRef.current;
    if (!el || reducedMotion || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    let rafId = 0;
    let clientX = 0;
    let clientY = 0;

    const update = () => {
      rafId = 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      const my = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
      el.style.setProperty('--mx', `${mx.toFixed(1)}%`);
      el.style.setProperty('--my', `${my.toFixed(1)}%`);

      if (window.innerWidth >= 1024) {
        const nx = Math.max(-1, Math.min(1, (mx - 50) / 50));
        const ny = Math.max(-1, Math.min(1, (my - 50) / 50));
        el.style.setProperty('--tilt-y', `${(nx * 4).toFixed(2)}deg`);
        el.style.setProperty('--tilt-x', `${(-ny * 4).toFixed(2)}deg`);
      }
    };

    const onMove = (e: PointerEvent) => {
      clientX = e.clientX;
      clientY = e.clientY;
      if (!rafId) rafId = requestAnimationFrame(update);
    };

    const onLeave = () => {
      el.style.setProperty('--tilt-x', '0deg');
      el.style.setProperty('--tilt-y', '0deg');
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  // Layer 1 Live Optical <canvas>: renders when vault is open, sleeps strictly at 0fps when closed or settled
  useEffect(() => {
    const canvas = gyroCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!isOpen) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width || 360));
    const cssH = Math.max(200, Math.round(rect.height || 296));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    let rafId = 0;
    const startTime = performance.now();
    const ACTIVE_WINDOW_MS = 4200;

    const renderFrame = (now: number) => {
      rafId = 0;
      const darkNow = document.documentElement.classList.contains('dark');
      const accentHex = darkNow ? activeChannel.accent : activeChannel.accentLight;
      const elapsed = now - startTime;
      const tSec = reducedMotion ? 1.15 : elapsed / 1000;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawGyroCanvasFrame(ctx, cssW, cssH, tSec, darkNow, accentHex, activeChannel.pct);
      ctx.restore();

      if (!reducedMotion && elapsed < ACTIVE_WINDOW_MS && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());

    const observer = new MutationObserver(() => {
      if (!rafId) renderFrame(performance.now());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isOpen, activeChannel, reducedMotion]);

  const fireVaultVfx = useCallback((el: HTMLElement | null, tier: 'routine' | 'ceremony', color: string) => {
    const rect = el?.getBoundingClientRect() ?? chassisRef.current?.getBoundingClientRect();
    if (!rect) return;
    window.dispatchEvent(new CustomEvent('vossan:mecha-vfx', { detail: { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5, color, tier } }));
  }, []);

  const handleVaultToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    playInterfaceSound(nextOpen ? 'burst' : 'toggle');
    fireVaultVfx(e.currentTarget, nextOpen ? 'ceremony' : 'routine', isDark ? '#2EE6FF' : '#0F52E8');
  };

  const handleSelectChannel = (ch: VaultChannel, e: React.MouseEvent<HTMLButtonElement>) => {
    const wasClosed = !isOpen;
    setActiveId(ch.id);
    setIsOpen(true);
    playInterfaceSound(wasClosed ? 'burst' : 'confirm');
    fireVaultVfx(e.currentTarget, wasClosed ? 'ceremony' : 'routine', isDark ? ch.accent : ch.accentLight);
  };

  return (
    <div
      className={`obs-stack-group relative mx-auto w-full max-w-[440px] flex flex-col ${poweredOn ? 'opacity-100' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      style={{ perspective: 960 }}
    >
      {/* L2 Sealed Asymmetric 2-Corner Chamfer Obsidian Armor Vault Chassis */}
      <div
        ref={chassisRef}
        data-testid="armor-vault-chassis"
        data-vault-open={isOpen ? 'true' : 'false'}
        className="obs-chamfer obs-pointer-reactive obs-vault-tilt relative w-full"
      >
        <div className="obs-chamfer-face obs-panel-pad flex flex-col">
          {/* Top Machined Status Header */}
          <div className="obs-stack-tight flex items-center justify-between">
            <div className="obs-stack-tight flex items-center">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: isOpen ? (isDark ? '#2EE6FF' : '#0284C7') : isDark ? '#1D6BFF' : '#0F52E8',
                  boxShadow: isOpen
                    ? `0 0 10px ${isDark ? '#2EE6FF' : '#0284C7'}`
                    : `0 0 8px ${isDark ? '#1D6BFF' : '#0F52E8'}`,
                }}
              />
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink)]">
                {isOpen ? 'VAULT UNLOCKED' : 'ARMOR VAULT'}
              </span>
            </div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--obs-accent)]">
              {isOpen ? activeChannel.label : 'STANDBY'}
            </span>
          </div>

          {/* Interactive Interlocking Armor Aperture (L1 Sunken Chamber + Layer 1 Canvas + Parametric SVG Doors) */}
          <button
            type="button"
            data-testid="armor-vault-trigger"
            aria-expanded={isOpen}
            aria-label={isOpen ? 'Seal armor vault doors' : 'Unlock interlocking armor vault doors'}
            onClick={handleVaultToggle}
            className="obs-well relative block w-full aspect-[360/312] overflow-hidden text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--obs-cryo)]"
          >
            {/* Glowing Electric-Cobalt + Signal-Amber Hydraulic Lock Rails (revealed behind sliding doors) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-2 flex items-center justify-between px-4 transition-opacity duration-300"
              style={{
                opacity: isOpen ? 1 : 0.25,
                background:
                  'linear-gradient(90deg, #1D6BFF 0%, #2EE6FF 44%, #FF5A1F 50%, #2EE6FF 56%, #1D6BFF 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-2 flex items-center justify-between px-4 transition-opacity duration-300"
              style={{
                opacity: isOpen ? 1 : 0.25,
                background:
                  'linear-gradient(90deg, #1D6BFF 0%, #2EE6FF 44%, #FF5A1F 50%, #2EE6FF 56%, #1D6BFF 100%)',
              }}
            />

            {/* Layer 1: Live 3D-Gyro & Plasma Optical Canvas (soft radial depth vignette, zero rectangular chop) */}
            <canvas
              ref={gyroCanvasRef}
              aria-hidden="true"
              data-testid="armor-vault-gyro-canvas"
              className={`pointer-events-none absolute inset-0 z-10 h-full w-full transition-opacity duration-300 ${
                isOpen ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* Layer 2: Unobstructed Borderless Floating Telemetry Readout */}
            <div
              data-testid="armor-vault-readout"
              className={`pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-8 text-center transition-all duration-300 ${
                isOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
              }`}
            >
              <div className="obs-readout-floating px-4 py-3">
                <span className="block font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
                  {activeChannel.label}
                </span>
                <span className="mt-1 block font-display text-3xl sm:text-4xl font-extrabold tabular-nums tracking-tight text-[var(--obs-ink)] leading-none">
                  {activeChannel.primary}
                </span>
                <span className="mt-1 block font-mono text-[11px] font-semibold text-[var(--obs-ink-secondary)]">
                  {activeChannel.subtitle}
                </span>
                <span className="mt-1 block font-mono text-[10px] text-[var(--obs-ink-muted)]">
                  {activeChannel.detail}
                </span>
              </div>
            </div>

            {/* Layer 3: Parametric Stepped-Tooth Interlocking SVG Armor Doors + Calibrated Vernier Frame */}
            <svg
              viewBox="0 0 360 312"
              className="pointer-events-none absolute inset-0 z-30 h-full w-full"
              role="img"
              aria-label="Interlocking obsidian-sapphire armor vault doors"
            >
              <defs>
                <linearGradient id="obsDoorLeftGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--obs-door-hi)" />
                  <stop offset="48%" stopColor="var(--obs-door-mid)" />
                  <stop offset="100%" stopColor="var(--obs-door-lo)" />
                </linearGradient>
                <linearGradient id="obsDoorRightGrad" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="var(--obs-door-hi)" />
                  <stop offset="46%" stopColor="var(--obs-door-mid)" />
                  <stop offset="100%" stopColor="var(--obs-door-lo)" />
                </linearGradient>
                <linearGradient id="obsCatchlight" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--obs-rim-ice)" stopOpacity="0.95" />
                  <stop offset="45%" stopColor="var(--obs-cobalt)" stopOpacity="0.72" />
                  <stop offset="100%" stopColor="var(--obs-cobalt)" stopOpacity="0.18" />
                </linearGradient>
                <linearGradient id="obsSeamGlow" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="var(--obs-cobalt)" stopOpacity="0.4" />
                  <stop offset="30%" stopColor="var(--obs-cryo)" stopOpacity="1" />
                  <stop offset="50%" stopColor="#EDF9FF" stopOpacity="1" />
                  <stop offset="70%" stopColor="var(--obs-cryo)" stopOpacity="1" />
                  <stop offset="100%" stopColor="var(--obs-cobalt)" stopOpacity="0.4" />
                </linearGradient>
              </defs>

              {/* Left Interlocking SVG Armor Door */}
              <g
                data-testid="armor-door-left"
                className="obs-armor-door"
                style={{
                  transform: isOpen ? 'translateX(-116px)' : 'translateX(0px)',
                }}
              >
                <polygon
                  points={LEFT_DOOR_POINTS}
                  fill="url(#obsDoorLeftGrad)"
                  stroke="url(#obsCatchlight)"
                  strokeWidth="1.5"
                />
                <polyline
                  points="36,36 146,36 158,48 158,264 36,264"
                  fill="none"
                  stroke="var(--obs-cryo)"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                />
                {[0, 1, 2].map((idx) => {
                  const y0 = 76 + idx * 18;
                  return (
                    <polygon
                      key={`lv-${idx}`}
                      points={`44,${y0} 102,${y0} 92,${y0 + 10} 34,${y0 + 10}`}
                      fill="var(--obs-l0)"
                      stroke="var(--obs-cobalt)"
                      strokeOpacity="0.45"
                      strokeWidth="0.9"
                    />
                  );
                })}
                <polygon points="34,274 40,270 46,274 46,281 40,285 34,281" fill="var(--obs-l0)" stroke="var(--obs-rim-ice)" strokeOpacity="0.45" strokeWidth="0.8" />
                <polygon points="136,274 142,270 148,274 148,281 142,285 136,281" fill="var(--obs-l0)" stroke="var(--obs-rim-ice)" strokeOpacity="0.45" strokeWidth="0.8" />
                <polygon
                  points="132,146 162,146 162,166 132,166 126,160 126,152"
                  fill="var(--obs-l0)"
                  stroke="var(--obs-cryo)"
                  strokeWidth="1.2"
                />
                <rect x="134" y="154" width="20" height="4" fill="var(--obs-cryo)" />
              </g>

              {/* Right Interlocking SVG Armor Door */}
              <g
                data-testid="armor-door-right"
                className="obs-armor-door"
                style={{
                  transform: isOpen ? 'translateX(116px)' : 'translateX(0px)',
                }}
              >
                <polygon
                  points={RIGHT_DOOR_POINTS}
                  fill="url(#obsDoorRightGrad)"
                  stroke="url(#obsCatchlight)"
                  strokeWidth="1.5"
                />
                <polyline
                  points="324,36 214,36 202,48 202,264 324,264"
                  fill="none"
                  stroke="var(--obs-cryo)"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                />
                {[0, 1, 2].map((idx) => {
                  const y0 = 186 + idx * 18;
                  return (
                    <polygon
                      key={`rv-${idx}`}
                      points={`268,${y0} 326,${y0} 316,${y0 + 10} 258,${y0 + 10}`}
                      fill="var(--obs-l0)"
                      stroke="var(--obs-cobalt)"
                      strokeOpacity="0.45"
                      strokeWidth="0.9"
                    />
                  );
                })}
                <polygon points="314,30 320,26 326,30 326,37 320,41 314,37" fill="var(--obs-l0)" stroke="var(--obs-rim-ice)" strokeOpacity="0.45" strokeWidth="0.8" />
                <polygon points="212,30 218,26 224,30 224,37 218,41 212,37" fill="var(--obs-l0)" stroke="var(--obs-rim-ice)" strokeOpacity="0.45" strokeWidth="0.8" />
                <polygon
                  points="198,146 228,146 234,152 234,160 228,166 198,166"
                  fill="var(--obs-l0)"
                  stroke="var(--obs-cobalt)"
                  strokeWidth="1.2"
                />
                <rect x="206" y="154" width="16" height="4" fill="#FF5A1F" />
              </g>

              {/* Luminous 2px Cryo-Blue Optical Energy Seam (visible when closed) */}
              <polyline
                data-testid="armor-vault-seam"
                points={SEAM_POLYLINE_POINTS}
                fill="none"
                stroke="url(#obsSeamGlow)"
                strokeWidth="2"
                className="transition-opacity duration-200"
                style={{ opacity: isOpen ? 0 : 1 }}
              />

              {/* Calibrated Vertical Vernier Graduations on Left & Right Chassis Edges */}
              <g aria-hidden="true">
                {VERNIER_TICKS.map((tick, idx) => (
                  <React.Fragment key={idx}>
                    <line
                      x1="4"
                      y1={tick.y}
                      x2={tick.major ? '12' : '8'}
                      y2={tick.y}
                      stroke="var(--obs-cryo)"
                      strokeOpacity={tick.major ? '0.62' : '0.28'}
                      strokeWidth={tick.major ? '1.3' : '0.9'}
                    />
                    <line
                      x1={tick.major ? '348' : '352'}
                      y1={tick.y}
                      x2="356"
                      y2={tick.y}
                      stroke="var(--obs-cryo)"
                      strokeOpacity={tick.major ? '0.62' : '0.28'}
                      strokeWidth={tick.major ? '1.3' : '0.9'}
                    />
                  </React.Fragment>
                ))}
              </g>
            </svg>

            {/* Layer 4: Sleek Recessed Standby Optical Lock Emblem & Live Telemetry Preview (fades smoothly on unlock) */}
            <div
              data-testid="armor-vault-standby"
              aria-hidden={isOpen}
              className={`pointer-events-none absolute inset-0 z-40 flex items-center justify-center p-4 transition-all duration-200 ${
                isOpen ? 'opacity-0 scale-95' : 'opacity-100 scale-100'
              }`}
            >
              <div className="obs-chamfer-sm max-w-[248px] w-full">
                <div className="obs-chamfer-sm-face obs-stack-tight px-4 py-3 flex flex-col items-center text-center">
                  <span className="obs-stack-tight inline-flex items-center font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[var(--obs-cryo)] shadow-[0_0_8px_var(--obs-cryo)]"
                    />
                    <span>ARMOR VAULT · STANDBY</span>
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums tracking-[0.06em] text-[var(--obs-ink)]">
                    87% · 2h 14m · LV 12
                  </span>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--obs-ink-secondary)]">
                    CLICK TO UNLOCK
                  </span>
                </div>
              </div>
            </div>
          </button>

          {/* 3 Physical Machined Rocker Switches (HABITS / FOCUS / LEVEL) */}
          <div className="obs-stack-tight grid grid-cols-3">
            {CHANNELS.map((ch) => {
              const locked = isOpen && activeId === ch.id;
              const indicatorColor = locked ? '#EDF9FF' : isDark ? ch.accent : ch.accentLight;
              return (
                <button
                  key={ch.id}
                  type="button"
                  data-testid={`core-satellite-${ch.id}`}
                  data-locked={locked ? 'true' : 'false'}
                  data-active={locked ? 'true' : 'false'}
                  aria-pressed={locked}
                  onClick={(e) => handleSelectChannel(ch, e)}
                  className="obs-switch p-3 text-left cursor-pointer"
                >
                  <div className="obs-stack-micro flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold tracking-[0.14em] uppercase">
                      {ch.label}
                    </span>
                    <span
                      aria-hidden="true"
                      data-testid={`core-switch-led-${ch.id}`}
                      className="h-2 w-2 shrink-0 rounded-[1px]"
                      style={{
                        backgroundColor: indicatorColor,
                        boxShadow: locked ? '0 0 8px #EDF9FF' : `0 0 6px ${indicatorColor}`,
                      }}
                    />
                  </div>
                  <p className="mt-2 font-display text-base font-extrabold tabular-nums leading-none">
                    {ch.value}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CommandCore;
