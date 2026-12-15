import { AnimatePresence, motion } from 'motion/react';
import { MECHA_SPRING_DRAWER, MECHA_SPRING_SNAPPY, triggerMicroHaptic } from '../design-system/interactionCraft';
import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  Clock,
  LayoutGrid,
  MessageSquare,
  Play,
  Plus,
  Repeat,
  Shield,
  Sparkles,
  Target,
  SlidersHorizontal,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { computeAnalyticsRange, getPresetRange } from '../../domain/analytics';
import { addDays, getGreetingForHour, toDateKey } from '../../domain/dates';
import { ACHIEVEMENT_CATALOG } from '../../domain/gamification';
import { calculateGoalProgress } from '../../domain/goals';
import { formatHabitProgressLabel } from '../../domain/habitProgress';
import { computeDashboardGuidance } from '../../domain/nextAction';
import type { DashboardWidgetId, DayBlock, Task, UserPreferences } from '../../domain/types';
import { AdSenseSlot } from '../components/AdSenseSlot';
import { DailyAffirmationCard } from '../components/DailyAffirmationCard';
import { HabitProgressControl } from '../components/HabitProgressControl';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { Button, Dialog, ProgressRing, SegmentedTabs } from '../design-system/primitives';
import {
  DualXpGauge,
  HexBadge,
  HexReactorDial,
  HudEmptyState,
  HudSkeleton,
  StreakEnergyMeter,
  SegmentedGauge,
} from '../design-system/hud';
import { HudPanel } from '../design-system/HudPanel';
import { useModalFocus } from '../design-system/modalFocus';
import { HudChartFrame } from '../design-system/HudChartFrame';
import { summarizeHudChart } from '../design-system/hudChartModel';
import { triggerHudBurst } from '../effects/triggerHudBurst';
import { triggerHudHaptic } from '../effects/triggerHudHaptic';
import { emitMechaVfx, MECHA_REACTOR_SURGE_EVENT } from '../design-system/MechaVfxLayer';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import { playInterfaceSound } from '../design-system/sound';
import { useHudIntensity } from '../design-system/useHudIntensity';
import { DASHBOARD_SIZE_SPANS, persistDashboardWidgetSize, reorderDashboardWidgets, resolveDashboardWidgetSize, type DashboardWidgetSize } from './dashboardLayoutModel';
import type { HudPanelStatus } from '../design-system/HudPanel';

const DashboardEditGrid = lazy(() => import('../components/DashboardEditGrid').then((module) => ({ default: module.DashboardEditGrid })));
const DashboardRhythmChart = lazy(() => import('../components/DashboardRhythmChart').then((module) => ({ default: module.DashboardRhythmChart })));
const ScanSweep = lazy(() => import('../effects/ScanSweep').then((module) => ({ default: module.ScanSweep })));
const DashboardParallaxBinder = lazy(() => import('../effects/DashboardParallaxGrid').then((module) => ({ default: module.DashboardParallaxBinder })));

const PanelTelemetry: React.FC<{ label: string; value?: string | number; tone?: 'neutral' | 'emerald' | 'amber' }> = ({
  label,
  value,
  tone = 'neutral',
}) => (
  <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
    <span>{label}</span>
    {value !== undefined && (
      <strong
        className={
          tone === 'emerald'
            ? 'font-semibold text-[var(--signal-emerald)]'
            : tone === 'amber'
              ? 'font-semibold text-[var(--highlight-primary)]'
              : 'font-semibold text-[var(--ink-primary)]'
        }
      >
        {value}
      </strong>
    )}
  </span>
);

const ChannelLedBar: React.FC<{
  percent: number;
  color: string;
  segments?: number;
  standby?: boolean;
}> = ({ percent, color, segments = 8, standby = false }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const filled = standby ? 0 : Math.round((clamped / 100) * segments);
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center gap-[3px] shrink-0"
    >
      {Array.from({ length: segments }, (_, index) => {
        const active = index < filled;
        const isLeading = active && index === filled - 1;
        return (
          <span
            key={index}
            className="mecha-led-cell h-[8px] w-[6px] sm:w-[7px]"
            data-lit={active ? 'true' : undefined}
            style={
              active
                ? {
                    backgroundColor: color,
                    borderColor: color,
                    boxShadow: isLeading
                      ? `0 0 10px ${color}, inset 0 1px 0 rgba(244,250,255,0.65)`
                      : `0 0 5px ${color}`,
                  }
                : undefined
            }
          />
        );
      })}
    </span>
  );
};

const MemoizedDashboardPanelContent = React.memo(
  ({ children }: { version: readonly unknown[]; children: React.ReactNode }) => <>{children}</>,
  (previous, next) =>
    previous.version.length === next.version.length &&
    previous.version.every((value, index) => Object.is(value, next.version[index])),
);

