import React, { useId } from 'react';

export interface MechaArmorClampsProps {
  /** Matches the chamfer size of the parent Mecha/Chamfer panel. */
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  /** Hero panels add a razor optical leading vertex, top plasma under-seam, and 3px vermilion armed diagonal strike. */
  hero?: boolean;
  /** Optional custom accent stroke color strictly for razor optical leading tips. */
  accentColor?: string;
}

const CUT_MAP: Record<NonNullable<MechaArmorClampsProps['chamfer']>, number> = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
};

const SMALL_CUT_MAP: Record<NonNullable<MechaArmorClampsProps['chamfer']>, number> = {
  xs: 3,
  sm: 4,
  md: 5,
  lg: 8,
};

/**
 * Single-layer CNC machined titanium perimeter corner accents (zero layout shift).
 * - Standard panels: crisp 1.5px brushed-titanium 45-degree chamfer highlight + single 2px micro-rivet.
 * - Hero panels: 2px hue-shifted top-left optical blade, 3px top-right tactical vermilion chamfer accent,
 *   and subtle 1.5px recessed plasma under-seam along the top rail.
 */
export const MechaArmorClamps: React.FC<MechaArmorClampsProps> = ({
  chamfer = 'md',
  hero = false,
  accentColor,
}) => {
  const uid = useId().replace(/:/g, '');
  const cut = CUT_MAP[chamfer];
  const smallCut = SMALL_CUT_MAP[chamfer];
  const titaniumEdge = 'rgba(215, 232, 252, 0.50)';
  const rivetFill = 'rgba(215, 232, 252, 0.62)';
  const diagSize = cut + 14;
  const smallSize = smallCut + 18;
  const opticalGradId = `mecha-opt-${uid}`;
  const armedGradId = `mecha-arm-${uid}`;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
    >
      {/* Hero-only subtle recessed plasma under-seam along top rail */}
      {hero && (
        <span
          className="pointer-events-none absolute top-[1px] left-[22px] right-[28px] h-[1.5px] opacity-90"
          style={{
            background: 'linear-gradient(90deg, #1858E8 0%, #2575FF 42%, #2CE8FF 82%, transparent 100%)',
            boxShadow: '0 1px 8px rgba(44, 232, 255, 0.34)',
          }}
        />
      )}

      {/* Top-Left Machined Chamfer Accent (Hero: 2px hue-shifted optical blade; Standard: 1.5px brushed titanium) */}
      <svg
        width={smallSize}
        height={smallSize}
        viewBox={`0 0 ${smallSize} ${smallSize}`}
        fill="none"
        className="absolute top-0 left-0 opacity-90 dark:opacity-100"
      >
        <defs>
          {hero && (
            <linearGradient id={opticalGradId} x1="0" y1="0" x2={smallSize} y2={smallSize} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EFFBFF" />
              <stop offset="48%" stopColor="#2CE8FF" />
              <stop offset="100%" stopColor="#2575FF" />
            </linearGradient>
          )}
        </defs>
        <path
          d={`M 1.25 ${smallCut + 10} V ${smallCut + 0.75} L ${smallCut + 0.75} 1.25 H ${smallCut + 12}`}
          stroke={hero ? `url(#${opticalGradId})` : accentColor ?? titaniumEdge}
          strokeWidth={hero ? '2' : '1.5'}
          strokeLinecap="square"
        />
        <rect
          x={smallCut + 2.5}
          y={smallCut + 2.5}
          width="2"
          height="2"
          fill={hero ? '#2CE8FF' : rivetFill}
        />
      </svg>

      {/* Top-Right 45-degree Chamfer Accent (Hero: 3px tactical vermilion armed strike; Standard: 1.5px brushed titanium) */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute top-0 right-0 opacity-90 dark:opacity-100"
      >
        <defs>
          {hero && (
            <linearGradient id={armedGradId} x1={diagSize - cut} y1="0" x2={diagSize} y2={cut} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF4D1F" />
              <stop offset="100%" stopColor="#FF8A3D" />
            </linearGradient>
          )}
        </defs>
        <path
          d={`M 2 1.25 H ${diagSize - cut} L ${diagSize - 1.25} ${cut} V ${diagSize - 2}`}
          stroke={titaniumEdge}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        {hero && (
          <line
            x1={diagSize - cut + 1}
            y1="2"
            x2={diagSize - 2}
            y2={cut - 1}
            stroke={`url(#${armedGradId})`}
            strokeWidth="3"
            strokeLinecap="square"
          />
        )}
        <rect
          x={diagSize - cut - 4}
          y="4.5"
          width="2"
          height="2"
          fill={hero ? '#FF4D1F' : rivetFill}
        />
      </svg>

      {/* Bottom-Left 45-degree Chamfer Accent */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute bottom-0 left-0 opacity-85 dark:opacity-100"
      >
        <path
          d={`M 1.25 2 V ${diagSize - cut} L ${cut} ${diagSize - 1.25} H ${diagSize - 2}`}
          stroke={titaniumEdge}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        <rect
          x="4.5"
          y={diagSize - cut - 4}
          width="2"
          height="2"
          fill={rivetFill}
        />
      </svg>

      {/* Bottom-Right Machined Chamfer Accent */}
      <svg
        width={smallSize}
        height={smallSize}
        viewBox={`0 0 ${smallSize} ${smallSize}`}
        fill="none"
        className="absolute bottom-0 right-0 opacity-85 dark:opacity-100"
      >
        <path
          d={`M ${smallSize - 1.25} ${smallSize - smallCut - 10} V ${smallSize - smallCut - 0.75} L ${smallSize - smallCut - 0.75} ${smallSize - 1.25} H ${smallSize - smallCut - 10}`}
          stroke={titaniumEdge}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        <rect
          x={smallSize - smallCut - 4.5}
          y={smallSize - smallCut - 4.5}
          width="2"
          height="2"
          fill={rivetFill}
        />
      </svg>
    </span>
  );
};
