import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ASCENSION_BURST_DURATION_MS,
  buildCrestInnerPolygon,
  buildCrestOuterPolygon,
  buildTotemPolygonPoints,
  computePolygonPerimeter,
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
  /** Sub-tier 0 or 1 (adds subtle chevron/pip refinement without changing silhouette) */
  subTier?: 0 | 1;
  /** Progress toward next level (0..100) rendered along the crest perimeter */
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
  /** Show the 5 tier pips beneath the crest */
  showPips?: boolean;
  /** Optional accessible label */
  ariaLabel?: string;
  className?: string;
}

/**
 * Meridian Precision Crest System — ONE unified Profile Level emblem component scaled across
 * 96px hero, 64px profile, and 32px mini.
 *
 * Five distinct architectural silhouettes:
 * - T1 Wayfinder: Vertical Kite + Meridian Needle
 * - T2 Builder: Architectural Pentagon Shield + Twin-Bevel Chevrons
 * - T3 Architect: Chamfered Hexagon + 4-Point Astrolabe Star
 * - T4 Pathfinder: Spear-Finial Octagon + 8-Point Compass Rose (with hover bearing lock)
 * - T5 Meridian: Crowned Zenith Star-Crest + 12-Ray Sovereign Sunburst
 *
 * Uses adaptive CSS custom properties (`.sigil-tier-{1..5}`) for crisp contrast
 * in both light architectural blueprint mode and dark obsidian mode.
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
  const strokeScale = getSigilStrokeScale(size);
  const isMini = size === 32;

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

  useEffect(() => {
    if (!spec.motion.hoverLock) {
      setCompassLocked(false);
    }
  }, [spec.motion.hoverLock]);

  const outerPoints = useMemo(() => buildCrestOuterPolygon(tier), [tier]);
  const innerPoints = useMemo(() => buildCrestInnerPolygon(tier), [tier]);
  const totemPoints = useMemo(() => buildTotemPolygonPoints(tier), [tier]);

  const outerPolyStr = useMemo(() => pointsToSvgString(outerPoints), [outerPoints]);
  const innerPolyStr = useMemo(() => pointsToSvgString(innerPoints), [innerPoints]);
  const totemPolyStr = useMemo(() => pointsToSvgString(totemPoints), [totemPoints]);
  const outerPerimeter = useMemo(() => computePolygonPerimeter(outerPoints), [outerPoints]);

  const clampedPct = Math.max(0, Math.min(100, progressPercent));
  const perimeterOffset = outerPerimeter * (1 - clampedPct / 100);

  const pipSize = isMini ? 3.5 : size === 64 ? 5 : 6;
  const pipGap = isMini ? 2.5 : size === 64 ? 4 : 5;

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
      className={`sigil-tier-${tier} inline-flex flex-col items-center shrink-0 select-none ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      data-sigil-tier={tier}
      data-sigil-size={size}
      data-sigil-silhouette={spec.silhouetteKind}
      data-sigil-locked={isHoverLocked ? 'true' : 'false'}
      data-sigil-burst={burstActive ? 'true' : 'false'}
      style={{
        transition: reducedMotion
          ? 'none'
          : `transform ${PREVIEW_MORPH_DURATION_MS}ms cubic-bezier(0.16, 1, 0.3, 1), opacity ${PREVIEW_MORPH_DURATION_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`,
        transform: morphing ? 'scale(0.94)' : 'scale(1)',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${SIGIL_VIEWBOX} ${SIGIL_VIEWBOX}`}
        role="img"
        aria-label={
          ariaLabel ??
          `Meridian Tier ${tier} Crest (${spec.meridianRanks[subTier]} — ${spec.totemName}), ${clampedPct}% to next level`
        }
        className="overflow-visible block"
      >
        <defs>
          {/* Subtle controlled radial backing glow */}
          <radialGradient id={`crest-aura-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--sigil-aura)" stopOpacity={spec.theme.auraOpacity} />
            <stop offset="68%" stopColor="var(--sigil-aura)" stopOpacity={spec.theme.auraOpacity * 0.25} />
            <stop offset="100%" stopColor="var(--sigil-aura)" stopOpacity="0" />
          </radialGradient>

          {/* Metallic Bevel Plate Gradient */}
          <linearGradient id={`crest-plate-${uid}`} x1="15%" y1="5%" x2="85%" y2="95%">
            <stop offset="0%" stopColor="var(--sigil-plate-top)" />
            <stop offset="100%" stopColor="var(--sigil-plate-bottom)" />
          </linearGradient>

          {/* Faceted Two-Tone Emblem Gradient */}
          <linearGradient id={`crest-facet-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--sigil-facet-light)" />
            <stop offset="100%" stopColor="var(--sigil-facet-dark)" />
          </linearGradient>
        </defs>

        {/* 1. Ambient Aura (omitted at 32px mini for crispness) */}
        {!isMini && (
          <circle cx={SIGIL_CENTER} cy={SIGIL_CENTER} r={46} fill={`url(#crest-aura-${uid})`} />
        )}

        {/* 2. Outer Architectural Crest Silhouette Plate (complete uniform bevel rim at all XP levels) */}
        <polygon
          points={outerPolyStr}
          fill={`url(#crest-plate-${uid})`}
          stroke="var(--sigil-primary)"
          strokeOpacity={0.62}
          strokeWidth={1.9 * strokeScale}
          strokeLinejoin="miter"
        />

        {/* 3. Live XP Perimeter Progress Accent (subtle specular rail over complete bevel) */}
        {clampedPct > 0 && (
          <polygon
            points={outerPolyStr}
            fill="none"
            stroke="var(--sigil-bright)"
            strokeOpacity={0.95}
            strokeWidth={1.8 * strokeScale}
            strokeLinejoin="miter"
            strokeDasharray={outerPerimeter}
            strokeDashoffset={perimeterOffset}
            style={{
              transition: reducedMotion
                ? 'none'
                : 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        )}

        {/* 4. Inner Recessed Dark Instrument Chamber (provides high-contrast backing in BOTH themes) */}
        <polygon
          points={innerPolyStr}
          fill="var(--sigil-chamber)"
          stroke="var(--sigil-primary)"
          strokeOpacity={0.55}
          strokeWidth={1.1 * strokeScale}
          strokeLinejoin="miter"
        />

        {/* 5. Tier-Specific Architectural Sub-Frame Details (hidden at 32px mini for clean legibility) */}
        {!isMini && tier === 1 && (
          <g stroke="var(--sigil-primary)" strokeOpacity={0.42} strokeWidth={1.0}>
            <line x1={50} y1={18} x2={50} y2={82} />
            <line x1={32} y1={44} x2={68} y2={44} />
            {subTier === 1 && (
              <polygon
                points="50,15 54,20 50,25 46,20"
                fill="var(--sigil-primary)"
                fillOpacity={0.75}
                stroke="none"
              />
            )}
          </g>
        )}

        {!isMini && tier === 2 && (
          <g fill="none" stroke="var(--sigil-facet-light)" strokeLinecap="square" strokeLinejoin="miter">
            {/* Upper & Lower Architectural Building Chevrons */}
            <polyline points="28,38 50,23 72,38" strokeWidth={2.4} strokeOpacity={0.92} />
            <polyline points="32,63 50,76 68,63" strokeWidth={1.8} strokeOpacity={0.62} />
            {subTier === 1 && (
              <polyline points="34,30 50,19 66,30" strokeWidth={1.2} strokeOpacity={0.6} />
            )}
          </g>
        )}

        {!isMini && tier === 3 && (
          <g>
            {/* Astrolabe Calibration Ring inside Hexagon */}
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={26}
              fill="none"
              stroke="var(--sigil-primary)"
              strokeOpacity={0.45}
              strokeWidth={1.1}
              strokeDasharray={subTier === 1 ? '4 2.5' : '6 4'}
            />
            {/* Corner Precision Rivets */}
            {[
              [50, 15],
              [80, 32.5],
              [80, 67.5],
              [50, 85],
              [20, 67.5],
              [20, 32.5],
            ].map(([cx, cy], idx) => (
              <circle key={idx} cx={cx} cy={cy} r={1.4} fill="var(--sigil-bright)" fillOpacity={0.78} />
            ))}
          </g>
        )}

        {!isMini && tier === 4 && (
          <g>
            {/* Precision Bearing Ring */}
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={27}
              fill="none"
              stroke="var(--sigil-primary)"
              strokeOpacity={0.48}
              strokeWidth={1.2}
            />
            {/* Cardinal Finial Accent Lines */}
            <g stroke="var(--sigil-facet-light)" strokeWidth={1.3} strokeOpacity={0.85}>
              <line x1={50} y1={8} x2={50} y2={17} />
              <line x1={50} y1={83} x2={50} y2={92} />
              <line x1={8} y1={50} x2={17} y2={50} />
              <line x1={83} y1={50} x2={92} y2={50} />
            </g>
          </g>
        )}

        {!isMini && tier === 5 && (
          <g>
            {/* Sovereign Zenith Halo Ring */}
            <circle
              cx={SIGIL_CENTER}
              cy={SIGIL_CENTER}
              r={29}
              fill="none"
              stroke="var(--sigil-facet-light)"
              strokeOpacity={0.55}
              strokeWidth={1.25}
              strokeDasharray={subTier === 1 ? '5 2.5' : '8 3'}
            />
            {/* Crown Zenith Finial Jewel */}
            <polygon
              points="50,9 54,15 50,21 46,15"
              fill="var(--sigil-specular)"
              stroke="var(--sigil-primary)"
              strokeWidth={0.8}
            />
          </g>
        )}

        {/* 6. Central Signature Emblem (Bold, Faceted, High-Contrast at all sizes) */}
        <g
          className={
            reducedMotion
              ? undefined
              : spec.motion.coreBehavior === 'pulse'
                ? 'sigil-pulse'
                : spec.motion.coreBehavior === 'breathe'
                  ? 'sigil-breathe'
                  : undefined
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
          {/* Tier 1: Two-Tone Meridian Compass Needle */}
          {tier === 1 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={`url(#crest-facet-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.9 * strokeScale}
                strokeLinejoin="miter"
              />
              {/* Right-half shadow facet for 3D instrument bevel */}
              <polygon
                points="50,22 59,45 50,76"
                fill="var(--sigil-chamber)"
                fillOpacity={0.28}
              />
            </>
          )}

          {/* Tier 2: Bold Chevron + Faceted Keystone Diamond (works crisply even at 32px) */}
          {tier === 2 && (
            <>
              {isMini && (
                <polyline
                  points="28,39 50,23 72,39"
                  fill="none"
                  stroke="var(--sigil-facet-light)"
                  strokeWidth={3.4}
                  strokeLinejoin="miter"
                />
              )}
              <polygon
                points={totemPolyStr}
                fill={`url(#crest-facet-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={1.0 * strokeScale}
                strokeLinejoin="miter"
              />
              <polygon
                points="50,30 63,48 50,66"
                fill="var(--sigil-chamber)"
                fillOpacity={0.25}
              />
            </>
          )}

          {/* Tier 3: 4-Point Astrolabe Star */}
          {tier === 3 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={`url(#crest-facet-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.95 * strokeScale}
                strokeLinejoin="miter"
              />
              {/* Diagonal cross-hair facets */}
              {!isMini && (
                <g stroke="var(--sigil-chamber)" strokeOpacity={0.35} strokeWidth={0.9}>
                  <line x1={50} y1={25} x2={50} y2={75} />
                  <line x1={25} y1={50} x2={75} y2={50} />
                </g>
              )}
            </>
          )}

          {/* Tier 4: 8-Point Meridian Compass Rose */}
          {tier === 4 && (
            <polygon
              points={totemPolyStr}
              fill={`url(#crest-facet-${uid})`}
              stroke="var(--sigil-specular)"
              strokeWidth={(isHoverLocked ? 1.35 : 0.9) * strokeScale}
              strokeLinejoin="miter"
            />
          )}

          {/* Tier 5: 12-Ray Sovereign Sunburst */}
          {tier === 5 && (
            <>
              <polygon
                points={totemPolyStr}
                fill={`url(#crest-facet-${uid})`}
                stroke="var(--sigil-specular)"
                strokeWidth={0.85 * strokeScale}
                strokeLinejoin="miter"
              />
              <polygon
                points="50,39 58,44 58,56 50,61 42,56 42,44"
                fill="var(--sigil-chamber)"
                stroke="var(--sigil-specular)"
                strokeWidth={1.1 * strokeScale}
              />
            </>
          )}

          {/* Shared Family Keystone Core Diamond at (50, 50) */}
          <polygon
            points={
              tier === 1
                ? '50,40 54.5,45 50,50 45.5,45'
                : '50,45 55,50 50,55 45,50'
            }
            fill="var(--sigil-specular)"
          />
        </g>

        {/* T4 Signature Bearing Lock Reticle Indicator (appears on hover) */}
        {isHoverLocked && (
          <g stroke="var(--sigil-specular)" strokeWidth={1.5 * strokeScale} opacity={0.95}>
            <line x1={50} y1={19} x2={50} y2={24} />
            <line x1={50} y1={76} x2={50} y2={81} />
            <line x1={19} y1={50} x2={24} y2={50} />
            <line x1={76} y1={50} x2={81} y2={50} />
          </g>
        )}

        {/* 7. Real Ascension Burst (1.2s, fires ONLY on real level/tier crossing) */}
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

      {/* Tier Pips Beneath Crest — 5 diamond pips, lit up to current tier */}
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
      aria-label="Profile level crest preview"
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] px-1.5">
        Crest Preview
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
