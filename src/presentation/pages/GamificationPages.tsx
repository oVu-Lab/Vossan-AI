import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Flame, Lock, Plus, RotateCcw, Sparkles, Target, Timer, Trash2, Trophy, Wind } from 'lucide-react';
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
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader, HexBadge, SegmentedGauge } from '../design-system/hud';
import { AnimatePresence, motion } from 'motion/react';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import {
  MECHA_SPRING_DETENT,
  MECHA_SPRING_SNAPPY,
  triggerMicroHaptic,
  useRovingTabindex,
} from '../design-system/interactionCraft';
import { playInterfaceSound } from '../design-system/sound';
import { useHudIntensity } from '../design-system/useHudIntensity';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';

const CHALLENGE_SCOPES = ['all', 'daily', 'weekly', 'personal', 'custom'] as const;
const QUEST_TABS = ['active', 'starters'] as const;
const ACHIEVEMENT_VIEWS = ['overview', 'activity', 'gallery', 'themes'] as const;
const ACHIEVEMENT_CATS = ['all', 'consistency', 'focus', 'planning', 'reflection', 'goals', 'learning', 'exploration'] as const;

/* -------------------------------------------------------------------------- */
/* Screen 22: Challenges Page (Active Quest Deck)                             */
/* -------------------------------------------------------------------------- */
export const ChallengesPage: React.FC = () => {
  const { data, saveChallenge, incrementChallenge, deleteChallenge, pushToast } = useApp();
  const [scopeFilter, setScopeFilter] = useSyncedQueryParam<'all' | ChallengeScope>('scope', CHALLENGE_SCOPES, 'all');
  const scopeRoving = useRovingTabindex({
    count: CHALLENGE_SCOPES.length,
    activeIndex: Math.max(0, CHALLENGE_SCOPES.indexOf(scopeFilter)),
    onSelect: (idx) => {
      const next = CHALLENGE_SCOPES[idx];
      if (next) {
        triggerMicroHaptic('tap');
        setScopeFilter(next);
      }
    },
  });
  const [questTab, setQuestTab] = useSyncedQueryParam<'active' | 'starters'>('tab', QUEST_TABS, 'active');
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
      triggerMicroHaptic('confirm');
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

  const handleAddBlueprint = async (
    bp: (typeof starterBlueprints)[number],
    event?: React.MouseEvent<HTMLElement>,
  ) => {
    const rect = event?.currentTarget?.getBoundingClientRect();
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
      emitMechaVfx({
        x: rect ? rect.left + rect.width / 2 : Math.round(window.innerWidth * 0.5),
        y: rect ? rect.top + rect.height / 2 : Math.round(window.innerHeight * 0.35),
        color: '#2CF6FF',
        xpLabel: undefined,
        sparkCount: 10,
      });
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
    <div className="flex flex-col gap-4">
      <CommandHeader
        code="CH-01"
        title="Challenges"
        subtitle="Personal sprints & sustainable XP quests"
        telemetryTestId="challenges-telemetry-ribbon"
        telemetry={[
          { label: 'Active', value: activeCount, accentColor: 'var(--endfield-accent)', active: activeCount > 0 },
          { label: 'Done', value: `${completedCount}/${data.challenges.length}`, accentColor: 'var(--signal-emerald)', active: completedCount > 0 },
          { label: 'Pool', value: `+${availableXpPool} XP`, accentColor: 'var(--highlight-primary)', active: availableXpPool > 0 },
          { label: 'Avg', value: `${avgCompletionPct}%`, accentColor: 'var(--signal-teal)', active: avgCompletionPct > 0 },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedTabs<'active' | 'starters'>
              ariaLabel="Challenges view"
              active={questTab}
              onChange={setQuestTab}
              items={[
                { id: 'active', label: `Active (${visible.length})` },
                { id: 'starters', label: `Starters (${starterBlueprints.length})` },
              ]}
            />
            <button
              type="button"
              onClick={() => {
                setError(null);
                setModalOpen(true);
              }}
              className="vossan-focal-cta min-h-[30px] px-3.5 py-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Challenge</span>
            </button>
          </div>
        }
      />

      {/* Open Scope Filter Strip (URL-synced, inertial horizontal scroll on mobile) */}
      {questTab === 'active' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--endfield-hairline)]">
          <div role="tablist" aria-label="Challenge scopes" className="mecha-snap-x flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CHALLENGE_SCOPES.map((sc, idx) => {
              const active = scopeFilter === sc;
              return (
                <button
                  key={sc}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  {...scopeRoving.getItemProps(idx)}
                  onClick={() => {
                    triggerMicroHaptic('tap');
                    setScopeFilter(sc);
                  }}
                  className={`relative mecha-detent-node shrink-0 px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.08em] cursor-pointer transition-colors border ${
                    active
                      ? 'border-[var(--endfield-accent)] text-[var(--ink-primary)] font-semibold'
                      : 'border-[var(--endfield-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="challenges-scope-pill"
                      transition={MECHA_SPRING_DETENT}
                      aria-hidden="true"
                      className="absolute inset-0 bg-[var(--accent-soft)]"
                    />
                  )}
                  <span className="relative z-10">{sc === 'all' ? 'All Scopes' : sc}</span>
                </button>
              );
            })}
          </div>
          {scopeFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setScopeFilter('all')}
              className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset filter
            </button>
          )}
        </div>
      )}

      {/* Main Open Quest Stage (Zero HudPanel / ChamferPanel Box Walls) */}
      {questTab === 'starters' ? (
        <section aria-label="Starter quests" className="space-y-3">
          <p className="text-xs text-[var(--ink-secondary)]">
            Pick a balanced starter sprint to deploy straight to your active deck.
          </p>
          <div className="divide-y divide-[var(--endfield-hairline)] border-t border-b border-[var(--endfield-hairline)]">
            {starterBlueprints.map((bp, idx) => (
              <div
                key={bp.title}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--surface-subtle)]/40 px-2 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="font-mono text-[11px] font-bold vossan-tabular text-[var(--ink-muted)] pt-0.5 shrink-0">
                    0{idx + 1}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.08em]">
                      <span className="text-[var(--endfield-accent)]">{bp.scope}</span>
                      <span className="text-[var(--ink-muted)]">·</span>
                      <span className="text-[var(--ink-secondary)]">{bp.category}</span>
                      <span className="text-[var(--ink-muted)]">·</span>
                      <span className="text-[var(--highlight-primary)] font-semibold vossan-tabular">+{bp.xpReward} XP</span>
                    </div>
                    <h2 className="font-display text-sm sm:text-base font-bold text-[var(--ink-primary)] leading-snug">
                      {bp.title}
                    </h2>
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{bp.description}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="shrink-0"
                  onClick={(e) => {
                    void handleAddBlueprint(bp, e);
                    setQuestTab('active');
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Deploy ({bp.targetCount}×)
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : visible.length === 0 ? (
        <section aria-label="Empty quest deck" className="py-8 flex flex-col items-center text-center gap-4">
          {data.challenges.length > 0 && scopeFilter !== 'all' ? (
            <>
              <p className="font-display text-base font-bold text-[var(--ink-primary)]">
                No {scopeFilter} challenges active
              </p>
              <p className="text-xs text-[var(--ink-secondary)] max-w-md">
                You have {data.challenges.length} challenge{data.challenges.length === 1 ? '' : 's'} in other scopes.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button size="sm" variant="primary" onClick={() => setScopeFilter('all')}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  Show All Scopes
                </Button>
                <Button size="sm" variant="secondary" onClick={() => { setScope(scopeFilter); setModalOpen(true); }}>
                  <Plus className="w-3.5 h-3.5" />
                  Create {scopeFilter} Challenge
                </Button>
              </div>
            </>
          ) : (
            <>
              <svg viewBox="0 0 360 72" className="w-full max-w-[360px] h-16 text-[var(--ink-muted)]" aria-hidden="true">
                <line x1="16" y1="36" x2="344" y2="36" stroke="currentColor" strokeOpacity="0.2" strokeDasharray="4 5" />
                <polygon points="180,10 206,36 180,62 154,36" fill="none" stroke="var(--endfield-accent)" strokeWidth="1.4" />
                <polygon points="180,20 196,36 180,52 164,36" fill="none" stroke="var(--highlight-primary)" strokeOpacity="0.85" strokeWidth="1.2" />
                <circle cx="180" cy="36" r="3.5" fill="var(--endfield-accent)" />
              </svg>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  No active challenges yet
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] max-w-md">
                  Launch a 1-click starter sprint below or define your own sustainable habit target.
                </p>
              </div>
              <div className="w-full max-w-3xl pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {starterBlueprints.slice(0, 2).map((bp) => (
                  <button
                    key={bp.title}
                    type="button"
                    onClick={(e) => void handleAddBlueprint(bp, e)}
                    style={{ '--strip-accent': 'var(--endfield-accent)' } as React.CSSProperties}
                    className="vossan-sortie-strip px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="block font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--highlight-primary)]">
                        {bp.scope} · +{bp.xpReward} XP
                      </span>
                      <span className="block font-display text-sm font-semibold text-[var(--ink-primary)] truncate">
                        {bp.title}
                      </span>
                    </div>
                    <Plus className="w-4 h-4 text-[var(--endfield-accent)] shrink-0" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setQuestTab('starters')}
                className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
              >
                Browse all {starterBlueprints.length} starter quests →
              </button>
            </>
          )}
        </section>
      ) : (
        <section aria-label="Active challenges" className="mecha-anchor-stream space-y-2.5">
          <AnimatePresence initial={false} mode="popLayout">
          {visible.map((ch) => {
            const pct = Math.min(100, Math.round((ch.currentCount / Math.max(1, ch.targetCount)) * 100));
            const accent = ch.completed ? 'var(--signal-emerald)' : 'var(--endfield-accent)';
            return (
              <motion.article
                layout
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
                transition={MECHA_SPRING_SNAPPY}
                key={ch.id}
                style={{ '--strip-accent': accent } as React.CSSProperties}
                className="vossan-sortie-strip px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <span>{ch.scope}</span>
                    <span>·</span>
                    <span>{ch.category}</span>
                    <span>·</span>
                    <span className="text-[var(--highlight-primary)] font-semibold vossan-tabular">
                      +{ch.xpReward} {ch.completed ? 'XP' : 'pending XP'}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-[var(--ink-primary)] leading-snug">
                    {ch.title}
                  </h3>
                  {ch.description && (
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed line-clamp-2">
                      {ch.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 md:w-[340px] shrink-0">
                  <div className="flex-1 space-y-1 min-w-[140px]">
                    <div className="flex items-center justify-between font-mono text-[10.5px] vossan-tabular">
                      <span className="text-[var(--ink-secondary)]">
                        {ch.currentCount}/{ch.targetCount}
                      </span>
                      <span className="font-semibold text-[var(--ink-primary)]">{pct}%</span>
                    </div>
                    <SegmentedGauge
                      percent={pct}
                      segments={12}
                      height={5}
                      color={accent}
                      label={`${ch.title} progress`}
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {ch.completed ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--signal-emerald)]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Done
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const willComplete = ch.currentCount + 1 >= ch.targetCount;
                          playInterfaceSound('complete');
                          triggerMicroHaptic('confirm');
                          emitMechaVfx({
                            x: rect.left + rect.width / 2,
                            y: rect.top + rect.height / 2,
                            color: willComplete ? '#22FF9B' : '#2CF6FF',
                            xpLabel: willComplete ? `+${ch.xpReward} XP` : undefined,
                            sparkCount: willComplete ? 14 : 8,
                          });
                          void incrementChallenge(ch);
                        }}
                      >
                        Log +1
                      </Button>
                    )}
                    {ch.isCustom && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteChallenge(ch)}
                        aria-label={`Delete challenge ${ch.title}`}
                        className="mecha-hit-expand p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
          </AnimatePresence>
        </section>
      )}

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
  const catRoving = useRovingTabindex({
    count: ACHIEVEMENT_CATS.length,
    activeIndex: Math.max(0, ACHIEVEMENT_CATS.indexOf(catFilter)),
    onSelect: (idx) => {
      const next = ACHIEVEMENT_CATS[idx];
      if (next) {
        triggerMicroHaptic('tap');
        setCatFilter(next);
      }
    },
  });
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

  const equipBadge = async (badgeId: string, event?: React.MouseEvent<HTMLElement>) => {
    const rect = event?.currentTarget?.getBoundingClientRect();
    playInterfaceSound('confirm');
    triggerMicroHaptic('detent');
    if (rect) {
      emitMechaVfx({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        color: '#2CF6FF',
        xpLabel: undefined,
        sparkCount: 8,
      });
    }
    await updateProfile({ equippedBadgeId: badgeId });
    pushToast({ title: 'Profile badge equipped', tone: 'success' });
  };

  return (
    <div className="flex flex-col gap-4">
      <CommandHeader
        code="PR-01"
        title="Progression"
        subtitle={`LV ${levelInfo.level} · ${levelInfo.title} · ${data.userAchievements.length}/${ACHIEVEMENT_CATALOG.length} badges`}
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

      <AnimatePresence mode="wait" initial={false}>
      {/* Standing Overview */}
      {view === 'overview' && (
        <motion.div
          key="ach-overview"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={MECHA_SPRING_SNAPPY}
          className="flex flex-col gap-5"
        >
          <ExperienceCommandDeck view="overview" />

          {/* Open 2-Zone Standing Deck (Zero ChamferPanel Walls) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2 border-t border-[var(--endfield-hairline)]">
            <section className="lg:col-span-7 space-y-3 min-w-0">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--endfield-hairline)]">
                <div>
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                    Next Unlockable Badges
                  </h2>
                  <p className="font-mono text-[10px] text-[var(--ink-muted)] vossan-tabular">
                    {data.userAchievements.length}/{ACHIEVEMENT_CATALOG.length} unlocked
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView('gallery')}
                  className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
                >
                  Open Gallery →
                </button>
              </div>
              <div className="divide-y divide-[var(--endfield-hairline)]/80">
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
                      <div key={ach.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <HexBadge size={30} active={false} color="var(--endfield-accent)">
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
                        <div className="w-28 shrink-0 space-y-1">
                          <div className="flex items-center justify-between font-mono text-[9.5px] vossan-tabular text-[var(--ink-muted)]">
                            <span>{Math.min(current, target)}/{target}</span>
                            <span>{progress}%</span>
                          </div>
                          <SegmentedGauge percent={progress} segments={8} height={5} label={`${ach.title} progress ${progress}%`} />
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>

            <aside className="lg:col-span-5 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-6 space-y-3 min-w-0">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--endfield-hairline)]">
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
              <ul className="divide-y divide-[var(--endfield-hairline)]/70">
                {[
                  { source: 'Focus Session', reward: '+25 XP', icon: Timer, accent: '#2CE8FF' },
                  { source: 'Movement', reward: '+30 XP', icon: Flame, accent: '#FF4D1F' },
                  { source: 'Habit Check-In', reward: '+15 XP', icon: CheckCircle2, accent: '#0EE89A' },
                  { source: 'Planner Task', reward: '+10 XP', icon: Target, accent: '#2575FF' },
                  { source: 'Reflection', reward: '+20 XP', icon: Sparkles, accent: '#10E89A' },
                  { source: 'Breathing Reset', reward: '+15 XP', icon: Wind, accent: '#67D9FF' },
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
        </motion.div>
      )}

      {view === 'activity' && (
        <motion.div
          key="ach-activity"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={MECHA_SPRING_SNAPPY}
        >
          <ExperienceCommandDeck view="activity" />
        </motion.div>
      )}

      {/* Signal Palettes Vault */}
      {view === 'themes' && (
        <motion.div
          key="ach-themes"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={MECHA_SPRING_SNAPPY}
          className="space-y-6"
        >
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--endfield-hairline)]">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                Signal Palettes
              </h2>
              <span className="font-mono text-[10.5px] vossan-tabular text-[var(--ink-muted)]">
                {unlockedPalettes.length}/4 unlocked
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {PALETTE_META.map((pal) => {
                const unlocked = unlockedPalettes.includes(pal.id);
                const active = data.preferences.accent === pal.id;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      playInterfaceSound('toggle');
                      triggerMicroHaptic('detent');
                      emitMechaVfx({
                        x: rect.left + rect.width / 2,
                        y: rect.top + rect.height / 2,
                        color: pal.swatch,
                        xpLabel: undefined,
                        sparkCount: 8,
                      });
                      setAccent(pal.id);
                    }}
                    className={`vossan-hw-interactive mecha-detent-node text-left p-3.5 border transition-colors flex flex-col justify-between gap-2.5 ${
                      active
                        ? 'border-[var(--endfield-accent)] bg-[var(--accent-soft)]'
                        : unlocked
                          ? 'border-[var(--endfield-hairline-strong)] bg-[var(--surface-panel)]/50 hover:border-[var(--endfield-accent)] cursor-pointer'
                          : 'border-[var(--endfield-hairline)] opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-4 h-4 border border-white/20 shrink-0" style={{ backgroundColor: pal.swatch }} />
                        <p className="font-display text-sm font-semibold text-[var(--ink-primary)] truncate">{pal.name}</p>
                      </div>
                      {!unlocked ? (
                        <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                      ) : active ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" />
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
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2 border-t border-[var(--endfield-hairline)]">
            <section className="lg:col-span-7 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                  Live Signal Preview
                </h2>
                <span className="font-mono text-[10.5px] text-[var(--endfield-accent)]">
                  {PALETTE_META.find((p) => p.id === data.preferences.accent)?.name ?? 'Aerospace Cobalt'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-4 py-2 border-y border-[var(--endfield-hairline)]/80">
                <div>
                  <span className="block font-mono text-[9.5px] uppercase text-[var(--ink-muted)]">Signal</span>
                  <span className="font-display text-lg font-bold text-[var(--endfield-accent)]">Active</span>
                </div>
                <div>
                  <span className="block font-mono text-[9.5px] uppercase text-[var(--ink-muted)]">Standing</span>
                  <span className="font-display text-lg font-bold vossan-tabular text-[var(--ink-primary)]">LV {levelInfo.level}</span>
                </div>
                <div>
                  <span className="block font-mono text-[9.5px] uppercase text-[var(--ink-muted)]">Owned</span>
                  <span className="font-display text-lg font-bold vossan-tabular text-[var(--ink-primary)]">{unlockedPalettes.length}/4</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono text-[10px] vossan-tabular text-[var(--ink-muted)]">
                  <span>CALIBRATED ENERGY GAUGE</span>
                  <span>{levelInfo.progressPercent}%</span>
                </div>
                <SegmentedGauge percent={Math.max(35, levelInfo.progressPercent)} segments={20} height={8} label="Active palette gauge preview" />
              </div>
            </section>

            <aside className="lg:col-span-5 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-6 space-y-2.5">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                Unlock Roadmap
              </h2>
              <div className="divide-y divide-[var(--endfield-hairline)]/80">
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
                          <span className="w-2.5 h-2.5" style={{ backgroundColor: tier.swatch }} />
                          {tier.name}
                        </span>
                        <span className="font-mono text-[10px] vossan-tabular text-[var(--ink-muted)]">
                          LV {Math.min(levelInfo.level, tier.targetLevel)}/{tier.targetLevel}
                        </span>
                      </div>
                      <SegmentedGauge percent={pct} segments={12} height={4} color={tier.swatch} label={`${tier.name} unlock progress`} />
                      <p className="text-[10.5px] text-[var(--ink-muted)]">{tier.alt}</p>
                    </div>
                  );
                })}
              </div>
            </aside>
          </div>
        </motion.div>
      )}

      {/* Achievement Gallery */}
      {view === 'gallery' && (
        <motion.section
          key="ach-gallery"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={MECHA_SPRING_SNAPPY}
          className="space-y-3"
        >
          <div role="tablist" aria-label="Achievement categories" className="mecha-snap-x flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-[var(--endfield-hairline)]">
            {ACHIEVEMENT_CATS.map((c, idx) => {
              const active = catFilter === c;
              return (
                <button
                  key={c}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  {...catRoving.getItemProps(idx)}
                  onClick={() => {
                    triggerMicroHaptic('tap');
                    setCatFilter(c);
                  }}
                  className={`relative mecha-detent-node shrink-0 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.06em] cursor-pointer transition-colors border ${
                    active
                      ? 'border-[var(--endfield-accent)] text-[var(--ink-primary)] font-semibold'
                      : 'border-[var(--endfield-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="achievements-cat-pill"
                      transition={MECHA_SPRING_DETENT}
                      aria-hidden="true"
                      className="absolute inset-0 bg-[var(--accent-soft)]"
                    />
                  )}
                  <span className="relative z-10">{c === 'all' ? 'All' : c}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-0">
            {filtered.map((ach) => {
              const unlockedAt = unlockedMap.get(ach.id);
              const isEquipped = data.profile.equippedBadgeId === ach.id;
              return (
                <article
                  key={ach.id}
                  className={`py-3.5 border-b border-[var(--endfield-hairline)]/75 flex flex-col justify-between gap-2 ${unlockedAt ? '' : 'opacity-65'}`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.08em]">
                      <span className="text-[var(--ink-muted)]">{ach.category}</span>
                      <span className="font-semibold vossan-tabular text-[var(--highlight-primary)]">
                        +{ach.xpReward} XP
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <HexBadge
                        size={30}
                        active={Boolean(unlockedAt)}
                        color="var(--highlight-primary)"
                        className={unlockedAt && firstAchievementsView && hudIntensity.level !== 'minimal' ? 'hud-badge-sheen' : ''}
                      >
                        {unlockedAt ? <Trophy className="w-3.5 h-3.5" /> : <Award className="w-3.5 h-3.5" />}
                      </HexBadge>
                      <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)] leading-snug">
                        {ach.title}
                      </h3>
                    </div>
                    <p className="text-xs text-[var(--ink-secondary)] leading-snug line-clamp-2">{ach.description}</p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] gap-2 pt-1">
                    <span className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                      {unlockedAt ? `Unlocked ${unlockedAt.slice(0, 10)}` : ach.unlockConditionText}
                    </span>
                    {unlockedAt && (
                      <button
                        type="button"
                        onClick={(e) => void equipBadge(ach.id, e)}
                        className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--endfield-accent)] hover:underline cursor-pointer shrink-0"
                      >
                        {isEquipped ? 'Equipped' : 'Equip'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </motion.section>
      )}
      </AnimatePresence>
    </div>
  );
};
