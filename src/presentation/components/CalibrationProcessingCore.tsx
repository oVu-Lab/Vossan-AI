import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CanonicalCalibrationTopicId } from '../../domain/calibrationPrompt';
import { useReducedMotionSafe } from '../design-system/motion';
import {
  getProcessingStatusSteps,
  getStageHeaderLabel,
  resolveActiveProcessingStepIndex,
  type CalibrationProcessingStage,
} from './calibrationProcessingState';

export interface CalibrationProcessingCoreProps {
  stage: CalibrationProcessingStage;
  currentTopicId?: CanonicalCalibrationTopicId;
  coreSufficientCount?: number;
  coreTotalCount?: number;
  needsFollowUp?: boolean;
  /** Optional elapsed seconds displayed subtly once >= 1s */
  elapsedSeconds?: number;
  /** Optional cancel callback so users can cancel directly from the processing chamber */
  onCancel?: () => void;
  /** Monotonic activation key (e.g. changes when a new request begins) */
  activationKey?: string | number;
  className?: string;
}

const CONSTELLATION_NODES: ReadonlyArray<{
  readonly cx: number;
  readonly cy: number;
  readonly delayMs: number;
  readonly tone: 'cyan' | 'blue' | 'violet';
}> = [
  { cx: 60, cy: 25, delayMs: 0, tone: 'cyan' },
  { cx: 90.3, cy: 42.5, delayMs: 380, tone: 'blue' },
  { cx: 90.3, cy: 77.5, delayMs: 760, tone: 'violet' },
  { cx: 60, cy: 95, delayMs: 1140, tone: 'cyan' },
  { cx: 29.7, cy: 77.5, delayMs: 1520, tone: 'blue' },
  { cx: 29.7, cy: 42.5, delayMs: 1900, tone: 'violet' },
];

const DEGREE_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const angleRad = ((idx * 6 - 90) * Math.PI) / 180;
  const isCardinal = idx % 15 === 0;
  const isMajor = idx % 5 === 0;
  const rInner = isCardinal ? 47.5 : isMajor ? 49.5 : 51;
  const rOuter = 53.5;
  return {
    idx,
    isCardinal,
    isMajor,
    x1: +(60 + rInner * Math.cos(angleRad)).toFixed(2),
    y1: +(60 + rInner * Math.sin(angleRad)).toFixed(2),
    x2: +(60 + rOuter * Math.cos(angleRad)).toFixed(2),
    y2: +(60 + rOuter * Math.sin(angleRad)).toFixed(2),
  };
});

const SYNTHESIS_PILLS = [
  'ANALYZING PROFILE',
  'SYNTHESIZING HABITS',
  'MAPPING GOALS',
  'PREPARING BLUEPRINT',
] as const;

/**
 * Reusable Meridian AI Intelligence Processing Component for Personal Calibration.
 *
 * Visual language:
 * - Precision dark sci-fi holographic intelligence core with controlled cyan,
 *   cobalt blue, violet, and restrained white lighting (plus clean light-mode adaptation).
 * - Layered rotating geometric core, counter-rotating orbital arcs, orbiting photon
 *   particles, radial scanner sweep, horizontal chamber scanline, and connected neural nodes.
 * - Pure CSS compositor animations (`transform` & `opacity` only), zero JS animation loops,
 *   and complete `prefers-reduced-motion` support.
 * - Fixed-height text slots to guarantee zero layout shift during smooth crossfades.
 */
