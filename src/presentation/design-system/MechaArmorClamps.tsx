import React from 'react';

export interface MechaArmorClampsProps {
  /** Matches the chamfer size of the parent Mecha/Chamfer panel. */
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  /** Hero panels add a razor optical leading vertex + tactical vermilion armed hardware notch. */
  hero?: boolean;
  /** Optional custom accent stroke color strictly for razor 6px-10px optical leading tips. */
  accentColor?: string;
}

const CUT_MAP: Record<NonNullable<MechaArmorClampsProps['chamfer']>, number> = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
};

/**
 * Precision Machined Gunmetal-Titanium SVG Armor Clamps (zero runtime CPU/GPU cost).
 * 92% dark brushed titanium-steel structural gussets + 2px vertex rivets;
 * optical energy is strictly reserved for razor 6px-10px leading laser tips on hero/accented panels.
 */
export const MechaArmorClamps: React.FC<MechaArmorClampsProps> = ({
  chamfer = 'md',
  hero = false,
  accentColor,
}) => {
  const cut = CUT_MAP[chamfer];
  const steelPrimary = 'rgba(205, 220, 240, 0.42)';
  const steelSecondary = 'rgba(110, 128, 152, 0.22)';
  const laserTipColor = accentColor ?? (hero ? '#2CE8FF' : null);
  const diagSize = cut + 14;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
    >
      {/* Top-Left Machined Steel L-Clamp + 2px Vertex Rivet + Optional Razor Optical Tip */}
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        className="absolute top-0 left-0 opacity-85 dark:opacity-100"
      >
        <path
          d="M 1.25 18 V 30 M 20 1.25 H 30"
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <path
          d="M 1.25 18 V 5.5 L 5.5 1.25 H 20"
          stroke={steelPrimary}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        {laserTipColor && (
          <path
            d="M 1.25 10.5 V 5.5 L 5.5 1.25 H 12.5"
            stroke={laserTipColor}
            strokeWidth="2"
            strokeLinecap="square"
          />
        )}
        <rect x="3.5" y="3.5" width="2" height="2" fill={hero ? 'var(--signal-tactical)' : steelPrimary} />
        <line x1="1.25" y1="22" x2="3.75" y2="22" stroke={steelSecondary} strokeWidth="1" />
        <line x1="23" y1="1.25" x2="23" y2="3.75" stroke={steelSecondary} strokeWidth="1" />
      </svg>

      {/* Top-Right 45° Diagonal Titanium Gusset + Hero Vermilion Armed Notch */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute top-0 right-0 opacity-80 dark:opacity-100"
      >
        <path
          d={`M 2 1.25 H ${diagSize - cut} L ${diagSize - 1.25} ${cut} V ${diagSize - 2}`}
          stroke={steelPrimary}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        {hero ? (
          <line
            x1={diagSize - cut + 1}
            y1="2.2"
            x2={diagSize - 2.2}
            y2={cut - 1}
            stroke="var(--signal-tactical)"
            strokeWidth="2.2"
            strokeLinecap="square"
          />
        ) : laserTipColor ? (
          <line
            x1={diagSize - cut - 5}
            y1="1.25"
            x2={diagSize - cut}
            y2="1.25"
            stroke={laserTipColor}
            strokeWidth="1.8"
          />
        ) : null}
        <line
          x1={diagSize - cut - 4}
          y1="4.5"
          x2={diagSize - 4.5}
          y2={cut + 4}
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <rect
          x={diagSize - cut - 2}
          y="3.5"
          width="2"
          height="2"
          fill={hero ? 'var(--signal-tactical)' : steelPrimary}
        />
      </svg>

      {/* Bottom-Left 45° Diagonal Titanium Gusset */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute bottom-0 left-0 opacity-80 dark:opacity-100"
      >
        <path
          d={`M 1.25 2 V ${diagSize - cut} L ${cut} ${diagSize - 1.25} H ${diagSize - 2}`}
          stroke={steelPrimary}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        <line
          x1="4.5"
          y1={diagSize - cut - 4}
          x2={cut + 4}
          y2={diagSize - 4.5}
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <rect
          x="3.5"
          y={diagSize - cut - 2}
          width="2"
          height="2"
          fill={steelPrimary}
        />
      </svg>

      {/* Bottom-Right Machined Steel L-Clamp + 2px Vertex Rivet */}
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        className="absolute bottom-0 right-0 opacity-80 dark:opacity-100"
      >
        <path
          d="M 26.75 9 V 1 M 9 26.75 H 1"
          stroke={steelSecondary}
          strokeWidth="1"
        />
        <path
          d="M 26.75 9 V 22.5 L 22.5 26.75 H 9"
          stroke={steelPrimary}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        {laserTipColor && (
          <path
            d="M 26.75 18 V 22.5 L 22.5 26.75 H 17"
            stroke={laserTipColor}
            strokeWidth="1.8"
            strokeLinecap="square"
            strokeOpacity="0.85"
          />
        )}
        <rect x="22" y="22" width="2" height="2" fill={steelPrimary} />
      </svg>
    </span>
  );
};
