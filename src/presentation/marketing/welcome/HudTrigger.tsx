import React from 'react';
import { Link } from 'react-router-dom';

interface Props {
  label: string;
  onLaunch?: React.MouseEventHandler<HTMLButtonElement>;
  testId?: string;
  className?: string;
  focalSweep?: boolean;
}

export function HudTrigger({ label, onLaunch, testId, className = '', focalSweep }: Props) {
  const props = { className: `wx-trigger ${className}`, 'data-testid': testId };
  const face = (
    <>
      {label}
      <svg viewBox="0 0 28 20" width="28" height="20" fill="none" stroke="currentColor"
        data-testid={focalSweep ? 'hero-focal-beam' : undefined} aria-hidden="true">
        <path d="M1 10H25M16 2l9 8-9 8" strokeWidth="2.2" />
      </svg>
    </>
  );
  return onLaunch
    ? <button type="button" {...props} onClick={onLaunch}>{face}</button>
    : <Link to="/welcome#launch" {...props}>{face}</Link>;
}