export const CalibrationProcessingCore: React.FC<CalibrationProcessingCoreProps> = ({
  stage,
  currentTopicId = 'goals',
  coreSufficientCount = 0,
  coreTotalCount = 5,
  needsFollowUp = false,
  elapsedSeconds = 0,
  onCancel,
  activationKey = stage,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const reduced = useReducedMotionSafe();
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtRef = useRef<number>(Date.now());

  const steps = useMemo(
    () =>
      getProcessingStatusSteps({
        stage,
        currentTopicId,
        coreSufficientCount,
        coreTotalCount,
        needsFollowUp,
      }),
    [stage, currentTopicId, coreSufficientCount, coreTotalCount, needsFollowUp],
  );

  // Schedule exact lightweight timeouts only at the real step thresholds (no continuous JS loop)
  useEffect(() => {
    startedAtRef.current = Date.now();
    setElapsedMs(0);

    const timers: number[] = [];
    for (let i = 1; i < steps.length; i += 1) {
      const targetMs = steps[i].minElapsedMs;
      const timer = window.setTimeout(() => {
        setElapsedMs(Date.now() - startedAtRef.current);
      }, targetMs);
      timers.push(timer);
    }

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [activationKey, stage, steps]);

  const activeStepIndex = resolveActiveProcessingStepIndex(steps, elapsedMs);
  const activeStep = steps[activeStepIndex] ?? steps[0];
  const isSynthesis = stage === 'synthesis';
  const stageHeader = getStageHeaderLabel(stage);

  // Palette shifts subtly richer toward violet+cyan harmonics during final workspace synthesis
  const primaryStroke = isSynthesis ? '#38BDF8' : '#22D3EE';
  const secondaryStroke = isSynthesis ? '#A78BFA' : '#818CF8';
  const tertiaryStroke = '#60A5FA';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="calibration-processing-core"
      data-processing-stage={stage}
      data-processing-step={activeStep.id}
      data-reduced-motion={reduced ? 'true' : 'false'}
      className={`relative overflow-hidden chamfer-sm border transition-colors ${
        isSynthesis
          ? 'border-[#818CF8]/45 dark:border-[#818CF8]/50'
          : 'border-[var(--accent-primary)]/40 dark:border-[#22D3EE]/40'
      } bg-[#F4F8FD] dark:bg-[#050C18] ${reduced ? '' : 'cal-core-activate'} ${className}`}
    >
      {/* Layered Deep Atmospheric Radial Illumination */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 dark:opacity-100"
        style={{
          background: isSynthesis
            ? 'radial-gradient(ellipse 64% 92% at 14% 50%, rgba(129, 140, 248, 0.16) 0%, rgba(34, 211, 238, 0.08) 46%, transparent 80%)'
            : 'radial-gradient(ellipse 62% 90% at 14% 50%, rgba(34, 211, 238, 0.15) 0%, rgba(96, 165, 250, 0.07) 44%, transparent 78%)',
        }}
      />

      {/* Precision Hairline Top Signal Edge */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-3 h-[1.5px]"
        style={{
          background: isSynthesis
            ? 'linear-gradient(90deg, #A78BFA 0%, #38BDF8 48%, rgba(255,255,255,0.45) 68%, transparent 100%)'
            : 'linear-gradient(90deg, #22D3EE 0%, #60A5FA 45%, #818CF8 72%, transparent 100%)',
          opacity: 0.85,
        }}
      />

      {/* Corner Calibration Micro-Brackets */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 w-2.5 h-2.5 border-t-[1.5px] border-l-[1.5px]"
        style={{ borderColor: primaryStroke, opacity: 0.8 }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 w-2.5 h-2.5 border-b-[1.5px] border-r-[1.5px]"
        style={{ borderColor: secondaryStroke, opacity: 0.72 }}
      />

      <div className="relative z-10 flex items-center gap-3 sm:gap-5 px-3.5 py-3.5 sm:px-5 sm:py-4">
        {/* Central Animated Geometric Intelligence Core */}
        <div
          className="relative w-[60px] h-[60px] sm:w-[86px] sm:h-[86px] shrink-0 flex items-center justify-center"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 120 120"
            className="w-full h-full overflow-visible block"
          >
            <defs>
              {/* Soft Ambient Radial Core Aura */}
              <radialGradient id={`cal-aura-${uid}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={primaryStroke} stopOpacity="0.34" />
                <stop offset="48%" stopColor={secondaryStroke} stopOpacity="0.16" />
                <stop offset="100%" stopColor={secondaryStroke} stopOpacity="0" />
              </radialGradient>

              {/* Faceted Prism Core Gradient */}
              <linearGradient id={`cal-prism-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
                <stop offset="0%" stopColor="#F0F9FF" />
                <stop offset="44%" stopColor={primaryStroke} />
                <stop offset="100%" stopColor={secondaryStroke} />
              </linearGradient>

              {/* Deep Obsidian Core Chamber */}
              <radialGradient id={`cal-chamber-${uid}`} cx="42%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#132A46" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#040B16" stopOpacity="0.96" />
              </radialGradient>

              {/* Radial Scanner Beam Sweep */}
              <linearGradient id={`cal-sweep-${uid}`} x1="50%" y1="50%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={primaryStroke} stopOpacity="0.46" />
                <stop offset="65%" stopColor={tertiaryStroke} stopOpacity="0.14" />
                <stop offset="100%" stopColor={secondaryStroke} stopOpacity="0" />
              </linearGradient>

              {/* Photon Particle Trail Gradient */}
              <linearGradient id={`cal-trail-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={primaryStroke} stopOpacity="0" />
                <stop offset="60%" stopColor={primaryStroke} stopOpacity="0.6" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.95" />
              </linearGradient>

              {/* Horizontal Optical Scanline Gradient */}
              <linearGradient id={`cal-scanline-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={primaryStroke} stopOpacity="0" />
                <stop offset="50%" stopColor="#E0F2FE" stopOpacity="0.82" />
                <stop offset="100%" stopColor={secondaryStroke} stopOpacity="0" />
              </linearGradient>

              <clipPath id={`cal-chamber-clip-${uid}`}>
                <circle cx="60" cy="60" r="41" />
              </clipPath>
            </defs>

            {/* Layer 1: Breathing Ambient Aura */}
            <circle
              cx="60"
              cy="60"
              r="56"
              fill={`url(#cal-aura-${uid})`}
              className={reduced ? undefined : 'cal-core-halo-pulse'}
              style={{ transformOrigin: '60px 60px' }}
            />

            {/* Layer 2: 60-Tick Machined Titanium Azimuth Ring + Spectral Energy Arc */}
            <g stroke="rgba(215, 232, 252, 0.72)">
              {DEGREE_TICKS.map((tick) => (
                <line
                  key={tick.idx}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  stroke={tick.isCardinal ? '#2CE8FF' : 'rgba(215, 232, 252, 0.72)'}
                  strokeOpacity={tick.isCardinal ? 0.92 : tick.isMajor ? 0.52 : 0.24}
                  strokeWidth={tick.isCardinal ? 1.35 : tick.isMajor ? 0.95 : 0.65}
                />
              ))}
            </g>
            <linearGradient id={`cal-spectral-arc-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1858E8" />
              <stop offset="35%" stopColor="#2575FF" />
              <stop offset="70%" stopColor="#2CE8FF" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
            <circle
              cx="60"
              cy="60"
              r="45.5"
              fill="none"
              stroke={`url(#cal-spectral-arc-${uid})`}
              strokeWidth="2.2"
              strokeDasharray="72 214"
              strokeLinecap="round"
              className={reduced ? undefined : 'cal-core-spin-cw'}
              style={{ transformOrigin: '60px 60px', animationDuration: '5.5s' }}
            />

            {/* Layer 3: Outer Rotating Dashed Cyan Orbital Ring */}
            <g
              className={reduced ? undefined : 'cal-core-spin-cw'}
              style={{ transformOrigin: '60px 60px', animationDuration: isSynthesis ? '14s' : '18s' }}
            >
              <circle
                cx="60"
                cy="60"
                r="48"
                fill="none"
                stroke={primaryStroke}
                strokeOpacity="0.48"
                strokeWidth="1.15"
                strokeDasharray="12 7 3 7"
              />
              {/* Leading Cyan Orbital Particle with Subtle Arc Trail */}
              <path
                d="M 27.2 24.9 A 48 48 0 0 1 60 12"
                fill="none"
                stroke={`url(#cal-trail-${uid})`}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <circle cx="60" cy="12" r="2.4" fill="#F0F9FF" stroke={primaryStroke} strokeWidth="0.9" />
            </g>

            {/* Layer 4: Counter-Rotating Violet Segmented Orbital Arc + Blue/Violet Particles */}
            <g
              className={reduced ? undefined : 'cal-core-spin-ccw'}
              style={{ transformOrigin: '60px 60px', animationDuration: isSynthesis ? '10s' : '13s' }}
            >
              <circle
                cx="60"
                cy="60"
                r="40"
                fill="none"
                stroke={secondaryStroke}
                strokeOpacity="0.72"
                strokeWidth="1.35"
                strokeDasharray="24 14 8 14"
              />
              <circle cx="100" cy="60" r="2.2" fill={tertiaryStroke} stroke="#FFFFFF" strokeWidth="0.65" />
              <circle cx="20" cy="60" r="1.9" fill={secondaryStroke} stroke="#F0F9FF" strokeWidth="0.45" />
            </g>

            {/* Layer 5: Deep Core Chamber Disc + Radial Scanner Sweep + Horizontal Scanline */}
            <circle
              cx="60"
              cy="60"
              r="34"
              fill={`url(#cal-chamber-${uid})`}
              stroke={primaryStroke}
              strokeOpacity="0.32"
              strokeWidth="0.95"
            />

            {!reduced && (
              <g clipPath={`url(#cal-chamber-clip-${uid})`}>
                {/* Rotating Radial Sweep */}
                <g
                  className="cal-core-spin-cw"
                  style={{ transformOrigin: '60px 60px', animationDuration: isSynthesis ? '3.4s' : '4.4s' }}
                >
                  <path
                    d="M 60 60 L 60 19 A 41 41 0 0 1 94.5 38 Z"
                    fill={`url(#cal-sweep-${uid})`}
                  />
                </g>

                {/* Horizontal Optical Scanline */}
                <rect
                  x="19"
                  y="59.4"
                  width="82"
                  height="1.2"
                  fill={`url(#cal-scanline-${uid})`}
                  className="cal-core-scan-y"
                />
              </g>
            )}

            {/* Layer 6: Connected Neural Node Lattice (grouped into 2 lightweight harmonic triads) */}
            <g>
              <polygon
                points="60,25 90.3,42.5 90.3,77.5 60,95 29.7,77.5 29.7,42.5"
                fill="none"
                stroke={tertiaryStroke}
                strokeOpacity="0.38"
                strokeWidth="0.85"
              />
              {/* Subtle Radial Synaptic Spokes */}
              <g stroke={primaryStroke} strokeOpacity="0.24" strokeWidth="0.75">
                <line x1="60" y1="25" x2="60" y2="41" />
                <line x1="90.3" y1="42.5" x2="76" y2="50.8" />
                <line x1="90.3" y1="77.5" x2="76" y2="69.2" />
                <line x1="60" y1="95" x2="60" y2="79" />
                <line x1="29.7" y1="77.5" x2="44" y2="69.2" />
                <line x1="29.7" y1="42.5" x2="44" y2="50.8" />
              </g>
              <g
                className={reduced ? undefined : 'cal-core-node-pulse'}
                style={reduced ? { opacity: 0.85 } : { transformOrigin: '60px 60px' }}
              >
                {CONSTELLATION_NODES.filter((_, idx) => idx % 2 === 0).map((node, idx) => (
                  <circle
                    key={`even-${idx}`}
                    cx={node.cx}
                    cy={node.cy}
                    r="2.25"
                    fill={
                      node.tone === 'cyan'
                        ? primaryStroke
                        : node.tone === 'violet'
                          ? secondaryStroke
                          : tertiaryStroke
                    }
                  />
                ))}
              </g>
              <g
                className={reduced ? undefined : 'cal-core-node-pulse'}
                style={
                  reduced
                    ? { opacity: 0.85 }
                    : { transformOrigin: '60px 60px', animationDelay: '1200ms' }
                }
              >
                {CONSTELLATION_NODES.filter((_, idx) => idx % 2 === 1).map((node, idx) => (
                  <circle
                    key={`odd-${idx}`}
                    cx={node.cx}
                    cy={node.cy}
                    r="2.25"
                    fill={
                      node.tone === 'cyan'
                        ? primaryStroke
                        : node.tone === 'violet'
                          ? secondaryStroke
                          : tertiaryStroke
                    }
                  />
                ))}
              </g>
            </g>

            {/* Layer 7: Inner Slow-Rotating Geometric Octagon Cage + Orbiting White Micro-Spark */}
            <g
              className={reduced ? undefined : 'cal-core-spin-cw'}
              style={{ transformOrigin: '60px 60px', animationDuration: '24s' }}
            >
              <polygon
                points="60,36 77,43 84,60 77,77 60,84 43,77 36,60 43,43"
                fill="none"
                stroke={primaryStroke}
                strokeOpacity="0.6"
                strokeWidth="1.05"
              />
              <circle cx="60" cy="36" r="1.45" fill="#FFFFFF" />
            </g>

            {/* Layer 8: Central Faceted Crystalline Intelligence Prism */}
            <g
              className={reduced ? undefined : 'cal-core-prism-breathe'}
              style={{ transformOrigin: '60px 60px' }}
            >
              <polygon
                points="60,44 74,60 60,76 46,60"
                fill={`url(#cal-prism-${uid})`}
                stroke="#F0F9FF"
                strokeWidth="0.9"
              />
              {/* Right shadow bevel for faceted 3D depth */}
              <polygon
                points="60,44 74,60 60,76 60,60"
                fill="#08203E"
                fillOpacity="0.34"
              />
              {/* Restrained White Core Spark */}
              <polygon
                points="60,53.5 66.5,60 60,66.5 53.5,60"
                fill="#FFFFFF"
                fillOpacity="0.92"
              />
            </g>

            {/* Layer 9: Activation Ripple Pulse (fires on mount & gently on phase advance) */}
            {!reduced && (
              <circle
                key={`${activationKey}-${activeStep.id}`}
                cx="60"
                cy="60"
                r="20"
                fill="none"
                stroke={isSynthesis ? secondaryStroke : primaryStroke}
                strokeWidth="1.4"
                className="cal-core-activation-ring"
                style={{ transformOrigin: '60px 60px' }}
              />
            )}
          </svg>
        </div>

        {/* Right-Hand Contextual Processing Telemetry & Controls */}
        <div className="min-w-0 flex-1 space-y-2">
          {/* Top Header Line */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-hidden">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] sm:tracking-[0.14em] font-semibold text-[#0369A1] dark:text-[#67E8F9] truncate">
                Vossan AI Coach
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-[10px] text-[var(--ink-muted)] shrink-0">
                ·
              </span>
              <span className="hidden sm:inline font-mono text-[10px] tracking-[0.06em] text-[var(--ink-secondary)] whitespace-nowrap shrink-0">
                {stageHeader}
              </span>
              {elapsedSeconds > 0 && (
                <>
                  <span aria-hidden="true" className="text-[10px] text-[var(--ink-muted)] shrink-0">
                    ·
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)] whitespace-nowrap shrink-0">
                    {elapsedSeconds}s
                  </span>
                </>
              )}
            </div>

            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="shrink-0 min-h-[28px] px-1.5 sm:px-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] hover:text-[var(--state-danger)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          {/* Primary & Secondary Dynamic Status Text (Fixed Min-Heights = Zero Layout Shift) */}
          <div
            key={activeStep.id}
            className={`space-y-0.5 ${reduced ? '' : 'cal-core-text-crossfade'}`}
          >
            <p
              className="font-display text-sm sm:text-[15px] font-semibold tracking-[0.01em] text-[var(--ink-primary)] min-h-[22px] leading-snug"
              data-testid="calibration-processing-label"
            >
              {activeStep.label}
            </p>
            <p
              className="text-xs text-[var(--ink-secondary)] leading-relaxed min-h-[34px] sm:min-h-[20px]"
              data-testid="calibration-processing-detail"
            >
              {activeStep.detail}
            </p>
          </div>

          {/* Live Stage Stepper Pills (progressively illuminate with check-locks) */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {(isSynthesis ? SYNTHESIS_PILLS : steps.slice(0, 4).map((s) => s.label.toUpperCase())).map((pillLabel, idx) => {
              const locked = idx < activeStepIndex;
              const current = idx === activeStepIndex;
              return (
                <span
                  key={pillLabel}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 chamfer-xs border font-mono text-[9px] uppercase tracking-[0.09em] transition-colors ${
                    locked
                      ? 'border-[var(--signal-emerald)]/50 bg-[var(--signal-emerald)]/12 text-[var(--signal-emerald)]'
                      : current
                        ? 'border-[#2CE8FF]/70 bg-[#2CE8FF]/12 text-[var(--accent-strong)] dark:text-[#EFFBFF]'
                        : 'border-[var(--border-subtle)] text-[var(--ink-muted)]'
                  }`}
                >
                  <span aria-hidden="true">{locked ? '✓' : current ? '●' : '○'}</span>
                  <span className="truncate max-w-[140px]">{pillLabel}</span>
                </span>
              );
            })}
          </div>

          {/* Minimal Phase Progress Rail */}
          <div className="flex items-center gap-1.5 pt-0.5" aria-hidden="true">
            {steps.map((step, idx) => {
              const isPast = idx < activeStepIndex;
              const isCurrent = idx === activeStepIndex;
              return (
                <div
                  key={step.id}
                  className="relative flex-1 h-[3px] overflow-hidden bg-[#CBD5E1]/70 dark:bg-[#1E293B]"
                >
                  {isPast && (
                    <span
                      className="absolute inset-0"
                      style={{
                        background: isSynthesis
                          ? 'linear-gradient(90deg, #818CF8, #38BDF8)'
                          : 'linear-gradient(90deg, #22D3EE, #60A5FA)',
                        opacity: 0.9,
                      }}
                    />
                  )}
                  {isCurrent && (
                    <>
                      <span
                        className="absolute inset-0"
                        style={{
                          background: isSynthesis
                            ? 'rgba(167, 139, 250, 0.4)'
                            : 'rgba(34, 211, 238, 0.36)',
                        }}
                      />
                      {!reduced && (
                        <span
                          className="absolute inset-y-0 left-0 w-1/2 cal-core-rail-sweep"
                          style={{
                            background: isSynthesis
                              ? 'linear-gradient(90deg, transparent, #F0F9FF, #A78BFA, transparent)'
                              : 'linear-gradient(90deg, transparent, #F0F9FF, #22D3EE, transparent)',
                          }}
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
