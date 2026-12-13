import { motion } from 'motion/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { getLastNDays, toDateKey } from '../../domain/dates';
import type { FocusSession } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { triggerMicroHaptic, MECHA_SPRING_SNAPPY } from '../design-system/interactionCraft';
import { shouldIgnoreKeyboardShortcut, type ShortcutTargetLike } from '../layout/commandPaletteModel';
import { Button, Input, SectionHeader, SegmentedTabs } from '../design-system/primitives';
import { CommandHeader, SegmentedGauge } from '../design-system/hud';
import { useModalFocus } from '../design-system/modalFocus';
import { playInterfaceSound } from '../design-system/sound';
import { useHudIntensity } from '../design-system/useHudIntensity';
import { triggerHudHaptic } from '../effects/triggerHudHaptic';
import { triggerHudBurst } from '../effects/triggerHudBurst';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';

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

interface FocusLocationState {
  focusTaskId?: string;
  focusTaskTitle?: string;
  focusMinutes?: number;
}

export const FocusPage: React.FC = () => {
  const { data, services, logFocusSession, logDistraction, saveFocusSettings, toggleTask, pushToast } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);
  const { soundOn, toggle: toggleSound } = useFocusAmbience();

  const preferredFocusMin = Math.max(10, Math.min(90, data?.focusSettings.preferredSessionMinutes ?? 25));
  const preferredBreakMin = Math.max(3, Math.min(30, data?.focusSettings.breakMinutes ?? 5));

  const [mode, setMode] = useState<'short' | 'deep' | 'custom' | 'break'>('short');
  const [customMinutes, setCustomMinutes] = useState(35);
  const [intention, setIntention] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const appliedHandoffKeyRef = useRef<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(preferredFocusMin * 60);
  const [running, setRunning] = useState(false);
  const [sessionDistractions, setSessionDistractions] = useState(0);
  const [timerAnnouncement, setTimerAnnouncement] = useState('');

  const [newSite, setNewSite] = useState('');
  const [distractionSource, setDistractionSource] = useState('');
  const [distractionNote, setDistractionNote] = useState('');
  const [savingSite, setSavingSite] = useState(false);
  const [savingDistraction, setSavingDistraction] = useState(false);
  const [consoleTab, setConsoleTab] = useState<'stats' | 'boundaries' | 'history'>('stats');
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const telemetryPanelRef = useRef<HTMLElement>(null);
  const closeTelemetry = useCallback(() => setTelemetryOpen(false), []);
  useModalFocus(telemetryOpen, telemetryPanelRef, closeTelemetry);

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

  const applyDurationMinutes = useCallback(
    (minutes: number) => {
      const clamped = Math.max(5, Math.min(180, Math.round(minutes)));
      const deepMin = Math.max(50, preferredFocusMin * 2);
      if (clamped === preferredFocusMin) {
        setMode('short');
      } else if (clamped === deepMin) {
        setMode('deep');
      } else {
        setMode('custom');
        setCustomMinutes(clamped);
      }
    },
    [preferredFocusMin],
  );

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
    const navState = (location.state ?? null) as FocusLocationState | null;
    const params = new URLSearchParams(location.search);
    const queryTaskId = params.get('taskId');
    const targetId = navState?.focusTaskId ?? queryTaskId;
    if (!targetId) return;
    const handoffKey = `${targetId}:${location.key}`;
    if (appliedHandoffKeyRef.current === handoffKey) return;

    const matchedTask = data?.tasks.find((t) => t.id === targetId);
    const title = matchedTask?.title ?? navState?.focusTaskTitle;
    const mins = matchedTask?.estimatedMinutes ?? navState?.focusMinutes;

    if (!title && !data) return;
    appliedHandoffKeyRef.current = handoffKey;
    setLinkedTaskId(targetId);
    if (title) setIntention(title);
    if (typeof mins === 'number' && Number.isFinite(mins) && mins >= 5) {
      applyDurationMinutes(mins);
    }
  }, [location.state, location.search, location.key, data, applyDurationMinutes]);

  useEffect(() => {
    if (running && !activeSessionIdRef.current) {
      activeSessionIdRef.current = `fs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      completionDispatchedRef.current = false;
    }
  }, [running]);

  useEffect(() => {
    if (!running && !activeSessionIdRef.current) {
      setSecondsLeft(totalSeconds);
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
        emitMechaVfx({
          x: bounds.left + bounds.width / 2,
          y: bounds.top + bounds.height / 2,
          color: '#2CF6FF',
          xpLabel: '+30 XP',
          sparkCount: 16,
        });
        triggerHudBurst({
          x: bounds.left + bounds.width / 2,
          y: bounds.top + bounds.height / 2,
          color: '#2E8BFF',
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

  const handleStart = useCallback(() => {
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
  }, [secondsLeft, hudIntensity.level]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (telemetryOpen) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const target = e.target as (ShortcutTargetLike & { closest?: (sel: string) => unknown }) | null;
      if (shouldIgnoreKeyboardShortcut(target)) return;
      if (target?.closest?.('button, a, [role="button"], [role="dialog"]')) return;
      e.preventDefault();
      if (running) {
        setRunning(false);
        setTimerAnnouncement('Focus session paused.');
      } else {
        handleStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [running, telemetryOpen, handleStart]);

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
    activeSessionIdRef.current = null;
    setSecondsLeft(totalSeconds);
    setSessionDistractions(0);
  };

  const linkedTask = linkedTaskId ? data.tasks.find((t) => t.id === linkedTaskId) ?? null : null;
  const todayOpenTasks = data.tasks
    .filter((t) => t.date === today && !t.completed)
    .sort((a, b) => a.order - b.order)
    .slice(0, 4);

  const handleSelectPlannerTask = (taskId: string, title: string, minutes: number) => {
    triggerMicroHaptic('detent');
    playInterfaceSound('toggle');
    if (!running) {
      activeSessionIdRef.current = null;
      completionDispatchedRef.current = false;
      const clamped = Math.max(5, Math.min(180, Math.round(minutes)));
      setSecondsLeft(clamped * 60);
    }
    setLinkedTaskId(taskId);
    setIntention(title);
    applyDurationMinutes(minutes);
  };

  const isMidSessionPaused = !running && secondsLeft < totalSeconds && secondsLeft > 0;

  const handleNudgeMinutes = (delta: number) => {
    if (running) return;
    const currentMin = Math.round(totalSeconds / 60);
    const nextMin = Math.max(5, Math.min(180, currentMin + delta));
    const appliedDeltaMin = nextMin - currentMin;
    if (appliedDeltaMin === 0) return;
    if (isMidSessionPaused && secondsLeft + appliedDeltaMin * 60 < 60) return;
    triggerMicroHaptic('detent');
    playInterfaceSound('toggle');
    setMode('custom');
    setCustomMinutes(nextMin);
    if (isMidSessionPaused) {
      setSecondsLeft((prev) => Math.max(60, prev + appliedDeltaMin * 60));
    }
  };

  const handleQuickDistraction = async () => {
    setSessionDistractions((c) => c + 1);
    playInterfaceSound('toggle');
    triggerMicroHaptic('detent');
    try {
      await logDistraction({
        id: `dist-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        date: today,
        timestamp: new Date().toISOString(),
        source: 'Quick pull',
        note: intention.trim() ? `During: ${intention.trim()}` : '',
      });
    } catch {
      // Keep local pull count incremented even if storage fails
    }
  };

  const handleCompleteLinkedTask = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!linkedTask || linkedTask.completed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX > 0 ? event.clientX : rect.left + rect.width / 2;
    const y = event.clientY > 0 ? event.clientY : rect.top + rect.height / 2;
    playInterfaceSound('complete');
    triggerMicroHaptic('detent');
    emitMechaVfx({
      x,
      y,
      color: '#22FF9B',
      xpLabel: '+15 XP',
      sparkCount: 14,
    });
    void toggleTask(linkedTask);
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
    <div className="flex flex-col gap-2 lg:h-full lg:min-h-0">
      <CommandHeader
        code="FC-01"
        title="Focus Timer"
        telemetry={[
          {
            label: 'State',
            value: running ? 'ENGAGED' : 'STANDBY',
            accentColor: running ? 'var(--accent-primary)' : 'var(--ink-muted)',
            active: running,
          },
          {
            label: 'Quota',
            value: `${todayMinutes}/${dailyGoalMinutes}m`,
            accentColor: 'var(--signal-emerald)',
            active: todayMinutes > 0,
          },
        ]}
        actions={
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setTelemetryOpen((open) => !open)}
              aria-expanded={telemetryOpen}
              aria-controls="focus-telemetry-console"
              data-testid="focus-telemetry-toggle"
              className="!min-h-[28px] !py-0.5 !px-2.5 font-mono !text-[10px] uppercase tracking-[0.09em]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>FC-02 Telemetry</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={toggleSound}
              disabled={!caps.webAudioAvailable}
              className="!min-h-[28px] !py-0.5 !px-2.5"
            >
              {soundOn ? <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden xl:inline">{soundOn ? 'Brown Noise On' : 'Ambient Sound'}</span>
            </Button>
          </>
        }
      />

      {/* Unboxed Chrono-Reactor Focus Stage (Peripheral Chrome Quiets When Engaged) */}
      <div className="relative flex flex-col flex-1 min-h-0 min-w-0">
        <section
          aria-label="Holographic chrono reactor"
          data-testid="focus-chrono-stage"
          data-engaged={running ? 'true' : 'false'}
          className="vossan-chrono-chamber w-full flex-1 min-h-0 flex flex-col items-center justify-between gap-2 sm:gap-2.5 py-2 px-3 sm:px-6 overflow-y-auto overscroll-contain"
        >
            {/* Top Cockpit Mode Switches (Quiet on engagement) */}
            <div className="vossan-chrono-peripheral relative z-10 shrink-0 w-full flex flex-wrap items-center justify-center gap-2 pt-0.5">
              {(
                [
                  ['short', `${preferredFocusMin}m Sprint`, 'STD'],
                  ['deep', `${Math.max(50, preferredFocusMin * 2)}m Deep`, 'OVR'],
                  ['custom', 'Custom', 'CFG'],
                  ['break', 'Recovery', 'BRK'],
                ] as const
              ).map(([id, label, code]) => (
                <button
                  key={id}
                  type="button"
                  disabled={running}
                  data-active={mode === id ? 'true' : 'false'}
                  aria-pressed={mode === id}
                  onClick={() => {
                    if (!running) {
                      activeSessionIdRef.current = null;
                      triggerMicroHaptic('detent');
                      setMode(id);
                    }
                  }}
                  className="vossan-cockpit-switch mecha-detent-node relative overflow-hidden inline-flex items-center gap-2 min-h-[34px] px-3.5 text-[11px] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {mode === id && (
                    <motion.span
                      layoutId="focus-mode-blade"
                      transition={MECHA_SPRING_SNAPPY}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--endfield-accent)] shadow-[0_0_8px_var(--endfield-accent)]"
                    />
                  )}
                  <span className="relative z-10 text-[9.5px] opacity-65">{code}</span>
                  <span className="relative z-10">{label}</span>
                </button>
              ))}
              {!running && (
                <div className="inline-flex items-center gap-1 pl-2 border-l border-[var(--border-subtle)]" role="group" aria-label="Adjust focus duration">
                  <button
                    type="button"
                    onClick={() => handleNudgeMinutes(-5)}
                    disabled={Math.round(totalSeconds / 60) <= 5 || (isMidSessionPaused && secondsLeft <= 360)}
                    aria-label="Decrease focus duration by 5 minutes"
                    data-testid="focus-nudge-minus-5"
                    className="inline-flex items-center gap-0.5 min-h-[30px] px-2 font-mono text-[10.5px] font-bold vossan-tabular border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--endfield-accent)] hover:text-[var(--endfield-accent)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <Minus className="w-3 h-3" aria-hidden="true" />
                    <span>5m</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudgeMinutes(5)}
                    disabled={Math.round(totalSeconds / 60) >= 180}
                    aria-label="Increase focus duration by 5 minutes"
                    data-testid="focus-nudge-plus-5"
                    className="inline-flex items-center gap-0.5 min-h-[30px] px-2 font-mono text-[10.5px] font-bold vossan-tabular border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--endfield-accent)] hover:text-[var(--endfield-accent)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>5m</span>
                  </button>
                </div>
              )}
              {mode === 'custom' && !running && (
                <div className="inline-flex items-center gap-2 pl-2 border-l border-[var(--border-subtle)]">
                  <label htmlFor="custom-focus-min" className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                    MIN
                  </label>
                  <input
                    id="custom-focus-min"
                    type="number"
                    min={5}
                    max={180}
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(Number(e.target.value) || 25)}
                    className="w-16 border-b-2 border-[var(--border-strong)] bg-transparent px-2 py-0.5 text-xs font-mono font-bold vossan-tabular text-center text-[var(--ink-primary)] focus:outline-none focus:border-[var(--endfield-accent)]"
                  />
                </div>
              )}
            </div>

            <div className="relative z-10 w-full flex flex-1 min-h-0 flex-col items-center justify-center gap-2 sm:gap-2.5 py-0.5">
              {/* Unboxed Centerpiece 60-Tick Chronometer Stage with Subtle Volumetric Halo */}
              <div ref={dialRef} className="endfield-reactor-halo relative flex items-center justify-center" data-testid="focus-timer-dial">
                <svg className="w-[clamp(164px,27vh,232px)] h-[clamp(164px,27vh,232px)]" viewBox="0 0 280 280" aria-hidden="true">
                  <polygon
                    points={hexOuterPoints}
                    fill="none"
                    stroke={mode === 'break' ? 'var(--highlight-primary)' : 'var(--accent-primary)'}
                    strokeWidth="1.2"
                    strokeDasharray="6 6"
                    strokeOpacity={running ? '0.68' : '0.22'}
                    className={running && hudIntensity.level !== 'minimal' && !hudIntensity.paused ? 'hud-reticle-spin' : undefined}
                  />
                  <circle
                    cx="140"
                    cy="140"
                    r="127"
                    fill="none"
                    stroke="var(--accent-primary)"
                    strokeWidth="1.5"
                    strokeDasharray="1 10"
                    strokeOpacity={running ? '0.65' : '0.3'}
                    className={running && hudIntensity.level !== 'minimal' && !hudIntensity.paused ? 'hud-reticle-spin' : undefined}
                  />
                  {Array.from({ length: 60 }).map((_, i) => {
                    const angle = (i / 60) * 2 * Math.PI - Math.PI / 2;
                    const isMajor = i % 5 === 0;
                    const r1 = isMajor ? 113 : 117;
                    const r2 = 123;
                    return (
                      <line
                        key={i}
                        x1={140 + r1 * Math.cos(angle)}
                        y1={140 + r1 * Math.sin(angle)}
                        x2={140 + r2 * Math.cos(angle)}
                        y2={140 + r2 * Math.sin(angle)}
                        stroke={isMajor ? 'var(--accent-primary)' : 'var(--border-strong)'}
                        strokeOpacity={isMajor ? 0.6 : 0.38}
                        strokeWidth={isMajor ? 1.8 : 1}
                      />
                    );
                  })}
                  <circle
                    cx="140"
                    cy="140"
                    r="62"
                    fill="var(--accent-primary)"
                    opacity={running ? 0.1 + progressRatio * 0.24 : 0.04}
                  />
                  <circle cx="140" cy="140" r={r} fill="none" stroke="var(--surface-subtle)" strokeWidth="7" />
                  <circle
                    cx="140"
                    cy="140"
                    r={r}
                    fill="none"
                    stroke={mode === 'break' ? 'var(--highlight-primary)' : 'var(--accent-primary)'}
                    strokeWidth="7"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 140 140)"
                    className="transition-all duration-500 ease-linear"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[var(--ink-muted)] mb-1">
                    {mode === 'break' ? 'RECOVERY' : 'FOCUS BLOCK'}
                  </span>
                  <span role="timer" aria-live="off" aria-label={`${mm}:${ss} remaining`} className="font-display text-[clamp(1.75rem,4.4vh,2.75rem)] font-bold tabular-nums tracking-tight text-[var(--ink-primary)] leading-none">
                    {mm}:{ss}
                  </span>
                  <span
                    className={`mt-2 inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.16em] uppercase ${
                      running ? 'text-[var(--accent-strong)] dark:text-[var(--accent-primary)]' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5"
                      style={{
                        backgroundColor: running ? 'var(--accent-primary)' : 'var(--border-strong)',
                      }}
                    />
                    {running ? (progressRatio >= 0.95 ? 'COOLDOWN' : 'ENGAGED') : 'STANDBY'}
                  </span>
                </div>
              </div>
              <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{timerAnnouncement}</span>

              {/* Unboxed Hairline Intention Trough + Planner Task Link */}
              <div className="w-full max-w-lg space-y-2">
                <div className="border-b border-[var(--border-strong)] focus-within:border-[var(--endfield-accent)] transition-colors pb-1.5 flex items-center gap-2.5">
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--endfield-accent)] shrink-0">
                    TARGET
                  </span>
                  <input
                    type="text"
                    aria-label="Focus intention"
                    placeholder="Single intention for this block (e.g., Draft architecture spec)"
                    value={intention}
                    onChange={(e) => {
                      setIntention(e.target.value);
                      if (linkedTask && e.target.value.trim() !== linkedTask.title) {
                        setLinkedTaskId(null);
                      }
                    }}
                    className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                  />
                  {linkedTask && (
                    <button
                      type="button"
                      onClick={() => setLinkedTaskId(null)}
                      aria-label="Unlink planner task"
                      className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0 p-0.5"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {linkedTask && (
                  <div
                    data-testid="focus-linked-task-bar"
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--surface-panel)]/70"
                  >
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] truncate">
                      LINKED · <strong className="text-[var(--ink-primary)]">{linkedTask.title}</strong> ({linkedTask.estimatedMinutes}m)
                    </span>
                    {linkedTask.completed ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-[var(--signal-emerald)] shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Done
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleCompleteLinkedTask}
                        data-testid="focus-complete-task-btn"
                        className="inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] border border-[var(--signal-emerald)]/60 bg-[var(--signal-emerald)]/12 text-[var(--signal-emerald)] hover:bg-[var(--signal-emerald)]/22 transition-colors cursor-pointer shrink-0"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Complete Task</span>
                      </button>
                    )}
                  </div>
                )}

                {!running && !linkedTask && todayOpenTasks.length > 0 && (
                  <div className="vossan-chrono-peripheral flex flex-wrap items-center justify-center gap-1.5" data-testid="focus-planner-task-pills">
                    {todayOpenTasks.map((task) => {
                      const active = linkedTaskId === task.id;
                      return (
                        <button
                          key={task.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectPlannerTask(task.id, task.title, task.estimatedMinutes)}
                          className={`inline-flex items-center gap-1.5 max-w-[210px] px-2.5 py-1 font-mono text-[10px] border transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--endfield-accent)] bg-[var(--endfield-accent)]/15 text-[var(--endfield-accent)] font-bold'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)]/60 text-[var(--ink-secondary)] hover:border-[var(--endfield-accent)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          <span className="truncate">{task.title}</span>
                          <span className="vossan-tabular opacity-75 shrink-0">{task.estimatedMinutes}m</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-0.5 shrink-0">
                {!running ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.955, y: 1 }}
                    transition={MECHA_SPRING_SNAPPY}
                    data-testid="focus-start-cta"
                    className="vossan-focal-cta min-h-[40px] px-7 text-xs"
                    onClick={handleStart}
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{secondsLeft < totalSeconds ? 'Resume Focus' : 'Start Focus'}</span>
                  </motion.button>
                ) : (
                  <motion.div whileTap={{ scale: 0.96, y: 1 }} transition={MECHA_SPRING_SNAPPY}>
                    <Button size="md" variant="secondary" className="min-h-[40px] px-6" onClick={() => setRunning(false)}>
                      <Pause className="w-3.5 h-3.5" />
                      Pause
                    </Button>
                  </motion.div>
                )}
                {running && (
                  <Button
                    size="sm"
                    variant="secondary"
                    data-testid="focus-quick-distraction-btn"
                    onClick={() => void handleQuickDistraction()}
                    className="min-h-[36px]"
                  >
                    <Zap className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
                    <span>+1 Distraction{sessionDistractions > 0 ? ` (${sessionDistractions})` : ''}</span>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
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
                    activeSessionIdRef.current = null;
                    setRunning(false);
                    setSecondsLeft(totalSeconds);
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>

          {/* Unboxed Hairline Bottom Telemetry Rail (Quiets When Engaged) */}
          <div data-testid="focus-quota-strip" className="vossan-chrono-peripheral relative z-10 shrink-0 w-full pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] vossan-tabular">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <svg viewBox="0 0 84 18" className="h-4 w-20 shrink-0" aria-hidden="true">
                {last7Series.map((day, idx) => {
                  const h = day.minutes === 0 ? 3 : Math.min(16, Math.max(5, Math.round((day.minutes / dailyGoalMinutes) * 16)));
                  return (
                    <rect
                      key={day.date}
                      x={idx * 12 + 1}
                      y={18 - h}
                      width="8"
                      height={h}
                      fill={day.date === today ? 'var(--endfield-accent)' : day.minutes > 0 ? 'var(--signal-emerald)' : 'currentColor'}
                      fillOpacity={day.date === today ? 1 : day.minutes > 0 ? 0.65 : 0.2}
                    />
                  );
                })}
              </svg>
              <span>QUOTA <strong className="text-[var(--ink-primary)]">{todayMinutes}/{dailyGoalMinutes}M</strong> ({dailyGoalPct}%)</span>
              <span>PULLS <strong className="text-[var(--ink-primary)]">{sessionDistractions}</strong></span>
              <span>BLOCKED <strong className="text-[var(--ink-primary)]">{data.focusSettings.distractingSites.length}</strong></span>
              <span>AUDIO <strong className={soundOn ? 'text-[var(--endfield-accent)]' : 'text-[var(--ink-primary)]'}>{soundOn ? 'ON' : 'OFF'}</strong></span>
            </div>
            <button
              type="button"
              onClick={() => setTelemetryOpen(true)}
              className="text-[var(--endfield-accent)] hover:underline cursor-pointer"
            >
              Inspect Stats & Boundaries →
            </button>
          </div>
        </section>

        {/* On-Demand Docked FC-02 Telemetry Console Drawer */}
        {telemetryOpen &&
          (() => {
            const overlay = (
          <div
            className="fixed inset-0 z-[70] flex items-stretch justify-end bg-black/50 backdrop-blur-[2px]"
            onClick={() => setTelemetryOpen(false)}
          >
        <aside
          ref={telemetryPanelRef}
          id="focus-telemetry-console"
          data-testid="focus-telemetry-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Focus telemetry console"
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          className="endfield-docked-terminal endfield-drawer-slide w-full sm:w-[420px] h-full flex flex-col pt-safe pb-safe"
        >
          <div className="flex-1 overflow-y-auto overscroll-contain p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">
              <span className="endfield-invert-plate">FC-02</span>
              <h2 className="font-display text-[13px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-primary)]">
                TELEMETRY
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setTelemetryOpen(false)}
              aria-label="Close focus telemetry console"
              data-testid="focus-telemetry-close"
              className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
            <div className="mb-3.5">
              <SegmentedTabs<'stats' | 'boundaries' | 'history'>
                ariaLabel="Focus console view"
                active={consoleTab}
                onChange={setConsoleTab}
                items={[
                  { id: 'stats', label: 'Stats' },
                  { id: 'boundaries', label: 'Boundaries' },
                  { id: 'history', label: 'History' },
                ]}
              />
            </div>
            {consoleTab === 'stats' && (
              <div className="flex flex-1 flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] uppercase tracking-[0.11em] text-[var(--ink-secondary)]">
                        Ambient Audio
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {soundOn ? 'Low-pass brown noise active' : 'Local synthesized brown noise'}
                      </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={toggleSound} disabled={!caps.webAudioAvailable}>
                      {soundOn ? <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" /> : <VolumeX className="w-3.5 h-3.5" />}
                      {soundOn ? 'On' : 'Off'}
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-[var(--ink-secondary)]">Daily Focus Quota</p>
                        <p className="font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)] mt-0.5 leading-none">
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

                    <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-1">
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
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-1.5">
                  <p className="text-[11px] font-medium text-[var(--ink-secondary)]">7-Day Focus Rhythm</p>
                  <div className="flex h-12 items-end gap-1.5">
                    {last7Series.map((day) => {
                      const barPct = Math.max(
                        day.minutes > 0 ? 16 : 5,
                        Math.min(100, Math.round((day.minutes / Math.max(30, dailyGoalMinutes)) * 100)),
                      );
                      return (
                        <div key={day.date} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-0.5">
                          <div className="flex h-8 items-end bg-[var(--surface-subtle)]">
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
              </div>
            )}

            {consoleTab === 'boundaries' && (
              <div className="flex flex-col gap-3">
                <div className="space-y-2">
                  <SectionHeader
                    title="Distraction Boundaries"
                    subtitle={`${data.focusSettings.distractingSites.length} blocked`}
                  />
                  <form onSubmit={handleAddSite} className="flex gap-2">
                    <input
                      aria-label="Add distracting website"
                      placeholder="e.g., news-site.com..."
                      value={newSite}
                      onChange={(e) => setNewSite(e.target.value)}
                      className="min-w-0 flex-1 mecha-input px-2.5 py-1 font-mono text-xs text-[var(--ink-primary)] focus:outline-none"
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
                    <div className="flex flex-wrap gap-1.5">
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
                </div>

                <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
                  <SectionHeader
                    title="Distraction Log"
                    subtitle={data.distractions.length > 0 ? `${data.distractions.length} logged` : undefined}
                  />
                  <form onSubmit={handleLogDistraction} className="flex flex-col gap-2">
                    <div className="flex gap-2">
                      <input
                        aria-label="What pulled your attention?"
                        placeholder="Phone alert, chat tab..."
                        value={distractionSource}
                        onChange={(e) => setDistractionSource(e.target.value)}
                        className="min-w-0 flex-1 mecha-input px-2.5 py-1 text-xs text-[var(--ink-primary)] focus:outline-none"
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
                    </div>
                    <input
                      aria-label="Optional adjustment"
                      placeholder="Adjustment for next block (optional)"
                      value={distractionNote}
                      onChange={(e) => setDistractionNote(e.target.value)}
                      className="min-w-0 w-full mecha-input px-2.5 py-1 text-xs text-[var(--ink-primary)] focus:outline-none"
                    />
                  </form>
                  {data.distractions.length > 0 && (
                    <div className="hud-row-list pt-1.5 border-t border-[var(--border-subtle)]">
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
                </div>
              </div>
            )}

            {consoleTab === 'history' && (
              <div className="flex flex-1 flex-col gap-2">
                <SectionHeader
                  title="Recent Sessions"
                  subtitle={`${data.focusSessions.length} logged`}
                />
                {recentSessions.length === 0 ? (
                  <div className="mecha-empty-bay flex-1 flex flex-col items-center justify-center text-center gap-0.5 py-6 px-2">
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                      No sessions yet
                    </span>
                    <p className="text-[11px] text-[var(--ink-muted)]">No sessions yet.</p>
                  </div>
                ) : (
                  <ul className="hud-row-list">
                    {[...data.focusSessions].reverse().slice(0, 8).map((session) => (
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
              </div>
            )}
          </div>
        </aside>
          </div>
            );
            return typeof document === 'undefined' ? overlay : createPortal(overlay, document.body);
          })()}
      </div>
    </div>
  );
};
