import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';

type ChannelId = 'habits' | 'focus' | 'xp';

interface ShutterChannel {
  id: ChannelId;
  index: string;
  label: string;
  metric: string;
  sublabel: string;
  detail: string;
  vernierPct: number;
  waveFreq: number;
  waveAmp: number;
}

const CHANNELS: readonly ShutterChannel[] = [
  {
    id: 'habits',
    index: '01',
    label: 'HABITS',
    metric: '87%',
    sublabel: '21-day active streak',
    detail: '5 daily habits tracked on-device',
    vernierPct: 87,
    waveFreq: 2.6,
    waveAmp: 0.72,
  },
  {
    id: 'focus',
    index: '02',
    label: 'FOCUS',
    metric: '2h 14m',
    sublabel: '4 deep work sessions',
    detail: 'Uninterrupted focus blocks today',
    vernierPct: 74,
    waveFreq: 4.1,
    waveAmp: 0.88,
  },
  {
    id: 'xp',
    index: '03',
    label: 'LEVEL',
    metric: 'LV 12',
    sublabel: 'Wayfinder · 68% to LV 13',
    detail: 'Earned from real daily actions',
    vernierPct: 68,
    waveFreq: 3.3,
    waveAmp: 0.8,
  },
];

// Clean parametric 21-tick vertical vernier scale (integer math, zero jagged paths)
const VERNIER_TICKS = Array.from({ length: 21 }, (_, i) => ({
  i,
  y: 12 + i * 11,
  major: i % 5 === 0,
}));

/**
 * Kinetic Armor Shutter Bay (Monolith Obsidian × Kinetic Hardware).
 * - Replaces the round compass radar with a sculptural asymmetric obsidian-titanium shutter bay.
 * - Dual heavy interlocking armor shutter doors physically slide apart on click or channel selection,
 *   exposing hydraulic vermilion lock rails, an unobstructed live waveform/plasma <canvas> (0fps idle sleep),
 *   and stark high-clearance live metrics.
 */
