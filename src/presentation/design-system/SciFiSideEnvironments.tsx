import React, { useEffect, useState } from 'react';
import {
  resolveEnvVisualResponse,
  shouldPauseEnvironmentAnimations,
} from './sciFiEnvModel';

interface SciFiSideEnvironmentsProps {
  /** Active route pathname so side conduits & elevation markers respond subtly to section changes */
  pathname?: string;
  /** Respects prefers-reduced-motion */
  reducedMotion?: boolean;
}

const LEFT_DATA_STREAMS = [
  { id: 's1', left: '14%', width: 2, duration: '17s', delay: '-4s', opacity: 0.42, height: 118 },
  { id: 's2', left: '29%', width: 1.5, duration: '23s', delay: '-11s', opacity: 0.34, height: 152 },
  { id: 's3', left: '46%', width: 2, duration: '31s', delay: '-7s', opacity: 0.28, height: 136 },
  { id: 's4', left: '63%', width: 1.5, duration: '19s', delay: '-14s', opacity: 0.36, height: 96 },
  { id: 's5', left: '78%', width: 1, duration: '29s', delay: '-3s', opacity: 0.26, height: 124 },
];

const RIGHT_ENERGY_PARTICLES = [
  { id: 'p1', left: '18%', top: '74%', size: 4, duration: '19s', delay: '-2s', tone: 'cyan' },
  { id: 'p2', left: '34%', top: '82%', size: 3, duration: '23s', delay: '-9s', tone: 'blue' },
  { id: 'p3', left: '52%', top: '78%', size: 5, duration: '29s', delay: '-15s', tone: 'cyan' },
  { id: 'p4', left: '68%', top: '86%', size: 3, duration: '17s', delay: '-6s', tone: 'blue' },
  { id: 'p5', left: '82%', top: '72%', size: 4, duration: '31s', delay: '-19s', tone: 'cyan' },
  { id: 'p6', left: '26%', top: '62%', size: 3, duration: '27s', delay: '-12s', tone: 'blue' },
  { id: 'p7', left: '44%', top: '68%', size: 3, duration: '21s', delay: '-4s', tone: 'cyan' },
  { id: 'p8', left: '60%', top: '64%', size: 4, duration: '37s', delay: '-22s', tone: 'blue' },
  { id: 'p9', left: '75%', top: '58%', size: 3, duration: '25s', delay: '-8s', tone: 'cyan' },
  { id: 'p10', left: '39%', top: '90%', size: 3.5, duration: '33s', delay: '-17s', tone: 'blue' },
];

const CONDUIT_Y = [220, 385, 550, 715];

/**
 * Complementary Left (Technical Data) & Right (Energy & System) animated sci-fi side environments.
 *
 * Performance & Accessibility Engineering:
 * - Zero continuous requestAnimationFrame or JS timer loops (100% GPU-composited CSS transform/opacity).
 * - Zero expensive blur filters; crisp hairline SVG & CSS geometry only.
 * - Mutually prime animation durations (13s..61s) prevent repetitive synchronized loops.
 * - Automatically pauses animations when the browser tab is hidden (`visibilitychange`) or when
 *   `prefers-reduced-motion` is enabled.
 * - Strictly `pointer-events: none` and hidden on mobile (`< lg`) for zero mobile overhead.
 */
