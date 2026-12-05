import React, { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  CheckSquare,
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
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { useOnlineStatus, usePWAInstall, usePwaUpdate } from '../hooks/usePlatformHooks';
import { Button, Dialog } from '../design-system/primitives';
import { AmbientCommandBackdrop } from '../design-system/hud';
import {
  HudCommandDock,
  HudViewport,
  type HudNavCluster,
} from './HudCommandDeck';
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
import { ThirdPartyAIDisclosureDialog } from '../components/JustInTimeConsent';
import { LegalAcceptanceGate } from '../components/LegalAcceptanceGate';
import { LegalFooter } from '../components/LegalFooter';
import { PwaInstallExperience } from '../components/PwaInstallExperience';
import {
  recordDisclosureConsent,
  type ProviderIdentityInput,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';

const NAV_GROUPS: HudNavCluster[] = [
  {
    label: 'Daily Core',
    items: [
      { to: '/', label: 'Dashboard', description: 'Daily overview & next action', icon: LayoutDashboard },
      { to: '/coach', label: 'AI Coach', description: 'Guided coaching & critique', icon: MessageSquare },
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

export const MeridianMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <polygon
      points="18,2.5 31.5,10.2 31.5,25.8 18,33.5 4.5,25.8 4.5,10.2"
      stroke="var(--accent-primary)"
      strokeWidth="1.8"
      fill="var(--accent-soft)"
    />
    <polygon
      points="18,7.5 27,12.7 27,23.3 18,28.5 9,23.3 9,12.7"
      stroke="currentColor"
      strokeOpacity="0.3"
      strokeWidth="1"
    />
    <path d="M12.5 22.5 L18 11.5 L23.5 22.5" stroke="var(--accent-primary)" strokeWidth="2.1" strokeLinejoin="miter" />
    <circle cx="18" cy="11.5" r="2" fill="var(--highlight-primary)" />
  </svg>
);

const PREMIUM_NAV_GROUP: HudNavCluster = {
  label: 'Premium',
  items: [
    { to: '/leaderboard', label: 'Leaderboard', description: 'Community standings', icon: Trophy },
    { to: '/community', label: 'Community', description: 'Peer discussions', icon: Users },
  ],
};

export const AppShell: React.FC = () => {
  const {
    data,
    levelInfo,
    xpSummary,
    ascensionTriggerId,
    toasts,
    dismissToast,
    levelUpBanner,
    dismissLevelUp,
    setTheme,
    updatePreferences,
    pushToast,
  } = useApp();
  const { experience } = usePremium();
  const visibleNavGroups = experience.showPremiumFeatures ? [...NAV_GROUPS, PREMIUM_NAV_GROUP] : NAV_GROUPS;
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
  const [dockHeight, setDockHeight] = useState(78);
  const handleDockHeight = useCallback((height: number) => setDockHeight(height), []);
  const [pendingAiDisclosure, setPendingAiDisclosure] = useState<{
    provider: ProviderIdentityInput;
    purpose: ThirdPartyDisclosurePurpose;
  } | null>(null);
  const location = useLocation();
  const navigationMode: 'hud' | 'legacy' = data?.preferences.navigationMode ?? 'hud';
  const isLegacyNav = navigationMode === 'legacy';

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
  const isInstallableNative = !isInstalled && offer.kind === 'native_prompt';
  const isInstallableIOS = !isInstalled && isIOS;

  const routeLabel = (() => {
    for (const group of visibleNavGroups) {
      const found = group.items.find((i) =>
        i.to === '/' ? location.pathname === '/' : location.pathname.startsWith(i.to),
      );
      if (found) return found.label;
    }
    return APP_CONFIG.name;
  })();

  return (
    <ContextualUtilityProvider>
      <div
        className="relative h-[100dvh] overflow-hidden flex flex-col bg-[var(--surface-canvas)] text-[var(--ink-primary)]"
        style={{ '--hud-dock-h': `${dockHeight}px` } as React.CSSProperties}
      >
      {/* Atmospheric Technical Environment (suppressed on serene Breathing module) */}
      {!isBreathingRoute && (
        <AmbientCommandBackdrop pathname={location.pathname} reducedMotion={reducedMotion} />
      )}

      {/* Compact Top Operating Strip — slim, low-footprint hardware header */}
      <header
        aria-label="System header"
        className="relative z-20 shrink-0 pt-safe h-[30px] pl-safe pr-safe flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]/86"
      >
        <div className="flex min-w-0 items-center gap-2 pl-2.5 sm:pl-4">
          <Link to="/" className="flex items-center gap-1.5 whitespace-nowrap shrink-0 group" aria-label={`${APP_CONFIG.name} home`}>
            <MeridianMark className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:scale-105" />
            <span className="font-display text-[11px] font-bold tracking-[0.14em] uppercase text-[var(--ink-primary)]">
              {APP_CONFIG.name}
            </span>
          </Link>

          <span className="hidden md:block h-3 w-[1px] shrink-0 bg-[var(--border-strong)] opacity-40" aria-hidden="true" />

          <span
            className="hidden md:flex min-w-0 items-center font-mono text-[9.5px] tracking-[0.14em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]"
            aria-label="Active module"
          >
            <span className="truncate">{routeLabel}</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 pr-2.5 sm:pr-4">
          <ContextualUtilityHeaderTrigger reducedMotion={reducedMotion} showOnDesktop={isLegacyNav} />
          <Link
            to="/achievements"
            data-testid="sidebar-xp-card"
            aria-label={`Operator rank clearance: ${levelInfo.title}, level ${levelInfo.level}, ${xpSummary.displayedXp} XP`}
            title={`${levelInfo.title} · LV ${levelInfo.level} · ${xpSummary.displayedXp} XP`}
            className="hidden sm:inline-flex items-center gap-1.5 h-[22px] px-2 hud-interactive chamfer-xs border border-[var(--border-subtle)] transition-colors"
          >
            <span className="font-mono text-[9.5px] font-semibold tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)] whitespace-nowrap">
              LV {String(levelInfo.level).padStart(2, '0')}
            </span>
            <span aria-hidden="true" className="text-[var(--border-strong)] text-[9px]">·</span>
            <span className="font-mono text-[9.5px] tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
              {xpSummary.displayedXp} XP
            </span>
          </Link>

          {(isInstallableNative || isInstallableIOS) && (
            <div className="hidden lg:flex shrink-0 items-center gap-1.5">
              {isInstallableNative && (
                <Button variant="secondary" size="sm" className="!min-h-[22px] !py-0 !px-2 !text-[10px]" onClick={() => void promptInstall()}>
                  <Download className="h-3 w-3" />
                  Install
                </Button>
              )}
              {isInstallableIOS && (
                <Button variant="secondary" size="sm" className="!min-h-[22px] !py-0 !px-2 !text-[10px]" onClick={openGuide}>
                  <Download className="h-3 w-3" />
                  iOS
                </Button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Mute interface sound effects' : 'Enable interface sound effects'}
            className={`flex h-[22px] min-w-[24px] items-center justify-center px-1.5 transition-colors cursor-pointer chamfer-xs border ${
              soundEnabled
                ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-[22px] min-w-[24px] items-center justify-center chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {currentTheme === 'dark' ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
          </button>

          <Link
            to="/coach"
            className="hidden sm:inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap px-2 text-[10.5px] font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] transition-colors chamfer-xs border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] hover:border-[var(--accent-primary)]"
          >
            <MessageSquare className="h-3 w-3" />
            Ask Coach
          </Link>

          <button
            type="button"
            data-testid="navigation-mode-toggle"
            onClick={() => {
              playInterfaceSound('toggle');
              void updatePreferences({ navigationMode: isLegacyNav ? 'hud' : 'legacy' });
            }}
            aria-pressed={isLegacyNav}
            aria-label={isLegacyNav ? 'Switch to HUD navigation' : 'Switch to legacy navigation'}
            title={isLegacyNav ? 'Switch to HUD navigation' : 'Switch to legacy navigation'}
            className={`flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap px-2 chamfer-xs border text-[10px] font-mono uppercase tracking-[0.08em] transition-colors cursor-pointer ${
              isLegacyNav
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <PanelLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">{isLegacyNav ? 'Legacy Nav' : 'HUD Nav'}</span>
          </button>
        </div>
      </header>

      {/* Central Operating Frame — docks contextual utility or legacy sidebar in flex flow (zero overlap) */}
      <div
        className={`relative z-10 flex min-h-0 w-full flex-1 items-stretch ${
          isLegacyNav
            ? 'px-1.5 pt-1 sm:px-3.5 sm:pt-1.5 lg:px-4 lg:pl-0 lg:justify-start pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-2'
            : 'justify-center px-1.5 pt-1 sm:px-3 sm:pt-1.5 lg:px-3.5 xl:px-6 2xl:px-8'
        }`}
        style={isLegacyNav ? undefined : { paddingBottom: `calc(${dockHeight}px + 5px)` }}
      >
        {isLegacyNav ? (
          <>
            <LegacyNavigation />
            <div className="flex flex-1 min-w-0 h-full max-h-full flex-col min-h-0">
              <HudViewport sectionLabel={routeLabel} reducedMotion={reducedMotion}>
                <main
                  className={
                    location.pathname === '/'
                      ? 'flex min-h-full shrink-0 flex-col px-4 pb-5 pt-4 sm:px-6 sm:pb-6 sm:pt-5 lg:px-7 lg:pt-5'
                      : 'flex min-h-full shrink-0 flex-col px-3.5 py-2 sm:px-5 sm:py-2.5 lg:px-6 lg:py-2.5'
                  }
                >
                  <motion.div
                    key={location.pathname}
                    variants={reducedMotion ? undefined : PAGE_TRANSITION_VARIANTS}
                    initial={reducedMotion ? undefined : 'initial'}
                    animate={reducedMotion ? undefined : 'animate'}
                    className="flex-1 min-h-0 flex flex-col"
                  >
                    <Outlet />
                  </motion.div>
                  <LegalFooter className={location.pathname === '/' ? 'mt-8 shrink-0' : 'mt-2.5 shrink-0'} />
                </main>
              </HudViewport>
            </div>
          </>
        ) : (
          <div className="flex h-full w-full min-w-0 max-w-[1680px] items-stretch justify-center gap-2 lg:gap-2.5">
            <ContextualLeftUtility dockHeight={dockHeight} reducedMotion={reducedMotion} />
            <div className="flex flex-1 min-w-0 h-full max-h-full flex-col min-h-0 max-w-[1440px]">
              <HudViewport sectionLabel={routeLabel} reducedMotion={reducedMotion}>
                <main
                  className={
                    location.pathname === '/'
                      ? 'flex min-h-full shrink-0 flex-col px-4 pb-5 pt-4 sm:px-6 sm:pb-6 sm:pt-5 lg:px-7 lg:pt-5'
                      : 'flex min-h-full shrink-0 flex-col px-3.5 py-2 sm:px-5 sm:py-2.5 lg:px-6 lg:py-2.5'
                  }
                >
                  <motion.div
                    key={location.pathname}
                    variants={reducedMotion ? undefined : PAGE_TRANSITION_VARIANTS}
                    initial={reducedMotion ? undefined : 'initial'}
                    animate={reducedMotion ? undefined : 'animate'}
                    className="flex-1 min-h-0 flex flex-col"
                  >
                    <Outlet />
                  </motion.div>
                  <LegalFooter className={location.pathname === '/' ? 'mt-8 shrink-0' : 'mt-2.5 shrink-0'} />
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
          reducedMotion={reducedMotion}
          onHeightChange={handleDockHeight}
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

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-offline-banner"
          style={{
            bottom: isLegacyNav
              ? `calc(${updateState.needRefresh ? '8.5rem' : '4.5rem'} + env(safe-area-inset-bottom))`
              : `calc(${dockHeight}px + ${updateState.needRefresh ? '5.5rem' : '1.25rem'})`,
          }}
          className="fixed left-4 right-4 sm:right-auto sm:max-w-md z-40 flex items-center gap-2 chamfer-sm border border-[var(--state-warning)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
        >
          <WifiOff className="w-3.5 h-3.5 text-[var(--state-warning)] shrink-0" />
          <span>Offline mode: local workspace data works normally; cloud sync, billing, and AI require a connection.</span>
        </div>
      )}

      {/* Animated Toast Notifications */}
      <div
        aria-live={toasts.some((t) => t.tone === 'error') ? 'assertive' : 'polite'}
        role={toasts.some((t) => t.tone === 'error') ? 'alert' : 'status'}
        style={{ bottom: isLegacyNav ? 'calc(4.5rem + env(safe-area-inset-bottom))' : `calc(${dockHeight}px + 1.25rem)` }}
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
                className="relative pointer-events-auto flex items-start justify-between gap-2.5 hud-surface chamfer-sm px-3 py-2 shadow-[var(--shadow-elevated)]"
              >
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 right-3 h-[1.5px]"
                  style={{ backgroundColor: topTone }}
                />
                <div className="flex items-start gap-2">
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
                  className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer p-0.5"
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
        title={levelUpBanner ? `Rank Clearance Elevated` : ''}
        description="Consistent daily actions compound quietly."
        maxWidthClass="max-w-sm"
      >
        {levelUpBanner && bannerSigil && (
          <div className="text-center py-2 space-y-4">
            <div className="flex justify-center">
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
                className="font-mono text-[10px] uppercase tracking-[0.14em]"
                style={{ color: ORBITAL_SIGIL_SPECS[bannerSigil.tier].theme.primary }}
              >
                Tier {bannerSigil.tier} · Level {levelUpBanner.level}
              </p>
              <p className="font-display text-lg font-bold text-[var(--ink-primary)] tracking-tight mt-1">
                {levelUpBanner.title}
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
