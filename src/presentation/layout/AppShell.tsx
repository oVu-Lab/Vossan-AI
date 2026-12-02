import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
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
  Menu,
  MessageSquare,
  Moon,
  Palette,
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
import { AmbientCommandBackdrop, DualXpGauge } from '../design-system/hud';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import {
  MOTION_TRANSITIONS,
  PAGE_TRANSITION_VARIANTS,
  TOAST_VARIANTS,
  useReducedMotionSafe,
} from '../design-system/motion';
import { playInterfaceSound, useSoundSettings } from '../design-system/sound';
import { ThirdPartyAIDisclosureDialog } from '../components/JustInTimeConsent';
import { LegalAcceptanceGate } from '../components/LegalAcceptanceGate';
import { LegalFooter } from '../components/LegalFooter';
import {
  recordDisclosureConsent,
  type ProviderIdentityInput,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';

interface NavGroup {
  label: string;
  items: Array<{ to: string; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Daily Core',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/coach', label: 'AI Coach', icon: MessageSquare },
      { to: '/planner', label: 'Daily Planner', icon: CheckSquare },
      { to: '/calendar', label: 'Calendar', icon: Calendar },
      { to: '/habits', label: 'Habits', icon: Repeat },
      { to: '/goals', label: 'Goals', icon: Target },
    ],
  },
  {
    label: 'Practice & Wellbeing',
    items: [
      { to: '/focus', label: 'Focus', icon: Timer },
      { to: '/workouts', label: 'Workouts', icon: Dumbbell },
      { to: '/nutrition', label: 'Nutrition', icon: Utensils },
      { to: '/social', label: 'Social Practice', icon: Users },
      { to: '/breathing', label: 'Breathing', icon: Wind },
      { to: '/wellness', label: 'Posture & Ergonomics', icon: Activity },
      { to: '/style', label: 'Style Feedback', icon: Palette },
    ],
  },
  {
    label: 'Growth & Review',
    items: [
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/reports/weekly', label: 'Weekly Report', icon: FileText },
      { to: '/challenges', label: 'Challenges', icon: Flame },
      { to: '/achievements', label: 'Achievements', icon: Trophy },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/profile', label: 'Profile', icon: User },
      { to: '/ai-setup', label: 'AI Setup', icon: Sliders },
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/data', label: 'Data Management', icon: Database },
      { to: '/privacy', label: 'Privacy', icon: Shield },
      { to: '/legal', label: 'Policies', icon: FileText },
      { to: '/pricing', label: 'Pricing', icon: CreditCard },
      { to: '/about', label: 'About', icon: Info },
      { to: '/contact', label: 'Contact', icon: Mail },
    ],
  },
];

const MOBILE_BOTTOM_TABS = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/coach', label: 'Coach', icon: MessageSquare },
  { to: '/habits', label: 'Habits', icon: Repeat },
  { to: '/focus', label: 'Focus', icon: Timer },
];

export const MeridianMark: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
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

