import React, { useEffect, useId, useRef, useState } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';

export interface ArticulatedMechaCoreProps {
  /** Physically slides all 4 armor shroud petals outward 5px, accelerates rings, and ignites internal plasma arcs */
  engaged?: boolean;
  /** 0..1 energy fill across the 24 individually beveled plasma energy blades */
  energyRatio?: number;
  /** Primary optical accent color (hex or CSS color) */
  accentColor?: string;
  /** Secondary interlock accent color */
  secondaryColor?: string;
  /** Top micro code (e.g. "VOSSAN OS" or "CHRONO-02") */
  topCode: string;
  /** Oversized center readout (e.g. "READY", "87%", "25:00") */
  primaryReadout: string;
  /** Subtitle below primary readout */
  secondaryReadout: string;
  /** Bottom status telemetry label */
  statusLabel: string;
  /** Accessible label for the SVG instrument */
  ariaLabel: string;
  /** Optional size class */
  className?: string;
  /** Optional testid for the primary readout */
  readoutTestId?: string;
  /** Optional testid for the status label */
  statusTestId?: string;
}

// 60-tick stepped precision azimuth ring (center 180,180)
const AZIMUTH_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 144 : isMajor ? 148 : 152;
  const r2 = 157;
  return {
    i,
    isCardinal,
    isMajor,
    x1: +(180 + Math.cos(rad) * r1).toFixed(2),
    y1: +(180 + Math.sin(rad) * r1).toFixed(2),
    x2: +(180 + Math.cos(rad) * r2).toFixed(2),
    y2: +(180 + Math.sin(rad) * r2).toFixed(2),
  };
});

// 24 individually beveled radial plasma energy blades around inner lens chamber (r = 78..92)
const ENERGY_BLADES = Array.from({ length: 24 }, (_, i) => {
  const startDeg = i * 15 - 90 + 2.2;
  const endDeg = startDeg + 10.6;
  const rIn = 78;
  const rOut = 92;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const a1 = toRad(startDeg);
  const a2 = toRad(endDeg);
  const a1Out = toRad(startDeg + 0.9);
  const a2Out = toRad(endDeg - 0.9);

  const p1x = (180 + Math.cos(a1) * rIn).toFixed(2);
  const p1y = (180 + Math.sin(a1) * rIn).toFixed(2);
  const p2x = (180 + Math.cos(a1Out) * rOut).toFixed(2);
  const p2y = (180 + Math.sin(a1Out) * rOut).toFixed(2);
  const p3x = (180 + Math.cos(a2Out) * rOut).toFixed(2);
  const p3y = (180 + Math.sin(a2Out) * rOut).toFixed(2);
  const p4x = (180 + Math.cos(a2) * rIn).toFixed(2);
  const p4y = (180 + Math.sin(a2) * rIn).toFixed(2);

  return {
    i,
    d: `M ${p1x} ${p1y} L ${p2x} ${p2y} L ${p3x} ${p3y} L ${p4x} ${p4y} Z`,
  };
});

// 4 articulated outer armor shroud petals at NE (0), SE (90), SW (180), NW (270)
// Each translates physically 5px outward along its 45-deg radial vector when engaged
const ARMOR_PETALS = [
  { id: 0, rot: 0, tx: 3.54, ty: -3.54 },
  { id: 1, rot: 90, tx: 3.54, ty: 3.54 },
  { id: 2, rot: 180, tx: -3.54, ty: 3.54 },
  { id: 3, rot: 270, tx: -3.54, ty: -3.54 },
] as const;

// Base petal path in NE quadrant (center 180,180), asymmetric chamfered armor plate + mounting lug
const PETAL_OUTER_PATH =
  'M 193 48 L 228 53 L 254 66 L 294 106 L 307 132 L 312 167 L 292 167 L 286 143 L 266 112 L 248 94 L 217 74 L 193 68 Z';
const PETAL_EDGE_HIGHLIGHT =
  'M 194 49.5 L 227.5 54.5 L 253 67.2 L 292.8 107 L 305.5 132.5 L 310.5 166';
const PETAL_VENT_1 = 'M 232 67 L 246 74 L 242 79 L 228 72 Z';
const PETAL_VENT_2 = 'M 281 114 L 288 128 L 283 132 L 276 118 Z';
const PETAL_LUG_PATH = 'M 255 82 L 264 87 L 273 96 L 278 105 L 269 109 L 251 91 Z';

