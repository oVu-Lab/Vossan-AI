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
import {
  HudCommandDock,
  HudTelemetryReadout,
  HudViewport,
  useResolvedAppearance,
} from './HudCommandDeck';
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
  const resolvedAppearance = useResolvedAppearance();
  const [dockHeight, setDockHeight] = useState(84);
  const handleDockHeight = useCallback((height: number) => setDockHeight(height), []);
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
    <div
        className="relative h-[100dvh] overflow-hidden flex flex-col bg-[var(--surface-canvas)] text-[var(--ink-primary)]"
        style={{ '--hud-dock-h': `${dockHeight}px` } as React.CSSProperties}
      >
      {/* Ambient Technical Backdrop (suppressed on serene Breathing module) */}
      {!isBreathingRoute && <AmbientCommandBackdrop />}

      {/* HUD Header — compact system identity, telemetry readout, operator controls */}
      <header
        aria-label="System header"
        className="relative z-20 shrink-0 pt-safe h-[38px] pl-safe pr-safe flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]/94 backdrop-blur-md"
      >
        <div className="flex min-w-0 items-center gap-2 pl-4 sm:pl-6 lg:pl-8 2xl:pl-10">
          <Link to="/" className="flex items-center gap-2 whitespace-nowrap shrink-0 group" aria-label={`${APP_CONFIG.name} home`}>
            <MeridianMark className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:scale-105" />
            <span className="leading-none flex flex-col">
              <span className="font-display text-[12px] font-bold tracking-[0.14em] uppercase text-[var(--ink-primary)]">
                {APP_CONFIG.name}
              </span>
            </span>
          </Link>

          <span className="hidden md:block h-4 w-[1px] shrink-0 bg-[var(--border-strong)] opacity-45" aria-hidden="true" />

          <span
            className="hidden md:flex min-w-0 items-center gap-1.5 font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--ink-muted)]"
            aria-label="Active module"
          >
            <span className="truncate text-[var(--ink-secondary)]">{routeLabel}</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 pr-4 sm:pr-6 lg:pr-8 2xl:pr-10">
          <HudTelemetryReadout
            online={isOnline}
            theme={resolvedAppearance}
            soundEnabled={soundEnabled}
          />

          {(isInstallableNative || isInstallableIOS) && (
            <div className="hidden lg:flex shrink-0 items-center gap-2">
              {isInstallableNative && (
                <Button variant="secondary" size="sm" className="min-h-[30px] !py-1" onClick={() => void promptInstall()}>
                  <Download className="h-3.5 w-3.5" />
                  Install App
                </Button>
              )}
              {isInstallableIOS && (
                <Button variant="secondary" size="sm" className="min-h-[30px] !py-1" onClick={openGuide}>
                  <Download className="h-3.5 w-3.5" />
                  Install on iOS
                </Button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Mute interface sound effects' : 'Enable interface sound effects'}
            className={`flex h-[30px] min-w-[30px] items-center justify-center gap-1.5 truncate px-2 font-mono text-[10px] tracking-[0.08em] uppercase transition-colors cursor-pointer chamfer-xs border ${
              soundEnabled
                ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span className="hidden xl:inline">{soundEnabled ? 'SFX ON' : 'SFX OFF'}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-[30px] min-w-[30px] items-center justify-center chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {currentTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <Link
            to="/coach"
            className="hidden sm:inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-[11px] font-semibold text-[var(--accent-ink)] transition-colors chamfer-sm bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)]"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Ask Coach
          </Link>
        </div>
      </header>

      {/* Central Content Viewport — framed HUD display plate */}
      <div
        className="relative z-10 flex min-h-0 w-full flex-1 flex-col px-4 pt-1.5 sm:px-6 lg:px-8 lg:pt-2 2xl:px-10"
        style={{ paddingBottom: `calc(${dockHeight}px + 8px)` }}
      >
        <HudViewport sectionLabel={routeLabel} reducedMotion={reducedMotion}>
          <main className="flex-1 px-4 pb-6 pt-3 sm:px-6 sm:pb-8 sm:pt-4 lg:px-8 lg:pt-5">
            <motion.div
              key={location.pathname}
              variants={reducedMotion ? undefined : PAGE_TRANSITION_VARIANTS}
              initial={reducedMotion ? undefined : 'initial'}
              animate={reducedMotion ? undefined : 'animate'}
            >
              <Outlet />
            </motion.div>
            <LegalFooter className="mt-8" />
          </main>
        </HudViewport>
      </div>

      {/* Bottom Section Navigation Dock — every module, one key */}
      <HudCommandDock
        clusters={visibleNavGroups}
        pathname={location.pathname}
        reducedMotion={reducedMotion}
        onHeightChange={handleDockHeight}
        operatorSlot={
          <Link
            to="/achievements"
            data-testid="sidebar-xp-card"
            aria-label={`Operator rank clearance: ${levelInfo.title}, level ${levelInfo.level}`}
            title={levelInfo.title}
            className="flex items-center gap-2.5 min-w-0 hud-interactive chamfer-xs px-2 py-1.5 border border-[var(--border-subtle)] transition-colors"
          >
            <OrbitalSignalSigil
              size={32}
              tier={liveSigil.tier}
              subTier={liveSigil.subTier}
              progressPercent={levelInfo.progressPercent}
              ascensionTriggerId={ascensionTriggerId}
              showPips={false}
            />
            <span className="flex flex-col min-w-0 gap-1">
              <span className="leading-tight">
                <span className="block text-[11px] font-semibold text-[var(--ink-primary)] truncate max-w-[126px]">
                  {levelInfo.title}
                </span>
                <span className="block font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)] whitespace-nowrap">
                  LV {levelInfo.level} · {xpSummary.displayedXp} XP
                  {xpSummary.pendingXp > 0 ? ` · +${xpSummary.pendingXp}` : ''}
                </span>
              </span>
              <DualXpGauge
                committedPercent={levelInfo.progressPercent}
                pendingPercent={xpSummary.pendingBarPercent}
                segments={9}
                height={4}
                label={`Level ${levelInfo.level} progress: ${xpSummary.committedXp} permanent XP, ${xpSummary.pendingXp} pending XP`}
              />
            </span>
          </Link>
        }
      />

      {/* Service Worker Update Ready Banner (intentional user-applied update) */}
      {updateState.needRefresh && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-update-banner"
          style={{ bottom: `calc(${dockHeight}px + 0.75rem)` }}
          className="fixed left-4 right-4 sm:right-auto sm:max-w-md z-40 flex flex-wrap items-center justify-between gap-3 chamfer-sm border border-[var(--accent-primary)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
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
          aria-live="polite"
          data-testid="pwa-offline-banner"
          style={{
            bottom: `calc(${dockHeight}px + ${updateState.needRefresh ? '5.5rem' : '0.75rem'})`,
          }}
          className="fixed left-4 right-4 sm:right-auto sm:max-w-md z-40 flex items-center gap-2 chamfer-sm border border-[var(--state-warning)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
        >
          <WifiOff className="w-4 h-4 text-[var(--state-warning)] shrink-0" />
          <span>Offline mode: local workspace data works normally; cloud sync, billing, and AI require a connection.</span>
        </div>
      )}

      {/* Animated Toast Notifications */}
      <div
        aria-live={toasts.some((t) => t.tone === 'error') ? 'assertive' : 'polite'}
        role={toasts.some((t) => t.tone === 'error') ? 'alert' : 'status'}
        style={{ bottom: `calc(${dockHeight}px + 0.75rem)` }}
        className="fixed right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-auto pointer-events-none"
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
  );
};
