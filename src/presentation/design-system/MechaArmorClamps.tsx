import React from 'react';

export interface MechaArmorClampsProps {
  /** Matches the chamfer size of the parent Mecha/Chamfer panel. */
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  /** Hero panels add a 5% tactical signal-orange armed micro-pip + brighter cobalt edge. */
  hero?: boolean;
  /** Optional custom accent stroke color for the reinforced clamps. */
  accentColor?: string;
}

const CUT_MAP: Record<NonNullable<MechaArmorClampsProps['chamfer']>, number> = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
};

/**
 * Variable-Weight SVG Armor Clamping Overlay (zero runtime CPU/GPU cost — painted once).
 * Renders pixel-locked thick-to-thin reinforced corner L-clamps (2.5px -> 1px) and exact 45°
 * diagonal chamfer gusset strokes without SVG aspect-ratio distortion.
 */
export const MechaArmorClamps: React.FC<MechaArmorClampsProps> = ({
  chamfer = 'md',
  hero = false,
  accentColor,
}) => {
  const cut = CUT_MAP[chamfer];
  const clampColor = accentColor ?? (hero ? 'var(--accent-primary)' : 'var(--accent-strong)');
  const diagSize = cut + 14;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
    >
      {/* Top-Left Heavy Reinforced L-Clamp (2.5px tapering to 1px perimeter hairline) */}
      <svg
        width="30"
        height="30"
        viewBox="0 0 30 30"
        fill="none"
        className="absolute top-0 left-0 opacity-85 dark:opacity-95"
      >
        <path
          d="M 1.25 18 V 5.5 L 5.5 1.25 H 20"
          stroke={clampColor}
          strokeWidth="2.4"
          strokeLinecap="square"
        />
        <path
          d="M 1.25 18 V 29 M 20 1.25 H 29"
          stroke={clampColor}
          strokeWidth="1"
          strokeOpacity="0.45"
        />
        {hero && (
          <rect
            x="5.5"
            y="5.5"
            width="3.2"
            height="3.2"
            fill="var(--signal-tactical)"
          />
        )}
      </svg>

      {/* Top-Right 45° Diagonal Armor Gusset Reinforcement */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute top-0 right-0 opacity-80 dark:opacity-95"
      >
        <path
          d={`M 2 1.25 H ${diagSize - cut} L ${diagSize - 1.25} ${cut} V ${diagSize - 2}`}
          stroke={clampColor}
          strokeWidth="2.1"
          strokeLinecap="square"
        />
        <line
          x1={diagSize - cut - 4}
          y1="4.5"
          x2={diagSize - 4.5}
          y2={cut + 4}
          stroke={clampColor}
          strokeWidth="1"
          strokeOpacity="0.42"
        />
      </svg>

      {/* Bottom-Left 45° Diagonal Armor Gusset Reinforcement */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute bottom-0 left-0 opacity-80 dark:opacity-95"
      >
        <path
          d={`M 1.25 2 V ${diagSize - cut} L ${cut} ${diagSize - 1.25} H ${diagSize - 2}`}
          stroke={clampColor}
          strokeWidth="2.1"
          strokeLinecap="square"
        />
        <line
          x1="4.5"
          y1={diagSize - cut - 4}
          x2={cut + 4}
          y2={diagSize - 4.5}
          stroke={clampColor}
          strokeWidth="1"
          strokeOpacity="0.38"
        />
      </svg>

      {/* Bottom-Right Heavy Reinforced L-Clamp */}
      <svg
        width="26"
        height="26"
        viewBox="0 0 26 26"
        fill="none"
        className="absolute bottom-0 right-0 opacity-80 dark:opacity-95"
      >
        <path
          d="M 24.75 8 V 20.5 L 20.5 24.75 H 8"
          stroke={clampColor}
          strokeWidth="2.4"
          strokeLinecap="square"
        />
        <path
          d="M 24.75 8 V 1 M 8 24.75 H 1"
          stroke={clampColor}
          strokeWidth="1"
          strokeOpacity="0.42"
        />
      </svg>
    </span>
  );
};
