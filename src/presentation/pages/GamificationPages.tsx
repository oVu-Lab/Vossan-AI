import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Flame, Lock, Plus, Sparkles, Target, Timer, Trash2, Trophy, Wind } from 'lucide-react';
import { toDateKey } from '../../domain/dates';
import {
  ACHIEVEMENT_CATALOG,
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
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { ChamferPanel, HexBadge, SegmentedGauge, TelemetryMetric, TelemetryRibbon } from '../design-system/hud';
import { HudPanel } from '../design-system/HudPanel';
import { playInterfaceSound } from '../design-system/sound';
import { useHudIntensity } from '../design-system/useHudIntensity';

/* -------------------------------------------------------------------------- */
/* Screen 22: Challenges Page                                                 */
/* -------------------------------------------------------------------------- */
export const ChallengesPage: React.FC = () => {
  const { data, services, saveChallenge, incrementChallenge, deleteChallenge, pushToast } = useApp();
  const [scopeFilter, setScopeFilter] = useState<'all' | ChallengeScope>('all');
  const [questTab, setQuestTab] = useState<'active' | 'starters'>('active');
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

  const visible = data.challenges.filter((c) => scopeFilter === 'all' || c.scope === scopeFilter);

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
      setTitle('');
      setDescription('');
      pushToast({ title: 'Personal challenge created', tone: 'success' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the challenge. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const activeCount = data.challenges.filter((c) => !c.completed).length;
  const completedCount = data.challenges.filter((c) => c.completed).length;
  const availableXpPool = data.challenges.filter((c) => !c.completed).reduce((sum, c) => sum + c.xpReward, 0);
  const avgCompletionPct =
    data.challenges.length > 0
      ? Math.round(
          data.challenges.reduce(
            (sum, c) => sum + Math.min(100, (c.currentCount / Math.max(1, c.targetCount)) * 100),
            0,
          ) / data.challenges.length,
        )
      : 0;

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
      pushToast({ title: `Added "${bp.title}"`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not add challenge',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Challenges"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedTabs
              active={scopeFilter}
              onChange={setScopeFilter}
              items={[
                { id: 'all', label: 'All' },
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'personal', label: 'Personal' },
                { id: 'custom', label: 'Custom' },
              ]}
            />
            <Button size="sm" onClick={() => { setError(null); setModalOpen(true); }}>
              <Plus className="w-3.5 h-3.5" />
              New Challenge
            </Button>
          </div>
        }
      />

      <TelemetryRibbon
        testId="challenges-telemetry-ribbon"
        items={[
          {
            label: 'Active Quests',
            value: activeCount,
            accentColor: 'var(--accent-primary)',
            active: activeCount > 0,
          },
          {
            label: 'Completed',
            value: completedCount,
            note: `of ${data.challenges.length}`,
            accentColor: 'var(--signal-emerald)',
            active: completedCount > 0,
          },
          {
            label: 'XP Available',
            value: `+${availableXpPool}`,
            accentColor: 'var(--highlight-primary)',
            active: availableXpPool > 0,
          },
          {
            label: 'Quest Progress',
            value: `${avgCompletionPct}%`,
            accentColor: 'var(--signal-teal)',
            active: avgCompletionPct > 0,
          },
        ]}
      />

      {/* Unified Tabbed Quest Operations Hero Bay: Active | Starter Quests */}
      <HudPanel
        code="CH-01"
        title={questTab === 'active' ? 'Active Quests' : 'Starter Quests'}
        hero
        watermark="CH"
        actions={
          <SegmentedTabs<'active' | 'starters'>
            ariaLabel="Challenges view"
            active={questTab}
            onChange={setQuestTab}
            items={[
              { id: 'active', label: `Active (${visible.length})` },
              { id: 'starters', label: `Starter Quests (${starterBlueprints.length})` },
            ]}
          />
        }
      >
        {questTab === 'starters' ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {starterBlueprints.map((bp) => (
              <div
                key={bp.title}
                className="chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] hover:border-[var(--accent-primary)] transition-colors p-3 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1.5 font-mono text-[10px] uppercase">
                    <span className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                      {bp.scope} · {bp.category}
                    </span>
                    <span className="text-[var(--highlight-primary)] font-semibold">+{bp.xpReward} XP</span>
                  </div>
                  <p className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)] leading-snug">{bp.title}</p>
                  <p className="text-[11px] text-[var(--ink-secondary)] leading-snug line-clamp-2">{bp.description}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    void handleAddBlueprint(bp);
                    setQuestTab('active');
                  }}
                >
                  <Plus className="w-3 h-3" />
                  Add ({bp.targetCount}×)
                </Button>
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="mecha-empty-bay px-4 py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Flame className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <p className="text-xs text-[var(--ink-secondary)]">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] mr-2">CH-00 // STANDBY</span>
                No challenges yet. Pick a Starter Quest or create a custom quest.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setQuestTab('starters')}>
              Browse Starter Quests
            </Button>
          </div>
        ) : (
          <div
            className={`grid ${
              visible.length === 1
                ? 'grid-cols-1'
                : visible.length === 2
                  ? 'grid-cols-1 md:grid-cols-2'
                  : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
            } gap-2.5 items-stretch`}
          >
            {visible.map((ch) => {
              const pct = Math.min(100, Math.round((ch.currentCount / Math.max(1, ch.targetCount)) * 100));
              const isSingle = visible.length === 1;
              return (
                <ChamferPanel
                  as="article"
                  key={ch.id}
                  chamfer="md"
                  accentTop
                  accentColor={ch.completed ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                  interactive
                  className={`p-3.5 flex ${
                    isSingle ? 'flex-col md:flex-row md:items-center md:justify-between gap-4' : 'flex-col justify-between gap-2.5'
                  }`}
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                        {ch.scope} · {ch.category} ·{' '}
                        <span className="text-[var(--highlight-primary)] font-semibold">
                          +{ch.xpReward} {ch.completed ? 'XP' : 'pending XP'}
                        </span>
                      </p>
                      {ch.isCustom && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteChallenge(ch)}
                          aria-label={`Delete challenge ${ch.title}`}
                          className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <h3 className="font-display text-base font-semibold text-[var(--ink-primary)] leading-snug">{ch.title}</h3>
                    <p className="text-xs text-[var(--ink-secondary)] line-clamp-2 leading-relaxed">{ch.description}</p>
                  </div>

                  <div className={`space-y-2.5 ${isSingle ? 'md:w-72 shrink-0' : ''}`}>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-[var(--ink-secondary)]">
                        Progress: {ch.currentCount}/{ch.targetCount}
                      </span>
                      <span className="text-[var(--ink-primary)] font-semibold">{pct}%</span>
                    </div>
                    <SegmentedGauge
                      percent={pct}
                      segments={14}
                      height={6}
                      color={ch.completed ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                      label={`${ch.title} progress`}
                    />
                    <div className="flex items-center justify-between pt-1">
                      {ch.completed ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--signal-emerald)]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completed {ch.completedAt ?? ''}
                        </span>
                      ) : (
                        <Button size="sm" variant="secondary" onClick={() => incrementChallenge(ch)}>
                          Log Progress (+1)
                        </Button>
                      )}
                    </div>
                  </div>
                </ChamferPanel>
              );
            })}
          </div>
        )}
      </HudPanel>

      <AdSenseSlot placementId="challenges_banner" />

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
  { id: 'cobalt', name: 'Indigo Vector', swatch: '#818CF8', unlockHint: 'Unlock via Deep Work Hour or Level 3' },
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
  const [catFilter, setCatFilter] = useState('all');
  const [view, setView] = useState<'overview' | 'activity' | 'gallery' | 'themes'>('overview');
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
    [data, levelInfo, xpSummary, view],
  );
  useRegisterContextualUtility(achievementsUtilityConfig);

  if (!data) return null;

  const unlockedMap = new Map(data.userAchievements.map((u) => [u.id, u.unlockedAt]));
  // Palettes unlock strictly on permanent committed level & permanently unlocked achievements
  const unlockedPalettes = getUnlockedPalettes(data.userAchievements, levelInfo.level);

  const filtered = ACHIEVEMENT_CATALOG.filter((a) => catFilter === 'all' || a.category === catFilter);

  const equipBadge = async (badgeId: string) => {
    playInterfaceSound('confirm');
    await updateProfile({ equippedBadgeId: badgeId });
    pushToast({ title: 'Profile badge equipped', tone: 'success' });
  };

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Progression"
        actions={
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
        }
      />

      {/* 4-Zone Experience Command Deck */}
      {view === 'overview' && (
        <div className="flex flex-col gap-2.5 lg:min-h-0 lg:flex-1">
          <div className="shrink-0"><ExperienceCommandDeck view="overview" /></div>

          {/* Lower Standing Deck: Next Achievable Badges (7 cols) + XP Reward Schedule (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            <ChamferPanel chamfer="md" trackPointer className="lg:col-span-7 p-3.5 flex flex-col justify-between gap-2.5">
              <div className="space-y-2">
                <SectionHeader
                  title="Next Badges"
                  subtitle={`${data.userAchievements.length}/${ACHIEVEMENT_CATALOG.length} unlocked`}
                  action={
                    <button
                      type="button"
                      onClick={() => setView('gallery')}
                      className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                    >
                      Open Gallery →
                    </button>
                  }
                />
                <div className="grid sm:grid-cols-2 gap-2">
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
                        className="group mecha-frame mecha-frame-interactive mecha-cut-xs relative overflow-hidden p-2.5 flex flex-col justify-between gap-2"
                      >
                        <span aria-hidden="true" className="mecha-facet-glint" />
                        <div className="relative z-10 flex items-start gap-2.5">
                          {/* Sculpted Hexagonal Obsidian Emblem Socket */}
                          <span
                            aria-hidden="true"
                            className="mecha-hex-socket shrink-0 w-9 h-9 p-[1.5px] bg-gradient-to-br from-[rgba(226,238,255,0.46)] via-[rgba(120,138,165,0.22)] to-[rgba(44,232,255,0.34)] flex items-center justify-center"
                          >
                            <span className="mecha-hex-socket w-full h-full bg-[#06080D] dark:bg-[#05070B] flex items-center justify-center text-[#2CE8FF]">
                              <Award className="w-4 h-4" />
                            </span>
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[var(--ink-muted)] truncate">
                                {ach.category}
                              </span>
                              <span
                                className="px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[var(--highlight-primary)] bg-[var(--highlight-soft)] border border-[var(--highlight-primary)]/40 shrink-0"
                                style={{ clipPath: 'polygon(4px 0, 100% 0, 100% 100%, 0 100%, 0 4px)' }}
                              >
                                +{ach.xpReward} XP
                              </span>
                            </div>
                            <p className="font-display text-xs sm:text-[13px] font-bold text-[var(--ink-primary)] truncate mt-0.5">
                              {ach.title}
                            </p>
                            <p className="text-[11px] text-[var(--ink-secondary)] leading-snug line-clamp-2 mt-0.5">
                              {ach.unlockConditionText}
                            </p>
                          </div>
                        </div>
                        <div className="relative z-10 space-y-1 pt-1 border-t border-[var(--border-subtle)]">
                          <div className="flex items-center justify-between font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)]">
                            <span>PROGRESS</span>
                            <span className="text-[var(--ink-secondary)] font-semibold">
                              {Math.min(current, target)}/{target}
                            </span>
                          </div>
                          <SegmentedGauge percent={progress} segments={10} height={6} label={`${ach.title} progress ${progress}%`} />
                        </div>
                      </div>
                    );
                    })}
                </div>
              </div>
            </ChamferPanel>

            <ChamferPanel chamfer="md" trackPointer className="lg:col-span-5 p-3.5 flex flex-col justify-between gap-2.5">
              <div className="space-y-2">
                <SectionHeader title="XP Rewards" />
                <ul className="grid grid-cols-2 gap-2 text-xs font-mono">
                  {[
                    { source: 'Focus Session', reward: '+25 XP', icon: Timer, accent: '#2CE8FF' },
                    { source: 'Movement', reward: '+30 XP', icon: Flame, accent: '#FF4D1F' },
                    { source: 'Habit Check-In', reward: '+15 XP', icon: CheckCircle2, accent: '#0EE89A' },
                    { source: 'Planner Task', reward: '+10 XP', icon: Target, accent: '#2575FF' },
                    { source: 'Reflection', reward: '+20 XP', icon: Sparkles, accent: '#A78BFA' },
                    { source: 'Breathing Reset', reward: '+15 XP', icon: Wind, accent: '#67D9FF' },
                  ].map(({ source, reward, icon: ActionIcon, accent }) => (
                    <li
                      key={source}
                      className="group mecha-recess-bay relative overflow-hidden pl-3 pr-2.5 py-2 flex items-center justify-between gap-1.5 transition-colors hover:border-[var(--accent-hover)]"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-0 top-1 bottom-1 w-[3px] transition-shadow duration-150 group-hover:shadow-[0_0_8px_currentColor]"
                        style={{ backgroundColor: accent, color: accent }}
                      />
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ActionIcon className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} aria-hidden="true" />
                        <span className="text-[11px] text-[var(--ink-primary)] font-sans font-medium truncate">
                          {source}
                        </span>
                      </span>
                      <span
                        className="px-1.5 py-0.5 text-[10px] font-bold shrink-0 tabular-nums text-[var(--highlight-primary)] bg-[var(--highlight-soft)]"
                        style={{ clipPath: 'polygon(4px 0, 100% 0, 100% 100%, 0 100%, 0 4px)' }}
                      >
                        {reward}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => setView('activity')}
                className="w-full text-center font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline pt-1 border-t border-[var(--border-subtle)] cursor-pointer"
              >
                Full XP Ledger →
              </button>
            </ChamferPanel>
          </div>
        </div>
      )}
      {view === 'activity' && <ExperienceCommandDeck view="activity" />}

      {/* Unlockable Signal Palettes */}
      {view === 'themes' && (
        <div className="space-y-3">
          <ChamferPanel chamfer="md" accentTop className="p-3.5 space-y-2.5">
            <SectionHeader title="Signal Palettes" />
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
                      setAccent(pal.id);
                    }}
                    className={`text-left p-3 chamfer-xs border transition-colors flex flex-col justify-between gap-2 ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : unlocked
                          ? 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hud-interactive cursor-pointer'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-4 h-4 chamfer-xs border border-white/15 shrink-0" style={{ backgroundColor: pal.swatch }} />
                        <p className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)] truncate">{pal.name}</p>
                      </div>
                      {!unlocked ? (
                        <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                      ) : active ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                      ) : null}
                    </div>
                    <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">{pal.unlockHint}</p>
                    <div className="h-1 w-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full"
                        style={{ width: unlocked ? '100%' : '28%', backgroundColor: pal.swatch, opacity: unlocked ? 1 : 0.45 }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </ChamferPanel>

          {/* Live Signal Telemetry Preview & Unlock Roadmap */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            <ChamferPanel chamfer="md" brackets className="lg:col-span-7 p-3.5 space-y-3">
              <SectionHeader
                title="Live HUD Signal Preview"
                subtitle={`Active signal: ${PALETTE_META.find((p) => p.id === data.preferences.accent)?.name ?? 'Glacier Cyan'}`}
              />
              <div className="grid sm:grid-cols-3 gap-2">
                <TelemetryMetric label="Primary Signal" value="ACTIVE" />
                <TelemetryMetric label="Standing Level" value={`LV ${levelInfo.level}`} detail={levelInfo.title} />
                <TelemetryMetric
                  label="Palettes Owned"
                  value={`${unlockedPalettes.length}/4`}
                  progress={Math.round((unlockedPalettes.length / 4) * 100)}
                />
              </div>
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between font-mono text-[10px] text-[var(--ink-muted)]">
                  <span>CALIBRATED ENERGY GAUGE PREVIEW</span>
                  <span>{levelInfo.progressPercent}%</span>
                </div>
                <SegmentedGauge percent={Math.max(35, levelInfo.progressPercent)} segments={20} height={8} label="Active palette gauge preview" />
              </div>
            </ChamferPanel>

            <ChamferPanel chamfer="md" className="lg:col-span-5 p-3.5 space-y-2.5">
              <SectionHeader title="Unlock Roadmap" />
              <div className="space-y-2">
                {[
                  { name: 'Cobalt Pulse', targetLevel: 3, swatch: '#60A5FA', alt: 'Or unlock Deep Work Hour' },
                  { name: 'Emerald Signal', targetLevel: 5, swatch: '#34D399', alt: 'Or unlock Steady Cadence' },
                  { name: 'Titanium Slate', targetLevel: 7, swatch: '#94A3B8', alt: 'Or unlock Summit Reached' },
                ].map((tier) => {
                  const pct = Math.min(100, Math.round((levelInfo.level / tier.targetLevel) * 100));
                  return (
                    <div
                      key={tier.name}
                      className="chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                          <span className="w-2.5 h-2.5 chamfer-xs" style={{ backgroundColor: tier.swatch }} />
                          {tier.name}
                        </span>
                        <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                          LV {Math.min(levelInfo.level, tier.targetLevel)}/{tier.targetLevel}
                        </span>
                      </div>
                      <SegmentedGauge percent={pct} segments={12} height={4} color={tier.swatch} label={`${tier.name} unlock progress`} />
                      <p className="text-[10.5px] text-[var(--ink-muted)]">{tier.alt}</p>
                    </div>
                  );
                })}
              </div>
            </ChamferPanel>
          </div>
        </div>
      )}

      {/* Achievement Gallery */}
      {view === 'gallery' && (
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeader
            title="Achievement Gallery"
            subtitle={`${data.userAchievements.length} of ${ACHIEVEMENT_CATALOG.length} unlocked`}
          />
          <div className="flex flex-wrap gap-1">
            {['all', 'consistency', 'focus', 'planning', 'reflection', 'goals', 'learning', 'exploration'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-2 py-1 font-mono text-[10px] uppercase tracking-[0.06em] chamfer-xs cursor-pointer transition-colors ${
                  catFilter === c
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-semibold'
                    : 'bg-[var(--surface-elevated)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {c === 'all' ? 'All' : c}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`grid ${
            filtered.length === 1
              ? 'grid-cols-1'
              : filtered.length === 2
                ? 'grid-cols-1 sm:grid-cols-2'
                : filtered.length === 3
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'
          } gap-2`}
        >
          {filtered.map((ach) => {
            const unlockedAt = unlockedMap.get(ach.id);
            const isEquipped = data.profile.equippedBadgeId === ach.id;
            return (
              <ChamferPanel
                as="article"
                key={ach.id}
                chamfer="sm"
                accentTop={Boolean(unlockedAt)}
                accentColor="var(--highlight-primary)"
                className={`p-3 flex flex-col justify-between gap-2 ${
                  unlockedAt ? '' : 'opacity-70'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      {ach.category}
                    </span>
                    <span className="text-[11px] font-mono font-semibold text-[var(--highlight-primary)]">
                      +{ach.xpReward} XP
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <HexBadge
                      size={30}
                      active={Boolean(unlockedAt)}
                      color="var(--highlight-primary)"
                      className={unlockedAt && firstAchievementsView && hudIntensity.level !== 'minimal' ? 'hud-badge-sheen' : ''}
                    >
                      {unlockedAt ? <Trophy className="w-3.5 h-3.5" /> : <Award className="w-3.5 h-3.5" />}
                    </HexBadge>
                    <h3 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)] leading-snug">
                      {ach.title}
                    </h3>
                  </div>
                  <p className="text-[11px] text-[var(--ink-secondary)] leading-snug line-clamp-2">{ach.description}</p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] gap-2">
                  <span className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                    {unlockedAt ? `Unlocked ${unlockedAt.slice(0, 10)}` : ach.unlockConditionText}
                  </span>
                  {unlockedAt && (
                    <button
                      type="button"
                      onClick={() => equipBadge(ach.id)}
                      className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer shrink-0"
                    >
                      {isEquipped ? 'Equipped' : 'Equip'}
                    </button>
                  )}
                </div>
              </ChamferPanel>
            );
          })}
        </div>
      </section>
      )}
    </div>
  );
};
