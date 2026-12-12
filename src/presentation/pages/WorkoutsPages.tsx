import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Check,
  Copy,
  Dumbbell,
  Minus,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Timer,
  Trash2,
} from 'lucide-react';
import { toDateKey } from '../../domain/dates';
import type { WorkoutExerciseLog, WorkoutSession, WorkoutTemplate } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import {
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Input,
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader, SegmentedGauge } from '../design-system/hud';
import { triggerMicroHaptic } from '../design-system/interactionCraft';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../design-system/sound';

/* -------------------------------------------------------------------------- */
/* Screen 12: Workout & Activity Dashboard                                    */
/* -------------------------------------------------------------------------- */
export const WorkoutsDashboardPage: React.FC = () => {
  const { data, logWorkoutSession, deleteWorkoutSession, pushToast } = useApp();
  const navigate = useNavigate();
  const [activityModal, setActivityModal] = useState(false);
  const [deckTab, setDeckTab] = useState<'routines' | 'quick-log' | 'exercises'>('routines');

  const [actTitle, setActTitle] = useState('');
  const [actType, setActType] = useState<WorkoutSession['activityType']>('walking');
  const [actMinutes, setActMinutes] = useState('25');
  const [actEffort, setActEffort] = useState<WorkoutSession['perceivedEffort']>('moderate');
  const [actNotes, setActNotes] = useState('');
  const [loggingActivity, setLoggingActivity] = useState(false);
  const [confirmDeleteSession, setConfirmDeleteSession] = useState<WorkoutSession | null>(null);

  const workoutsUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'workouts-dashboard',
            title: 'Movement',
            subtitle: `${data.workoutTemplates.length} templates`,
            groups: [
              {
                id: 'workouts-actions',
                items: [
                  {
                    id: 'wk-log-movement',
                    kind: 'action' as const,
                    label: 'Log Movement',
                    icon: 'plus' as const,
                    emphasis: 'primary' as const,
                    onSelect: () => setActivityModal(true),
                  },
                  {
                    id: 'wk-start-session',
                    kind: 'link' as const,
                    label: 'Start Session',
                    icon: 'play' as const,
                    to: '/workouts/session',
                  },
                ],
              },
              {
                id: 'workouts-nav',
                title: 'Section',
                items: [
                  {
                    id: 'wk-overview',
                    kind: 'link' as const,
                    label: 'Overview',
                    icon: 'dumbbell' as const,
                    to: '/workouts',
                    active: true,
                  },
                  {
                    id: 'wk-library',
                    kind: 'link' as const,
                    label: 'Exercise Library',
                    icon: 'compass' as const,
                    to: '/workouts/library',
                  },
                ],
              },
            ],
          }
        : null,
    [data],
  );
  useRegisterContextualUtility(workoutsUtilityConfig);

  if (!data) return null;

  const sessions = [...data.workoutSessions].sort((a, b) => b.date.localeCompare(a.date));
  const totalMinutes = sessions.reduce((s, w) => s + w.durationMinutes, 0);
  const last7Count = sessions.filter((s) => s.date >= toDateKey(new Date(Date.now() - 7 * 86400_000))).length;
  const avgMinutes = sessions.length > 0 ? Math.round(totalMinutes / sessions.length) : 0;
  const weeklyGoalSessions = 4;
  const weeklyProgressPct = Math.min(100, Math.round((last7Count / weeklyGoalSessions) * 100));

  const last7Days = Array.from({ length: 7 }, (_, idx) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - (6 - idx));
    const key = toDateKey(dt);
    const dayLabel = dt.toLocaleDateString('en-US', { weekday: 'short' });
    const mins = sessions
      .filter((s) => s.date === key)
      .reduce((acc, s) => acc + s.durationMinutes, 0);
    return { key, dayLabel, mins, isToday: idx === 6 };
  });

  const quickMovePresets: Array<{
    id: string;
    title: string;
    type: WorkoutSession['activityType'];
    minutes: number;
    effort: WorkoutSession['perceivedEffort'];
    cue: string;
  }> = [
    { id: 'qm-walk', title: 'Brisk Outdoor Walk', type: 'walking', minutes: 20, effort: 'light', cue: 'Steady pace, fresh air' },
    { id: 'qm-mob', title: 'Desk Mobility Flow', type: 'stretching', minutes: 10, effort: 'light', cue: 'Neck, shoulders & hips' },
    { id: 'qm-run', title: 'Easy Zone-2 Run', type: 'running', minutes: 25, effort: 'moderate', cue: 'Conversational cadence' },
    { id: 'qm-stretch', title: 'Evening Unwind Stretch', type: 'stretching', minutes: 15, effort: 'light', cue: 'Lower back & hamstrings' },
    { id: 'qm-cycle', title: 'Steady Cycling Ride', type: 'cycling', minutes: 30, effort: 'moderate', cue: 'Low-impact endurance' },
    { id: 'qm-recov', title: 'Active Recovery Day', type: 'movement', minutes: 15, effort: 'light', cue: 'Gentle joint circulation' },
  ];

  const resolveVfxOrigin = (event?: React.MouseEvent<HTMLElement>) => {
    const rect = event?.currentTarget?.getBoundingClientRect();
    if (rect && (rect.width > 0 || rect.height > 0)) {
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
    return { x: window.innerWidth / 2, y: window.innerHeight * 0.35 };
  };

  const handleQuickLogPreset = async (
    preset: (typeof quickMovePresets)[number],
    event?: React.MouseEvent<HTMLElement>,
  ) => {
    const origin = resolveVfxOrigin(event);
    try {
      await logWorkoutSession({
        id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: preset.title,
        activityType: preset.type,
        date: toDateKey(),
        durationMinutes: preset.minutes,
        exercises: [],
        notes: preset.cue,
        perceivedEffort: preset.effort,
        createdAt: new Date().toISOString(),
      });
      playInterfaceSound('complete');
      triggerMicroHaptic('detent');
      emitMechaVfx({
        x: origin.x,
        y: origin.y,
        color: '#22FF9B',
        xpLabel: '+30 XP',
        sparkCount: 12,
      });
      pushToast({
        title: `${preset.title} logged`,
        description: `${preset.minutes}m recorded (+30 pending XP).`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Could not record session',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleRepeatSession = async (
    session: WorkoutSession,
    event?: React.MouseEvent<HTMLElement>,
  ) => {
    const origin = resolveVfxOrigin(event);
    try {
      await logWorkoutSession({
        id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        templateId: session.templateId,
        title: session.title,
        activityType: session.activityType,
        date: toDateKey(),
        durationMinutes: session.durationMinutes,
        exercises: session.exercises.map((ex) => ({
          ...ex,
          sets: ex.sets.map((s) => ({ ...s })),
        })),
        notes: session.notes,
        perceivedEffort: session.perceivedEffort,
        createdAt: new Date().toISOString(),
      });
      playInterfaceSound('complete');
      triggerMicroHaptic('detent');
      emitMechaVfx({
        x: origin.x,
        y: origin.y,
        color: '#22FF9B',
        xpLabel: '+30 XP',
        sparkCount: 12,
      });
      pushToast({
        title: `${session.title} repeated`,
        description: `${session.durationMinutes}m logged for today (+30 pending XP).`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Could not repeat session',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actTitle.trim()) return;
    setLoggingActivity(true);
    try {
      await logWorkoutSession({
        id: `ws-${Date.now()}`,
        title: actTitle.trim(),
        activityType: actType,
        date: toDateKey(),
        durationMinutes: Math.max(1, Number(actMinutes) || 20),
        exercises: [],
        notes: actNotes.trim(),
        perceivedEffort: actEffort,
        createdAt: new Date().toISOString(),
      });
      setActivityModal(false);
      setActTitle('');
      setActNotes('');
      pushToast({ title: 'Movement session recorded', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not record session',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setLoggingActivity(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <CommandHeader
        code="WK-00"
        title="Workouts & Activity"
        subtitle="General fitness tracking only — not medical or physical therapy advice."
        telemetryTestId="workouts-telemetry-ribbon"
        telemetry={[
          {
            label: 'Week',
            value: `${last7Count}/${weeklyGoalSessions}`,
            accentColor: 'var(--accent-primary)',
            active: last7Count > 0,
          },
          {
            label: 'Total',
            value: `${totalMinutes}m`,
            accentColor: 'var(--signal-emerald)',
            active: totalMinutes > 0,
          },
          {
            label: 'Templates',
            value: data.workoutTemplates.length,
            accentColor: 'var(--highlight-primary)',
            active: data.workoutTemplates.length > 0,
          },
        ]}
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => navigate('/workouts/library')} className="!min-h-[28px] !py-0.5 !px-2.5">
              Library
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setActivityModal(true)} className="!min-h-[28px] !py-0.5 !px-2.5">
              <Activity className="w-3.5 h-3.5" />
              Log Movement
            </Button>
            <button
              type="button"
              onClick={() => navigate('/workouts/session')}
              className="vossan-focal-cta min-h-[28px] px-3.5 py-1 text-[11px]"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start Session</span>
            </button>
          </>
        }
      />

      {/* Top Unboxed Kinetic Telemetry Band (Pure-SVG 7-Day Cadence Waveform) */}
      <section aria-label="Weekly kinetic cadence" className="vossan-kinetic-band px-4 py-3 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <div>
            <span className="block font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
              Weekly Output
            </span>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-display text-2xl font-bold vossan-tabular text-[var(--ink-primary)] leading-none">
                {last7Count}
              </span>
              <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                / {weeklyGoalSessions} target ({weeklyProgressPct}%)
              </span>
            </div>
          </div>
          <svg viewBox="0 0 168 34" className="h-8 w-36 sm:w-44 shrink-0 overflow-visible" aria-hidden="true">
            {last7Days.map((day, idx) => {
              const maxDayMins = Math.max(30, ...last7Days.map((d) => d.mins));
              const h = day.mins > 0 ? Math.max(8, Math.round((day.mins / maxDayMins) * 28)) : 3;
              return (
                <g key={day.key}>
                  <rect
                    x={idx * 24 + 2}
                    y={30 - h}
                    width="14"
                    height={h}
                    fill={day.mins > 0 ? 'var(--signal-emerald)' : day.isToday ? 'var(--endfield-accent)' : 'currentColor'}
                    fillOpacity={day.mins > 0 ? 0.9 : day.isToday ? 0.55 : 0.16}
                  />
                  <text
                    x={idx * 24 + 9}
                    y="34"
                    textAnchor="middle"
                    fontSize="6"
                    fontFamily="var(--font-mono)"
                    fill="currentColor"
                    fillOpacity={day.isToday ? '0.9' : '0.45'}
                  >
                    {day.dayLabel.slice(0, 1)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className="flex items-center gap-4 font-mono text-[10.5px] vossan-tabular text-[var(--ink-secondary)]">
          <span>VOLUME <strong className="text-[var(--ink-primary)]">{totalMinutes}m</strong></span>
          <span className="opacity-35">/</span>
          <span>REWARD <strong className="text-[var(--highlight-primary)]">+30 XP</strong></span>
        </div>
      </section>

      {/* Open Asymmetric Loadout Bay + Hairline Session Log Rail (Zero Box Walls) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch lg:min-h-0 lg:flex-1 pt-1">
        <section className="lg:col-span-8 min-w-0 flex flex-col gap-2.5 lg:min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="endfield-invert-plate">WK-01</span>
              <h2 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                {deckTab === 'routines'
                  ? 'Conditioning Loadout'
                  : deckTab === 'quick-log'
                    ? 'Quick-Log Presets'
                    : 'Exercise Index'}
              </h2>
            </div>
            <SegmentedTabs<'routines' | 'quick-log' | 'exercises'>
              ariaLabel="Movement bay view"
              active={deckTab}
              onChange={setDeckTab}
              items={[
                { id: 'routines', label: 'Routines' },
                { id: 'quick-log', label: 'Quick Log' },
                { id: 'exercises', label: 'Exercises' },
              ]}
            />
          </div>

          {deckTab === 'routines' && (
            <div className="flex flex-col gap-2 flex-1 min-h-0 justify-between">
              <div className="space-y-2 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
                {data.workoutTemplates.map((tpl, idx) => {
                  const totalSets = tpl.exercises.reduce((sum, ex) => sum + ex.sets, 0);
                  return (
                    <article
                      key={tpl.id}
                      className="vossan-loadout-strip group relative px-5 py-4"
                    >
                      <div className="grid sm:grid-cols-12 gap-4 items-center">
                        <div className="sm:col-span-5 flex items-start gap-3 min-w-0">
                          <div className="shrink-0 text-right pr-2.5 border-r border-[var(--border-subtle)]/70">
                            <span className="block font-mono text-[9.5px] font-semibold tracking-[0.12em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                              RT-{String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="block font-display text-2xl font-bold tabular-nums leading-none text-[var(--ink-primary)] mt-0.5">
                              {tpl.estimatedMinutes}
                            </span>
                            <span className="block font-mono text-[8.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)] mt-0.5">
                              MIN
                            </span>
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                              {tpl.category} · {totalSets} sets
                            </p>
                            <h3 className="font-display text-[15px] font-semibold text-[var(--ink-primary)] leading-snug">
                              {tpl.name}
                            </h3>
                            <div className="pt-0.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => navigate(`/workouts/session/${tpl.id}`)}
                                className="sm:!min-h-[28px] !py-0.5 !px-3"
                              >
                                <Play className="w-3 h-3" />
                                Launch
                              </Button>
                            </div>
                          </div>
                        </div>

                        <ul className="sm:col-span-7 divide-y divide-[var(--border-subtle)]/45 border-t sm:border-t-0 sm:border-l border-[var(--border-subtle)]/60 pt-2.5 sm:pt-0 sm:pl-4">
                          {tpl.exercises.slice(0, 3).map((ex) => (
                            <li
                              key={ex.exerciseId}
                              className="flex items-center justify-between gap-2 py-1 first:pt-0 last:pb-0 text-[11.5px]"
                            >
                              <span className="truncate text-[var(--ink-primary)]">{ex.name}</span>
                              <span className="shrink-0 font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                                {ex.sets}×{ex.reps} · {ex.restSeconds}s
                              </span>
                            </li>
                          ))}
                          {tpl.exercises.length > 3 && (
                            <li className="pt-1 text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                              +{tpl.exercises.length - 3} more exercises in routine
                            </li>
                          )}
                        </ul>
                      </div>
                    </article>
                  );
                })}
              </div>
              {/* Rapid Conditioning 1-Click Micro-Sessions */}
              <div className="pt-2 space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.15em] text-[var(--ink-muted)]">
                    Quick Log
                  </span>
                  <button
                    type="button"
                    onClick={() => setDeckTab('quick-log')}
                    className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
                  >
                    ALL PRESETS →
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {quickMovePresets.slice(0, 3).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={(e) => void handleQuickLogPreset(preset, e)}
                      className="vossan-loadout-strip text-left px-3.5 py-2.5 flex flex-col justify-between gap-1 cursor-pointer !border-l-[var(--signal-emerald)]"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-hud text-base font-bold tabular-nums text-[var(--ink-primary)]">
                          {preset.minutes}<span className="font-mono text-[9px] font-normal text-[var(--ink-muted)] ml-0.5">M</span>
                        </span>
                        <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--signal-emerald)]">
                          + LOG
                        </span>
                      </div>
                      <p className="font-display text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {preset.title}
                      </p>
                      <p className="font-mono text-[9.5px] text-[var(--ink-muted)] truncate">
                        {preset.type}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)]">
                <span>{data.workoutTemplates.length} templates ready</span>
                <Link
                  to="/workouts/library"
                  className="uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  Manage All →
                </Link>
              </div>
            </div>
          )}

          {deckTab === 'quick-log' && (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {quickMovePresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={(e) => void handleQuickLogPreset(preset, e)}
                  className="vossan-loadout-strip group relative text-left px-4 py-3 flex flex-col justify-between gap-1.5 cursor-pointer !border-l-[var(--signal-emerald)]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-lg font-bold tabular-nums text-[var(--ink-primary)]">
                      {preset.minutes}<span className="font-mono text-[10px] font-normal text-[var(--ink-muted)] ml-0.5">MIN</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--signal-emerald)]">
                      <Plus className="w-3 h-3" />
                      Log
                    </span>
                  </div>
                  <p className="font-display text-xs font-semibold text-[var(--ink-primary)] leading-tight truncate">
                    {preset.title}
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)] truncate">
                    {preset.type} · {preset.cue}
                  </p>
                </button>
              ))}
              </div>
            </div>
          )}

          {deckTab === 'exercises' && (
            <div className="flex flex-col gap-2.5 flex-1 min-h-0 justify-between">
              <div className="divide-y divide-[var(--border-subtle)]/60 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
                {data.exercises.slice(0, 6).map((ex, idx) => (
                  <div key={ex.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)] shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <p className="font-display text-xs font-semibold text-[var(--ink-primary)] truncate leading-tight">
                          {ex.name}
                        </p>
                        <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)] truncate">
                          {ex.category} · {ex.muscleGroup}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)] shrink-0">
                      {ex.defaultSets}×{ex.defaultReps}
                    </span>
                  </div>
                ))}
              </div>
              <div className="shrink-0 flex items-center justify-between pt-2.5 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)]">
                <span>{data.exercises.length} exercises indexed</span>
                <Link
                  to="/workouts/library"
                  className="uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  Manage All →
                </Link>
              </div>
            </div>
          )}
        </section>

        <aside className="lg:col-span-4 min-w-0 flex flex-col justify-between gap-3 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] pt-3 lg:pt-0 lg:pl-5 lg:min-h-0 lg:overflow-y-auto overscroll-contain">
          <div className="space-y-4">
            <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <span className="endfield-invert-plate">WK-02</span>
                <h2 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                  Session Log
                </h2>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] tabular-nums">
                {sessions.length} logged
              </span>
            </div>

            {/* Non-duplicated Session Averages */}
            <div className="grid grid-cols-2 gap-3 pb-3 border-b border-[var(--border-subtle)]/75">
              <div>
                <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  AVG DURATION
                </span>
                <span className="block font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)] mt-0.5">
                  {avgMinutes}<span className="font-mono text-[11px] font-normal text-[var(--ink-muted)] ml-0.5">m</span>
                </span>
              </div>
              <div>
                <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  COMPLETED
                </span>
                <span className="block font-display text-2xl font-bold tabular-nums text-[var(--signal-emerald)] mt-0.5">
                  {sessions.length}
                </span>
              </div>
            </div>

            {/* Hairline Recent Activity Log */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  RECENT SESSIONS
                </span>
                <button
                  type="button"
                  onClick={() => setActivityModal(true)}
                  className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
                >
                  + Log Movement
                </button>
              </div>
              {sessions.length === 0 ? (
                <div className="py-3 border-l-2 border-[var(--border-strong)] pl-3 space-y-2">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                    No workouts yet
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    Launch a conditioning routine on the left, tap a 1-click quick preset, or log a custom session.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)]/55">
                  {sessions.slice(0, 8).map((session) => (
                    <li
                      key={session.id}
                      className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--ink-primary)]">{session.title}</p>
                        <p className="font-mono text-[9.5px] text-[var(--ink-muted)] tabular-nums">
                          {session.date} · {session.durationMinutes}m · {session.activityType}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => void handleRepeatSession(session, e)}
                          aria-label={`Repeat session ${session.title}`}
                          data-testid={`workout-repeat-session-${session.id}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--signal-emerald)] hover:border-[var(--signal-emerald)]/60 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>+ Repeat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSession(session)}
                          aria-label={`Delete session ${session.title}`}
                          className="shrink-0 p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <Link
              to="/workouts/library"
              className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-secondary)] hover:text-[var(--endfield-accent)] transition-colors"
            >
              Exercise Library →
            </Link>
            <button
              type="button"
              onClick={() => navigate('/workouts/session')}
              className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
            >
              Free Session →
            </button>
          </div>
        </aside>
      </div>

      <Dialog open={activityModal} onClose={() => setActivityModal(false)} title="Log Activity or Movement">
        <form onSubmit={handleLogActivity} className="space-y-4">
          <Input label="Activity title" placeholder="e.g., Morning walk in the park" value={actTitle} onChange={(e) => setActTitle(e.target.value)} required />
          <div className="grid sm:grid-cols-3 gap-3">
            <Select
              label="Type"
              value={actType}
              onChange={(e) => setActType(e.target.value as WorkoutSession['activityType'])}
              options={[
                { value: 'walking', label: 'Walking' },
                { value: 'running', label: 'Running' },
                { value: 'cycling', label: 'Cycling' },
                { value: 'stretching', label: 'Stretching' },
                { value: 'sports', label: 'Sports' },
                { value: 'movement', label: 'General Movement' },
                { value: 'workout', label: 'Workout' },
                { value: 'other', label: 'Other' },
              ]}
            />
            <Input label="Minutes" type="number" min={1} max={300} value={actMinutes} onChange={(e) => setActMinutes(e.target.value)} />
            <Select
              label="Effort"
              value={actEffort}
              onChange={(e) => setActEffort(e.target.value as WorkoutSession['perceivedEffort'])}
              options={[
                { value: 'light', label: 'Light / Recovery' },
                { value: 'moderate', label: 'Moderate' },
                { value: 'challenging', label: 'Challenging' },
              ]}
            />
          </div>
          <TextArea label="Session notes" rows={2} value={actNotes} onChange={(e) => setActNotes(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setActivityModal(false)} disabled={loggingActivity}>Cancel</Button>
            <Button type="submit" disabled={loggingActivity}>{loggingActivity ? 'Saving...' : 'Save Activity (+30 pending XP)'}</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteSession)}
        title="Delete this workout session?"
        description={`"${confirmDeleteSession?.title ?? ''}" on ${confirmDeleteSession?.date ?? ''} will be permanently removed from this device, including its XP record. This cannot be undone.`}
        confirmLabel="Delete session"
        onConfirm={() => {
          const session = confirmDeleteSession;
          setConfirmDeleteSession(null);
          if (session) void deleteWorkoutSession(session.id, true);
        }}
        onCancel={() => setConfirmDeleteSession(null)}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 13: Workout Library (Templates & Exercises)                         */
/* -------------------------------------------------------------------------- */
export const WorkoutLibraryPage: React.FC = () => {
  const { data, saveWorkoutTemplate, deleteWorkoutTemplate, pushToast } = useApp();
  const navigate = useNavigate();
  const [exFilter, setExFilter] = useState('all');
  const [tplModal, setTplModal] = useState(false);

  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplCat, setTplCat] = useState('Strength');
  const [selectedExIds, setSelectedExIds] = useState<string[]>(['ex-bodyweight-squat', 'ex-pushup']);
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState<WorkoutTemplate | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);

  const libraryUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'workouts-library',
            title: 'Library',
            subtitle: `${data.exercises.length} movements`,
            groups: [
              {
                id: 'wk-lib-actions',
                items: [
                  {
                    id: 'wk-lib-new-tpl',
                    kind: 'action' as const,
                    label: 'New Template',
                    icon: 'plus' as const,
                    emphasis: 'primary' as const,
                    onSelect: () => setTplModal(true),
                  },
                ],
              },
              {
                id: 'wk-lib-filter',
                title: 'Movement Type',
                layout: 'chips' as const,
                items: ['all', 'bodyweight', 'strength', 'mobility', 'balance', 'cardio'].map((cat) => ({
                  id: `wk-ex-${cat}`,
                  kind: 'action' as const,
                  label: cat === 'all' ? 'All' : cat.charAt(0).toUpperCase() + cat.slice(1),
                  shortLabel: cat === 'all' ? 'All' : cat === 'bodyweight' ? 'Body' : cat.slice(0, 6),
                  active: exFilter === cat,
                  onSelect: () => setExFilter(cat),
                })),
              },
              {
                id: 'wk-lib-nav',
                title: 'Section',
                items: [
                  {
                    id: 'wk-lib-back',
                    kind: 'link' as const,
                    label: 'Workouts Home',
                    icon: 'arrowLeft' as const,
                    to: '/workouts',
                  },
                  {
                    id: 'wk-lib-session',
                    kind: 'link' as const,
                    label: 'Start Session',
                    icon: 'play' as const,
                    to: '/workouts/session',
                  },
                ],
              },
            ],
          }
        : null,
    [data, exFilter],
  );
  useRegisterContextualUtility(libraryUtilityConfig);

  if (!data) return null;

  const filteredExercises = data.exercises.filter((e) => exFilter === 'all' || e.category === exFilter);

  const handleDuplicate = async (tpl: WorkoutTemplate) => {
    const now = new Date().toISOString();
    await saveWorkoutTemplate({
      ...tpl,
      id: `tpl-${Date.now()}`,
      name: `${tpl.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    });
    pushToast({ title: 'Template duplicated', tone: 'success' });
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || selectedExIds.length === 0) return;
    const now = new Date().toISOString();
    const chosen = data.exercises.filter((ex) => selectedExIds.includes(ex.id));
    setSavingTemplate(true);
    try {
      await saveWorkoutTemplate({
        id: `tpl-${Date.now()}`,
        name: tplName.trim(),
        description: tplDesc.trim() || 'Custom routine',
        category: tplCat,
        estimatedMinutes: chosen.length * 6,
        exercises: chosen.map((ex) => ({
          exerciseId: ex.id,
          name: ex.name,
          sets: ex.defaultSets,
          reps: ex.defaultReps,
          restSeconds: ex.defaultRestSeconds,
        })),
        createdAt: now,
        updatedAt: now,
      });
      setTplModal(false);
      setTplName('');
      setTplDesc('');
      pushToast({ title: 'Workout template created', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not create template',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingTemplate(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Workout Library"
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => navigate('/workouts')}>
              <ArrowLeft className="w-3.5 h-3.5" />
              Workouts
            </Button>
            <Button size="sm" onClick={() => setTplModal(true)}>
              <Plus className="w-3.5 h-3.5" />
              New Template
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        <section className="lg:col-span-5 space-y-3 min-w-0 pb-4 lg:pb-0 lg:pr-5 lg:border-r border-[var(--border-subtle)]">
          <SectionHeader title="Workout Templates" subtitle={`${data.workoutTemplates.length} templates`} />
          <div className="space-y-2">
            {data.workoutTemplates.map((tpl) => (
              <div key={tpl.id} className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)] truncate">{tpl.name}</h3>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {tpl.category} · {tpl.estimatedMinutes} min
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDuplicate(tpl)}
                      aria-label={`Duplicate ${tpl.name}`}
                      className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTemplate(tpl)}
                      aria-label={`Delete ${tpl.name}`}
                      className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <ul className="text-[11px] text-[var(--ink-secondary)] space-y-0.5">
                  {tpl.exercises.slice(0, 4).map((ex) => (
                    <li key={ex.exerciseId} className="font-mono truncate">
                      • {ex.name} — {ex.sets}×{ex.reps} ({ex.restSeconds}s)
                    </li>
                  ))}
                </ul>
                <Button size="sm" variant="secondary" onClick={() => navigate(`/workouts/session/${tpl.id}`)}>
                  <Play className="w-3 h-3" />
                  Start Session
                </Button>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionHeader title="Exercise Library" subtitle={`${filteredExercises.length} movements`} />
            <div className="flex flex-wrap gap-1">
              {['all', 'bodyweight', 'strength', 'mobility', 'balance', 'cardio'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setExFilter(cat)}
                  className={`px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] chamfer-xs cursor-pointer ${
                    exFilter === cat
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-semibold'
                      : 'bg-[var(--surface-panel)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {cat === 'all' ? 'All' : cat}
                </button>
              ))}
            </div>
          </div>
          <div
            className={`grid ${
              filteredExercises.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
            } gap-2`}
          >
            {filteredExercises.map((ex) => (
              <div key={ex.id} className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--ink-muted)] truncate">
                    {ex.category} · {ex.muscleGroup}
                  </p>
                  <span className="text-[9.5px] font-mono text-[var(--accent-strong)] dark:text-[var(--accent-primary)] shrink-0">
                    {ex.defaultSets}×{ex.defaultReps} · {ex.defaultRestSeconds}s
                  </span>
                </div>
                <h3 className="font-display text-xs font-semibold text-[var(--ink-primary)] truncate">{ex.name}</h3>
                <p className="text-[11px] text-[var(--ink-secondary)] leading-snug line-clamp-2">{ex.instructions}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <Dialog open={tplModal} onClose={() => setTplModal(false)} title="Create Workout Template" maxWidthClass="max-w-lg">
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <Input label="Template name" value={tplName} onChange={(e) => setTplName(e.target.value)} required />
          <Input label="Description" value={tplDesc} onChange={(e) => setTplDesc(e.target.value)} />
          <Input label="Category" value={tplCat} onChange={(e) => setTplCat(e.target.value)} />
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-[var(--ink-secondary)] mb-2">Select Exercises</p>
            <div className="max-h-48 overflow-y-auto space-y-1.5 p-2 chamfer-xs border border-[var(--border-subtle)]">
              {data.exercises.map((ex) => {
                const checked = selectedExIds.includes(ex.id);
                return (
                  <label key={ex.id} className="flex items-center gap-2.5 text-sm p-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedExIds((prev) =>
                          prev.includes(ex.id) ? prev.filter((id) => id !== ex.id) : [...prev, ex.id],
                        )
                      }
                      className="h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <span>{ex.name}</span>
                    <span className="ml-auto text-xs font-mono text-[var(--ink-muted)]">{ex.category}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTplModal(false)} disabled={savingTemplate}>Cancel</Button>
            <Button type="submit" disabled={savingTemplate}>{savingTemplate ? 'Saving...' : 'Save Template'}</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteTemplate)}
        title="Delete this workout template?"
        description={`"${confirmDeleteTemplate?.name ?? ''}" will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete template"
        onConfirm={() => {
          const template = confirmDeleteTemplate;
          setConfirmDeleteTemplate(null);
          if (template) void deleteWorkoutTemplate(template.id, true);
        }}
        onCancel={() => setConfirmDeleteTemplate(null)}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 14: Active Workout Session Runner with Rest Timer                   */
/* -------------------------------------------------------------------------- */
export const WorkoutSessionPage: React.FC = () => {
  const { templateId } = useParams<{ templateId?: string }>();
  const navigate = useNavigate();
  const { data, logWorkoutSession, pushToast } = useApp();

  const template = data?.workoutTemplates.find((t) => t.id === templateId) ?? data?.workoutTemplates[0];
  const [title, setTitle] = useState(template?.name ?? 'Open Strength & Mobility Session');
  const [notes, setNotes] = useState('');
  const [effort, setEffort] = useState<WorkoutSession['perceivedEffort']>('moderate');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  const [restTotalSeconds, setRestTotalSeconds] = useState(60);
  const [newExerciseName, setNewExerciseName] = useState('');
  const [savingSession, setSavingSession] = useState(false);

  const [exerciseLogs, setExerciseLogs] = useState<WorkoutExerciseLog[]>(() =>
    (template?.exercises ?? []).map((ex) => ({
      exerciseId: ex.exerciseId,
      name: ex.name,
      sets: Array.from({ length: ex.sets }, (_, i) => ({
        setNumber: i + 1,
        reps: ex.reps,
        completed: false,
      })),
    })),
  );

  useEffect(() => {
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
      setRestSecondsLeft((r) => (r > 0 ? r - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  if (!data) return null;

  const toggleSet = (exIdx: number, setIdx: number, event?: React.MouseEvent<HTMLElement>) => {
    const currentSet = exerciseLogs[exIdx]?.sets[setIdx];
    if (!currentSet) return;
    const nextDone = !currentSet.completed;
    const rect = event?.currentTarget?.getBoundingClientRect();
    const x = rect && rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect && rect.height > 0 ? rect.top + rect.height / 2 : window.innerHeight * 0.4;

    setExerciseLogs((prev) =>
      prev.map((ex, ei) => {
        if (ei !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, completed: nextDone } : s)),
        };
      }),
    );

    if (nextDone) {
      playInterfaceSound('complete');
      triggerMicroHaptic('detent');
      emitMechaVfx({
        x,
        y,
        color: '#22FF9B',
        xpLabel: undefined,
        sparkCount: 10,
      });
      const restCfg = template?.exercises[exIdx]?.restSeconds ?? 60;
      if (restCfg > 0) {
        setRestTotalSeconds(restCfg);
        setRestSecondsLeft(restCfg);
      }
    } else {
      playInterfaceSound('toggle');
    }
  };

  const updateSetReps = (exIdx: number, setIdx: number, nextReps: number) => {
    const safeReps = Math.max(1, Math.min(999, Math.round(nextReps)));
    setExerciseLogs((prev) =>
      prev.map((ex, ei) =>
        ei !== exIdx
          ? ex
          : {
              ...ex,
              sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, reps: safeReps } : s)),
            },
      ),
    );
  };

  const updateSetWeight = (exIdx: number, setIdx: number, raw: string) => {
    const trimmed = raw.trim();
    const parsed = trimmed === '' ? undefined : Math.max(0, Math.min(999, Number(trimmed)));
    if (parsed !== undefined && !Number.isFinite(parsed)) return;
    setExerciseLogs((prev) =>
      prev.map((ex, ei) =>
        ei !== exIdx
          ? ex
          : {
              ...ex,
              sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, weightKg: parsed } : s)),
            },
      ),
    );
  };

  const handleAddSet = (exIdx: number) => {
    playInterfaceSound('toggle');
    triggerMicroHaptic('detent');
    setExerciseLogs((prev) =>
      prev.map((ex, ei) => {
        if (ei !== exIdx) return ex;
        const last = ex.sets[ex.sets.length - 1];
        return {
          ...ex,
          sets: [
            ...ex.sets,
            {
              setNumber: ex.sets.length + 1,
              reps: last?.reps ?? 10,
              weightKg: last?.weightKg,
              completed: false,
            },
          ],
        };
      }),
    );
  };

  const handleAddExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newExerciseName.trim();
    if (!cleaned) return;
    playInterfaceSound('toggle');
    triggerMicroHaptic('detent');
    setExerciseLogs((prev) => [
      ...prev,
      {
        exerciseId: `custom-ex-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: cleaned,
        sets: [
          { setNumber: 1, reps: 10, completed: false },
          { setNumber: 2, reps: 10, completed: false },
          { setNumber: 3, reps: 10, completed: false },
        ],
      },
    ]);
    setNewExerciseName('');
  };

  const nudgeRestTimer = (deltaSeconds: number) => {
    playInterfaceSound('toggle');
    triggerMicroHaptic('detent');
    const nextLeft = Math.max(0, restSecondsLeft + deltaSeconds);
    setRestSecondsLeft(nextLeft);
    if (nextLeft > restTotalSeconds) {
      setRestTotalSeconds(nextLeft);
    }
  };

  const handleFinish = async (event?: React.MouseEvent<HTMLElement>) => {
    if (savingSession) return;
    const rect = event?.currentTarget?.getBoundingClientRect();
    const x = rect && rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect && rect.height > 0 ? rect.top + rect.height / 2 : window.innerHeight * 0.25;
    setSavingSession(true);
    try {
      const minutes = Math.max(1, Math.round(elapsedSeconds / 60));
      await logWorkoutSession({
        id: `ws-${Date.now()}`,
        templateId: template?.id,
        title: title.trim() || 'Workout Session',
        activityType: 'workout',
        date: toDateKey(),
        durationMinutes: minutes,
        exercises: exerciseLogs,
        notes: notes.trim(),
        perceivedEffort: effort,
        createdAt: new Date().toISOString(),
      });
      playInterfaceSound('complete');
      triggerMicroHaptic('detent');
      emitMechaVfx({
        x,
        y,
        color: '#22FF9B',
        xpLabel: '+30 XP',
        sparkCount: 16,
      });
      pushToast({
        title: 'Workout session saved',
        description: `${minutes} minutes recorded (+30 pending XP).`,
        tone: 'success',
      });
      navigate('/workouts');
    } catch (err) {
      pushToast({
        title: 'Could not save workout session',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingSession(false);
    }
  };

  const mm = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const ss = String(elapsedSeconds % 60).padStart(2, '0');
  const restPct = restTotalSeconds > 0 ? Math.round((restSecondsLeft / restTotalSeconds) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Link to="/workouts" className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)]">
          <ArrowLeft className="w-3 h-3" />
          Exit Session
        </Link>
        <PageHeader
          kicker="Active Session"
          title={title}
          subtitle="Check off sets to trigger automatic rest countdowns."
          actions={
            <div className="flex items-center gap-2">
              <span className="font-display tabular-nums text-sm font-bold px-2.5 py-1 chamfer-xs bg-[var(--surface-elevated)] border border-[var(--border-strong)]">
                {mm}:{ss}
              </span>
              <Button size="sm" onClick={(e) => void handleFinish(e)} disabled={savingSession}>
                {savingSession ? 'Saving...' : 'Save & Finish (+30 XP)'}
              </Button>
            </div>
          }
        />
      </div>

      <div className="grid lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-8 space-y-2.5">
          {restSecondsLeft > 0 && (
            <div
              data-testid="workout-rest-timer"
              className="pl-4 pr-3 py-3 border-l-2 border-l-[var(--endfield-accent)] bg-[var(--endfield-accent)]/6 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
                  <Timer className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Rest & breathe between sets</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    data-testid="workout-rest-seconds"
                    className="font-display tabular-nums text-base font-bold text-[var(--accent-primary)] mr-1"
                  >
                    {restSecondsLeft}s
                  </span>
                  <button
                    type="button"
                    onClick={() => nudgeRestTimer(-15)}
                    className="mecha-keycap px-2 py-1 font-mono text-[10px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    -15s
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeRestTimer(15)}
                    className="mecha-keycap px-2 py-1 font-mono text-[10px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    +15s
                  </button>
                  <Button size="sm" variant="secondary" onClick={() => setRestSecondsLeft(0)}>
                    <SkipForward className="w-3 h-3" />
                    Skip
                  </Button>
                </div>
              </div>
              <SegmentedGauge percent={restPct} segments={18} height={5} label="Rest countdown" />
            </div>
          )}

          {exerciseLogs.map((ex, ei) => (
            <div key={ex.exerciseId} data-testid={`workout-exercise-${ei}`} className="vossan-loadout-strip p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)] truncate">{ex.name}</h2>
                <button
                  type="button"
                  onClick={() => handleAddSet(ei)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:border-[var(--accent-primary)]/60 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Set</span>
                </button>
              </div>
              <div className="space-y-1.5">
                {ex.sets.map((s, si) => (
                  <div
                    key={s.setNumber}
                    className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 chamfer-xs border transition-colors ${
                      s.completed
                        ? 'bg-[var(--signal-emerald)]/12 border-[var(--signal-emerald)]/55'
                        : 'bg-[var(--surface-canvas)] border-[var(--border-subtle)]'
                    }`}
                  >
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-secondary)] w-11 shrink-0 tabular-nums">
                      Set {s.setNumber}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateSetReps(ei, si, s.reps - 1)}
                        aria-label={`Decrease reps for ${ex.name} set ${s.setNumber}`}
                        className="inline-flex items-center justify-center w-6 h-6 border border-[var(--border-subtle)] bg-[var(--surface-panel)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={s.reps}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val >= 1) updateSetReps(ei, si, val);
                        }}
                        aria-label={`Reps for ${ex.name} set ${s.setNumber}`}
                        className="w-12 px-1.5 py-0.5 text-center font-mono text-xs tabular-nums bg-[var(--surface-panel)] border border-[var(--border-strong)] text-[var(--ink-primary)] chamfer-xs focus:outline-none focus:border-[var(--accent-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => updateSetReps(ei, si, s.reps + 1)}
                        aria-label={`Increase reps for ${ex.name} set ${s.setNumber}`}
                        className="inline-flex items-center justify-center w-6 h-6 border border-[var(--border-subtle)] bg-[var(--surface-panel)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span className="font-mono text-[9.5px] uppercase text-[var(--ink-muted)]">reps</span>
                    </div>

                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={999}
                        step="any"
                        placeholder="kg"
                        value={s.weightKg ?? ''}
                        onChange={(e) => updateSetWeight(ei, si, e.target.value)}
                        aria-label={`Weight in kg for ${ex.name} set ${s.setNumber}`}
                        className="w-14 px-1.5 py-0.5 text-center font-mono text-xs tabular-nums bg-[var(--surface-panel)] border border-[var(--border-subtle)] text-[var(--ink-primary)] chamfer-xs focus:outline-none focus:border-[var(--accent-primary)]"
                      />
                      <span className="font-mono text-[9.5px] uppercase text-[var(--ink-muted)]">kg</span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => toggleSet(ei, si, e)}
                      aria-pressed={s.completed}
                      aria-label={`${s.completed ? 'Uncheck' : 'Complete'} ${ex.name} set ${s.setNumber}`}
                      className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 chamfer-xs border text-[11px] font-mono uppercase tracking-[0.06em] transition-colors cursor-pointer min-h-[30px] shrink-0 ${
                        s.completed
                          ? 'bg-[var(--signal-emerald)] text-[#020810] font-semibold border-[var(--signal-emerald)]'
                          : 'bg-[var(--surface-panel)] text-[var(--ink-primary)] border-[var(--border-strong)] hover:border-[var(--accent-primary)]'
                      }`}
                    >
                      <Check className={`w-3.5 h-3.5 ${s.completed ? 'opacity-100' : 'opacity-40'}`} />
                      <span>{s.completed ? 'Done' : 'Log'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Compact Inline + Add Exercise Bar */}
          <form
            onSubmit={handleAddExercise}
            data-testid="workout-session-add-exercise-form"
            className="flex items-center gap-2 p-2.5 border border-dashed border-[var(--border-strong)] bg-[var(--surface-panel)]/55 chamfer-xs"
          >
            <input
              type="text"
              value={newExerciseName}
              onChange={(e) => setNewExerciseName(e.target.value)}
              placeholder="Add exercise (e.g., Pull-ups) and press Enter…"
              aria-label="Add exercise to session"
              data-testid="workout-session-add-exercise-input"
              className="flex-1 min-w-0 bg-transparent px-2 py-1 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
            <Button size="sm" variant="secondary" type="submit" disabled={!newExerciseName.trim()}>
              <Plus className="w-3.5 h-3.5" />
              Add Exercise
            </Button>
          </form>
        </div>

        <aside className="lg:col-span-4 lg:border-l border-[var(--border-subtle)] lg:pl-5 space-y-3">
          <SectionHeader title="Session Details" />
          <Input label="Session title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Select
            label="Perceived effort"
            value={effort}
            onChange={(e) => setEffort(e.target.value as WorkoutSession['perceivedEffort'])}
            options={[
              { value: 'light', label: 'Light / Recovery' },
              { value: 'moderate', label: 'Moderate' },
              { value: 'challenging', label: 'Challenging' },
            ]}
          />
          <TextArea label="Session notes" rows={2} placeholder="How did joints and energy feel?" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </aside>
      </div>
    </div>
  );
};