const PREMIUM_NAV_GROUP: NavGroup = {
  label: 'Premium',
  items: [
    { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { to: '/community', label: 'Community', icon: Users },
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
  const liveSigil = mapLevelToSigilTier(levelInfo.level);
  const bannerSigil = levelUpBanner ? mapLevelToSigilTier(levelUpBanner.level) : null;
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, isIOSOtherBrowser, install } = usePWAInstall();
  const { updateState, applyUpdate, dismissUpdatePrompt } = usePwaUpdate();
  const { soundEnabled, toggleSound } = useSoundSettings();
  const reducedMotion = useReducedMotionSafe();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [pendingAiDisclosure, setPendingAiDisclosure] = useState<{
    provider: ProviderIdentityInput;
    purpose: ThirdPartyDisclosurePurpose;
  } | null>(null);
  const location = useLocation();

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
    <div className="relative min-h-[100dvh] flex bg-[var(--surface-canvas)] text-[var(--ink-primary)] overflow-x-hidden">
      {/* Ambient Technical Backdrop (suppressed on serene Breathing module) */}
      {!isBreathingRoute && <AmbientCommandBackdrop />}

      {/* Desktop Persistent Command Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="relative z-20 hidden lg:flex lg:flex-col lg:w-[256px] lg:shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface-elevated)] backdrop-blur-md sticky top-0 h-screen"
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group">
            <MeridianMark className="w-7 h-7 transition-transform duration-200 group-hover:scale-105" />
            <div className="leading-none">
              <span className="font-display text-base font-bold tracking-[0.12em] uppercase text-[var(--ink-primary)] block">
                {APP_CONFIG.name}
              </span>
              <span className="font-mono text-[9px] tracking-[0.18em] uppercase text-[var(--ink-muted)] mt-0.5 block">
                AI Workspace
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto overscroll-contain px-3 pt-3.5 pb-10 space-y-4 [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)]">
          {visibleNavGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 mb-1 text-[10px] font-mono tracking-[0.14em] uppercase text-[var(--ink-muted)]">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        className={({ isActive }) =>
                          `relative flex items-center gap-2.5 px-3 py-1.5 chamfer-xs text-sm font-medium transition-colors whitespace-nowrap ${
                            isActive
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                              : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <motion.span
                                layoutId="sidebar-active-rail"
                                transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.fast}
                                aria-hidden="true"
                                className="absolute left-0 top-1 bottom-1 w-[2.5px] bg-[var(--accent-primary)]"
                              />
                            )}
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer: Operator Rank Clearance & Install App */}
        <div className="p-3 border-t border-[var(--border-subtle)] space-y-2.5">
          <Link
            to="/achievements"
            data-testid="sidebar-xp-card"
            className="block hud-surface chamfer-sm p-2.5 hud-interactive transition-colors"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <OrbitalSignalSigil
                  size={32}
                  tier={liveSigil.tier}
                  subTier={liveSigil.subTier}
                  progressPercent={levelInfo.progressPercent}
                  ascensionTriggerId={ascensionTriggerId}
                  showPips={false}
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                    {levelInfo.title}
                  </p>
                  <p className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                    LV {levelInfo.level} · {xpSummary.displayedXp} XP
                  </p>
                  {xpSummary.pendingXp > 0 && (
                    <p className="font-mono text-[10px] tabular-nums text-[var(--highlight-primary)] truncate">
                      +{xpSummary.pendingXp} pending
                      {xpSummary.hasProvisionalLevelPreview
                        ? ` · LV ${xpSummary.provisionalLevel.level} preview`
                        : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>
            <DualXpGauge
              committedPercent={levelInfo.progressPercent}
              pendingPercent={xpSummary.pendingBarPercent}
              segments={14}
              height={5}
              label={`Level ${levelInfo.level} progress: ${xpSummary.committedXp} permanent XP, ${xpSummary.pendingXp} pending XP`}
            />
          </Link>

          {!isInstalled && isInstallable && (
            <Button variant="secondary" size="sm" className="w-full" onClick={install}>
              <Download className="w-4 h-4" />
              Install App
            </Button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <Button variant="secondary" size="sm" className="w-full" onClick={() => setIosGuideOpen(true)}>
              <Download className="w-4 h-4" />
              Install on iOS
            </Button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Top Command Bar (Single-row, compact on mobile 56px, safe-area aware) */}
        <header className="sticky top-0 z-20 pt-safe min-h-14 lg:min-h-16 px-4 lg:px-8 pl-safe pr-safe flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)] backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link to="/" className="lg:hidden flex items-center gap-2 whitespace-nowrap shrink-0">
              <MeridianMark className="w-6 h-6" />
              <span className="font-display text-sm font-bold tracking-[0.1em] uppercase">
                {APP_CONFIG.shortName}
              </span>
            </Link>
            <span className="hidden lg:inline font-mono text-xs tracking-[0.12em] uppercase text-[var(--ink-muted)] whitespace-nowrap">
              {APP_CONFIG.name}
            </span>
            <span className="hidden lg:inline text-[var(--border-strong)]" aria-hidden="true">
              /
            </span>
            <span className="hidden lg:inline font-display text-sm font-semibold tracking-tight text-[var(--ink-primary)] truncate">
              {routeLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute interface sound effects' : 'Enable interface sound effects'}
              className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] px-2.5 flex items-center justify-center gap-1.5 chamfer-xs border text-[11px] font-mono tracking-[0.08em] uppercase transition-colors cursor-pointer ${
                soundEnabled
                  ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] bg-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{soundEnabled ? 'SFX ON' : 'SFX OFF'}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
            >
              {currentTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Link
              to="/coach"
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 chamfer-sm text-xs font-semibold bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Ask Coach
            </Link>
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-7 py-4 sm:py-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8">
          <motion.div
            key={location.pathname}
            variants={reducedMotion ? undefined : PAGE_TRANSITION_VARIANTS}
            initial={reducedMotion ? undefined : 'initial'}
            animate={reducedMotion ? undefined : 'animate'}
          >
            <Outlet />
          </motion.div>
          <LegalFooter className="mt-10" />
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (56px height + safe area) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--surface-elevated)] backdrop-blur-md pb-safe pl-safe pr-safe"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {MOBILE_BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.to === '/'}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center min-h-[44px] text-[10px] font-mono tracking-[0.04em] uppercase transition-colors ${
                    isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--ink-muted)]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 inset-x-3 h-[2px] bg-[var(--accent-primary)]"
                      />
                    )}
                    <Icon className="w-4 h-4 mb-1" />
                    <span>{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open all modules menu"
            className="flex flex-col items-center justify-center min-h-[44px] text-[10px] font-mono tracking-[0.04em] uppercase text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <Menu className="w-4 h-4 mb-1" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile Full Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.fast}
            className="lg:hidden fixed inset-0 z-50 bg-black/65 backdrop-blur-[3px] flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="All Vossan modules"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <motion.div
              initial={reducedMotion ? undefined : { x: '100%' }}
              animate={reducedMotion ? undefined : { x: 0 }}
              exit={reducedMotion ? undefined : { x: '100%' }}
              transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.panel}
              className="w-full max-w-xs h-full bg-[var(--surface-elevated)] border-l border-[var(--border-strong)] flex flex-col pt-safe pb-safe"
            >
              <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
                <span className="font-display font-semibold text-sm tracking-[0.1em] uppercase">
                  All Modules
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center chamfer-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-5">
                {visibleNavGroups.map((group) => (
                  <div key={group.label}>
                    <p className="px-3 mb-1.5 text-[10px] font-mono tracking-[0.14em] uppercase text-[var(--ink-muted)]">
                      {group.label}
                    </p>
                    <ul className="space-y-0.5">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <li key={item.to}>
                            <NavLink
                              to={item.to}
                              end={item.to === '/'}
                              onClick={() => setMobileMenuOpen(false)}
                              className={({ isActive }) =>
                                `flex items-center gap-3 px-3 min-h-[44px] chamfer-xs text-sm font-medium ${
                                  isActive
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] border-l-2 border-[var(--accent-primary)]'
                                    : 'text-[var(--ink-secondary)]'
                                }`
                              }
                            >
                              <Icon className="w-4 h-4 shrink-0" />
                              <span>{item.label}</span>
                            </NavLink>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                {!isInstalled && isInstallable && (
                  <div className="px-3 pt-2">
                    <Button variant="primary" className="w-full" onClick={install}>
                      <Download className="w-4 h-4" />
                      Install App
                    </Button>
                  </div>
                )}
                {!isInstalled && !isInstallable && isIOS && (
                  <div className="px-3 pt-2">
                    <Button
                      variant="secondary"
                      className="w-full"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setIosGuideOpen(true);
                      }}
                    >
                      <Download className="w-4 h-4" />
                      Install on iOS
                    </Button>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Service Worker Update Ready Banner (intentional user-applied update) */}
      {updateState.needRefresh && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-update-banner"
          className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] lg:bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-40 flex flex-wrap items-center justify-between gap-3 chamfer-sm border border-[var(--accent-primary)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <RefreshCw className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <span className="font-medium">
              A new version of Vossan AI is ready. Your local data stays safe.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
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
          data-testid="pwa-offline-banner"
          className={`fixed left-4 right-4 sm:right-auto sm:max-w-md z-40 flex items-center gap-2 chamfer-sm border border-[var(--state-warning)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)] shadow-[var(--shadow-elevated)] ${
            updateState.needRefresh
              ? 'bottom-[calc(8.25rem+env(safe-area-inset-bottom))] lg:bottom-16'
              : 'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] lg:bottom-4'
          }`}
        >
          <WifiOff className="w-4 h-4 text-[var(--state-warning)] shrink-0" />
          <span>Offline mode: local workspace data works normally; cloud sync, billing, and AI require a connection.</span>
        </div>
      )}

      {/* Animated Toast Notifications */}
      <div
        aria-live="polite"
        className="fixed bottom-16 lg:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-auto pointer-events-none"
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
                className="relative pointer-events-auto flex items-start justify-between gap-3 hud-surface chamfer-sm px-4 py-3 shadow-[var(--shadow-elevated)]"
              >
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 right-3 h-[2px]"
                  style={{ backgroundColor: topTone }}
                />
                <div className="flex items-start gap-2.5">
                  {t.tone === 'celebration' ? (
                    <Award className="w-4 h-4 text-[var(--highlight-primary)] mt-0.5 shrink-0" />
                  ) : (
                    <Compass className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-[var(--ink-primary)]">{t.title}</p>
                    {t.description && <p className="text-xs text-[var(--ink-secondary)] mt-0.5">{t.description}</p>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer p-0.5"
                >
                  <X className="w-4 h-4" />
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
          <div className="text-center py-3 space-y-5">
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
                className="font-mono text-[11px] uppercase tracking-[0.14em]"
                style={{ color: ORBITAL_SIGIL_SPECS[bannerSigil.tier].theme.primary }}
              >
                Tier {bannerSigil.tier} · Level {levelUpBanner.level}
              </p>
              <p className="font-display text-2xl font-bold text-[var(--ink-primary)] tracking-tight mt-1">
                {levelUpBanner.title}
              </p>
              <p className="text-sm text-[var(--ink-secondary)] mt-1.5">
                Visit Achievements to inspect newly unlocked signal palettes and badges.
              </p>
            </div>
            <Button className="w-full" onClick={dismissLevelUp}>
              Continue
            </Button>
          </div>
        )}
      </Dialog>

      {/* iOS Safari Install Guide */}
      <Dialog open={iosGuideOpen} onClose={() => setIosGuideOpen(false)} title="Install Vossan AI on iOS" maxWidthClass="max-w-sm">
        {isIOSOtherBrowser ? (
          <div className="space-y-3 text-sm text-[var(--ink-secondary)]">
            <p>
              You are viewing Vossan AI in a non-Safari iOS browser. For full Home Screen standalone support, open this URL in <strong className="text-[var(--ink-primary)]">Safari</strong> first:
            </p>
            <ol className="space-y-2.5 list-decimal pl-5">
              <li>Open <strong className="text-[var(--ink-primary)]">Safari</strong> and navigate to Vossan AI.</li>
              <li>Tap the <strong className="text-[var(--ink-primary)]">Share</strong> button in Safari&apos;s toolbar.</li>
              <li>Scroll down and choose <strong className="text-[var(--ink-primary)]">Add to Home Screen</strong>, then tap <strong className="text-[var(--ink-primary)]">Add</strong>.</li>
            </ol>
          </div>
        ) : (
          <ol className="space-y-3 text-sm text-[var(--ink-secondary)] list-decimal pl-5">
            <li>
              Tap the <strong className="text-[var(--ink-primary)]">Share</strong> button in Safari&apos;s toolbar.
            </li>
            <li>
              Scroll down and choose <strong className="text-[var(--ink-primary)]">Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong className="text-[var(--ink-primary)]">Add</strong> to launch Vossan AI in standalone mode.
            </li>
          </ol>
        )}
        <div className="mt-5">
          <Button className="w-full" onClick={() => setIosGuideOpen(false)}>
            Got it
          </Button>
        </div>
      </Dialog>

      <ThirdPartyAIDisclosureDialog
        open={Boolean(pendingAiDisclosure)}
        provider={pendingAiDisclosure?.provider ?? { provider: 'gemini' }}
        purpose={pendingAiDisclosure?.purpose ?? 'coach_conversation'}
        onCancel={() => setPendingAiDisclosure(null)}
        onConfirm={() => void confirmAiDisclosure()}
      />

      <LegalAcceptanceGate />
    </div>
  );
};
