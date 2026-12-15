import React from 'react';
import { resolveEnvVisualResponse } from './sciFiEnvModel';

interface SciFiSideEnvironmentsProps {
  /** Active route pathname so side elevation markers respond subtly to section changes */
  pathname?: string;
  /** Respects prefers-reduced-motion */
  reducedMotion?: boolean;
}

/**
 * Calm, zero-idle-GPU architectural side framing for wide desktop viewports.
 * Replaces continuous background loops with crisp static hairline geometry and
 * a single smooth route-linked elevation marker (transform-only on navigation).
 */
export const SciFiSideEnvironments: React.FC<SciFiSideEnvironmentsProps> = ({
  pathname = '/',
  reducedMotion = false,
}) => {
  const env = resolveEnvVisualResponse(pathname);

  return (
    <div
      aria-hidden="true"
      data-testid="scifi-side-environments"
      data-env-zone={env.zone}
      data-env-paused="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Desktop Left Architectural Rail */}
      <div
        data-testid="scifi-env-left"
        className="hidden xl:block absolute left-0 top-[36px] bottom-0 overflow-hidden env-wing-mask-left"
        style={{ width: 'max(96px, calc((100vw - min(96vw, 1440px)) / 2))' }}
      >
        <svg
          className="absolute inset-0 h-full w-full opacity-25 dark:opacity-35"
          viewBox="0 0 220 960"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <line x1="28" y1="80" x2="28" y2="880" stroke="var(--border-strong)" strokeOpacity="0.45" strokeWidth="1" />
          <path
            d="M 48 160 L 74 134 L 210 134 M 48 800 L 74 826 L 210 826"
            stroke="var(--border-subtle)"
            strokeWidth="1"
          />
          <line x1="28" y1="480" x2="212" y2="480" stroke="var(--endfield-accent)" strokeOpacity="0.22" strokeWidth="1" />
        </svg>

        <div
          className={`absolute right-2 top-0 h-[40px] w-[10px] ${
            reducedMotion ? '' : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
          }`}
          style={{ transform: `translate3d(0, calc(${env.focusYPercent}vh - 20px), 0)` }}
        >
          <span
            className="absolute right-0 top-0 bottom-0 w-[2px]"
            style={{ backgroundColor: 'var(--endfield-accent)', opacity: 0.65 }}
          />
          <span
            className="absolute right-0 top-0 h-[1px] w-[8px]"
            style={{ backgroundColor: 'var(--endfield-accent)', opacity: 0.5 }}
          />
          <span
            className="absolute right-0 bottom-0 h-[1px] w-[8px]"
            style={{ backgroundColor: 'var(--endfield-accent)', opacity: 0.5 }}
          />
        </div>
      </div>

      {/* Desktop Right Architectural Rail */}
      <div
        data-testid="scifi-env-right"
        className="hidden xl:block absolute right-0 top-[36px] bottom-0 overflow-hidden env-wing-mask-right"
        style={{ width: 'max(96px, calc((100vw - min(96vw, 1440px)) / 2))' }}
      >
        <svg
          className="absolute inset-0 h-full w-full opacity-25 dark:opacity-35"
          viewBox="0 0 220 960"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <line x1="192" y1="80" x2="192" y2="880" stroke="var(--border-strong)" strokeOpacity="0.45" strokeWidth="1" />
          <path
            d="M 172 160 L 146 134 L 10 134 M 172 800 L 146 826 L 10 826"
            stroke="var(--border-subtle)"
            strokeWidth="1"
          />
          <line x1="8" y1="480" x2="192" y2="480" stroke="var(--endfield-accent)" strokeOpacity="0.22" strokeWidth="1" />
        </svg>

        <div
          className={`absolute left-2 top-0 h-[40px] w-[10px] ${
            reducedMotion ? '' : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
          }`}
          style={{ transform: `translate3d(0, calc(${env.focusYPercent}vh - 20px), 0)` }}
        >
          <span
            className="absolute left-0 top-0 bottom-0 w-[2px]"
            style={{ backgroundColor: 'var(--endfield-accent)', opacity: 0.65 }}
          />
          <span
            className="absolute left-0 top-0 h-[1px] w-[8px]"
            style={{ backgroundColor: 'var(--endfield-accent)', opacity: 0.5 }}
          />
          <span
            className="absolute left-0 bottom-0 h-[1px] w-[8px]"
            style={{ backgroundColor: 'var(--endfield-accent)', opacity: 0.5 }}
          />
        </div>
      </div>
    </div>
  );
};
