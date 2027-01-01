import React from 'react';
import { Link } from 'react-router-dom';

interface Props {
  label: string;
  onLaunch?: React.MouseEventHandler<HTMLButtonElement>;
  testId?: string;
  className?: string;
  focalSweep?: boolean;
}

/** Keep the hit target and focus ring outside both optical masks. */
export function HudTrigger({ label, onLaunch, testId, className = '', focalSweep }: Props) {
  const props = { className: `wx-trigger ${className}`, 'data-testid': testId };
  const face = (
    <>
      <span className="wx-blade" aria-hidden="true" data-testid={focalSweep ? 'hero-focal-beam' : undefined} />
      <span className="wx-igniter" aria-hidden="true" />
      <span className="wx-roll"><span>{label}</span><span aria-hidden="true">{label}</span></span>
      <svg viewBox="0 0 38 20" width="38" height="20" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M0 10H29M20 2l8 8-8 8" strokeWidth="2" />
        <path d="M28 2l8 8-8 8" strokeWidth="3" />
      </svg>
    </>
  );
  return onLaunch
    ? <button type="button" {...props} onClick={onLaunch}>{face}</button>
    : <Link to="/welcome#launch" {...props}>{face}</Link>;
}
