import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getLastNDays, toDateKey } from '../../domain/dates';
import type { FocusSession } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { Button, Input, PageHeader, SectionHeader, SegmentedTabs } from '../design-system/primitives';
import { ChamferPanel, SegmentedGauge } from '../design-system/hud';
import { playInterfaceSound } from '../design-system/sound';

function useFocusAmbience() {
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const [soundOn, setSoundOn] = useState(false);

  const stop = () => {
    try {
      ctxRef.current?.close();
    } catch {
      // ignore
    }
    ctxRef.current = null;
    gainRef.current = null;
    setSoundOn(false);
  };

  const toggle = () => {
    if (soundOn) {
      stop();
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i += 1) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 0.25;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    const gain = ctx.createGain();
    gain.gain.value = 0.18;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    ctxRef.current = ctx;
    gainRef.current = gain;
    setSoundOn(true);
  };

  useEffect(() => () => stop(), []);

  return { soundOn, toggle };
}

export const FocusPage: React.FC = () => {
  const { data, services, logFocusSession, logDistraction, saveFocusSettings, pushToast } = useApp();
  const { soundOn, toggle: toggleSound } = useFocusAmbience();

  const preferredFocusMin = Math.max(10, Math.min(90, data?.focusSettings.preferredSessionMinutes ?? 25));
  const preferredBreakMin = Math.max(3, Math.min(30, data?.focusSettings.breakMinutes ?? 5));

  const [mode, setMode] = useState<'short' | 'deep' | 'custom' | 'break'>('short');
  const [customMinutes, setCustomMinutes] = useState(35);
  const [intention, setIntention] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(preferredFocusMin * 60);
  const [running, setRunning] = useState(false);
  const [sessionDistractions, setSessionDistractions] = useState(0);

  const [newSite, setNewSite] = useState('');
  const [distractionSource, setDistractionSource] = useState('');
  const [distractionNote, setDistractionNote] = useState('');
  const [savingSite, setSavingSite] = useState(false);
  const [savingDistraction, setSavingDistraction] = useState(false);

  const activeSessionIdRef = useRef<string | null>(null);
  const completionDispatchedRef = useRef(false);

  const totalSeconds = useMemo(() => {
    if (mode === 'short') return preferredFocusMin * 60;
    if (mode === 'deep') return Math.max(50, preferredFocusMin * 2) * 60;
    if (mode === 'break') return preferredBreakMin * 60;
    return Math.max(5, Math.min(180, customMinutes)) * 60;
  }, [mode, customMinutes, preferredFocusMin, preferredBreakMin]);

  useEffect(() => {
    if (!running) {
      setSecondsLeft(totalSeconds);
    } else if (!activeSessionIdRef.current) {
      activeSessionIdRef.current = `fs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      completionDispatchedRef.current = false;
    }
  }, [totalSeconds, running]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!running || secondsLeft > 0 || completionDispatchedRef.current) return;
    completionDispatchedRef.current = true;
    setRunning(false);
    playInterfaceSound('focusComplete');
    const completedSession: FocusSession = {
      id: activeSessionIdRef.current ?? `fs-${Date.now()}`,
      date: toDateKey(new Date(), data?.preferences.timeZone),
      startedAt: new Date().toISOString(),
      durationMinutes: Math.round(totalSeconds / 60),
      mode,
      intention: intention.trim() || 'Focused work block',
      completed: true,
      distractionsCount: sessionDistractions,
    };
    activeSessionIdRef.current = null;
    void logFocusSession(completedSession);
    setSessionDistractions(0);
  }, [
    running,
    secondsLeft,
    totalSeconds,
    mode,
    intention,
    sessionDistractions,
    logFocusSession,
    data?.preferences.timeZone,
  ]);

  const focusUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'focus',
            title: 'Focus Deck',
            subtitle: running ? 'Session active' : 'Standby',
            groups: [
              {
                id: 'focus-mode',
                title: 'Mode',
                layout: 'chips' as const,
                items: [
                  {
                    id: 'focus-short',
                    kind: 'action' as const,
                    label: `${preferredFocusMin}m`,
                    icon: 'timer' as const,
                    active: mode === 'short',
                    disabled: running,
                    onSelect: () => setMode('short'),
                  },
                  {
                    id: 'focus-deep',
                    kind: 'action' as const,
                    label: `${Math.max(50, preferredFocusMin * 2)}m`,
                    active: mode === 'deep',
                    disabled: running,
                    onSelect: () => setMode('deep'),
                  },
                  {
                    id: 'focus-custom',
                    kind: 'action' as const,
                    label: 'Custom',
                    active: mode === 'custom',
                    disabled: running,
                    onSelect: () => setMode('custom'),
                  },
                  {
                    id: 'focus-break',
                    kind: 'action' as const,
                    label: `Break ${preferredBreakMin}m`,
                    shortLabel: `${preferredBreakMin}m`,
                    active: mode === 'break',
                    disabled: running,
                    onSelect: () => setMode('break'),
                  },
                ],
              },
              {
                id: 'focus-related',
                title: 'Related',
                items: [
                  {
                    id: 'focus-breathing',
                    kind: 'link' as const,
                    label: 'Breathing Reset',
                    icon: 'wind' as const,
                    to: '/breathing',
                  },
                  {
                    id: 'focus-planner',
                    kind: 'link' as const,
                    label: 'Daily Planner',
                    icon: 'checkSquare' as const,
                    to: '/planner',
                  },
                  {
                    id: 'focus-analytics',
                    kind: 'link' as const,
                    label: 'Focus Trends',
                    icon: 'barChart' as const,
                    to: '/analytics',
                  },
                ],
              },
            ],
          }
        : null,
    [data, running, mode, preferredFocusMin, preferredBreakMin],
  );
  useRegisterContextualUtility(focusUtilityConfig);

  if (!data) return null;

  const caps = services.platform.getCapabilities();
  const focusAdapter = services.platform.getFocusAdapter();
  const today = toDateKey();

  const todayMinutes = data.focusSessions
    .filter((f) => f.date === today && f.completed && f.mode !== 'break')
    .reduce((sum, f) => sum + f.durationMinutes, 0);

  const dailyPct = Math.min(100, Math.round((todayMinutes / Math.max(15, data.focusSettings.dailyGoalMinutes)) * 100));

  const last7Days = getLastNDays(7, today).map((d) => ({
    date: d,
    minutes: data.focusSessions
      .filter((f) => f.date === d && f.completed && f.mode !== 'break')
      .reduce((sum, f) => sum + f.durationMinutes, 0),
  }));

  const progressRatio = totalSeconds === 0 ? 0 : 1 - secondsLeft / totalSeconds;
  const r = 104;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - progressRatio);
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const hexOuterPoints = (() => {
    const pts: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      pts.push(`${(140 + 132 * Math.cos(a)).toFixed(1)},${(140 + 132 * Math.sin(a)).toFixed(1)}`);
    }
    return pts.join(' ');
  })();

  const handleStart = () => {
    playInterfaceSound('focusStart');
    setRunning(true);
  };

  const handleStopAndSave = async () => {
    setRunning(false);
    const elapsedMin = Math.floor((totalSeconds - secondsLeft) / 60);
    if (elapsedMin >= 1) {
      playInterfaceSound('focusComplete');
      await logFocusSession({
        id: `fs-${Date.now()}`,
        date: today,
        startedAt: new Date().toISOString(),
        durationMinutes: elapsedMin,
        mode,
        intention: intention.trim() || 'Partial focus block',
        completed: elapsedMin >= Math.round(totalSeconds / 60) * 0.8,
        distractionsCount: sessionDistractions,
      });
      pushToast({ title: `Saved ${elapsedMin} minutes of focus`, tone: 'success' });
    }
    setSecondsLeft(totalSeconds);
    setSessionDistractions(0);
  };

  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newSite.trim().toLowerCase();
    if (!cleaned || savingSite) return;
    if (data.focusSettings.distractingSites.includes(cleaned)) {
      pushToast({ title: 'That site is already blocked', tone: 'info' });
      return;
    }
    setSavingSite(true);
    try {
      await saveFocusSettings({
        ...data.focusSettings,
        distractingSites: [...data.focusSettings.distractingSites, cleaned],
      });
      setNewSite('');
      pushToast({ title: 'Site added to block list', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not update block list',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingSite(false);
    }
  };

  const handleRemoveSite = async (site: string) => {
    await saveFocusSettings({
      ...data.focusSettings,
      distractingSites: data.focusSettings.distractingSites.filter((s) => s !== site),
    });
  };

  const handleLogDistraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!distractionSource.trim() || savingDistraction) return;
    setSavingDistraction(true);
    try {
      await logDistraction({
        id: `dist-${Date.now()}`,
        date: today,
        timestamp: new Date().toISOString(),
        source: distractionSource.trim(),
        note: distractionNote.trim(),
      });
      if (running) setSessionDistractions((c) => c + 1);
      setDistractionSource('');
      setDistractionNote('');
      pushToast({ title: 'Distraction noted — return calmly to your intention', tone: 'info' });
    } catch (err) {
      pushToast({
        title: 'Could not log distraction',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingDistraction(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <PageHeader
        kicker="Attention Chamber"
        title="Focus & Distraction Management"
        subtitle="Precision chronometer, brown-noise ambience, and distraction tracking."
        actions={
          <Button variant="secondary" size="sm" onClick={toggleSound} disabled={!caps.webAudioAvailable}>
            {soundOn ? <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundOn ? 'Brown Noise On' : 'Ambient Sound'}
          </Button>
        }
      />

      {/* Single-Viewport 3-Column Operating Deck */}
      <div className="grid lg:grid-cols-12 gap-3 items-start">
        {/* Col 1: Main Chronometer Stage (5 cols) */}
        <ChamferPanel
          chamfer="md"
          brackets
          accentTop
          accentColor={mode === 'break' ? 'var(--highlight-primary)' : 'var(--accent-primary)'}
          className="lg:col-span-5 p-3 sm:p-3.5 flex flex-col items-center space-y-2.5"
        >
          <SegmentedTabs
            active={mode}
            onChange={(m) => {
              if (!running) setMode(m);
            }}
            items={[
              { id: 'short', label: `Focus (${preferredFocusMin}m)` },
              { id: 'deep', label: `Deep (${Math.max(50, preferredFocusMin * 2)}m)` },
              { id: 'custom', label: 'Custom' },
              { id: 'break', label: `Break (${preferredBreakMin}m)` },
            ]}
          />

          {mode === 'custom' && !running && (
            <div className="flex items-center gap-2">
              <label htmlFor="custom-focus-min" className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
                Minutes:
              </label>
              <input
                id="custom-focus-min"
                type="number"
                min={5}
                max={180}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Number(e.target.value) || 25)}
                className="w-16 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-0.5 text-xs font-mono tabular-nums text-center"
              />
            </div>
          )}

          {/* Hexagonal Bezel + Precision 60-Tick Chronometer Dial */}
          <div className="relative flex items-center justify-center" data-testid="focus-timer-dial">
            <svg width="156" height="156" viewBox="0 0 280 280" aria-hidden="true">
              <polygon
                points={hexOuterPoints}
                fill="none"
                stroke={mode === 'break' ? 'var(--highlight-primary)' : 'var(--accent-primary)'}
                strokeWidth="1.2"
                strokeDasharray="6 6"
                strokeOpacity={running ? '0.65' : '0.28'}
                className={running ? 'hud-reticle-spin' : undefined}
              />
              {Array.from({ length: 60 }).map((_, i) => {
                const angle = (i / 60) * 2 * Math.PI - Math.PI / 2;
                const isMajor = i % 5 === 0;
                const r1 = isMajor ? 114 : 118;
                const r2 = 123;
                return (
                  <line
                    key={i}
                    x1={140 + r1 * Math.cos(angle)}
                    y1={140 + r1 * Math.sin(angle)}
                    x2={140 + r2 * Math.cos(angle)}
                    y2={140 + r2 * Math.sin(angle)}
                    stroke={isMajor ? 'var(--accent-primary)' : 'var(--border-strong)'}
                    strokeOpacity={isMajor ? 0.6 : 0.5}
                    strokeWidth={isMajor ? 1.8 : 1}
                  />
                );
              })}
              <circle cx="140" cy="140" r={r} fill="none" stroke="var(--surface-subtle)" strokeWidth="8" />
              <circle
                cx="140"
                cy="140"
                r={r}
                fill="none"
                stroke={mode === 'break' ? 'var(--highlight-primary)' : 'var(--accent-primary)'}
                strokeWidth="8"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 140 140)"
                className="transition-all duration-500 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-display text-2xl sm:text-3xl font-bold tabular-nums tracking-tight text-[var(--ink-primary)]">
                {mm}:{ss}
              </span>
              <span className="font-mono text-[9px] tracking-[0.12em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)] mt-0.5">
                {running ? 'Active' : mode === 'break' ? 'Break' : 'Standby'}
              </span>
            </div>
          </div>

          <div className="w-full">
            <Input
              aria-label="Focus intention"
              placeholder="Single intention for this block (e.g., Draft section 2)"
              value={intention}
              onChange={(e) => setIntention(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {!running ? (
              <Button size="md" onClick={handleStart}>
                <Play className="w-3.5 h-3.5" />
                {secondsLeft < totalSeconds ? 'Resume Focus' : 'Start Focus'}
              </Button>
            ) : (
              <Button size="md" variant="secondary" onClick={() => setRunning(false)}>
                <Pause className="w-3.5 h-3.5" />
                Pause
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={handleStopAndSave}
              disabled={!running && secondsLeft === totalSeconds}
            >
              <Square className="w-3.5 h-3.5" />
              Stop & Log
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Reset timer"
              onClick={() => {
                setRunning(false);
                setSecondsLeft(totalSeconds);
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>
          </div>
        </ChamferPanel>

        {/* Col 2: Daily Trend & Distraction Boundaries (4 cols) */}
        <div className="lg:col-span-4 space-y-2.5">
          <ChamferPanel chamfer="md" className="p-3 space-y-2">
            <SectionHeader title="Today & 7-Day Trend" subtitle={`Target: ${data.focusSettings.dailyGoalMinutes}m`} />
            <div className="flex items-baseline justify-between">
              <span className="font-display text-xl font-bold tabular-nums text-[var(--ink-primary)]">
                {todayMinutes} <span className="font-mono text-[10px] font-normal text-[var(--ink-muted)]">MIN</span>
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                {data.focusSessions.filter((f) => f.completed && f.mode !== 'break').length} sessions · {dailyPct}%
              </span>
            </div>
            <SegmentedGauge
              percent={dailyPct}
              segments={14}
              height={5}
              color="var(--signal-emerald)"
              label="Daily focus goal"
            />
            <div className="grid grid-cols-7 gap-1.5 items-end h-12 pt-0.5">
              {last7Days.map((d) => {
                const pct = Math.min(100, Math.round((d.minutes / Math.max(30, data.focusSettings.dailyGoalMinutes)) * 100));
                return (
                  <div key={d.date} className="flex flex-col items-center gap-0.5 h-full justify-end">
                    <div className="w-full h-8 bg-[var(--surface-subtle)] border border-[var(--border-subtle)] flex items-end overflow-hidden">
                      <div
                        className="w-full bg-[var(--accent-primary)]"
                        style={{ height: `${Math.max(d.minutes > 0 ? 15 : 4, pct)}%` }}
                        title={`${d.date}: ${d.minutes} min`}
                      />
                    </div>
                    <span className="text-[9px] font-mono text-[var(--ink-muted)]">{d.date.slice(8)}</span>
                  </div>
                );
              })}
            </div>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-3 space-y-2">
            <SectionHeader title="Distraction Boundaries" subtitle="Sites to avoid" />
            <form onSubmit={handleAddSite} className="flex gap-1.5">
              <div className="flex-1">
                <Input
                  aria-label="Add distracting website"
                  placeholder="e.g., news-site.com"
                  value={newSite}
                  onChange={(e) => setNewSite(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" disabled={!newSite.trim() || savingSite}>
                <Plus className="w-3.5 h-3.5" />
                {savingSite ? '...' : 'Add'}
              </Button>
            </form>
            {data.focusSettings.distractingSites.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {data.focusSettings.distractingSites.map((site) => (
                  <span
                    key={site}
                    className="inline-flex items-center gap-1 px-2 py-0.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)]"
                  >
                    {site}
                    <button
                      type="button"
                      onClick={() => handleRemoveSite(site)}
                      aria-label={`Remove ${site}`}
                      className="text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-start gap-1.5 text-[10px] text-[var(--ink-secondary)]">
              <ShieldAlert className="w-3 h-3 text-[var(--accent-primary)] shrink-0 mt-0.5" />
              <p className="leading-snug">
                <strong className="text-[var(--ink-primary)]">{focusAdapter.capabilityLabel}:</strong>{' '}
                {focusAdapter.getGuidance(data.focusSettings.distractingSites)} (Web Focus: Available · OS Blocking:{' '}
                {caps.nativeAppBlockingAvailable ? 'Available' : 'Native Adapter Only'})
              </p>
            </div>
          </ChamferPanel>
        </div>

        {/* Col 3: Distraction Logger & Session History (3 cols) */}
        <div className="lg:col-span-3 space-y-2.5">
          <ChamferPanel chamfer="md" className="p-3 space-y-2">
            <SectionHeader title="Log Distraction" />
            <form onSubmit={handleLogDistraction} className="space-y-2">
              <Input
                label="What pulled your attention?"
                placeholder="e.g., Phone alert, chat tab"
                value={distractionSource}
                onChange={(e) => setDistractionSource(e.target.value)}
              />
              <Input
                label="Optional adjustment"
                placeholder="e.g., Silence phone next block"
                value={distractionNote}
                onChange={(e) => setDistractionNote(e.target.value)}
              />
              <Button type="submit" size="sm" variant="secondary" disabled={!distractionSource.trim() || savingDistraction} className="w-full">
                <AlertCircle className="w-3.5 h-3.5" />
                {savingDistraction ? 'Recording...' : 'Record Trigger'}
              </Button>
            </form>
            {data.distractions.length > 0 && (
              <ul className="pt-1.5 space-y-1 border-t border-[var(--border-subtle)] text-[11px] max-h-24 overflow-y-auto overscroll-contain">
                {data.distractions.slice(-4).reverse().map((d) => (
                  <li key={d.id} className="flex items-baseline justify-between gap-2">
                    <span className="text-[var(--ink-primary)] font-medium truncate">{d.source}</span>
                    <span className="text-[var(--ink-muted)] font-mono shrink-0">{d.date.slice(5)}</span>
                  </li>
                ))}
              </ul>
            )}
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-3 space-y-2">
            <SectionHeader title="Recent Sessions" subtitle={`${data.focusSessions.length} logged`} />
            {data.focusSessions.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">Complete a session to see history here.</p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] text-xs max-h-[205px] overflow-y-auto overscroll-contain pr-0.5">
                {[...data.focusSessions].reverse().slice(0, 8).map((s) => (
                  <li key={s.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--ink-primary)] truncate">{s.intention}</p>
                      <p className="text-[10px] font-mono text-[var(--ink-muted)]">
                        {s.date.slice(5)} · {s.mode} · {s.distractionsCount} dist.
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] font-semibold shrink-0">{s.durationMinutes}m</span>
                  </li>
                ))}
              </ul>
            )}
          </ChamferPanel>
        </div>
      </div>
    </div>
  );
};
