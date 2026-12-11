import { motion } from 'motion/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  PanelLeft,
  Award,
  Bell,
  Check,
  Database,
  Download,
  FileText,
  Globe,
  Lock,
  Mail,
  Moon,
  Palette,
  RefreshCw,
  Shield,
  Sliders,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { OFFICIAL_CONTACT_EMAIL } from '../../domain/legalConsent';
import { revokeDisclosureConsent } from '../../domain/permissions';
import { ACHIEVEMENT_CATALOG, getUnlockedPalettes } from '../../domain/gamification';
import { getBrowserPermissionExplainer } from '../../domain/permissions';
import type { AccentPalette, ThemeMode } from '../../domain/types';
import {
  buildExportPayload,
  resolveImportSnapshot,
  validateAndPreviewImport,
  type ImportPreviewSummary,
} from '../../application/dataPortability';
import { COMMON_TIMEZONES, getDefaultTimezone, toDateKey } from '../../domain/dates';
import {
  BACKUP_REMINDER_INTERVAL_DAYS,
  evaluateBackupReminderState,
  formatLastBackupLabel,
  getBackupSafetyWarning,
  readBackupSafetyEnvironment,
  readLastBackupAt,
  recordBackupTimestamp,
} from '../../domain/backupSafety';
import { useApp } from '../context/AppContext';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { usePremium } from '../context/PremiumContext';
import { usePWAInstall, usePwaUpdate, useStoragePersistence } from '../hooks/usePlatformHooks';
import { PwaInstallGuideDialog } from '../components/PwaInstallExperience';
import { PermissionExplainerDialog, queryNativePermissionState } from '../components/JustInTimeConsent';
import { ConsentManagementSection } from '../components/ConsentManagementSection';
import { ProfilePremiumSection } from '../components/ProfilePremiumSection';
import {
  Button,
  Dialog,
  ErrorState,
  Input,
  SegmentedTabs,
  Select,
  SkeletonBlock,
} from '../design-system/primitives';
import { CommandHeader, DualXpGauge } from '../design-system/hud';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import { playInterfaceSound, useSoundSettings } from '../design-system/sound';
import { useHudIntensity } from '../design-system/useHudIntensity';
import { useHapticsSettings } from '../effects/haptics';
import { triggerMicroHaptic, MECHA_SPRING_SNAPPY } from '../design-system/interactionCraft';

const FOCUS_AREA_OPTIONS = [
  'Deep Focus',
  'Consistent Habits',
  'Movement & Strength',
  'Mindful Nutrition',
  'Communication',
  'Calm & Recovery',
  'Career & Craft',
  'Creative Projects',
];

const PALETTE_SWATCHES: Array<{ id: AccentPalette; label: string; color: string; unlockHint: string }> = [
  { id: 'pine', label: 'Aerospace Cobalt', color: '#2E8BFF', unlockHint: 'Default abyssal cobalt avionics palette' },
  { id: 'cobalt', label: 'Cryo Vector', color: '#2CE8FF', unlockHint: 'Unlock at Level 3 or 60m Focus' },
  { id: 'sage', label: 'Bio-Jade Signal', color: '#10E89A', unlockHint: 'Unlock at Level 5 or 10 Habits' },
  { id: 'slate', label: 'Titanium White', color: '#F0F6FF', unlockHint: 'Unlock at Level 7 or 1 Goal' },
];

