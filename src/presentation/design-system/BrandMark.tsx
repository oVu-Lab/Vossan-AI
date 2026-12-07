import React from 'react';

/** Vossan hex-core brand mark. Lives in the design system so public pages and the
 * app shell can share it without importing AppShell (keeps chunks + DSM acyclic). */
export const MeridianMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <polygon
      points="18,2.5 31.5,10.2 31.5,25.8 18,33.5 4.5,25.8 4.5,10.2"
      stroke="var(--accent-primary)"
      strokeWidth="1.8"
      fill="var(--accent-soft)"
    />
    <polygon
      points="18,7.5 27,12.7 27,23.3 18,28.5 9,23.3 9,12.7"
      stroke="currentColor"
      strokeOpacity="0.3"
      strokeWidth="1"
    />
    <path d="M12.5 22.5 L18 11.5 L23.5 22.5" stroke="var(--accent-primary)" strokeWidth="2.1" strokeLinejoin="miter" />
    <circle cx="18" cy="11.5" r="2" fill="var(--highlight-primary)" />
  </svg>
);

export const BrandMark = MeridianMark;