export const SciFiSideEnvironments: React.FC<SciFiSideEnvironmentsProps> = ({
  pathname = '/',
  reducedMotion = false,
}) => {
  const [documentHidden, setDocumentHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [pulseKey, setPulseKey] = useState(0);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => setDocumentHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    setPulseKey((k) => k + 1);
  }, [pathname]);

  const env = resolveEnvVisualResponse(pathname);
  const isPaused = shouldPauseEnvironmentAnimations({ reducedMotion, documentHidden });

  return (
    <div
      aria-hidden="true"
      data-testid="scifi-side-environments"
      data-env-zone={env.zone}
      data-env-paused={isPaused ? 'true' : 'false'}
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden select-none ${
        isPaused ? 'env-paused' : ''
      }`}
    >
      {/* ==================================================================== */}
      {/* DESKTOP LEFT WING: Technical Data Environment                        */}
      {/* ==================================================================== */}
      <div
        data-testid="scifi-env-left"
        className="hidden lg:block absolute left-0 top-[34px] bottom-0 overflow-hidden env-wing-mask-left"
        style={{ width: 'max(176px, calc((100vw - min(96vw, 1000px)) / 2))' }}
      >
        {/* Depth Layer 1: Slowly drifting technical sub-lattice */}
        <div className="env-anim env-lattice-drift-left absolute -inset-y-24 inset-x-0 opacity-35 dark:opacity-55" />

        {/* Depth Layer 2: Multi-speed vertical optical data streams (transform-only) */}
        <div className="absolute inset-0 opacity-60 dark:opacity-85">
          {LEFT_DATA_STREAMS.map((stream) => (
            <div
              key={stream.id}
              className="env-anim env-data-stream absolute top-0"
              style={{
                left: stream.left,
                width: `${stream.width}px`,
                height: `${stream.height}px`,
                opacity: stream.opacity,
                animationDuration: stream.duration,
                animationDelay: stream.delay,
              }}
            />
          ))}
        </div>

        {/* Depth Layer 3: Angular Geometric Circuit Pathways, Conduits & Pulsing Nodes */}
        <svg
          className="absolute inset-0 h-full w-full opacity-55 dark:opacity-85"
          viewBox="0 0 420 960"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          {/* Outer vertical coordinate spine + calibration graduations */}
          <line x1="28" y1="60" x2="28" y2="900" stroke="var(--border-strong)" strokeOpacity="0.45" strokeWidth="1" />
          <line x1="42" y1="90" x2="42" y2="870" stroke="var(--accent-primary)" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="3 11" />
          {Array.from({ length: 18 }).map((_, idx) => {
            const y = 80 + idx * 46;
            const major = idx % 3 === 0;
            return (
              <line
                key={`ltick-${idx}`}
                x1="28"
                y1={y}
                x2={major ? 46 : 36}
                y2={y}
                stroke={major ? 'var(--accent-primary)' : 'var(--border-strong)'}
                strokeOpacity={major ? 0.5 : 0.32}
                strokeWidth="1"
              />
            );
          })}

          {/* Layered chamfered geometric circuit frame (structural depth) */}
          <path
            d="M 68 124 L 94 98 L 246 98 L 274 126 L 274 316 L 348 390 L 418 390"
            stroke="var(--border-strong)"
            strokeOpacity="0.34"
            strokeWidth="1"
          />
          <path
            d="M 68 836 L 94 862 L 238 862 L 266 834 L 266 644 L 340 570 L 418 570"
            stroke="var(--border-strong)"
            strokeOpacity="0.34"
            strokeWidth="1"
          />

          {/* 4 Horizontal Circuit Conduits linking left machinery into central viewport */}
          {CONDUIT_Y.map((y, idx) => {
            const isHighlighted = idx === env.activeConduitIndex;
            const bendX = 148 + idx * 24;
            const drop = idx % 2 === 0 ? 18 : -18;
            const pathD = `M 54 ${y} L ${bendX} ${y} L ${bendX + 26} ${y + drop} L 418 ${y + drop}`;
            return (
              <g key={`l-conduit-${idx}`}>
                <path
                  d={pathD}
                  stroke={isHighlighted ? env.harmonicAccent : 'var(--border-strong)'}
                  strokeOpacity={isHighlighted ? 0.58 : 0.28}
                  strokeWidth={isHighlighted ? 1.35 : 1}
                  className="transition-[stroke-opacity] duration-500"
                />
                {/* Slow travelling luminous signal packet along conduit */}
                <path
                  d={pathD}
                  stroke={isHighlighted ? env.harmonicAccent : 'var(--accent-primary)'}
                  strokeOpacity={isHighlighted ? 0.92 : 0.45}
                  strokeWidth={isHighlighted ? 1.8 : 1.2}
                  strokeDasharray="28 380"
                  className="env-anim env-trace-flow"
                  style={{
                    animationDuration: `${13 + idx * 4}s`,
                    animationDelay: `-${idx * 3.5}s`,
                  }}
                />
                {/* Hardware junction diamond node */}
                <rect
                  x={bendX - 3}
                  y={y - 3}
                  width="6"
                  height="6"
                  transform={`rotate(45 ${bendX} ${y})`}
                  fill={isHighlighted ? env.harmonicAccent : 'var(--surface-canvas)'}
                  stroke={isHighlighted ? env.harmonicAccent : 'var(--accent-primary)'}
                  strokeOpacity={isHighlighted ? 0.95 : 0.45}
                  strokeWidth="1"
                  className="env-anim env-node-pulse"
                  style={{
                    animationDuration: `${7 + idx * 2}s`,
                    animationDelay: `-${idx * 1.7}s`,
                  }}
                />
              </g>
            );
          })}

          {/* Vertical circuit bus column with staggered illuminated indicator pips */}
          <path
            d="M 118 164 L 118 796 M 130 204 L 130 756"
            stroke="var(--accent-primary)"
            strokeOpacity="0.16"
            strokeWidth="1"
          />
          {[196, 312, 464, 616, 742].map((ny, i) => (
            <g key={`lnode-${i}`}>
              <rect
                x="115"
                y={ny}
                width="6"
                height="2.5"
                fill="var(--accent-primary)"
                className="env-anim env-node-pulse"
                style={{
                  animationDuration: `${9 + i * 2}s`,
                  animationDelay: `-${i * 2.1}s`,
                }}
              />
              <rect
                x="127"
                y={ny + 18}
                width="10"
                height="1.5"
                fill="var(--accent-primary)"
                opacity="0.32"
              />
            </g>
          ))}

          {/* Fine angular architectural readout frame (no fake text) */}
          <polygon
            points="178,432 232,432 246,446 246,514 232,528 178,528 164,514 164,446"
            stroke="var(--accent-primary)"
            strokeOpacity="0.24"
            strokeWidth="1"
            fill="none"
          />
          <line x1="176" y1="468" x2="234" y2="468" stroke="var(--accent-primary)" strokeOpacity="0.22" strokeWidth="1" />
          <line x1="176" y1="482" x2="218" y2="482" stroke="var(--accent-primary)" strokeOpacity="0.34" strokeWidth="1.2" />
          <line x1="176" y1="494" x2="228" y2="494" stroke="var(--accent-primary)" strokeOpacity="0.16" strokeWidth="1" />
        </svg>

        {/* Depth Layer 4: Subtle slow vertical scanning beam */}
        <div className="env-anim env-scan-beam-left absolute inset-x-3 top-0 h-[56px]" />

        {/* Section-connected elevation indicator bracket (smooth CSS transform on route change) */}
        <div
          className="absolute right-1.5 top-0 h-[44px] w-[14px] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ transform: `translate3d(0, calc(${env.focusYPercent}vh - 22px), 0)` }}
        >
          <span
            className="absolute right-0 top-0 bottom-0 w-[2px]"
            style={{ backgroundColor: env.harmonicAccent, opacity: 0.78 }}
          />
          <span
            className="absolute right-0 top-0 h-[1.5px] w-[10px]"
            style={{ backgroundColor: env.harmonicAccent, opacity: 0.65 }}
          />
          <span
            className="absolute right-0 bottom-0 h-[1.5px] w-[10px]"
            style={{ backgroundColor: env.harmonicAccent, opacity: 0.65 }}
          />
        </div>

        {/* One-shot horizontal conduit resonance pulse when switching sections */}
        {!isPaused && pulseKey > 1 && (
          <span
            key={`l-pulse-${pulseKey}`}
            className="env-route-conduit-left absolute inset-x-0 h-[1.5px]"
            style={{ top: `${env.focusYPercent}%` }}
          />
        )}
      </div>

      {/* ==================================================================== */}
      {/* DESKTOP RIGHT WING: Energy & System Environment                      */}
      {/* ==================================================================== */}
      <div
        data-testid="scifi-env-right"
        className="hidden lg:block absolute right-0 top-[34px] bottom-0 overflow-hidden env-wing-mask-right"
        style={{ width: 'max(176px, calc((100vw - min(96vw, 1000px)) / 2))' }}
      >
        {/* Soft restrained electric-blue / cyan ambient energy aura */}
        <div
          className="absolute inset-0 opacity-40 dark:opacity-90"
          style={{
            background:
              'radial-gradient(ellipse 72% 46% at 62% 48%, rgba(56, 189, 248, 0.085) 0%, rgba(37, 99, 235, 0.035) 45%, transparent 75%)',
          }}
        />

        {/* Depth Layer 1: Subtle floating energy micro-particles (transform + opacity only) */}
        <div className="absolute inset-0 opacity-65 dark:opacity-90">
          {RIGHT_ENERGY_PARTICLES.map((pt) => (
            <span
              key={pt.id}
              className="env-anim env-particle-rise absolute"
              style={{
                left: pt.left,
                top: pt.top,
                width: `${pt.size}px`,
                height: `${pt.size}px`,
                backgroundColor: pt.tone === 'cyan' ? 'var(--accent-primary)' : '#60A5FA',
                animationDuration: pt.duration,
                animationDelay: pt.delay,
              }}
            />
          ))}
        </div>

        {/* Depth Layer 2: Layered Orbital Technical Schematic & Energy Traces */}
        <svg
          className="absolute inset-0 h-full w-full opacity-58 dark:opacity-88"
          viewBox="0 0 420 960"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          {/* Outer right coordinate spine */}
          <line x1="392" y1="60" x2="392" y2="900" stroke="var(--border-strong)" strokeOpacity="0.45" strokeWidth="1" />
          <line x1="378" y1="90" x2="378" y2="870" stroke="#60A5FA" strokeOpacity="0.18" strokeWidth="1" strokeDasharray="4 10" />

          {/* 4 Energy Conduit Traces connecting right orbital assembly into central frame */}
          {CONDUIT_Y.map((y, idx) => {
            const isHighlighted = idx === env.activeConduitIndex;
            const bendX = 248 - idx * 20;
            const drop = idx % 2 === 0 ? -18 : 18;
            const pathD = `M 368 ${y} L ${bendX} ${y} L ${bendX - 24} ${y + drop} L 2 ${y + drop}`;
            const traceColor = idx % 2 === 0 ? 'var(--accent-primary)' : '#60A5FA';
            return (
              <g key={`r-conduit-${idx}`}>
                <path
                  d={pathD}
                  stroke={isHighlighted ? env.harmonicAccent : 'var(--border-strong)'}
                  strokeOpacity={isHighlighted ? 0.56 : 0.26}
                  strokeWidth={isHighlighted ? 1.35 : 1}
                  className="transition-[stroke-opacity] duration-500"
                />
                <path
                  d={pathD}
                  stroke={isHighlighted ? env.harmonicAccent : traceColor}
                  strokeOpacity={isHighlighted ? 0.9 : 0.48}
                  strokeWidth={isHighlighted ? 1.8 : 1.2}
                  strokeDasharray="34 390"
                  className="env-anim env-trace-flow"
                  style={{
                    animationDuration: `${17 + idx * 4}s`,
                    animationDelay: `-${idx * 4.2 + 2}s`,
                  }}
                />
              </g>
            );
          })}

          {/* Centered Angular Orbital System Diagram (counter-rotating low-GPU SVG groups) */}
          <g transform="translate(226 480)">
            {/* Section-aligned orientation ring (smooth CSS rotation on route switch) */}
            <g
              className="transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{ transform: `rotate(${env.schematicOffsetDeg}deg)` }}
            >
              <polygon
                points="-64,-138 64,-138 138,-64 138,64 64,138 -64,138 -138,64 -138,-64"
                stroke="var(--border-strong)"
                strokeOpacity="0.34"
                strokeWidth="1"
              />
              <line x1="-154" y1="0" x2="-122" y2="0" stroke={env.harmonicAccent} strokeOpacity="0.58" strokeWidth="1.2" />
              <line x1="122" y1="0" x2="154" y2="0" stroke={env.harmonicAccent} strokeOpacity="0.58" strokeWidth="1.2" />
              <line x1="0" y1="-154" x2="0" y2="-122" stroke="var(--accent-primary)" strokeOpacity="0.35" strokeWidth="1" />
              <line x1="0" y1="122" x2="0" y2="154" stroke="var(--accent-primary)" strokeOpacity="0.35" strokeWidth="1" />
            </g>

            {/* Outer slow CW segmented orbital ring (59s prime period) */}
            <g className="env-anim env-orbit-cw">
              <circle
                cx="0"
                cy="0"
                r="114"
                stroke="var(--accent-primary)"
                strokeOpacity="0.28"
                strokeWidth="1.1"
                strokeDasharray="48 18 12 22 72 28"
              />
              <circle cx="114" cy="0" r="2.8" fill="var(--accent-primary)" opacity="0.82" />
              <circle cx="-114" cy="0" r="2" fill="#60A5FA" opacity="0.72" />
            </g>

            {/* Inner slow CCW electric-blue harmonic ring (43s prime period) */}
            <g className="env-anim env-orbit-ccw">
              <circle
                cx="0"
                cy="0"
                r="82"
                stroke="#60A5FA"
                strokeOpacity="0.34"
                strokeWidth="1"
                strokeDasharray="24 14 6 16"
              />
              <polygon
                points="0,-64 55,-32 55,32 0,64 -55,32 -55,-32"
                stroke="var(--accent-primary)"
                strokeOpacity="0.24"
                strokeWidth="1"
              />
            </g>

            {/* Inner precision calibration core */}
            <circle cx="0" cy="0" r="34" stroke="var(--border-strong)" strokeOpacity="0.4" strokeWidth="1" />
            <circle
              cx="0"
              cy="0"
              r="14"
              stroke={env.harmonicAccent}
              strokeOpacity="0.55"
              strokeWidth="1.1"
              className="env-anim env-node-pulse"
              style={{ animationDuration: '11s' }}
            />
            <circle cx="0" cy="0" r="2.5" fill="var(--accent-primary)" opacity="0.85" />
          </g>

          {/* Upper & lower layered angular energy brackets */}
          <path
            d="M 104 128 L 138 94 L 326 94 L 352 120"
            stroke="#60A5FA"
            strokeOpacity="0.28"
            strokeWidth="1"
          />
          <path
            d="M 104 832 L 138 866 L 326 866 L 352 840"
            stroke="var(--accent-primary)"
            strokeOpacity="0.28"
            strokeWidth="1"
          />
          {/* Subtle upper energy wave trace */}
          <path
            d="M 96 172 L 146 172 L 164 154 L 210 154 L 228 172 L 324 172"
            stroke="var(--accent-primary)"
            strokeOpacity="0.34"
            strokeWidth="1"
          />
          <path
            d="M 96 788 L 154 788 L 172 806 L 230 806 L 248 788 L 324 788"
            stroke="#60A5FA"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
        </svg>

        {/* Depth Layer 3: Subtle asynchronous scanning beam on right wing (29s period) */}
        <div className="env-anim env-scan-beam-right absolute inset-x-3 top-0 h-[56px]" />

        {/* Section-connected mirror elevation indicator bracket */}
        <div
          className="absolute left-1.5 top-0 h-[44px] w-[14px] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ transform: `translate3d(0, calc(${env.focusYPercent}vh - 22px), 0)` }}
        >
          <span
            className="absolute left-0 top-0 bottom-0 w-[2px]"
            style={{ backgroundColor: env.harmonicAccent, opacity: 0.78 }}
          />
          <span
            className="absolute left-0 top-0 h-[1.5px] w-[10px]"
            style={{ backgroundColor: env.harmonicAccent, opacity: 0.65 }}
          />
          <span
            className="absolute left-0 bottom-0 h-[1.5px] w-[10px]"
            style={{ backgroundColor: env.harmonicAccent, opacity: 0.65 }}
          />
        </div>

        {/* One-shot horizontal conduit resonance pulse on section switch */}
        {!isPaused && pulseKey > 1 && (
          <span
            key={`r-pulse-${pulseKey}`}
            className="env-route-conduit-right absolute inset-x-0 h-[1.5px]"
            style={{ top: `${env.focusYPercent}%` }}
          />
        )}
      </div>

      {/* ==================================================================== */}
      {/* TABLET SIMPLIFIED SIDE FRAMING (sm to < lg): Ultra-lightweight rails */}
      {/* ==================================================================== */}
      <div className="hidden sm:block lg:hidden absolute inset-0">
        <div
          className="absolute left-2 top-0 h-[36px] w-[2px] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{
            backgroundColor: env.harmonicAccent,
            opacity: 0.55,
            transform: `translate3d(0, calc(${env.focusYPercent}vh - 18px), 0)`,
          }}
        />
        <div
          className="absolute right-2 top-0 h-[36px] w-[2px] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{
            backgroundColor: env.harmonicAccent,
            opacity: 0.55,
            transform: `translate3d(0, calc(${env.focusYPercent}vh - 18px), 0)`,
          }}
        />
      </div>
    </div>
  );
};
