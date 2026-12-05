import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Flame, Lock, Plus, Trash2, Trophy } from 'lucide-react';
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
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { ChamferPanel, HexBadge, SegmentedGauge } from '../design-system/hud';
import { playInterfaceSound } from '../design-system/sound';

/* -------------------------------------------------------------------------- */
/* Screen 22: Challenges Page                                                 */
/* -------------------------------------------------------------------------- */
export const ChallengesPage: React.FC = () => {
  const { data, services, saveChallenge, incrementChallenge, deleteChallenge, pushToast } = useApp();
  const [scopeFilter, setScopeFilter] = useState<'all' | ChallengeScope>('all');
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

  return (
    <div className="space-y-3">
      <PageHeader
        kicker="Structured Commitments"
        title="Challenges"
        subtitle="Daily, weekly, and personal challenges for steady momentum."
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

      {visible.length === 0 ? (
        <EmptyState
          icon={<Flame className="w-6 h-6" />}
          title="No challenges in this scope"
          description="Create a sustainable personal challenge to build focus or consistency."
          action={<Button size="sm" onClick={() => setModalOpen(true)}>Create Challenge</Button>}
        />
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {visible.map((ch) => {
            const pct = Math.min(100, Math.round((ch.currentCount / Math.max(1, ch.targetCount)) * 100));
            return (
              <ChamferPanel
                as="article"
                key={ch.id}
                chamfer="sm"
                accentTop
                accentColor={ch.completed ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                interactive
                className="p-3 flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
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
                  <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--ink-primary)] leading-snug">{ch.title}</h2>
                  <p className="text-xs text-[var(--ink-secondary)] line-clamp-2">{ch.description}</p>
                </div>

                <div className="space-y-1.5">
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
                  <div className="flex items-center justify-between pt-0.5">
                    {ch.completed ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--signal-emerald)]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Completed {ch.completedAt ?? ''}
                      </span>
                    ) : (
                      <Button size="sm" onClick={() => incrementChallenge(ch)}>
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
  { id: 'pine', name: 'Glacier Cyan', swatch: '#22D3EE', unlockHint: 'Default Vossan AI signal' },
  { id: 'cobalt', name: 'Cobalt Pulse', swatch: '#60A5FA', unlockHint: 'Unlock via Deep Work Hour or Level 3' },
  { id: 'sage', name: 'Emerald Signal', swatch: '#34D399', unlockHint: 'Unlock via Steady Cadence or Level 5' },
  { id: 'slate', name: 'Titanium Slate', swatch: '#94A3B8', unlockHint: 'Unlock via Summit Reached or Level 7' },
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
    <div className="space-y-3">
      <PageHeader
        kicker="Experience Command Deck"
        title="Experience & Progression"
        subtitle="Permanent standing, pending XP, auditable activity ledger, and milestones."
      />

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

      {/* 4-Zone Experience Command Deck */}
      {view === 'overview' && <ExperienceCommandDeck view="overview" />}
      {view === 'activity' && <ExperienceCommandDeck view="activity" />}

      {/* Unlockable Signal Palettes */}
      {view === 'themes' && (
      <ChamferPanel chamfer="md" className="p-3 space-y-2">
        <SectionHeader title="Unlockable Signal Palettes" subtitle="Cosmetic themes unlocked through real consistency" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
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
                className={`text-left p-2.5 chamfer-xs border transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : unlocked
                      ? 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hud-interactive cursor-pointer'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] opacity-55 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-4 h-4 chamfer-xs border border-white/15 shrink-0" style={{ backgroundColor: pal.swatch }} />
                    <p className="font-display text-xs font-semibold text-[var(--ink-primary)] truncate">{pal.name}</p>
                  </div>
                  {!unlocked ? (
                    <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                  ) : active ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                  ) : null}
                </div>
                <p className="text-[11px] text-[var(--ink-muted)] line-clamp-1">{pal.unlockHint}</p>
              </button>
            );
          })}
        </div>
      </ChamferPanel>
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

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2.5">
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
                    <HexBadge size={30} active={Boolean(unlockedAt)} color="var(--highlight-primary)">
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