const ConditionalDashboardWidgetGrid: React.FC<{
  editing: boolean;
  widgets: DashboardWidgetId[];
  hiddenWidgets: DashboardWidgetId[];
  layout: React.ComponentProps<typeof DashboardEditGrid>['layout'];
  panelVersions: Record<DashboardWidgetId, readonly unknown[]>;
  onReorder: (active: DashboardWidgetId, over: DashboardWidgetId) => void;
  onSizeChange: (widget: DashboardWidgetId, size: DashboardWidgetSize) => void;
  onVisibilityToggle: (widget: DashboardWidgetId) => void;
  intensityLevel: 'minimal' | 'standard' | 'max';
  paused: boolean;
  children: React.ReactNode;
}> = ({ editing, widgets, hiddenWidgets, layout, panelVersions, onReorder, onSizeChange, onVisibilityToggle, intensityLevel, paused, children }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const childNodes = React.Children.toArray(children);
  const moveTo = (index: number) => {
    const next = Math.max(0, Math.min(childNodes.length - 1, index));
    setActiveIndex(next);
    const parent = scrollRef.current;
    const card = parent?.children[next] as HTMLElement | undefined;
    if (parent && card) parent.scrollTo({ left: card.offsetLeft - parent.offsetLeft, behavior: 'smooth' });
  };
  return editing ? (
    <Suspense fallback={<HudSkeleton className="min-h-40" bootText="ARRANGING DASHBOARD PANELS…" />}>
      <DashboardEditGrid
        widgets={widgets}
        hiddenWidgets={hiddenWidgets}
        layout={layout}
        onReorder={onReorder}
        onSizeChange={onSizeChange}
        onVisibilityToggle={onVisibilityToggle}
      >
        {widgets.map((widget, index) => (
          <MemoizedDashboardPanelContent key={widget} version={panelVersions[widget]}>
            {childNodes[index]}
          </MemoizedDashboardPanelContent>
        ))}
      </DashboardEditGrid>
    </Suspense>
  ) : (
    <>
      <div
        ref={scrollRef}
        className="dashboard-widget-grid"
        onScroll={(event) => {
          const node = event.currentTarget;
          if (node.clientWidth > 768) return;
          const firstCard = node.children[0] as HTMLElement | undefined;
          const step = firstCard ? firstCard.offsetWidth + 16 : node.clientWidth;
          setActiveIndex(Math.max(0, Math.min(childNodes.length - 1, Math.round(node.scrollLeft / step))));
        }}
      >
        {widgets.map((widget, index) => (
          <div
            key={widget}
            className="dashboard-layout-card"
            style={{ '--dashboard-span': DASHBOARD_SIZE_SPANS[resolveDashboardWidgetSize(layout, widget)] } as React.CSSProperties}
          >
            <MemoizedDashboardPanelContent version={panelVersions[widget]}>
              {childNodes[index]}
            </MemoizedDashboardPanelContent>
          </div>
        ))}
      </div>
      {intensityLevel === 'max' && !paused ? (
        <Suspense fallback={null}>
          <DashboardParallaxBinder intensityLevel={intensityLevel} paused={paused} gridRef={scrollRef} />
        </Suspense>
      ) : null}
      {childNodes.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-2 md:hidden">
          <button type="button" onClick={() => moveTo(activeIndex - 1)} disabled={activeIndex === 0} aria-label="Previous dashboard panel" className="min-h-[44px] min-w-[44px] border border-[var(--border-subtle)] disabled:opacity-40">‹</button>
          <div className="flex items-center gap-1.5" role="group" aria-label="Dashboard panel pages">
            {childNodes.map((_, index) => (
              <button
                key={index}
                type="button"
                onClick={() => moveTo(index)}
                aria-label={`Show dashboard panel ${index + 1} of ${childNodes.length}`}
                aria-current={index === activeIndex ? 'step' : undefined}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center chamfer-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 transition-all ${index === activeIndex ? 'w-4 bg-[var(--accent-primary)]' : 'w-2 bg-[var(--border-strong)]'}`}
                />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => moveTo(activeIndex + 1)} disabled={activeIndex === childNodes.length - 1} aria-label="Next dashboard panel" className="min-h-[44px] min-w-[44px] border border-[var(--border-subtle)] disabled:opacity-40">›</button>
        </div>
      )}
    </>
  );
};

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  priorities: "Today's Top Priorities",
  habits: "Today's Habits Breakdown",
  goals: 'Active Goals & Milestones',
  focus: 'Upcoming Schedule',
  coach: 'AI Coach Insight',
  weekly: '7-Day Rhythm',
  achievements: 'Progression & Shields',
};

const CALIBRATION_UNAVAILABLE_WIDGETS: ReadonlySet<DashboardWidgetId> = new Set([
  'priorities',
  'habits',
  'goals',
]);

const PRIORITY_ACCENTS: Record<string, string> = {
  high: 'var(--signal-coral)',
  medium: 'var(--highlight-primary)',
  low: 'var(--ink-muted)',
};

export const DashboardPage: React.FC = () => {
  const {
    data,
    levelInfo,
    xpSummary,
    ascensionTriggerId,
    logHabitProgress,
    saveTask,
    toggleTask,
    updatePreferences,
    pushToast,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [deckConfigOpen, setDeckConfigOpen] = useState(false);
  const [modulesOpen, setModulesOpen] = useState(false);
  const modulesPanelRef = useRef<HTMLElement>(null);
  useModalFocus(modulesOpen, modulesPanelRef, () => setModulesOpen(false));
  const deckConfigPopoverRef = useRef<HTMLDivElement>(null);
  const deckConfigTriggerRef = useRef<HTMLSpanElement>(null);
  const [chartReady, setChartReady] = useState(false);
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);
  const [dashboardBoot] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      if (window.sessionStorage.getItem('vossan:dashboard-booted')) return false;
      window.sessionStorage.setItem('vossan:dashboard-booted', '1');
      return true;
    } catch {
      return false;
    }
  });
  const [scanSweep, setScanSweep] = useState(false);
  const [xpFlight, setXpFlight] = useState<{ left: number; top: number; x: number; y: number } | null>(null);
  const [taskCheckAnimating, setTaskCheckAnimating] = useState(false);
  const [highlightedChannel, setHighlightedChannel] = useState<'habits' | 'tasks' | 'focus' | 'goals' | null>(null);
  const [xpSurge, setXpSurge] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [savingQuickTask, setSavingQuickTask] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let timer: number | null = null;
    const onSurge = () => {
      setXpSurge(true);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setXpSurge(false), 440);
    };
    window.addEventListener(MECHA_REACTOR_SURGE_EVENT, onSurge);
    return () => {
      window.removeEventListener(MECHA_REACTOR_SURGE_EVENT, onSurge);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setChartReady(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!deckConfigOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDeckConfigOpen(false);
        deckConfigTriggerRef.current?.querySelector('button')?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent | PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        !deckConfigPopoverRef.current?.contains(target) &&
        !deckConfigTriggerRef.current?.contains(target)
      ) {
        setDeckConfigOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [deckConfigOpen]);

  useEffect(() => {
    if (!hudIntensity.effects.scanSweep || hudIntensity.paused || typeof window === 'undefined') return;
    try {
      if (window.sessionStorage.getItem('vossan:dashboard-sweep')) return;
      window.sessionStorage.setItem('vossan:dashboard-sweep', '1');
      setScanSweep(true);
    } catch {
      setScanSweep(false);
    }
  }, [hudIntensity.effects.scanSweep, hudIntensity.paused]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('customize') !== '1') return;
    setEditMode(true);
    params.delete('customize');
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true });
  }, [location.pathname, location.search, navigate]);

  const liveSigil = mapLevelToSigilTier(levelInfo.level);
  const sigilTheme = ORBITAL_SIGIL_SPECS[liveSigil.tier].theme;

  const today = xpSummary.activeDayId || toDateKey();
  const greeting = getGreetingForHour();

  const guidance = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    return computeDashboardGuidance({
      profile: data.profile,
      habits: data.habits,
      habitLogs: data.habitLogs,
      goals: data.goals,
      milestones: data.milestones,
      tasks: data.tasks,
      calendarEvents: data.calendarEvents,
      focusSessions: data.focusSessions,
      focusSettings: data.focusSettings,
      todayKey: today,
      currentHour: now.getHours(),
      currentMinute: now.getMinutes(),
    });
  }, [data, today]);

  const weekAnalytics = useMemo(() => {
    if (!data) return null;
    const range7 = getPresetRange('7d', today);
    return computeAnalyticsRange(
      {
        habits: data.habits,
        habitLogs: data.habitLogs,
        tasks: data.tasks,
        goals: data.goals,
        milestones: data.milestones,
        focusSessions: data.focusSessions,
        workoutSessions: data.workoutSessions,
        reflections: data.reflections,
        challenges: data.challenges,
      },
      range7.start,
      range7.end,
    );
  }, [data, today]);

  const pendingTasksCount = guidance
    ? Math.max(0, guidance.dailySummary.tasksTotalToday - guidance.dailySummary.tasksCompleted)
    : 0;
  const habitsLeftCount = guidance
    ? Math.max(0, guidance.dailySummary.habitsScheduled - guidance.dailySummary.habitsCompleted)
    : 0;

  const upcomingEvents = useMemo(
    () =>
      data
        ? data.calendarEvents
            .filter((e) => e.date >= today)
            .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
            .slice(0, 4)
        : [],
    [data, today],
  );

  const unlockedDefs = useMemo(
    () =>
      data
        ? data.userAchievements
            .map((ua) => ({ ua, def: ACHIEVEMENT_CATALOG.find((c) => c.id === ua.id) }))
            .filter(
              (x): x is { ua: (typeof data.userAchievements)[number]; def: (typeof ACHIEVEMENT_CATALOG)[number] } =>
                Boolean(x.def),
            )
            .slice(-3)
            .reverse()
        : [],
    [data],
  );

  const xpToNextRank = Math.max(0, levelInfo.xpForNextLevel - levelInfo.currentXp);

  const dashboardUtilityConfig = useMemo(
    () =>
      data && guidance
        ? {
            id: 'dashboard',
            title: 'Command Deck',
            subtitle: guidance.currentBlock,
            summary: [
              {
                label: 'Tasks Left',
                value: String(pendingTasksCount),
                accent: pendingTasksCount > 0 ? ('amber' as const) : ('emerald' as const),
              },
              {
                label: 'Habits Due',
                value: String(habitsLeftCount),
                accent: habitsLeftCount > 0 ? ('cyan' as const) : ('emerald' as const),
              },
            ],
            groups: [
              {
                id: 'quick-launch',
                title: 'Quick Actions',
                items: [
                  {
                    id: 'dash-focus',
                    kind: 'link' as const,
                    label: 'Start Focus',
                    icon: 'timer' as const,
                    to: '/focus',
                  },
                  {
                    id: 'dash-planner',
                    kind: 'link' as const,
                    label: 'Daily Planner',
                    icon: 'checkSquare' as const,
                    to: '/planner',
                  },
                  {
                    id: 'dash-habits',
                    kind: 'link' as const,
                    label: 'Log Habits',
                    icon: 'repeat' as const,
                    to: '/habits',
                  },
                  {
                    id: 'dash-weekly',
                    kind: 'link' as const,
                    label: 'Weekly Report',
                    icon: 'fileText' as const,
                    to: '/reports/weekly',
                  },
                ],
              },
              {
                id: 'layout-tools',
                title: 'View',
                items: [
                  {
                    id: 'dash-customize',
                    kind: 'action' as const,
                    label: 'Customize Grid',
                    icon: 'sliders' as const,
                    onSelect: () => setEditMode(true),
                  },
                ],
              },
            ],
          }
        : null,
    [data, guidance, pendingTasksCount, habitsLeftCount],
  );
  useRegisterContextualUtility(dashboardUtilityConfig);

  if (!data || !guidance || !weekAnalytics) return null;

  const { primaryAction, dailySummary } = guidance;
  const commitHabitProgress = async (
    habit: (typeof data.habits)[number],
    dateKey: string,
    value: number,
    anchor?: HTMLElement,
  ) => {
    const alreadyCompleted = data.habitLogs.some(
      (log) => log.habitId === habit.id && log.date === dateKey && log.completed,
    );
    await logHabitProgress(habit, dateKey, value);
    if (value < habit.targetValue || alreadyCompleted || hudIntensity.level === 'minimal') return;
    const completesSchedule = dateKey === today && guidance.scheduledHabits.length > 0 &&
      guidance.scheduledHabits.every((scheduled) =>
        scheduled.stats.todayCompleted || scheduled.habit.id === habit.id,
      );
    triggerHudHaptic('success');
    playInterfaceSound(completesSchedule ? 'burst' : 'complete');
    const bounds = anchor?.getBoundingClientRect();
    triggerHudBurst({
      x: bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2,
      y: bounds ? bounds.top + bounds.height / 2 : window.innerHeight / 3,
      color: habit.color,
      count: completesSchedule ? 72 : 14,
      intensity: hudIntensity.level,
    });
  };
  const hasPausedCalibration = Boolean(
    data.calibrationSession &&
      data.calibrationSession.stage !== 'complete' &&
      (data.calibrationSession.messages.length > 0 || Boolean(data.calibrationSession.pausedAt)),
  );

  const calibrationRequired =
    data.habits.length === 0 && data.tasks.length === 0 && data.goals.length === 0;
  const isWidgetVisible = (id: DashboardWidgetId) => !data.preferences.hiddenWidgets.includes(id);
  const customizableWidgets: DashboardWidgetId[] = data.preferences.dashboardOrder.filter(
    (id): id is DashboardWidgetId =>
      id in WIDGET_LABELS && (!calibrationRequired || !CALIBRATION_UNAVAILABLE_WIDGETS.has(id)),
  );
  const tertiaryWidgets: DashboardWidgetId[] = customizableWidgets.filter(
    (id): id is DashboardWidgetId => id !== 'priorities' && isWidgetVisible(id),
  );

  const moveWidget = async (id: DashboardWidgetId, direction: -1 | 1) => {
    const visibleIdx = customizableWidgets.indexOf(id);
    const targetVisibleIdx = visibleIdx + direction;
    if (visibleIdx < 0 || targetVisibleIdx < 0 || targetVisibleIdx >= customizableWidgets.length) return;
    const neighborId = customizableWidgets[targetVisibleIdx];
    const order = [...data.preferences.dashboardOrder];
    const idx = order.indexOf(id);
    const nextIdx = order.indexOf(neighborId);
    if (idx < 0 || nextIdx < 0) return;
    [order[idx], order[nextIdx]] = [order[nextIdx], order[idx]];
    playInterfaceSound('toggle');
    await updatePreferences({ dashboardOrder: order });
  };

  const toggleWidgetVisibility = async (id: DashboardWidgetId) => {
    const hidden = new Set(data.preferences.hiddenWidgets);
    if (hidden.has(id)) hidden.delete(id);
    else hidden.add(id);
    playInterfaceSound('toggle');
    await updatePreferences({ hiddenWidgets: Array.from(hidden) });
  };

  const primaryTask = primaryAction.taskId
    ? data.tasks.find((t) => t.id === primaryAction.taskId)
    : undefined;
  const primaryHabitItem = primaryAction.habitId
    ? guidance.scheduledHabits.find((h) => h.habit.id === primaryAction.habitId)
    : undefined;

  const habitPct =
    dailySummary.habitsScheduled === 0
      ? 0
      : Math.round((dailySummary.habitsCompleted / dailySummary.habitsScheduled) * 100);
  const taskPct =
    dailySummary.tasksTotalToday === 0
      ? 0
      : Math.round((dailySummary.tasksCompleted / dailySummary.tasksTotalToday) * 100);
  const focusPct = Math.min(
    100,
    Math.round((dailySummary.focusMinutesToday / Math.max(15, dailySummary.focusGoalMinutes)) * 100),
  );

  const urgencyAccent =
    primaryAction.urgency === 'high'
      ? 'var(--signal-coral)'
      : primaryAction.urgency === 'medium'
        ? 'var(--accent-primary)'
        : 'var(--signal-emerald)';
  const primaryStatus: HudPanelStatus =
    primaryAction.urgency === 'high' ? 'critical' : primaryAction.urgency === 'medium' ? 'attention' : 'nominal';
  const streakDays = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index - 6);
    return data.habitLogs.some((log) => log.date === date && log.completed);
  });
  const todayHasCompletedHabit = streakDays[6];
  const panelCommonVersion = [
    editMode,
    data.preferences.dashboardDensity,
    data.preferences.dashboardOrder,
    hudIntensity.level,
    hudIntensity.paused,
    hudIntensity.effects.panelBoot,
    dashboardBoot,
    navigate,
    logHabitProgress,
    toggleTask,
  ];
  const panelVersions: Record<DashboardWidgetId, readonly unknown[]> = {
    priorities: [
      ...panelCommonVersion,
      data.tasks,
      data.calendarEvents,
      data.habits,
      data.habitLogs,
      data.goals,
      data.milestones,
      today,
    ],
    habits: [...panelCommonVersion, data.habits, data.habitLogs, today],
    goals: [...panelCommonVersion, data.goals, data.tasks, data.milestones, today],
    focus: [...panelCommonVersion, data.calendarEvents, today],
    coach: [
      ...panelCommonVersion,
      data.preferences.coachingTone,
      data.habits,
      data.habitLogs,
      data.tasks,
      data.goals,
      data.milestones,
      data.focusSessions,
      data.workoutSessions,
      data.reflections,
      data.challenges,
      today,
    ],
    weekly: [
      ...panelCommonVersion,
      chartReady,
      data.habits,
      data.habitLogs,
      data.tasks,
      data.goals,
      data.milestones,
      data.focusSessions,
      data.workoutSessions,
      data.reflections,
      data.challenges,
      today,
    ],
    achievements: [
      ...panelCommonVersion,
      data.userAchievements,
      data.profile.streakShields,
      levelInfo.level,
      levelInfo.title,
      levelInfo.progressPercent,
      xpSummary.committedXp,
      xpSummary.pendingXp,
      xpSummary.pendingBarPercent,
      xpSummary.hasProvisionalLevelPreview,
      xpSummary.provisionalLevel?.level,
    ],
  };

  const allVisibleWidgets: DashboardWidgetId[] = customizableWidgets.filter(
    (id): id is DashboardWidgetId => isWidgetVisible(id),
  );
  const dashboardWidgets = editMode
    ? customizableWidgets
    : calibrationRequired
      ? ['priorities' as DashboardWidgetId, ...allVisibleWidgets]
      : allVisibleWidgets;
  const effectiveDashboardLayout: UserPreferences['dashboardLayout'] =
    calibrationRequired && !editMode
      ? {
          ...data.preferences.dashboardLayout,
          priorities: 'M',
          focus: 'M',
          coach: 'S',
          weekly: 'S',
          achievements: 'S',
        }
      : data.preferences.dashboardLayout;
  void tertiaryWidgets;

  const setWidgetSize = (id: DashboardWidgetId, size: DashboardWidgetSize) => {
    void updatePreferences({
      dashboardLayout: persistDashboardWidgetSize(data.preferences.dashboardLayout, id, size),
    });
  };
  const reorderWidgets = (activeId: DashboardWidgetId, overId: DashboardWidgetId) => {
    const order = reorderDashboardWidgets(data.preferences.dashboardOrder, activeId, overId);
    if (order !== data.preferences.dashboardOrder) void updatePreferences({ dashboardOrder: order });
  };

  const launchTaskFocus = (task: Task) => {
    playInterfaceSound('toggle');
    triggerMicroHaptic('detent');
    navigate(`/focus?taskId=${encodeURIComponent(task.id)}`, {
      state: {
        focusTaskId: task.id,
        focusTaskTitle: task.title,
        focusMinutes: task.estimatedMinutes,
      },
    });
  };

  const handleQuickCaptureTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickTaskTitle.trim();
    if (!cleaned || savingQuickTask) return;
    setSavingQuickTask(true);
    try {
      const hour = new Date().getHours();
      const block: DayBlock = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
      const now = new Date().toISOString();
      await saveTask({
        id: `task-dash-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: cleaned,
        notes: '',
        date: today,
        block,
        priority: 'medium',
        category: 'General',
        estimatedMinutes: 25,
        recurrence: 'none',
        completed: false,
        order: data.tasks.filter((t) => t.date === today).length,
        createdAt: now,
        updatedAt: now,
      });
      setQuickTaskTitle('');
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      pushToast({ title: 'Task added to today’s queue', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not add task',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingQuickTask(false);
    }
  };

  const lockedPrimaryTaskId = primaryTask?.id ?? null;
  const lockedPrimaryHabitId = primaryHabitItem?.habit.id ?? null;
  const secondaryPriorityItems = guidance.topTodayItems.filter((item) => {
    if (lockedPrimaryTaskId && item.task?.id === lockedPrimaryTaskId) return false;
    if (lockedPrimaryHabitId && item.habitItem?.habit.id === lockedPrimaryHabitId) return false;
    return true;
  });
  const secondaryScheduledHabits = guidance.scheduledHabits.filter(
    (item) => !lockedPrimaryHabitId || item.habit.id !== lockedPrimaryHabitId,
  );

  const missionPct = primaryHabitItem
    ? Math.min(100, Math.round((primaryHabitItem.stats.todayValue / Math.max(0.01, primaryHabitItem.habit.targetValue)) * 100))
    : primaryTask
      ? (primaryTask.completed ? 100 : 0)
      : primaryAction.kind === 'all_clear'
        ? 100
        : dailySummary.overallProgressPercent;
  const missionProgressText = primaryHabitItem
    ? `${primaryHabitItem.stats.todayValue} / ${primaryHabitItem.habit.targetValue} ${primaryHabitItem.habit.unit.toUpperCase()}`
    : primaryAction.progressLabel ?? primaryAction.estimatedLabel ?? (calibrationRequired ? 'STANDBY' : 'READY');
  const telemetryHeroValue = primaryHabitItem
    ? primaryHabitItem.stats.todayValue > 0
      ? `${missionPct}%`
      : `${primaryHabitItem.habit.targetValue}${primaryHabitItem.habit.unit.toLowerCase().startsWith('min') ? 'M' : ''}`
    : primaryTask
      ? `${primaryTask.estimatedMinutes}M`
      : primaryAction.kind === 'all_clear'
        ? '100%'
        : calibrationRequired
          ? 'INIT'
          : 'RDY';
  const telemetryHeroLabel = primaryHabitItem
    ? 'TARGET LOAD'
    : primaryTask
      ? 'ESTIMATED'
      : 'OBJECTIVE';
  const isArmed = primaryAction.urgency === 'high' || missionPct === 0;

  const channelCallouts = calibrationRequired
    ? [
        { ch: 'CH-01', sector: 'habits' as const, label: 'Habits', readout: 'READY', pct: 0, state: 'READY', color: 'var(--accent-primary)', to: '/habits' },
        { ch: 'CH-02', sector: 'tasks' as const, label: 'Tasks', readout: 'READY', pct: 0, state: 'READY', color: 'var(--ink-muted)', to: '/planner' },
        { ch: 'CH-03', sector: 'focus' as const, label: 'Focus', readout: '0m / 45m', pct: 0, state: 'READY', color: 'var(--ink-muted)', to: '/focus' },
        { ch: 'CH-04', sector: 'goals' as const, label: 'Goals', readout: 'READY', pct: 0, state: 'READY', color: 'var(--ink-muted)', to: '/goals' },
      ]
    : [
        {
          ch: 'CH-01',
          sector: 'habits' as const,
          label: 'Habits',
          readout: `${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled}`,
          pct: habitPct,
          state: habitPct >= 100 ? 'LOCKED' : habitPct > 0 ? 'LIVE' : 'READY',
          color: 'var(--accent-primary)',
          to: '/habits',
        },
        {
          ch: 'CH-02',
          sector: 'tasks' as const,
          label: 'Tasks',
          readout: `${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday}`,
          pct: taskPct,
          state: taskPct >= 100 ? 'LOCKED' : taskPct > 0 ? 'LIVE' : 'READY',
          color: 'var(--signal-teal)',
          to: '/planner',
        },
        {
          ch: 'CH-03',
          sector: 'focus' as const,
          label: 'Focus',
          readout: `${dailySummary.focusMinutesToday}/${dailySummary.focusGoalMinutes}m`,
          pct: focusPct,
          state: focusPct >= 100 ? 'LOCKED' : focusPct > 0 ? 'LIVE' : 'READY',
          color: 'var(--signal-emerald)',
          to: '/focus',
        },
        {
          ch: 'CH-04',
          sector: 'goals' as const,
          label: 'Goals',
          readout: `${dailySummary.activeGoalsCount} active`,
          pct: dailySummary.averageGoalProgress,
          state: dailySummary.averageGoalProgress >= 100 ? 'LOCKED' : dailySummary.averageGoalProgress > 0 ? 'LIVE' : 'READY',
          color: 'var(--highlight-primary)',
          to: '/goals',
        },
      ];

  return (
    <div className={`flex flex-col lg:h-full lg:min-h-0 ${data.preferences.dashboardDensity === 'compact' ? 'dashboard-density-compact' : ''}`}>
      {/* ================================================================== */}
      {/* COMMAND BRIDGE: Zero-Scroll Single-Screen Hangar Lobby             */}
      {/* ================================================================== */}
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-3">
        {/* Razor-Thin Cockpit Telemetry Header (Modules + Deck Config) */}
        <header className="relative shrink-0 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] pb-2">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/achievements"
              className="relative shrink-0 mecha-hex-socket bg-[var(--surface-panel)] p-1 border border-[var(--border-strong)] dark:border-[var(--endfield-accent)]/35 hover:border-[var(--accent-primary)] transition-colors"
              aria-label="View Profile Level Crest and Achievements"
            >
              <OrbitalSignalSigil
                size={32}
                tier={liveSigil.tier}
                subTier={liveSigil.subTier}
                progressPercent={levelInfo.progressPercent}
                ascensionTriggerId={ascensionTriggerId}
              />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="font-hud text-xs sm:text-[13px] font-bold uppercase tracking-[0.16em] text-[var(--ink-primary)] truncate">
                  {data.profile.displayName}
                </h1>
                <span className="inline-flex items-center gap-1.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--signal-emerald)] shrink-0">
                  <span aria-hidden="true" className="h-[5px] w-[5px] rounded-full bg-[var(--signal-emerald)]" />
                  ONLINE
                </span>
              </div>
              <p className="font-mono text-[9.5px] font-medium uppercase tracking-[0.13em] text-[var(--ink-muted)] truncate">
                {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: '2-digit' }).toUpperCase()}
                {' · '}{guidance.currentBlock}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span ref={deckConfigTriggerRef} className="inline-flex">
              <Button
                size="sm"
                variant={deckConfigOpen || editMode ? 'secondary' : 'ghost'}
                onClick={() => setDeckConfigOpen((open) => !open)}
                aria-expanded={deckConfigOpen}
                aria-controls="dashboard-deck-config-popover"
                data-testid="dashboard-deck-config-btn"
                className="min-h-[32px] !px-2.5 font-mono text-[10.5px] uppercase tracking-[0.09em]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Deck Config</span>
              </Button>
            </span>
          </div>

          {/* Collapsible Deck Config Popover (keeps dashboardLayoutModel & density accessible, hidden on load) */}
          <AnimatePresence>
          {deckConfigOpen && (
            <motion.aside
              key="dashboard-deck-config-popover"
              ref={deckConfigPopoverRef}
              id="dashboard-deck-config-popover"
              data-testid="dashboard-deck-config-popover"
              role="region"
              aria-label="Deck configuration"
              initial={{ opacity: 0, y: -8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={MECHA_SPRING_SNAPPY}
              className="endfield-console-drawer overscroll-contain absolute right-0 top-[calc(100%+8px)] z-30 w-[290px] max-w-[calc(100vw-2rem)] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                  Deck Configuration
                </span>
                <button
                  type="button"
                  onClick={() => setDeckConfigOpen(false)}
                  aria-label="Close deck configuration"
                  className="mecha-hit-expand p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1.5">
                <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  Surface Density
                </span>
                <SegmentedTabs
                  ariaLabel="Dashboard density"
                  active={data.preferences.dashboardDensity ?? 'comfortable'}
                  onChange={(density) => void updatePreferences({ dashboardDensity: density })}
                  items={[
                    { id: 'comfortable', label: 'Comfortable' },
                    { id: 'compact', label: 'Compact' },
                  ]}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <Button
                  size="sm"
                  variant={editMode ? 'primary' : 'secondary'}
                  onClick={() => {
                    setEditMode((editing) => {
                      const next = !editing;
                      if (next) setModulesOpen(true);
                      return next;
                    });
                    setDeckConfigOpen(false);
                  }}
                  className="flex-1"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  {editMode ? 'Done Editing' : 'Edit layout'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setDeckConfigOpen(false);
                    setCustomizeOpen(true);
                  }}
                >
                  Customize
                </Button>
              </div>
            </motion.aside>
          )}
          </AnimatePresence>
        </header>

        {/* Paused Calibration Resume Banner */}
        {hasPausedCalibration && (
          <div className="border-l-2 border-l-[var(--accent-primary)] bg-[var(--surface-subtle)]/45 px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
              <p className="font-display text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                Resume AI Personal Calibration
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Your interview progress is saved locally.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => navigate('/onboarding')} className="shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
              Resume
            </Button>
          </div>
        )}

        {/* Asymmetric Unboxed Holographic Command Bridge (Centerpiece 7 + Primary Objective & Modules 5) */}
        <section
          aria-label="Holographic command bridge"
          className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start pt-3 pb-1"
        >
          {/* LEFT / CENTER STAGE (7 cols): Unboxed Holographic Orbital Core + Channel Telemetry */}
          <div
            data-testid="dashboard-holographic-stage"
            className={`endfield-stage relative flex flex-col items-center justify-between gap-5 py-3 px-3 sm:px-5 min-w-0 ${calibrationRequired ? "lg:col-span-6 lg:order-2" : "lg:col-span-7"}`}
          >
            {/* Floating Unboxed Holographic Reactor Assembly */}
            <div className="relative z-10 flex flex-col items-center justify-center shrink-0">
              <div className="flex items-center gap-2 mb-2">
                <span className="endfield-invert-plate">DC-01</span>
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[var(--ink-secondary)]">
                  DAILY CORE
                </span>
              </div>

              <div className="endfield-reactor-halo relative">
                <div className="relative z-10">
                  <HexReactorDial
                    size="hero"
                    showLegend={false}
                    habitPct={habitPct}
                    taskPct={taskPct}
                    focusPct={focusPct}
                    overallPct={dailySummary.overallProgressPercent}
                    goalsPct={dailySummary.averageGoalProgress}
                    calibrationRequired={calibrationRequired}
                    intensityLevel={hudIntensity.level}
                    paused={hudIntensity.paused}
                    highlightedChannel={highlightedChannel}
                    ariaLabel={`Daily progress ${dailySummary.overallProgressPercent}%: habits ${dailySummary.habitsCompleted} of ${dailySummary.habitsScheduled}, tasks ${dailySummary.tasksCompleted} of ${dailySummary.tasksTotalToday}, focus ${dailySummary.focusMinutesToday} of ${dailySummary.focusGoalMinutes} minutes`}
                  />
                </div>
              </div>

              <div
                data-testid="dashboard-core-status"
                className="mt-2.5 flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)] tabular-nums"
              >
                <span>CORE <strong className="text-[var(--ink-primary)]">{dailySummary.overallProgressPercent}%</strong></span>
                <span aria-hidden="true" className="opacity-40">·</span>
                {calibrationRequired ? (
                  <span className="text-[var(--endfield-accent)] font-semibold">READY</span>
                ) : (
                  <>
                    <span>QUEUE <strong className="text-[var(--ink-primary)]">{String(guidance.topTodayItems.length).padStart(2, '0')}</strong></span>
                    <span aria-hidden="true" className="opacity-40">·</span>
                    <span className="text-[var(--signal-emerald)] font-semibold">NOMINAL</span>
                  </>
                )}
              </div>
            </div>

            {/* Vector Drafting Callouts for CH-01 through CH-04 (Day-1 Mission Ignition vs Active Telemetry) */}
            <div className="relative z-10 flex-1 w-full min-w-0 space-y-2">
              <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border-subtle)] font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 bg-[var(--endfield-accent)]" aria-hidden="true" />
                  {calibrationRequired ? 'READY // DAY 01' : 'CHANNEL TELEMETRY'}
                </span>
                <span>{calibrationRequired ? 'MISSION IGNITION' : 'TODAY'}</span>
              </div>
              <div data-testid="dashboard-channel-telemetry" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {channelCallouts.map((row) => {
                  const ignitionLabel =
                    row.sector === 'tasks'
                      ? 'ARMED · +25 XP'
                      : row.sector === 'habits'
                        ? 'ARMED · +20 XP'
                        : row.sector === 'focus'
                          ? '25m READY'
                          : 'SET TARGET';
                  return (
                    <Link
                      key={row.ch}
                      to={row.to}
                      onMouseEnter={() => setHighlightedChannel(row.sector)}
                      onMouseLeave={() => setHighlightedChannel(null)}
                      onFocus={() => setHighlightedChannel(row.sector)}
                      onBlur={() => setHighlightedChannel(null)}
                      style={{ borderLeftColor: row.color }}
                      className="group vossan-bay flex items-center justify-between gap-2.5 border-l-2 pl-3 pr-2.5 py-2 hover:border-[var(--endfield-accent)]/50 transition-colors"
                    >
                      <span className="font-display text-[13px] font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate min-w-0">
                        {row.label}
                      </span>
                      <span className="inline-flex items-center gap-2 shrink-0">
                        {calibrationRequired ? (
                          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--endfield-accent)]">
                            {ignitionLabel}
                          </span>
                        ) : (
                          <>
                            <ChannelLedBar percent={row.pct} color={row.color} segments={5} standby={false} />
                            <span className="font-display text-[11.5px] font-semibold tabular-nums text-[var(--ink-primary)] min-w-[46px] text-right">
                              {row.readout}
                            </span>
                          </>
                        )}
                        <ArrowRight
                          aria-hidden="true"
                          className="w-3 h-3 text-[var(--ink-muted)] opacity-55 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)] transition-all shrink-0"
                        />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT COMMAND CLUSTER (5 cols): Chamfered PRI-01 Strike Plate + Asymmetric Staggered Module Cluster */}
          <div className={`flex flex-col gap-3.5 min-w-0 ${calibrationRequired ? "lg:col-span-6 lg:order-1" : "lg:col-span-5"}`}>
            {/* Locked Primary Objective (Chamfered Asymmetric Strike Plate + Sole Primary Trigger) */}
            <section
              aria-label="Primary objective"
              data-testid="dashboard-next-action"
              className="endfield-strike-plate overflow-hidden"
            >
              <div aria-hidden="true" className="endfield-optical-edge" />
              <div className="px-4 py-3.5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="vossan-mecha-ribbon">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-1.5 w-1.5 shrink-0"
                          style={{ backgroundColor: urgencyAccent }}
                          aria-hidden="true"
                        />
                        Priority 1
                      </span>
                    </span>

                  </div>
                  <h2 className="font-display text-xl sm:text-[22px] font-bold tracking-tight text-[var(--ink-primary)] leading-snug">
                    {calibrationRequired && primaryAction.kind === 'start_setup' ? 'Launch your Day 01 flight plan' : primaryAction.title}
                  </h2>
                </div>
                {!calibrationRequired && (
                  <div className="vossan-well px-3 py-2 text-right shrink-0">
                    <span className="block font-mono text-[8.5px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                      {telemetryHeroLabel}
                    </span>
                    <span className="font-display text-[26px] font-black tracking-tight tabular-nums text-[var(--ink-primary)] leading-none">
                      {telemetryHeroValue}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-[12.5px] text-[var(--ink-secondary)] leading-relaxed line-clamp-2">
                {primaryAction.whyItMatters}
              </p>

              {/* Optical Progress Conduit */}
              {!calibrationRequired && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.12em] tabular-nums">
                  <span className="text-[var(--ink-secondary)]">{missionProgressText}</span>
                  <span className="font-semibold text-[var(--ink-primary)]">{missionPct}% · {isArmed ? 'ARMED' : 'ACTIVE'}</span>
                </div>
                <SegmentedGauge
                  percent={missionPct}
                  segments={16}
                  height={6}
                  color="var(--accent-primary)"
                  label={`Primary objective progress ${missionPct}%`}
                />
              </div>
              )}

              {/* Sole Primary Execution Trigger Above the Fold */}
              <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                {primaryTask ? (
                  <>
                    <Button
                      size="md"
                      variant="primary"
                      className="min-h-[38px] px-4 flex-1 sm:flex-none"
                      onClick={(event) => {
                        playInterfaceSound('complete');
                        if (!primaryTask.completed && hudIntensity.level !== 'minimal') {
                          const source = event.currentTarget.getBoundingClientRect();
                          emitMechaVfx({
                            x: event.clientX > 0 ? event.clientX : source.left + source.width / 2,
                            y: event.clientY > 0 ? event.clientY : source.top + source.height / 2,
                            color: '#2CF6FF',
                            xpLabel: '+25 XP',
                            sparkCount: 14,
                          });
                          const target = document.querySelector<HTMLElement>('[data-testid="sidebar-xp-card"]')?.getBoundingClientRect();
                          if (target) {
                            setXpFlight({ left: source.left, top: source.top, x: target.left - source.left, y: target.top - source.top });
                            window.setTimeout(() => setXpFlight(null), 520);
                          }
                        }
                        if (!primaryTask.completed) {
                          setTaskCheckAnimating(true);
                          window.setTimeout(() => setTaskCheckAnimating(false), 520);
                        }
                        void toggleTask(primaryTask);
                      }}
                    >
                      <CheckCircle2 className={`w-4 h-4 ${taskCheckAnimating ? 'hud-complete-check' : ''}`} />
                      {primaryAction.ctaLabel}
                    </Button>
                    <Button
                      size="md"
                      variant="secondary"
                      data-testid={`dashboard-primary-focus-${primaryTask.id}`}
                      className="min-h-[38px] px-3"
                      onClick={() => launchTaskFocus(primaryTask)}
                    >
                      <Timer className="w-3.5 h-3.5" />
                      Focus {primaryTask.estimatedMinutes}m
                    </Button>
                  </>
                ) : primaryHabitItem ? (
                  <HabitProgressControl
                    habit={primaryHabitItem.habit}
                    currentValue={primaryHabitItem.stats.todayValue}
                    completed={primaryHabitItem.stats.todayCompleted}
                    onCommitValue={(val) => commitHabitProgress(primaryHabitItem.habit, today, val)}
                    variant="compact"
                    primaryCta
                  />
                ) : primaryAction.kind === 'start_setup' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate('/onboarding')}
                      className="vossan-focal-cta min-h-[40px] px-5 py-2 text-xs"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Start Calibration</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/habits')}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--accent-primary)] transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Or add a habit</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate(primaryAction.route)}
                      className="vossan-focal-cta min-h-[40px] px-5 py-2 text-xs"
                    >
                      <span>{primaryAction.ctaLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    {primaryAction.kind === 'all_clear' && (
                      <Button size="md" variant="secondary" className="min-h-[38px] px-3" onClick={() => navigate('/planner')}>
                        Plan Tomorrow
                      </Button>
                    )}
                  </>
                )}
              </div>
              </div>
            </section>

            {/* Live Operational Queue & Flight-Window Readiness Bay (replaces redundant nav grid) */}
            <section
              aria-label="Operational queue"
              data-testid="dashboard-module-cluster"
              className="vossan-bay p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-1.5 w-1.5 bg-[var(--accent-primary)] shadow-[0_0_6px_var(--accent-primary)] shrink-0" aria-hidden="true" />
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
                    UP NEXT
                  </span>
                </div>
                <Link
                  to="/planner"
                  className="inline-flex items-center gap-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  OPEN PLANNER
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>

              {/* Zero-Navigation Inline Quick-Capture Task Bar */}
              <form
                onSubmit={(e) => void handleQuickCaptureTask(e)}
                data-testid="dashboard-quick-capture-form"
                className="flex items-center gap-1.5 px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 chamfer-xs"
              >
                <input
                  type="text"
                  value={quickTaskTitle}
                  onChange={(e) => setQuickTaskTitle(e.target.value)}
                  placeholder="Capture a task for today and press Enter…"
                  aria-label="Capture a task for today"
                  data-testid="dashboard-quick-capture-input"
                  className="flex-1 min-w-0 bg-transparent px-1 py-0.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!quickTaskTitle.trim() || savingQuickTask}
                  className="mecha-keycap shrink-0 inline-flex items-center gap-1 px-2 py-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-primary)] disabled:opacity-45 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </form>

              {secondaryPriorityItems.length > 0 ? (
                <ul className="space-y-1.5">
                  {secondaryPriorityItems.slice(0, 3).map((item) => {
                    const matchedTask = item.task ?? data.tasks.find((t) => t.id === item.id);
                    return (
                      <li key={item.id}>
                        <div className="vossan-quest-row vossan-interactive flex items-center justify-between gap-2.5 px-3 py-2">
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-medium text-[var(--ink-primary)] truncate">
                              {item.title}
                            </p>
                            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                              {item.kind.replace('_', ' ')} · {item.subtitle}
                            </p>
                          </div>
                          {matchedTask ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {!matchedTask.completed && (
                                <button
                                  type="button"
                                  onClick={() => launchTaskFocus(matchedTask)}
                                  aria-label={`Focus on ${matchedTask.title}`}
                                  title={`Focus ${matchedTask.estimatedMinutes}m`}
                                  data-testid={`dashboard-focus-task-${matchedTask.id}`}
                                  className="mecha-keycap inline-flex items-center justify-center p-1.5 text-[var(--endfield-signal)] hover:border-[var(--endfield-signal)]/60 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(event) => {
                                  playInterfaceSound('complete');
                                  if (!matchedTask.completed && hudIntensity.level !== 'minimal') {
                                    const rect = event.currentTarget.getBoundingClientRect();
                                    emitMechaVfx({
                                      x: rect.left + rect.width / 2,
                                      y: rect.top + rect.height / 2,
                                      color: '#2CF6FF',
                                      xpLabel: '+15 XP',
                                      sparkCount: 12,
                                    });
                                  }
                                  void toggleTask(matchedTask);
                                }}
                                className="mecha-keycap shrink-0 px-2.5 py-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-primary)] cursor-pointer"
                              >
                                Execute
                              </button>
                            </div>
                          ) : (
                            <Link
                              to={item.kind === 'habit' ? '/habits' : item.kind === 'event' ? '/calendar' : '/planner'}
                              className="mecha-keycap shrink-0 px-2.5 py-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]"
                            >
                              Open
                            </Link>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="space-y-2.5 pt-0.5">
                  {guidance.topTodayItems.length > 0 ? (
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      Primary directive locked above · secondary queue clear
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        Quick-deploy a first block
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {[
                          { title: 'Deep Focus Sprint', mins: 25, cat: 'Focus', pri: 'high' as const },
                          { title: "Plan Today's Top 3", mins: 10, cat: 'Planning', pri: 'medium' as const },
                        ].map((starter) => (
                          <button
                            key={starter.title}
                            type="button"
                            onClick={() => {
                              const hour = new Date().getHours();
                              const block: DayBlock = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
                              const now = new Date().toISOString();
                              playInterfaceSound('toggle');
                              triggerMicroHaptic('detent');
                              void saveTask({
                                id: `task-starter-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                title: starter.title,
                                notes: '',
                                date: today,
                                block,
                                priority: starter.pri,
                                category: starter.cat,
                                estimatedMinutes: starter.mins,
                                recurrence: 'none',
                                completed: false,
                                order: data.tasks.filter((t) => t.date === today).length,
                                createdAt: now,
                                updatedAt: now,
                              });
                            }}
                            className="vossan-bay flex items-center justify-between gap-2 px-2.5 py-2 text-left border-l-2 border-l-[var(--endfield-accent)] hover:border-[var(--endfield-accent)]/50 transition-colors cursor-pointer"
                          >
                            <span className="min-w-0">
                              <span className="block text-[11.5px] font-medium text-[var(--ink-primary)] truncate">
                                {starter.title}
                              </span>
                              <span className="block font-mono text-[9px] text-[var(--ink-muted)]">
                                {starter.mins}m · {starter.cat}
                              </span>
                            </span>
                            <Plus className="w-3.5 h-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                </div>
              )}
            </section>
          </div>
        </section>

        {xpFlight && (
          <span
            aria-hidden="true"
            className="hud-xp-flight"
            style={{
              left: xpFlight.left,
              top: xpFlight.top,
              '--xp-flight-x': `${xpFlight.x}px`,
              '--xp-flight-y': `${xpFlight.y}px`,
            } as React.CSSProperties}
          >
            +10 XP
          </span>
        )}
      </div>

      {/* ================================================================== */}
      {/* ON-DEMAND PORTALED TACTICAL MODULES DRAWER (Zero-Scroll Lobby)     */}
      {/* ================================================================== */}
      {(() => {
          const overlay = (
            <AnimatePresence>
              {modulesOpen && (
                <motion.div
                  key="dashboard-modules-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="fixed inset-0 z-[70] flex items-stretch justify-end bg-black/55 backdrop-blur-[2px]"
                  onClick={() => setModulesOpen(false)}
                >
                  <motion.aside
                    key="dashboard-modules-aside"
                    ref={modulesPanelRef}
                    id="dashboard-tactical-modules"
                    data-testid="dashboard-modules-drawer"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Tactical Modules"
                    tabIndex={-1}
                    initial={{ x: '100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '100%' }}
                    transition={MECHA_SPRING_DRAWER}
                    onClick={(e) => e.stopPropagation()}
                    className="endfield-docked-terminal overscroll-contain w-full lg:w-[min(92vw,960px)] h-full flex flex-col pt-safe pb-safe"
                  >
                <div className="shrink-0 px-5 py-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="endfield-invert-plate">DC-02</span>
                    <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.1em] text-[var(--ink-primary)] truncate">
                      TACTICAL MODULES
                    </h2>
                    <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] tabular-nums">
                      {dashboardWidgets.length} ACTIVE
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant={editMode ? 'primary' : 'secondary'}
                      onClick={() => setEditMode((editing) => !editing)}
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      {editMode ? 'Done Editing' : 'Edit layout'}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setCustomizeOpen(true)}
                    >
                      Customize
                    </Button>
                    <button
                      type="button"
                      onClick={() => setModulesOpen(false)}
                      aria-label="Close tactical modules"
                      data-testid="dashboard-modules-close"
                      className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5">
      {(allVisibleWidgets.length > 0 || editMode || calibrationRequired) && (
        <section aria-label="Workspace modules" className="relative overflow-hidden">
          {scanSweep && hudIntensity.effects.scanSweep && !hudIntensity.paused && <Suspense fallback={null}><ScanSweep /></Suspense>}
          <ConditionalDashboardWidgetGrid
            editing={editMode}
            widgets={dashboardWidgets}
            hiddenWidgets={data.preferences.hiddenWidgets}
            layout={effectiveDashboardLayout}
            intensityLevel={hudIntensity.level}
            paused={hudIntensity.paused || editMode}
            panelVersions={panelVersions}
            onReorder={reorderWidgets}
            onSizeChange={setWidgetSize}
            onVisibilityToggle={toggleWidgetVisibility}
          >
          {dashboardWidgets.map((widgetId) => {
            if (widgetId === 'priorities') {
              if (calibrationRequired && !editMode) {
                const onlineCount =
                  (data.profile.onboardingCompleted ? 1 : 0) +
                  (data.habits.length > 0 ? 1 : 0) +
                  (data.goals.length > 0 ? 1 : 0);
                return (
                  <HudPanel
                    key="initialize-systems"
                    code="INIT-00"
                    title="INITIALIZE YOUR SYSTEMS"
                    subtitle="Three steps to bring your daily core online"
                    status="attention"
                    telemetry={<PanelTelemetry label="READY:" value={`${onlineCount}/3 ONLINE`} tone={onlineCount > 0 ? 'emerald' : 'amber'} />}
                    boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                    className="min-w-0"
                  >
                    <ol className="space-y-2">
                      {[
                        ['/onboarding', 'Calibrate your workspace', 'STEP 01'],
                        ['/habits', 'Add your first habit', 'STEP 02'],
                        ['/goals', 'Set a goal', 'STEP 03'],
                      ].map(([to, label, tag], index) => (
                        <li key={to}>
                          <Link
                            to={to}
                            className="group mecha-btn mecha-btn-secondary flex min-h-[44px] items-center gap-3 pl-3.5 pr-3 text-[13px] text-[var(--ink-primary)]"
                          >
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-[2px] top-[5px] bottom-[5px] w-[3px] bg-[var(--ink-secondary)] opacity-85 transition-[background-color,box-shadow] duration-150 group-hover:bg-[var(--accent-primary)] group-hover:shadow-[0_0_8px_var(--accent-primary)]"
                            />
                            <span className="inline-flex h-5 items-center bg-[var(--surface-subtle)] border border-[var(--border-subtle)] px-1.5 font-mono text-[10px] font-semibold text-[var(--ink-secondary)] group-hover:border-[var(--accent-primary)] group-hover:text-[var(--ink-primary)] transition-colors">
                              0{index + 1}
                            </span>
                            <span className="font-medium truncate">{label}</span>
                            <span className="ml-auto hidden sm:inline font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                              {tag}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 text-[var(--ink-secondary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)] shrink-0" />
                          </Link>
                        </li>
                      ))}
                    </ol>
                  </HudPanel>
                );
              }
              return (
                <HudPanel
                  key={widgetId}
                  code="PRI-01"
                  title="TOP PRIORITIES"
                  subtitle={dailySummary.overdueTasksCount > 0
                    ? `${dailySummary.overdueTasksCount} overdue · ${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} tasks`
                    : `${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} tasks · ${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} habits`}
                  telemetry={<PanelTelemetry label="QUEUE:" value={guidance.topTodayItems.length} />}
                  status={dailySummary.overdueTasksCount > 0 ? 'attention' : 'nominal'}
                  actions={<Link to="/planner" className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">Planner <ArrowRight className="w-3 h-3" /></Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col"
                >

                  {secondaryPriorityItems.length === 0 ? (
                    guidance.topTodayItems.length > 0 ? (
                      <div
                        data-testid="priorities-locked-confirmation"
                        className="border-l-2 border-l-[var(--signal-emerald)] bg-[var(--surface-subtle)]/45 px-3.5 py-3 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="endfield-state-tag" data-state="LOCKED">Priority 1</span>
                          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                            0 OVERFLOW
                          </span>
                        </div>
                        <p className="font-display text-[13px] font-semibold text-[var(--ink-primary)]">
                          Active objective locked on Command Bridge — queue clear
                        </p>
                        <div className="pt-0.5">
                          <Button size="sm" variant="secondary" onClick={() => navigate('/planner')}>
                            Open Planner
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <HudEmptyState
                        code="PRI-01"
                        title="Nothing queued yet"
                        description="Your priority queue is clear."
                        action={
                          <Button size="sm" variant="secondary" onClick={() => navigate('/planner')}>
                            Plan Today
                          </Button>
                        }
                      />
                    )
                  ) : (
                    <ul className="hud-row-list max-h-[210px] overflow-y-auto overscroll-contain -mx-1 px-1">
                      {secondaryPriorityItems.map((item) => {
                        if (item.task) {
                          const task = item.task;
                          const isOverdue = item.kind === 'overdue_task';
                          return (
                            <li key={item.id} className="py-2 first:pt-0 last:pb-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  if (!task.completed && hudIntensity.level !== 'minimal') {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    emitMechaVfx({
                                      x: e.clientX > 0 ? e.clientX : rect.left + 20,
                                      y: e.clientY > 0 ? e.clientY : rect.top + rect.height / 2,
                                      color: '#22FF9B',
                                      xpLabel: '+15 XP',
                                      sparkCount: 12,
                                    });
                                  }
                                  void toggleTask(task);
                                }}
                                aria-label={`${task.completed ? 'Mark incomplete' : 'Complete'} ${task.title}`}
                                className="flex items-center gap-2.5 text-left min-w-0 w-full cursor-pointer py-0.5 hover:text-[var(--accent-primary)] transition-colors"
                              >
                                {task.completed ? (
                                  <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)] shrink-0" />
                                ) : isOverdue ? (
                                  <AlertTriangle className="w-4 h-4 text-[var(--signal-coral)] shrink-0" />
                                ) : (
                                  <Circle
                                    className="w-4 h-4 shrink-0"
                                    style={{ color: PRIORITY_ACCENTS[task.priority] ?? 'var(--ink-muted)' }}
                                  />
                                )}
                                <span
                                  className={`text-[13px] font-medium truncate flex-1 ${
                                    task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                                  }`}
                                >
                                  {task.title}
                                </span>
                                <span className="text-[11px] font-mono text-[var(--ink-muted)] shrink-0 hidden sm:inline">
                                  {item.subtitle}
                                </span>
                              </button>
                            </li>
                          );
                        }

                        if (item.habitItem) {
                          const hItem = item.habitItem;
                          return (
                            <li key={item.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <Link
                                  to={`/habits/${hItem.habit.id}`}
                                  className="text-[13px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate"
                                >
                                  {hItem.habit.name}
                                </Link>
                                <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)] shrink-0">
                                  {formatHabitProgressLabel(
                                    hItem.stats.todayValue,
                                    hItem.habit.targetValue,
                                    hItem.habit.unit,
                                  )}
                                </span>
                              </div>
                              <HabitProgressControl
                                habit={hItem.habit}
                                currentValue={hItem.stats.todayValue}
                                completed={hItem.stats.todayCompleted}
                                onCommitValue={(val) => commitHabitProgress(hItem.habit, today, val)}
                                variant="compact"
                              />
                            </li>
                          );
                        }

                        return null;
                      })}
                    </ul>
                  )}
                </HudPanel>
              );
            }

            if (widgetId === 'habits') {
              const longestStreak = Math.max(0, ...guidance.scheduledHabits.map((item) => item.stats.currentStreak));
              return (
                <HudPanel
                  key={widgetId}
                  code="HAB-02"
                  title="TODAY'S HABITS"
                  subtitle={`${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} completed`}
                  telemetry={<StreakEnergyMeter streakLength={longestStreak} last7Days={streakDays} todayMet={todayHasCompletedHabit} />}
                  actions={<Link to="/habits" className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">All <ArrowRight className="w-3 h-3" /></Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col"
                >
                  {secondaryScheduledHabits.length === 0 ? (
                    guidance.scheduledHabits.length > 0 ? (
                      <div
                        data-testid="habits-locked-confirmation"
                        className="border-l-2 border-l-[var(--signal-emerald)] bg-[var(--surface-subtle)]/45 px-3.5 py-3 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="endfield-state-tag" data-state="LOCKED">Habits</span>
                          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                            1 ACTIVE ABOVE
                          </span>
                        </div>
                        <p className="font-display text-[13px] font-semibold text-[var(--ink-primary)]">
                          Primary habit locked above — no additional habits due
                        </p>
                        <div className="pt-0.5">
                          <Button size="sm" variant="secondary" onClick={() => navigate('/habits')}>
                            Manage Protocols
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <HudEmptyState
                        code="HAB-02"
                        title="No habits today"
                        description="No scheduled habits need attention today."
                        action={
                          <Button size="sm" variant="secondary" onClick={() => navigate('/habits')}>
                            Create Habit
                          </Button>
                        }
                      />
                    )
                  ) : (
                    <ul className="hud-row-list max-h-[210px] overflow-y-auto overscroll-contain -mx-1 px-1">
                      {secondaryScheduledHabits.slice(0, 5).map((item) => (
                        <li key={item.habit.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex items-baseline gap-2">
                              <Link
                                to={`/habits/${item.habit.id}`}
                                className="text-[13px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate"
                              >
                                {item.habit.name}
                              </Link>
                              <span className="text-[11px] font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                                {item.stats.currentStreak}{item.stats.streakUnit === 'weeks' ? 'w' : 'd'}
                              </span>
                            </div>
                            <ProgressRing percent={item.percent} size={26} strokeWidth={2.5} color={item.habit.color} />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`${item.stats.todayCompleted ? 'Mark incomplete' : 'Complete'} ${item.habit.name}`}
                              aria-pressed={item.stats.todayCompleted}
                              onClick={async (event) => {
                                const completing = !item.stats.todayCompleted;
                                await commitHabitProgress(
                                  item.habit,
                                  today,
                                  completing ? item.habit.targetValue : 0,
                                  event.currentTarget,
                                );
                              }}
                              className={`mecha-keycap inline-flex items-center justify-center min-h-[36px] min-w-[44px] px-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] cursor-pointer transition-colors ${item.stats.todayCompleted ? '!border-[var(--signal-emerald)] !text-[var(--signal-emerald)]' : 'text-[var(--ink-secondary)]'}`}
                            >
                              {item.stats.todayCompleted ? 'Logged' : 'Log'}
                            </button>
                            <HabitProgressControl
                              habit={item.habit}
                              currentValue={item.stats.todayValue}
                              completed={item.stats.todayCompleted}
                              onCommitValue={(val) => commitHabitProgress(item.habit, today, val)}
                              variant="compact"
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                    <p className="mb-1 font-mono text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
                      5-week signal · {data.habitLogs.filter((log) => log.completed && log.date >= addDays(today, -34)).length} completions
                    </p>
                    <div role="img" aria-label="Five-week habit completion summary" className="grid grid-cols-7 gap-1">
                      {Array.from({ length: 35 }, (_, index) => {
                        const date = addDays(today, index - 34);
                        const count = data.habitLogs.filter((log) => log.date === date && log.completed).length;
                        return (
                          <span
                            key={date}
                            title={`${date}: ${count} habits completed`}
                            className="h-2.5 border border-[var(--border-subtle)]"
                            style={{ backgroundColor: count ? 'var(--accent-primary)' : 'var(--surface-subtle)', opacity: count ? Math.min(1, 0.35 + count * 0.2) : 1 }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </HudPanel>
              );
            }

            if (widgetId === 'goals') {
              return (
                <HudPanel
                  key={widgetId}
                  code="GOL-03"
                  title="ACTIVE GOALS"
                  subtitle={`${guidance.activeGoals.length} active`}
                  telemetry={<PanelTelemetry label="COUNT:" value={guidance.activeGoals.length} />}
                  actions={<Link to="/goals" className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">Manage <ArrowRight className="w-3 h-3" /></Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col"
                >
                  {guidance.activeGoals.length === 0 ? (
                    <HudEmptyState
                      code="GOL-03"
                      title="No active goals"
                      description="Add a goal to define your next mission."
                      action={
                        <Button size="sm" variant="secondary" onClick={() => navigate('/goals')}>
                          Add Goal
                        </Button>
                      }
                    />
                  ) : (
                    <div className="hud-row-list max-h-[210px] overflow-y-auto overscroll-contain -mx-1 px-1">
                      {guidance.activeGoals.slice(0, 4).map(({ goal, nextMilestone }) => {
                        const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                        const daysLabel = prog.isOverdue
                          ? `T+${Math.abs(prog.daysRemaining)} DAYS OVERDUE`
                          : `T-${prog.daysRemaining} DAYS`;
                        return (
                          <Link
                            key={goal.id}
                            to={`/goals/${goal.id}`}
                            className="block py-2.5 first:pt-0 last:pb-0 group space-y-1.5"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="text-[13px] font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate">
                                {goal.title}
                              </p>
                              <span className="font-mono text-xs tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)] shrink-0">
                                {prog.percentComplete}%
                              </span>
                            </div>
                            <SegmentedGauge
                              percent={prog.percentComplete}
                              segments={12}
                              height={3}
                              label={`${goal.title} progress`}
                            />
                            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-[var(--ink-secondary)] truncate">
                              {prog.isOverdue && <><span aria-hidden="true" className="h-2 w-2 shrink-0 bg-[var(--highlight-primary)]" /><strong className="text-[var(--highlight-primary)]">OVERDUE</strong> · </>}
                              <span>{daysLabel}</span>
                            </p>
                            <p className="text-[12px] text-[var(--ink-muted)] truncate">
                              {nextMilestone ? <>NEXT WAYPOINT · {nextMilestone.title}</> : `${prog.completedMilestones}/${prog.totalMilestones} milestones complete`}
                            </p>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </HudPanel>
              );
            }

            if (widgetId === 'focus') {
              return (
                <HudPanel
                  key={widgetId}
                  code="FOC-04"
                  title="SCHEDULE"
                  subtitle={`${upcomingEvents.length} upcoming`}
                  telemetry={<PanelTelemetry label="SLOTS:" value={`${upcomingEvents.length} BLOCKS`} />}
                  actions={<Link to="/calendar" className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"><Calendar className="w-3.5 h-3.5" />Calendar</Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col justify-between gap-3"
                >
                  <div className="flex-1 flex flex-col">
                    {upcomingEvents.length === 0 ? (
                      <HudEmptyState
                        code="FOC-04"
                        title="No scheduled events"
                        description="Your calendar is clear for now."
                        action={
                          <Button size="sm" variant="secondary" onClick={() => navigate('/calendar')}>
                            Open Calendar
                          </Button>
                        }
                      />
                    ) : (
                      <ul className="hud-row-list">
                        {upcomingEvents.slice(0, 3).map((ev) => (
                          <li key={ev.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-[var(--ink-primary)] truncate">{ev.title}</span>
                            <span className="font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                              {ev.date === today ? `${ev.startTime}` : ev.date.slice(5)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                      <Clock className="w-3.5 h-3.5" />
                      Launch Focus
                    </Button>
                    <Link
                      to="/analytics"
                      className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--accent-primary)]"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      Analytics
                    </Link>
                  </div>
                </HudPanel>
              );
            }

            if (widgetId === 'weekly') {
              return (
                <HudPanel
                  key={widgetId}
                  code="RHY-06"
                  title="RHYTHM OVERVIEW"
                  subtitle={`${weekAnalytics.avgHabitConsistency}% average consistency`}
                  telemetry={<PanelTelemetry label="RANGE:" value="7D WINDOW" />}
                  actions={<Link to="/analytics" className="min-h-[44px] sm:min-h-[32px] inline-flex items-center font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">Analytics</Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col"
                >
                  <HudChartFrame
                    title="7-Day Rhythm"
                    summary={summarizeHudChart(weekAnalytics.dailySeries, '7-day')}
                    columns={[
                      { key: 'label', label: 'Day' },
                      { key: 'habitRate', label: 'Habit rate' },
                      { key: 'focusMinutes', label: 'Focus minutes' },
                    ]}
                    rows={weekAnalytics.dailySeries.map((point) => ({
                      label: point.label,
                      habitRate: `${point.habitRate}%`,
                      focusMinutes: point.focusMinutes,
                    }))}
                    height="h-[156px]"
                  >
                    {chartReady ? (
                      <Suspense fallback={<HudSkeleton intensityLevel={hudIntensity.level} className="h-full w-full" bootText="RENDERING RHYTHM DATA…" />}>
                        <DashboardRhythmChart data={weekAnalytics.dailySeries} intensity={hudIntensity.level} />
                      </Suspense>
                    ) : (
                      <HudSkeleton
                        intensityLevel={hudIntensity.level}
                        className="h-full w-full"
                        bootText="RENDERING RHYTHM DATA…"
                      />
                    )}
                  </HudChartFrame>
                </HudPanel>
              );
            }

            if (widgetId === 'coach') {
              return (
                <HudPanel
                  key={widgetId}
                  code="COM-05"
                  title="AI COACH"
                  subtitle={`${data.preferences.coachingTone} tone`}
                  telemetry={<PanelTelemetry label="LINK:" value={data.messages.length > 0 ? 'ACTIVE' : 'STANDBY'} tone={data.messages.length > 0 ? 'emerald' : 'neutral'} />}
                  actions={<Link to="/coach" className="min-h-[44px] sm:min-h-[32px] inline-flex items-center font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">Open</Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col justify-between gap-3"
                >
                  <div>
                    {data.messages.filter((message) => message.role === 'assistant').slice(-1).map((message) => (
                      <p key={message.id} className="mb-2 line-clamp-3 text-[12px] leading-relaxed text-[var(--ink-primary)]">
                        {message.content}
                      </p>
                    ))}
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      Last 7 days:{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.totalHabitsCompleted}
                      </strong>{' '}
                      habits ·{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.tasksCompleted}
                      </strong>{' '}
                      tasks ·{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.totalFocusMinutes}m
                      </strong>{' '}
                      focus
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        navigate('/coach', {
                          state: {
                            initialPrompt:
                              'Review my recorded habits and tasks today and suggest one realistic next step.',
                          },
                        })
                      }
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Quick Check-In
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => navigate('/coach')}>
                      Transmit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => navigate('/reports/weekly')}>
                      Weekly Report
                    </Button>
                  </div>
                </HudPanel>
              );
            }

            if (widgetId === 'achievements') {
              return (
                <HudPanel
                  key={widgetId}
                  code="ACH-07"
                  title="STANDING & SHIELDS"
                  subtitle={xpSummary.hasProvisionalLevelPreview
                    ? `LV ${levelInfo.level} → ${xpSummary.provisionalLevel.level}`
                    : `LV ${levelInfo.level} · ${levelInfo.title}`}
                  telemetry={<PanelTelemetry label="RANK:" value={`LV ${String(levelInfo.level).padStart(2, '0')}`} />}
                  actions={<Link to="/achievements" className="min-h-[44px] sm:min-h-[32px] inline-flex items-center font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">Ledger</Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums min-w-0">
                      <span className="truncate">
                        <span className="text-[var(--ink-muted)]">{xpSummary.pendingXp > 0 ? 'Perm ' : 'XP '}</span>
                        <strong className="text-[var(--ink-primary)]">{xpSummary.committedXp}</strong>
                      </span>
                      {xpSummary.pendingXp > 0 && (
                        <span className="truncate">
                          <span className="text-[var(--ink-muted)]">Pend </span>
                          <strong className="text-[var(--highlight-primary)]">+{xpSummary.pendingXp}</strong>
                        </span>
                      )}
                      <span
                        title={`${data.profile.streakShields} streak shields`}
                        className="inline-flex items-center gap-1 text-[var(--ink-secondary)] shrink-0"
                      >
                        <Shield className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
                        <strong className="text-[var(--ink-primary)]">{data.profile.streakShields}</strong>
                      </span>
                    </div>
                    <DualXpGauge
                      committedPercent={levelInfo.progressPercent}
                      pendingPercent={xpSummary.pendingBarPercent}
                      segments={16}
                      height={5}
                      label={`Experience progress: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
                    />
                  </div>
                  {unlockedDefs.length > 0 ? (
                    <ul className="hud-row-list pt-1">
                      {unlockedDefs.slice(0, 3).map(({ def }) => (
                        <li key={def.id} className="flex items-center gap-2 py-1.5 first:pt-0 last:pb-0 text-xs">
                          <HexBadge size={20} active color="var(--highlight-primary)" className={dashboardBoot && hudIntensity.level !== 'minimal' ? 'hud-badge-sheen' : ''}>
                            <Trophy className="w-3 h-3" />
                          </HexBadge>
                          <span className="font-medium text-[var(--ink-primary)] truncate">{def.title}</span>
                          <span className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] ml-auto font-mono tabular-nums shrink-0">
                            +{def.xpReward}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <HudEmptyState
                      code="ACH-07"
                      title="No badges unlocked yet"
                      description="Keep building your rhythm to earn your first achievement."
                      action={
                        <Button size="sm" variant="secondary" onClick={() => navigate('/achievements')}>
                          Browse Badges
                        </Button>
                      }
                    />
                  )}
                  {(() => {
                    const unlockedIds = new Set(data.userAchievements.map((achievement) => achievement.id));
                    const next = ACHIEVEMENT_CATALOG.find((achievement) => !unlockedIds.has(achievement.id));
                    if (!next) return null;
                    const values: Record<string, [number, number]> = {
                      'first-habit': [data.habitLogs.filter((log) => log.completed).length, 1],
                      'habit-ten': [data.habitLogs.filter((log) => log.completed).length, 10],
                      'first-focus': [data.focusSessions.filter((session) => session.completed && session.mode !== 'break').length, 1],
                      'focus-hour': [data.focusSessions.filter((session) => session.completed && session.mode !== 'break').reduce((sum, session) => sum + session.durationMinutes, 0), 60],
                      'planner-five': [data.tasks.filter((task) => task.completed).length, 5],
                      'first-reflection': [data.reflections.length, 1],
                      'goal-finisher': [data.goals.filter((goal) => goal.status === 'completed').length, 1],
                      'social-practice': [data.socialSessions.length, 1],
                      'calm-breath': [data.breathingSessions.length, 1],
                      'movement-mover': [data.workoutSessions.length, 3],
                      'challenge-champion': [data.challenges.filter((challenge) => challenge.completed).length, 1],
                    };
                    const [current, target] = values[next.id] ?? [0, 1];
                    const percent = Math.min(100, Math.round((current / target) * 100));
                    return (
                      <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                        <p className="mb-1 font-mono text-[11px] uppercase text-[var(--ink-secondary)]">Next unlock · {next.title}</p>
                        <SegmentedGauge percent={percent} segments={10} height={4} label={`${next.title} achievement progress ${percent}%`} />
                      </div>
                    );
                  })()}
                </HudPanel>
              );
            }

            return null;
          })}
          </ConditionalDashboardWidgetGrid>
        </section>
      )}

                  <DailyAffirmationCard />

                  {/* Premium-Only Responsive AdSense Slot (renders nothing in Free Mode) */}
                  <AdSenseSlot placementId="dashboard_footer" />
                </div>
                  </motion.aside>
                </motion.div>
              )}
            </AnimatePresence>
          );
          return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay;
        })()}

      {/* Customize Dashboard Layout Dialog */}
      <Dialog
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Customize Dashboard"
        description="Reorder or hide available Tactical Modules sections."
      >
        <div className="space-y-2">
          {customizableWidgets.map((id, idx) => {
            const isHidden = data.preferences.hiddenWidgets.includes(id);
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-2.5 p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]"
              >
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!isHidden}
                    onChange={() => toggleWidgetVisibility(id)}
                    className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                  />
                  <span>{WIDGET_LABELS[id]}</span>
                </label>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" disabled={idx === 0} onClick={() => moveWidget(id, -1)}>
                    Up
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={idx === customizableWidgets.length - 1}
                    onClick={() => moveWidget(id, 1)}
                  >
                    Down
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </Dialog>
    </div>
  );
};
