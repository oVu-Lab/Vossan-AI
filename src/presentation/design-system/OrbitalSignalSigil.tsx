import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ASCENSION_BURST_DURATION_MS,
  buildDialTickSegments,
  buildTotemPolygonPoints,
  describeSvgArc,
  getSigilStrokeScale,
  ORBITAL_SIGIL_SPECS,
  pointsToSvgString,
  PREVIEW_MORPH_DURATION_MS,
  SIGIL_CENTER,
  SIGIL_TIERS,
  SIGIL_VIEWBOX,
  type SigilSize,
  type SigilTier,
} from './orbitalSigilSpec';
import { useReducedMotionSafe } from './motion';
import { playInterfaceSound } from './sound';

export interface OrbitalSignalSigilProps {
  /** Active tier 1..5 */
  tier: SigilTier;
  /** Sub-tier 0 or 1 (adjusts tick density without changing chassis) */
  subTier?: 0 | 1;
  /** Progress toward next level (0..100) rendered as the dial progress arc */
  progressPercent?: number;
  /** Shared component rendered at 96px hero, 64px profile, or 32px mini */
  size?: SigilSize;
  /**
   * Monotonically increasing trigger ID from real level/tier crossing in AppContext.
   * NEVER fires on mount, page load, or preview — only when incremented on a real crossing.
   */
  ascensionTriggerId?: number;
  /** Set true when rendering an ephemeral preview so ascension bursts are strictly suppressed */
  isPreview?: boolean;
  /** Show the 5 tier pips beneath the circular sigil */
  showPips?: boolean;
  /** Optional accessible label */
  ariaLabel?: string;
  className?: string;
}

/**
 * Orbital Signal Sigil — ONE shared component scaled across 96px hero, 64px profile, and 32px mini.
 * - Pure circular orbital anatomy: outer orbit ring(s), travelling satellites/comet, circular dial ticks,
 *   XP progress arc, distinct central totem glyph, low-opacity tier aura, and tier pips beneath.
 * - Transform & opacity ONLY for all idle motion and 1.2s ascension bursts.
 * - T4 signature hover lock: stops compass rotation dead still on pointer hover (zero wobble).
 * - prefers-reduced-motion freezes 100% of motion for byte-identical static frames (0px diff).
 */
