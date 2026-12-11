import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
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
  RefreshCw,
  Shield,
  Sliders,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Users,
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
  SectionHeader,
  SegmentedTabs,
  Select,
  SkeletonBlock,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader, DualXpGauge } from '../design-system/hud';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import { playInterfaceSound, useSoundSettings } from '../design-system/sound';
import { useHudIntensity } from '../design-system/useHudIntensity';
import { useHapticsSettings } from '../effects/haptics';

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
  { id: 'cobalt', label: 'Indigo Vector', color: '#818CF8', unlockHint: 'Unlock at Level 3 or 60m Focus' },
  { id: 'sage', label: 'Bio-Jade Signal', color: '#10E89A', unlockHint: 'Unlock at Level 5 or 10 Habits' },
  { id: 'slate', label: 'Titanium White', color: '#F0F6FF', unlockHint: 'Unlock at Level 7 or 1 Goal' },
];

/* -------------------------------------------------------------------------- */
/* Screen 26: User Profile                                                    */
/* -------------------------------------------------------------------------- */
export const ProfilePage: React.FC = () => {
  const { data, levelInfo, xpSummary, ascensionTriggerId, services, updateProfile, pushToast } = useApp();
  const [displayName, setDisplayName] = useState(data?.profile.displayName ?? '');
  const [bio, setBio] = useState(data?.profile.bio ?? '');
  const [focusAreas, setFocusAreas] = useState<string[]>(data?.profile.focusAreas ?? []);
  const [saving, setSaving] = useState(false);

  const syncStatus = useMemo(() => services.sync.getStatus(), [services]);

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
      pushToast({ title: 'Profile updated locally', tone: 'success' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <CommandHeader
        code="PRF-01"
        title="Profile"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-5 flex flex-col gap-3">
          {/* Identity Summary Card with 52px Crest */}
          <section className={`sigil-tier-${liveSigil.tier} p-4 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/65 flex flex-col justify-between gap-2.5 shrink-0`}>
          <div className="flex items-center gap-3">
            <OrbitalSignalSigil
              size={52}
              tier={liveSigil.tier}
              subTier={liveSigil.subTier}
              progressPercent={levelInfo.progressPercent}
              ascensionTriggerId={ascensionTriggerId}
            />
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--ink-primary)] truncate">
                {data.profile.displayName}
              </h2>
              <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--sigil-primary)] truncate">
                Lvl {String(levelInfo.level).padStart(2, '0')} · {levelInfo.title} · {liveSpec.code}
              </p>
              {equippedBadge && (
                <p className="text-[11px] font-medium text-[var(--highlight-primary)] mt-0.5 inline-flex items-center gap-1 truncate">
                  <Award className="w-3 h-3 shrink-0" />
                  <span className="truncate">{equippedBadge.title}</span>
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">Experience</span>
              <span className="font-mono tabular-nums text-[var(--ink-primary)]">
                {xpSummary.displayedXp} XP
                {xpSummary.pendingXp > 0 && (
                  <span className="text-[var(--highlight-primary)] ml-1">(+{xpSummary.pendingXp})</span>
                )}
              </span>
            </div>
            <DualXpGauge
              committedPercent={levelInfo.progressPercent}
              pendingPercent={xpSummary.pendingBarPercent}
              segments={16}
              height={5}
              committedColor="var(--sigil-primary)"
              pendingColor="var(--highlight-primary)"
              label={`Profile XP progression: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
            />
            <p className="text-[11px] text-[var(--ink-muted)] tabular-nums">
              {xpSummary.committedXp} perm. XP · {data.profile.streakShields}{' '}
              {data.profile.streakShields === 1 ? 'shield' : 'shields'} · {unlockedAchievements.length}/
              {ACHIEVEMENT_CATALOG.length} badges
            </p>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                Equipped Badge
              </span>
              <Link
                to="/achievements"
                className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
              >
                Gallery →
              </Link>
            </div>
            {unlockedAchievements.length === 0 ? (
              <p className="text-[11px] text-[var(--ink-muted)]">
                Unlock badges via habits or focus.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {unlockedAchievements.slice(0, 6).map((ach) => {
                  const selected = data.profile.equippedBadgeId === ach.id;
                  return (
                    <button
                      key={ach.id}
                      type="button"
                      onClick={() => {
                        playInterfaceSound('toggle');
                        void updateProfile({ equippedBadgeId: selected ? null : ach.id });
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] chamfer-xs border transition-colors cursor-pointer ${
                        selected
                          ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="truncate max-w-[140px]">{ach.title}</span>
                      {selected && <Check className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

          {/* Editable Profile Form */}
          <section className="p-4 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/45 flex flex-col justify-between shrink-0">
          <div>
            <SectionHeader title="Profile Details" />
            <form onSubmit={handleSave} className="space-y-2.5">
              <div className="grid sm:grid-cols-2 gap-2.5">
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
              <div className="flex flex-wrap items-end justify-between gap-2.5">
                <div className="flex-1 min-w-[240px]">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-secondary)] mb-1.5">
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
                          className={`px-2.5 py-1 chamfer-xs text-xs font-medium border transition-colors cursor-pointer min-h-[28px] ${
                            active
                              ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 inline mr-1" />}
                          {area}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Button type="submit" size="sm" disabled={saving} className="shrink-0">
                  {saving ? 'Saving...' : 'Save Profile'}
                </Button>
              </div>
            </form>
          </div>
          </section>
        </div>

        {/* Full Premium Mode Controls, Subscription Placeholder, Sync, Devices, Conflicts & Account Lifecycle */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <ProfilePremiumSection />
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 27: Settings                                                        */
/* -------------------------------------------------------------------------- */
export const SettingsPage: React.FC = () => {
  const { data, levelInfo, xpSummary, setTheme, setAccent, updatePreferences, pushToast } = useApp();
  const { account } = usePremium();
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
    [data, settingsSection],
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
    <div className="flex flex-col gap-3">
      <CommandHeader
        code="SET-01"
        title="Settings"
      />

      <SegmentedTabs<'appearance' | 'navigation' | 'reminders' | 'consent'>
        ariaLabel="Settings section"
        active={settingsSection}
        onChange={setSettingsSection}
        items={[
          { id: 'appearance', label: 'Appearance & AI' },
          { id: 'navigation', label: 'Navigation' },
          { id: 'reminders', label: 'Reminders & App' },
          { id: 'consent', label: 'Consent & Legal' },
        ]}
      />

      {/* Balanced 2-Column Bento Settings Layouts */}
      {settingsSection === 'appearance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch lg:min-h-0 lg:flex-1">
          {/* Left Column: Appearance, Audio & Signal Palettes */}
          <section id="settings-appearance" className="p-4 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 flex flex-col justify-between gap-3 scroll-mt-2">
            <div className="space-y-3">
              <SectionHeader title="Appearance & Audio" />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs sm:text-sm font-medium text-[var(--ink-primary)]">Color Mode</p>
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

              <div className="grid grid-cols-1 gap-2 border-t border-[var(--border-subtle)] pt-2.5 sm:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]">
                    {soundEnabled ? (
                      <Volume2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    )}
                    Sound
                  </p>
                  <Button
                    variant={soundEnabled ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={handleToggleSound}
                    aria-pressed={soundEnabled}
                  >
                    {soundEnabled ? 'On' : 'Off'}
                  </Button>
                </div>

                <div className="flex flex-col gap-1">
                  <p className="text-xs font-medium text-[var(--ink-primary)]">Haptics</p>
                  <Button
                    variant={hapticsEnabled ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={handleToggleHaptics}
                    aria-pressed={hapticsEnabled}
                  >
                    {hapticsEnabled ? 'On' : 'Off'}
                  </Button>
                </div>

                <div className="flex flex-col gap-1">
                  <p className="text-xs font-medium text-[var(--ink-primary)]">HUD Intensity</p>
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
            </div>

            {/* Signal Palettes */}
            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs sm:text-sm font-medium text-[var(--ink-primary)]">Signal Palettes</p>
                <Link
                  to="/achievements"
                  className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline shrink-0"
                >
                  All Palettes →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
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
                        setAccent(swatch.id);
                      }}
                      title={`${swatch.label}${unlocked ? '' : ` · ${swatch.unlockHint}`}`}
                      className={`flex items-center gap-2 px-2.5 py-2 border chamfer-xs text-left transition-colors ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)]'
                      } ${unlocked ? 'cursor-pointer hover:border-[var(--border-strong)]' : 'opacity-45 cursor-not-allowed'}`}
                    >
                      <span
                        className="h-3.5 w-3.5 chamfer-xs border border-white/15 shrink-0"
                        style={{ backgroundColor: swatch.color }}
                      />
                      <div className="min-w-0">
                        <span className="block truncate text-[11px] font-medium">{swatch.label}</span>
                        <span className="block truncate font-mono text-[9px] text-[var(--ink-muted)]">
                          {unlocked ? (active ? 'Active' : 'Unlocked') : swatch.unlockHint}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Right Column: AI Provider & Coaching Voice + Session Timezone */}
          <div className="flex flex-col gap-3 min-w-0">
            <section id="settings-ai" className="p-4 border-t-2 border-t-[var(--signal-emerald)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 space-y-3 scroll-mt-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Sliders className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  <h3 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)] truncate">
                    AI Provider &amp; Setup
                  </h3>
                </div>
                <Link to="/ai-setup" className="shrink-0">
                  <Button variant="secondary" size="sm">
                    AI Setup
                  </Button>
                </Link>
              </div>
              <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[var(--ink-primary)]">Coaching Voice</p>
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
              </div>
            </section>

            <section id="settings-timezone" className="p-4 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/40 flex-1 flex flex-col justify-between gap-3 scroll-mt-2">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <Globe className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                      Session Day &amp; Timezone
                    </h2>
                    <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
                      Active day: <span className="font-mono text-[var(--ink-primary)]">{xpSummary.activeDayId}</span>
                    </p>
                  </div>
                </div>
                <div className="sm:w-56 shrink-0">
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
              <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-[var(--border-subtle)] text-[11px]">
                <div className="px-2.5 py-1.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                  <span className="block font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">Detected Local</span>
                  <span className="font-mono text-[11px] text-[var(--ink-primary)] truncate block">{detectedTz}</span>
                </div>
                <div className="px-2.5 py-1.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                  <span className="block font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">XP Settlement</span>
                  <span className="font-mono text-[11px] text-[var(--ink-primary)]">Daily at 00:00</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {settingsSection === 'navigation' && (
        <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
          <section id="settings-navigation" className="p-4 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 scroll-mt-2">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <PanelLeft className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <h3 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                  Navigation Interface
                </h3>
              </div>
              <div className="shrink-0">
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
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch">
            {(
              [
                {
                  id: 'hud' as const,
                  title: 'Floating HUD Command Dock',
                  tag: 'Default · Max Canvas',
                  description: 'Full-width canvas with a slim contextual left rail and floating bottom dock.',
                },
                {
                  id: 'legacy' as const,
                  title: 'Classic Left Sidebar',
                  tag: 'Traditional · Always Visible',
                  description: 'Persistent vertical sidebar with labeled route links and top utility bar.',
                },
              ]
            ).map((opt) => {
              const active = navigationMode === opt.id;
              return (
                <article
                  key={opt.id}
                  className={`p-4 border-t-2 border-x border-b bg-[var(--surface-panel)]/50 flex flex-col justify-between gap-3 transition-colors ${
                    active
                      ? 'border-t-[var(--accent-primary)] border-x-[var(--accent-primary)]/40 border-b-[var(--accent-primary)]/40'
                      : 'border-t-[var(--border-strong)] border-x-[var(--border-subtle)] border-b-[var(--border-subtle)]'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                          {opt.tag}
                        </p>
                        <h4 className="font-display text-sm font-semibold text-[var(--ink-primary)] mt-0.5">
                          {opt.title}
                        </h4>
                      </div>
                      {active && (
                        <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--signal-emerald)] font-semibold shrink-0">
                          Active
                        </span>
                      )}
                    </div>

                    {/* Lightweight Static Wireframe Schematic (Zero GPU cost) */}
                    <div className="chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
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

                  <div className="pt-2.5 border-t border-[var(--border-subtle)] flex justify-end">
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
                </article>
              );
            })}
          </div>
        </div>
      )}

      {settingsSection === 'reminders' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch lg:min-h-0 lg:flex-1">
          <section id="settings-reminders" className="p-4 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 flex flex-col justify-between gap-3 scroll-mt-2">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <Bell className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                      Local Reminders &amp; Quiet Hours
                    </h2>
                    <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
                      Permission: <span className="font-mono text-[var(--ink-primary)]">{notifStatus}</span> · Active while app is open (iOS 16.4+ requires Home Screen).
                    </p>
                  </div>
                </div>
                {notifStatus !== 'granted' && notifStatus !== 'unsupported' && (
                  <Button variant="secondary" size="sm" onClick={requestNotificationPermission}>
                    Enable
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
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
                    className="flex items-center justify-between gap-2 px-2.5 py-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                  >
                    <span className="text-xs text-[var(--ink-primary)] truncate">{label}</span>
                    <input
                      type="checkbox"
                      checked={notif[key]}
                      onChange={() => toggleNotifField(key)}
                      className="w-3.5 h-3.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                <label htmlFor="quiet-start" className="text-[11px] font-medium text-[var(--ink-secondary)]">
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
              <div className="flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                <label htmlFor="quiet-end" className="text-[11px] font-medium text-[var(--ink-secondary)]">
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
                <p data-testid="teen-quiet-hours-note" className="w-full text-[11px] text-[var(--ink-secondary)] leading-snug">
                  Teen accounts never receive local reminders during quiet hours ({notif.quietHoursStart} –{' '}
                  {notif.quietHoursEnd}).
                </p>
              )}
            </div>
          </section>

          <section id="settings-updates" className="p-4 border-t-2 border-t-[var(--signal-emerald)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 flex flex-col justify-between gap-3 scroll-mt-2">
            <div className="space-y-3">
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <h3 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                  App &amp; Offline Updates
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Install Mode', value: isInstalled ? 'Installed App' : 'Browser Tab' },
                  {
                    label: 'Offline Cache',
                    value: updateState.registered ? 'Ready' : updateState.swSupported ? 'Initializing' : 'Unavailable',
                  },
                  { label: 'Primary Store', value: 'Local IndexedDB' },
                  { label: 'Quiet Window', value: `${notif.quietHoursStart} – ${notif.quietHoursEnd}` },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="px-2.5 py-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]"
                  >
                    <span className="block font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      {stat.label}
                    </span>
                    <span className="font-mono text-xs font-medium text-[var(--ink-primary)] mt-0.5 block truncate">
                      {stat.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2.5 border-t border-[var(--border-subtle)]">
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
          </section>
        </div>
      )}

      {settingsSection === 'consent' && <ConsentManagementSection />}

      <PwaInstallGuideDialog
        open={guideOpen}
        platform={platform}
        browser={browser}
        onClose={closeGuide}
      />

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
/* Screen 28: Data Management (Export, Import, Reset)                         */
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
    pushToast({ title: 'JSON backup exported', description: 'Zero secrets included.', tone: 'success' });
    // Persist the last-backup timestamp for the Local Backup Safety Net panel.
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
    { label: 'Habit Logs', count: data.habitLogs.length },
    { label: 'Goals', count: data.goals.length },
    { label: 'Tasks', count: data.tasks.length },
    { label: 'Workouts', count: data.workoutSessions.length },
    { label: 'Meals', count: data.meals.length },
    { label: 'Focus', count: data.focusSessions.length },
    { label: 'Reflections', count: data.reflections.length },
    { label: 'AI Threads', count: data.conversations.length },
    { label: 'XP Ledger', count: data.xpLedger?.length ?? 0 },
  ];

  return (
    <div className="flex flex-col gap-3">
      <CommandHeader
        code="DAT-01"
        title="Data Management"
      />

      {/* Local Storage Inventory */}
      <section className="p-4 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 space-y-2.5">
        <SectionHeader title="Local Storage Inventory" />
        <div className="grid grid-cols-2 sm:grid-cols-5 xl:grid-cols-10 gap-1.5">
          {inventory.map((item) => (
            <div
              key={item.label}
              className="px-2 py-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-center"
            >
              <p className="font-display text-base font-bold tabular-nums text-[var(--ink-primary)]">{item.count}</p>
              <p className="font-mono text-[9px] uppercase tracking-[0.06em] text-[var(--ink-muted)] mt-0.5 truncate">
                {item.label}
              </p>
            </div>
          ))}
        </div>

        {storageInfo && (
          <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <p className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Persistence:{' '}
                <span className="text-[var(--ink-primary)]">
                  {storageInfo.persisted === true
                    ? 'Persistent'
                    : storageInfo.persisted === false
                      ? 'Best-effort'
                      : 'Unknown'}
                </span>
                {storageInfo.usageBytes !== null && (
                  <>
                    {' · '}
                    Used: <span className="text-[var(--ink-primary)]">{(storageInfo.usageBytes / (1024 * 1024)).toFixed(2)} MB</span>
                  </>
                )}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
                {storageInfo.evictionRiskNote}
              </p>
            </div>
            {storageInfo.supported && storageInfo.persisted === false && (
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0"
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
        )}
      </section>

      {/* Local Backup Safety Net */}
      <section className="p-4 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 space-y-2.5">
        <SectionHeader title="Local Backup Safety Net" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Storage:{' '}
              <span className="text-[var(--ink-primary)]">
                {storageInfo
                  ? storageInfo.persisted === true
                    ? 'Persistent'
                    : storageInfo.persisted === false
                      ? 'Best-effort'
                      : 'Unknown'
                  : 'Unknown'}
              </span>
              {' · '}
              Last backup:{' '}
              <span className="text-[var(--ink-primary)]">{formatLastBackupLabel(lastBackupAt)}</span>
            </p>
            <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
              {backupReminder.reminderDue
                ? lastBackupAt === null
                  ? `No JSON backup recorded yet. Export one now — a backup is recommended at least every ${BACKUP_REMINDER_INTERVAL_DAYS} days.`
                  : `Last backup was ${backupReminder.daysSinceBackup} days ago. A backup is recommended at least every ${BACKUP_REMINDER_INTERVAL_DAYS} days.`
                : `Next backup reminder in ${backupReminder.daysUntilReminder} day${backupReminder.daysUntilReminder === 1 ? '' : 's'}.`}
            </p>
            {backupSafetyWarning && (
              <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">{backupSafetyWarning}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {backupReminder.reminderDue && (
              <span className="inline-flex items-center gap-1 px-2 py-1 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                <Bell className="w-3 h-3" />
                Backup due
              </span>
            )}
            <Button size="sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Export Backup Now
            </Button>
          </div>
        </div>
      </section>

      {/* Single-Row 3-Column Operations: Export, Import, Deletion */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-stretch">
        <article className="p-4 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/45 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[var(--accent-primary)] mb-1">
              <Download className="w-4 h-4" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                Export JSON Backup
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Download all local workspace records as JSON. API keys are excluded.
            </p>
          </div>
          <div>
            <Button size="sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Download Backup (.json)
            </Button>
          </div>
        </article>

        <article className="p-4 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/45 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[var(--accent-primary)] mb-1">
              <Upload className="w-4 h-4" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                Import JSON Backup
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Preview and merge or replace from a saved backup file.
            </p>
          </div>
          <div>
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
        </article>

        <article className="p-4 border-l-2 border-l-[var(--state-danger)] border-y border-r border-[var(--border-subtle)] bg-[var(--surface-panel)]/45 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[var(--state-danger)] mb-1">
              <Trash2 className="w-4 h-4" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                Deletion Controls
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Clear AI chats or permanently wipe local data.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmClearAI(true)}>
              Clear AI Chat
            </Button>
            <Button variant="danger" size="sm" onClick={() => setConfirmResetAll(true)}>
              Reset All Data
            </Button>
          </div>
        </article>
      </div>

      {/* Import Preview Panel */}
      {importPreview && (
        <section className="p-4 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/60 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Backup Import Preview</h3>
            <Button variant="ghost" size="sm" onClick={() => setImportPreview(null)}>
              Cancel
            </Button>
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
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-xs font-mono">
                  <div className="p-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Habits: {importPreview.counts.habits}
                  </div>
                  <div className="p-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Logs: {importPreview.counts.habitLogs}
                  </div>
                  <div className="p-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Goals: {importPreview.counts.goals}
                  </div>
                  <div className="p-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Tasks: {importPreview.counts.tasks}
                  </div>
                  <div className="p-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Workouts: {importPreview.counts.workouts}
                  </div>
                </div>
              )}
              {importPreview.warnings && importPreview.warnings.length > 0 && (
                <div
                  role="status"
                  className="p-2.5 chamfer-xs border border-[var(--state-warning)] bg-[var(--surface-canvas)] text-xs text-[var(--ink-secondary)] space-y-0.5"
                >
                  <p className="font-semibold text-[var(--ink-primary)]">Integrity warnings</p>
                  {importPreview.warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              )}
              {conflictStrategy === 'replace_all' && (
                <p
                  role="alert"
                  className="p-2.5 chamfer-xs border border-[var(--state-danger)] bg-[var(--surface-canvas)] text-xs text-[var(--ink-secondary)]"
                >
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
                      className={`flex items-center gap-2 p-2 chamfer-xs border text-xs cursor-pointer transition-colors ${
                        conflictStrategy === value
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-medium text-[var(--ink-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)]'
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
                <Button size="sm" variant="secondary" onClick={() => setImportPreview(null)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleConfirmImport} disabled={busy}>
                  {busy ? 'Importing...' : 'Apply Import'}
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Accessible Confirmation Dialogs */}
      <Dialog
        open={confirmClearAI}
        onClose={() => setConfirmClearAI(false)}
        title="Clear AI conversation history?"
        description="This deletes all saved AI Coach threads and messages from local storage. Your habits, goals, and planner entries stay intact."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmClearAI(false)}>
            Cancel
          </Button>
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
          <Button variant="secondary" onClick={() => setConfirmResetAll(false)}>
            Cancel
          </Button>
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
/* Screen 30: Privacy Information                                             */
/* -------------------------------------------------------------------------- */
export const PrivacyPage: React.FC = () => {
  const { data, updatePreferences, pushToast, services } = useApp();
  const { localState, setAdConsentGranted } = usePremium();
  // Report the actual build state instead of a hardcoded claim: the AdSense integration can be
  // enabled for site verification while zero ad units are published, which is a fail-closed
  // no-ads state rather than a disabled-integration state.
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
    <div className="flex flex-col gap-3" data-testid="privacy-page">
      <CommandHeader
        code="PRV-01"
        title="Privacy & Data Flows"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 items-stretch">
        <article className="p-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/40 space-y-1">
          <div className="flex items-center gap-1.5 text-[var(--accent-primary)]">
            <Database className="w-3.5 h-3.5 shrink-0" />
            <h2 className="font-display text-xs font-semibold text-[var(--ink-primary)]">
              1. Local-First Storage (IndexedDB)
            </h2>
          </div>
          <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
            Your workspace — habits, goals, tasks, reflections, workouts, meals, focus sessions, and local AI
            conversation history — is stored on your device in IndexedDB (
            <code className="font-mono text-[10.5px] text-[var(--ink-primary)]">{APP_CONFIG.dbName}</code>).
          </p>
          <p className="text-[10.5px] text-[var(--ink-muted)] leading-snug">
            Free Plan requires no account and performs zero background cloud sync.
          </p>
        </article>

        <article className="p-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/40 space-y-1">
          <div className="flex items-center gap-1.5 text-[var(--accent-primary)]">
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <h2 className="font-display text-xs font-semibold text-[var(--ink-primary)]">
              2. AI Request Modes: Direct BYOK vs. Proxy
            </h2>
          </div>
          <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
            <strong className="text-[var(--ink-primary)]">Direct BYOK:</strong> prompts, context, images, and key go
            browser → provider. <strong className="text-[var(--ink-primary)]">Server proxy:</strong> temporary
            per-session AES-256-GCM storage, idempotency cache, HttpOnly <code className="font-mono text-[10px]">meridian_ai_sid</code> cookie,
            24h expiry.
          </p>
          <p className="text-[10.5px] text-[var(--ink-muted)]">
            Explicit disclosure approval required.{' '}
            <Link to="/ai-setup" className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              Manage AI Setup
            </Link>
          </p>
        </article>

        <article className="p-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/40 space-y-1">
          <div className="flex items-center gap-1.5 text-[var(--accent-primary)]">
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <h2 className="font-display text-xs font-semibold text-[var(--ink-primary)]">
              3. External Services &amp; On-Device Media
            </h2>
          </div>
          <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
            Loading the web app involves standard hosting/asset requests (Cloudflare infrastructure, Turnstile where
            applicable, Google Fonts). External AI providers process requests under their own terms.
          </p>
          <p className="text-[10.5px] text-[var(--ink-muted)] leading-snug">
            Posture camera mirror stays strictly on-device. Food/Outfit photos send only on Analyze. No analytics SDK or
            live ad scripts load in this build.
          </p>
        </article>

        <article className="p-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/40 space-y-1 flex flex-col justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[var(--accent-primary)]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <h2 className="font-display text-xs font-semibold text-[var(--ink-primary)]">
                4. Optional Cloud Sync &amp; Portability
              </h2>
            </div>
            <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
              IndexedDB remains primary. Optional sync is selective; reflections and AI chat history stay local by
              default and require separate opt-in plus client-side AES-256-GCM end-to-end encryption.
            </p>
          </div>
          <div className="pt-1 flex flex-wrap gap-1.5">
            <Link to="/data">
              <Button variant="secondary" size="sm">
                Data Management
              </Button>
            </Link>
            <Link to="/pricing">
              <Button variant="ghost" size="sm">
                Compare Plans
              </Button>
            </Link>
          </div>
        </article>

        <article className="p-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/40 space-y-1 flex flex-col justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[var(--accent-primary)]">
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <h2 className="font-display text-xs font-semibold text-[var(--ink-primary)]">
                5. Consent Withdrawal Controls
              </h2>
            </div>
            <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
              Withdrawing AI consent immediately blocks future transmissions. Advertising is disabled globally in this build.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={Object.keys(data?.preferences.aiDisclosures ?? {}).length === 0}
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
                    description:
                      'Every saved provider and purpose approval now requires explicit disclosure consent again.',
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
          <p className="text-[10.5px] text-[var(--ink-muted)] leading-snug">
            AI records: {Object.keys(data?.preferences.aiDisclosures ?? {}).length} · Ads: {advertisingStatusLabel} (
            {localState.adConsentState ?? (localState.adConsentGranted ? 'granted' : 'unknown')}).
          </p>
        </article>

        <article className="p-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/40 space-y-1">
          <div className="flex items-center gap-1.5 text-[var(--accent-primary)]">
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <h2 className="font-display text-xs font-semibold text-[var(--ink-primary)]">
              6. AI Provider Eligibility
            </h2>
          </div>
          <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
            No global country or age declaration is required for the local workspace. Each third-party AI provider is
            evaluated independently when connected. Google Gemini enforces its own 18+ and regional terms; Vossan never
            collects DOB or infers jurisdiction from IP.
          </p>
          <p className="text-[10.5px] text-[var(--ink-muted)] leading-snug" data-testid="privacy-eligibility-status">
            Provider declarations are stored only for connected providers. No global eligibility declaration is collected.
          </p>
        </article>

        <section className="p-3.5 border-t-2 border-t-[var(--accent-primary)]/60 border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/50 space-y-1 md:col-span-2 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[var(--accent-primary)]">
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <h2 className="font-display text-xs font-semibold text-[var(--ink-primary)]">
                7. Public Policy Center & Privacy Contact
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Link to="/legal">
                <Button variant="primary" size="sm">
                  Policy Center
                </Button>
              </Link>
              <Link
                to="/settings#privacy-consent"
                className="inline-flex items-center min-h-[28px] px-2.5 text-[11px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
              >
                Consent Settings
              </Link>
              <a
                href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
                className="inline-flex items-center gap-1 min-h-[28px] px-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors"
              >
                <Mail className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
                <span>{OFFICIAL_CONTACT_EMAIL}</span>
              </a>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Link
              to="/legal/privacy"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              to="/legal/terms"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Terms of Service
            </Link>
            <Link
              to="/legal/cookies"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Cookie Notice
            </Link>
            <Link
              to="/legal/advertising"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Advertising
            </Link>
            <Link
              to="/legal/third-party-services"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Third-Party Services
            </Link>
            <Link
              to="/legal/data-retention"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Data Retention
            </Link>
            <Link
              to="/legal/health-data"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Health Data
            </Link>
            <Link
              to="/legal/copyright"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Copyright / DMCA
            </Link>
            <Link
              to="/legal/community-guidelines"
              className="inline-flex items-center min-h-[24px] px-2 text-[10.5px] font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Community Guidelines
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};
