import React, { useMemo, useState } from 'react';
import { Award, Check, CheckCircle2, Flame, Lock, Plus, RotateCcw, Sparkles, Target, Timer, Trash2, Trophy, Wind } from 'lucide-react';
import { toDateKey } from '../../domain/dates';
import {
  ACHIEVEMENT_CATALOG,
  XP_RULES,
  getUnlockedPalettes,
  validateChallengeSafety,
} from '../../domain/gamification';
import { ChallengeCreateSchema } from '../../domain/schemas';
import type { AccentPalette, Challenge, ChallengeScope } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { AdSenseSlot } from '../components/AdSenseSlot';
import { ExperienceCommandDeck } from '../components/ExperienceCommandDeck';
import {
  Button,
  ConfirmDialog,
  Dialog,
  ErrorState,
  Input,
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader, HexBadge, SegmentedGauge } from '../design-system/hud';
import { triggerMicroHaptic } from '../design-system/interactionCraft';
import { playInterfaceSound } from '../design-system/sound';
import { useHudIntensity } from '../design-system/useHudIntensity';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';

const CHALLENGE_SCOPES = ['all', 'daily', 'weekly', 'personal', 'custom'] as const;
const QUEST_TABS = ['active', 'completed', 'starters'] as const;
const ACHIEVEMENT_VIEWS = ['overview', 'activity', 'gallery', 'themes'] as const;
const ACHIEVEMENT_CATS = ['all', 'consistency', 'focus', 'planning', 'reflection', 'goals', 'learning', 'exploration'] as const;

