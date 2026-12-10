import React, { useEffect, useState } from 'react';

export interface DelayedFallbackProps {
  /** Milliseconds to wait before showing the fallback UI. Default: 200ms. */
  delayMs?: number;
  children: React.ReactNode;
}

/**
 * Prevents jarring skeleton/spinner flashes on fast Suspense resolutions.
 * Renders nothing for `delayMs` so cached or preloaded route chunks transition
 * seamlessly without a 0ms flash of `<PageLoader />`.
 */
export const DelayedFallback: React.FC<DelayedFallbackProps> = ({
  delayMs = 200,
  children,
}) => {
  const [visible, setVisible] = useState(delayMs <= 0);

  useEffect(() => {
    if (delayMs <= 0) {
      setVisible(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setVisible(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  return visible ? <>{children}</> : null;
};
