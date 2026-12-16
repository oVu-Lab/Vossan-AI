import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';

function triggerCoreVfx(x: number, y: number, color: string, sparkCount: number): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || document.hidden) return;
  if (document.documentElement.dataset.hudIntensity === 'minimal') return;
  window.dispatchEvent(new CustomEvent('vossan:mecha-vfx', { detail: { x, y, color, sparkCount } }));
}

interface CoreSatellite {
  id: 'habits' | 'focus' | 'xp';
  code: string;
  label: string;
  value: string;
  centerPrimary: string;
  centerSub: string;
  telemetryLine: string;
  darkColor: string;
  lightColor: string;
  sweepDeg: number;
}

const SATELLITES: readonly CoreSatellite[] = [
  {
    id: 'habits',
    code: 'HAB-02',
    label: 'HABITS',
    value: '87%',
    centerPrimary: '87%',
    centerSub: '21-DAY STREAK',
    telemetryLine: 'HABITS · 5/5 ANCHORS · 0.2ms',
    darkColor: '#2CF6FF',
    lightColor: '#0052CC',
    sweepDeg: 288,
  },
  {
    id: 'focus',
    code: 'FOC-05',
    label: 'FOCUS',
    value: '2h14m',
    centerPrimary: '2h14m',
    centerSub: '4 DEEP BLOCKS',
    telemetryLine: 'CHRONO LOCK · ZERO DISTRACTION',
    darkColor: '#0EE89A',
    lightColor: '#047857',
    sweepDeg: 242,
  },
  {
    id: 'xp',
    code: 'XP-12',
    label: 'RANK',
    value: 'LV 12',
    centerPrimary: 'LV 12',
    centerSub: 'WAYFINDER · +320 XP',
    telemetryLine: 'DUAL-BALANCE XP · 68% TO LV13',
    darkColor: '#FF6B1A',
    lightColor: '#D9480F',
    sweepDeg: 218,
  },
];

const CX = 200;
const CY = 200;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: +(cx + r * Math.cos(rad)).toFixed(2),
    y: +(cy + r * Math.sin(rad)).toFixed(2),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function regularOctagonPoints(cx: number, cy: number, r: number, offsetDeg = 22.5): string {
  return Array.from({ length: 8 }, (_, i) => {
    const p = polarToCartesian(cx, cy, r, offsetDeg + i * 45);
    return `${p.x},${p.y}`;
  }).join(' ');
}

const OUTER_OCTAGON = regularOctagonPoints(CX, CY, 133, 22.5);
const INNER_OCTAGON = regularOctagonPoints(CX, CY, 122, 22.5);