/* -------------------------------------------------------------------------- */
/* Screen 22: Challenges Page (Pinned Cockpit & Architectural Strip Deck)     */
/* -------------------------------------------------------------------------- */
export const ChallengesPage: React.FC = () => {
  const { data, saveChallenge, incrementChallenge, deleteChallenge, pushToast } = useApp();
  const [scopeFilter, setScopeFilter] = useSyncedQueryParam<'all' | ChallengeScope>('scope', CHALLENGE_SCOPES, 'all');
  const [questTab, setQuestTab] = useSyncedQueryParam<'active' | 'completed' | 'starters'>('tab', QUEST_TABS, 'active');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDeleteChallenge, setConfirmDeleteChallenge] = useState<Challenge | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<ChallengeScope>('custom');
  const [category, setCategory] = useState('Consistency');
  const [targetCount, setTargetCount] = useState('5');
  const [xpReward, setXpReward] = useState('80');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!data) return null;

  const activeChallenges = data.challenges.filter((c) => !c.completed);
  const completedChallenges = data.challenges.filter((c) => c.completed);
  const activeVisible = activeChallenges.filter((c) => scopeFilter === 'all' || c.scope === scopeFilter);
  const completedVisible = completedChallenges.filter((c) => scopeFilter === 'all' || c.scope === scopeFilter);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    const safety = validateChallengeSafety(title, description);
    if (!safety.safe) {
      setError(safety.reason ?? 'Challenge violates sustainable safety standards.');
      return;
    }
    const parsed = ChallengeCreateSchema.safeParse({
      title,
      description,
      scope,
      category,
      targetCount: Number(targetCount) || 5,
      xpReward: Number(xpReward) || 75,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check challenge fields.');
      return;
    }
    setSaving(true);
    try {
      await saveChallenge({
        id: `ch-${Date.now()}`,
        ...parsed.data,
        currentCount: 0,
        completed: false,
        startDate: toDateKey(),
        isCustom: true,
      });
      setModalOpen(false);
      setQuestTab('active');
      setTitle('');
      setDescription('');
      triggerMicroHaptic('confirm');
      pushToast({ title: 'Personal challenge created', tone: 'success' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the challenge. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const activeCount = activeChallenges.length;
  const availableXpPool = activeChallenges.reduce((sum, c) => sum + c.xpReward, 0);

  const starterBlueprints: Array<{
    title: string;
    description: string;
    scope: ChallengeScope;
    category: string;
    targetCount: number;
    xpReward: number;
  }> = [
    {
      title: '5-Day Deep Focus Sprint',
      description: 'Complete at least one uninterrupted 25-minute focus block for 5 days.',
      scope: 'weekly',
      category: 'Focus',
      targetCount: 5,
      xpReward: 90,
    },
    {
      title: 'Morning Desk Mobility Week',
      description: 'Log 5 short 10-minute mobility or walk breaks across the week.',
      scope: 'weekly',
      category: 'Movement',
      targetCount: 5,
      xpReward: 75,
    },
    {
      title: 'Evening Reflection Cadence',
      description: 'Capture 3 honest end-of-day planner reflections to sharpen clarity.',
      scope: 'personal',
      category: 'Reflection',
      targetCount: 3,
      xpReward: 60,
    },
    {
      title: 'Zero-Overdue Daily Sweep',
      description: 'Clear or reschedule all morning priority tasks before dinner.',
      scope: 'daily',
      category: 'Planning',
      targetCount: 1,
      xpReward: 40,
    },
  ];

  const handleAddBlueprint = async (bp: (typeof starterBlueprints)[number]) => {
    try {
      await saveChallenge({
        id: `ch-${Date.now()}`,
        ...bp,
        currentCount: 0,
        completed: false,
        startDate: toDateKey(),
        isCustom: true,
      });
      playInterfaceSound('confirm');
      triggerMicroHaptic('confirm');
      pushToast({ title: `Added "${bp.title}"`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not add challenge',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const renderChallengeStrip = (ch: Challenge) => {
    const pct = Math.min(100, Math.round((ch.currentCount / Math.max(1, ch.targetCount)) * 100));
    const accent = ch.completed ? 'var(--signal-emerald)' : 'var(--endfield-accent)';
    const isFinalStep = !ch.completed && ch.currentCount + 1 >= ch.targetCount;

    return (
      <article
        key={ch.id}
        data-completed={ch.completed ? 'true' : 'false'}
        style={{ '--habit-accent': accent } as React.CSSProperties}
        className="vossan-habit-bay group px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3.5"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            <span>{ch.scope}</span>
            <span aria-hidden="true">·</span>
            <span>{ch.category}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--highlight-primary)] font-semibold vossan-tabular">
              +{ch.xpReward} {ch.completed ? 'XP' : 'pending XP'}
            </span>
          </div>
          <h3 className="font-display text-sm sm:text-[15px] font-bold text-[var(--ink-primary)] leading-snug">
            {ch.title}
          </h3>
          {ch.description && (
            <p className="text-xs text-[var(--ink-secondary)] leading-snug line-clamp-1">
              {ch.description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 md:w-[320px] shrink-0">
          <div className="flex-1 min-w-[120px] space-y-1.5">
            <div className="flex items-center justify-between font-mono text-[10.5px] vossan-tabular">
              <span className="text-[var(--ink-secondary)]">
                {ch.currentCount}/{ch.targetCount}
              </span>
              <span className="font-semibold text-[var(--ink-primary)]">{pct}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${ch.title} progress ${pct}%`}
              className="h-[3px] w-full bg-[var(--border-subtle)]/75"
            >
              <div
                className="h-full transition-[width] duration-200"
                style={{ width: `${pct}%`, backgroundColor: accent }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {ch.completed ? (
              <span className="inline-flex items-center gap-1 h-8 px-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--signal-emerald)]">
                <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                <span>Done</span>
              </span>
            ) : (
              <button
                type="button"
                data-testid={`challenge-increment-${ch.id}`}
                onClick={() => {
                  playInterfaceSound('complete');
                  triggerMicroHaptic('confirm');
                  void incrementChallenge(ch);
                }}
                className="vossan-arm-latch h-8 px-3 text-[11px] cursor-pointer whitespace-nowrap"
              >
                {isFinalStep ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                <span>{isFinalStep ? 'Complete' : '+1 Step'}</span>
              </button>
            )}
            {ch.isCustom && (
              <button
                type="button"
                onClick={() => setConfirmDeleteChallenge(ch)}
                aria-label={`Delete challenge ${ch.title}`}
                className="mecha-hit-expand p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0">
      <CommandHeader
        code="CH-01"
        title="Challenges"
        subtitle="Personal sprints & sustainable XP quests"
        telemetryTestId="challenges-telemetry-ribbon"
        telemetry={[
          { label: 'Active', value: activeCount, accentColor: 'var(--endfield-accent)', active: activeCount > 0 },
          { label: 'Pool', value: `+${availableXpPool} XP`, accentColor: 'var(--highlight-primary)', active: availableXpPool > 0 },
        ]}
        actions={
          <button
            type="button"
            data-testid="challenges-new-cta"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="vossan-focal-cta min-h-[28px] px-3.5 py-1 text-[11px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Challenge</span>
          </button>
        }
      />

      {/* Single Pinned Toolbar Line: Active / Completed / Starters Tabs + Quiet Inline Scope Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] shrink-0">
        <SegmentedTabs<'active' | 'completed' | 'starters'>
          ariaLabel="Challenges view"
          active={questTab}
          onChange={setQuestTab}
          items={[
            { id: 'active', label: 'Active' },
            { id: 'completed', label: 'Completed' },
            { id: 'starters', label: 'Starters' },
          ]}
        />

        {questTab !== 'starters' && data.challenges.length > 0 && (
          <div
            className="flex flex-nowrap sm:flex-wrap items-center gap-3 overflow-x-auto max-w-full [scrollbar-width:none]"
            role="group"
            aria-label="Filter challenges by scope"
          >
            {CHALLENGE_SCOPES.map((sc) => {
              const active = scopeFilter === sc;
              return (
                <button
                  key={sc}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    triggerMicroHaptic('tap');
                    setScopeFilter(sc);
                  }}
                  className={`shrink-0 whitespace-nowrap pb-1 font-mono text-[10.5px] uppercase tracking-[0.08em] border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--endfield-accent)] text-[var(--ink-primary)] font-semibold'
                      : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {sc === 'all' ? 'All' : sc}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Single Scrollable Primary Deck */}
      <section
        aria-label="Challenges deck"
        data-testid="challenges-primary-stage"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 space-y-2.5"
      >
        {questTab === 'starters' ? (
          <div className="space-y-2.5">
            <p className="text-xs text-[var(--ink-muted)]">
              Pick a balanced starter sprint to deploy straight to your active deck.
            </p>
            {starterBlueprints.map((bp) => (
              <div
                key={bp.title}
                style={{ '--habit-accent': 'var(--endfield-accent)' } as React.CSSProperties}
                className="vossan-habit-bay px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.08em]">
                    <span className="text-[var(--endfield-accent)]">{bp.scope}</span>
                    <span className="text-[var(--ink-muted)]">·</span>
                    <span className="text-[var(--ink-secondary)]">{bp.category}</span>
                    <span className="text-[var(--ink-muted)]">·</span>
                    <span className="text-[var(--highlight-primary)] font-semibold vossan-tabular">+{bp.xpReward} pending XP</span>
                  </div>
                  <h2 className="font-display text-sm sm:text-[15px] font-bold text-[var(--ink-primary)] leading-snug">
                    {bp.title}
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] leading-snug">{bp.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void handleAddBlueprint(bp);
                    setQuestTab('active');
                  }}
                  className="vossan-arm-latch h-8 px-3.5 text-[11px] shrink-0 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Deploy ({bp.targetCount}×)</span>
                </button>
              </div>
            ))}
          </div>
        ) : questTab === 'completed' ? (
          completedVisible.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="font-display text-base font-bold text-[var(--ink-primary)]">
                No completed challenges yet
              </p>
              <p className="text-xs text-[var(--ink-muted)] max-w-md mx-auto">
                Finish an active sprint to lock in its XP reward and archive it here.
              </p>
              {scopeFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setScopeFilter('all')}
                  className="inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer pt-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  Show all scopes
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5 pb-1">{completedVisible.map(renderChallengeStrip)}</div>
          )
        ) : activeVisible.length === 0 ? (
          <div className="py-4 max-w-3xl mx-auto space-y-4">
            {activeChallenges.length > 0 && scopeFilter !== 'all' ? (
              <div className="py-8 text-center space-y-2.5">
                <p className="font-display text-base font-bold text-[var(--ink-primary)]">
                  No {scopeFilter} challenges active
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">
                  You have {activeChallenges.length} active challenge{activeChallenges.length === 1 ? '' : 's'} in other scopes.
                </p>
                <button
                  type="button"
                  onClick={() => setScopeFilter('all')}
                  className="vossan-arm-latch h-8 px-3.5 text-[11px] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Show All Scopes</span>
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                    Starter Sprints
                  </p>
                  <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                    Deploy a starter challenge or create your own
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {starterBlueprints.map((bp, idx) => (
                    <button
                      key={bp.title}
                      type="button"
                      data-testid={`challenge-starter-${idx}`}
                      onClick={() => void handleAddBlueprint(bp)}
                      style={{ '--habit-accent': 'var(--endfield-accent)' } as React.CSSProperties}
                      className="vossan-habit-bay text-left px-3.5 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <span className="block font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--highlight-primary)]">
                          {bp.scope} · +{bp.xpReward} pending XP
                        </span>
                        <span className="block font-display text-sm font-semibold text-[var(--ink-primary)] truncate">
                          {bp.title}
                        </span>
                        <span className="block text-[11px] text-[var(--ink-muted)] line-clamp-1">
                          {bp.description}
                        </span>
                      </div>
                      <Plus className="w-4 h-4 text-[var(--endfield-accent)] shrink-0" />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 pb-1">{activeVisible.map(renderChallengeStrip)}</div>
        )}

        <AdSenseSlot placementId="challenges_banner" />
      </section>

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title="Create Custom Challenge">
        <form onSubmit={handleCreate} className="space-y-4">
          {error && <ErrorState message={error} />}
          <Input label="Challenge title" placeholder="e.g., Read 10 pages for 7 mornings" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <TextArea label="Description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid sm:grid-cols-3 gap-3">
            <Select
              label="Scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as ChallengeScope)}
              options={[
                { value: 'daily', label: 'Daily' },
                { value: 'weekly', label: 'Weekly' },
                { value: 'personal', label: 'Personal' },
                { value: 'custom', label: 'Custom' },
              ]}
            />
            <Input label="Target count" type="number" min={1} max={100} value={targetCount} onChange={(e) => setTargetCount(e.target.value)} />
            <Input label="XP Reward" type="number" min={10} max={500} value={xpReward} onChange={(e) => setXpReward(e.target.value)} />
          </div>
          <Input label="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Creating...' : 'Create Challenge'}</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteChallenge)}
        title="Delete this challenge?"
        description={`"${confirmDeleteChallenge?.title ?? ''}" and its logged progress will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete challenge"
        onConfirm={() => {
          const challenge = confirmDeleteChallenge;
          setConfirmDeleteChallenge(null);
          if (challenge) void deleteChallenge(challenge.id, true);
        }}
        onCancel={() => setConfirmDeleteChallenge(null)}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 23: Achievements, Levels & Signal Palette Rewards                   */
/* -------------------------------------------------------------------------- */
const PALETTE_META: Array<{ id: AccentPalette; name: string; swatch: string; unlockHint: string }> = [
  { id: 'pine', name: 'Aerospace Cobalt', swatch: '#2E8BFF', unlockHint: 'Default Vossan AI aerospace cobalt' },
  { id: 'cobalt', name: 'Cryo Vector', swatch: '#2CE8FF', unlockHint: 'Unlock via Deep Work Hour or Level 3' },
  { id: 'sage', name: 'Bio-Jade Signal', swatch: '#10E89A', unlockHint: 'Unlock via Steady Cadence or Level 5' },
  { id: 'slate', name: 'Titanium White', swatch: '#F0F6FF', unlockHint: 'Unlock via Summit Reached or Level 7' },
];

export const AchievementsPage: React.FC = () => {
  const {
    data,
    levelInfo,
    xpSummary,
    setAccent,
    updateProfile,
    pushToast,
  } = useApp();
  const [catFilter, setCatFilter] = useSyncedQueryParam<(typeof ACHIEVEMENT_CATS)[number]>('cat', ACHIEVEMENT_CATS, 'all');
  const [view, setView] = useSyncedQueryParam<(typeof ACHIEVEMENT_VIEWS)[number]>('view', ACHIEVEMENT_VIEWS, 'overview');
  const [firstAchievementsView] = useState(() => {
    try {
      if (window.sessionStorage.getItem('vossan:achievements-sheen')) return false;
      window.sessionStorage.setItem('vossan:achievements-sheen', '1');
      return true;
    } catch {
      return false;
    }
  });
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);

  const achievementsUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'achievements',
            title: 'Progression',
            subtitle: `LV ${levelInfo.level} · ${levelInfo.title}`,
            summary: [
              { label: 'Permanent XP', value: String(xpSummary.committedXp), accent: 'cyan' as const },
              {
                label: 'Unlocked',
                value: `${data.userAchievements.length}/${ACHIEVEMENT_CATALOG.length}`,
                accent: 'amber' as const,
              },
            ],
            groups: [
              {
                id: 'achievement-views',
                title: 'Sections',
                items: (
                  [
                    ['overview', 'Standing'],
                    ['activity', 'XP Ledger'],
                    ['gallery', 'Gallery'],
                    ['themes', 'Palettes'],
                  ] as const
                ).map(([id, label]) => ({
                  id: `ach-view-${id}`,
                  kind: 'action' as const,
                  label,
                  active: view === id,
                  icon:
                    id === 'overview'
                      ? ('compass' as const)
                      : id === 'activity'
                        ? ('barChart' as const)
                        : id === 'gallery'
                          ? ('archive' as const)
                          : ('palette' as const),
                  onSelect: () => setView(id),
                })),
              },
            ],
          }
        : null,
    [data, levelInfo, xpSummary, view, setView],
  );
  useRegisterContextualUtility(achievementsUtilityConfig);

  if (!data) return null;

  const unlockedMap = new Map(data.userAchievements.map((u) => [u.id, u.unlockedAt]));
  const unlockedPalettes = getUnlockedPalettes(data.userAchievements, levelInfo.level);
  const filtered = ACHIEVEMENT_CATALOG.filter((a) => catFilter === 'all' || a.category === catFilter);

  const equipBadge = async (badgeId: string) => {
    playInterfaceSound('confirm');
    triggerMicroHaptic('confirm');
    await updateProfile({ equippedBadgeId: badgeId });
    pushToast({ title: 'Profile badge equipped', tone: 'success' });
  };

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0">
      <CommandHeader
        code="PR-01"
        title="Progression"
        subtitle="Levels, XP ledger & milestone unlocks"
        telemetryTestId="achievements-telemetry-ribbon"
        telemetry={[
          {
            label: 'Unlocked',
            value: `${data.userAchievements.length}/${ACHIEVEMENT_CATALOG.length}`,
            accentColor: 'var(--signal-emerald)',
            active: data.userAchievements.length > 0,
          },
          {
            label: 'Palettes',
            value: `${unlockedPalettes.length}/4`,
            accentColor: 'var(--endfield-accent)',
            active: unlockedPalettes.length > 1,
          },
        ]}
      />

      {/* Single Pinned View & Category Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] shrink-0">
        <SegmentedTabs<'overview' | 'activity' | 'gallery' | 'themes'>
          ariaLabel="Progression section"
          active={view}
          onChange={setView}
          items={[
            { id: 'overview', label: 'Standing' },
            { id: 'activity', label: 'XP Ledger' },
            { id: 'gallery', label: 'Gallery' },
            { id: 'themes', label: 'Palettes' },
          ]}
        />

        {view === 'gallery' && (
          <div
            className="flex flex-nowrap sm:flex-wrap items-center gap-3 overflow-x-auto max-w-full [scrollbar-width:none]"
            role="group"
            aria-label="Filter milestones by category"
          >
            {ACHIEVEMENT_CATS.map((c) => {
              const selected = catFilter === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    triggerMicroHaptic('tap');
                    setCatFilter(c);
                  }}
                  className={`shrink-0 whitespace-nowrap pb-1 font-mono text-[10px] uppercase tracking-[0.08em] border-b-2 transition-colors cursor-pointer ${
                    selected
                      ? 'border-[var(--endfield-accent)] text-[var(--ink-primary)] font-semibold'
                      : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {c === 'all' ? 'All' : c}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Single Scrollable Main Stage */}
      <section
        aria-label="Progression workspace"
        data-testid="achievements-primary-stage"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1"
      >
        {/* Standing Overview */}
        {view === 'overview' && (
          <div className="flex flex-col gap-4 pb-2">
            <ExperienceCommandDeck view="overview" />

            {/* Asymmetric 7:5 Standing Deck */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2 border-t border-[var(--border-subtle)]">
              <section className="lg:col-span-7 space-y-2.5 min-w-0">
                <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                    Next Unlockable Badges
                  </h2>
                  <button
                    type="button"
                    onClick={() => setView('gallery')}
                    className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
                  >
                    Open Gallery →
                  </button>
                </div>
                <div className="space-y-2">
                  {ACHIEVEMENT_CATALOG.filter((a) => !unlockedMap.has(a.id))
                    .slice(0, 4)
                    .map((ach) => {
                      let current = 0;
                      let target = 1;
                      if (ach.id === 'first-habit' || ach.id === 'habit-ten') {
                        current = data.habitLogs.filter((log) => log.completed).length;
                        target = ach.id === 'habit-ten' ? 10 : 1;
                      } else if (ach.id === 'first-focus' || ach.id === 'focus-hour') {
                        const sessions = data.focusSessions.filter((session) => session.completed && session.mode !== 'break');
                        current = ach.id === 'focus-hour'
                          ? sessions.reduce((sum, session) => sum + session.durationMinutes, 0)
                          : sessions.length;
                        target = ach.id === 'focus-hour' ? 60 : 1;
                      } else if (ach.id === 'planner-five') {
                        current = data.tasks.filter((task) => task.completed).length;
                        target = 5;
                      } else if (ach.id === 'first-reflection') current = data.reflections.length;
                      else if (ach.id === 'goal-finisher') current = data.goals.filter((goal) => goal.status === 'completed').length;
                      else if (ach.id === 'social-practice') current = data.socialSessions.length;
                      else if (ach.id === 'calm-breath') current = data.breathingSessions.length;
                      else if (ach.id === 'movement-mover') {
                        current = data.workoutSessions.length;
                        target = 3;
                      } else if (ach.id === 'challenge-champion') current = data.challenges.filter((challenge) => challenge.completed).length;
                      const progress = Math.min(100, Math.round((current / target) * 100));
                      return (
                        <div
                          key={ach.id}
                          style={{ '--habit-accent': 'var(--endfield-accent)' } as React.CSSProperties}
                          className="vossan-habit-bay px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <HexBadge size={28} active={false} color="var(--endfield-accent)">
                              <Award className="w-3.5 h-3.5" />
                            </HexBadge>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline gap-2">
                                <p className="font-display text-sm font-semibold text-[var(--ink-primary)] truncate">
                                  {ach.title}
                                </p>
                                <span className="font-mono text-[10px] font-semibold vossan-tabular text-[var(--highlight-primary)] shrink-0">
                                  +{ach.xpReward} XP
                                </span>
                              </div>
                              <p className="text-xs text-[var(--ink-secondary)] line-clamp-1 mt-0.5">
                                {ach.unlockConditionText}
                              </p>
                            </div>
                          </div>
                          <div className="w-24 shrink-0 space-y-1">
                            <div className="flex items-center justify-between font-mono text-[9.5px] vossan-tabular text-[var(--ink-muted)]">
                              <span>{Math.min(current, target)}/{target}</span>
                              <span>{progress}%</span>
                            </div>
                            <div className="h-[3px] w-full bg-[var(--border-subtle)]/75" aria-hidden="true">
                              <div
                                className="h-full bg-[var(--endfield-accent)]"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>

              <aside className="lg:col-span-5 lg:border-l lg:border-[var(--border-subtle)]/75 lg:pl-5 space-y-2.5 min-w-0">
                <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                    XP Rewards
                  </h2>
                  <button
                    type="button"
                    onClick={() => setView('activity')}
                    className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
                  >
                    Full Ledger →
                  </button>
                </div>
                <ul className="divide-y divide-[var(--border-subtle)]/70">
                  {[
                    { source: 'Focus Session', reward: `+${XP_RULES.focusSessionComplete} XP`, icon: Timer, accent: '#2CE8FF' },
                    { source: 'Movement', reward: `+${XP_RULES.workoutComplete} XP`, icon: Flame, accent: '#FF4D1F' },
                    { source: 'Habit Check-In', reward: `+${XP_RULES.habitComplete} XP`, icon: CheckCircle2, accent: '#0EE89A' },
                    { source: 'Planner Task', reward: `+${XP_RULES.taskComplete} XP`, icon: Target, accent: '#2575FF' },
                    { source: 'Reflection', reward: `+${XP_RULES.reflectionWritten} XP`, icon: Sparkles, accent: '#10E89A' },
                    { source: 'Breathing Reset', reward: `+${XP_RULES.breathingSessionComplete} XP`, icon: Wind, accent: '#67D9FF' },
                  ].map(({ source, reward, icon: ActionIcon, accent }) => (
                    <li key={source} className="py-2 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <ActionIcon className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} aria-hidden="true" />
                        <span className="text-xs font-medium text-[var(--ink-primary)] truncate">{source}</span>
                      </span>
                      <span className="font-mono text-[11px] font-semibold vossan-tabular text-[var(--highlight-primary)] shrink-0">
                        {reward}
                      </span>
                    </li>
                  ))}
                </ul>
              </aside>
            </div>
          </div>
        )}

        {view === 'activity' && (
          <div className="pb-2">
            <ExperienceCommandDeck view="activity" />
          </div>
        )}

        {/* Signal Palettes Vault */}
        {view === 'themes' && (
          <div className="space-y-5 pb-2">
            <section className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                  Signal Palettes
                </h2>
                <span className="font-mono text-[10.5px] vossan-tabular text-[var(--ink-muted)]">
                  {unlockedPalettes.length}/4 unlocked
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {PALETTE_META.map((pal) => {
                  const unlocked = unlockedPalettes.includes(pal.id);
                  const active = data.preferences.accent === pal.id;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        playInterfaceSound('toggle');
                        triggerMicroHaptic('detent');
                        setAccent(pal.id);
                      }}
                      style={{ '--habit-accent': unlocked ? pal.swatch : 'var(--border-strong)' } as React.CSSProperties}
                      data-completed={active ? 'true' : 'false'}
                      className={`vossan-habit-bay text-left p-3.5 flex flex-col justify-between gap-2.5 ${
                        unlocked ? 'cursor-pointer' : 'opacity-55 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-3.5 h-3.5 border border-[var(--border-strong)] shrink-0" style={{ backgroundColor: pal.swatch }} />
                          <p className="font-display text-sm font-semibold text-[var(--ink-primary)] truncate">{pal.name}</p>
                        </div>
                        {!unlocked ? (
                          <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                        ) : active ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--signal-emerald)] shrink-0" />
                        ) : null}
                      </div>
                      <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">{pal.unlockHint}</p>
                      <div className="h-[3px] w-full bg-[var(--border-subtle)]/75 overflow-hidden">
                        <div
                          className="h-full"
                          style={{ width: unlocked ? '100%' : '28%', backgroundColor: pal.swatch, opacity: unlocked ? 1 : 0.45 }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2 border-t border-[var(--border-subtle)]">
              <section className="lg:col-span-7 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                    Live Signal Preview
                  </h2>
                  <span className="font-mono text-[10.5px] text-[var(--endfield-accent)]">
                    {PALETTE_META.find((p) => p.id === data.preferences.accent)?.name ?? 'Aerospace Cobalt'}
                  </span>
                </div>
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between font-mono text-[10px] vossan-tabular text-[var(--ink-muted)]">
                    <span>LEVEL PROGRESS</span>
                    <span>{levelInfo.progressPercent}%</span>
                  </div>
                  <SegmentedGauge percent={Math.max(35, levelInfo.progressPercent)} segments={20} height={6} label="Active palette gauge preview" />
                </div>
              </section>

              <aside className="lg:col-span-5 lg:border-l lg:border-[var(--border-subtle)]/75 lg:pl-5 space-y-2.5">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                  Unlock Roadmap
                </h2>
                <div className="divide-y divide-[var(--border-subtle)]/75">
                  {[
                    { name: 'Cryo Vector', targetLevel: 3, swatch: '#2CE8FF', alt: 'Or unlock Deep Work Hour' },
                    { name: 'Bio-Jade Signal', targetLevel: 5, swatch: '#10E89A', alt: 'Or unlock Steady Cadence' },
                    { name: 'Titanium White', targetLevel: 7, swatch: '#F0F6FF', alt: 'Or unlock Summit Reached' },
                  ].map((tier) => {
                    const pct = Math.min(100, Math.round((levelInfo.level / tier.targetLevel) * 100));
                    return (
                      <div key={tier.name} className="py-2.5 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 font-medium text-[var(--ink-primary)]">
                            <span className="w-2.5 h-2.5 border border-[var(--border-strong)]" style={{ backgroundColor: tier.swatch }} />
                            {tier.name}
                          </span>
                          <span className="font-mono text-[10px] vossan-tabular text-[var(--ink-muted)]">
                            LV {Math.min(levelInfo.level, tier.targetLevel)}/{tier.targetLevel}
                          </span>
                        </div>
                        <div className="h-[3px] w-full bg-[var(--border-subtle)]/75" aria-hidden="true">
                          <div className="h-full" style={{ width: `${pct}%`, backgroundColor: tier.swatch }} />
                        </div>
                        <p className="text-[10.5px] text-[var(--ink-muted)]">{tier.alt}</p>
                      </div>
                    );
                  })}
                </div>
              </aside>
            </div>
          </div>
        )}

        {/* Achievement Gallery — Sharp Unlocked vs Calm Locked Matte Grid */}
        {view === 'gallery' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pb-2" data-testid="achievements-milestone-grid">
            {filtered.map((ach) => {
              const unlockedAt = unlockedMap.get(ach.id);
              const isEquipped = data.profile.equippedBadgeId === ach.id;
              return (
                <article
                  key={ach.id}
                  data-completed={unlockedAt ? 'true' : 'false'}
                  style={{ '--habit-accent': unlockedAt ? 'var(--signal-emerald)' : 'var(--border-strong)' } as React.CSSProperties}
                  className="vossan-habit-bay px-3.5 py-3 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.08em]">
                      <span className="text-[var(--ink-muted)]">{ach.category}</span>
                      <span
                        className={`font-semibold vossan-tabular ${
                          unlockedAt ? 'text-[var(--signal-emerald)]' : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        +{ach.xpReward} XP
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <HexBadge
                        size={28}
                        active={Boolean(unlockedAt)}
                        color={unlockedAt ? 'var(--signal-emerald)' : 'var(--border-strong)'}
                        className={unlockedAt && firstAchievementsView && hudIntensity.level !== 'minimal' ? 'hud-badge-sheen' : ''}
                      >
                        {unlockedAt ? <Trophy className="w-3.5 h-3.5" /> : <Lock className="w-3 h-3 text-[var(--ink-muted)]" />}
                      </HexBadge>
                      <h3
                        className={`font-display text-sm font-semibold leading-snug ${
                          unlockedAt ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {ach.title}
                      </h3>
                    </div>
                    <p className="text-xs text-[var(--ink-secondary)] leading-snug line-clamp-2">{ach.description}</p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] gap-2 pt-1.5 border-t border-[var(--border-subtle)]/60">
                    <span className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                      {unlockedAt ? `Unlocked ${unlockedAt.slice(0, 10)}` : ach.unlockConditionText}
                    </span>
                    {unlockedAt && (
                      <button
                        type="button"
                        onClick={() => void equipBadge(ach.id)}
                        className={`font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer shrink-0 ${
                          isEquipped
                            ? 'text-[var(--signal-emerald)] font-semibold'
                            : 'text-[var(--endfield-accent)] hover:underline'
                        }`}
                      >
                        {isEquipped ? 'Equipped' : 'Equip'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
