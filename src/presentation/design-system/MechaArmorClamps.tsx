import React, { useId } from 'react';

export interface MechaArmorClampsProps {
  /** Matches the chamfer size of the parent Mecha/Chamfer panel. */
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  /** Hero panels add a razor optical leading vertex + bold 4px tactical vermilion armed diagonal strike. */
  hero?: boolean;
  /** Optional custom accent stroke color strictly for razor optical leading tips. */
  accentColor?: string;
}

const CUT_MAP: Record<NonNullable<MechaArmorClampsProps['chamfer']>, number> = {
  xs: 6,
  sm: 12,
  md: 18,
  lg: 28,
};

const SMALL_CUT_MAP: Record<NonNullable<MechaArmorClampsProps['chamfer']>, number> = {
  xs: 3,
  sm: 4,
  md: 6,
  lg: 10,
};

/**
 * Multi-Weight Machined Gunmetal-Titanium SVG Armor Clamps (zero runtime CPU/GPU cost).
 * Bold 2.5px brushed titanium primary bevel gussets + 1px steel perimeter lines + 3px corner rivets.
 * Hero panels add a hue-shifted optical blade on top-left and a bold 4px vermilion->amber diagonal strike on top-right.
 */
export const MechaArmorClamps: React.FC<MechaArmorClampsProps> = ({
  chamfer = 'md',
  hero = false,
  accentColor,
}) => {
  const uid = useId().replace(/:/g, '');
  const cut = CUT_MAP[chamfer];
  const smallCut = SMALL_CUT_MAP[chamfer];
  const steelPrimary = 'rgba(220, 236, 255, 0.65)';
  const steelSecondary = 'rgba(130, 152, 182, 0.32)';
  const laserTipColor = accentColor ?? (hero ? '#2CE8FF' : null);
  const diagSize = cut + 18;
  const tlSize = smallCut + 34;
  const brSize = smallCut + 26;
  const opticalGradId = `mecha-opt-${uid}`;
  const armedGradId = `mecha-arm-${uid}`;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
    >
      {/* Top-Left Machined Steel Bevel Gusset + 3px Rivet + Hero Hue-Shifted Optical Blade */}
      <svg
        width={tlSize}
        height={tlSize}
        viewBox={`0 0 ${tlSize} ${tlSize}`}
        fill="none"
        className="absolute top-0 left-0 opacity-90 dark:opacity-100"
      >
        <defs>
          {hero && (
            <linearGradient id={opticalGradId} x1="0" y1="0" x2={tlSize} y2={tlSize} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="44%" stopColor="#2CE8FF" />
              <stop offset="100%" stopColor="#2575FF" />
            </linearGradient>
          )}
        </defs>
        <path
          d={`M 1.5 ${smallCut + 14} V ${tlSize - 2} M ${smallCut + 16} 1.5 H ${tlSize - 2}`}
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <path
          d={`M 1.5 ${smallCut + 15} V ${smallCut + 0.75} L ${smallCut + 0.75} 1.5 H ${smallCut + 17}`}
          stroke={steelPrimary}
          strokeWidth="2.5"
          strokeLinecap="square"
        />
        {hero ? (
          <>
            <path
              d={`M 1.75 ${smallCut + 14} V ${smallCut + 0.75} L ${smallCut + 0.75} 1.75 H ${smallCut + 22}`}
              stroke="#2CE8FF"
              strokeWidth="5"
              strokeOpacity="0.26"
              strokeLinecap="square"
            />
            <path
              d={`M 1.5 ${smallCut + 13} V ${smallCut + 0.75} L ${smallCut + 0.75} 1.5 H ${smallCut + 21}`}
              stroke={`url(#${opticalGradId})`}
              strokeWidth="2.5"
              strokeLinecap="square"
            />
          </>
        ) : laserTipColor ? (
          <path
            d={`M 1.5 ${smallCut + 9} V ${smallCut + 0.75} L ${smallCut + 0.75} 1.5 H ${smallCut + 11}`}
            stroke={laserTipColor}
            strokeWidth="2.2"
            strokeLinecap="square"
          />
        ) : null}
        <rect
          x={smallCut + 2}
          y={smallCut + 2}
          width="3"
          height="3"
          fill={hero ? 'var(--signal-tactical)' : steelPrimary}
        />
        <line x1="1.5" y1={smallCut + 22} x2="5" y2={smallCut + 22} stroke={steelSecondary} strokeWidth="1" />
        <line x1={smallCut + 24} y1="1.5" x2={smallCut + 24} y2="5" stroke={steelSecondary} strokeWidth="1" />
      </svg>

      {/* Top-Right 45° Diagonal Titanium Gusset + Bold 4px Hero Tactical Vermilion->Amber Armed Strike */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute top-0 right-0 opacity-85 dark:opacity-100"
      >
        <defs>
          {hero && (
            <linearGradient id={armedGradId} x1={diagSize - cut} y1="0" x2={diagSize} y2={cut} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF4D1F" />
              <stop offset="100%" stopColor="#FFB62E" />
            </linearGradient>
          )}
        </defs>
        <path
          d={`M 2 1.5 H ${diagSize - cut} L ${diagSize - 1.5} ${cut} V ${diagSize - 2}`}
          stroke={steelPrimary}
          strokeWidth="2.5"
          strokeLinecap="square"
        />
        {hero ? (
          <>
            <line
              x1={diagSize - cut + 1.5}
              y1="2.5"
              x2={diagSize - 2.5}
              y2={cut - 1.5}
              stroke="#FF4D1F"
              strokeWidth="7"
              strokeOpacity="0.24"
              strokeLinecap="square"
            />
            <line
              x1={diagSize - cut + 1.5}
              y1="2.5"
              x2={diagSize - 2.5}
              y2={cut - 1.5}
              stroke={`url(#${armedGradId})`}
              strokeWidth="4"
              strokeLinecap="square"
            />
          </>
        ) : laserTipColor ? (
          <line
            x1={diagSize - cut - 7}
            y1="1.5"
            x2={diagSize - cut}
            y2="1.5"
            stroke={laserTipColor}
            strokeWidth="2.2"
          />
        ) : null}
        <line
          x1={diagSize - cut - 5}
          y1="6"
          x2={diagSize - 6}
          y2={cut + 5}
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <rect
          x={diagSize - cut - 4}
          y="5"
          width="3"
          height="3"
          fill={hero ? '#FF4D1F' : steelPrimary}
        />
      </svg>

      {/* Bottom-Left 45° Diagonal Titanium Gusset + 3px Corner Bolt */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute bottom-0 left-0 opacity-85 dark:opacity-100"
      >
        <path
          d={`M 1.5 2 V ${diagSize - cut} L ${cut} ${diagSize - 1.5} H ${diagSize - 2}`}
          stroke={steelPrimary}
          strokeWidth="2.5"
          strokeLinecap="square"
        />
        <line
          x1="6"
          y1={diagSize - cut - 5}
          x2={cut + 5}
          y2={diagSize - 6}
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <rect
          x="5"
          y={diagSize - cut - 4}
          width="3"
          height="3"
          fill={steelPrimary}
        />
      </svg>

      {/* Bottom-Right Machined Steel L-Clamp + 3px Corner Rivet */}
      <svg
        width={brSize}
        height={brSize}
        viewBox={`0 0 ${brSize} ${brSize}`}
        fill="none"
        className="absolute bottom-0 right-0 opacity-85 dark:opacity-100"
      >
        <path
          d={`M ${brSize - 1.5} ${brSize - smallCut - 12} V 1 M ${brSize - smallCut - 12} ${brSize - 1.5} H 1`}
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <path
          d={`M ${brSize - 1.5} ${brSize - smallCut - 12} V ${brSize - smallCut - 0.75} L ${brSize - smallCut - 0.75} ${brSize - 1.5} H ${brSize - smallCut - 12}`}
          stroke={steelPrimary}
          strokeWidth="2.5"
          strokeLinecap="square"
        />
        {laserTipColor && (
          <path
            d={`M ${brSize - 1.5} ${brSize - smallCut - 6} V ${brSize - smallCut - 0.75} L ${brSize - smallCut - 0.75} ${brSize - 1.5} H ${brSize - smallCut - 7}`}
            stroke={laserTipColor}
            strokeWidth="2.2"
            strokeLinecap="square"
            strokeOpacity="0.90"
          />
        )}
        <rect
          x={brSize - smallCut - 5}
          y={brSize - smallCut - 5}
          width="3"
          height="3"
          fill={steelPrimary}
        />
      </svg>
    </span>
  );
};