export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const [engagedId, setEngagedId] = useState<ChannelId | null>(null);
  const [pulseSeq, setPulseSeq] = useState(0);
  const bayRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const isOpen = engagedId !== null;
  const activeChannel = CHANNELS.find((c) => c.id === engagedId) ?? CHANNELS[0];

  const triggerChannel = useCallback(
    (id: ChannelId | null, originEl?: HTMLElement | null, ceremony = false) => {
      setEngagedId(id);
      if (id !== null) {
        setPulseSeq((n) => n + 1);
        playInterfaceSound(ceremony ? 'burst' : 'toggle');
        const targetEl = originEl ?? bayRef.current;
        if (targetEl) {
          const rect = targetEl.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          window.dispatchEvent(
            new CustomEvent('vossan:mecha-vfx', {
              detail: {
                x: cx,
                y: cy,
                tier: ceremony ? 'ceremony' : 'routine',
                color: document.documentElement.classList.contains('dark') ? '#FF3B1D' : '#E02B00',
                xpLabel: ceremony ? 'OVERDRIVE' : undefined,
              },
            }),
          );
          window.dispatchEvent(
            new CustomEvent('vossan:obsidian-pulse', {
              detail: { x: cx, y: cy, strength: ceremony ? 1.0 : 0.65 },
            }),
          );
        }
      } else {
        playInterfaceSound('toggle');
      }
    },
    [],
  );

  // Live optical core canvas (unobstructed when shutters open, 0fps idle sleep when closed or settled)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    const startMs = performance.now();
    const ACTIVE_DURATION_MS = reducedMotion ? 0 : 1400;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width || 300));
      const h = Math.max(1, Math.round(rect.height || 220));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const draw = (now: number) => {
      rafId = null;
      const { w, h } = resize();
      const isDark = document.documentElement.classList.contains('dark');
      ctx.clearRect(0, 0, w, h);

      if (!isOpen) return;

      const elapsed = now - startMs;
      const phase = reducedMotion ? 0.85 : elapsed * 0.0045;
      const overdrive = reducedMotion ? 0.35 : Math.max(0.28, 1 - elapsed / 1400);

      ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

      // Precision horizontal optical baseline rails (strictly outside central text zone)
      const padX = Math.max(54, w * 0.17);
      const spanW = Math.max(40, w - padX * 2);
      ctx.strokeStyle = isDark ? 'rgba(232, 247, 255, 0.14)' : 'rgba(7, 9, 13, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, h * 0.15);
      ctx.lineTo(w - padX, h * 0.15);
      ctx.moveTo(padX, h * 0.85);
      ctx.lineTo(w - padX, h * 0.85);
      ctx.stroke();

      // Primary telemetry waveform (Hyper-Vermilion) strictly in bottom 86%-93% band
      const baseY = h * 0.885;
      const maxAmp = h * 0.045 * activeChannel.waveAmp;
      ctx.beginPath();
      for (let x = padX; x <= w - padX; x += 3) {
        const u = (x - padX) / spanW;
        const env = Math.sin(u * Math.PI);
        const y =
          baseY -
          Math.sin(u * Math.PI * 2 * activeChannel.waveFreq + phase) * maxAmp * env -
          Math.cos(u * Math.PI * 5 - phase * 1.4) * (maxAmp * 0.3) * env;
        if (x === padX) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isDark ? '#FF3B1D' : '#E02B00';
      ctx.lineWidth = 2.1;
      ctx.stroke();

      // Secondary cryo-white / obsidian harmonic trace strictly in top 9%-14% band
      ctx.beginPath();
      for (let x = padX; x <= w - padX; x += 4) {
        const u = (x - padX) / spanW;
        const env = Math.sin(u * Math.PI);
        const y =
          h * 0.115 +
          Math.sin(u * Math.PI * 2 * (activeChannel.waveFreq + 1.1) - phase * 1.2) * (maxAmp * 0.65) * env;
        if (x === padX) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isDark ? 'rgba(232, 247, 255, 0.52)' : 'rgba(7, 9, 13, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Overdrive plasma arc strictly along upper optical rail (top 7%-12%)
      if (overdrive > 0.3) {
        const arcAlpha = Math.min(0.95, overdrive);
        ctx.strokeStyle = isDark
          ? `rgba(255, 59, 29, ${arcAlpha.toFixed(2)})`
          : `rgba(224, 43, 0, ${arcAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        const segs = 12;
        for (let i = 0; i <= segs; i += 1) {
          const u = i / segs;
          const ax = padX + u * spanW;
          const jitter = i === 0 || i === segs ? 0 : Math.sin(i * 4.7 + phase * 6) * 5 * overdrive;
          const ay = h * 0.085 + jitter;
          if (i === 0) ctx.moveTo(ax, ay);
          else ctx.lineTo(ax, ay);
        }
        ctx.stroke();
      }

      // Crisp micro bar meter spikes strictly along bottom 4-11px rail
      const barCount = 14;
      for (let i = 0; i < barCount; i += 1) {
        const u = i / (barCount - 1);
        const bx = padX + u * spanW;
        const level = 0.25 + 0.75 * Math.abs(Math.sin(u * 4.2 + phase * 0.65));
        const bh = 3 + level * 8;
        ctx.fillStyle =
          i % 4 === 0
            ? isDark
              ? '#FF3B1D'
              : '#E02B00'
            : isDark
              ? 'rgba(232, 247, 255, 0.28)'
              : 'rgba(7, 9, 13, 0.24)';
        ctx.fillRect(bx - 1.5, h - 5 - bh, 3, bh);
      }

      ctx.globalCompositeOperation = 'source-over';

      if (!reducedMotion && elapsed < ACTIVE_DURATION_MS && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw(performance.now());

    const themeObs = new MutationObserver(() => {
      if (isOpen) draw(performance.now());
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      themeObs.disconnect();
    };
  }, [isOpen, activeChannel, pulseSeq, reducedMotion]);

  const vernierMarkerY = 12 + ((100 - (isOpen ? activeChannel.vernierPct : 50)) / 100) * 220;

  return (
    <div
      className={`mo-shutter-assembly relative mx-auto w-full max-w-[440px] flex flex-col gap-3 ${poweredOn ? '' : 'opacity-0'}`}
      data-testid="welcome-command-core"
    >
      {/* Top Monolith Hardware Header Bar */}
      <div className="mo-shutter-header flex items-center justify-between gap-3 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="mo-invert-slab px-2 py-0.5 font-mono text-[11px] font-bold tracking-[0.14em] tabular-nums">
            {isOpen ? activeChannel.index : '00'}
          </span>
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--mo-ink)] truncate">
            {isOpen ? activeChannel.label : 'ARMOR SHUTTER BAY'}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            aria-hidden="true"
            className={`h-2 w-2 transition-colors ${isOpen ? 'bg-[var(--mo-ignite)] shadow-[0_0_8px_var(--mo-ignite)]' : 'bg-[var(--mo-ink-3)]'}`}
          />
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--mo-ink-2)]">
            {isOpen ? 'OPEN' : 'STANDBY'}
          </span>
          {isOpen && (
            <button
              type="button"
              onClick={() => triggerChannel(null)}
              className="ml-1 px-2 py-0.5 border border-[var(--mo-hairline)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--mo-ink-2)] hover:text-[var(--mo-ink)] hover:border-[var(--mo-ignite)] cursor-pointer transition-colors"
            >
              CLOSE
            </button>
          )}
        </div>
      </div>

      {/* Main Asymmetric Chassis: Left Vernier Scale Rail + Right Split-Armor Shutter Chamber */}
      <div className="grid grid-cols-[28px_1fr] gap-2 items-stretch">
        {/* Parametric Vertical Vernier Scale Rail */}
        <div className="mo-vernier-rail flex flex-col items-center justify-between py-2" aria-hidden="true">
          <svg viewBox="0 0 28 244" className="w-full h-full">
            <line x1="25" y1="8" x2="25" y2="236" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" />
            {VERNIER_TICKS.map((t) => (
              <line
                key={t.i}
                x1={t.major ? 7 : 15}
                y1={t.y}
                x2="24"
                y2={t.y}
                stroke="currentColor"
                strokeOpacity={t.major ? 0.72 : 0.34}
                strokeWidth={t.major ? 1.4 : 1}
              />
            ))}
            {/* Sliding Hyper-Vermilion Vernier Indicator */}
            <polygon
              points={`2,${vernierMarkerY - 4} 10,${vernierMarkerY} 2,${vernierMarkerY + 4}`}
              fill="var(--mo-ignite)"
              style={{ transition: reducedMotion ? 'none' : 'all 320ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
          </svg>
        </div>

        {/* Physical Split-Armor Sliding Shutter Chamber */}
        <div
          ref={bayRef}
          role="button"
          tabIndex={0}
          data-testid="shutter-bay-trigger"
          data-engaged={isOpen ? 'true' : 'false'}
          aria-expanded={isOpen}
          aria-label={
            isOpen
              ? `${activeChannel.label}: ${activeChannel.metric}, ${activeChannel.sublabel}. Activate to close armor shutters.`
              : 'Armor shutter bay in standby. Activate to slide shutters open and inspect live telemetry.'
          }
          onClick={() => triggerChannel(isOpen ? null : 'habits', bayRef.current, !isOpen)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              triggerChannel(isOpen ? null : 'habits', bayRef.current, !isOpen);
            }
          }}
          className="mo-shutter-chamber relative min-h-[244px] sm:min-h-[260px] overflow-hidden cursor-pointer select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mo-ignite)]"
        >
          {/* Exposed Vermilion Hydraulic Lock Rails (visible once shutters retract) */}
          <span
            aria-hidden="true"
            className="mo-hydraulic-rail mo-hydraulic-rail-left"
            data-engaged={isOpen ? 'true' : 'false'}
          />
          <span
            aria-hidden="true"
            className="mo-hydraulic-rail mo-hydraulic-rail-right"
            data-engaged={isOpen ? 'true' : 'false'}
          />

          {/* Unobstructed Live Optical Core Canvas (ABOVE chamber backing, BELOW crisp readout text) */}
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            data-testid="shutter-core-canvas"
            className="pointer-events-none absolute inset-0 z-10 h-full w-full"
          />

          {/* Stark Live Metric Readout (generous >= 18px clearance from every edge) */}
          <div
            data-testid="shutter-core-readout"
            className={`relative z-20 flex h-full min-h-[244px] sm:min-h-[260px] flex-col items-center justify-center px-10 py-6 text-center transition-opacity duration-200 ${
              isOpen ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.2em] text-[var(--mo-ignite)]">
              {activeChannel.label} · ACTIVE
            </span>
            <p className="mt-2 font-display text-[42px] sm:text-[48px] font-black leading-none tracking-[-0.03em] text-[var(--mo-ink)] tabular-nums">
              {activeChannel.metric}
            </p>
            <p className="mt-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--mo-ink-2)]">
              {activeChannel.sublabel}
            </p>
            <p className="mt-1 text-xs text-[var(--mo-ink-3)]">{activeChannel.detail}</p>
          </div>

          {/* Left Heavy Interlocking Beveled Armor Shutter Door */}
          <div
            aria-hidden="true"
            data-testid="shutter-door-left"
            data-engaged={isOpen ? 'true' : 'false'}
            className="mo-shutter-door mo-shutter-door-left"
          >
            <span className="mo-shutter-latch mo-shutter-latch-left" />
            <span className="mo-shutter-index-mark left-4 bottom-3.5">01</span>
          </div>

          {/* Right Heavy Interlocking Beveled Armor Shutter Door */}
          <div
            aria-hidden="true"
            data-testid="shutter-door-right"
            data-engaged={isOpen ? 'true' : 'false'}
            className="mo-shutter-door mo-shutter-door-right"
          >
            <span className="mo-shutter-latch mo-shutter-latch-right" />
            <span className="mo-shutter-index-mark right-4 top-3.5">LOCK</span>
          </div>

          {/* Razor Hyper-Vermilion Energy Seam between closed shutter plates at standby */}
          <span
            aria-hidden="true"
            className="mo-shutter-seam"
            data-engaged={isOpen ? 'true' : 'false'}
          />

          {/* Standby Prompt Label centered cleanly over closed seam */}
          {!isOpen && (
            <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center px-6 text-center">
              <span className="mo-invert-slab px-3 py-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.18em]">
                CLICK TO OPEN CORE
              </span>
              <span className="mt-2.5 bg-[var(--mo-void)] border border-[var(--mo-hairline)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--mo-ink-2)]">
                HABITS · FOCUS · LEVEL
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Tactile Mechanical Piano-Key / Rocker Switch Bar */}
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Inspect telemetry channel">
        {CHANNELS.map((ch) => {
          const active = engagedId === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              data-testid={`core-satellite-${ch.id}`}
              data-active={active ? 'true' : 'false'}
              aria-pressed={active}
              onClick={(e) => triggerChannel(active ? null : ch.id, e.currentTarget, !isOpen)}
              className="mo-rocker-switch group flex flex-col justify-between px-3 py-2.5 text-left cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
                  {ch.label}
                </span>
                <span
                  aria-hidden="true"
                  className="mo-rocker-led h-2 w-2 shrink-0"
                  data-active={active ? 'true' : 'false'}
                />
              </div>
              <span className="mt-2 font-display text-[17px] font-extrabold leading-none tabular-nums">
                {ch.metric}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default CommandCore;
