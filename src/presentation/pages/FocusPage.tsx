import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Pause,
  Play,
  RotateCcw,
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
import { useHudIntensity } from '../design-system/useHudIntensity';
import { triggerHudHaptic } from '../effects/triggerHudHaptic';
import { triggerHudBurst } from '../effects/triggerHudBurst';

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
  const location = useLocation();
  const navigate = useNavigate();
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);
  const { soundOn, toggle: toggleSound } = useFocusAmbience();

  const preferredFocusMin = Math.max(10, Math.min(90, data?.focusSettings.preferredSessionMinutes ?? 25));
  const preferredBreakMin = Math.max(3, Math.min(30, data?.focusSettings.breakMinutes ?? 5));

  const [mode, setMode] = useState<'short' | 'deep' | 'custom' | 'break'>('short');
  const [customMinutes, setCustomMinutes] = useState(35);
  const [intention, setIntention] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(preferredFocusMin * 60);
  const [running, setRunning] = useState(false);
  const [sessionDistractions, setSessionDistractions] = useState(0);
  const [timerAnnouncement, setTimerAnnouncement] = useState('');

  const [newSite, setNewSite] = useState('');
  const [distractionSource, setDistractionSource] = useState('');
  const [distractionNote, setDistractionNote] = useState('');
  const [savingSite, setSavingSite] = useState(false);
  const [savingDistraction, setSavingDistraction] = useState(false);

  const activeSessionIdRef = useRef<string | null>(null);
  const completionDispatchedRef = useRef(false);
  const announcedMinuteRef = useRef(-1);
  const dialRef = useRef<HTMLDivElement>(null);

  const totalSeconds = useMemo(() => {
    if (mode === 'short') return preferredFocusMin * 60;
    if (mode === 'deep') return Math.max(50, preferredFocusMin * 2) * 60;
    if (mode === 'break') return preferredBreakMin * 60;
    return Math.max(5, Math.min(180, customMinutes)) * 60;
  }, [mode, customMinutes, preferredFocusMin, preferredBreakMin]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const duration = Number(params.get('duration'));
    if (duration !== 25 && duration !== 50) return;
    setMode('custom');
    setCustomMinutes(duration);
    params.delete('duration');
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true });
  }, [location.pathname, location.search, navigate]);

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
    if (!running || secondsLeft <= 0 || secondsLeft % 300 !== 0) return;
    const minute = Math.ceil(secondsLeft / 60);
    if (announcedMinuteRef.current === minute) return;
    announcedMinuteRef.current = minute;
    setTimerAnnouncement(`${minute} minutes remaining.`);
  }, [running, secondsLeft]);

  useEffect(() => {
    if (!running || secondsLeft > 0 || completionDispatchedRef.current) return;
    completionDispatchedRef.current = true;
    setRunning(false);
    playInterfaceSound('focusComplete');
    setTimerAnnouncement('Focus session complete.');
    if (hudIntensity.level !== 'minimal') {
      triggerHudHaptic('success');
      const bounds = dialRef.current?.getBoundingClientRect();
      if (bounds) {
        triggerHudBurst({
          x: bounds.left + bounds.width / 2,
          y: bounds.top + bounds.height / 2,
          color: '#FF5A1F',
          count: 140,
          intensity: hudIntensity.level,
        });
        playInterfaceSound('burst');
      }
    }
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
    hudIntensity.level,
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
  const today = toDateKey();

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
    const isResuming = Boolean(activeSessionIdRef.current);
    const minutesRemaining = Math.ceil(secondsLeft / 60);
    playInterfaceSound('focusStart');
    if (hudIntensity.level !== 'minimal') triggerHudHaptic('tap');
    announcedMinuteRef.current = minutesRemaining;
    setTimerAnnouncement(
      isResuming
        ? `Focus session resumed. ${minutesRemaining} minutes remaining.`
        : `Focus session started. ${minutesRemaining} minutes.`,
    );
    setRunning(true);
  };

  const handleStopAndSave = async () => {
    setRunning(false);
    setTimerAnnouncement('Focus session ended.');
    const elapsedMin = Math.floor((totalSeconds - secondsLeft) / 60);
    if (elapsedMin >= 1) {
      playInterfaceSound('focusComplete');
      if (hudIntensity.level !== 'minimal') triggerHudHaptic('success');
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

  async function handleAddSite(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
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
  }

  async function handleRemoveSite(site: string) {
    if (!data) return;
    await saveFocusSettings({
      ...data.focusSettings,
      distractingSites: data.focusSettings.distractingSites.filter((s) => s !== site),
    });
  }

  async function handleLogDistraction(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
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
  }

  const last7Series = getLastNDays(7, today).map((dateKey) => ({
    date: dateKey,
    minutes: data.focusSessions
      .filter((f) => f.date === dateKey && f.completed && f.mode !== 'break')
      .reduce((sum, f) => sum + f.durationMinutes, 0),
  }));
  const todayMinutes = last7Series.find((s) => s.date === today)?.minutes ?? 0;
  const dailyGoalMinutes = Math.max(15, data.focusSettings.dailyGoalMinutes);
  const dailyGoalPct = Math.min(100, Math.round((todayMinutes / dailyGoalMinutes) * 100));
  const recentSessions = [...data.focusSessions].reverse().slice(0, 4);

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <PageHeader
        title="Focus Timer"
        actions={
          <Button variant="secondary" size="sm" onClick={toggleSound} disabled={!caps.webAudioAvailable}>
            {soundOn ? <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundOn ? 'Brown Noise On' : 'Ambient Sound'}
          </Button>
        }
      />

      {/* Focal 12-Column Chronometer Stage + Telemetry Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch lg:min-h-0 lg:flex-1">
        {/* Main Hero Chronometer Stage (7 cols) */}
        <ChamferPanel
          variant="hero"
          chamfer="md"
          accentColor={mode === 'break' ? 'var(--highlight-primary)' : 'var(--accent-primary)'}
          className="lg:col-span-7 w-full p-3 flex flex-col items-center justify-between gap-2"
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
              <label htmlFor="custom-focus-min" className="text-xs font-medium text-[var(--ink-secondary)]">
                Minutes:
              </label>
              <input
                id="custom-focus-min"
                type="number"
                min={5}
                max={180}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Number(e.target.value) || 25)}
                className="w-20 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2 py-0.5 text-xs font-mono tabular-nums text-center focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
          )}

          {/* Hexagonal Bezel + Precision 60-Tick Chronometer Dial */}
          <div ref={dialRef} className="relative flex items-center justify-center" data-testid="focus-timer-dial">
            <svg className="w-[140px] h-[140px] sm:w-[148px] sm:h-[148px]" viewBox="0 0 280 280" aria-hidden="true">
              <polygon
                points={hexOuterPoints}
                fill="none"
                stroke={mode === 'break' ? 'var(--highlight-primary)' : 'var(--accent-primary)'}
                strokeWidth="1.2"
                strokeDasharray="6 6"
                strokeOpacity={running ? '0.65' : '0.25'}
                className={running && hudIntensity.level !== 'minimal' && !hudIntensity.paused ? 'hud-reticle-spin' : undefined}
              />
              <circle
                cx="140"
                cy="140"
                r="128"
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth="2"
                strokeDasharray="1 9"
                className={hudIntensity.level !== 'minimal' && !hudIntensity.paused ? 'hud-reticle-spin' : undefined}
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
                    strokeOpacity={isMajor ? 0.55 : 0.4}
                    strokeWidth={isMajor ? 1.8 : 1}
                  />
                );
              })}
              <circle
                cx="140"
                cy="140"
                r="58"
                fill="var(--accent-primary)"
                opacity={0.08 + progressRatio * 0.32}
              />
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
              <span role="timer" aria-live="off" aria-label={`${mm}:${ss} remaining`} className="font-hud text-2xl sm:text-3xl font-bold tabular-nums tracking-tight text-[var(--ink-primary)]">
                {mm}:{ss}
              </span>
              <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)] mt-0.5">
                {running ? (progressRatio >= 0.95 ? 'COOLDOWN' : 'ENGAGED') : 'STANDBY'}
              </span>
            </div>
          </div>
          <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{timerAnnouncement}</span>

          <div className="w-full max-w-md">
            <Input
              aria-label="Focus intention"
              placeholder="Single intention for this block (e.g., Draft section 2)"
              value={intention}
              onChange={(e) => setIntention(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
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

        {/* Right Telemetry & Session Ledger (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-2.5 min-w-0">
          <ChamferPanel chamfer="md" accentTop accentColor="var(--signal-emerald)" className="p-3 sm:p-3.5 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[var(--ink-secondary)]">
                  Daily Focus Quota
                </p>
                <p className="font-display text-xl sm:text-2xl font-bold tabular-nums text-[var(--ink-primary)] mt-0.5 leading-none">
                  {todayMinutes}
                  <span className="ml-1.5 font-mono text-xs font-normal text-[var(--ink-muted)]">
                    / {dailyGoalMinutes}m
                  </span>
                </p>
              </div>
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--signal-emerald)] shrink-0">
                {dailyGoalPct}%
              </span>
            </div>

            <SegmentedGauge
              percent={dailyGoalPct}
              segments={16}
              height={5}
              color="var(--signal-emerald)"
              label={`Daily focus quota ${dailyGoalPct}%`}
            />

            <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-0.5">
              <div className="min-w-0 pr-2 text-center">
                <p className="text-[10.5px] text-[var(--ink-muted)] truncate">Block</p>
                <p className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                  {Math.round(totalSeconds / 60)}m
                </p>
              </div>
              <div className="min-w-0 px-2 text-center">
                <p className="text-[10.5px] text-[var(--ink-muted)] truncate">Pulls</p>
                <p className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                  {sessionDistractions}
                </p>
              </div>
              <div className="min-w-0 pl-2 text-center">
                <p className="text-[10.5px] text-[var(--ink-muted)] truncate">Blocked</p>
                <p className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                  {data.focusSettings.distractingSites.length}
                </p>
              </div>
            </div>

            <div className="pt-1.5 border-t border-[var(--border-subtle)] space-y-1">
              <p className="text-[11px] font-medium text-[var(--ink-secondary)]">
                7-Day Focus Rhythm
              </p>
              <div className="flex h-10 items-end gap-1.5">
                {last7Series.map((day) => {
                  const barPct = Math.max(
                    day.minutes > 0 ? 16 : 5,
                    Math.min(100, Math.round((day.minutes / Math.max(30, dailyGoalMinutes)) * 100)),
                  );
                  return (
                    <div key={day.date} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-0.5">
                      <div className="flex h-7 items-end bg-[var(--surface-subtle)]">
                        <div
                          className="w-full bg-[var(--accent-primary)] transition-all duration-300"
                          style={{ height: `${barPct}%` }}
                          title={`${day.date}: ${day.minutes}m`}
                        />
                      </div>
                      <span className="text-center font-mono text-[9.5px] leading-none text-[var(--ink-muted)]">
                        {day.date.slice(8)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </ChamferPanel>

          <ChamferPanel variant="quiet" chamfer="md" className="p-2.5 flex-1 flex flex-col gap-1">
            <SectionHeader
              title="Recent Sessions"
              subtitle={`${data.focusSessions.length} logged`}
            />
            {recentSessions.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-1">
                <p className="text-xs text-[var(--ink-muted)]">No sessions yet.</p>
              </div>
            ) : (
              <ul className="hud-row-list max-h-[96px] overflow-y-auto overscroll-contain pr-0.5">
                {recentSessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[var(--ink-primary)]">{session.intention}</p>
                      <p className="text-[10.5px] text-[var(--ink-muted)]">
                        {session.date} · {session.mode}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                      {session.durationMinutes}m
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </ChamferPanel>
        </div>
      </div>

      {/* Bottom 2-Column Distraction Guard & Trigger Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
        <ChamferPanel variant="quiet" chamfer="md" className="lg:col-span-6 p-2.5 flex flex-col gap-1.5 min-w-0">
          <SectionHeader
            title="Distraction Boundaries"
            subtitle={`${data.focusSettings.distractingSites.length} blocked`}
          />
          <form onSubmit={handleAddSite} className="flex gap-2">
            <input
              aria-label="Add distracting website"
              placeholder="e.g., news-site.com, social feed..."
              value={newSite}
              onChange={(e) => setNewSite(e.target.value)}
              className="min-w-0 flex-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1 font-mono text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!newSite.trim() || savingSite}>
              Add Site
            </Button>
          </form>
          {data.focusSettings.distractingSites.length === 0 ? (
            <p className="text-[11px] text-[var(--ink-muted)]">
              Add sites to stay aware of common distractions.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-[56px] overflow-y-auto overscroll-contain">
              {data.focusSettings.distractingSites.map((site) => (
                <div
                  key={site}
                  className="inline-flex items-center gap-1.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2 py-0.5"
                >
                  <span className="font-mono text-[11px] text-[var(--ink-primary)]">{site}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveSite(site)}
                    aria-label={`Remove ${site}`}
                    className="text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </ChamferPanel>

        <ChamferPanel variant="quiet" chamfer="md" className="lg:col-span-6 p-2.5 flex flex-col gap-1.5 min-w-0">
          <SectionHeader
            title="Distraction Log"
            subtitle={data.distractions.length > 0 ? `${data.distractions.length} logged` : undefined}
          />
          <form onSubmit={handleLogDistraction} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              aria-label="What pulled your attention?"
              placeholder="Phone alert, chat tab..."
              value={distractionSource}
              onChange={(e) => setDistractionSource(e.target.value)}
              className="min-w-0 flex-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <input
              aria-label="Optional adjustment"
              placeholder="Adjustment for next block"
              value={distractionNote}
              onChange={(e) => setDistractionNote(e.target.value)}
              className="min-w-0 flex-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              className="shrink-0"
              disabled={!distractionSource.trim() || savingDistraction}
            >
              {savingDistraction ? 'Saving...' : 'Record'}
            </Button>
          </form>
          {data.distractions.length > 0 && (
            <div className="hud-row-list pt-1.5 border-t border-[var(--border-subtle)] max-h-[64px] overflow-y-auto overscroll-contain pr-0.5">
              {data.distractions
                .slice(-4)
                .reverse()
                .map((d) => (
                  <div
                    key={d.id}
                    className="flex items-baseline justify-between gap-2 py-1 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 truncate">
                      <span className="text-xs font-medium text-[var(--ink-primary)]">{d.source}</span>
                      {d.note && (
                        <span className="ml-1.5 text-[11px] text-[var(--ink-muted)]">· {d.note}</span>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] text-[var(--ink-muted)]">
                      {d.date}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </ChamferPanel>
      </div>
    </div>
  );
};