/* -------------------------------------------------------------------------- */
/* Screen 26: User Profile — Asymmetric Pilot Dossier & Cloud Sync Console    */
/* -------------------------------------------------------------------------- */
export const ProfilePage: React.FC = () => {
  const { data, levelInfo, xpSummary, ascensionTriggerId, updateProfile, pushToast } = useApp();
  const [displayName, setDisplayName] = useState(data?.profile.displayName ?? '');
  const [bio, setBio] = useState(data?.profile.bio ?? '');
  const [focusAreas, setFocusAreas] = useState<string[]>(data?.profile.focusAreas ?? []);
  const [saving, setSaving] = useState(false);

  const profileUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'profile',
            title: 'Workspace',
            subtitle: 'Identity & Sync',
            groups: [
              {
                id: 'profile-workspace',
                title: 'Configuration',
                items: [
                  { id: 'ws-profile', kind: 'link' as const, label: 'Profile', icon: 'user' as const, to: '/profile', active: true },
                  { id: 'ws-settings', kind: 'link' as const, label: 'Settings', icon: 'settings' as const, to: '/settings' },
                  { id: 'ws-ai', kind: 'link' as const, label: 'AI Setup', icon: 'sliders' as const, to: '/ai-setup' },
                  { id: 'ws-data', kind: 'link' as const, label: 'Data Backup', icon: 'database' as const, to: '/data' },
                  { id: 'ws-privacy', kind: 'link' as const, label: 'Privacy', icon: 'shield' as const, to: '/privacy' },
                ],
              },
            ],
          }
        : null,
    [data],
  );
  useRegisterContextualUtility(profileUtilityConfig);

  if (!data) {
    return <SkeletonBlock className="h-64" />;
  }

  const liveSigil = mapLevelToSigilTier(levelInfo.level);
  const liveSpec = ORBITAL_SIGIL_SPECS[liveSigil.tier];

  const unlockedAchievements = ACHIEVEMENT_CATALOG.filter((a) =>
    data.userAchievements.some((u) => u.id === a.id),
  );
  const equippedBadge = unlockedAchievements.find((a) => a.id === data.profile.equippedBadgeId) ?? null;

  const toggleFocusArea = (area: string) => {
    playInterfaceSound('toggle');
    triggerMicroHaptic('tap');
    setFocusAreas((prev) => (prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim() || 'Explorer',
        bio: bio.trim(),
        focusAreas,
      });
      playInterfaceSound('complete');
      triggerMicroHaptic('confirm');
      emitMechaVfx({
        x: Math.round(window.innerWidth * 0.5),
        y: Math.round(window.innerHeight * 0.38),
        color: '#2CF6FF',
        xpLabel: undefined,
        sparkCount: 8,
      });
      pushToast({ title: 'Profile updated locally', tone: 'success' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <CommandHeader
        code="PRF-01"
        title="Profile"
        subtitle="Local identity, rank clearance & optional hosted sync"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Open Pilot Dossier (Focal Anchor + Unboxed Hairline Details) */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <section className={`sigil-tier-${liveSigil.tier} pt-3 border-t-2 border-t-[var(--endfield-accent)] space-y-4`}>
            <div className="flex items-center gap-3.5">
              <OrbitalSignalSigil
                size={52}
                tier={liveSigil.tier}
                subTier={liveSigil.subTier}
                progressPercent={levelInfo.progressPercent}
                ascensionTriggerId={ascensionTriggerId}
              />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--sigil-primary)]">
                  LVL {String(levelInfo.level).padStart(2, '0')} · {levelInfo.title} · {liveSpec.code}
                </p>
                <h2 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)] truncate">
                  {data.profile.displayName}
                </h2>
                {equippedBadge && (
                  <p className="text-xs font-medium text-[var(--highlight-primary)] mt-0.5 inline-flex items-center gap-1 truncate">
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{equippedBadge.title}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">Experience</span>
                <span className="font-mono vossan-tabular text-[var(--ink-primary)] font-semibold">
                  {xpSummary.displayedXp} XP
                  {xpSummary.pendingXp > 0 && (
                    <span className="text-[var(--highlight-primary)] ml-1">(+{xpSummary.pendingXp})</span>
                  )}
                </span>
              </div>
              <DualXpGauge
                committedPercent={levelInfo.progressPercent}
                pendingPercent={xpSummary.pendingBarPercent}
                segments={18}
                height={6}
                committedColor="var(--sigil-primary)"
                pendingColor="var(--highlight-primary)"
                label={`Profile XP progression: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
              />
              <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] vossan-tabular pt-0.5">
                <span>
                  {xpSummary.committedXp} perm. XP · {data.profile.streakShields}{' '}
                  {data.profile.streakShields === 1 ? 'shield' : 'shields'}
                </span>
                <span>
                  {unlockedAchievements.length}/{ACHIEVEMENT_CATALOG.length} badges
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--endfield-hairline)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  Equipped Badge
                </span>
                <Link
                  to="/achievements"
                  className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline"
                >
                  Gallery →
                </Link>
              </div>
              {unlockedAchievements.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">
                  Unlock badges via habits, focus sessions, or goals.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {unlockedAchievements.slice(0, 6).map((ach) => {
                    const selected = data.profile.equippedBadgeId === ach.id;
                    return (
                      <button
                        key={ach.id}
                        type="button"
                        onClick={() => {
                          playInterfaceSound('toggle');
                          triggerMicroHaptic('detent');
                          void updateProfile({ equippedBadgeId: selected ? null : ach.id });
                        }}
                        className={`mecha-detent-node inline-flex items-center gap-1 px-2.5 py-1 text-[11px] chamfer-xs border transition-colors cursor-pointer ${
                          selected
                            ? 'border-[var(--endfield-accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                            : 'border-[var(--endfield-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span className="truncate max-w-[140px]">{ach.title}</span>
                        {selected && <Check className="h-3 w-3 shrink-0 text-[var(--endfield-accent)]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Unboxed Editable Profile Details */}
          <section className="pt-3.5 border-t border-[var(--endfield-hairline)] space-y-2.5">
            <h3 className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Profile Details
            </h3>
            <form onSubmit={handleSave} className="space-y-2.5">
              <div className="grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                <Input
                  label="Display Name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How should Vossan AI address you?"
                  maxLength={60}
                />
                <Input
                  label="Bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="What are you building this season?"
                  maxLength={240}
                />
              </div>
              <div className="space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]">
                  Focus Pillars
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {FOCUS_AREA_OPTIONS.map((area) => {
                    const active = focusAreas.includes(area);
                    return (
                      <button
                        key={area}
                        type="button"
                        onClick={() => toggleFocusArea(area)}
                        aria-pressed={active}
                        className={`mecha-detent-node px-2.5 py-1 chamfer-xs text-xs font-medium border transition-colors cursor-pointer min-h-[30px] ${
                          active
                            ? 'border-[var(--endfield-accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                            : 'border-[var(--endfield-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3 inline mr-1" />}
                        {area}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="pt-1 flex justify-end">
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Profile'}
                </Button>
              </div>
            </form>
          </section>
        </div>

        {/* Right: Cloud Sync, Premium Mode, Devices & Account Lifecycle */}
        <div className="lg:col-span-7 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-6 flex flex-col gap-3">
          <ProfilePremiumSection />
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 27: Settings — Two-Pane Cockpit System Console (Zero Box Walls)     */
/* -------------------------------------------------------------------------- */
const SETTINGS_SECTIONS = [
  { id: 'appearance' as const, label: 'Appearance & AI', hint: 'Theme, sound, palettes & timezone', icon: Palette },
  { id: 'navigation' as const, label: 'Navigation', hint: 'HUD dock vs. classic sidebar', icon: PanelLeft },
  { id: 'reminders' as const, label: 'Reminders & App', hint: 'Quiet hours & offline updates', icon: Bell },
  { id: 'consent' as const, label: 'Consent & Legal', hint: 'Privacy permissions & policies', icon: Shield },
];

export const SettingsPage: React.FC = () => {
  const { data, levelInfo, xpSummary, setTheme, setAccent, updatePreferences, pushToast } = useApp();
  const { account } = usePremium();
  const location = useLocation();
  const { soundEnabled, toggleSound } = useSoundSettings();
  const { hapticsEnabled, toggleHaptics } = useHapticsSettings();
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);
  const {
    isInstalled,
    isIOS,
    offer,
    platform,
    browser,
    guideOpen,
    promptInstall,
    openGuide,
    closeGuide,
  } = usePWAInstall();
  const { updateState, applyUpdate, checkForUpdate } = usePwaUpdate();
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );
  const [notifExplainerOpen, setNotifExplainerOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useSyncedQueryParam<
    'appearance' | 'navigation' | 'reminders' | 'consent'
  >('section', ['appearance', 'navigation', 'reminders', 'consent'], 'appearance');
  const navigationMode: 'hud' | 'legacy' = data?.preferences.navigationMode ?? 'hud';

  // Preserve deep-links to /settings#privacy-consent
  useEffect(() => {
    if (location.hash === '#privacy-consent' && settingsSection !== 'consent') {
      setSettingsSection('consent');
    }
  }, [location.hash, settingsSection, setSettingsSection]);

  const settingsUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'settings',
            title: 'Settings',
            subtitle: 'Workspace preferences',
            groups: [
              {
                id: 'settings-sections',
                title: 'Sections',
                items: [
                  {
                    id: 'sec-appearance',
                    kind: 'action' as const,
                    label: 'Appearance',
                    icon: 'palette' as const,
                    active: settingsSection === 'appearance',
                    onSelect: () => setSettingsSection('appearance'),
                  },
                  {
                    id: 'sec-navigation',
                    kind: 'action' as const,
                    label: 'Navigation',
                    icon: 'compass' as const,
                    active: settingsSection === 'navigation',
                    onSelect: () => setSettingsSection('navigation'),
                  },
                  {
                    id: 'sec-reminders',
                    kind: 'action' as const,
                    label: 'Reminders & App',
                    icon: 'bell' as const,
                    active: settingsSection === 'reminders',
                    onSelect: () => setSettingsSection('reminders'),
                  },
                  {
                    id: 'sec-consent',
                    kind: 'action' as const,
                    label: 'Consent & Legal',
                    icon: 'shield' as const,
                    active: settingsSection === 'consent',
                    onSelect: () => setSettingsSection('consent'),
                  },
                ],
              },
              {
                id: 'settings-related',
                title: 'Workspace',
                items: [
                  { id: 'set-ai-setup', kind: 'link' as const, label: 'AI Setup', icon: 'sliders' as const, to: '/ai-setup' },
                  { id: 'set-data', kind: 'link' as const, label: 'Data Backup', icon: 'database' as const, to: '/data' },
                  { id: 'set-privacy', kind: 'link' as const, label: 'Privacy', icon: 'shield' as const, to: '/privacy' },
                ],
              },
            ],
          }
        : null,
    [data, settingsSection, setSettingsSection],
  );
  useRegisterContextualUtility(settingsUtilityConfig);

  if (!data) return <SkeletonBlock className="h-64" />;

  const notif = data.preferences.notifications;
  const detectedTz = getDefaultTimezone();
  const currentTz = data.preferences.timeZone || detectedTz;
  const knownTzMap = new Map<string, string>(COMMON_TIMEZONES.map((tz) => [tz.id, tz.label]));
  const timezoneOptions = Array.from(
    new Set<string>([detectedTz, currentTz, ...COMMON_TIMEZONES.map((tz) => tz.id)]),
  ).map((tz) => ({
    value: tz,
    label: tz === detectedTz ? `${knownTzMap.get(tz) ?? tz} (Device local)` : (knownTzMap.get(tz) ?? tz),
  }));

  const executeNotificationRequest = async () => {
    if (typeof Notification === 'undefined') {
      pushToast({ title: 'Notifications are not supported in this browser', tone: 'info' });
      return;
    }
    const result = await Notification.requestPermission();
    setNotifStatus(result);
    if (result === 'granted') {
      await updatePreferences({ notifications: { ...notif, enabled: true } });
      pushToast(
        { title: 'Local browser reminders enabled', tone: 'success', quietHoursSensitive: true },
        { ageBand: account?.ageBand },
      );
    } else {
      pushToast({
        title: 'Notification permission was not granted',
        description: getBrowserPermissionExplainer('notifications').deniedFallback,
        tone: 'info',
      });
    }
  };

  const requestNotificationPermission = async () => {
    const state = await queryNativePermissionState('notifications');
    setNotifStatus(state);
    if (state === 'unsupported') {
      pushToast({ title: 'Notifications are not supported in this browser', tone: 'info' });
      return;
    }
    if (state === 'granted') {
      await updatePreferences({ notifications: { ...notif, enabled: true } });
      pushToast(
        { title: 'Local browser reminders enabled', tone: 'success', quietHoursSensitive: true },
        { ageBand: account?.ageBand },
      );
      return;
    }
    if (state === 'denied') {
      pushToast({
        title: 'Notifications are blocked in browser settings',
        description: getBrowserPermissionExplainer('notifications').deniedFallback,
        tone: 'info',
      });
      return;
    }
    setNotifExplainerOpen(true);
  };

  const toggleNotifField = async (key: 'habits' | 'tasks' | 'focus' | 'reflections' | 'weeklyReviews' | 'challenges') => {
    playInterfaceSound('toggle');
    triggerMicroHaptic('tap');
    await updatePreferences({
      notifications: {
        ...notif,
        [key]: !notif[key],
      },
    });
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    toggleSound();
    triggerMicroHaptic('detent');
    if (next) {
      playInterfaceSound('confirm');
    }
    pushToast({
      title: next ? 'Interface sound effects enabled' : 'Interface sound effects muted',
      description: next ? 'Subtle synthesized audio cues active.' : 'Workspace audio cues silenced.',
      tone: 'info',
    });
  };

  const handleToggleHaptics = () => {
    const next = !hapticsEnabled;
    toggleHaptics();
    pushToast({
      title: next ? 'Haptics enabled' : 'Haptics disabled',
      description: 'Touch-device vibration feedback preference updated.',
      tone: 'info',
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <CommandHeader
        code="SET-01"
        title="Settings"
        subtitle="System console for display, audio, navigation & privacy controls"
      />

      {/* Two-Pane Cockpit System Console */}
      <div className="grid grid-cols-1 lg:grid-cols-[216px_minmax(0,1fr)] gap-5 lg:gap-7 items-start">
        {/* Left Compact Rail (horizontal strip on mobile, vertical rail on desktop) */}
        <nav aria-label="Settings section" className="grid grid-cols-2 lg:flex lg:flex-col gap-1 pb-2.5 lg:pb-0 border-b lg:border-b-0 border-[var(--endfield-hairline)]">
          {SETTINGS_SECTIONS.map((sec, idx) => {
            const Icon = sec.icon;
            const active = settingsSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  playInterfaceSound('toggle');
                  triggerMicroHaptic('tap');
                  setSettingsSection(sec.id);
                }}
                className={`mecha-detent-node relative overflow-hidden shrink-0 lg:w-full text-left px-3 py-2.5 transition-colors cursor-pointer flex items-start gap-2.5 ${
                  active
                    ? 'bg-[var(--accent-soft)]/70 text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-panel)]/40'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="settings-section-rail"
                    transition={MECHA_SPRING_SNAPPY}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 top-0 bottom-0 w-[2.5px] bg-[var(--endfield-accent)] shadow-[0_0_10px_var(--endfield-accent)]"
                  />
                )}
                <Icon className={`relative z-10 w-4 h-4 shrink-0 mt-0.5 ${active ? 'text-[var(--endfield-accent)]' : 'text-[var(--ink-muted)]'}`} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-display text-xs font-semibold leading-tight">
                    <span className="font-mono text-[9.5px] text-[var(--ink-muted)]">0{idx + 1}</span>
                    <span className="truncate">{sec.label}</span>
                  </span>
                  <span className="hidden lg:block text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5 truncate">
                    {sec.hint}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Right Open Unboxed Preference Rows */}
        <motion.div
          key={settingsSection}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={MECHA_SPRING_SNAPPY}
          className="min-w-0 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-7"
        >
          {settingsSection === 'appearance' && (
            <div className="divide-y divide-[var(--endfield-hairline)]" id="settings-appearance">
              {/* Row 1: Color Mode */}
              <div className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Color Mode</h2>
                  <p className="text-xs text-[var(--ink-secondary)]">Switch between Obsidian Dark, Aerospace Ceramic Light, or system preference.</p>
                </div>
                <SegmentedTabs<ThemeMode>
                  ariaLabel="Theme mode"
                  active={data.preferences.theme}
                  onChange={(mode) => setTheme(mode)}
                  items={[
                    { id: 'light', label: 'Light' },
                    { id: 'dark', label: 'Dark' },
                    { id: 'system', label: 'System' },
                  ]}
                />
              </div>

              {/* Row 2: Sound, Haptics & HUD Intensity */}
              <div className="py-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
                <div className="flex items-center justify-between sm:flex-col sm:items-start gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                      {soundEnabled ? (
                        <Volume2 className="h-3.5 w-3.5 text-[var(--endfield-accent)]" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      )}
                      Interface Sound
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">Synthesized tactile cues</p>
                  </div>
                  <Button variant={soundEnabled ? 'primary' : 'secondary'} size="sm" onClick={handleToggleSound} aria-pressed={soundEnabled}>
                    {soundEnabled ? 'On' : 'Off'}
                  </Button>
                </div>

                <div className="flex items-center justify-between sm:flex-col sm:items-start gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--ink-primary)]">Touch Haptics</p>
                    <p className="text-[11px] text-[var(--ink-muted)]">Detent vibration feedback</p>
                  </div>
                  <Button variant={hapticsEnabled ? 'primary' : 'secondary'} size="sm" onClick={handleToggleHaptics} aria-pressed={hapticsEnabled}>
                    {hapticsEnabled ? 'On' : 'Off'}
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <div>
                    <p className="text-xs font-semibold text-[var(--ink-primary)]">HUD Intensity</p>
                    <p className="text-[11px] text-[var(--ink-muted)]">Flanking streams &amp; motion</p>
                  </div>
                  <SegmentedTabs
                    ariaLabel="HUD Intensity"
                    active={data.preferences.hudIntensity ?? 'standard'}
                    onChange={(intensity) => void updatePreferences({ hudIntensity: intensity })}
                    items={[
                      { id: 'minimal', label: 'Min' },
                      { id: 'standard', label: 'Std' },
                      { id: 'max', label: 'Max' },
                    ]}
                  />
                  {hudIntensity.cappedReason && (
                    <p className="text-[11px] text-[var(--ink-secondary)]">
                      Capped to {hudIntensity.level[0]?.toUpperCase()}{hudIntensity.level.slice(1)}: {hudIntensity.cappedReason}
                    </p>
                  )}
                </div>
              </div>

              {/* Row 3: Signal Palettes */}
              <div className="py-4 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Signal Palettes</h2>
                    <p className="text-xs text-[var(--ink-secondary)]">Unlock additional cockpit accent signals through levels and milestones.</p>
                  </div>
                  <Link to="/achievements" className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline shrink-0">
                    All Palettes →
                  </Link>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PALETTE_SWATCHES.map((swatch) => {
                    const unlocked = getUnlockedPalettes(data.userAchievements, levelInfo.level).includes(swatch.id);
                    const active = data.preferences.accent === swatch.id;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          playInterfaceSound('toggle');
                          triggerMicroHaptic('detent');
                          setAccent(swatch.id);
                        }}
                        title={`${swatch.label}${unlocked ? '' : ` · ${swatch.unlockHint}`}`}
                        className={`mecha-detent-node flex items-center gap-2 px-2.5 py-2 border-b-2 text-left transition-colors ${
                          active
                            ? 'border-b-[var(--endfield-accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                            : 'border-b-[var(--endfield-hairline)] bg-transparent text-[var(--ink-secondary)]'
                        } ${unlocked ? 'cursor-pointer hover:bg-[var(--surface-panel)]/45' : 'opacity-45 cursor-not-allowed'}`}
                      >
                        <span className="h-3.5 w-3.5 border border-black/20 dark:border-white/20 shrink-0" style={{ backgroundColor: swatch.color }} />
                        <div className="min-w-0">
                          <span className="block truncate text-xs font-medium">{swatch.label}</span>
                          <span className="block truncate font-mono text-[9px] text-[var(--ink-muted)]">
                            {unlocked ? (active ? 'Active' : 'Unlocked') : swatch.unlockHint}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 4: AI Provider & Coaching Voice */}
              <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" id="settings-ai">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-[var(--endfield-accent)] shrink-0" />
                    <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">AI Provider &amp; Coaching Voice</h2>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Configure your BYOK provider in{' '}
                    <Link to="/ai-setup" className="text-[var(--endfield-accent)] hover:underline font-medium">
                      AI Setup
                    </Link>{' '}
                    and pick how AI Coach responds.
                  </p>
                </div>
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 shrink-0">
                  <SegmentedTabs
                    ariaLabel="Coaching voice"
                    active={data.preferences.coachingTone}
                    onChange={(tone) => updatePreferences({ coachingTone: tone })}
                    items={[
                      { id: 'direct', label: 'Direct' },
                      { id: 'warm', label: 'Warm' },
                      { id: 'analytical', label: 'Analytical' },
                    ]}
                  />
                  <Link to="/ai-setup">
                    <Button variant="secondary" size="sm">AI Setup</Button>
                  </Link>
                </div>
              </div>

              {/* Row 5: Session Day & Timezone */}
              <div className="pt-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3" id="settings-timezone">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[var(--endfield-accent)] shrink-0" />
                    <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Session Day &amp; Timezone</h2>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Active day <span className="font-mono text-[var(--ink-primary)]">{xpSummary.activeDayId}</span> · Detected local{' '}
                    <span className="font-mono text-[var(--ink-primary)]">{detectedTz}</span> · Daily XP settlement at 00:00.
                  </p>
                </div>
                <div className="sm:w-64 shrink-0">
                  <Select
                    label="Timezone"
                    value={currentTz}
                    onChange={async (e) => {
                      const nextTz = e.target.value;
                      await updatePreferences({ timeZone: nextTz });
                      pushToast({
                        title: 'Session timezone updated',
                        description: `Day boundaries now follow ${nextTz}.`,
                        tone: 'success',
                      });
                    }}
                    options={timezoneOptions}
                  />
                </div>
              </div>
            </div>
          )}

          {settingsSection === 'navigation' && (
            <div className="space-y-5" id="settings-navigation">
              <div className="pb-4 border-b border-[var(--endfield-hairline)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Navigation Interface</h2>
                  <p className="text-xs text-[var(--ink-secondary)]">Choose between the floating bottom HUD dock or a persistent left sidebar.</p>
                </div>
                <SegmentedTabs<'hud' | 'legacy'>
                  ariaLabel="Navigation mode"
                  active={navigationMode}
                  onChange={(mode) => {
                    playInterfaceSound('toggle');
                    void updatePreferences({ navigationMode: mode });
                  }}
                  items={[
                    { id: 'hud', label: 'HUD Dock' },
                    { id: 'legacy', label: 'Legacy Sidebar' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:divide-x md:divide-[var(--endfield-hairline)]">
                {(
                  [
                    {
                      id: 'hud' as const,
                      title: 'Floating HUD Command Dock',
                      tag: 'Default · Max Canvas',
                      description: 'Centered cockpit frame with flanking telemetry gutters and a floating bottom command dock.',
                    },
                    {
                      id: 'legacy' as const,
                      title: 'Classic Left Sidebar',
                      tag: 'Traditional · Always Visible',
                      description: 'Persistent vertical sidebar with labeled route links and top utility bar.',
                    },
                  ]
                ).map((opt, idx) => {
                  const active = navigationMode === opt.id;
                  return (
                    <div key={opt.id} className={`flex flex-col justify-between gap-3 ${idx === 1 ? 'md:pl-6' : ''}`}>
                      <div className="space-y-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <div>
                            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--endfield-accent)]">{opt.tag}</p>
                            <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)] mt-0.5">{opt.title}</h3>
                          </div>
                          {active && (
                            <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--signal-emerald)] font-semibold">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="border-y border-[var(--endfield-hairline)] py-2.5">
                          <svg viewBox="0 0 280 96" className="w-full h-24" aria-hidden="true">
                            <rect x="2" y="2" width="276" height="92" rx="3" fill="none" stroke="var(--border-strong)" strokeWidth="1" />
                            {opt.id === 'hud' ? (
                              <>
                                <rect x="8" y="24" width="12" height="44" rx="1.5" fill="var(--accent-soft)" stroke="var(--accent-primary)" strokeWidth="1" />
                                <rect x="28" y="10" width="242" height="60" rx="2" fill="var(--surface-subtle)" stroke="var(--border-subtle)" strokeWidth="1" />
                                <rect x="36" y="18" width="70" height="18" rx="1" fill="var(--surface-elevated)" stroke="var(--border-subtle)" strokeWidth="0.75" />
                                <rect x="112" y="18" width="70" height="18" rx="1" fill="var(--surface-elevated)" stroke="var(--border-subtle)" strokeWidth="0.75" />
                                <rect x="188" y="18" width="74" height="18" rx="1" fill="var(--surface-elevated)" stroke="var(--border-subtle)" strokeWidth="0.75" />
                                <rect x="36" y="42" width="146" height="22" rx="1" fill="var(--surface-elevated)" stroke="var(--border-subtle)" strokeWidth="0.75" />
                                <rect x="188" y="42" width="74" height="22" rx="1" fill="var(--surface-elevated)" stroke="var(--border-subtle)" strokeWidth="0.75" />
                                <rect x="64" y="76" width="152" height="12" rx="2" fill="var(--accent-soft)" stroke="var(--accent-primary)" strokeWidth="1.2" />
                                <rect x="118" y="79" width="44" height="6" rx="1" fill="var(--accent-primary)" fillOpacity="0.6" />
                              </>
                            ) : (
                              <>
                                <rect x="8" y="8" width="52" height="80" rx="1.5" fill="var(--accent-soft)" stroke="var(--accent-primary)" strokeWidth="1.2" />
                                <rect x="14" y="16" width="36" height="5" rx="1" fill="var(--accent-primary)" fillOpacity="0.65" />
                                <rect x="14" y="27" width="30" height="4" rx="1" fill="var(--border-strong)" />
                                <rect x="14" y="36" width="38" height="4" rx="1" fill="var(--border-strong)" />
                                <rect x="14" y="45" width="26" height="4" rx="1" fill="var(--border-strong)" />
                                <rect x="14" y="54" width="34" height="4" rx="1" fill="var(--border-strong)" />
                                <rect x="66" y="8" width="206" height="80" rx="2" fill="var(--surface-subtle)" stroke="var(--border-subtle)" strokeWidth="1" />
                                <rect x="74" y="16" width="90" height="22" rx="1" fill="var(--surface-elevated)" stroke="var(--border-subtle)" strokeWidth="0.75" />
                                <rect x="170" y="16" width="94" height="22" rx="1" fill="var(--surface-elevated)" stroke="var(--border-subtle)" strokeWidth="0.75" />
                                <rect x="74" y="44" width="190" height="36" rx="1" fill="var(--surface-elevated)" stroke="var(--border-subtle)" strokeWidth="0.75" />
                              </>
                            )}
                          </svg>
                        </div>
                        <p className="text-xs text-[var(--ink-secondary)] leading-snug">{opt.description}</p>
                      </div>
                      <div className="pt-1">
                        <Button
                          size="sm"
                          variant={active ? 'secondary' : 'primary'}
                          disabled={active}
                          onClick={() => {
                            playInterfaceSound('toggle');
                            void updatePreferences({ navigationMode: opt.id });
                          }}
                        >
                          {active ? 'Currently Active' : `Switch to ${opt.id === 'hud' ? 'HUD Dock' : 'Legacy Sidebar'}`}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {settingsSection === 'reminders' && (
            <div className="divide-y divide-[var(--endfield-hairline)]" id="settings-reminders">
              {/* Local Browser Reminders */}
              <div className="pb-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Local Reminders &amp; Quiet Hours</h2>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      Permission: <span className="font-mono text-[var(--ink-primary)]">{notifStatus}</span> · Active while app is open (iOS 16.4+ requires Home Screen).
                    </p>
                  </div>
                  {notifStatus !== 'granted' && notifStatus !== 'unsupported' && (
                    <Button variant="secondary" size="sm" onClick={requestNotificationPermission}>
                      Enable Reminders
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1">
                  {(
                    [
                      ['habits', 'Habits'],
                      ['tasks', 'Tasks'],
                      ['focus', 'Focus'],
                      ['reflections', 'Reflections'],
                      ['weeklyReviews', 'Weekly'],
                      ['challenges', 'Challenges'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center justify-between gap-2 py-2 border-b border-[var(--endfield-hairline)]/60 cursor-pointer"
                    >
                      <span className="text-xs text-[var(--ink-primary)]">{label}</span>
                      <input
                        type="checkbox"
                        checked={notif[key]}
                        onChange={() => toggleNotifField(key)}
                        className="w-3.5 h-3.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
                      />
                    </label>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <div className="flex items-center gap-2">
                    <Moon className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                    <label htmlFor="quiet-start" className="text-xs font-medium text-[var(--ink-secondary)]">
                      Quiet Start
                    </label>
                    <input
                      id="quiet-start"
                      type="time"
                      value={notif.quietHoursStart}
                      onChange={(e) =>
                        updatePreferences({ notifications: { ...notif, quietHoursStart: e.target.value } })
                      }
                      className="chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1 text-xs font-mono text-[var(--ink-primary)]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Sun className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                    <label htmlFor="quiet-end" className="text-xs font-medium text-[var(--ink-secondary)]">
                      Quiet End
                    </label>
                    <input
                      id="quiet-end"
                      type="time"
                      value={notif.quietHoursEnd}
                      onChange={(e) =>
                        updatePreferences({ notifications: { ...notif, quietHoursEnd: e.target.value } })
                      }
                      className="chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1 text-xs font-mono text-[var(--ink-primary)]"
                    />
                  </div>
                  {(account?.ageBand === '13_15' || account?.ageBand === '16_17') && (
                    <p data-testid="teen-quiet-hours-note" className="w-full text-[11px] text-[var(--ink-secondary)]">
                      Teen accounts never receive local reminders during quiet hours ({notif.quietHoursStart} – {notif.quietHoursEnd}).
                    </p>
                  )}
                </div>
              </div>

              {/* App & Offline Updates */}
              <div className="pt-4 space-y-3" id="settings-updates">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-[var(--endfield-accent)] shrink-0" />
                    <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">App &amp; Offline Updates</h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isInstalled && offer.kind === 'native_prompt' && (
                      <Button variant="primary" size="sm" onClick={() => void promptInstall()}>
                        <Download className="w-3.5 h-3.5" />
                        Install
                      </Button>
                    )}
                    {!isInstalled && isIOS && (
                      <Button variant="secondary" size="sm" onClick={openGuide}>
                        <Download className="w-3.5 h-3.5" />
                        iOS Guide
                      </Button>
                    )}
                    {updateState.needRefresh ? (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={updateState.applyingUpdate}
                        onClick={() => void applyUpdate()}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        {updateState.applyingUpdate ? 'Updating...' : 'Apply Update'}
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={checkingUpdate || !updateState.swSupported}
                        onClick={async () => {
                          setCheckingUpdate(true);
                          try {
                            const found = await checkForUpdate();
                            pushToast({
                              title: found ? 'Update ready to apply' : 'Vossan AI is up to date',
                              description: found
                                ? 'Use Apply Update when you are ready to reload safely.'
                                : 'No newer application bundle was found.',
                              tone: found ? 'success' : 'info',
                            });
                          } finally {
                            setCheckingUpdate(false);
                          }
                        }}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        {checkingUpdate ? 'Checking...' : 'Check Updates'}
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  {[
                    { label: 'Install Mode', value: isInstalled ? 'Installed App' : 'Browser Tab' },
                    { label: 'Offline Cache', value: updateState.registered ? 'Ready' : updateState.swSupported ? 'Initializing' : 'Unavailable' },
                    { label: 'Primary Store', value: 'Local IndexedDB' },
                    { label: 'Quiet Window', value: `${notif.quietHoursStart} – ${notif.quietHoursEnd}` },
                  ].map((stat) => (
                    <div key={stat.label} className="border-l border-[var(--endfield-hairline)] pl-2.5">
                      <span className="block font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">{stat.label}</span>
                      <span className="font-mono text-xs font-medium text-[var(--ink-primary)] mt-0.5 block truncate">{stat.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {settingsSection === 'consent' && <ConsentManagementSection />}
        </motion.div>
      </div>

      <PwaInstallGuideDialog open={guideOpen} platform={platform} browser={browser} onClose={closeGuide} />

      <PermissionExplainerDialog
        open={notifExplainerOpen}
        kind="notifications"
        onCancel={() => setNotifExplainerOpen(false)}
        onConfirm={() => {
          setNotifExplainerOpen(false);
          void executeNotificationRequest();
        }}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 28: Data Management — Local Vault Control Deck (Zero Box Walls)     */
/* -------------------------------------------------------------------------- */
export const DataManagementPage: React.FC = () => {
  const { data, importSnapshot, clearAIHistory, resetAllData, pushToast } = useApp();
  const { info: storageInfo, requestPersistence } = useStoragePersistence();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [importPreview, setImportPreview] = useState<ImportPreviewSummary | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<Date | null>(() => readLastBackupAt());
  const [conflictStrategy, setConflictStrategy] = useState<
    'merge_keep_existing' | 'merge_prefer_imported' | 'replace_all'
  >('merge_keep_existing');
  const [confirmClearAI, setConfirmClearAI] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleExport = useCallback(() => {
    if (!data) return;
    const payload = buildExportPayload(data);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vossan-backup-${toDateKey()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    playInterfaceSound('complete');
    triggerMicroHaptic('confirm');
    emitMechaVfx({
      x: Math.round(window.innerWidth * 0.5),
      y: Math.round(window.innerHeight * 0.34),
      color: '#2CF6FF',
      xpLabel: undefined,
      sparkCount: 8,
    });
    pushToast({ title: 'JSON backup exported', description: 'Zero secrets included.', tone: 'success' });
    recordBackupTimestamp();
    setLastBackupAt(readLastBackupAt());
  }, [data, pushToast]);

  const dataUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'data-management',
            title: 'Data Tools',
            subtitle: 'Local-first storage',
            groups: [
              {
                id: 'data-actions',
                items: [
                  {
                    id: 'data-export',
                    kind: 'action' as const,
                    label: 'Export Backup',
                    icon: 'database' as const,
                    emphasis: 'primary' as const,
                    onSelect: handleExport,
                  },
                ],
              },
              {
                id: 'data-workspace',
                title: 'Workspace',
                items: [
                  { id: 'dt-settings', kind: 'link' as const, label: 'Settings', icon: 'settings' as const, to: '/settings' },
                  { id: 'dt-privacy', kind: 'link' as const, label: 'Privacy', icon: 'shield' as const, to: '/privacy' },
                  { id: 'dt-ai', kind: 'link' as const, label: 'AI Setup', icon: 'sliders' as const, to: '/ai-setup' },
                ],
              },
            ],
          }
        : null,
    [data, handleExport],
  );
  useRegisterContextualUtility(dataUtilityConfig);

  const backupReminder = useMemo(() => evaluateBackupReminderState(lastBackupAt), [lastBackupAt]);
  const backupSafetyWarning = useMemo(
    () => getBackupSafetyWarning(readBackupSafetyEnvironment()),
    [],
  );

  if (!data) return <SkeletonBlock className="h-64" />;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const preview = validateAndPreviewImport(text, data);
      setImportPreview(preview);
    } catch (err) {
      pushToast({
        title: 'Could not read backup file',
        description: err instanceof Error ? err.message : 'The selected file could not be read.',
        tone: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview?.valid || !importPreview.payload) return;
    setBusy(true);
    try {
      const resolved = resolveImportSnapshot(data, importPreview.payload, conflictStrategy);
      await importSnapshot(resolved);
      setImportPreview(null);
    } catch (err) {
      pushToast({
        title: 'Backup import failed',
        description:
          err instanceof Error
            ? err.message
            : 'The backup could not be applied. Your existing local data was left unchanged.',
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const inventory = [
    { label: 'Habits', count: data.habits.length },
    { label: 'Logs', count: data.habitLogs.length },
    { label: 'Goals', count: data.goals.length },
    { label: 'Tasks', count: data.tasks.length },
    { label: 'Workouts', count: data.workoutSessions.length },
    { label: 'Meals', count: data.meals.length },
    { label: 'Focus', count: data.focusSessions.length },
    { label: 'Reflections', count: data.reflections.length },
    { label: 'AI Threads', count: data.conversations.length },
    { label: 'XP Ledger', count: data.xpLedger?.length ?? 0 },
  ];

  const totalRecords = inventory.reduce((sum, item) => sum + item.count, 0);
  const persistenceLabel = storageInfo
    ? storageInfo.persisted === true
      ? 'Persistent'
      : storageInfo.persisted === false
        ? 'Best-effort'
        : 'Unknown'
    : 'Unknown';

  return (
    <div className="flex flex-col gap-5">
      <CommandHeader
        code="DAT-01"
        title="Data Management"
        subtitle="Local IndexedDB vault status, JSON portability & reset controls"
      />

      {/* Focal Center: Local Backup Safety Net & Primary Action */}
      <section className="pt-3.5 pb-4 border-t-2 border-t-[var(--endfield-accent)] border-b border-b-[var(--endfield-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--endfield-accent)]">
              Local Backup Safety Net
            </span>
            {backupReminder.reminderDue && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--highlight-primary)] border border-[var(--highlight-primary)]/45">
                <Bell className="w-3 h-3" />
                Backup due
              </span>
            )}
          </div>
          <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
            {totalRecords} local records · Last backup: {formatLastBackupLabel(lastBackupAt)}
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] leading-snug max-w-2xl">
            {backupReminder.reminderDue
              ? lastBackupAt === null
                ? `No JSON backup recorded yet. Export one now — a backup is recommended at least every ${BACKUP_REMINDER_INTERVAL_DAYS} days.`
                : `Last backup was ${backupReminder.daysSinceBackup} days ago. A backup is recommended at least every ${BACKUP_REMINDER_INTERVAL_DAYS} days.`
              : `Next backup reminder in ${backupReminder.daysUntilReminder} day${backupReminder.daysUntilReminder === 1 ? '' : 's'}.`}
            {backupSafetyWarning ? ` ${backupSafetyWarning}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button size="sm" onClick={handleExport}>
            <Download className="w-3.5 h-3.5" />
            Export Backup Now
          </Button>
          {storageInfo?.supported && storageInfo.persisted === false && (
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const granted = await requestPersistence();
                pushToast({
                  title: granted ? 'Persistent local storage granted' : 'Browser kept best-effort storage',
                  description: granted
                    ? 'Routine cache eviction is now disabled for Vossan on this browser.'
                    : 'Export a JSON backup periodically or use Premium Cloud Backup for guaranteed recovery.',
                  tone: granted ? 'success' : 'info',
                });
              }}
            >
              Request Persistent Storage
            </Button>
          )}
        </div>
      </section>

      {/* Unboxed Tabular Vault Telemetry Strip */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Local Storage Inventory
          </span>
          <span className="font-mono text-[10.5px] vossan-tabular text-[var(--ink-secondary)]">
            Persistence: <strong className="text-[var(--ink-primary)]">{persistenceLabel}</strong>
            {storageInfo?.usageBytes !== null && storageInfo?.usageBytes !== undefined && (
              <> · Used: <strong className="text-[var(--ink-primary)]">{(storageInfo.usageBytes / (1024 * 1024)).toFixed(2)} MB</strong></>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2 py-2 border-y border-[var(--endfield-hairline)]/80">
          {inventory.map((item) => (
            <div key={item.label} className="flex items-baseline gap-1.5">
              <span className="font-display text-base font-bold vossan-tabular text-[var(--ink-primary)]">{item.count}</span>
              <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">{item.label}</span>
            </div>
          ))}
        </div>

        {storageInfo?.evictionRiskNote && (
          <details className="vossan-disclosure">
            <summary>Storage Persistence Details</summary>
            <p className="text-[11px] text-[var(--ink-muted)] leading-snug mt-1.5">{storageInfo.evictionRiskNote}</p>
          </details>
        )}
      </section>

      {/* Open Hairline Horizontal Operations Ledger (Zero 3-Column Box Wall) */}
      <section className="divide-y divide-[var(--endfield-hairline)] border-t border-[var(--endfield-hairline)]">
        <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)] pt-0.5 shrink-0">01</span>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Export JSON Backup</h3>
              <p className="text-xs text-[var(--ink-secondary)]">Download all local workspace records as portable JSON. API keys and secrets are excluded.</p>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={handleExport} className="shrink-0">
            <Download className="w-3.5 h-3.5" />
            Download Backup (.json)
          </Button>
        </div>

        <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)] pt-0.5 shrink-0">02</span>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Import JSON Backup</h3>
              <p className="text-xs text-[var(--ink-secondary)]">Preview overlapping IDs and choose merge or full-replace before writing to IndexedDB.</p>
            </div>
          </div>
          <div className="shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" />
              Choose Backup File
            </Button>
          </div>
        </div>

        {/* Inline Import Preview when a file is chosen */}
        {importPreview && (
          <div className="py-4 pl-6 border-l-2 border-l-[var(--endfield-accent)] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Backup Import Preview</h4>
              <Button variant="ghost" size="sm" onClick={() => setImportPreview(null)}>Cancel</Button>
            </div>
            {!importPreview.valid ? (
              <ErrorState title="Invalid Backup File" message={importPreview.error ?? 'Could not parse backup.'} />
            ) : (
              <>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Backup v{importPreview.schemaVersion} · Exported{' '}
                  {importPreview.exportedAt ? new Date(importPreview.exportedAt).toLocaleString() : 'Unknown'} ·{' '}
                  <span className="font-mono text-[var(--ink-primary)]">{importPreview.duplicateIdsCount ?? 0}</span> overlapping IDs detected.
                </p>
                {importPreview.counts && (
                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono text-[var(--ink-primary)]">
                    <span>Habits: {importPreview.counts.habits}</span>
                    <span>Logs: {importPreview.counts.habitLogs}</span>
                    <span>Goals: {importPreview.counts.goals}</span>
                    <span>Tasks: {importPreview.counts.tasks}</span>
                    <span>Workouts: {importPreview.counts.workouts}</span>
                  </div>
                )}
                {importPreview.warnings && importPreview.warnings.length > 0 && (
                  <div role="status" className="pl-3 border-l-2 border-l-[var(--state-warning)] text-xs text-[var(--ink-secondary)] space-y-0.5">
                    <p className="font-semibold text-[var(--ink-primary)]">Integrity warnings</p>
                    {importPreview.warnings.map((warning) => (
                      <p key={warning}>{warning}</p>
                    ))}
                  </div>
                )}
                {conflictStrategy === 'replace_all' && (
                  <p role="alert" className="pl-3 border-l-2 border-l-[var(--state-danger)] text-xs text-[var(--ink-secondary)]">
                    Replace Entire Local Database clears all current local records before importing this backup.
                    The replace runs in one IndexedDB transaction; if it fails, your existing data is rolled back.
                  </p>
                )}
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]">
                    Conflict Resolution Strategy
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        ['merge_keep_existing', 'Merge (Keep Existing on Conflict)'],
                        ['merge_prefer_imported', 'Merge (Prefer Imported)'],
                        ['replace_all', 'Replace Entire Local Database'],
                      ] as const
                    ).map(([value, label]) => (
                      <label
                        key={value}
                        className={`flex items-center gap-2 py-2 px-2.5 border-b-2 text-xs cursor-pointer transition-colors ${
                          conflictStrategy === value
                            ? 'border-b-[var(--endfield-accent)] bg-[var(--accent-soft)]/50 font-medium text-[var(--ink-primary)]'
                            : 'border-b-[var(--endfield-hairline)] text-[var(--ink-secondary)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="import-strategy"
                          checked={conflictStrategy === value}
                          onChange={() => setConflictStrategy(value)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setImportPreview(null)}>Cancel</Button>
                  <Button size="sm" onClick={handleConfirmImport} disabled={busy}>
                    {busy ? 'Importing...' : 'Apply Import'}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="py-3.5 pl-3 border-l-2 border-l-[var(--state-danger)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="font-mono text-[11px] font-semibold text-[var(--state-danger)] pt-0.5 shrink-0">03</span>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5 text-[var(--state-danger)]" />
                Deletion Controls
              </h3>
              <p className="text-xs text-[var(--ink-secondary)]">Clear AI conversation history or permanently erase all local workspace data on this browser.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => setConfirmClearAI(true)}>Clear AI Chat</Button>
            <Button variant="danger" size="sm" onClick={() => setConfirmResetAll(true)}>Reset All Data</Button>
          </div>
        </div>
      </section>

      {/* Accessible Confirmation Dialogs */}
      <Dialog
        open={confirmClearAI}
        onClose={() => setConfirmClearAI(false)}
        title="Clear AI conversation history?"
        description="This deletes all saved AI Coach threads and messages from local storage. Your habits, goals, and planner entries stay intact."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmClearAI(false)}>Cancel</Button>
          <Button
            variant="danger"
            onClick={async () => {
              await clearAIHistory();
              setConfirmClearAI(false);
            }}
          >
            Clear AI History
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={confirmResetAll}
        onClose={() => setConfirmResetAll(false)}
        title="Reset all local Vossan AI data?"
        description="This permanently erases all local habits, logs, goals, workouts, meals, reflections, and progress from this browser."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmResetAll(false)}>Cancel</Button>
          <Button
            variant="danger"
            onClick={async () => {
              await resetAllData();
              setConfirmResetAll(false);
            }}
          >
            Yes, Reset Everything
          </Button>
        </div>
      </Dialog>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 29: About Vossan AI (re-exported from standalone PublicPages)       */
/* -------------------------------------------------------------------------- */
export { AboutPage } from './PublicPages';

/* -------------------------------------------------------------------------- */
/* Screen 30: Privacy — Privacy & Data-Flow Architecture Ledger               */
/* -------------------------------------------------------------------------- */
export const PrivacyPage: React.FC = () => {
  const { data, updatePreferences, pushToast, services } = useApp();
  const { localState, setAdConsentGranted } = usePremium();
  const publishedAdSlotCount = Object.keys(
    services.adAvailability.getConfig(localState.adConsentGranted).slots ?? {},
  ).length;
  const advertisingStatusLabel = !services.ads.enabled
    ? 'integration disabled in build'
    : publishedAdSlotCount === 0
      ? 'integration verified, no ad units published (no ads served)'
      : localState.adConsentGranted
        ? 'ad units published, consent granted'
        : 'ad units published, consent not granted';

  const aiDisclosureCount = Object.keys(data?.preferences.aiDisclosures ?? {}).length;

  const privacyUtilityConfig = useMemo(
    () => ({
      id: 'privacy',
      title: 'Privacy',
      subtitle: 'Controls & Policies',
      groups: [
        {
          id: 'priv-controls',
          title: 'Workspace',
          items: [
            { id: 'priv-settings', kind: 'link' as const, label: 'Consent Settings', icon: 'settings' as const, to: '/settings#privacy-consent' },
            { id: 'priv-data', kind: 'link' as const, label: 'Data Backup', icon: 'database' as const, to: '/data' },
            { id: 'priv-ai', kind: 'link' as const, label: 'AI Setup', icon: 'sliders' as const, to: '/ai-setup' },
            { id: 'priv-legal', kind: 'link' as const, label: 'Policy Center', icon: 'fileText' as const, to: '/legal' },
          ],
        },
      ],
    }),
    [],
  );
  useRegisterContextualUtility(privacyUtilityConfig);

  return (
    <div className="flex flex-col gap-5" data-testid="privacy-page">
      <CommandHeader
        code="PRV-01"
        title="Privacy & Data Flows"
        subtitle="Exact on-device storage, BYOK transmission paths & instant consent revocation"
      />

      {/* Top Unboxed 3-Signal Live Status Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3 border-y-2 border-t-[var(--endfield-accent)] border-b-[var(--endfield-hairline)]">
        <div className="space-y-0.5">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Primary Storage</span>
          <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">
            Local IndexedDB (<code className="font-mono text-xs">{APP_CONFIG.dbName}</code>)
          </p>
        </div>
        <div className="sm:border-l sm:border-[var(--endfield-hairline)] sm:pl-4 space-y-0.5">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Active AI Disclosures</span>
          <p className="font-display text-sm font-semibold vossan-tabular text-[var(--ink-primary)]">
            {aiDisclosureCount} saved {aiDisclosureCount === 1 ? 'approval' : 'approvals'}
          </p>
        </div>
        <div className="sm:border-l sm:border-[var(--endfield-hairline)] sm:pl-4 space-y-0.5">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Advertising State</span>
          <p className="text-xs font-medium text-[var(--ink-primary)] leading-snug">
            {advertisingStatusLabel} ({localState.adConsentState ?? (localState.adConsentGranted ? 'granted' : 'unknown')})
          </p>
        </div>
      </div>

      {/* Scannable Numbered Architecture Ledger (01-06) — Zero 3x2 Box Wall */}
      <ol className="divide-y divide-[var(--endfield-hairline)]">
        <li className="py-3 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-2 md:gap-6 items-baseline">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">01</span>
            <Database className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">Local-First Storage</h2>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[var(--ink-primary)] font-medium">
              All workspace data stays on-device in IndexedDB · Zero background sync.
            </p>
            <details className="vossan-disclosure">
              <summary>Details</summary>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed mt-1.5">
                Your workspace — habits, goals, tasks, reflections, workouts, meals, focus sessions, and local AI conversation history — lives on your device in IndexedDB (<code className="font-mono text-[11px] text-[var(--ink-primary)]">{APP_CONFIG.dbName}</code>). The Free Plan requires no account and performs zero background cloud sync.
              </p>
            </details>
          </div>
        </li>

        <li className="py-3 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-2 md:gap-6 items-baseline">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">02</span>
            <Sliders className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">AI Request Modes</h2>
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[var(--ink-primary)] font-medium">
                Direct BYOK or 24h encrypted proxy · Explicit approval before sending.
              </p>
              <Link to="/ai-setup" className="inline-block font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline shrink-0">
                Manage AI Setup →
              </Link>
            </div>
            <details className="vossan-disclosure">
              <summary>Details</summary>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed mt-1.5">
                <strong className="text-[var(--ink-primary)]">Direct BYOK:</strong> prompts, selected context, images, and your key go directly browser → provider. <strong className="text-[var(--ink-primary)]">Server proxy:</strong> temporary per-session AES-256-GCM storage, idempotency cache, HttpOnly <code className="font-mono text-[11px]">meridian_ai_sid</code> cookie, 24h expiry. Explicit disclosure approval is required before any request leaves your browser.
              </p>
            </details>
          </div>
        </li>

        <li className="py-3 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-2 md:gap-6 items-baseline">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">03</span>
            <Globe className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">External Services &amp; Media</h2>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[var(--ink-primary)] font-medium">
              Camera mirror stays on-device · No analytics SDK or live ad scripts.
            </p>
            <details className="vossan-disclosure">
              <summary>Details</summary>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed mt-1.5">
                Loading the web app uses standard hosting/asset requests (Cloudflare infrastructure, Turnstile where applicable, Google Fonts). External AI providers process requests under their own terms. Posture camera mirror stays strictly on-device; Food/Outfit photos transmit only when you click Analyze. No analytics SDK or live ad scripts load in this build.
              </p>
            </details>
          </div>
        </li>

        <li className="py-3 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-2 md:gap-6 items-baseline">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">04</span>
            <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">Optional Sync &amp; Portability</h2>
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-xs text-[var(--ink-primary)] font-medium">
                Selective opt-in cloud sync with client-side AES-256-GCM encryption.
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <Link to="/data"><Button variant="secondary" size="sm">Data Management</Button></Link>
                <Link to="/pricing"><Button variant="ghost" size="sm">Compare Plans</Button></Link>
              </div>
            </div>
            <details className="vossan-disclosure">
              <summary>Details</summary>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed mt-1.5">
                IndexedDB remains primary. Optional cloud sync is selective; reflections and AI chat history stay local by default and require separate opt-in plus client-side AES-256-GCM end-to-end encryption.
              </p>
            </details>
          </div>
        </li>

        <li className="py-3.5 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-2 md:gap-6 items-baseline">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">05</span>
            <Shield className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">Consent Withdrawal</h2>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Withdrawing AI consent immediately blocks future transmissions. Advertising is disabled globally in this build.
            </p>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                disabled={aiDisclosureCount === 0}
                onClick={async () => {
                  const current = data?.preferences.aiDisclosures ?? {};
                  let next = current;
                  for (const record of Object.values(current)) {
                    const identity =
                      record.providerKey === 'gemini:google'
                        ? ({ provider: 'gemini' } as const)
                        : ({
                            provider: 'custom',
                            customBaseUrl: `https://${record.providerKey.slice('custom:'.length)}`,
                          } as const);
                    next = revokeDisclosureConsent(next, identity, record.purpose);
                  }
                  if (Object.keys(next).length === Object.keys(current).length) {
                    pushToast({
                      title: 'No active AI consent records to withdraw',
                      description: 'All disclosure approvals are already withdrawn.',
                      tone: 'info',
                    });
                    return;
                  }
                  await updatePreferences({ aiDisclosures: next });
                  pushToast({
                    title: 'AI data-sharing consent withdrawn',
                    description: 'Every saved provider and purpose approval now requires explicit disclosure consent again.',
                    tone: 'info',
                  });
                }}
              >
                Withdraw all AI consent
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!localState.adConsentGranted}
                onClick={() => {
                  setAdConsentGranted(false);
                  pushToast({ title: 'Advertising consent withdrawn', tone: 'info' });
                }}
              >
                Withdraw ad consent
              </Button>
            </div>
          </div>
        </li>

        <li className="py-3.5 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-2 md:gap-6 items-baseline">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">06</span>
            <Shield className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">AI Provider Eligibility</h2>
          </div>
          <div className="space-y-2">
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed" data-testid="privacy-eligibility-status">
              Provider declarations are stored only for connected providers. No global eligibility declaration is collected.
            </p>
            <details className="vossan-disclosure">
              <summary>Provider eligibility policy</summary>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed pt-1.5">
                No global country or age declaration is required for the local workspace. Each third-party AI provider is evaluated independently when connected. Google Gemini enforces its own 18+ and regional terms; Vossan never collects DOB or infers jurisdiction from IP.
              </p>
            </details>
          </div>
        </li>
      </ol>

      {/* Open Footer Policy Directory */}
      <section className="pt-4 border-t border-[var(--endfield-hairline)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--endfield-accent)] shrink-0" />
            <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Public Policy Center &amp; Privacy Contact</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/legal"><Button variant="primary" size="sm">Policy Center</Button></Link>
            <Link to="/settings#privacy-consent"><Button variant="secondary" size="sm">Consent Settings</Button></Link>
            <a
              href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--endfield-accent)] hover:underline px-1"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span>{OFFICIAL_CONTACT_EMAIL}</span>
            </a>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[var(--ink-secondary)]">
          <Link to="/legal/privacy" className="hover:text-[var(--ink-primary)] hover:underline">Privacy Policy</Link>
          <Link to="/legal/terms" className="hover:text-[var(--ink-primary)] hover:underline">Terms of Service</Link>
          <Link to="/legal/cookies" className="hover:text-[var(--ink-primary)] hover:underline">Cookie Notice</Link>
          <Link to="/legal/advertising" className="hover:text-[var(--ink-primary)] hover:underline">Advertising</Link>
          <Link to="/legal/third-party-services" className="hover:text-[var(--ink-primary)] hover:underline">Third-Party Services</Link>
          <Link to="/legal/data-retention" className="hover:text-[var(--ink-primary)] hover:underline">Data Retention</Link>
          <Link to="/legal/health-data" className="hover:text-[var(--ink-primary)] hover:underline">Health Data</Link>
          <Link to="/legal/copyright" className="hover:text-[var(--ink-primary)] hover:underline">Copyright / DMCA</Link>
          <Link to="/legal/community-guidelines" className="hover:text-[var(--ink-primary)] hover:underline">Community Guidelines</Link>
        </div>
      </section>
    </div>
  );
};
