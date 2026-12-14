import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  CheckSquare,
  Command,
  Compass,
  CreditCard,
  Database,
  Download,
  Dumbbell,
  FileText,
  Flame,
  Info,
  LayoutDashboard,
  Mail,
  MessageSquare,
  MoreHorizontal,
  Moon,
  Palette,
  PanelLeft,
  RefreshCw,
  Repeat,
  Settings,
  Shield,
  Sliders,
  Sun,
  Target,
  Timer,
  Trophy,
  User,
  Users,
  Utensils,
  Volume2,
  VolumeX,
  WifiOff,
  Wind,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { calculateHabitStats } from '../../domain/habits';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { useOnlineStatus, usePWAInstall, usePwaUpdate } from '../hooks/usePlatformHooks';
import { Button, Dialog, SegmentedTabs } from '../design-system/primitives';
import { AmbientCommandBackdrop, HudSkeleton, TelemetryChip } from '../design-system/hud';
import {
  preloadCommandPalette,
  preloadWorkspaceRoute,
  registerCommandPalettePreloader,
  scheduleIdleWorkspacePreload,
} from '../routing/workspacePreload';
import { MechaVfxLayer } from '../design-system/MechaVfxLayer';
import { KineticNumber } from '../design-system/KineticNumber';
import { Sheet } from '../design-system/Sheet';
import {
  HudCommandDock,
  HudViewport,
  type HudNavCluster,
} from './HudCommandDeck';
import { resolveDesktopDockItems } from './hudDockModel';
import { resolveRouteDirection, useDelegatedHardwareSurface } from '../design-system/interactionCraft';
import { LegacyNavigation } from './LegacyNavigation';
import { ContextualUtilityProvider } from '../context/ContextualUtilityContext';
import {
  ContextualLeftUtility,
  ContextualUtilityHeaderTrigger,
} from './ContextualLeftUtility';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import {
  PAGE_TRANSITION_VARIANTS,
  TOAST_VARIANTS,
  useReducedMotionSafe,
} from '../design-system/motion';
import { playInterfaceSound, useSoundSettings } from '../design-system/sound';
import { useHudIntensity, type HudIntensityLevel } from '../design-system/useHudIntensity';
import { triggerHudHaptic } from '../effects/triggerHudHaptic';
import { triggerHudBurst } from '../effects/triggerHudBurst';
import type { ShortcutTargetLike } from './commandPaletteModel';
import { parseNavigationChord, shouldIgnoreKeyboardShortcut } from './commandPaletteModel';
import { ThirdPartyAIDisclosureDialog } from '../components/JustInTimeConsent';
import { LegalAcceptanceGate } from '../components/LegalAcceptanceGate';
import { LegalFooter } from '../components/LegalFooter';
import { PwaInstallExperience } from '../components/PwaInstallExperience';
import {
  recordDisclosureConsent,
  type ProviderIdentityInput,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';
import { MeridianMark } from '../design-system/BrandMark';
import { CommandPalette as StaticCommandPalette } from './CommandPalette';

const NAV_GROUPS: HudNavCluster[] = [
  {
    label: 'Daily Core',
    items: [
      { to: '/', label: 'Dashboard', description: 'Daily overview & next action', icon: LayoutDashboard },
      { to: '/coach', label: 'AI Coach', description: 'Guided coaching & reviews', icon: MessageSquare },
      { to: '/planner', label: 'Daily Planner', description: 'Tasks, blocks & reflections', icon: CheckSquare },
      { to: '/calendar', label: 'Calendar', description: 'Schedule & time blocks', icon: Calendar },
      { to: '/habits', label: 'Habits', description: 'Routines, streaks & targets', icon: Repeat },
      { to: '/goals', label: 'Goals', description: 'Horizons & milestones', icon: Target },
    ],
  },
  {
    label: 'Practice & Wellbeing',
    items: [
      { to: '/focus', label: 'Focus', description: 'Deep work timer sessions', icon: Timer },
      { to: '/workouts', label: 'Workouts', description: 'Training logs & library', icon: Dumbbell },
      { to: '/nutrition', label: 'Nutrition', description: 'Meal journal & scanner', icon: Utensils },
      { to: '/social', label: 'Social Practice', description: 'Communication drills', icon: Users },
      { to: '/breathing', label: 'Breathing', description: 'Paced breathwork reset', icon: Wind },
      { to: '/wellness', label: 'Posture & Ergonomics', description: 'Desk posture & mobility', icon: Activity },
      { to: '/style', label: 'Style Feedback', description: 'Outfit & wardrobe critique', icon: Palette },
    ],
  },
  {
    label: 'Growth & Review',
    items: [
      { to: '/analytics', label: 'Analytics', description: 'Consistency & trend metrics', icon: BarChart3 },
      { to: '/reports/weekly', label: 'Weekly Report', description: '7-day review summary', icon: FileText },
      { to: '/challenges', label: 'Challenges', description: 'Time-boxed personal quests', icon: Flame },
      { to: '/achievements', label: 'Achievements', description: 'XP ledger & rank crests', icon: Trophy },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/profile', label: 'Profile', description: 'Identity & calibration', icon: User },
      { to: '/ai-setup', label: 'AI Setup', description: 'Provider keys & routing', icon: Sliders },
      { to: '/settings', label: 'Settings', description: 'Theme, audio & consent', icon: Settings },
      { to: '/data', label: 'Data Management', description: 'Local export & backups', icon: Database },
      { to: '/privacy', label: 'Privacy', description: 'Local-first privacy controls', icon: Shield },
      { to: '/legal', label: 'Policies', description: 'Terms & legal policies', icon: FileText },
      { to: '/pricing', label: 'Pricing', description: 'Free & planned tiers', icon: CreditCard },
      { to: '/about', label: 'About', description: 'Workspace overview', icon: Info },
      { to: '/contact', label: 'Contact', description: 'Support & feedback', icon: Mail },
    ],
  },
];

export { MeridianMark } from '../design-system/BrandMark';

const PREMIUM_NAV_GROUP: HudNavCluster = {
  label: 'Premium',
  items: [
    { to: '/leaderboard', label: 'Leaderboard', description: 'Community standings', icon: Trophy },
    { to: '/community', label: 'Community', description: 'Peer discussions', icon: Users },
  ],
};

registerCommandPalettePreloader(() => Promise.resolve());
const LazyCommandPalette = StaticCommandPalette;

const WorkspaceHydrationSkeleton: React.FC<{ delayMs?: number }> = ({ delayMs = 160 }) => {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(id);
  }, [delayMs]);
  if (!visible) return null;
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 py-1" data-testid="workspace-hydration-skeleton">
      <HudSkeleton bootText="SYNCING WORKSPACE…" className="h-11 w-full" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-0">
        <HudSkeleton bootText="HYDRATING STAGE…" className="lg:col-span-8 min-h-[220px]" />
        <HudSkeleton bootText="LOADING SIGNALS…" className="lg:col-span-4 min-h-[220px]" />
      </div>
    </div>
  );
};

function formatLocalTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

const ShortcutRow: React.FC<{ keys: string; label: string }> = ({ keys, label }) => (
  <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] py-2 last:border-b-0">
    <dt className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">{keys}</dt>
    <dd>{label}</dd>
  </div>
);

export const AppShell: React.FC = () => {
  const {
    services,
    data,
    loading,
    levelInfo,
    xpSummary,
    logHabitProgress,
    ascensionTriggerId,
    toasts,
    dismissToast,
    levelUpBanner,
    dismissLevelUp,
    setTheme,
    updatePreferences,
    pushToast,
  } = useApp();
  const dockPinsWriteQueue = useRef<Promise<void>>(Promise.resolve());
  const persistDockPins = useCallback((dockPins: string[]) => {
    const write = dockPinsWriteQueue.current.then(() => updatePreferences({ dockPins }));
    dockPinsWriteQueue.current = write.catch(() => undefined);
  }, [updatePreferences]);
  const premium = usePremium();
  const visibleNavGroups = premium.experience.showPremiumFeatures ? [...NAV_GROUPS, PREMIUM_NAV_GROUP] : NAV_GROUPS;
  const bannerSigil = levelUpBanner ? mapLevelToSigilTier(levelUpBanner.level) : null;
  const isOnline = useOnlineStatus();
  const {
    isInstalled,
    isIOS,
    offer,
    platform,
    browser,
    guideOpen,
    promptInstall,
    dismissPromotion,
    openGuide,
    closeGuide,
  } = usePWAInstall();
  const { updateState, applyUpdate, dismissUpdatePrompt } = usePwaUpdate();
  const { soundEnabled, toggleSound } = useSoundSettings();
  const reducedMotion = useReducedMotionSafe();
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);
  const [mobileOverflowOpen, setMobileOverflowOpen] = useState(false);
  const [intensityPopoverOpen, setIntensityPopoverOpen] = useState(false);
  const [legalDrawerOpen, setLegalDrawerOpen] = useState(false);
  const intensityPopoverRef = useRef<HTMLDivElement>(null);
  const toastTimersRef = useRef(new Map<string, {
    timeout: number | null;
    startedAt: number;
    remaining: number;
    pausedFor: Set<string>;
  }>());
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches,
  );
  const [isMobileControls, setIsMobileControls] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches,
  );
  const [announcement, setAnnouncement] = useState('');
  const [typedRankTitle, setTypedRankTitle] = useState('');
  const [localTime, setLocalTime] = useState(() => formatLocalTime(new Date()));
  const [aiLink, setAiLink] = useState<{ configured: boolean; provider: string }>({
    configured: false,
    provider: 'AI',
  });
  const [dockHeight, setDockHeight] = useState(78);
  const handleDockHeight = useCallback((height: number) => setDockHeight(height), []);
  const [pendingAiDisclosure, setPendingAiDisclosure] = useState<{
    provider: ProviderIdentityInput;
    purpose: ThirdPartyDisclosurePurpose;
  } | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const scheduleToastTimer = useCallback((id: string, remaining = 5000) => {
    const timer = toastTimersRef.current.get(id) ?? {
      timeout: null,
      startedAt: 0,
      remaining,
      pausedFor: new Set<string>(),
    };
    timer.remaining = remaining;
    if (timer.pausedFor.size > 0) {
      toastTimersRef.current.set(id, timer);
      return;
    }
    timer.startedAt = Date.now();
    timer.timeout = window.setTimeout(() => {
      toastTimersRef.current.delete(id);
      dismissToast(id);
    }, remaining);
    toastTimersRef.current.set(id, timer);
  }, [dismissToast]);
  const pauseToastTimer = useCallback((id: string, reason: string) => {
    const timer = toastTimersRef.current.get(id);
    if (!timer || timer.pausedFor.has(reason)) return;
    timer.pausedFor.add(reason);
    if (timer.timeout !== null) {
      window.clearTimeout(timer.timeout);
      timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt));
      timer.timeout = null;
    }
  }, []);
  const resumeToastTimer = useCallback((id: string, reason: string) => {
    const timer = toastTimersRef.current.get(id);
    if (!timer) return;
    timer.pausedFor.delete(reason);
    if (timer.pausedFor.size === 0 && timer.timeout === null) {
      scheduleToastTimer(id, timer.remaining);
    }
  }, [scheduleToastTimer]);
  useEffect(() => {
    const visibleIds = new Set(toasts.map((toast) => toast.id));
    for (const [id, timer] of toastTimersRef.current) {
      if (!visibleIds.has(id)) {
        if (timer.timeout !== null) window.clearTimeout(timer.timeout);
        toastTimersRef.current.delete(id);
      }
    }
    for (const toast of toasts) {
      if (!toastTimersRef.current.has(toast.id)) scheduleToastTimer(toast.id);
    }
  }, [toasts, scheduleToastTimer]);
  useEffect(() => () => {
    for (const timer of toastTimersRef.current.values()) {
      if (timer.timeout !== null) window.clearTimeout(timer.timeout);
    }
    toastTimersRef.current.clear();
  }, []);
  const seenAchievementIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    const currentIds = new Set(data.userAchievements.map((achievement) => achievement.id));
    if (seenAchievementIdsRef.current === null) {
      seenAchievementIdsRef.current = currentIds;
      return;
    }
    const unlocked = [...currentIds].some((id) => !seenAchievementIdsRef.current?.has(id));
    seenAchievementIdsRef.current = currentIds;
    if (!unlocked || hudIntensity.level === 'minimal') return;
    triggerHudHaptic('success');
    playInterfaceSound('burst');
    triggerHudBurst({
      x: window.innerWidth / 2,
      y: window.innerHeight / 3,
      color: '#FBBF24',
      count: 100,
      intensity: hudIntensity.level,
    });
  }, [data?.userAchievements, hudIntensity.level]);
  const previousLevelUpRef = useRef<number | null>(null);
  useEffect(() => {
    if (!levelUpBanner || previousLevelUpRef.current === levelUpBanner.level) return;
    previousLevelUpRef.current = levelUpBanner.level;
    if (hudIntensity.level === 'minimal') return;
    triggerHudHaptic('success');
    playInterfaceSound('burst');
    triggerHudBurst({
      x: window.innerWidth / 2,
      y: window.innerHeight / 3,
      color: '#2E8BFF',
      count: 120,
      intensity: hudIntensity.level,
    });
  }, [levelUpBanner?.level, hudIntensity.level]);
  const seenErrorToastIdsRef = useRef(new Set<string>());
  useEffect(() => {
    const newError = toasts.some((toast) => {
      const isNewError = toast.tone === 'error' && !seenErrorToastIdsRef.current.has(toast.id);
      seenErrorToastIdsRef.current.add(toast.id);
      return isNewError;
    });
    if (newError) playInterfaceSound('alert');
  }, [toasts]);
  useEffect(() => {
    if (!intensityPopoverOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIntensityPopoverOpen(false);
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !intensityPopoverRef.current?.contains(event.target)) {
        setIntensityPopoverOpen(false);
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
    };
  }, [intensityPopoverOpen]);
  const navigationMode: 'hud' | 'legacy' = data?.preferences.navigationMode ?? 'hud';
  const isLegacyNav = navigationMode === 'legacy';
  const routeCatalogGroups = visibleNavGroups.some((g) => g.label === PREMIUM_NAV_GROUP.label)
    ? visibleNavGroups
    : [...visibleNavGroups, PREMIUM_NAV_GROUP];
  const flatCatalogRoutes = routeCatalogGroups.flatMap((group, groupIndex) =>
    group.items.map((item, itemIndex) => ({ ...item, groupIndex, itemIndex, groupLabel: group.label })),
  );
  const activeRoute = flatCatalogRoutes.find((item) => item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to));

  // Directional spatial continuity: track dock/catalog index delta across route transitions
  const dockOrderRoutes = resolveDesktopDockItems(visibleNavGroups, data?.preferences.dockPins).map((item) => item.to);
  const orderedRoutePaths = [
    ...dockOrderRoutes,
    ...flatCatalogRoutes.map((item) => item.to).filter((to) => !dockOrderRoutes.includes(to)),
  ];
  const activeRouteOrderIndex = orderedRoutePaths.findIndex((to) =>
    to === '/' ? location.pathname === '/' : location.pathname.startsWith(to),
  );
  const prevRoutePathRef = useRef(location.pathname);
  const prevRouteIdxRef = useRef(activeRouteOrderIndex);
  const routeDirectionRef = useRef<-1 | 0 | 1>(0);
  if (prevRoutePathRef.current !== location.pathname) {
    routeDirectionRef.current = resolveRouteDirection(prevRouteIdxRef.current, activeRouteOrderIndex);
    prevRoutePathRef.current = location.pathname;
    prevRouteIdxRef.current = activeRouteOrderIndex;
  }
  const routeDirection = routeDirectionRef.current;

  useDelegatedHardwareSurface(!reducedMotion && hudIntensity.level !== 'minimal');
  const routeLabel = activeRoute?.label ?? APP_CONFIG.name;
  const routeCode = activeRoute
    ? `${['DC', 'PW', 'GR', 'WS', 'PR'][activeRoute.groupIndex] ?? 'WS'}-${String(activeRoute.itemIndex + 1).padStart(2, '0')}`
    : 'SYS-00';
  const streak = useMemo(() => {
    if (!data) return '0d';
    const activeHabits = data.habits.filter((habit) => !habit.archived);
    if (activeHabits.length === 0) return '0d';
    const strongest = activeHabits
      .map((habit) => ({ stats: calculateHabitStats(habit, data.habitLogs, xpSummary.activeDayId) }))
      .sort((a, b) => b.stats.currentStreak - a.stats.currentStreak)[0]?.stats;
    return strongest
      ? `${strongest.currentStreak}${strongest.streakUnit === 'weeks' ? 'w' : 'd'}`
      : '0d';
  }, [data, xpSummary.activeDayId]);

  useEffect(() => {
    let timer = 0;
    const updateTime = () => {
      const now = new Date();
      setLocalTime(formatLocalTime(now));
      timer = window.setTimeout(
        updateTime,
        60_000 - now.getSeconds() * 1_000 - now.getMilliseconds(),
      );
    };
    updateTime();
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void services.aiService.getConfig().then((config) => {
      if (!active) return;
      const provider = config.provider === 'gemini' ? 'Gemini' : 'Custom';
      const configured = config.provider === 'gemini' ? config.gemini.configured : config.custom.configured;
      setAiLink({ configured, provider });
    }).catch(() => {
      if (active) setAiLink({ configured: false, provider: 'AI' });
    });
    return () => {
      active = false;
    };
  }, [services.aiService]);

  useEffect(() => scheduleIdleWorkspacePreload(location.pathname), [location.pathname]);

  const previousIntensity = React.useRef(hudIntensity.level);
  useEffect(() => {
    if (previousIntensity.current !== hudIntensity.level) {
      previousIntensity.current = hudIntensity.level;
      setAnnouncement(`HUD intensity changed to ${hudIntensity.level}.`);
    }
  }, [hudIntensity.level]);

  useEffect(() => {
    if (!levelUpBanner) {
      setTypedRankTitle('');
      return;
    }
    if (hudIntensity.level === 'minimal') {
      setTypedRankTitle(levelUpBanner.title);
      return;
    }
    setTypedRankTitle('');
    let index = 0;
    const timer = window.setInterval(() => {
      index += 1;
      setTypedRankTitle(levelUpBanner.title.slice(0, index));
      if (index >= levelUpBanner.title.length) window.clearInterval(timer);
    }, 28);
    return () => window.clearInterval(timer);
  }, [hudIntensity.level, levelUpBanner?.level, levelUpBanner?.title]);

  const previousXp = React.useRef(xpSummary.displayedXp);
  useEffect(() => {
    if (previousXp.current !== xpSummary.displayedXp) {
      previousXp.current = xpSummary.displayedXp;
      setAnnouncement(`Experience updated to ${xpSummary.displayedXp} XP.`);
    }
  }, [xpSummary.displayedXp]);

  const todayCompletedHabits = data?.habitLogs.filter(
    (log) => log.date === xpSummary.activeDayId && log.completed,
  ).length ?? 0;
  const previousCompletedHabits = React.useRef(todayCompletedHabits);
  useEffect(() => {
    if (previousCompletedHabits.current !== todayCompletedHabits) {
      previousCompletedHabits.current = todayCompletedHabits;
      setAnnouncement('Habit progress updated.');
    }
  }, [todayCompletedHabits]);

  useEffect(() => {
    const compactQuery = window.matchMedia('(max-width: 639px)');
    const controlsQuery = window.matchMedia('(max-width: 1023px)');
    const updateBreakpoints = () => {
      setIsCompact(compactQuery.matches);
      setIsMobileControls(controlsQuery.matches);
    };
    updateBreakpoints();
    compactQuery.addEventListener('change', updateBreakpoints);
    controlsQuery.addEventListener('change', updateBreakpoints);
    return () => {
      compactQuery.removeEventListener('change', updateBreakpoints);
      controlsQuery.removeEventListener('change', updateBreakpoints);
    };
  }, []);

  const changeHudIntensity = (level: HudIntensityLevel) => {
    void updatePreferences({ hudIntensity: level });
  };
  const chordStartedAt = useRef<number | null>(null);
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (shouldIgnoreKeyboardShortcut(event.target as ShortcutTargetLike | null)) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === 'k') {
        event.preventDefault();
        setCommandPaletteOpen(true);
        chordStartedAt.current = null;
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        setCommandPaletteOpen(true);
        chordStartedAt.current = null;
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
        chordStartedAt.current = null;
        return;
      }

      if (chordStartedAt.current !== null) {
        const route = parseNavigationChord('g', key, Date.now() - chordStartedAt.current);
        chordStartedAt.current = null;
        if (route) {
          event.preventDefault();
          navigate(route);
          setAnnouncement(`Navigated to ${route === '/' ? 'Dashboard' : route.slice(1)}.`);
        }
        return;
      }
      if (key === 'g' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        chordStartedAt.current = Date.now();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [navigate]);
  const syncState = !premium.account
    ? 'Local-only'
    : !isOnline || premium.syncUiStatus.isOffline
      ? 'Offline'
      : premium.syncing
        ? 'Syncing'
        : 'Synced';

  useEffect(() => {
    const onRequired = (event: Event) => {
      const detail = (event as CustomEvent).detail as
        | { provider: ProviderIdentityInput; purpose: ThirdPartyDisclosurePurpose }
        | undefined;
      if (detail?.provider && detail?.purpose) {
        setPendingAiDisclosure(detail);
      }
    };
    window.addEventListener('vossan:ai-disclosure-required', onRequired);
    return () => window.removeEventListener('vossan:ai-disclosure-required', onRequired);
  }, []);

  const confirmAiDisclosure = async () => {
    if (!pendingAiDisclosure || !data) return;
    await updatePreferences({
      aiDisclosures: recordDisclosureConsent(
        data.preferences.aiDisclosures,
        pendingAiDisclosure.provider,
        pendingAiDisclosure.purpose,
      ),
    });
    setPendingAiDisclosure(null);
    pushToast({
      title: 'AI data sharing acknowledged',
      description: 'You can now retry the AI action. You can withdraw consent by clearing AI disclosures in Settings.',
      tone: 'info',
    });
  };

  const currentTheme = data?.preferences.theme ?? 'dark';
  const toggleTheme = () => {
    playInterfaceSound('toggle');
    setTheme(currentTheme === 'dark' ? 'light' : 'dark');
  };

  const isBreathingRoute = location.pathname.startsWith('/breathing');
  const isViewportLockedRoute =
    location.pathname === '/' ||
    location.pathname === '/planner' ||
    location.pathname === '/calendar' ||
    location.pathname === '/habits' ||
    location.pathname === '/goals' ||
    location.pathname === '/social' ||
    location.pathname === '/focus' ||
    location.pathname === '/workouts' ||
    location.pathname === '/nutrition' ||
    location.pathname === '/wellness' ||
    location.pathname === '/style' ||
    location.pathname === '/challenges' ||
    location.pathname === '/achievements' ||
    location.pathname === '/coach' ||
    location.pathname === '/breathing';
  const isInstallableNative = !isInstalled && offer.kind === 'native_prompt';
  const isInstallableIOS = !isInstalled && isIOS;
  const intensitySelector = (
    <div className="space-y-2">
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">HUD Intensity</p>
      <SegmentedTabs
        ariaLabel="HUD Intensity"
        active={hudIntensity.requestedLevel}
        onChange={changeHudIntensity}
        items={[
          { id: 'minimal', label: 'Minimal' },
          { id: 'standard', label: 'Standard' },
          { id: 'max', label: 'Max' },
        ]}
      />
      {hudIntensity.cappedReason && (
        <p className="text-xs text-[var(--ink-secondary)]">
          Capped to {hudIntensity.level[0]?.toUpperCase()}{hudIntensity.level.slice(1)}: {hudIntensity.cappedReason}
        </p>
      )}
    </div>
  );

  return (
    <ContextualUtilityProvider>
      <title>{`${routeLabel} · Vossan`}</title>
      <meta name="robots" content="noindex" />
      <div
        className="relative h-[100dvh] overflow-hidden flex flex-col bg-[var(--vossan-l0-void)] text-[var(--ink-primary)]"
        style={{ '--hud-dock-h': `${dockHeight}px` } as React.CSSProperties}
      >
      {/* Atmospheric Technical Environment (suppressed on serene Breathing module) */}
      <MechaVfxLayer suppressAmbient={isBreathingRoute} />
      {!isBreathingRoute && (
        <AmbientCommandBackdrop pathname={location.pathname} reducedMotion={reducedMotion} />
      )}

      {/* Integrated Top Visor Bar — Matte Carbon / White-Armor */}
      <header
        aria-label="HUD status strip"
        className="relative z-20 flex min-h-[44px] shrink-0 items-center justify-between gap-2 border-b border-[var(--endfield-hairline)] bg-[var(--vossan-l1-well)]/95 dark:bg-[#0B0C0F]/95 pl-safe pr-safe pt-safe sm:h-[34px] sm:min-h-0 overflow-x-clip"
      >
        {/* Crisp top split optical registration hairline */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[1.5px]"
          style={{
            background: 'linear-gradient(90deg, var(--endfield-signal) 0%, var(--endfield-signal) 48px, var(--endfield-accent) 48px, var(--endfield-accent) 180px, transparent 62%)',
          }}
        />
        <div className="flex h-full min-w-0 shrink-0 items-center gap-2.5">
          <Link to="/" className="mecha-brand-plate group shrink-0" aria-label={`${APP_CONFIG.name} home`}>
            <MeridianMark className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:scale-105" />
            <span className="hidden font-display text-[11px] font-black uppercase tracking-[0.18em] sm:inline">
              {APP_CONFIG.name}
            </span>
          </Link>
          <span
            key={location.pathname}
            className={`hidden min-w-0 items-center gap-1.5 truncate font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-secondary)] sm:inline-flex ${
              hudIntensity.effects.glitchRoute ? 'hud-route-glitch' : ''
            }`}
            aria-label="Active module"
            data-glitch-text={`${routeCode} · ${routeLabel}`}
          >
            <span className="font-bold text-[var(--endfield-accent)] shrink-0">{routeCode}</span>
            <span className="text-[var(--ink-muted)]" aria-hidden="true">·</span>
            <span className="truncate font-semibold text-[var(--ink-primary)]">{routeLabel}</span>
          </span>
          <TelemetryChip
            compact
            className="sm:hidden"
            label="STR"
            value={streak}
            tone="amber"
            ariaLabel={`Current streak ${streak}`}
            animateChange={hudIntensity.level !== 'minimal'}
          />
          <span data-vfx-xp-target="true" className="inline-flex sm:hidden">
            <TelemetryChip
              to="/achievements"
              testId={isCompact ? 'sidebar-xp-card' : undefined}
              compact
              label="LV"
              value={<>{String(levelInfo.level).padStart(2, '0')} · <KineticNumber value={xpSummary.displayedXp} /> XP</>}
              ariaLabel={`Operator rank clearance: ${levelInfo.title}, level ${levelInfo.level}, ${xpSummary.displayedXp} XP`}
              animateChange={hudIntensity.level !== 'minimal'}
            />
          </span>
        </div>

        <div className="hidden min-w-0 flex-1 items-center justify-center gap-2.5 overflow-hidden px-2 sm:flex">
          <Link
            to="/achievements"
            data-vfx-xp-target="true"
            data-testid={isCompact ? undefined : 'sidebar-xp-card'}
            aria-label={`Operator rank clearance: ${levelInfo.title}, level ${levelInfo.level}, ${xpSummary.displayedXp} XP`}
            className="group inline-flex h-[24px] items-center gap-2 border border-[var(--endfield-hairline)] bg-[var(--vossan-l2-chassis)] px-2.5 transition-colors hover:border-[var(--endfield-accent)]"
            style={{ clipPath: 'polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%)' }}
          >
            <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--endfield-accent)] tabular-nums">
              LV {String(levelInfo.level).padStart(2, '0')}
            </span>
            <span aria-hidden="true" className="h-2.5 w-px bg-[var(--endfield-hairline-strong)]" />
            <span className="font-mono text-[10.5px] font-bold tabular-nums text-[var(--ink-primary)]">
              <KineticNumber value={xpSummary.displayedXp} /> XP
            </span>
            <span className="hidden md:block w-14 h-[4px] bg-[var(--vossan-l1-well)] overflow-hidden" aria-hidden="true">
              <span
                className="block h-full bg-[var(--endfield-accent)] transition-[width] duration-300"
                style={{ width: `${Math.max(4, Math.min(100, levelInfo.progressPercent))}%` }}
              />
            </span>
          </Link>

          <span className="hidden h-2.5 w-px bg-[var(--endfield-hairline-strong)] select-none md:inline-block" aria-hidden="true" />
          <span
            aria-label={`Current streak ${streak}`}
            className="hidden md:inline-flex items-center gap-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--ink-primary)] tabular-nums"
          >
            <Flame className="h-3 w-3 text-[var(--endfield-signal)]" aria-hidden="true" />
            <span>{streak}</span>
          </span>

          <span className="hidden h-2.5 w-px bg-[var(--endfield-hairline-strong)] select-none xl:inline-block" aria-hidden="true" />
          <div className="hidden xl:block">
            <TelemetryChip compact label="Local" value={localTime} tone="neutral" animateChange={hudIntensity.level !== 'minimal'} />
          </div>
          <span className="hidden h-2.5 w-px bg-[var(--endfield-hairline-strong)] select-none xl:inline-block" aria-hidden="true" />
          <div className="hidden xl:flex items-center gap-1.5">
            <TelemetryChip
              compact
              label="Sync"
              value={isOnline ? syncState : 'Offline'}
              tone={isOnline ? 'emerald' : 'amber'}
              animateChange={hudIntensity.level !== 'minimal'}
            />
          </div>
          <span className="hidden h-2.5 w-px bg-[var(--endfield-hairline-strong)] select-none 2xl:inline-block" aria-hidden="true" />
          <div className="hidden 2xl:block">
            <TelemetryChip
              compact
              label="AI"
              value={aiLink.configured ? 'Ready' : 'No key'}
              tone={aiLink.configured ? 'emerald' : 'neutral'}
              animateChange={hudIntensity.level !== 'minimal'}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 pr-1.5 sm:gap-1 sm:pr-2.5">
          <ContextualUtilityHeaderTrigger
            reducedMotion={reducedMotion}
            showOnDesktop={isLegacyNav}
            effectsPanelBoot={hudIntensity.effects.panelBoot}
          />
          {(isInstallableNative || isInstallableIOS) && (
            <div className="hidden shrink-0 items-center gap-1 2xl:flex">
              {isInstallableNative && <Button variant="secondary" size="sm" className="!min-h-[24px] !py-0 !px-2 !text-[10px]" onClick={() => void promptInstall()}><Download className="h-3 w-3" />Install</Button>}
              {isInstallableIOS && <Button variant="secondary" size="sm" className="!min-h-[24px] !py-0 !px-2 !text-[10px]" onClick={openGuide}><Download className="h-3 w-3" />iOS</Button>}
            </div>
          )}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            onPointerEnter={() => void preloadCommandPalette()}
            onFocus={() => void preloadCommandPalette()}
            onTouchStart={() => void preloadCommandPalette()}
            aria-label="Search or command… ⌘K"
            className="mecha-visor-btn hidden h-[24px] min-h-0 px-2 font-mono text-[10px] sm:inline-flex cursor-pointer"
          >
            <Command className="h-3 w-3" aria-hidden="true" />
            <span className="hidden xl:inline">Search</span>
            <kbd className="font-mono text-[10px] font-bold text-[var(--ink-primary)]">⌘K</kbd>
          </button>
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            onPointerEnter={() => void preloadCommandPalette()}
            onFocus={() => void preloadCommandPalette()}
            onTouchStart={() => void preloadCommandPalette()}
            aria-label="Open command palette"
            className="mecha-visor-btn inline-flex min-h-[38px] min-w-[38px] text-[var(--ink-primary)] sm:hidden cursor-pointer"
          >
            <Command className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="hidden items-center gap-0.5 lg:flex">
            <button type="button" onClick={toggleSound} aria-pressed={soundEnabled} aria-label={soundEnabled ? 'Mute interface sound effects' : 'Enable interface sound effects'} className="mecha-visor-btn h-[24px] min-h-0 w-[26px] cursor-pointer">
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <button type="button" onClick={toggleTheme} aria-label={currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} className="mecha-visor-btn h-[24px] min-h-0 w-[26px] cursor-pointer">
              {currentTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <Link to="/coach" onPointerEnter={() => void preloadWorkspaceRoute('/coach')} onFocus={() => void preloadWorkspaceRoute('/coach')} onTouchStart={() => void preloadWorkspaceRoute('/coach')} className="mecha-visor-btn h-[24px] min-h-0 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
              <MessageSquare className="h-3 w-3 text-[var(--endfield-accent)]" />Ask Coach
            </Link>
            <button type="button" data-testid={isMobileControls ? undefined : 'navigation-mode-toggle'} onClick={() => { playInterfaceSound('toggle'); void updatePreferences({ navigationMode: isLegacyNav ? 'hud' : 'legacy' }); }} aria-pressed={isLegacyNav} aria-label={isLegacyNav ? 'Switch to HUD navigation' : 'Switch to legacy navigation'} className="mecha-visor-btn h-[24px] min-h-0 px-2 font-mono text-[10px] uppercase tracking-wide cursor-pointer">
              <PanelLeft className="h-3 w-3" aria-hidden="true" /><span className="hidden 2xl:inline">{isLegacyNav ? 'Legacy' : 'HUD'}</span>
            </button>
          </div>
          <div className="relative hidden lg:block" ref={intensityPopoverRef}>
            <button
              type="button"
              onClick={() => setIntensityPopoverOpen((open) => !open)}
              aria-expanded={intensityPopoverOpen}
              aria-haspopup="dialog"
              aria-label="System menu: sound, theme, HUD intensity, navigation mode"
              className="mecha-visor-btn h-[24px] min-h-0 w-[26px] cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {intensityPopoverOpen && (
              <div role="dialog" aria-label="System menu" className="mecha-frame mecha-cut-sm bg-[var(--vossan-l2-chassis)] absolute right-0 top-full z-50 mt-2 w-64 p-3 shadow-[var(--shadow-elevated)]">
                <span aria-hidden="true" className="mecha-dialog-blade pointer-events-none absolute top-0 left-0 right-3 h-[2px]" />
                <div className="mb-2 flex gap-1 border-b border-[var(--border-subtle)] pb-2 lg:hidden">
                  <button type="button" onClick={toggleSound} aria-pressed={soundEnabled} aria-label={soundEnabled ? 'Mute interface sound effects' : 'Enable interface sound effects'} className="mecha-visor-btn border border-[var(--border-subtle)] inline-flex min-h-[36px] flex-1 items-center justify-center">
                    {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  </button>
                  <button type="button" onClick={toggleTheme} aria-label={currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} className="mecha-visor-btn border border-[var(--border-subtle)] inline-flex min-h-[36px] flex-1 items-center justify-center">
                    {currentTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  </button>
                </div>
                {intensitySelector}
                <button type="button" data-testid="navigation-mode-toggle-menu" onClick={() => { playInterfaceSound('toggle'); void updatePreferences({ navigationMode: isLegacyNav ? 'hud' : 'legacy' }); setIntensityPopoverOpen(false); }} className="mecha-visor-btn border border-[var(--border-subtle)] mt-2 flex min-h-[36px] w-full items-center justify-start gap-2 px-2.5 font-mono text-[10px] uppercase tracking-wide cursor-pointer">
                  <PanelLeft className="h-3 w-3" aria-hidden="true" />{isLegacyNav ? 'HUD nav' : 'Legacy nav'}
                </button>
                <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                  <button
                    type="button"
                    data-testid="system-menu-legal-trigger"
                    onClick={() => {
                      playInterfaceSound('toggle');
                      setIntensityPopoverOpen(false);
                      setLegalDrawerOpen(true);
                    }}
                    className="mecha-visor-btn border border-[var(--border-subtle)] flex min-h-[36px] w-full items-center justify-between gap-2 px-2.5 font-mono text-[10px] uppercase tracking-wide cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Shield className="h-3 w-3 text-[var(--endfield-accent)]" aria-hidden="true" />
                      <span>Legal &amp; Privacy</span>
                    </span>
                    <span className="text-[9px] text-[var(--ink-muted)]">POLICY</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileOverflowOpen(true)}
            aria-label="Open system controls"
            aria-haspopup="dialog"
            className="mecha-visor-btn inline-flex min-h-[38px] min-w-[38px] lg:hidden cursor-pointer"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-offline-banner"
          className="relative z-20 flex shrink-0 items-center justify-center gap-2 border-b border-[var(--state-warning)]/40 bg-[var(--state-warning)]/10 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--state-warning)]"
          title="Offline mode: local workspace data works normally; cloud sync, billing, and AI require a connection."
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="font-semibold">Offline · Local Vault Active</span>
          <span className="hidden sm:inline text-[var(--ink-secondary)]">
            — workspace data saves locally; sync &amp; AI resume on reconnect
          </span>
        </div>
      )}
      <Sheet open={mobileOverflowOpen} onClose={() => setMobileOverflowOpen(false)} title="System Controls">
        <div className="space-y-4 p-1">
          <div className="flex gap-2">
            <Button variant="secondary" onClick={toggleSound} aria-pressed={soundEnabled}>
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              {soundEnabled ? 'Sound: On' : 'Sound: Off'}
            </Button>
            <Button variant="secondary" onClick={toggleTheme}>
              {currentTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              Theme
            </Button>
          </div>
          {intensitySelector}
          <Link to="/coach" onClick={() => setMobileOverflowOpen(false)} className="flex min-h-[44px] items-center gap-2 border border-[var(--border-subtle)] px-3 text-sm text-[var(--ink-primary)]">
            <MessageSquare className="h-4 w-4" />Ask Coach
          </Link>
          <button type="button" data-testid={isMobileControls ? 'navigation-mode-toggle' : undefined} onClick={() => { playInterfaceSound('toggle'); void updatePreferences({ navigationMode: isLegacyNav ? 'hud' : 'legacy' }); setMobileOverflowOpen(false); }} aria-pressed={isLegacyNav} aria-label={isLegacyNav ? 'Switch to HUD navigation' : 'Switch to legacy navigation'} className="flex min-h-[44px] w-full items-center gap-2 border border-[var(--border-subtle)] px-3 text-sm text-[var(--ink-primary)]">
            <PanelLeft className="h-4 w-4" />{isLegacyNav ? 'Switch to HUD navigation' : 'Switch to legacy navigation'}
          </button>
          <button
            type="button"
            data-testid="mobile-legal-trigger"
            onClick={() => {
              playInterfaceSound('toggle');
              setMobileOverflowOpen(false);
              setLegalDrawerOpen(true);
            }}
            className="mecha-keycap flex min-h-[44px] w-full items-center justify-between gap-2 px-3 font-mono text-xs uppercase tracking-[0.12em] text-[var(--ink-primary)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Shield className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Legal &amp; Privacy</span>
            </span>
            <span className="text-[10px] text-[var(--ink-muted)]">POLICY</span>
          </button>
        </div>
      </Sheet>
      <Sheet
        open={legalDrawerOpen}
        onClose={() => setLegalDrawerOpen(false)}
        title="LEGAL & PRIVACY · POLICY CENTER"
        side="right"
        maxWidthClass="w-[min(92vw,420px)]"
      >
        <div className="space-y-3 p-1">
          <div className="mecha-recess-bay p-3 space-y-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              Local-First Privacy · Zero Telemetry
            </p>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Review official policies, manage privacy and consent settings, or contact Vossan directly.
            </p>
          </div>
          <LegalFooter
            stacked
            onNavigate={() => setLegalDrawerOpen(false)}
            className="border-t-0 pt-0"
          />
        </div>
      </Sheet>
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <LazyCommandPalette
            open={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            navigationGroups={visibleNavGroups}
            pathname={location.pathname}
            currentTheme={currentTheme}
            onToggleTheme={toggleTheme}
            soundEnabled={soundEnabled}
            onToggleSound={toggleSound}
            hudIntensity={hudIntensity.requestedLevel}
            onChangeHudIntensity={changeHudIntensity}
            habits={data?.habits ?? []}
            habitLogs={data?.habitLogs ?? []}
            dateKey={xpSummary.activeDayId}
            onLogHabit={logHabitProgress}
            announce={setAnnouncement}
          />
        </Suspense>
      )}
      <Dialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Keyboard shortcuts"
        description="Keyboard navigation for the Vossan cockpit."
      >
        <dl className="space-y-2 text-sm text-[var(--ink-primary)]">
          <ShortcutRow keys="⌘K / Ctrl+K or /" label="Open command palette" />
          <ShortcutRow keys="?" label="Show this shortcuts sheet" />
          <ShortcutRow keys="G D" label="Dashboard" />
          <ShortcutRow keys="G C" label="Coach" />
          <ShortcutRow keys="G F" label="Focus" />
          <ShortcutRow keys="G H" label="Habits" />
          <ShortcutRow keys="G P" label="Planner" />
        </dl>
      </Dialog>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>

      {/* Central Operating Frame — slim armored Mecha HUD cockpit perimeter with docked utility or legacy sidebar */}
      <div
        className={`relative z-10 flex min-h-0 w-full flex-1 items-stretch ${
          isLegacyNav
            ? 'px-2 pt-1.5 sm:px-3 sm:pt-1.5 lg:px-3 lg:pl-0 lg:justify-start pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-2'
            : 'justify-center px-2 pt-1.5 sm:px-3 sm:pt-1.5 lg:px-3 xl:px-4'
        }`}
        style={isLegacyNav ? undefined : { paddingBottom: `calc(${dockHeight}px + 6px)` }}
      >
        {isLegacyNav ? (
          <>
            <LegacyNavigation />
            <div className="flex flex-1 min-w-0 h-full max-h-full flex-col min-h-0">
              <HudViewport sectionLabel={routeLabel} routeKey={location.pathname} direction={routeDirection} reducedMotion={reducedMotion} enableScanline={!reducedMotion && hudIntensity.level !== 'minimal'}>
                <main
                  className={
                    isViewportLockedRoute
                      ? 'flex min-h-full shrink-0 flex-col px-3 py-1.5 sm:px-4 sm:py-2 lg:h-full lg:min-h-0 lg:flex-1 lg:px-5 lg:py-1.5'
                      : location.pathname === '/'
                        ? 'flex min-h-full shrink-0 flex-col px-3 pb-4 pt-1.5 sm:px-4 sm:pb-5 sm:pt-2 lg:px-5 lg:pt-1.5'
                        : 'flex min-h-full shrink-0 flex-col px-3 pb-4 pt-1.5 sm:px-4 sm:pb-5 sm:pt-2 lg:px-5 lg:pt-2'
                  }
                >
                  <motion.div
                    key={location.pathname}
                    variants={reducedMotion ? undefined : PAGE_TRANSITION_VARIANTS}
                    initial={reducedMotion ? undefined : 'initial'}
                    animate={reducedMotion ? undefined : 'animate'}
                    className={
                      isViewportLockedRoute
                        ? 'flex-1 min-h-0 flex flex-col lg:h-full'
                        : 'flex-1 min-h-0 flex flex-col'
                    }
                  >
                    {loading && !data ? <WorkspaceHydrationSkeleton /> : <Outlet />}
                  </motion.div>
                </main>
              </HudViewport>
            </div>
          </>
        ) : (
          <div className="flex h-full w-full min-w-0 min-[1120px]:max-w-[calc(100vw-136px)] min-[1280px]:max-w-[1060px] min-[1440px]:max-w-[1120px] 2xl:max-w-[1180px] mx-auto items-stretch justify-center">
            <div className="flex flex-1 min-w-0 h-full max-h-full flex-col min-h-0">
              <HudViewport sectionLabel={routeLabel} routeKey={location.pathname} direction={routeDirection} reducedMotion={reducedMotion} enableScanline={!reducedMotion && hudIntensity.level !== 'minimal'}>
                <main
                  className={
                    isViewportLockedRoute
                      ? 'flex min-h-full shrink-0 flex-col px-3 py-1.5 sm:px-4 sm:py-2 lg:h-full lg:min-h-0 lg:flex-1 lg:px-5 lg:py-1.5'
                      : location.pathname === '/'
                        ? 'flex min-h-full shrink-0 flex-col px-3 pb-4 pt-1.5 sm:px-4 sm:pb-5 sm:pt-2 lg:px-5 lg:pt-1.5'
                        : 'flex min-h-full shrink-0 flex-col px-3 pb-4 pt-1.5 sm:px-4 sm:pb-5 sm:pt-2 lg:px-5 lg:pt-2'
                  }
                >
                  <motion.div
                    key={location.pathname}
                    variants={reducedMotion ? undefined : PAGE_TRANSITION_VARIANTS}
                    initial={reducedMotion ? undefined : 'initial'}
                    animate={reducedMotion ? undefined : 'animate'}
                    className={
                      isViewportLockedRoute
                        ? 'flex-1 min-h-0 flex flex-col lg:h-full'
                        : 'flex-1 min-h-0 flex flex-col'
                    }
                  >
                    {loading && !data ? <WorkspaceHydrationSkeleton /> : <Outlet />}
                  </motion.div>
                </main>
              </HudViewport>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Floating HUD Command Dock (HUD mode only) */}
      {!isLegacyNav && (
        <HudCommandDock
          clusters={visibleNavGroups}
          pathname={location.pathname}
          reducedMotion={reducedMotion || hudIntensity.level === 'minimal'}
          onHeightChange={handleDockHeight}
          dockPins={data?.preferences.dockPins}
          onDockPinsChange={persistDockPins}
          habits={data?.habits ?? []}
          habitLogs={data?.habitLogs ?? []}
          dateKey={xpSummary.activeDayId}
          onLogHabit={logHabitProgress}
          announce={setAnnouncement}
        />
      )}

      {/* Service Worker Update Ready Banner (intentional user-applied update) */}
      {updateState.needRefresh && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-update-banner"
          style={{ bottom: isLegacyNav ? 'calc(4.5rem + env(safe-area-inset-bottom))' : `calc(${dockHeight}px + 1.25rem)` }}
          className="fixed left-4 right-4 sm:right-auto sm:max-w-md z-40 flex flex-wrap items-center justify-between gap-2.5 chamfer-sm border border-[var(--accent-primary)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
            <span className="font-medium">
              A new version of Vossan AI is ready. Your local data stays safe.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant="primary"
              disabled={updateState.applyingUpdate}
              onClick={() => void applyUpdate()}
            >
              {updateState.applyingUpdate ? 'Updating...' : 'Update now'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={updateState.applyingUpdate}
              onClick={dismissUpdatePrompt}
            >
              Later
            </Button>
          </div>
        </div>
      )}



      {/* Animated Toast Notifications */}
      <div
        aria-label="Notifications"
        style={{ top: 'calc(3.5rem + env(safe-area-inset-top) + 1rem)' }}
        className="fixed right-4 z-50 flex flex-col gap-1.5 max-w-xs w-[calc(100vw-2rem)] sm:w-auto pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const topTone =
              t.tone === 'celebration'
                ? 'var(--highlight-primary)'
                : t.tone === 'error'
                  ? 'var(--state-danger)'
                  : t.tone === 'success'
                    ? 'var(--signal-emerald)'
                    : 'var(--accent-primary)';

            return (
              <motion.div
                key={t.id}
                variants={reducedMotion ? undefined : TOAST_VARIANTS}
                initial={reducedMotion ? undefined : 'hidden'}
                animate={reducedMotion ? undefined : 'visible'}
                exit={reducedMotion ? undefined : 'exit'}
                role={t.tone === 'error' ? 'alert' : 'status'}
                onMouseEnter={() => pauseToastTimer(t.id, 'hover')}
                onMouseLeave={() => resumeToastTimer(t.id, 'hover')}
                onFocusCapture={() => pauseToastTimer(t.id, 'focus')}
                onBlurCapture={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) resumeToastTimer(t.id, 'focus');
                }}
                className="hud-glass relative pointer-events-auto flex items-start justify-between gap-2.5 chamfer-sm px-3 py-2 shadow-[var(--shadow-elevated)]"
              >
                <span aria-hidden="true" className="hud-scrim pointer-events-none absolute inset-0 z-0 opacity-80" />
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 right-3 h-[1.5px]"
                  style={{ backgroundColor: topTone }}
                />
                <div className="relative z-10 flex items-start gap-2">
                  {t.tone === 'celebration' ? (
                    <Award className="w-3.5 h-3.5 text-[var(--highlight-primary)] mt-0.5 shrink-0" />
                  ) : (
                    <Compass className="w-3.5 h-3.5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                  )}
                  <div>
                    <p className="text-xs font-semibold text-[var(--ink-primary)]">{t.title}</p>
                    {t.description && <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5">{t.description}</p>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="relative z-10 min-h-[32px] min-w-[32px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Level-Up Celebration Dialog */}
      <Dialog
        open={Boolean(levelUpBanner)}
        onClose={dismissLevelUp}
        title={levelUpBanner ? 'RANK CLEARANCE ELEVATED' : ''}
        description="Consistent daily actions compound quietly."
        maxWidthClass="max-w-sm"
      >
        {levelUpBanner && bannerSigil && (
          <div className="text-center py-2 space-y-4">
            <div className={`level-clearance-sigil relative flex justify-center ${hudIntensity.level === 'minimal' ? '' : 'sigil-ascension-ring'}`}>
              <span aria-hidden="true" className={`level-clearance-flash ${hudIntensity.level === 'minimal' ? 'hidden' : 'sigil-ascension-flash'}`} />
              <OrbitalSignalSigil
                size={96}
                tier={bannerSigil.tier}
                subTier={bannerSigil.subTier}
                progressPercent={levelInfo.progressPercent}
                ascensionTriggerId={ascensionTriggerId}
              />
            </div>
            <div>
              <p
                className="font-mono text-[11px] uppercase tracking-[0.14em]"
                style={{ color: ORBITAL_SIGIL_SPECS[bannerSigil.tier].theme.primary }}
              >
                TIER {bannerSigil.tier} · LEVEL {levelUpBanner.level}
              </p>
              <p className="font-display text-lg font-bold text-[var(--ink-primary)] tracking-tight mt-1" aria-live="polite">
                {typedRankTitle}
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">
                Visit Achievements to inspect newly unlocked signal palettes and badges.
              </p>
            </div>
            <Button className="w-full" onClick={dismissLevelUp}>
              Continue
            </Button>
          </div>
        )}
      </Dialog>

      <PwaInstallExperience
        platform={platform}
        browser={browser}
        isInstalled={isInstalled}
        offer={offer}
        guideOpen={guideOpen}
        onInstall={() => void promptInstall()}
        onDismiss={dismissPromotion}
        onOpenGuide={openGuide}
        onCloseGuide={closeGuide}
      />

      <ThirdPartyAIDisclosureDialog
        open={Boolean(pendingAiDisclosure)}
        provider={pendingAiDisclosure?.provider ?? { provider: 'gemini' }}
        purpose={pendingAiDisclosure?.purpose ?? 'coach_conversation'}
        onCancel={() => setPendingAiDisclosure(null)}
        onConfirm={() => void confirmAiDisclosure()}
      />

      <LegalAcceptanceGate />
      </div>
    </ContextualUtilityProvider>
  );
};