// Interlock rail exposed underneath each armor petal when opened
const INTERLOCK_RAIL_PATH =
  'M 198 64 L 222 70 L 255 92 L 268 105 L 290 138 L 296 162 L 285 162 L 279 142 L 261 112 L 248 99 L 218 81 L 198 75 Z';

function resolveCanvasAccent(accent: string, isDark: boolean): string {
  if (accent.startsWith('#') || accent.startsWith('rgb')) return accent;
  return isDark ? '#00F0FF' : '#1456C6';
}

export const ArticulatedMechaCore: React.FC<ArticulatedMechaCoreProps> = ({
  engaged = false,
  energyRatio = 0.78,
  accentColor,
  secondaryColor,
  topCode,
  primaryReadout,
  secondaryReadout,
  statusLabel,
  ariaLabel,
  className = '',
  readoutTestId,
  statusTestId,
}) => {
  const uid = useId().replace(/:/g, '');
  const reducedMotion = useReducedMotionSafe();
  const canvasRef = useRef<HTMLCanvasElement>(null);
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

  const primaryHex = accentColor ?? (isDark ? '#00F0FF' : '#1456C6');
  const signalHex = secondaryColor ?? (isDark ? '#FF4D00' : '#EA580C');
  const activeBlades = Math.max(0, Math.min(24, Math.round(energyRatio * 24)));

  // Synced inner additive (`lighter`) energy canvas inside the recessed lens chamber
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 152;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2;
    const rOrbit = size * 0.41;
    const strokeAccent = resolveCanvasAccent(primaryHex, isDark);
    const strokeSignal = resolveCanvasAccent(signalHex, isDark);

    const emitters: Array<[number, number]> = [
      [cx + Math.cos(-Math.PI / 4) * rOrbit, cy + Math.sin(-Math.PI / 4) * rOrbit],
      [cx + Math.cos(Math.PI / 4) * rOrbit, cy + Math.sin(Math.PI / 4) * rOrbit],
      [cx + Math.cos((3 * Math.PI) / 4) * rOrbit, cy + Math.sin((3 * Math.PI) / 4) * rOrbit],
      [cx + Math.cos((-3 * Math.PI) / 4) * rOrbit, cy + Math.sin((-3 * Math.PI) / 4) * rOrbit],
    ];

    const drawStaticOrFrame = (tSec: number) => {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      const speed = engaged ? 2.4 : 0.65;
      const baseAngle = tSec * speed;

      // 2 glowing orbital energy trails tracing inner lens chamber
      for (let orb = 0; orb < 2; orb++) {
        const startA = baseAngle + orb * Math.PI;
        const arcSpan = engaged ? 1.15 : 0.72;
        ctx.beginPath();
        ctx.arc(cx, cy, rOrbit, startA, startA + arcSpan);
        ctx.strokeStyle = orb === 0 ? strokeAccent : strokeSignal;
        ctx.globalAlpha = engaged ? (isDark ? 0.68 : 0.42) : isDark ? 0.34 : 0.22;
        ctx.lineWidth = engaged ? 2.2 : 1.5;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Bright leading node
        const hx = cx + Math.cos(startA + arcSpan) * rOrbit;
        const hy = cy + Math.sin(startA + arcSpan) * rOrbit;
        ctx.beginPath();
        ctx.arc(hx, hy, engaged ? 2.4 : 1.7, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = engaged ? 0.92 : 0.55;
        ctx.fill();
      }

      // Overdrive / channel-lock internal plasma arcs leaping between inner emitter nodes
      if (engaged && !reducedMotion) {
        const tick = Math.floor(tSec * 14);
        for (let pair = 0; pair < 2; pair++) {
          const iA = (tick + pair * 2) % 4;
          const iB = (iA + 1) % 4;
          const [ax, ay] = emitters[iA];
          const [bx, by] = emitters[iB];

          // Build clean 5-segment jagged plasma arc
          const pts: Array<[number, number]> = [[ax, ay]];
          for (let s = 1; s < 5; s++) {
            const frac = s / 5;
            const mx = ax + (bx - ax) * frac;
            const my = ay + (by - ay) * frac;
            const jitter = Math.sin(tick * 13.7 + s * 7.3 + pair * 5.1) * 7.5;
            const dx = bx - ax;
            const dy = by - ay;
            const len = Math.hypot(dx, dy) || 1;
            pts.push([mx - (dy / len) * jitter, my + (dx / len) * jitter]);
          }
          pts.push([bx, by]);

          ctx.beginPath();
          pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
          ctx.strokeStyle = pair === 0 ? strokeAccent : strokeSignal;
          ctx.globalAlpha = isDark ? 0.65 : 0.42;
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.beginPath();
          pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
          ctx.strokeStyle = '#FFFFFF';
          ctx.globalAlpha = isDark ? 0.92 : 0.72;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }

      ctx.restore();
    };

    if (reducedMotion) {
      drawStaticOrFrame(0.4);
      return;
    }

    let rafId = 0;
    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      drawStaticOrFrame(now * 0.001);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    const onVisibility = () => {
      if (!document.hidden && !rafId) {
        rafId = requestAnimationFrame(loop);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [engaged, primaryHex, signalHex, isDark, reducedMotion]);

  const petalFill = isDark ? '#0B121F' : '#F3F7FB';
  const petalStroke = isDark ? 'rgba(196, 224, 248, 0.28)' : 'rgba(15, 23, 42, 0.28)';
  const petalLugFill = isDark ? '#142033' : '#DCE5F0';
  const ventFill = isDark ? '#020408' : '#060911';
  const inactiveBladeFill = isDark ? 'rgba(148, 178, 210, 0.14)' : 'rgba(15, 23, 42, 0.12)';
  const chassisFill = isDark ? '#040811' : '#E7EEF6';

  return (
    <div
      data-testid="articulated-mecha-core"
      data-engaged={engaged ? 'true' : 'false'}
      className={`relative aspect-square select-none ${className}`}
    >
      {/* Synced Additive Energy Canvas layered inside recessed optical lens chamber */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-testid="mecha-core-energy-canvas"
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[40%] h-[40%] rounded-full z-10"
      />

      <svg
        viewBox="0 0 360 360"
        className="relative z-20 w-full h-full drop-shadow-[0_14px_28px_rgba(0,0,0,0.22)] dark:drop-shadow-[0_18px_38px_rgba(0,0,0,0.72)]"
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <radialGradient id={`${uid}-lens`} cx="50%" cy="32%" r="68%">
            <stop offset="0%" stopColor={isDark ? '#0D1729' : '#FFFFFF'} stopOpacity="0.96" />
            <stop offset="58%" stopColor={isDark ? '#050912' : '#EEF3F9'} stopOpacity="0.98" />
            <stop offset="100%" stopColor={isDark ? '#020408' : '#DCE5F0'} stopOpacity="1" />
          </radialGradient>
          <radialGradient id={`${uid}-glow`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={primaryHex} stopOpacity={engaged ? '0.26' : '0.14'} />
            <stop offset="62%" stopColor={signalHex} stopOpacity={engaged ? '0.10' : '0.03'} />
            <stop offset="100%" stopColor={primaryHex} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-glass`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isDark ? '0.32' : '0.78'} />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Subtle optical field backlight */}
        <circle cx="180" cy="180" r="162" fill={`url(#${uid}-glow)`} />

        {/* 1. Stepped Precision 60-Tick Vernier Bezel + Cardinal Degree Callouts (>=12px clearance) */}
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
                  ? signalHex
                  : t.isMajor
                    ? primaryHex
                    : isDark
                      ? 'rgba(180, 210, 240, 0.36)'
                      : 'rgba(15, 23, 42, 0.34)'
              }
              strokeWidth={t.isCardinal ? '2.4' : t.isMajor ? '1.35' : '0.85'}
              strokeOpacity={t.isCardinal ? '0.96' : t.isMajor ? '0.78' : '0.52'}
            />
          ))}
          <text x="180" y="13" textAnchor="middle" fill={signalHex} fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="700" letterSpacing="0.08em">000°</text>
          <text x="348" y="183" textAnchor="middle" fill="var(--ink-secondary)" fontSize="9" fontFamily="var(--font-mono)" fontWeight="600">090</text>
          <text x="180" y="355" textAnchor="middle" fill="var(--ink-secondary)" fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="600" letterSpacing="0.08em">180°</text>
          <text x="12" y="183" textAnchor="middle" fill="var(--ink-secondary)" fontSize="9" fontFamily="var(--font-mono)" fontWeight="600">270</text>
        </g>

        {/* Base Recessed Chassis Ring */}
        <circle
          cx="180"
          cy="180"
          r="134"
          fill={chassisFill}
          fillOpacity={isDark ? '0.74' : '0.68'}
          stroke={isDark ? 'rgba(0, 240, 255, 0.22)' : 'rgba(15, 23, 42, 0.18)'}
          strokeWidth="1.2"
        />

        {/* 2. Luminous Mechanical Interlock Rails (revealed sharply as 4 armor petals open) */}
        <g>
          {ARMOR_PETALS.map((petal) => (
            <g key={`rail-${petal.id}`} transform={`rotate(${petal.rot} 180 180)`}>
              <path
                d={INTERLOCK_RAIL_PATH}
                fill={engaged ? signalHex : primaryHex}
                fillOpacity={engaged ? '0.88' : '0.20'}
                stroke={engaged ? '#FFFFFF' : primaryHex}
                strokeWidth="0.9"
                strokeOpacity={engaged ? '0.75' : '0.35'}
                style={{ transition: 'fill-opacity 280ms cubic-bezier(0.16, 1, 0.3, 1)' }}
              />
              {/* Dual hydraulic guide pins */}
              <circle cx="242" cy="87" r="2.2" fill={engaged ? '#FFFFFF' : primaryHex} />
              <circle cx="273" cy="118" r="2.2" fill={engaged ? '#FFFFFF' : primaryHex} />
            </g>
          ))}
        </g>

        {/* 3. Four Articulated Outer Armor Shroud Petals (translate 5px outward on engagement) */}
        <g>
          {ARMOR_PETALS.map((petal) => {
            const tx = engaged ? petal.tx : 0;
            const ty = engaged ? petal.ty : 0;
            return (
              <g
                key={`petal-${petal.id}`}
                data-armor-petal={petal.id}
                style={{
                  transform: `translate(${tx}px, ${ty}px)`,
                  transition: reducedMotion ? 'none' : 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <g transform={`rotate(${petal.rot} 180 180)`}>
                  <path
                    d={PETAL_OUTER_PATH}
                    fill={petalFill}
                    stroke={engaged ? primaryHex : petalStroke}
                    strokeWidth={engaged ? '1.6' : '1.25'}
                  />
                  {/* Chamfer bevel specular edge */}
                  <path
                    d={PETAL_EDGE_HIGHLIGHT}
                    fill="none"
                    stroke={isDark ? 'rgba(232, 246, 255, 0.42)' : 'rgba(255, 255, 255, 0.95)'}
                    strokeWidth="1"
                  />
                  {/* Notched mounting lug */}
                  <path
                    d={PETAL_LUG_PATH}
                    fill={petalLugFill}
                    stroke={engaged ? signalHex : petalStroke}
                    strokeWidth="1"
                  />
                  {/* Slotted cooling vents */}
                  <path d={PETAL_VENT_1} fill={ventFill} />
                  <path d={PETAL_VENT_2} fill={ventFill} />
                  {/* Fastener micro-screw */}
                  <circle cx="206" cy="59" r="2.1" fill={ventFill} stroke={petalStroke} strokeWidth="0.8" />
                  <circle cx="301" cy="154" r="2.1" fill={ventFill} stroke={petalStroke} strokeWidth="0.8" />
                </g>
              </g>
            );
          })}
        </g>

        {/* 4. Dual Counter-Rotating Segmented Inner Vernier Rings */}
        <g
          className={
            reducedMotion
              ? undefined
              : engaged
                ? 'vossan-core-ring-fast'
                : 'vossan-core-ring-slow'
          }
          style={{ transformOrigin: '180px 180px' }}
        >
          <circle
            cx="180"
            cy="180"
            r="116"
            fill="none"
            stroke={primaryHex}
            strokeOpacity={engaged ? '0.78' : '0.42'}
            strokeWidth="1.4"
            strokeDasharray="18 8 4 8"
          />
          <polygon points="180,60 184,66 176,66" fill={signalHex} />
          <polygon points="180,300 184,294 176,294" fill={primaryHex} />
        </g>

        <g
          className={
            reducedMotion
              ? undefined
              : engaged
                ? 'vossan-core-ring-rev-fast'
                : 'vossan-core-ring-rev-slow'
          }
          style={{ transformOrigin: '180px 180px' }}
        >
          <circle
            cx="180"
            cy="180"
            r="104"
            fill="none"
            stroke={engaged ? signalHex : primaryHex}
            strokeOpacity={engaged ? '0.68' : '0.32'}
            strokeWidth="1.1"
            strokeDasharray="3 7 14 7"
          />
        </g>

        {/* 5. 24 Individually Beveled Tapered Plasma Energy Blades */}
        <g>
          {ENERGY_BLADES.map((blade) => {
            const lit = blade.i < activeBlades;
            const isHotTip = lit && blade.i === activeBlades - 1;
            return (
              <path
                key={blade.i}
                data-energy-blade={blade.i}
                data-lit={lit ? 'true' : 'false'}
                d={blade.d}
                fill={isHotTip ? signalHex : lit ? primaryHex : inactiveBladeFill}
                fillOpacity={lit ? (engaged ? 0.98 : 0.86) : 0.72}
                stroke={lit ? (isDark ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.65)') : 'none'}
                strokeWidth="0.55"
                style={{ transition: 'fill 180ms ease, fill-opacity 180ms ease' }}
              />
            );
          })}
        </g>

        {/* 6. Deep Recessed Optical Lens Chamber + Specular Glass Crescent */}
        <circle
          cx="180"
          cy="180"
          r="72"
          fill={`url(#${uid}-lens)`}
          stroke={engaged ? signalHex : primaryHex}
          strokeWidth={engaged ? '2' : '1.4'}
          strokeOpacity={engaged ? '0.92' : '0.58'}
        />
        <circle
          cx="180"
          cy="180"
          r="66"
          fill="none"
          stroke={primaryHex}
          strokeWidth="0.75"
          strokeOpacity="0.32"
        />
        {/* Top crescent specular optical glass highlight */}
        <path
          d="M 134 142 A 58 58 0 0 1 226 142 A 64 38 0 0 0 134 142 Z"
          fill={`url(#${uid}-glass)`}
        />

        {/* 4 Inner Emitter Nodes */}
        {[
          [222, 138],
          [222, 222],
          [138, 222],
          [138, 138],
        ].map(([ex, ey], idx) => (
          <circle
            key={idx}
            cx={ex}
            cy={ey}
            r={engaged ? '2.5' : '1.7'}
            fill={engaged ? '#FFFFFF' : primaryHex}
            stroke={engaged ? primaryHex : 'none'}
            strokeWidth="1"
          />
        ))}

        {/* 7. Crisp High-Contrast Center Telemetry Readout */}
        <text
          x="180"
          y="148"
          textAnchor="middle"
          fill="var(--ink-muted)"
          fontSize="10"
          fontWeight="700"
          letterSpacing="0.18em"
          fontFamily="var(--font-mono)"
        >
          {topCode}
        </text>
        <text
          x="180"
          y="185"
          textAnchor="middle"
          fill={engaged ? primaryHex : 'var(--ink-primary)'}
          fontSize={primaryReadout.length > 5 ? '30' : '35'}
          fontWeight="800"
          letterSpacing="0.04em"
          fontFamily="var(--font-display)"
          data-testid={readoutTestId}
        >
          {primaryReadout}
        </text>
        <text
          x="180"
          y="206"
          textAnchor="middle"
          fill="var(--ink-secondary)"
          fontSize="9.5"
          fontWeight="600"
          letterSpacing="0.1em"
          fontFamily="var(--font-mono)"
        >
          {secondaryReadout}
        </text>
        <text
          x="180"
          y="225"
          textAnchor="middle"
          fill={engaged ? signalHex : 'var(--signal-emerald)'}
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="0.14em"
          fontFamily="var(--font-mono)"
          data-testid={statusTestId}
        >
          {statusLabel}
        </text>
      </svg>
    </div>
  );
};

export default ArticulatedMechaCore;
