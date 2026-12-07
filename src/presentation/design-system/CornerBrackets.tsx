import React from 'react';

export const CornerBrackets: React.FC<{
  color?: string;
  size?: number;
}> = ({ color = 'var(--accent-primary)', size = 9 }) => (
  <>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 border-t border-l"
      style={{ width: size, height: size, borderColor: color, opacity: 0.42 }}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0 right-0 border-b border-r"
      style={{ width: size, height: size, borderColor: color, opacity: 0.42 }}
    />
  </>
);
