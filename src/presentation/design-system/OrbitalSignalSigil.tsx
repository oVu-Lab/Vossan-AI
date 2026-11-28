import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ASCENSION_BURST_DURATION_MS,
  buildCrestInnerPolygon,
  buildCrestOuterPolygon,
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
  /** Sub-tier 0 or 1 */
  subTier?: 0 | 1;
  /** Progress toward next level (0..100) rendered as an integrated outer arc gauge */
  progressPercent?: number;
  /** Shared component scaled across 144px showcase, 96px hero, 64px profile, and 32px mini */
  size?: SigilSize;
  /** Monotonically increasing trigger ID from real level/tier crossing in AppContext */
  ascensionTriggerId?: number;
  /** Set true when rendering an ephemeral preview so ascension bursts are suppressed */
  isPreview?: boolean;
  /** Show the 5 diamond tier pips beneath the insignia */
  showPips?: boolean;
  /** Optional accessible label */
  ariaLabel?: string;
  className?: string;
}

/**
 * Meridian Celestial Insignia — Unified 5-Tier Animated Progression System.
 *
 * Combines sculpted metallic/crystalline silhouettes with escalating GPU-composited
 * dynamic motion across T1 -> T5:
 * - Layered rotating energy rings (CW & CCW at distinct speeds)
 * - Travelling orbital satellites & T5 blazing solar comet with tapered gradient trail
 * - Periodic harmonic ping ripple (T3) & solar shockwave ripple (T5)
 * - Rotating 6s radar beam sweep + hover bearing lock (T4)
 * - Metallic sheen sweep across faceted bevel plates (T2-T5 on >=64px)
 * - Size-aware detail scaling (32px mini stays ultra-crisp, 96px/144px showcase full depth)
 * - Full `prefers-reduced-motion` static fallback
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
  const [hovered, setHovered] = useState(false);
  const [burstActive, setBurstActive] = useState(false);
  const [morphing, setMorphing] = useState(false);

  const initialTriggerRef = useRef(ascensionTriggerId);
  const prevTierRef = useRef(tier);

  const spec = ORBITAL_SIGIL_SPECS[tier];
  const strokeScale = getSigilStrokeScale(size);
  const isMini = size === 32;
  const isShowcase = size >= 96;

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

  const outerPoints = useMemo(() => buildCrestOuterPolygon(tier), [tier]);
  const innerPoints = useMemo(() => buildCrestInnerPolygon(tier), [tier]);
  const totemPoints = useMemo(() => buildTotemPolygonPoints(tier), [tier]);

  const outerPolyStr = useMemo(() => pointsToSvgString(outerPoints), [outerPoints]);
  const innerPolyStr = useMemo(() => pointsToSvgString(innerPoints), [innerPoints]);
  const totemPolyStr = useMemo(() => pointsToSvgString(totemPoints), [totemPoints]);

  const clampedPct = Math.max(0, Math.min(100, progressPercent));
  const arcCircumference = 2 * Math.PI * spec.progressArcRadius;
  const arcOffset = arcCircumference * (1 - clampedPct / 100);

  const isHoverLocked = spec.motion.hoverLock && hovered && !reducedMotion;

  const pipSize = isMini ? 3.5 : size === 64 ? 5 : size === 144 ? 7 : 6;
  const pipGap = isMini ? 2.5 : size === 64 ? 4 : size === 144 ? 6 : 5;

  // At 32px mini, keep only the outermost ring for subtle clean motion without visual clutter
  const visibleRings = isMini ? spec.rings.slice(-1) : spec.rings;
  // At 32px mini, show at most 1 signature satellite (or the comet on T5)
  const visibleSatellites = isMini
    ? spec.satellites.length > 0
      ? [spec.satellites[spec.satellites.length - 1]]
      : []
    : spec.satellites;

  return (
    <div
      className={`sigil-tier-${tier} inline-flex flex-col items-center shrink-0 select-none ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      data-sigil-tier={tier}
      data-sigil-size={size}
      data-sigil-silhouette={spec.silhouetteKind}
      data-sigil-hovered={hovered ? 'true' : 'false'}
      data-sigil-locked={isHoverLocked ? 'true' : 'false'}
      data-sigil-burst={burstActive ? 'true' : 'false'}
      style={{
        transition: reducedMotion
          ? 'none'
          : `transform ${PREVIEW_MORPH_DURATION_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`,
        transform: morphing ? 'scale(0.94)' : hovered && !reducedMotion ? 'scale(1.035)' : 'scale(1)',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${SIGIL_VIEWBOX} ${SIGIL_VIEWBOX}`}
        role="img"
        aria-label={
          ariaLabel ??
          `Meridian Tier ${tier} Insignia (${spec.meridianRanks[subTier]} — ${spec.totemName}), ${clampedPct}% to next level`
        }
        className="overflow-visible block"
      >
        <defs>
          {/* Ambient radial aura */}
          <radialGradient id={`insig-aura-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--sigil-aura)" stopOpacity={hovered ? Math.min(0.48, spec.theme.auraOpacity + 0.1) : spec.theme.auraOpacity} />
            <stop offset="58%" stopColor="var(--sigil-aura)" stopOpacity={spec.theme.auraOpacity * 0.32} />
            <stop offset="100%" stopColor="var(--sigil-aura)" stopOpacity="0" />
          </radialGradient>

          {/* 3-Stop Metallic Bevel Gradient */}
          <linearGradient id={`insig-metal-${uid}`} x1="12%" y1="6%" x2="88%" y2="94%">
            <stop offset="0%" stopColor="var(--sigil-metal-hi)" />
            <stop offset="48%" stopColor="var(--sigil-metal-mid)" />
            <stop offset="100%" stopColor="var(--sigil-metal-lo)" />
          </linearGradient>

          {/* Deep Recessed Obsidian-Jewel Chamber Gradient */}
          <radialGradient id={`insig-chamber-${uid}`} cx="42%" cy="36%" r="65%">
            <stop offset="0%" stopColor="var(--sigil-chamber-hi)" />
            <stop offset="100%" stopColor="var(--sigil-chamber-lo)" />
          </radialGradient>

          {/* Crystalline Facet Gradient */}
          <linearGradient id={`insig-crystal-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="var(--sigil-facet-light)" />
            <stop offset="52%" stopColor="var(--sigil-facet-mid)" />
            <stop offset="100%" stopColor="var(--sigil-facet-dark)" />
          </linearGradient>

          {/* T5 Blazing Comet Gradient */}
          <linearGradient id={`insig-comet-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--sigil-primary)" stopOpacity="0" />
            <stop offset="58%" stopColor="var(--sigil-primary)" stopOpacity="0.6" />
            <stop offset="100%" stopColor="var(--sigil-specular)" stopOpacity="0.98" />
          </linearGradient>

          {/* T4 Radar Beam Sweep Gradient */}
          <linearGradient id={`insig-beam-${uid}`} x1="50%" y1="50%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--sigil-primary)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--sigil-primary)" stopOpacity="0" />
          </linearGradient>

          {/* Clip path for animated metallic sheen sweep */}
          <clipPath id={`insig-clip-${uid}`}>
            <polygon points={outerPolyStr} />
          </clipPath>
        </defs>

        {/* 1. Ambient Radiant Aura */}
        <circle cx={SIGIL_CENTER} cy={SIGIL_CENTER} r={47} fill={`url(#insig-aura-${uid})`} />

        {/* 2. Integrated Calibrated XP Progress Arc (outer energy rail — never distorts crest silhouette) */}
        {!isMini && (
          <>
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={spec.progressArcRadius}
              fill="none"
              stroke="var(--sigil-track)"
              strokeWidth={1.35 * strokeScale}
            />
            {clampedPct > 0 && (
              <circle
                cx={SIGIL_CENTER}
                cy={SIGIL_CENTER}
                r={spec.progressArcRadius}
                fill="none"
                stroke="var(--sigil-primary)"
                strokeOpacity={0.85}
                strokeWidth={1.65 * strokeScale}
                strokeDasharray={arcCircumference}
                strokeDashoffset={arcOffset}
                strokeLinecap="round"
                transform={`rotate(-90 ${SIGIL_CENTER} ${SIGIL_CENTER})`}
                style={{
                  transition: reducedMotion
                    ? 'none'
                    : 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            )}
          </>
        )}

        {/* 3. Layered Rotating Orbital Energy Rings (tier-specific speeds & directions) */}
        {visibleRings.map((ring) => (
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
                    animationPlayState: isHoverLocked ? 'paused' : 'running',
                  }
            }
          >
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={ring.radius}
              fill="none"
              stroke="var(--sigil-primary)"
              strokeOpacity={ring.dashed ? 0.72 : 0.45}
              strokeWidth={ring.strokeWidth * strokeScale}
              strokeDasharray={ring.dashed ? ring.dashArray : undefined}
            />
            {/* Orbital bearing node so solid ring rotation is visibly legible */}
            {!ring.dashed && !isMini && (
              <circle
                cx={SIGIL_CENTER}
                cy={SIGIL_CENTER - ring.radius}
                r={1.35 * strokeScale}
                fill="var(--sigil-specular)"
                fillOpacity={0.92}
              />
            )}
          </g>
        ))}

        {/* 4. Periodic Energy Ripple (T3 7s harmonic ping / T5 4.8s solar shockwave) */}
        {!reducedMotion && !isMini && spec.motion.ripplePeriodSeconds !== null && (
          <circle
            cx={SIGIL_CENTER}
            cy={SIGIL_CENTER}
            r={18}
            fill="none"
            stroke={spec.motion.rippleKind === 'shockwave' ? 'var(--sigil-bright)' : 'var(--sigil-primary)'}
            strokeWidth={(spec.motion.rippleKind === 'shockwave' ? 1.7 : 1.15) * strokeScale}
            className="sigil-ripple"
            style={{
              transformOrigin: '50px 50px',
              animationDuration: `${spec.motion.ripplePeriodSeconds}s`,
            }}
          />
        )}

        {/* 5. Sculpted Outer Metallic Bevel Silhouette */}
        <polygon
          points={outerPolyStr}
          fill={`url(#insig-metal-${uid})`}
          stroke="var(--sigil-primary)"
          strokeOpacity={0.85}
          strokeWidth={1.45 * strokeScale}
          strokeLinejoin="miter"
        />

        {/* Animated Diagonal Metallic Sheen Sweep (T2-T5 on >=64px) */}
        {!reducedMotion && !isMini && spec.motion.hasSheenSweep && (
          <g clipPath={`url(#insig-clip-${uid})`}>
            <rect
              x={0}
              y={0}
              width={32}
              height={100}
              fill="var(--sigil-specular)"
              className="sigil-sheen"
            />
          </g>
        )}

        {/* 6. Deep Recessed Obsidian-Jewel Chamber */}
        <polygon
          points={innerPolyStr}
          fill={`url(#insig-chamber-${uid})`}
          stroke="var(--sigil-bright)"
          strokeOpacity={0.48}
          strokeWidth={1.0 * strokeScale}
          strokeLinejoin="miter"
        />

        {/* 7. T4 Rotating Radar Beam Sweep Wedge (6s cycle, locks dead-still on hover) */}
        {!isMini && spec.motion.beamSweepPeriodSeconds !== null && (
          <g
            clipPath={`url(#insig-clip-${uid})`}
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
              d={`M 50 50 L 50 18 A 32 32 0 0 1 73 27 Z`}
              fill={`url(#insig-beam-${uid})`}
            />
          </g>
        )}

        {/* 8. Tier-Specific Architectural Interior Framing (omitted at 32px for crispness) */}
        {!isMini && tier === 1 && (
          <g stroke="var(--sigil-primary)" strokeOpacity={0.45} strokeWidth={0.95}>
            <line x1={50} y1={20} x2={50} y2={80} />
            <line x1={35} y1={46} x2={65} y2={46} />
          </g>
        )}

        {!isMini && tier === 2 && (
          <g fill="none" stroke="var(--sigil-facet-light)" strokeLinecap="square" strokeLinejoin="miter">
            <polyline points="30,41 50,27 70,41" strokeWidth={2.2} strokeOpacity={0.92} />
            <polyline points="35,62 50,72 65,62" strokeWidth={1.6} strokeOpacity={0.62} />
          </g>
        )}

        {!isMini && tier === 3 && (
          <g>
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={23}
              fill="none"
              stroke="var(--sigil-primary)"
              strokeOpacity={0.5}
              strokeWidth={1.0}
              strokeDasharray={subTier === 1 ? '4 2.5' : '6 3.5'}
            />
            {isShowcase &&
              [
                [50, 21],
                [74, 35.5],
                [74, 64.5],
                [50, 79],
                [26, 64.5],
                [26, 35.5],
              ].map(([cx, cy], idx) => (
                <circle key={idx} cx={cx} cy={cy} r={1.25} fill="var(--sigil-specular)" fillOpacity={0.8} />
              ))}
          </g>
        )}

        {!isMini && tier === 4 && (
          <g stroke="var(--sigil-facet-light)" strokeWidth={1.25} strokeOpacity={0.85}>
            <line x1={50} y1={13} x2={50} y2={21} />
            <line x1={50} y1={79} x2={50} y2={87} />
            <line x1={13} y1={50} x2={21} y2={50} />
            <line x1={79} y1={50} x2={87} y2={50} />
          </g>
        )}

        {!isMini && tier === 5 && (
          <g fill="none" stroke="var(--sigil-facet-light)" strokeOpacity={0.5} strokeWidth={1.05}>
            {/* Subtle architectural crown ribs & lower sovereign brace */}
            <polyline points="35,63 50,74 65,63" strokeLinecap="square" strokeLinejoin="miter" />
          </g>
        )}

        {/* 9. Anchored Upright Crystalline Center Emblem (ZERO center spinning — alive via prism glow, luster & zenith levitation) */}
        <g>
          {/* Tier 1: Two-Tone Cut Compass Needle */}
          {tier === 1 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={`url(#insig-crystal-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.85 * strokeScale}
              />
              <polygon points="50,24 57.5,46 50,74" fill="var(--sigil-chamber-lo)" fillOpacity={0.32} />
            </>
          )}

          {/* Tier 2: Faceted Emerald-Teal Crystal + Mini Chevron */}
          {tier === 2 && (
            <>
              {isMini && (
                <polyline
                  points="30,41 50,26 70,41"
                  fill="none"
                  stroke="var(--sigil-facet-light)"
                  strokeWidth={3.2}
                />
              )}
              <polygon
                points={totemPolyStr}
                fill={`url(#insig-crystal-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.9 * strokeScale}
              />
              <polygon points="50,33 62,50 50,67" fill="var(--sigil-chamber-lo)" fillOpacity={0.28} />
              {/* Living crystal luster facet */}
              <polygon
                points="50,33 38,50 50,50"
                fill="var(--sigil-specular)"
                className={reducedMotion ? undefined : 'sigil-luster'}
                style={reducedMotion ? { opacity: 0.28 } : { animationDuration: `${spec.motion.corePeriodSeconds}s` }}
              />
            </>
          )}

          {/* Tier 3: Upright Faceted 4-Point Astrolabe Cross */}
          {tier === 3 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={`url(#insig-crystal-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.9 * strokeScale}
              />
              {/* Alternating shadow facets on each star blade */}
              <polygon points="50,28 55.1,44.9 50,50" fill="var(--sigil-chamber-lo)" fillOpacity={0.32} />
              <polygon points="72,50 55.1,55.1 50,50" fill="var(--sigil-chamber-lo)" fillOpacity={0.32} />
              <polygon points="50,72 44.9,55.1 50,50" fill="var(--sigil-chamber-lo)" fillOpacity={0.32} />
              <polygon points="28,50 44.9,44.9 50,50" fill="var(--sigil-chamber-lo)" fillOpacity={0.32} />
            </>
          )}

          {/* Tier 4: Upright 8-Point Meridian Compass Rose */}
          {tier === 4 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={`url(#insig-crystal-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={(isHoverLocked ? 1.25 : 0.85) * strokeScale}
              />
              <polygon points="50,27.5 54.6,45.4 50,50" fill="var(--sigil-chamber-lo)" fillOpacity={0.3} />
              <polygon points="72.5,50 54.6,54.6 50,50" fill="var(--sigil-chamber-lo)" fillOpacity={0.3} />
              <polygon points="50,72.5 45.4,54.6 50,50" fill="var(--sigil-chamber-lo)" fillOpacity={0.3} />
              <polygon points="27.5,50 45.4,45.4 50,50" fill="var(--sigil-chamber-lo)" fillOpacity={0.3} />
            </>
          )}

          {/* Tier 5: Crowned Sovereign Meridian Obelisk + Sculpted Ascending Wing Blades + Levitating Zenith Keystone */}
          {tier === 5 && (
            <>
              {/* Left & Right Sculpted Ascending Wing Blades */}
              <polygon
                points="27,37 40,46 38.5,60 29,51"
                fill={`url(#insig-crystal-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.8 * strokeScale}
              />
              <polygon
                points="27,37 35,48 29,51"
                fill="var(--sigil-chamber-lo)"
                fillOpacity={0.28}
              />
              <polygon
                points="73,37 60,46 61.5,60 71,51"
                fill={`url(#insig-crystal-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.8 * strokeScale}
              />
              <polygon
                points="73,37 65,48 71,51"
                fill="var(--sigil-chamber-lo)"
                fillOpacity={0.34}
              />

              {/* Central Upright Sovereign Meridian Obelisk */}
              <polygon
                points={totemPolyStr}
                fill={`url(#insig-crystal-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.95 * strokeScale}
              />
              {/* Right bevel shadow facet for razor-sharp 3D obelisk ridge */}
              <polygon
                points="50,26 57,46 54.5,67 50,76"
                fill="var(--sigil-chamber-lo)"
                fillOpacity={0.32}
              />

              {/* Levitating Zenith Crown Keystone above Obelisk Tip */}
              <g
                className={reducedMotion ? undefined : 'sigil-float'}
                style={reducedMotion ? undefined : { animationDuration: `${spec.motion.corePeriodSeconds}s` }}
              >
                <polygon
                  points="50,15 53.6,19.8 50,24.2 46.4,19.8"
                  fill="var(--sigil-specular)"
                  stroke="var(--sigil-primary)"
                  strokeWidth={0.75 * strokeScale}
                />
              </g>
            </>
          )}

          {/* Living Specular Prism Core (pulses with internal energy while emblem stays anchored) */}
          <polygon
            points={
              tier === 1
                ? '50,41.5 54,46 50,50.5 46,46'
                : tier === 5
                  ? '50,41 54.2,47.5 50,54 45.8,47.5'
                  : '50,45.5 54.5,50 50,54.5 45.5,50'
            }
            fill="var(--sigil-specular)"
            className={reducedMotion ? undefined : 'sigil-glow-pulse'}
            style={
              reducedMotion
                ? undefined
                : {
                    transformOrigin: tier === 1 ? '50px 46px' : tier === 5 ? '50px 47.5px' : '50px 50px',
                    animationDuration: `${spec.motion.corePeriodSeconds}s`,
                    animationPlayState: isHoverLocked ? 'paused' : 'running',
                  }
            }
          />
        </g>

        {/* 10. Travelling Orbital Satellites & T5 Blazing Solar Comet */}
        {visibleSatellites.map((sat) => {
          const rad = (sat.startAngleDeg * Math.PI) / 180;
          const sx = SIGIL_CENTER + Math.cos(rad) * sat.orbitRadius;
          const sy = SIGIL_CENTER + Math.sin(rad) * sat.orbitRadius;
          const trailDeg = sat.trailArcDeg ?? 52;
          const trailStart =
            sat.direction === 'cw' ? sat.startAngleDeg - trailDeg : sat.startAngleDeg + trailDeg;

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
                      animationPlayState: isHoverLocked ? 'paused' : 'running',
                    }
              }
            >
              {sat.isComet && (
                <path
                  d={describeSvgArc(SIGIL_CENTER, SIGIL_CENTER, sat.orbitRadius, trailStart, sat.startAngleDeg)}
                  fill="none"
                  stroke={`url(#insig-comet-${uid})`}
                  strokeWidth={2.5 * strokeScale}
                  strokeLinecap="round"
                />
              )}
              <circle
                cx={sx}
                cy={sy}
                r={sat.bodyRadius * (isMini ? 1.15 : 1)}
                fill={sat.isComet ? 'var(--sigil-specular)' : 'var(--sigil-bright)'}
                stroke="var(--sigil-chamber-lo)"
                strokeWidth={0.65 * strokeScale}
              />
            </g>
          );
        })}

        {/* 11. T4 Signature Hover Bearing Lock Target Reticle */}
        {isHoverLocked && (
          <g stroke="var(--sigil-specular)" strokeWidth={1.6 * strokeScale} opacity={0.96}>
            <line x1={50} y1={18} x2={50} y2={24} />
            <line x1={50} y1={76} x2={50} y2={82} />
            <line x1={18} y1={50} x2={24} y2={50} />
            <line x1={76} y1={50} x2={82} y2={50} />
          </g>
        )}

        {/* 12. Real Level-Up Ascension Burst */}
        {burstActive && !reducedMotion && (
          <g>
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={16}
              fill="none"
              stroke="var(--sigil-specular)"
              strokeWidth={2.2}
              className="sigil-ascension-ring"
              style={{ transformOrigin: '50px 50px' }}
            />
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={16}
              fill="none"
              stroke="var(--sigil-primary)"
              strokeWidth={1.5}
              className="sigil-ascension-ring"
              style={{ transformOrigin: '50px 50px', animationDelay: '180ms' }}
            />
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={12}
              fill="var(--sigil-specular)"
              className="sigil-ascension-flash"
              style={{ transformOrigin: '50px 50px' }}
            />
          </g>
        )}
      </svg>

      {/* Tier Pips Beneath Insignia */}
      {showPips && (
        <div
          className="flex items-center justify-center"
          style={{ gap: `${pipGap}px`, marginTop: isMini ? '3px' : '5px' }}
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
                  backgroundColor: lit ? 'var(--sigil-pip)' : 'transparent',
                  border: `1px solid ${lit ? 'var(--sigil-primary)' : 'var(--border-strong)'}`,
                  opacity: lit ? 1 : 0.45,
                  transition: reducedMotion
                    ? 'none'
                    : `background-color 240ms cubic-bezier(0.16, 1, 0.3, 1) ${burstActive ? pipTier * 120 : 0}ms, opacity 240ms cubic-bezier(0.16, 1, 0.3, 1)`,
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
      className={`inline-flex flex-wrap items-center gap-1 p-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] ${className}`}
      role="group"
      aria-label="Profile level insignia preview"
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] px-1.5">
        Insignia Preview
      </span>
      {SIGIL_TIERS.map((t) => {
        const selected = previewTier === t;
        return (
          <button
            key={t}
            type="button"
            onClick={() => {
              playInterfaceSound('toggle');
              onChange(t);
            }}
            aria-pressed={selected}
            className={`sigil-tier-${t} min-h-[26px] px-2 font-mono text-[11px] font-semibold chamfer-xs border transition-colors cursor-pointer`}
            style={
              selected
                ? {
                    borderColor: 'var(--sigil-primary)',
                    backgroundColor: 'var(--sigil-track)',
                    color: 'var(--sigil-primary)',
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
        className={`min-h-[26px] px-2 font-mono text-[11px] font-semibold chamfer-xs border transition-colors cursor-pointer ${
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
        className="min-h-[26px] px-2 font-mono text-[10px] uppercase tracking-[0.08em] chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer"
      >
        Cycle
      </button>
    </div>
  );
};
