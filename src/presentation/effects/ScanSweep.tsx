import React from 'react';

export const ScanSweep: React.FC<{ active?: boolean }> = ({ active = true }) =>
  active ? <span aria-hidden="true" className="hud-scan-sweep" /> : null;
