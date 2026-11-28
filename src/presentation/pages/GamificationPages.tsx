import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Award, CheckCircle2, Flame, Lock, Plus, Trash2, Trophy } from 'lucide-react';
import { toDateKey } from '../../domain/dates';
import {
  ACHIEVEMENT_CATALOG,
  getUnlockedPalettes,
  validateChallengeSafety,
} from '../../domain/gamification';
import { ChallengeCreateSchema } from '../../domain/schemas';
import type { AccentPalette, ChallengeScope } from '../../domain/types';
import { useApp } from '../context/AppContext';
import {
  AdSlot,
  Button,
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
import { OrbitalSignalSigil, SigilPreviewControl } from '../design-system/OrbitalSignalSigil';
import {
  mapLevelToSigilTier,
  ORBITAL_SIGIL_SPECS,
  SIGIL_TIERS,
  type SigilTier,
} from '../design-system/orbitalSigilSpec';
import { playInterfaceSound } from '../design-system/sound';

/* -------------------------------------------------------------------------- */
/* Screen 22: Challenges Page                                                 */
/* -------------------------------------------------------------------------- */
export const ChallengesPage: React.FC = () => {
  const { data, services, saveChallenge, incrementChallenge, deleteChallenge, pushToast } = useApp();
  const [scopeFilter, setScopeFilter] = useState<'all' | ChallengeScope>('all');
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<ChallengeScope>('custom');
  const [category, setCategory] = useState('Consistency');
  const [targetCount, setTargetCount] = useState('5');
  const [xpReward, setXpReward] = useState('80');
  const [error, setError] = useState<string | null>(null);

  if (!data) return null;

  const visible = data.challenges.filter((c) => scopeFilter === 'all' || c.scope === scopeFilter);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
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
                      <span className="text-[var(--highlight-primary)] font-semibold">+{ch.xpReward} XP</span>
                    </p>
                    {ch.isCustom && (
                      <button
                        type="button"
                        onClick={() => deleteChallenge(ch.id)}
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

      <AdSlot
        placementId="challenges_banner"
        adapter={services.ads}
        developerPreview={data.preferences.developerAdPreview}
      />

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
            <Button type="submit">Create Challenge</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 23: Achievements, Levels & Signal Palette Rewards                   */
/* -------------------------------------------------------------------------- */
const PALETTE_META: Array<{ id: AccentPalette; name: string; swatch: string; unlockHint: string }> = [
  { id: 'pine', name: 'Glacier Cyan', swatch: '#22D3EE', unlockHint: 'Default Meridian signal' },
  { id: 'cobalt', name: 'Cobalt Pulse', swatch: '#60A5FA', unlockHint: 'Unlock via Deep Work Hour or Level 3' },
  { id: 'sage', name: 'Emerald Signal', swatch: '#34D399', unlockHint: 'Unlock via Steady Cadence or Level 5' },
  { id: 'slate', name: 'Titanium Slate', swatch: '#94A3B8', unlockHint: 'Unlock via Summit Reached or Level 7' },
];

export const AchievementsPage: React.FC = () => {
  const { data, levelInfo, ascensionTriggerId, setAccent, updateProfile, pushToast } = useApp();
  const location = useLocation();
  const [catFilter, setCatFilter] = useState('all');
  const [previewTier, setPreviewTier] = useState<SigilTier | null>(null);

  // Ephemeral preview strictly resets to LIVE on route navigation
  useEffect(() => {
    setPreviewTier(null);
  }, [location.pathname]);

  if (!data) return null;

  const liveSigil = mapLevelToSigilTier(levelInfo.level);
  const activeTier: SigilTier = previewTier ?? liveSigil.tier;
  const activeSubTier: 0 | 1 = previewTier !== null ? 0 : liveSigil.subTier;
  const activeSpec = ORBITAL_SIGIL_SPECS[activeTier];

  const unlockedMap = new Map(data.userAchievements.map((u) => [u.id, u.unlockedAt]));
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
        kicker="Progression Vault"
        title="Achievements & Levels"
        subtitle="Earn XP from real completed actions. All core functionality is free; milestones unlock cosmetic signal palettes and profile badges."
      />

      {/* Operator Level Progression Deck with 96px Hero Profile Level Crest */}
      <ChamferPanel chamfer="lg" brackets accentTop className={`sigil-tier-${activeTier} p-4 sm:p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <OrbitalSignalSigil
              size={96}
              tier={activeTier}
              subTier={activeSubTier}
              progressPercent={levelInfo.progressPercent}
              ascensionTriggerId={ascensionTriggerId}
              isPreview={previewTier !== null}
            />
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--sigil-primary)]">
                {previewTier !== null
                  ? `Previewing ${activeSpec.code} · ${activeSpec.levelRange} · Ephemeral`
                  : `Current Standing · ${activeSpec.code} · LV ${String(levelInfo.level).padStart(2, '0')}`}
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink-primary)] mt-0.5">
                {previewTier !== null ? activeSpec.meridianRanks.join(' / ') : levelInfo.title}
              </h2>
              <p className="font-mono text-[11px] text-[var(--ink-secondary)] mt-0.5">
                {activeSpec.totemName} · {activeSpec.theme.family} · {activeSpec.motion.summary}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right font-mono tabular-nums space-y-2">
            <div>
              <p className="font-display text-xl sm:text-2xl font-bold text-[var(--sigil-primary)]">
                {levelInfo.currentXp} <span className="text-xs font-mono text-[var(--ink-muted)]">XP</span>
              </p>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                {levelInfo.xpIntoLevel} / {levelInfo.xpNeededInLevel} XP to Level {levelInfo.level + 1}
              </p>
            </div>
            <SigilPreviewControl
              liveTier={liveSigil.tier}
              previewTier={previewTier}
              onChange={setPreviewTier}
            />
          </div>
        </div>
        <SegmentedGauge
          percent={levelInfo.progressPercent}
          segments={24}
          height={9}
          color="var(--sigil-primary)"
          label={`Level ${levelInfo.level} progression`}
        />
      </ChamferPanel>

      {/* Profile Level Insignia Showcase (144px Close-Up + All Sizes + 5-Tier Side-by-Side Comparison) */}
      <ChamferPanel
        chamfer="md"
        className="p-4 sm:p-5 space-y-4"
        data-testid="insignia-showcase"
      >
        <SectionHeader
          title="Meridian Level Insignia Vault"
          subtitle="Inspect all five progression tiers side by side at full motion fidelity—independent of current level. Hover T4 to engage compass bearing lock."
        />

        <div className="grid lg:grid-cols-12 gap-4 items-stretch">
          {/* 144px Close-Up Inspection Stage + Multi-Size Scale Strip */}
          <div
            className={`sigil-tier-${activeTier} lg:col-span-5 p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex flex-col justify-between gap-3`}
            data-testid="insignia-closeup-stage"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                Close-Up Inspection ({activeSpec.code} · {activeSpec.levelRange})
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--sigil-primary)] font-semibold">
                {activeSpec.theme.family}
              </span>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center justify-around gap-4 py-1">
              <div className="flex flex-col items-center gap-1.5">
                <OrbitalSignalSigil
                  size={144}
                  tier={activeTier}
                  subTier={activeSubTier}
                  progressPercent={levelInfo.progressPercent}
                  isPreview
                />
                <span className="font-mono text-[10px] text-[var(--sigil-primary)] font-semibold">
                  144px Close-Up
                </span>
              </div>

              <div className="flex flex-row sm:flex-col items-center justify-center gap-3">
                <div className="flex items-center gap-2.5">
                  <OrbitalSignalSigil
                    size={64}
                    tier={activeTier}
                    subTier={activeSubTier}
                    progressPercent={levelInfo.progressPercent}
                    isPreview
                  />
                  <span className="font-mono text-[10px] text-[var(--ink-muted)] w-14">64px Card</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="w-16 flex justify-center">
                    <OrbitalSignalSigil
                      size={32}
                      tier={activeTier}
                      subTier={activeSubTier}
                      progressPercent={levelInfo.progressPercent}
                      isPreview
                    />
                  </div>
                  <span className="font-mono text-[10px] text-[var(--ink-muted)] w-14">32px Mini</span>
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-xs font-semibold text-[var(--ink-primary)] truncate">
                  {activeSpec.totemName} · {activeSpec.meridianRanks.join(' / ')}
                </p>
                <div className="flex items-center gap-1.5 shrink-0">
                  {[activeSpec.theme.primary, activeSpec.theme.bright, activeSpec.theme.pip, activeSpec.theme.deep].map(
                    (hex, idx) => (
                      <span
                        key={`${activeTier}-${idx}`}
                        title={hex}
                        className="w-3 h-3 chamfer-xs border border-white/15"
                        style={{ backgroundColor: hex }}
                      />
                    ),
                  )}
                </div>
              </div>
              <p className="font-mono text-[10px] text-[var(--ink-muted)] leading-relaxed">
                Motion: {activeSpec.motion.summary}
              </p>
            </div>
          </div>

          {/* 5-Tier Side-by-Side Comparison Grid */}
          <div
            className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-5 gap-2.5"
            data-testid="insignia-five-tier-grid"
          >
            {SIGIL_TIERS.map((t) => {
              const spec = ORBITAL_SIGIL_SPECS[t];
              const isSelected = activeTier === t;
              const isLive = liveSigil.tier === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    playInterfaceSound('toggle');
                    setPreviewTier(t);
                  }}
                  aria-pressed={isSelected}
                  data-testid={`insignia-card-t${t}`}
                  className={`sigil-tier-${t} p-2.5 chamfer-sm border text-center flex flex-col items-center justify-between gap-2 transition-colors cursor-pointer bg-[var(--surface-canvas)]`}
                  style={{
                    borderColor: isSelected ? 'var(--sigil-primary)' : 'var(--border-subtle)',
                    backgroundColor: isSelected ? 'var(--sigil-track)' : 'var(--surface-canvas)',
                  }}
                >
                  <div className="w-full flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.1em]">
                    <span className="font-semibold text-[var(--sigil-primary)]">{spec.code}</span>
                    <span className="text-[var(--ink-muted)]">{spec.levelRange}</span>
                  </div>
                  <div className="py-1">
                    <OrbitalSignalSigil
                      size={96}
                      tier={t}
                      progressPercent={isLive ? levelInfo.progressPercent : 72}
                      isPreview
                    />
                  </div>
                  <div className="min-w-0 w-full space-y-0.5">
                    <p className="font-display text-[11px] font-semibold text-[var(--ink-primary)] truncate">
                      {spec.meridianRanks[0]}
                    </p>
                    <p className="text-[10px] text-[var(--ink-muted)] truncate">{spec.totemName}</p>
                    <div className="flex items-center justify-center pt-1">
                      <OrbitalSignalSigil
                        size={32}
                        tier={t}
                        progressPercent={isLive ? levelInfo.progressPercent : 72}
                        isPreview
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </ChamferPanel>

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
