import React, { useId } from 'react';

export interface MechaArmorClampsProps {
  /** Matches the chamfer size of the parent Mecha/Chamfer panel. */
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  /** Hero panels add a razor optical leading vertex, top plasma under-seam, and 4px vermilion armed diagonal strike. */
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
 * Multi-Layer Machined Gunmetal-Titanium SVG Armor Clamps (zero layout shift).
 * - Multi-stepped double-layer corner brackets with recessed glowing cryo-cyan plasma core slits (2px x 14px)
 * - Top & bottom trapezoidal mechanical center key-notches so panels read as interlocked mecha armor plates
 * - Hero panels add a recessed plasma under-seam + hue-shifted optical blade + 4px vermilion->amber armed strike
 */
export const MechaArmorClamps: React.FC<MechaArmorClampsProps> = ({
  chamfer = 'md',
  hero = false,
  accentColor,
}) => {
  const uid = useId().replace(/:/g, '');
  const cut = CUT_MAP[chamfer];
  const smallCut = SMALL_CUT_MAP[chamfer];
  const steelPrimary = 'rgba(226, 240, 255, 0.72)';
  const steelSecondary = 'rgba(130, 152, 182, 0.34)';
  const laserTipColor = accentColor ?? (hero ? '#2CE8FF' : null);
  const diagSize = cut + 18;
  const tlSize = smallCut + 36;
  const brSize = smallCut + 30;
  const opticalGradId = `mecha-opt-${uid}`;
  const armedGradId = `mecha-arm-${uid}`;
  const plasmaSlitColor = hero ? '#2CE8FF' : (accentColor ?? '#2CE8FF');
  const showCenterNotches = chamfer !== 'xs';

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
    >
      {/* Hero recessed glowing plasma under-seam along top bevel */}
      {hero && (
        <span
          className="pointer-events-none absolute top-[1px] left-[28px] right-[36px] h-[2px] opacity-95"
          style={{
            background: 'linear-gradient(90deg, #1858E8 0%, #2575FF 40%, #2CE8FF 82%, transparent 100%)',
            boxShadow: '0 1px 10px rgba(44, 232, 255, 0.42)',
          }}
        />
      )}

      {/* Top Mechanical Center Key-Notch (interlocked trapezoidal steel clasp tab) */}
      {showCenterNotches && (
        <svg
          width="68"
          height="7"
          viewBox="0 0 68 7"
          fill="none"
          className="absolute top-0 left-1/2 -translate-x-1/2 opacity-85 dark:opacity-100"
        >
          <path
            d="M 1 0.75 H 67 L 60.5 6 H 7.5 L 1 0.75 Z"
            fill="rgba(8, 12, 20, 0.92)"
            stroke={hero ? 'rgba(44, 232, 255, 0.56)' : steelSecondary}
            strokeWidth="1"
          />
          <line
            x1="18"
            y1="3.5"
            x2="50"
            y2="3.5"
            stroke={hero ? '#2CE8FF' : steelPrimary}
            strokeOpacity={hero ? '0.88' : '0.45'}
            strokeWidth="1.2"
          />
        </svg>
      )}

      {/* Bottom Mechanical Center Key-Notch */}
      {showCenterNotches && (
        <svg
          width="54"
          height="6"
          viewBox="0 0 54 6"
          fill="none"
          className="absolute bottom-0 left-1/2 -translate-x-1/2 opacity-80 dark:opacity-95"
        >
          <path
            d="M 1 5.25 H 53 L 47.5 1 H 6.5 L 1 5.25 Z"
            fill="rgba(5, 8, 14, 0.94)"
            stroke={steelSecondary}
            strokeWidth="1"
          />
          <line
            x1="16"
            y1="3"
            x2="38"
            y2="3"
            stroke={steelPrimary}
            strokeOpacity="0.42"
            strokeWidth="1"
          />
        </svg>
      )}

      {/* Top-Left Multi-Stepped Double-Layer Bracket + Recessed 2px x 14px Plasma Core Slit */}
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
        {/* Inner stepped mechanical sub-plate line */}
        <path
          d={`M 5.5 ${smallCut + 15} V ${smallCut + 5} L ${smallCut + 5} 5.5 H ${smallCut + 20}`}
          stroke={steelSecondary}
          strokeWidth="1"
        />
        {/* Recessed 2px x 14px plasma core slit tucked under top-left corner plate */}
        <rect
          x="3.5"
          y={smallCut + 15}
          width="2"
          height="14"
          fill={plasmaSlitColor}
          fillOpacity={hero ? '0.92' : '0.58'}
        />
        {hero && (
          <rect
            x="2.5"
            y={smallCut + 14}
            width="4"
            height="16"
            fill="#2CE8FF"
            fillOpacity="0.22"
          />
        )}
        {/* Outer perimeter steel rail */}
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
              strokeOpacity="0.28"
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
              strokeOpacity="0.26"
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

      {/* Bottom-Right Multi-Stepped L-Clamp + Recessed Horizontal 14px x 2px Plasma Slit */}
      <svg
        width={brSize}
        height={brSize}
        viewBox={`0 0 ${brSize} ${brSize}`}
        fill="none"
        className="absolute bottom-0 right-0 opacity-85 dark:opacity-100"
      >
        <path
          d={`M ${brSize - 1.5} ${brSize - smallCut - 14} V 1 M ${brSize - smallCut - 14} ${brSize - 1.5} H 1`}
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <rect
          x={Math.max(2, brSize - smallCut - 20)}
          y={brSize - 5.5}
          width="14"
          height="2"
          fill={plasmaSlitColor}
          fillOpacity={hero ? '0.88' : '0.48'}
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
