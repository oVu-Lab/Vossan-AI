import React from 'react';

export const CornerBrackets: React.FC<{
  color?: string;
  size?: number;
  allFour?: boolean;
  snapOnHover?: boolean;
  inset?: number;
  indexCode?: string;
}> = ({
  color = 'var(--border-strong)',
  size = 9,
  allFour = false,
  snapOnHover = false,
  inset = 2,
  indexCode,
}) => {
  const showAll = allFour || snapOnHover;
  const opacity = snapOnHover ? undefined : 0.72;
  const px = `${inset}px`;

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-20 ${snapOnHover ? 'mecha-lock-brackets' : ''}`}
    >
      <span
        className={`absolute border-t-[1.5px] border-l-[1.5px] ${snapOnHover ? 'mecha-lock-tl' : ''}`}
        style={{ top: px, left: px, width: size, height: size, borderColor: color, opacity }}
      />
      {showAll && (
        <span
          className={`absolute border-t-[1.5px] border-r-[1.5px] ${snapOnHover ? 'mecha-lock-tr' : ''}`}
          style={{ top: px, right: px, width: size, height: size, borderColor: color, opacity }}
        />
      )}
      {showAll && (
        <span
          className={`absolute border-b-[1.5px] border-l-[1.5px] ${snapOnHover ? 'mecha-lock-bl' : ''}`}
          style={{ bottom: px, left: px, width: size, height: size, borderColor: color, opacity }}
        />
      )}
      <span
        className={`absolute border-b-[1.5px] border-r-[1.5px] ${snapOnHover ? 'mecha-lock-br' : ''}`}
        style={{ bottom: px, right: px, width: size, height: size, borderColor: color, opacity }}
      />
      {indexCode && (
        <span
          className="absolute bottom-1 right-2.5 font-mono text-[8.5px] uppercase tracking-[0.14em] opacity-45 select-none"
          style={{ color }}
        >
          {indexCode}
        </span>
      )}
    </span>
  );
};
