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
  Info,
  Lock,
  Moon,
  Palette,
  Shield,
  Sliders,
  Sun,
  Trash2,
  Upload,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { ACHIEVEMENT_CATALOG, getUnlockedPalettes } from '../../domain/gamification';
import {
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
  evaluatePlatformEligibility,
  getJurisdictionRule,
} from '../../domain/eligibility';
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
                Browser permission: <span className="font-mono text-[var(--ink-primary)]">{notifStatus}</span>. Web reminders deliver while the app is open; background push requires native platform services.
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

      <ConsentManagementSection />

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
    const text = await file.text();
    const preview = validateAndPreviewImport(text, data);
    setImportPreview(preview);
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (!importPreview?.valid || !importPreview.payload) return;
    setBusy(true);
    try {
      const resolved = resolveImportSnapshot(data, importPreview.payload, conflictStrategy);
      await importSnapshot(resolved);
      setImportPreview(null);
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
/* Screen 29: About Vossan AI                                                 */
/* -------------------------------------------------------------------------- */
export const AboutPage: React.FC = () => {
  const { services } = useApp();
  const capabilities = useMemo(() => {
    const raw = services.platform.getCapabilities();
    return [
      {
        id: 'storage',
        label: 'Offline IndexedDB Storage',
        status: raw.offlineStorageAvailable ? 'supported' : 'unavailable',
        note: 'All habits, goals, tasks, workouts, meals, and reflections persist locally on-device.',
      },
      {
        id: 'pwa',
        label: 'Installable PWA',
        status: raw.isInstalledPwa ? 'installed' : raw.pwaInstallSupported ? 'supported' : 'partial',
        note: `Current runtime: ${raw.platform}. Installable on Chromium desktop/Android and iOS Safari.`,
      },
      {
        id: 'audio',
        label: 'Ambient Focus & Breathing Audio',
        status: raw.webAudioAvailable ? 'supported' : 'unavailable',
        note: 'Synthesized locally via the Web Audio API with zero external audio streaming.',
      },
      {
        id: 'camera',
        label: 'Local Camera Mirror',
        status: raw.cameraAvailable ? 'supported' : 'unavailable',
        note: 'Optional on-device posture mirror. Never uploads video frames; manual checklist always works.',
      },
      {
        id: 'notifications',
        label: 'Browser Reminders',
        status: raw.notificationsAvailable ? 'partial' : 'unavailable',
        note: `Permission: ${raw.notificationPermission}. Works while open; background push requires a native app.`,
      },
      {
        id: 'blocker',
        label: 'OS-Level App / Site Blocking',
        status: raw.nativeAppBlockingAvailable ? 'supported' : 'web-limited',
        note: 'Browsers cannot enforce system-wide app blocking; Vossan AI uses distraction logs and focus routines instead.',
      },
    ];
  }, [services]);

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="About"
        title={APP_CONFIG.name}
        subtitle={`${APP_CONFIG.tagline} — A free-to-use, local-first personal growth operating system designed for clarity and long-term consistency.`}
      />

      <ChamferPanel chamfer="lg" accentTop className="p-6 space-y-3.5">
        <div className="flex items-center gap-2 text-[var(--accent-primary)]">
          <Info className="w-5 h-5" />
          <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
            Product Philosophy
          </h2>
        </div>
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          Vossan AI brings daily planning, habit streaks, long-horizon goals, focus sessions, sustainable movement, mindful nutrition, communication rehearsal, and guided breathing into one cohesive workspace.
        </p>
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          Every feature is free to use without paywalls, dark patterns, manipulative notifications, or judgmental body/appearance scoring.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <Link to="/privacy">
            <Button variant="secondary" size="sm">
              <Shield className="w-4 h-4" />
              Privacy Architecture
            </Button>
          </Link>
          <Link to="/ai-setup">
            <Button variant="secondary" size="sm">
              <Sliders className="w-4 h-4" />
              AI Setup
            </Button>
          </Link>
        </div>
      </ChamferPanel>

      {/* Honest Platform Capability Disclosure */}
      <ChamferPanel chamfer="lg" className="p-6">
        <SectionHeader
          title="Honest Browser & PWA Capabilities"
          subtitle="What works natively on the web vs. what requires an OS-level native app"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {capabilities.map((cap) => (
            <div
              key={cap.id}
              className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--ink-primary)]">{cap.label}</p>
                <span
                  className={`text-[11px] font-mono uppercase tracking-[0.08em] ${
                    cap.status === 'supported' || cap.status === 'installed'
                      ? 'text-[var(--state-success)]'
                      : cap.status === 'partial'
                      ? 'text-[var(--state-warning)]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {cap.status}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed">{cap.note}</p>
            </div>
          ))}
        </div>
      </ChamferPanel>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 30: Privacy Information                                             */
/* -------------------------------------------------------------------------- */
export const PrivacyPage: React.FC = () => {
  const { data, updatePreferences, pushToast } = useApp();
  const { localState, setAdConsentGranted } = usePremium();
  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Transparency & Control"
        title="Privacy Information"
        subtitle="Clear, plain-language explanation of where your data lives and when AI requests leave your device."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Database className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              1. Local-First IndexedDB Storage
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Your habits, goals, tasks, reflections, workouts, meals, focus logs, and achievements are stored locally in your browser&apos;s IndexedDB database. Vossan AI does not require an account and never uploads your full database to a remote server.
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Sliders className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              2. AI Provider &amp; Request Privacy
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            For Free local-first users, AI requests go directly from your browser to your selected, eligible AI provider (such as an OpenAI-compatible HTTPS endpoint you configure) using your own API key stored locally on this device — bypassing Vossan AI servers completely. Browser-local key storage is accessible to this browser environment and is not equivalent to a server-side secret vault. For AI Coach conversations, only the relevant message context you enable is sent to your provider.
          </p>
          <p className="text-xs text-[var(--ink-muted)] pt-1">
            Before your first AI Coach send or image upload to any provider, Vossan AI asks for explicit confirmation.{' '}
            <Link to="/ai-setup" className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              Manage AI Setup
            </Link>
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Shield className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              3. Camera &amp; Media Privacy
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            The Posture &amp; Ergonomics mirror processes video strictly on-device in your browser and never uploads camera frames. Photos uploaded to Food Scanner or Style Feedback are compressed client-side and sent only when you press Analyze.
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Lock className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              4. Zero Trackers &amp; Full Portability
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Vossan AI contains zero third-party analytics scripts, zero behavioral tracking pixels, and zero active third-party ad SDKs in Free Local-First mode. You can export or permanently erase your local records at any moment.
          </p>
          <div className="pt-2">
            <Link to="/data">
              <Button variant="secondary" size="sm">
                Open Data Management
              </Button>
            </Link>
          </div>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Shield className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              5. Consent Withdrawal
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Withdrawing AI data-sharing consent blocks future third-party AI transmissions. It does not recall data
            already processed by a provider. Advertising consent is separate from Premium Mode and can be withdrawn
            at any time.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await updatePreferences({ aiDisclosures: {} });
                pushToast({
                  title: 'AI data-sharing consent withdrawn',
                  description: 'Future AI actions will ask again before sending data to a third-party provider.',
                  tone: 'info',
                });
              }}
            >
              Withdraw AI consent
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
            consent: {localState.adConsentState ?? (localState.adConsentGranted ? 'granted' : 'unknown')}.
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <Shield className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
              7. Platform Eligibility &amp; Independent AI Provider Rules
            </h2>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Vossan uses a data-minimizing, region-aware eligibility declaration (country/region and age range — never a date of birth) instead of a universal 18+ lock. Where verified guardian consent or regional rules restrict cloud accounts, sync, community, or external AI features, Vossan preserves local-only browser storage on your device. Third-party AI providers enforce separate terms and eligibility rules independently of Vossan.
          </p>
          <p className="text-xs text-[var(--ink-muted)]" data-testid="privacy-eligibility-status">
            {(() => {
              const decl = data?.preferences.platformEligibility;
              if (!decl) {
                return `Regional eligibility declaration not yet recorded for policy v${PLATFORM_ELIGIBILITY_POLICY_VERSION}.`;
              }
              const rule = getJurisdictionRule(decl.declaredJurisdictionCode);
              const cloudEval = evaluatePlatformEligibility({ declaration: decl, feature: 'cloud_account' });
              return `Declared region: ${rule?.displayName ?? decl.declaredJurisdictionCode} · Cloud eligibility: ${
                cloudEval.allowed ? 'eligible' : cloudEval.status.replace(/_/g, ' ')
              } · Policy v${decl.policyVersion} recorded at ${new Date(decl.declaredAtIso).toLocaleString()}.`;
            })()}
          </p>
        </ChamferPanel>

        <ChamferPanel chamfer="md" className="p-6 space-y-3 md:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[var(--accent-primary)]">
              <FileText className="w-5 h-5 shrink-0" />
              <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                6. Public Policy Center &amp; Consent Controls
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
            </div>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Read the complete plain-language disclosures for every data boundary, optional service, and storage mechanism:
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
