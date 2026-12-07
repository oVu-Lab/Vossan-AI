import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Calendar,
  CheckSquare,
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
  Palette,
  Repeat,
  Settings,
  Shield,
  Sliders,
  Target,
  Timer,
  Trophy,
  User,
  Users,
  Utensils,
  Wind,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { usePWAInstall } from '../hooks/usePlatformHooks';
import { Button } from '../design-system/primitives';
import { DualXpGauge } from '../design-system/hud';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier } from '../design-system/orbitalSigilSpec';
import { MOTION_TRANSITIONS, useReducedMotionSafe } from '../design-system/motion';
import { MeridianMark } from '../design-system/BrandMark';
import { APP_CONFIG } from '../../config/appConfig';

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

const PREMIUM_NAV_GROUP: NavGroup = {
  label: 'Premium',
  items: [
    { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { to: '/community', label: 'Community', icon: Users },
  ],
};

const MOBILE_BOTTOM_TABS = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/coach', label: 'Coach', icon: MessageSquare },
  { to: '/habits', label: 'Habits', icon: Repeat },
  { to: '/focus', label: 'Focus', icon: Timer },
];

/** Original left-side navigation interface, restored as a selectable mode. */
export const LegacyNavigation: React.FC = () => {
  const { levelInfo, xpSummary, ascensionTriggerId } = useApp();
  const { experience } = usePremium();
  const { isInstalled, isIOS, offer, promptInstall, openGuide } = usePWAInstall();
  const reducedMotion = useReducedMotionSafe();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const visibleNavGroups = experience.showPremiumFeatures ? [...NAV_GROUPS, PREMIUM_NAV_GROUP] : NAV_GROUPS;
  const liveSigil = mapLevelToSigilTier(levelInfo.level);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    mobileMenuRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        mobileMenuTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const navGroups = (
    <>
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
                            layoutId="legacy-nav-active-rail"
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
    </>
  );

  return (
    <>
      {/* Desktop Persistent Command Sidebar */}
      <aside
        data-testid="legacy-navigation"
        aria-label="Primary navigation"
        className="relative z-20 hidden lg:flex lg:flex-col lg:w-[256px] lg:shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface-elevated)]"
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
          {navGroups}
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

          {!isInstalled && offer.kind === 'native_prompt' && (
            <Button variant="secondary" size="sm" className="w-full" onClick={() => void promptInstall()}>
              <Download className="w-4 h-4" />
              Install App
            </Button>
          )}
          {!isInstalled && isIOS && (
            <Button variant="secondary" size="sm" className="w-full" onClick={openGuide}>
              <Download className="w-4 h-4" />
              Install on iOS
            </Button>
          )}
        </div>
      </aside>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        data-testid="legacy-mobile-navigation"
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--surface-elevated)] pb-safe pl-safe pr-safe"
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
                      <span aria-hidden="true" className="absolute top-0 inset-x-3 h-[2px] bg-[var(--accent-primary)]" />
                    )}
                    <Icon className="w-4 h-4 mb-1" />
                    <span>{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
          <button
            ref={mobileMenuTriggerRef}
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
            className="lg:hidden fixed inset-0 z-50 bg-black/65 flex justify-end"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <motion.div
              ref={mobileMenuRef}
              role="dialog"
              aria-modal="true"
              aria-label="All Vossan modules"
              tabIndex={-1}
              initial={reducedMotion ? undefined : { x: '100%' }}
              animate={reducedMotion ? undefined : { x: 0 }}
              exit={reducedMotion ? undefined : { x: '100%' }}
              transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.panel}
              className="w-full max-w-xs h-full bg-[var(--surface-elevated)] border-l border-[var(--border-strong)] flex flex-col pt-safe pb-safe"
            >
              <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
                <span className="font-display font-semibold text-sm tracking-[0.1em] uppercase">All Modules</span>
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
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
