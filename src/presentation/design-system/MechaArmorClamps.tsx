import React, { useId } from 'react';

export interface MechaArmorClampsProps {
  /** Matches the chamfer size of the parent Mecha/Chamfer panel. */
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  /** Hero panels add solid plasma-cyan & overdrive-amber geometric corner armor tabs + top energy seam. */
  hero?: boolean;
  /** Optional custom accent stroke color strictly for leading tips. */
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
 * Solid geometric CNC-machined corner armor clamp tabs (zero layout shift).
 * - Standard panels: solid brushed-titanium corner armor plates + micro-rivet (no cyan slits).
 * - Hero panels: solid plasma-cyan top-left clamp plate, overdrive-amber top-right 45-deg armor slash,
 *   and recessed multi-stop plasma energy seam along the top rail.
 */
export const MechaArmorClamps: React.FC<MechaArmorClampsProps> = ({
  chamfer = 'md',
  hero = false,
  accentColor,
}) => {
  const uid = useId().replace(/:/g, '');
  const cut = CUT_MAP[chamfer];
  const smallCut = SMALL_CUT_MAP[chamfer];
  const titaniumFill = 'rgba(180, 220, 250, 0.32)';
  const titaniumEdge = 'rgba(215, 236, 255, 0.62)';
  const rivetFill = 'rgba(220, 238, 255, 0.72)';
  const diagSize = cut + 16;
  const smallSize = smallCut + 20;
  const opticalGradId = `mecha-opt-${uid}`;
  const armedGradId = `mecha-arm-${uid}`;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
    >
      {/* Hero-only glowing plasma under-seam along top armor rail */}
      {hero && (
        <span
          className="pointer-events-none absolute top-[1px] left-[24px] right-[32px] h-[2px] opacity-95"
          style={{
            background: 'linear-gradient(90deg, #2CF6FF 0%, #00D4FF 44%, rgba(44, 246, 255, 0.25) 78%, #FF6B1A 100%)',
            boxShadow: '0 1px 12px rgba(44, 246, 255, 0.55)',
          }}
        />
      )}

      {/* Top-Left Solid Geometric Corner Armor Clamp */}
      <svg
        width={smallSize}
        height={smallSize}
        viewBox={`0 0 ${smallSize} ${smallSize}`}
        fill="none"
        className="absolute top-0 left-0 opacity-95 dark:opacity-100"
      >
        <defs>
          {hero && (
            <linearGradient id={opticalGradId} x1="0" y1="0" x2={smallSize} y2={smallSize} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F4FAFF" />
              <stop offset="45%" stopColor="#2CF6FF" />
              <stop offset="100%" stopColor="#00D4FF" />
            </linearGradient>
          )}
        </defs>
        <polygon
          points={`0,${smallCut + 14} 0,${smallCut} ${smallCut},0 ${smallCut + 14},0 ${smallCut + 14},4 ${smallCut + 2},4 4,${smallCut + 2} 4,${smallCut + 14}`}
          fill={hero ? `url(#${opticalGradId})` : accentColor ?? titaniumFill}
          fillOpacity={hero ? '0.92' : '0.88'}
        />
        <path
          d={`M 1.25 ${smallCut + 14} V ${smallCut + 0.75} L ${smallCut + 0.75} 1.25 H ${smallCut + 14}`}
          stroke={hero ? '#F4FAFF' : accentColor ?? titaniumEdge}
          strokeWidth={hero ? '1.5' : '1.25'}
          strokeLinecap="square"
        />
        <rect
          x={smallCut + 4}
          y={smallCut + 4}
          width="2.5"
          height="2.5"
          fill={hero ? '#2CF6FF' : rivetFill}
        />
      </svg>

      {/* Top-Right Solid 45-degree Chamfer Armor Tab (Hero: Overdrive Amber/Orange slash) */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute top-0 right-0 opacity-95 dark:opacity-100"
      >
        <defs>
          {hero && (
            <linearGradient id={armedGradId} x1={diagSize - cut} y1="0" x2={diagSize} y2={cut} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF6B1A" />
              <stop offset="100%" stopColor="#FFB020" />
            </linearGradient>
          )}
        </defs>
        <polygon
          points={`2,0 ${diagSize - cut},0 ${diagSize},${cut} ${diagSize},${diagSize - 2} ${diagSize - 4},${diagSize - 2} ${diagSize - 4},${cut + 2} ${diagSize - cut - 2},4 2,4`}
          fill={hero ? `url(#${armedGradId})` : titaniumFill}
          fillOpacity={hero ? '0.9' : '0.82'}
        />
        <path
          d={`M 2 1.25 H ${diagSize - cut} L ${diagSize - 1.25} ${cut} V ${diagSize - 2}`}
          stroke={hero ? '#FFB020' : titaniumEdge}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        <rect
          x={diagSize - cut - 5}
          y="5.5"
          width="2.5"
          height="2.5"
          fill={hero ? '#FF6B1A' : rivetFill}
        />
      </svg>

      {/* Bottom-Left Solid 45-degree Chamfer Armor Tab */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute bottom-0 left-0 opacity-90 dark:opacity-100"
      >
        <polygon
          points={`0,2 4,2 4,${diagSize - cut - 2} ${cut + 2},${diagSize - 4} ${diagSize - 2},${diagSize - 4} ${diagSize - 2},${diagSize} ${cut},${diagSize} 0,${diagSize - cut}`}
          fill={titaniumFill}
          fillOpacity="0.8"
        />
        <path
          d={`M 1.25 2 V ${diagSize - cut} L ${cut} ${diagSize - 1.25} H ${diagSize - 2}`}
          stroke={titaniumEdge}
          strokeWidth="1.4"
          strokeLinecap="square"
        />
        <rect
          x="5.5"
          y={diagSize - cut - 5}
          width="2.5"
          height="2.5"
          fill={rivetFill}
        />
      </svg>

      {/* Bottom-Right Solid Geometric Armor Tab */}
      <svg
        width={smallSize}
        height={smallSize}
        viewBox={`0 0 ${smallSize} ${smallSize}`}
        fill="none"
        className="absolute bottom-0 right-0 opacity-90 dark:opacity-100"
      >
        <polygon
          points={`${smallSize},${smallSize - smallCut - 14} ${smallSize},${smallSize - smallCut} ${smallSize - smallCut},${smallSize} ${smallSize - smallCut - 14},${smallSize} ${smallSize - smallCut - 14},${smallSize - 4} ${smallSize - smallCut - 2},${smallSize - 4} ${smallSize - 4},${smallSize - smallCut - 2} ${smallSize - 4},${smallSize - smallCut - 14}`}
          fill={titaniumFill}
          fillOpacity="0.8"
        />
        <path
          d={`M ${smallSize - 1.25} ${smallSize - smallCut - 14} V ${smallSize - smallCut - 0.75} L ${smallSize - smallCut - 0.75} ${smallSize - 1.25} H ${smallSize - smallCut - 14}`}
          stroke={titaniumEdge}
          strokeWidth="1.4"
          strokeLinecap="square"
        />
        <rect
          x={smallSize - smallCut - 6}
          y={smallSize - smallCut - 6}
          width="2.5"
          height="2.5"
          fill={rivetFill}
        />
      </svg>
    </span>
  );
};
