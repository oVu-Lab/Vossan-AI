import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Check,
  Copy,
  Dumbbell,
  Play,
  Plus,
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
import { ChamferPanel, SegmentedGauge, TelemetryRibbon } from '../design-system/hud';
import { HudPanel } from '../design-system/HudPanel';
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

  const handleQuickLogPreset = async (preset: (typeof quickMovePresets)[number]) => {
    try {
      await logWorkoutSession({
        id: `ws-${Date.now()}`,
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
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Workouts & Activity"
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => navigate('/workouts/library')}>
              Library
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setActivityModal(true)}>
              <Activity className="w-3.5 h-3.5" />
              Log Movement
            </Button>
            <Button size="sm" onClick={() => navigate('/workouts/session')}>
              <Play className="w-3.5 h-3.5" />
              Start Session
            </Button>
          </>
        }
      />

      <TelemetryRibbon
        testId="workouts-telemetry-ribbon"
        items={[
          {
            label: 'This Week',
            value: `${last7Count}/${weeklyGoalSessions}`,
            note: `${weeklyProgressPct}%`,
            accentColor: 'var(--accent-primary)',
            active: last7Count > 0,
          },
          {
            label: 'Total Movement',
            value: `${totalMinutes}m`,
            note: `${sessions.length} sessions`,
            accentColor: 'var(--signal-emerald)',
            active: totalMinutes > 0,
          },
          {
            label: 'Templates',
            value: data.workoutTemplates.length,
            accentColor: 'var(--highlight-primary)',
            active: data.workoutTemplates.length > 0,
          },
          {
            label: 'Avg Session',
            value: avgMinutes > 0 ? `${avgMinutes}m` : '15–25m',
            accentColor: 'var(--signal-teal)',
            active: avgMinutes > 0,
          },
        ]}
      />

      {/* Clean 2-Bay Operating Cockpit: Tabbed Movement Hero (8 cols) + 7-Day Cadence & Activity (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch lg:min-h-0 lg:flex-1">
        <div className="lg:col-span-8 min-w-0 flex flex-col">
          <HudPanel
            code="WK-01"
            title={
              deckTab === 'routines'
                ? 'Quick-Start Routines'
                : deckTab === 'quick-log'
                  ? 'Quick Log Presets'
                  : 'Exercise Spotlight'
            }
            hero
            watermark="WK"
            actions={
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
            }
          >
            {deckTab === 'routines' && (
              <div className="flex flex-col gap-3 flex-1 justify-between">
                <div
                  className={`grid ${
                    data.workoutTemplates.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
                  } gap-2.5`}
                >
                  {data.workoutTemplates.map((tpl, idx) => {
                    const totalSets = tpl.exercises.reduce((sum, ex) => sum + ex.sets, 0);
                    return (
                      <div
                        key={tpl.id}
                        className="group relative chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] hover:border-[var(--accent-primary)] p-3 pl-4 flex flex-col justify-between gap-2 transition-colors"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-0 top-2 bottom-2 w-[2.5px] bg-[var(--accent-strong)] opacity-75 group-hover:bg-[var(--accent-primary)] group-hover:opacity-100"
                        />
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.09em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] truncate">
                                RT-0{idx + 1} · {tpl.category} · {tpl.estimatedMinutes}m · {totalSets} sets
                              </p>
                              <h3 className="font-display text-[13.5px] font-semibold text-[var(--ink-primary)] leading-snug truncate">
                                {tpl.name}
                              </h3>
                            </div>
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => navigate(`/workouts/session/${tpl.id}`)}
                              className="shrink-0 sm:!min-h-[28px] !py-0.5 !px-3"
                            >
                              <Play className="w-3 h-3" />
                              Start
                            </Button>
                          </div>
                          <ul className="hud-row-list">
                            {tpl.exercises.slice(0, 3).map((ex) => (
                              <li
                                key={ex.exerciseId}
                                className="flex items-center justify-between gap-2 py-0.5 text-[11px] font-mono"
                              >
                                <span className="truncate text-[var(--ink-primary)]">{ex.name}</span>
                                <span className="shrink-0 text-[10px] text-[var(--ink-muted)] tabular-nums">
                                  {ex.sets}×{ex.reps} · {ex.restSeconds}s
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)]">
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
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {quickMovePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void handleQuickLogPreset(preset)}
                    className="text-left chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] px-3 py-2.5 hover:border-[var(--accent-primary)] transition-colors flex flex-col justify-between gap-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] truncate">
                        {preset.type} · {preset.minutes}m
                      </span>
                      <Plus className="w-3.5 h-3.5 text-[var(--signal-emerald)] shrink-0" />
                    </div>
                    <p className="font-display text-xs font-semibold text-[var(--ink-primary)] leading-tight truncate">
                      {preset.title}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)] truncate">{preset.cue}</p>
                  </button>
                ))}
              </div>
            )}

            {deckTab === 'exercises' && (
              <div className="flex flex-col gap-2.5 flex-1 justify-between">
                <div className="hud-row-list">
                  {data.exercises.slice(0, 6).map((ex) => (
                    <div key={ex.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-xs font-semibold text-[var(--ink-primary)] truncate leading-tight">
                          {ex.name}
                        </p>
                        <p className="font-mono text-[9.5px] uppercase text-[var(--ink-muted)] truncate">
                          {ex.category} · {ex.muscleGroup}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)] shrink-0">
                        {ex.defaultSets}×{ex.defaultReps}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)]">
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
          </HudPanel>
        </div>

        <aside className="lg:col-span-4 min-w-0 flex flex-col">
          <HudPanel
            code="WK-02"
            title="7-Day Cadence"
            subtitle={`${last7Count} active ${last7Count === 1 ? 'session' : 'sessions'} this week`}
            compact
          >
            <div className="flex flex-1 flex-col justify-between gap-3">
              <div className="space-y-3">
                <div className="grid grid-cols-7 gap-1">
                  {last7Days.map((day) => {
                    const active = day.mins > 0;
                    return (
                      <div
                        key={day.key}
                        className={`chamfer-xs border px-0.5 py-1.5 text-center flex flex-col items-center justify-between gap-0.5 ${
                          active
                            ? 'border-[var(--signal-emerald)]/50 bg-[var(--signal-emerald)]/12'
                            : day.isToday
                              ? 'border-[var(--accent-primary)]/45 bg-[var(--accent-soft)]/30'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-panel)]'
                        }`}
                      >
                        <span className="font-mono text-[9px] uppercase text-[var(--ink-muted)]">{day.dayLabel}</span>
                        <span
                          className={`font-mono text-[10px] font-semibold tabular-nums ${
                            active ? 'text-[var(--signal-emerald)]' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {active ? `${day.mins}m` : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-[var(--border-subtle)]">
                  <SectionHeader title="Recent Activity" subtitle={`${sessions.length} logged`} />
                  {sessions.length === 0 ? (
                    <div className="mecha-empty-bay px-2.5 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">LOG-00 // STANDBY</p>
                        <p className="text-[11px] text-[var(--ink-muted)]">No sessions yet.</p>
                      </div>
                      <Button size="sm" variant="secondary" className="shrink-0 sm:!min-h-[26px] !py-0.5 !px-2.5" onClick={() => setActivityModal(true)}>
                        Log
                      </Button>
                    </div>
                  ) : (
                    <ul className="hud-row-list">
                      {sessions.slice(0, 6).map((session) => (
                        <li
                          key={session.id}
                          className="flex items-center justify-between gap-2 py-1 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-[var(--ink-primary)]">{session.title}</p>
                            <p className="font-mono text-[9.5px] text-[var(--ink-muted)]">
                              {session.date} · {session.durationMinutes}m · {session.activityType}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSession(session)}
                            aria-label={`Delete session ${session.title}`}
                            className="shrink-0 p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] font-mono text-[var(--ink-muted)]">
                <span>MOVEMENT REWARD</span>
                <span className="text-[var(--highlight-primary)] font-semibold">+30 pending XP / session</span>
              </div>
            </div>
          </HudPanel>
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
        <ChamferPanel chamfer="md" variant="hero" accentTop className="lg:col-span-5 p-3.5 space-y-2 min-w-0">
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
        </ChamferPanel>

        <ChamferPanel chamfer="md" variant="quiet" className="lg:col-span-7 p-3.5 space-y-2 min-w-0">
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
        </ChamferPanel>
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

  const toggleSet = (exIdx: number, setIdx: number) => {
    setExerciseLogs((prev) =>
      prev.map((ex, ei) => {
        if (ei !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, si) => {
            if (si !== setIdx) return s;
            const nextDone = !s.completed;
            if (nextDone) {
              playInterfaceSound('complete');
              const restCfg = template?.exercises[ei]?.restSeconds ?? 60;
              if (restCfg > 0) {
                setRestTotalSeconds(restCfg);
                setRestSecondsLeft(restCfg);
              }
            }
            return { ...s, completed: nextDone };
          }),
        };
      }),
    );
  };

  const handleFinish = async () => {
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
    pushToast({ title: 'Workout session saved', description: `${minutes} minutes recorded.`, tone: 'success' });
    navigate('/workouts');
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
              <Button size="sm" onClick={handleFinish}>Save & Finish (+30 XP)</Button>
            </div>
          }
        />
      </div>

      <div className="grid lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-8 space-y-2.5">
          {restSecondsLeft > 0 && (
            <ChamferPanel chamfer="sm" accentTop className="p-3 space-y-2 border-[var(--accent-primary)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
                  <Timer className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Rest & breathe between sets</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-display tabular-nums text-base font-bold text-[var(--accent-primary)]">{restSecondsLeft}s</span>
                  <Button size="sm" variant="secondary" onClick={() => setRestSecondsLeft(0)}>
                    Skip Rest
                  </Button>
                </div>
              </div>
              <SegmentedGauge percent={restPct} segments={18} height={5} label="Rest countdown" />
            </ChamferPanel>
          )}

          {exerciseLogs.map((ex, ei) => (
            <ChamferPanel key={ex.exerciseId} chamfer="sm" className="p-3 space-y-2">
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">{ex.name}</h2>
              <div className="grid sm:grid-cols-3 gap-2">
                {ex.sets.map((s, si) => (
                  <button
                    key={s.setNumber}
                    type="button"
                    onClick={() => toggleSet(ei, si)}
                    className={`flex items-center justify-between px-3 py-1.5 chamfer-xs border text-xs transition-colors cursor-pointer min-h-[40px] sm:min-h-[32px] ${
                      s.completed
                        ? 'bg-[var(--signal-emerald)] text-[#020810] font-semibold border-[var(--signal-emerald)]'
                        : 'bg-[var(--surface-canvas)] text-[var(--ink-primary)] border-[var(--border-strong)] hud-interactive'
                    }`}
                  >
                    <span className="font-mono tabular-nums">
                      Set {s.setNumber} · {s.reps}
                    </span>
                    <Check className={`w-3.5 h-3.5 ${s.completed ? 'opacity-100' : 'opacity-25'}`} />
                  </button>
                ))}
              </div>
            </ChamferPanel>
          ))}
        </div>

        <ChamferPanel chamfer="md" className="lg:col-span-4 p-3.5 space-y-2.5">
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
        </ChamferPanel>
      </div>
    </div>
  );
};