export const OrbitalSignalSigil: React.FC<OrbitalSignalSigilProps> = ({
  tier,
  subTier = 0,
  progressPercent = 0,
  size = 64,
  ascensionTriggerId = 0,
  isPreview = false,
  showPips = true,
  ariaLabel,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const reducedMotion = useReducedMotionSafe();
  const [compassLocked, setCompassLocked] = useState(false);
  const [burstActive, setBurstActive] = useState(false);
  const [morphing, setMorphing] = useState(false);

  const initialTriggerRef = useRef(ascensionTriggerId);
  const prevTierRef = useRef(tier);

  const spec = ORBITAL_SIGIL_SPECS[tier];
  const theme = spec.theme;
  const strokeScale = getSigilStrokeScale(size);

  // Ephemeral 350ms tier morph transition when switching preview tiers
  useEffect(() => {
    if (prevTierRef.current !== tier) {
      prevTierRef.current = tier;
      if (!reducedMotion) {
        setMorphing(true);
        const timer = window.setTimeout(() => setMorphing(false), PREVIEW_MORPH_DURATION_MS);
        return () => window.clearTimeout(timer);
      }
    }
    return undefined;
  }, [tier, reducedMotion]);

  // Real ascension burst (1.2s): fires ONLY when ascensionTriggerId increments from a real crossing
  useEffect(() => {
    if (isPreview || reducedMotion) return undefined;
    if (ascensionTriggerId > 0 && ascensionTriggerId !== initialTriggerRef.current) {
      initialTriggerRef.current = ascensionTriggerId;
      setBurstActive(true);
      const timer = window.setTimeout(() => setBurstActive(false), ASCENSION_BURST_DURATION_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [ascensionTriggerId, isPreview, reducedMotion]);

  // Reset hover lock when leaving T4
  useEffect(() => {
    if (!spec.motion.hoverLock) {
      setCompassLocked(false);
    }
  }, [spec.motion.hoverLock]);

  const dialTicks = useMemo(
    () => (size === 32 ? [] : buildDialTickSegments(spec, subTier)),
    [spec, subTier, size],
  );
  const totemPoints = useMemo(() => buildTotemPolygonPoints(tier), [tier]);
  const totemPolyStr = useMemo(() => pointsToSvgString(totemPoints), [totemPoints]);

  const clampedPct = Math.max(0, Math.min(100, progressPercent));
  const arcCircumference = 2 * Math.PI * spec.progressArcRadius;
  const arcOffset = arcCircumference * (1 - clampedPct / 100);

  const pipSize = size === 32 ? 3.5 : size === 64 ? 5 : 6;
  const pipGap = size === 32 ? 2.5 : size === 64 ? 4 : 5;

  const handleMouseEnter = () => {
    if (spec.motion.hoverLock && !reducedMotion) {
      setCompassLocked(true);
    }
  };

  const handleMouseLeave = () => {
    if (compassLocked) {
      setCompassLocked(false);
    }
  };

  const isHoverLocked = spec.motion.hoverLock && compassLocked && !reducedMotion;

  return (
    <div
      className={`inline-flex flex-col items-center shrink-0 select-none ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      data-sigil-tier={tier}
      data-sigil-size={size}
      data-sigil-locked={isHoverLocked ? 'true' : 'false'}
      data-sigil-burst={burstActive ? 'true' : 'false'}
      style={{
        transition: reducedMotion
          ? 'none'
          : `transform ${PREVIEW_MORPH_DURATION_MS}ms cubic-bezier(0.16, 1, 0.3, 1), opacity ${PREVIEW_MORPH_DURATION_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`,
        transform: morphing ? 'scale(0.95)' : 'scale(1)',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${SIGIL_VIEWBOX} ${SIGIL_VIEWBOX}`}
        role="img"
        aria-label={
          ariaLabel ??
          `Orbital Signal Sigil Tier ${tier} (${spec.meridianRanks[subTier]}), ${clampedPct}% to next level`
        }
        className="overflow-visible block"
      >
        <defs>
          <radialGradient id={`sigil-aura-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={theme.aura} stopOpacity={theme.auraOpacity} />
            <stop offset="62%" stopColor={theme.aura} stopOpacity={theme.auraOpacity * 0.35} />
            <stop offset="100%" stopColor={theme.aura} stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`sigil-comet-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={theme.primary} stopOpacity="0" />
            <stop offset="65%" stopColor={theme.primary} stopOpacity="0.55" />
            <stop offset="100%" stopColor={theme.bright} stopOpacity="0.98" />
          </linearGradient>

          <linearGradient id={`sigil-beam-${uid}`} x1="50%" y1="50%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={theme.primary} stopOpacity="0.34" />
            <stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* 1. Core Aura (tier-remapped, opacity scales T1 -> T5) */}
        <circle cx={SIGIL_CENTER} cy={SIGIL_CENTER} r={44} fill={`url(#sigil-aura-${uid})`} />

        {/* 2. Subtle inner dial plate */}
        <circle
          cx={SIGIL_CENTER}
          cy={SIGIL_CENTER}
          r={spec.dialTickOuterR + 0.8}
          fill={theme.surfaceTint}
        />

        {/* 3. T4 Beam Sweep Wedge (6s exact cycle, pauses dead still on hover lock) */}
        {spec.motion.beamSweepPeriodSeconds !== null && (
          <g
            className={reducedMotion ? undefined : 'sigil-spin-cw'}
            style={
              reducedMotion
                ? undefined
                : {
                    transformOrigin: '50px 50px',
                    animationDuration: `${spec.motion.beamSweepPeriodSeconds}s`,
                    animationPlayState: isHoverLocked ? 'paused' : 'running',
                  }
            }
          >
            <path
              d={`M ${SIGIL_CENTER} ${SIGIL_CENTER} L ${SIGIL_CENTER} ${SIGIL_CENTER - spec.dialTickOuterR} A ${spec.dialTickOuterR} ${spec.dialTickOuterR} 0 0 1 ${(SIGIL_CENTER + spec.dialTickOuterR * Math.sin(Math.PI / 4)).toFixed(2)} ${(SIGIL_CENTER - spec.dialTickOuterR * Math.cos(Math.PI / 4)).toFixed(2)} Z`}
              fill={`url(#sigil-beam-${uid})`}
            />
          </g>
        )}

        {/* 4. Circular Dial with Deliberately Specified Tick Marks (omitted at 32px mini per spec) */}
        {dialTicks.length > 0 && (
          <g stroke={theme.track} strokeLinecap="butt">
            {dialTicks.map((tick, idx) => (
              <line
                key={tick.id}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={idx % 4 === 0 ? theme.primary : theme.track}
                strokeOpacity={idx % 4 === 0 ? 0.65 : 0.85}
                strokeWidth={(idx % 4 === 0 ? 1.15 : 0.75) * strokeScale}
              />
            ))}
          </g>
        )}

        {/* 5. Progress Arc Track & Live XP Arc */}
        <circle
          cx={SIGIL_CENTER}
          cy={SIGIL_CENTER}
          r={spec.progressArcRadius}
          fill="none"
          stroke={theme.track}
          strokeWidth={spec.progressArcStroke * strokeScale}
        />
        {clampedPct > 0 && (
          <circle
            cx={SIGIL_CENTER}
            cy={SIGIL_CENTER}
            r={spec.progressArcRadius}
            fill="none"
            stroke={theme.primary}
            strokeWidth={spec.progressArcStroke * strokeScale}
            strokeDasharray={arcCircumference}
            strokeDashoffset={arcOffset}
            strokeLinecap="butt"
            transform={`rotate(-90 ${SIGIL_CENTER} ${SIGIL_CENTER})`}
            style={{
              transition: reducedMotion
                ? 'none'
                : 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1), stroke 350ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        )}

        {/* 6. Outer Orbit Rings (exact periods & directions per §12) */}
        {spec.rings.map((ring) => (
          <g
            key={ring.id}
            className={
              reducedMotion
                ? undefined
                : ring.direction === 'cw'
                  ? 'sigil-spin-cw'
                  : 'sigil-spin-ccw'
            }
            style={
              reducedMotion
                ? undefined
                : {
                    transformOrigin: '50px 50px',
                    animationDuration: `${ring.periodSeconds}s`,
                  }
            }
          >
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={ring.radius}
              fill="none"
              stroke={theme.primary}
              strokeOpacity={ring.dashed ? 0.72 : 0.48}
              strokeWidth={ring.strokeWidth * strokeScale}
              strokeDasharray={ring.dashed ? ring.dashArray : undefined}
            />
            {/* Small orbital node tick on solid ring so rotation is visibly perceptible */}
            {!ring.dashed && size !== 32 && (
              <circle
                cx={SIGIL_CENTER}
                cy={SIGIL_CENTER - ring.radius}
                r={1.05 * strokeScale}
                fill={theme.bright}
                fillOpacity={0.85}
              />
            )}
          </g>
        ))}

        {/* 7. Satellites & T5 Outermost Comet (exact orbital periods per §12) */}
        {spec.satellites.map((sat) => {
          const rad = (sat.startAngleDeg * Math.PI) / 180;
          const sx = SIGIL_CENTER + Math.cos(rad) * sat.orbitRadius;
          const sy = SIGIL_CENTER + Math.sin(rad) * sat.orbitRadius;
          const trailDeg = sat.trailArcDeg ?? 48;
          const trailStart = sat.direction === 'cw' ? sat.startAngleDeg - trailDeg : sat.startAngleDeg + trailDeg;

          return (
            <g
              key={sat.id}
              className={
                reducedMotion
                  ? undefined
                  : sat.direction === 'cw'
                    ? 'sigil-spin-cw'
                    : 'sigil-spin-ccw'
              }
              style={
                reducedMotion
                  ? undefined
                  : {
                      transformOrigin: '50px 50px',
                      animationDuration: `${sat.periodSeconds}s`,
                    }
              }
            >
              {sat.isComet && (
                <path
                  d={describeSvgArc(SIGIL_CENTER, SIGIL_CENTER, sat.orbitRadius, trailStart, sat.startAngleDeg)}
                  fill="none"
                  stroke={`url(#sigil-comet-${uid})`}
                  strokeWidth={2.3 * strokeScale}
                  strokeLinecap="round"
                />
              )}
              <circle
                cx={sx}
                cy={sy}
                r={sat.bodyRadius * (size === 32 ? 1.18 : 1)}
                fill={sat.isComet ? theme.bright : theme.primary}
                stroke={theme.deep}
                strokeWidth={0.6 * strokeScale}
              />
            </g>
          );
        })}

        {/* 8. Periodic Idle Ripple (T3 8s ping ripple / T5 5s shockwave ripple — transform + opacity ONLY) */}
        {!reducedMotion && spec.motion.ripplePeriodSeconds !== null && (
          <circle
            cx={SIGIL_CENTER}
            cy={SIGIL_CENTER}
            r={spec.coreOuterRadius + 1}
            fill="none"
            stroke={spec.motion.rippleKind === 'shockwave' ? theme.bright : theme.primary}
            strokeWidth={(spec.motion.rippleKind === 'shockwave' ? 1.5 : 1.0) * strokeScale}
            className="sigil-ripple"
            style={{
              transformOrigin: '50px 50px',
              animationDuration: `${spec.motion.ripplePeriodSeconds}s`,
            }}
          />
        )}

        {/* 9. Central Core Totem Glyph (Unique per tier) */}
        <g
          className={
            reducedMotion
              ? undefined
              : spec.motion.coreBehavior === 'pulse'
                ? 'sigil-pulse'
                : spec.motion.coreBehavior === 'breathe'
                  ? 'sigil-breathe'
                  : 'sigil-spin-cw'
          }
          style={
            reducedMotion
              ? undefined
              : {
                  transformOrigin: '50px 50px',
                  animationDuration: `${spec.motion.corePeriodSeconds}s`,
                  animationPlayState: isHoverLocked ? 'paused' : 'running',
                }
          }
        >
          {tier === 1 && (
            <>
              <circle
                cx={SIGIL_CENTER}
                cy={SIGIL_CENTER}
                r={spec.coreOuterRadius}
                fill={theme.primary}
                fillOpacity={0.28}
                stroke={theme.primary}
                strokeWidth={1.3 * strokeScale}
              />
              <circle cx={SIGIL_CENTER} cy={SIGIL_CENTER} r={2.4} fill={theme.bright} />
            </>
          )}

          {tier === 2 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={theme.primary}
                fillOpacity={0.22}
                stroke={theme.primary}
                strokeWidth={1.35 * strokeScale}
                strokeLinejoin="miter"
              />
              <circle cx={SIGIL_CENTER} cy={SIGIL_CENTER} r={2.6} fill={theme.bright} />
            </>
          )}

          {tier === 3 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={theme.primary}
                fillOpacity={0.28}
                stroke={theme.bright}
                strokeWidth={1.15 * strokeScale}
                strokeLinejoin="miter"
              />
              <circle cx={SIGIL_CENTER} cy={SIGIL_CENTER} r={2.4} fill={theme.bright} />
            </>
          )}

          {tier === 4 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={theme.primary}
                fillOpacity={isHoverLocked ? 0.42 : 0.26}
                stroke={isHoverLocked ? theme.bright : theme.primary}
                strokeWidth={1.15 * strokeScale}
                strokeLinejoin="miter"
              />
              <circle
                cx={SIGIL_CENTER}
                cy={SIGIL_CENTER}
                r={2.8}
                fill={theme.bright}
                stroke={theme.deep}
                strokeWidth={0.7}
              />
            </>
          )}

          {tier === 5 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={theme.primary}
                fillOpacity={0.32}
                stroke={theme.bright}
                strokeWidth={1.05 * strokeScale}
                strokeLinejoin="miter"
              />
              <circle
                cx={SIGIL_CENTER}
                cy={SIGIL_CENTER}
                r={4.2}
                fill={theme.deep}
                stroke={theme.bright}
                strokeWidth={1.15 * strokeScale}
              />
              <circle cx={SIGIL_CENTER} cy={SIGIL_CENTER} r={2.0} fill={theme.bright} />
            </>
          )}
        </g>

        {/* T4 Bearing Lock Reticle Indicator (visible only while compass is locked on hover) */}
        {isHoverLocked && (
          <g stroke={theme.bright} strokeWidth={1.1 * strokeScale} opacity={0.95}>
            <line x1={SIGIL_CENTER} y1={SIGIL_CENTER - 20} x2={SIGIL_CENTER} y2={SIGIL_CENTER - 16} />
            <line x1={SIGIL_CENTER} y1={SIGIL_CENTER + 16} x2={SIGIL_CENTER} y2={SIGIL_CENTER + 20} />
            <line x1={SIGIL_CENTER - 20} y1={SIGIL_CENTER} x2={SIGIL_CENTER - 16} y2={SIGIL_CENTER} />
            <line x1={SIGIL_CENTER + 16} y1={SIGIL_CENTER} x2={SIGIL_CENTER + 20} y2={SIGIL_CENTER} />
          </g>
        )}

        {/* 10. Real Ascension Burst (1.2s, fires ONLY on real level/tier crossing) */}
        {burstActive && !reducedMotion && (
          <g>
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={14}
              fill="none"
              stroke={theme.bright}
              strokeWidth={2.2}
              className="sigil-ascension-ring"
              style={{ transformOrigin: '50px 50px' }}
            />
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={14}
              fill="none"
              stroke={theme.primary}
              strokeWidth={1.5}
              className="sigil-ascension-ring"
              style={{ transformOrigin: '50px 50px', animationDelay: '180ms' }}
            />
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={12}
              fill={theme.bright}
              className="sigil-ascension-flash"
              style={{ transformOrigin: '50px 50px' }}
            />
          </g>
        )}
      </svg>

      {/* Tier Pips Beneath Icon — one pip per tier, lit up to current tier */}
      {showPips && (
        <div
          className="flex items-center justify-center"
          style={{ gap: `${pipGap}px`, marginTop: size === 32 ? '3px' : '6px' }}
          aria-hidden="true"
        >
          {SIGIL_TIERS.map((pipTier) => {
            const lit = pipTier <= tier;
            return (
              <span
                key={pipTier}
                style={{
                  width: `${pipSize}px`,
                  height: `${pipSize}px`,
                  transform: 'rotate(45deg)',
                  backgroundColor: lit ? theme.pip : 'transparent',
                  border: `1px solid ${lit ? theme.bright : 'var(--border-strong)'}`,
                  opacity: lit ? 1 : 0.45,
                  transition: reducedMotion
                    ? 'none'
                    : `background-color 240ms cubic-bezier(0.16, 1, 0.3, 1) ${burstActive ? pipTier * 150 : 0}ms, opacity 240ms cubic-bezier(0.16, 1, 0.3, 1)`,
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Ephemeral Tier Preview Switcher (T1 -> T5 -> LIVE, never mutates data)     */
/* -------------------------------------------------------------------------- */
export interface SigilPreviewControlProps {
  liveTier: SigilTier;
  previewTier: SigilTier | null;
  onChange: (next: SigilTier | null) => void;
  className?: string;
}

export const SigilPreviewControl: React.FC<SigilPreviewControlProps> = ({
  liveTier,
  previewTier,
  onChange,
  className = '',
}) => {
  const cycleNext = () => {
    playInterfaceSound('toggle');
    if (previewTier === null) {
      onChange(1);
    } else if (previewTier < 5) {
      onChange((previewTier + 1) as SigilTier);
    } else {
      onChange(null);
    }
  };

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1.5 p-1.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] ${className}`}
      role="group"
      aria-label="Orbital Signal Sigil tier preview"
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] px-1.5">
        Sigil Preview
      </span>
      {SIGIL_TIERS.map((t) => {
        const selected = previewTier === t;
        const theme = ORBITAL_SIGIL_SPECS[t].theme;
        return (
          <button
            key={t}
            type="button"
            onClick={() => {
              playInterfaceSound('toggle');
              onChange(t);
            }}
            aria-pressed={selected}
            className="min-h-[28px] px-2 font-mono text-[11px] font-semibold chamfer-xs border transition-colors cursor-pointer"
            style={
              selected
                ? {
                    borderColor: theme.primary,
                    backgroundColor: theme.surfaceTint,
                    color: theme.primary,
                  }
                : {
                    borderColor: 'transparent',
                    color: 'var(--ink-secondary)',
                  }
            }
          >
            T{t}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => {
          playInterfaceSound('toggle');
          onChange(null);
        }}
        aria-pressed={previewTier === null}
        className={`min-h-[28px] px-2 font-mono text-[11px] font-semibold chamfer-xs border transition-colors cursor-pointer ${
          previewTier === null
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
            : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
        }`}
      >
        LIVE (T{liveTier})
      </button>
      <button
        type="button"
        onClick={cycleNext}
        className="min-h-[28px] px-2 font-mono text-[10px] uppercase tracking-[0.08em] chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer"
      >
        Cycle
      </button>
    </div>
  );
};
