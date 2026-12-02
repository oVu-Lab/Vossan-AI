import React, { useState } from 'react';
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
    <div className="space-y-4">
      <PageHeader
        kicker="Structured Commitments"
        title="Challenges"
        subtitle="Build steady momentum through daily, weekly, and personal challenges designed around sustainable progress."
        actions={
          <Button onClick={() => { setError(null); setModalOpen(true); }}>
            <Plus className="w-4 h-4" />
            New Challenge
          </Button>
        }
      />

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

      {visible.length === 0 ? (
        <EmptyState
          icon={<Flame className="w-8 h-8" />}
          title="No challenges in this scope"
          description="Create a sustainable personal challenge to build focus or consistency."
          action={<Button onClick={() => setModalOpen(true)}>Create Challenge</Button>}
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((ch) => {
            const pct = Math.min(100, Math.round((ch.currentCount / Math.max(1, ch.targetCount)) * 100));
            return (
              <ChamferPanel
                as="article"
                key={ch.id}
                chamfer="md"
                accentTop
                accentColor={ch.completed ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                interactive
                className="p-4 sm:p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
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
                        className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">{ch.title}</h2>
                  <p className="text-sm text-[var(--ink-secondary)]">{ch.description}</p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-[var(--ink-secondary)]">
                      Progress: {ch.currentCount}/{ch.targetCount}
                    </span>
                    <span className="text-[var(--ink-primary)] font-semibold">{pct}%</span>
                  </div>
                  <SegmentedGauge
                    percent={pct}
                    segments={14}
                    height={8}
                    color={ch.completed ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                    label={`${ch.title} progress`}
                  />
                  <div className="flex items-center justify-between pt-1">
                    {ch.completed ? (
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.06em] text-[var(--signal-emerald)]">
                        <CheckCircle2 className="w-4 h-4" />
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
    setAccent,
    updateProfile,
    pushToast,
  } = useApp();
  const [catFilter, setCatFilter] = useState('all');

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
    <div className="space-y-5">
      <PageHeader
        kicker="Experience Command Deck"
        title="Experience & Progression"
        subtitle="Permanent standing, today's reversible pending XP, auditable activity ledger, and upcoming milestones."
      />

      {/* 4-Zone Experience Command Deck */}
      <ExperienceCommandDeck />

      {/* Unlockable Signal Palettes */}
      <ChamferPanel chamfer="md" className="p-6 space-y-4">
        <SectionHeader title="Unlockable Signal Palettes" subtitle="Cosmetic interface themes unlocked through real consistency" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                className={`text-left p-4 chamfer-sm border transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : unlocked
                      ? 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hud-interactive cursor-pointer'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] opacity-55 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="w-7 h-7 chamfer-xs border border-white/15" style={{ backgroundColor: pal.swatch }} />
                  {!unlocked ? (
                    <Lock className="w-4 h-4 text-[var(--ink-muted)]" />
                  ) : active ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)]" />
                  ) : null}
                </div>
                <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">{pal.name}</p>
                <p className="text-xs text-[var(--ink-muted)] mt-1">{pal.unlockHint}</p>
              </button>
            );
          })}
        </div>
      </ChamferPanel>

      {/* Achievement Gallery */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionHeader
            title="Achievement Gallery"
            subtitle={`${data.userAchievements.length} of ${ACHIEVEMENT_CATALOG.length} unlocked`}
          />
          <div className="flex flex-wrap gap-1.5">
            {['all', 'consistency', 'focus', 'planning', 'reflection', 'goals', 'learning', 'exploration'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] chamfer-xs cursor-pointer transition-colors ${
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

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((ach) => {
            const unlockedAt = unlockedMap.get(ach.id);
            const isEquipped = data.profile.equippedBadgeId === ach.id;
            return (
              <ChamferPanel
                as="article"
                key={ach.id}
                chamfer="md"
                accentTop={Boolean(unlockedAt)}
                accentColor="var(--highlight-primary)"
                className={`p-5 flex flex-col justify-between gap-4 ${
                  unlockedAt ? '' : 'opacity-70'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      {ach.category}
                    </span>
                    <span className="text-xs font-mono font-semibold text-[var(--highlight-primary)]">
                      +{ach.xpReward} XP
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <HexBadge size={38} active={Boolean(unlockedAt)} color="var(--highlight-primary)">
                      {unlockedAt ? <Trophy className="w-4 h-4" /> : <Award className="w-4 h-4" />}
                    </HexBadge>
                    <h3 className="font-display text-sm sm:text-base font-semibold text-[var(--ink-primary)]">
                      {ach.title}
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{ach.description}</p>
                </div>
                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs gap-2">
                  <span className="font-mono text-[11px] text-[var(--ink-muted)] truncate">
                    {unlockedAt ? `Unlocked ${unlockedAt.slice(0, 10)}` : ach.unlockConditionText}
                  </span>
                  {unlockedAt && (
                    <button
                      type="button"
                      onClick={() => equipBadge(ach.id)}
                      className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer shrink-0"
                    >
                      {isEquipped ? 'Equipped' : 'Equip Badge'}
                    </button>
                  )}
                </div>
              </ChamferPanel>
            );
          })}
        </div>
      </section>
    </div>
  );
};