// 60 parametric azimuth ticks (r1 = 136/140/143 -> r2 = 148, guarantees >=14px compass clearance on 390px mobile)
const AZIMUTH_TICKS = Array.from({ length: 60 }, (_, i) => {
  const deg = i * 6;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 136 : isMajor ? 140 : 143;
  const r2 = 148;
  const p1 = polarToCartesian(CX, CY, r1, deg);
  const p2 = polarToCartesian(CX, CY, r2, deg);
  return { i, isCardinal, isMajor, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
});

// 12 precision mechanical aperture fins around r = 114..122
const APERTURE_FINS = Array.from({ length: 12 }, (_, i) => {
  const deg = i * 30;
  const a1 = polarToCartesian(CX, CY, 114, deg - 5);
  const a2 = polarToCartesian(CX, CY, 121, deg);
  const a3 = polarToCartesian(CX, CY, 114, deg + 5);
  return { i, points: `${a1.x},${a1.y} ${a2.x},${a2.y} ${a3.x},${a3.y}` };
});

function useIsDarkTheme(): boolean {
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
  return isDark;
}

/**
 * Unobstructed Cut-Obsidian / Honed Ceramic-Titanium Precision Telemetry Core:
 * - Layer 0 (Back SVG): Machined octagonal bezel, 60-tick parametric azimuth ring, uniform 000°/090°/180°/270° compass, chamber backing.
 * - Layer 1 (Energy Canvas, ABOVE chamber backing): Unobstructed plasma arcs, overdrive telemetry filaments, and directional sparks.
 *   Sleeps at 0fps when idle (draws a crisp non-empty calibrated state); wakes on engage/overdrive or pointer impulse.
 * - Layer 2 (Front Transparent SVG): Parametric A-arc gauge, specular inner ring (r=88), and high-legibility center readout with >=20px radial clearance.
 */
export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const isDark = useIsDarkTheme();
  const [lockedId, setLockedId] = useState<CoreSatellite['id'] | null>(null);
  const [hoverId, setHoverId] = useState<CoreSatellite['id'] | null>(null);
  const [manualEngaged, setManualEngaged] = useState(false);

  const activeId = lockedId ?? hoverId;
  const activeSat = SATELLITES.find((s) => s.id === activeId) ?? null;
  const isEngaged = manualEngaged || Boolean(activeSat);
  const accentColor = activeSat
    ? isDark
      ? activeSat.darkColor
      : activeSat.lightColor
    : isDark
      ? '#2CF6FF'
      : '#0052CC';
  const secondaryAccent = isDark ? '#FF6B1A' : '#D9480F';
  const emeraldAccent = isDark ? '#0EE89A' : '#047857';

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(0);
  const impulseRef = useRef(0);
  const rafRef = useRef(0);

  const drawChamberCanvas = useCallback(
    (phase: number, engaged: boolean, impulse: number, dark: boolean, accent: string, signal: string, emerald: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = canvas.clientWidth || 320;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxSize = Math.round(size * dpr);
      if (canvas.width !== pxSize || canvas.height !== pxSize) {
        canvas.width = pxSize;
        canvas.height = pxSize;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const scale = size / 400;
      const cx = CX * scale;
      const cy = CY * scale;
      const chamberR = 111 * scale;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, chamberR, 0, Math.PI * 2);
      ctx.clip();

      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

      // 1. Annular luminous energy band (r = 89..109, completely outside center text r<=62)
      const outerR = 107 * scale;
      const midR = 99 * scale;
      const innerR = 90 * scale;

      // Subtle radial energy halo inside chamber rim
      const grad = ctx.createRadialGradient(cx, cy, innerR * 0.85, cx, cy, chamberR);
      if (dark) {
        grad.addColorStop(0, 'rgba(44, 246, 255, 0)');
        grad.addColorStop(0.6, engaged ? 'rgba(44, 246, 255, 0.24)' : 'rgba(44, 246, 255, 0.14)');
        grad.addColorStop(0.92, engaged ? 'rgba(255, 107, 26, 0.18)' : 'rgba(14, 232, 154, 0.08)');
        grad.addColorStop(1, 'rgba(44, 246, 255, 0)');
      } else {
        grad.addColorStop(0, 'rgba(0, 82, 204, 0)');
        grad.addColorStop(0.65, engaged ? 'rgba(0, 82, 204, 0.18)' : 'rgba(0, 82, 204, 0.11)');
        grad.addColorStop(0.94, engaged ? 'rgba(217, 72, 15, 0.16)' : 'rgba(4, 120, 87, 0.09)');
        grad.addColorStop(1, 'rgba(0, 82, 204, 0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(cx - chamberR, cy - chamberR, chamberR * 2, chamberR * 2);

      // 2. Primary high-voltage plasma arc segments (crisp, always visible in idle + boosted in engaged)
      const arcCount = engaged ? 4 : 3;
      for (let k = 0; k < arcCount; k += 1) {
        const baseA = phase * (engaged ? 1.45 : 0.4) + (k * Math.PI * 2) / arcCount;
        const span = engaged ? 0.92 : 0.68;
        ctx.strokeStyle = k % 2 === 0 ? accent : k === 1 ? emerald : signal;
        ctx.lineWidth = (engaged ? 3.2 : 2.3) * scale;
        ctx.globalAlpha = dark ? (engaged ? 0.96 : 0.78) : engaged ? 0.92 : 0.76;
        ctx.beginPath();
        ctx.arc(cx, cy, outerR - (k % 2) * 4 * scale, baseA, baseA + span);
        ctx.stroke();

        // Sharp plasma crackle filament hugging the arc
        ctx.strokeStyle = dark ? '#F0FCFF' : '#0B1220';
        ctx.lineWidth = 1.15 * scale;
        ctx.globalAlpha = dark ? (engaged ? 0.82 : 0.52) : engaged ? 0.68 : 0.45;
        ctx.beginPath();
        const segs = 10;
        for (let s = 0; s <= segs; s += 1) {
          const u = s / segs;
          const a = baseA + u * span;
          const jitter = Math.sin(u * Math.PI * 4 + phase * 6 + k * 2.1) * (engaged ? 3.6 : 1.8) * scale;
          const rr = midR + jitter;
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // 3. Radial overdrive energy conduits (8 precision spokes in the annular band)
      const spokeCount = engaged ? 12 : 8;
      for (let i = 0; i < spokeCount; i += 1) {
        const a = -phase * 0.7 + (i * Math.PI * 2) / spokeCount;
        const rA = innerR + 1.5 * scale;
        const rB = outerR + (i % 2 === 0 ? 2 : -1) * scale;
        ctx.strokeStyle = i % 3 === 0 ? signal : accent;
        ctx.lineWidth = (engaged ? 1.7 : 1.2) * scale;
        ctx.globalAlpha = dark ? (engaged ? 0.85 : 0.55) : engaged ? 0.78 : 0.52;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rA, cy + Math.sin(a) * rA);
        ctx.lineTo(cx + Math.cos(a) * rB, cy + Math.sin(a) * rB);
        ctx.stroke();
      }

      // 4. Impulse surge ring on click/lock-on
      if (impulse > 0.02) {
        const pulseR = innerR + (1 - impulse) * (chamberR - innerR);
        ctx.strokeStyle = signal;
        ctx.lineWidth = 2.8 * impulse * scale;
        ctx.globalAlpha = impulse * 0.95;
        ctx.beginPath();
        ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    },
    [],
  );

  // Paint immediately on state/theme change; only run rAF when engaged or decaying an impulse (0fps idle!)
  useEffect(() => {
    drawChamberCanvas(
      phaseRef.current,
      isEngaged,
      impulseRef.current,
      isDark,
      accentColor,
      secondaryAccent,
      emeraldAccent,
    );

    if (reducedMotion || (!isEngaged && impulseRef.current <= 0.02)) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      return;
    }

    let last = performance.now();
    const tick = (now: number) => {
      rafRef.current = 0;
      if (document.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      phaseRef.current += dt * (isEngaged ? 1.85 : 0.9);
      impulseRef.current = Math.max(0, impulseRef.current - dt * 1.6);

      drawChamberCanvas(
        phaseRef.current,
        isEngaged,
        impulseRef.current,
        isDark,
        accentColor,
        secondaryAccent,
        emeraldAccent,
      );

      if (isEngaged || impulseRef.current > 0.02) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [accentColor, drawChamberCanvas, emeraldAccent, isDark, isEngaged, reducedMotion, secondaryAccent]);

  const handleCoreEngage = () => {
    impulseRef.current = 1;
    const nextEngaged = !manualEngaged;
    setManualEngaged(nextEngaged);
    if (!nextEngaged) setLockedId(null);
    playInterfaceSound(nextEngaged ? 'focusStart' : 'toggle');
  };

  const handleSatelliteToggle = (sat: CoreSatellite, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    impulseRef.current = 1;
    const willLock = lockedId !== sat.id;
    setLockedId(willLock ? sat.id : null);
    if (willLock) setManualEngaged(true);
    playInterfaceSound(willLock ? 'confirm' : 'toggle');
    triggerCoreVfx(rect.left + rect.width / 2, rect.top + rect.height / 2, isDark ? sat.darkColor : sat.lightColor, 10);
  };

  const gaugeSweep = activeSat ? activeSat.sweepDeg : isEngaged ? 295 : 228;
  const gaugePath = describeArc(CX, CY, 98, -135, -135 + gaugeSweep);
  const trackPath = describeArc(CX, CY, 98, -135, 135);

  return (
    <div
      className={`relative mx-auto w-full max-w-[420px] flex flex-col items-center gap-3.5 ${poweredOn ? 'opacity-100' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      data-core-state={isEngaged ? 'engaged' : 'standby'}
    >
      {/* 3-Layer Unobstructed Precision Instrument Assembly */}
      <button
        type="button"
        onClick={handleCoreEngage}
        data-testid="hero-core-engage-btn"
        aria-pressed={isEngaged}
        aria-label={isEngaged ? 'Disengage Vossan command core overdrive' : 'Engage Vossan command core overdrive'}
        className="group relative mx-auto w-full max-w-[332px] sm:max-w-[356px] aspect-square flex items-center justify-center cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--obs-cyan)]"
      >
        {/* LAYER 0: Back Machined Obsidian Housing, 60-Tick Azimuth Ring & Uniform Compass */}
        <svg
          viewBox="0 0 400 400"
          className="absolute inset-0 w-full h-full z-0"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="obsChamberBacking" cx="50%" cy="38%" r="65%">
              <stop offset="0%" stopColor={isDark ? '#111b2c' : '#e6eef8'} />
              <stop offset="100%" stopColor={isDark ? '#05080f' : '#d8e3f0'} />
            </radialGradient>
            <linearGradient id="obsArmorBevel" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={isDark ? '#8ec5fc' : '#0b1220'} stopOpacity={isDark ? '0.52' : '0.42'} />
              <stop offset="50%" stopColor={accentColor} stopOpacity="0.48" />
              <stop offset="100%" stopColor={secondaryAccent} stopOpacity="0.45" />
            </linearGradient>
          </defs>

          {/* 60-Tick Parametric Azimuth Bezel */}
          <g>
            {AZIMUTH_TICKS.map((t) => (
              <line
                key={t.i}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={
                  t.isCardinal
                    ? secondaryAccent
                    : t.isMajor
                      ? accentColor
                      : isDark
                        ? '#647994'
                        : '#64748b'
                }
                strokeWidth={t.isCardinal ? '2.4' : t.isMajor ? '1.4' : '0.9'}
                strokeOpacity={t.isCardinal ? '0.96' : t.isMajor ? '0.84' : '0.46'}
              />
            ))}
          </g>

          {/* Uniform Compass Degree Labels (000° / 090° / 180° / 270°, >=15px clearance from ticks) */}
          <g
            fontFamily="var(--font-mono)"
            fontSize="10"
            fontWeight="700"
            letterSpacing="0.06em"
            data-testid="hero-core-compass"
          >
            <text x="200" y="16" textAnchor="middle" dominantBaseline="central" fill={secondaryAccent}>
              000°
            </text>
            <text x="396" y="200" textAnchor="end" dominantBaseline="central" fill={isDark ? '#a9b8cc' : '#334155'}>
              090°
            </text>
            <text x="200" y="384" textAnchor="middle" dominantBaseline="central" fill={isDark ? '#a9b8cc' : '#334155'}>
              180°
            </text>
            <text x="4" y="200" textAnchor="start" dominantBaseline="central" fill={isDark ? '#a9b8cc' : '#334155'}>
              270°
            </text>
          </g>

          {/* Outer Machined Octagonal Obsidian Armor */}
          <polygon
            points={OUTER_OCTAGON}
            fill={isDark ? '#090e18' : '#f8fafc'}
            stroke="url(#obsArmorBevel)"
            strokeWidth="2.2"
          />
          <polygon
            points={INNER_OCTAGON}
            fill="none"
            stroke={accentColor}
            strokeWidth="1.2"
            strokeOpacity={isEngaged ? '0.78' : '0.38'}
            strokeDasharray={isEngaged ? '18 6' : '10 8'}
          />

          {/* 12 Mechanical Aperture Fins (shift outward when engaged) */}
          <g
            style={{
              transformOrigin: '200px 200px',
              transform: isEngaged ? 'scale(1.035) rotate(15deg)' : 'scale(1) rotate(0deg)',
              transition: reducedMotion ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {APERTURE_FINS.map((fin) => (
              <polygon
                key={fin.i}
                points={fin.points}
                fill={fin.i % 3 === 0 ? secondaryAccent : accentColor}
                fillOpacity={isEngaged ? '0.88' : '0.44'}
              />
            ))}
          </g>

          {/* Recessed Chamber Backing Disc (Canvas renders ABOVE this disc!) */}
          <circle
            cx={CX}
            cy={CY}
            r="112"
            fill="url(#obsChamberBacking)"
            stroke={accentColor}
            strokeWidth="1.6"
            strokeOpacity={isEngaged ? '0.9' : '0.45'}
          />
        </svg>

        {/* LAYER 1: Unobstructed Cyber Energy & Arc Canvas (ABOVE chamber backing, BELOW center typography) */}
        <canvas
          ref={canvasRef}
          data-testid="hero-core-canvas"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-10"
        />

        {/* LAYER 2: Front Transparent-Center Precision Gauge & High-Legibility Readout */}
        <svg
          viewBox="0 0 400 400"
          className="pointer-events-none absolute inset-0 w-full h-full z-20"
          role="img"
          aria-label={`Vossan command core ${isEngaged ? 'engaged' : 'standby'}: ${activeSat ? activeSat.centerPrimary : 'READY'}`}
        >
          {/* Gauge Track & Parametric Progress Arc (r = 98) */}
          <path
            d={trackPath}
            fill="none"
            stroke={isDark ? 'rgba(148,194,232,0.16)' : 'rgba(11,18,32,0.12)'}
            strokeWidth="5.5"
            strokeLinecap="butt"
          />
          <path
            d={gaugePath}
            fill="none"
            stroke={accentColor}
            strokeWidth="5.5"
            strokeLinecap="butt"
            style={{ transition: reducedMotion ? 'none' : 'stroke 200ms ease' }}
          />

          {/* Inner Specular Containment Ring (r = 88 -> guarantees >=20px clearance around all interior text) */}
          <circle
            cx={CX}
            cy={CY}
            r="88"
            data-testid="hero-core-inner-ring"
            fill={isDark ? 'rgba(6, 10, 18, 0.88)' : 'rgba(255, 255, 255, 0.94)'}
            stroke={isEngaged ? accentColor : isDark ? 'rgba(148, 194, 232, 0.38)' : 'rgba(11, 18, 32, 0.24)'}
            strokeWidth="1.6"
          />

          {/* Center Telemetry Typography (strictly bounded within r <= 62 inside r=88 ring) */}
          <text
            x={CX}
            y="160"
            textAnchor="middle"
            dominantBaseline="central"
            fill={isDark ? '#a6bad2' : '#475569'}
            fontSize="9.5"
            fontWeight="700"
            letterSpacing="0.18em"
            fontFamily="var(--font-mono)"
            data-core-interior-text="true"
          >
            {activeSat ? activeSat.code : 'VOSSAN OS'}
          </text>
          <text
            x={CX}
            y="196"
            textAnchor="middle"
            dominantBaseline="central"
            fill={activeSat ? accentColor : isDark ? '#eef4fb' : '#0a101b'}
            fontSize={!activeSat && isEngaged ? '20' : '25'}
            fontWeight="800"
            letterSpacing="0.05em"
            fontFamily="var(--font-display)"
            data-core-interior-text="true"
            data-testid="hero-core-primary-readout"
          >
            {activeSat ? activeSat.centerPrimary : isEngaged ? 'OVERDRIVE' : 'READY'}
          </text>
          <text
            x={CX}
            y="224"
            textAnchor="middle"
            dominantBaseline="central"
            fill={isDark ? '#c2d1e3' : '#334155'}
            fontSize="8.8"
            fontWeight="600"
            letterSpacing="0.09em"
            fontFamily="var(--font-mono)"
            data-core-interior-text="true"
          >
            {activeSat ? activeSat.centerSub : 'HABITS · FOCUS · XP'}
          </text>
          <text
            x={CX}
            y="246"
            textAnchor="middle"
            dominantBaseline="central"
            fill={isEngaged ? emeraldAccent : accentColor}
            fontSize="9.5"
            fontWeight="700"
            letterSpacing="0.16em"
            fontFamily="var(--font-mono)"
            data-core-interior-text="true"
            data-testid="hero-core-status"
          >
            {isEngaged ? 'ENGAGED' : 'STANDBY'}
          </text>
        </svg>
      </button>

      {/* Orthogonal Tactile Channel Switchgear (Zero skewX) */}
      <div className="relative z-20 w-full grid grid-cols-3 gap-2">
        {SATELLITES.map((sat) => {
          const locked = activeId === sat.id;
          const satColor = isDark ? sat.darkColor : sat.lightColor;
          return (
            <button
              key={sat.id}
              type="button"
              data-locked={locked ? 'true' : 'false'}
              data-active={locked ? 'true' : 'false'}
              data-testid={`core-satellite-${sat.id}`}
              aria-pressed={locked}
              onClick={(e) => handleSatelliteToggle(sat, e)}
              onMouseEnter={() => setHoverId(sat.id)}
              onMouseLeave={() => setHoverId((prev) => (prev === sat.id ? null : prev))}
              onFocus={() => setHoverId(sat.id)}
              onBlur={() => setHoverId((prev) => (prev === sat.id ? null : prev))}
              className="obsidian-switch group px-2.5 py-2.5 text-left cursor-pointer min-h-[44px]"
              style={{ borderColor: locked ? satColor : undefined }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 right-0 h-[2.5px]"
                style={{ backgroundColor: satColor, opacity: locked ? 1 : 0.65 }}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-bold tracking-[0.14em] text-[var(--obs-ink-2)]">
                  {sat.label}
                </span>
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0"
                  style={{ backgroundColor: satColor }}
                />
              </div>
              <p
                className="mt-1.5 font-display text-[16px] font-bold tabular-nums leading-none"
                style={{ color: locked ? satColor : 'var(--obs-ink)' }}
              >
                {sat.value}
              </p>
              <span className="mt-1 block font-mono text-[8.5px] tracking-[0.12em] text-[var(--obs-ink-muted)]">
                {sat.code}
              </span>
            </button>
          );
        })}
      </div>

      {/* Recessed Vault Telemetry Bus Strip */}
      <div
        data-testid="core-telemetry-strip"
        className="obsidian-well w-full px-3 py-2 flex items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.12em] uppercase"
      >
        <span className="inline-flex items-center gap-2.5 min-w-0 truncate">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0"
            style={{ backgroundColor: isEngaged ? accentColor : emeraldAccent }}
          />
          <span className="truncate text-[var(--obs-ink)]">
            {activeSat
              ? activeSat.telemetryLine
              : isEngaged
                ? 'CORE ENGAGED · VAULT 0.2ms · LOCAL DB'
                : 'VAULT 0.2ms · LOCAL DB · CLICK CORE'}
          </span>
        </span>
        {isEngaged && (
          <button
            type="button"
            onClick={() => {
              setLockedId(null);
              setHoverId(null);
              setManualEngaged(false);
              playInterfaceSound('toggle');
            }}
            className="shrink-0 font-mono text-[9.5px] font-bold text-[var(--obs-cyan)] hover:underline cursor-pointer"
          >
            RESET
          </button>
        )}
      </div>
    </div>
  );
};

export default CommandCore;
