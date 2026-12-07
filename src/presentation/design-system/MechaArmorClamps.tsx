import React from 'react';

export interface MechaArmorClampsProps {
  /** Matches the chamfer size of the parent Mecha/Chamfer panel. */
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  /** Hero panels add a tactical vermilion armed micro-pip + cryo-cyan optical vertices. */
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
 * Renders dark-chrome machined steel perimeters with luminous hue-shifted optical corner vertices,
 * micro structural notches, and a subtle diagonal carbon-etched top-left glass catchlight.
 */
export const MechaArmorClamps: React.FC<MechaArmorClampsProps> = ({
  chamfer = 'md',
  hero = false,
  accentColor,
}) => {
  const cut = CUT_MAP[chamfer];
  const vertexColor = accentColor ?? (hero ? 'var(--accent-hover)' : 'var(--accent-primary)');
  const chromeColor = 'var(--border-strong)';
  const diagSize = cut + 14;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
    >
      {/* Subtle diagonal carbon-etched specular catchlight on top-left glass facet */}
      <span
        className="pointer-events-none absolute top-0 left-0 h-16 w-28 opacity-45 dark:opacity-75"
        style={{
          background:
            'linear-gradient(135deg, rgba(239, 251, 255, 0.08) 0%, rgba(44, 232, 255, 0.03) 34%, transparent 62%)',
        }}
      />

      {/* Top-Left Heavy Machined Steel L-Clamp + Luminous Optical Vertex */}
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        className="absolute top-0 left-0 opacity-90 dark:opacity-100"
      >
        <path
          d="M 1.25 18 V 30 M 20 1.25 H 30"
          stroke={chromeColor}
          strokeWidth="1"
          strokeOpacity="0.65"
        />
        <path
          d="M 1.25 18 V 5.5 L 5.5 1.25 H 20"
          stroke={vertexColor}
          strokeWidth="2.2"
          strokeLinecap="square"
        />
        <line x1="1.25" y1="22" x2="4" y2="22" stroke={chromeColor} strokeWidth="1" strokeOpacity="0.55" />
        <line x1="23" y1="1.25" x2="23" y2="4" stroke={chromeColor} strokeWidth="1" strokeOpacity="0.55" />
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
        className="absolute top-0 right-0 opacity-85 dark:opacity-100"
      >
        <path
          d={`M 2 1.25 H ${diagSize - cut} L ${diagSize - 1.25} ${cut} V ${diagSize - 2}`}
          stroke={vertexColor}
          strokeWidth="2"
          strokeLinecap="square"
        />
        <line
          x1={diagSize - cut - 4}
          y1="4.5"
          x2={diagSize - 4.5}
          y2={cut + 4}
          stroke={chromeColor}
          strokeWidth="1"
          strokeOpacity="0.55"
        />
      </svg>

      {/* Bottom-Left 45° Diagonal Armor Gusset Reinforcement */}
      <svg
        width={diagSize}
        height={diagSize}
        viewBox={`0 0 ${diagSize} ${diagSize}`}
        fill="none"
        className="absolute bottom-0 left-0 opacity-85 dark:opacity-100"
      >
        <path
          d={`M 1.25 2 V ${diagSize - cut} L ${cut} ${diagSize - 1.25} H ${diagSize - 2}`}
          stroke={vertexColor}
          strokeWidth="2"
          strokeLinecap="square"
        />
        <line
          x1="4.5"
          y1={diagSize - cut - 4}
          x2={cut + 4}
          y2={diagSize - 4.5}
          stroke={chromeColor}
          strokeWidth="1"
          strokeOpacity="0.5"
        />
      </svg>

      {/* Bottom-Right Heavy Machined Steel L-Clamp */}
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        className="absolute bottom-0 right-0 opacity-85 dark:opacity-100"
      >
        <path
          d="M 26.75 9 V 1 M 9 26.75 H 1"
          stroke={chromeColor}
          strokeWidth="1"
          strokeOpacity="0.6"
        />
        <path
          d="M 26.75 9 V 22.5 L 22.5 26.75 H 9"
          stroke={vertexColor}
          strokeWidth="2.2"
          strokeLinecap="square"
        />
      </svg>
    </span>
  );
};
