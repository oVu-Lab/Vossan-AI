import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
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
import { useApp } from '../context/AppContext';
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
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  SkeletonBlock,
  TextArea,
} from '../design-system/primitives';
import { ChamferPanel, DualXpGauge } from '../design-system/hud';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import { playInterfaceSound, useSoundSettings } from '../design-system/sound';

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
  { id: 'pine', label: 'Glacier Cyan', color: '#22D3EE', unlockHint: 'Default command palette' },
  { id: 'cobalt', label: 'Cobalt Pulse', color: '#818CF8', unlockHint: 'Unlock at Level 3 or 60m Focus' },
  { id: 'sage', label: 'Emerald Signal', color: '#10B981', unlockHint: 'Unlock at Level 5 or 10 Habits' },
  { id: 'slate', label: 'Titanium Slate', color: '#94A3B8', unlockHint: 'Unlock at Level 7 or 1 Goal' },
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
    <div className="space-y-5">
      <PageHeader
        kicker="Personal Identity"
        title="Your Profile"
        subtitle="Stored strictly on your device. Customize your identity, focus pillars, and earned badges."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Identity Summary Card with 96px Hero Profile Level Crest */}
        <ChamferPanel chamfer="lg" brackets accentTop className={`sigil-tier-${liveSigil.tier} p-5 flex flex-col justify-between gap-4`}>
          <div className="flex flex-col items-center text-center gap-2.5">
            <OrbitalSignalSigil
              size={96}
              tier={liveSigil.tier}
              subTier={liveSigil.subTier}
              progressPercent={levelInfo.progressPercent}
              ascensionTriggerId={ascensionTriggerId}
            />
            <div className="min-w-0 w-full">
              <h2 className="font-display text-lg font-bold tracking-tight text-[var(--ink-primary)] truncate">
                {data.profile.displayName}
              </h2>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] mt-0.5 text-[var(--sigil-primary)]">
                Level {String(levelInfo.level).padStart(2, '0')} · {levelInfo.title} · {liveSpec.code}
              </p>
              {equippedBadge && (
                <p className="text-xs font-medium text-[var(--highlight-primary)] mt-1 inline-flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{equippedBadge.title}</span>
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">Experience</span>
              <span className="font-mono tabular-nums text-[var(--ink-primary)]">
                {xpSummary.displayedXp} XP
                {xpSummary.pendingXp > 0 && (
                  <span className="text-[var(--highlight-primary)] ml-1">(+{xpSummary.pendingXp} pending)</span>
                )}
              </span>
            </div>
            <DualXpGauge
              committedPercent={levelInfo.progressPercent}
              pendingPercent={xpSummary.pendingBarPercent}
              segments={16}
              height={7}
              committedColor="var(--sigil-primary)"
              pendingColor="var(--highlight-primary)"
              label={`Profile XP progression: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
            />
            <p className="text-xs text-[var(--ink-muted)] tabular-nums pt-0.5">
              {xpSummary.committedXp} permanent XP · {data.profile.streakShields} streak{' '}
              {data.profile.streakShields === 1 ? 'shield' : 'shields'} · {unlockedAchievements.length}/
              {ACHIEVEMENT_CATALOG.length} achievements
            </p>
          </div>

          {/* Equipped Badge Picker */}
          <div className="pt-4 border-t border-[var(--border-subtle)]">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] mb-2.5">
              Equipped Achievement Badge
            </p>
            {unlockedAchievements.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                Complete habits, focus sessions, or reflections to unlock equippable badges.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {unlockedAchievements.map((ach) => {
                  const selected = data.profile.equippedBadgeId === ach.id;
                  return (
                    <button
                      key={ach.id}
                      type="button"
                      onClick={() => {
                        playInterfaceSound('toggle');
                        updateProfile({ equippedBadgeId: selected ? null : ach.id });
                      }}
                      className={`px-2.5 py-1.5 chamfer-xs text-xs font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {ach.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </ChamferPanel>

        {/* Editable Profile Form */}
        <ChamferPanel chamfer="lg" className="lg:col-span-2 p-6">
          <SectionHeader
            title="Profile Details"
            subtitle="Used to personalize your dashboard greeting and AI coaching context"
          />
          <form onSubmit={handleSave} className="space-y-5">
            <Input
              label="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="How should Vossan AI address you?"
              maxLength={60}
            />
            <TextArea
              label="Personal Intention or Bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={3}
              placeholder="A brief reminder of what you are building this season..."
              maxLength={240}
            />
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)] mb-2.5">
                Focus Pillars
              </p>
              <div className="flex flex-wrap gap-2">
                {FOCUS_AREA_OPTIONS.map((area) => {
                  const active = focusAreas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => toggleFocusArea(area)}
                      aria-pressed={active}
                      className={`px-3 py-1.5 chamfer-xs text-xs font-medium border transition-colors cursor-pointer min-h-[36px] ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 inline mr-1" />}
                      {area}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Profile'}
              </Button>
            </div>
          </form>
        </ChamferPanel>
      </div>

      {/* Full Premium Mode Controls, Subscription Placeholder, Sync, Devices, Conflicts & Account Lifecycle */}
      <ProfilePremiumSection />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 27: Settings                                                        */
/* -------------------------------------------------------------------------- */
export const SettingsPage: React.FC = () => {
  const { data, levelInfo, xpSummary, setTheme, setAccent, updatePreferences, pushToast } = useApp();
  const { soundEnabled, toggleSound } = useSoundSettings();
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

  if (!data) return <SkeletonBlock className="h-64" />;

  const unlockedPalettes = getUnlockedPalettes(data.userAchievements, levelInfo.level);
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
      pushToast({ title: 'Local browser reminders enabled', tone: 'success' });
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
      pushToast({ title: 'Local browser reminders enabled', tone: 'success' });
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

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Workspace Preferences"
        title="Settings"
        subtitle="Personalize Vossan AI's appearance, audio feedback, reminder cadence, and local workspace preferences."
      />

      {/* Appearance & Unlockable Signal Palettes */}
      <ChamferPanel chamfer="lg" accentTop className="p-6 space-y-6">
        <SectionHeader title="Appearance & Audio" subtitle="High-contrast dark and light themes with unlockable signal palettes" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[var(--ink-primary)]">Color Mode</p>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Follow your device preference or pin Obsidian Dark or Daylight Crisp mode.
            </p>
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

        {/* Optional Synthesized Interface Sound Effects */}
        <div className="pt-5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {soundEnabled ? (
              <Volume2 className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            ) : (
              <VolumeX className="w-5 h-5 text-[var(--ink-muted)] shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-sm font-medium text-[var(--ink-primary)]">Interface Sound Effects</p>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                Optional local Web Audio feedback for completions, focus timers, and level milestones. Disabled by default.
              </p>
            </div>
          </div>
          <Button
            variant={soundEnabled ? 'primary' : 'secondary'}
            size="sm"
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? 'Sound Effects: On' : 'Sound Effects: Off'}
          </Button>
        </div>

        <div className="pt-5 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-sm font-medium text-[var(--ink-primary)]">Signal Accent Palette</p>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                Earn new signal palettes naturally as you level up and unlock achievements.
              </p>
            </div>
            <Palette className="w-4 h-4 text-[var(--ink-muted)]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {PALETTE_SWATCHES.map((swatch) => {
              const isUnlocked = unlockedPalettes.includes(swatch.id);
              const isActive = data.preferences.accent === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => {
                    playInterfaceSound('toggle');
                    setAccent(swatch.id);
                  }}
                  className={`text-left p-3.5 chamfer-sm border transition-all ${
                    isActive
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)]'
                  } ${isUnlocked ? 'cursor-pointer hover:border-[var(--border-strong)]' : 'opacity-60 cursor-not-allowed'}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="w-5 h-5 chamfer-xs border border-black/15 dark:border-white/20"
                      style={{ backgroundColor: swatch.color }}
                    />
                    {isActive ? (
                      <Check className="w-4 h-4 text-[var(--accent-primary)]" />
                    ) : !isUnlocked ? (
                      <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                    ) : null}
                  </div>
                  <p className="mt-2.5 font-display text-xs font-semibold tracking-wide text-[var(--ink-primary)]">
                    {swatch.label}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">{swatch.unlockHint}</p>
                </button>
              );
            })}
          </div>
        </div>
      </ChamferPanel>

      {/* Session Day & Timezone (XP Settlement Boundary) */}
      <ChamferPanel chamfer="lg" className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Globe className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                Session Day &amp; Local Timezone
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5 max-w-xl">
                Controls your daily midnight boundary, daylight-saving transitions, and when pending XP settles into permanent XP. Active day:{' '}
                <span className="font-mono text-[var(--ink-primary)]">{xpSummary.activeDayId}</span>.
              </p>
            </div>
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
      </ChamferPanel>

      {/* Reminders & Quiet Hours */}
      <ChamferPanel chamfer="lg" className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Bell className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                Local Reminders &amp; Quiet Hours
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                Browser permission: <span className="font-mono text-[var(--ink-primary)]">{notifStatus}</span>. Web reminders deliver while the app is open; background push is not enabled. On iOS, web notifications require iOS 16.4+ and adding Vossan to your Home Screen.
              </p>
            </div>
          </div>
          {notifStatus !== 'granted' && notifStatus !== 'unsupported' && (
            <Button variant="secondary" size="sm" onClick={requestNotificationPermission}>
              Enable Browser Reminders
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
          {(
            [
              ['habits', 'Habit Reminders'],
              ['tasks', 'Planner Tasks'],
              ['focus', 'Focus Completion'],
              ['reflections', 'Evening Reflection'],
              ['weeklyReviews', 'Weekly Report'],
              ['challenges', 'Challenge Milestones'],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between gap-3 p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
            >
              <span className="text-sm text-[var(--ink-primary)]">{label}</span>
              <input
                type="checkbox"
                checked={notif[key]}
                onChange={() => toggleNotifField(key)}
                className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <Moon className="w-4 h-4 text-[var(--ink-muted)]" />
            <label htmlFor="quiet-start" className="text-xs font-medium text-[var(--ink-secondary)]">
              Quiet Hours Start
            </label>
            <input
              id="quiet-start"
              type="time"
              value={notif.quietHoursStart}
              onChange={(e) =>
                updatePreferences({ notifications: { ...notif, quietHoursStart: e.target.value } })
              }
              className="chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs font-mono text-[var(--ink-primary)]"
            />
          </div>
          <div className="flex items-center gap-2">
            <Sun className="w-4 h-4 text-[var(--ink-muted)]" />
            <label htmlFor="quiet-end" className="text-xs font-medium text-[var(--ink-secondary)]">
              Quiet Hours End
            </label>
            <input
              id="quiet-end"
              type="time"
              value={notif.quietHoursEnd}
              onChange={(e) =>
                updatePreferences({ notifications: { ...notif, quietHoursEnd: e.target.value } })
              }
              className="chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs font-mono text-[var(--ink-primary)]"
            />
          </div>
        </div>
      </ChamferPanel>

      {/* AI Provider & Coaching Voice */}
      <ChamferPanel chamfer="md" className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Sliders className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div>
              <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                AI Provider &amp; Setup
              </h3>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                Automatic model routing · Local-first BYOK key configuration
              </p>
            </div>
          </div>
          <Link to="/ai-setup">
            <Button variant="secondary" size="sm">
              AI Setup
            </Button>
          </Link>
        </div>
        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-xs text-[var(--ink-secondary)]">Coaching Voice</span>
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
      </ChamferPanel>

      {/* App Installation & Offline Updates */}
      <ChamferPanel chamfer="md" className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Smartphone className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div>
              <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                App Installation &amp; Offline Updates
              </h3>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                Mode: <span className="font-mono text-[var(--ink-primary)]">{isInstalled ? 'Installed (Standalone)' : 'Browser Tab'}</span>
                {' · '}
                Offline cache: <span className="font-mono text-[var(--ink-primary)]">{updateState.registered ? 'Ready' : updateState.swSupported ? 'Initializing' : 'Unavailable'}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isInstalled && offer.kind === 'native_prompt' && (
              <Button variant="primary" size="sm" onClick={() => void promptInstall()}>
                <Download className="w-4 h-4" />
                Install App
              </Button>
            )}
            {!isInstalled && isIOS && (
              <Button variant="secondary" size="sm" onClick={openGuide}>
                <Download className="w-4 h-4" />
                iOS Install Guide
              </Button>
            )}
            {updateState.needRefresh ? (
              <Button
                variant="primary"
                size="sm"
                disabled={updateState.applyingUpdate}
                onClick={() => void applyUpdate()}
              >
                <RefreshCw className="w-4 h-4" />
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
                <RefreshCw className="w-4 h-4" />
                {checkingUpdate ? 'Checking...' : 'Check for Updates'}
              </Button>
            )}
          </div>
        </div>
      </ChamferPanel>

      <ConsentManagementSection />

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
  const [conflictStrategy, setConflictStrategy] = useState<
    'merge_keep_existing' | 'merge_prefer_imported' | 'replace_all'
  >('merge_keep_existing');
  const [confirmClearAI, setConfirmClearAI] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!data) return <SkeletonBlock className="h-64" />;

  const handleExport = () => {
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
  };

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
    <div className="space-y-5">
      <PageHeader
        kicker="Data Ownership"
        title="Data Management"
        subtitle="Your personal development journal belongs to you. Export, inspect, import, or reset local IndexedDB storage anytime."
      />

      {/* Local Storage Inventory */}
      <ChamferPanel chamfer="lg" accentTop className="p-6">
        <SectionHeader
          title="On-Device Storage Inventory"
          subtitle="Stored locally on your device"
        />
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5">
          {inventory.map((item) => (
            <div
              key={item.label}
              className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-center"
            >
              <p className="font-display text-xl font-bold tabular-nums text-[var(--ink-primary)]">{item.count}</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] mt-1">
                {item.label}
              </p>
            </div>
          ))}
        </div>

        {storageInfo && (
          <div className="mt-4 pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Browser Storage Persistence:{' '}
                <span className="text-[var(--ink-primary)]">
                  {storageInfo.persisted === true
                    ? 'Persistent'
                    : storageInfo.persisted === false
                      ? 'Best-effort (subject to eviction)'
                      : 'Unknown'}
                </span>
                {storageInfo.usageBytes !== null && (
                  <>
                    {' · '}
                    Used: <span className="text-[var(--ink-primary)]">{(storageInfo.usageBytes / (1024 * 1024)).toFixed(2)} MB</span>
                  </>
                )}
              </p>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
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
      </ChamferPanel>

      {/* Export & Import */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChamferPanel chamfer="md" className="p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[var(--accent-primary)] mb-2">
              <Download className="w-5 h-5" />
              <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                Export JSON Backup
              </h2>
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Download a versioned JSON archive containing your habits, logs, goals, tasks, focus sessions, workouts, meals, reflections, and achievements. Sensitive keys are defensively stripped.
            </p>
          </div>
          <div>
            <Button onClick={handleExport}>
              <Download className="w-4 h-4" />
              Download Backup (.json)
            </Button>
          </div>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[var(--accent-primary)] mb-2">
              <Upload className="w-5 h-5" />
              <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                Import JSON Backup
              </h2>
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Restore from a Vossan AI backup file. Every file is validated and previewed with conflict-resolution options before saving.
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
            <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
              <Upload className="w-4 h-4" />
              Choose Backup File
            </Button>
          </div>
        </ChamferPanel>
      </div>

      {/* Import Preview Panel */}
      {importPreview && (
        <ChamferPanel chamfer="lg" brackets accentTop className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[var(--ink-primary)]">Backup Import Preview</h3>
            <Button variant="ghost" size="sm" onClick={() => setImportPreview(null)}>
              Cancel
            </Button>
          </div>
          {!importPreview.valid ? (
            <ErrorState title="Invalid Backup File" message={importPreview.error ?? 'Could not parse backup.'} />
          ) : (
            <>
              <p className="text-sm text-[var(--ink-secondary)]">
                Backup v{importPreview.schemaVersion} · Exported{' '}
                {importPreview.exportedAt ? new Date(importPreview.exportedAt).toLocaleString() : 'Unknown'} ·{' '}
                <span className="font-mono text-[var(--ink-primary)]">{importPreview.duplicateIdsCount ?? 0}</span> overlapping IDs detected.
              </p>
              {importPreview.counts && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono">
                  <div className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Habits: {importPreview.counts.habits}
                  </div>
                  <div className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Logs: {importPreview.counts.habitLogs}
                  </div>
                  <div className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Goals: {importPreview.counts.goals}
                  </div>
                  <div className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Tasks: {importPreview.counts.tasks}
                  </div>
                  <div className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                    Workouts: {importPreview.counts.workouts}
                  </div>
                </div>
              )}
              {importPreview.warnings && importPreview.warnings.length > 0 && (
                <div
                  role="status"
                  className="p-3 chamfer-xs border border-[var(--state-warning)] bg-[var(--surface-canvas)] text-xs text-[var(--ink-secondary)] space-y-1"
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
                  className="p-3 chamfer-xs border border-[var(--state-danger)] bg-[var(--surface-canvas)] text-xs text-[var(--ink-secondary)]"
                >
                  Replace Entire Local Database clears all current local records before importing this backup.
                  The replace runs in one IndexedDB transaction; if it fails, your existing data is rolled back.
                </p>
              )}
              <div className="space-y-2 pt-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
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
                      className={`flex items-center gap-2 p-3 chamfer-xs border text-xs cursor-pointer transition-colors ${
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
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setImportPreview(null)}>
                  Cancel
                </Button>
                <Button onClick={handleConfirmImport} disabled={busy}>
                  {busy ? 'Importing...' : 'Apply Import'}
                </Button>
              </div>
            </>
          )}
        </ChamferPanel>
      )}

      {/* Deletion Controls */}
      <ChamferPanel chamfer="md" className="p-6 space-y-4 border-l-2 border-l-[var(--state-danger)]">
        <div className="flex items-center gap-2 text-[var(--state-danger)]">
          <Trash2 className="w-5 h-5" />
          <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
            Deletion Controls
          </h2>
        </div>
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          Remove AI chat threads or wipe all local IndexedDB tables permanently. Consider exporting a JSON backup first.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" size="sm" onClick={() => setConfirmClearAI(true)}>
            Clear AI Chat History
          </Button>
          <Button variant="danger" size="sm" onClick={() => setConfirmResetAll(true)}>
            Reset All Local Data
          </Button>
        </div>
      </ChamferPanel>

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

  return (
    <div className="space-y-5" data-testid="privacy-page">
      <PageHeader
        kicker="Transparency & Control"
        title="Privacy & Data Flows"
        subtitle="An accurate, plain-language map of what stays on your device, what passes through servers or third-party services, and how you control your data."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Database className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              1. Local-First Storage (IndexedDB)
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Your workspace — habits, goals, tasks, reflections, workouts, meals, focus sessions, and local AI
            conversation history — is stored on your device in your browser&apos;s IndexedDB database (
            <code className="font-mono text-xs text-[var(--ink-primary)]">{APP_CONFIG.dbName}</code>).
          </p>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            In the Free Plan, Vossan requires no account and performs zero background cloud synchronization of your
            workspace records.
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Sliders className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              2. AI Request Modes: Direct BYOK vs. Server Proxy
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Vossan is an independent interface — not an AI model provider. When you enable AI features:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
            <li>
              <strong className="text-[var(--ink-primary)]">Direct browser-to-provider (BYOK):</strong> Prompts,
              enabled context categories, uploaded images, and your provider API key go directly from your browser to
              your chosen provider endpoint. Browser-local key storage is accessible to this browser environment and is
              not a server-side secret vault.
            </li>
            <li>
              <strong className="text-[var(--ink-primary)]">Optional server-proxy mode:</strong> Where server proxy
              routing is explicitly used, requests pass through Vossan&apos;s server/Worker before reaching the
              provider. That path uses temporary per-session AES-256-GCM encrypted credential storage
              (SessionCoordinatorDO or server memory), a 10-minute idempotency cache, an essential HttpOnly cookie (
              <code className="font-mono text-xs">meridian_ai_sid</code>), and automatic 24-hour session expiration and
              cleanup.
            </li>
          </ul>
          <p className="text-xs text-[var(--ink-muted)] pt-1">
            Before sending data to any eligible AI provider, Vossan requires explicit third-party disclosure approval.{' '}
            <Link to="/ai-setup" className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              Manage AI Setup
            </Link>
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Globe className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              3. External Services &amp; On-Device Media
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Vossan does not claim that zero network traffic leaves your device. Loading the web app involves standard
            browser requests to hosting and asset providers — including Cloudflare infrastructure (and Turnstile where
            server protection applies) and Google Fonts for typography. External AI providers process requests under
            their own privacy policies and terms, which Vossan does not control.
          </p>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            The Posture &amp; Ergonomics camera mirror runs strictly on-device and never uploads video frames. Photos
            for Food Scanner or Style Feedback are sent only when you press Analyze. No third-party analytics SDK or
            live ad scripts are loaded in this build.
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Lock className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              4. Optional Cloud Sync &amp; Local Portability
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Even where optional multi-device cloud sync is used, IndexedDB remains your primary local store. Sync is
            selective, and sensitive categories — personal reflections and AI conversation history — stay local by
            default and require separate explicit opt-in plus client-side AES-256-GCM end-to-end encryption before
            upload.
          </p>
          <div className="pt-2 flex flex-wrap gap-2">
            <Link to="/data">
              <Button variant="secondary" size="sm">
                Open Data Management
              </Button>
            </Link>
            <Link to="/pricing">
              <Button variant="ghost" size="sm">
                Compare Plans
              </Button>
            </Link>
          </div>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Shield className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              5. Consent Withdrawal Controls
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Withdrawing AI data-sharing consent immediately blocks future third-party AI transmissions (it does not
            recall data already sent to an external provider). Optional advertising is disabled globally in this build,
            and any stored preference can be cleared below.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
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
          <p className="text-xs text-[var(--ink-muted)]">
            Current AI disclosure records: {Object.keys(data?.preferences.aiDisclosures ?? {}).length}. Advertising
            status: {advertisingStatusLabel} (saved preference:{' '}
            {localState.adConsentState ?? (localState.adConsentGranted ? 'granted' : 'unknown')}).
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Shield className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              6. AI Provider Eligibility
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Vossan does not require a global country or age declaration to use the local-first workspace or optional
            cloud account features. Each third-party AI provider is evaluated independently only when you connect to or
            use it. Google Gemini enforces its own 18+ API-user and regional terms; custom providers follow their own
            terms, and unknown or unverified providers remain blocked. Vossan never collects a date of birth or infers
            legal jurisdiction from your IP address.
          </p>
          <p className="text-xs text-[var(--ink-muted)]" data-testid="privacy-eligibility-status">
            Provider declarations are stored only for the providers you choose to connect. No global eligibility
            declaration is collected.
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-3 md:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[var(--accent-primary)]">
              <FileText className="w-5 h-5 shrink-0" />
              <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                7. Public Policy Center &amp; Privacy Contact
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/legal">
                <Button variant="primary" size="sm">
                  Open Public Policy Center
                </Button>
              </Link>
              <Link to="/settings#privacy-consent">
                <Button variant="secondary" size="sm">
                  Privacy &amp; Consent Settings
                </Button>
              </Link>
              <a
                href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                <span>{OFFICIAL_CONTACT_EMAIL}</span>
              </a>
            </div>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Read the full disclosures for every data boundary, third-party service, and storage mechanism, or email{' '}
            <a
              href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
              className="font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
            >
              {OFFICIAL_CONTACT_EMAIL}
            </a>{' '}
            for privacy requests:
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              to="/legal/privacy"
              className="inline-flex items-center min-h-[36px] px-3 text-xs font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              to="/legal/terms"
              className="inline-flex items-center min-h-[36px] px-3 text-xs font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Terms of Service
            </Link>
            <Link
              to="/legal/cookies"
              className="inline-flex items-center min-h-[36px] px-3 text-xs font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Cookie &amp; Local Storage Notice
            </Link>
            <Link
              to="/legal/advertising"
              className="inline-flex items-center min-h-[36px] px-3 text-xs font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Advertising Disclosure
            </Link>
            <Link
              to="/legal/third-party-services"
              className="inline-flex items-center min-h-[36px] px-3 text-xs font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Third-Party Services
            </Link>
            <Link
              to="/legal/data-retention"
              className="inline-flex items-center min-h-[36px] px-3 text-xs font-medium chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
            >
              Data Retention &amp; Deletion
            </Link>
          </div>
        </ChamferPanel>
      </div>
    </div>
  );
};
