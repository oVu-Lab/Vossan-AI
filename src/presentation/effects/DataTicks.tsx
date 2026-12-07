import React, { useEffect, useState } from 'react';
import type { HudIntensityLevel } from '../design-system/useHudIntensity';

type Subscriber = (value: string) => void;
const subscribers = new Set<Subscriber>();
let interval: ReturnType<typeof setInterval> | null = null;

export function formatDataTicks(date = new Date(), latency = 12): string {
  const hex = (date.getTime() & 0xff).toString(16).padStart(2, '0').toUpperCase();
  return `SYS 0x${hex} · ${Math.max(0, Math.round(latency))}ms`;
}

function tick() {
  const value = formatDataTicks(new Date(), 8 + Math.floor(Math.random() * 11));
  subscribers.forEach((subscriber) => subscriber(value));
}

function startInterval() {
  if (typeof document !== 'undefined' && interval === null && subscribers.size > 0 && !document.hidden) {
    interval = setInterval(tick, 2000);
  }
}

function stopInterval() {
  if (interval !== null) clearInterval(interval);
  interval = null;
}

function handleVisibility() {
  if (document.hidden) stopInterval();
  else startInterval();
}

export function subscribeDataTicks(subscriber: Subscriber): () => void {
  subscribers.add(subscriber);
  if (subscribers.size === 1 && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }
  startInterval();
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) {
      stopInterval();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    }
  };
}

export function getDataTicksSubscriberCount(): number {
  return subscribers.size;
}

export const DataTicks: React.FC<{
  intensityLevel: HudIntensityLevel;
  paused?: boolean;
}> = ({ intensityLevel, paused = false }) => {
  const [value, setValue] = useState(() => formatDataTicks());
  useEffect(() => {
    if (intensityLevel === 'minimal' || paused) return;
    return subscribeDataTicks(setValue);
  }, [intensityLevel, paused]);
  if (paused || intensityLevel === 'minimal') return null;
  return (
    <span aria-hidden="true" className="hidden shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-muted)] sm:inline">
      {value}
    </span>
  );
};
