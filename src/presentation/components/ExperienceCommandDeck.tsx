import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  History,
  Info,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import { isValidTimezone } from '../../domain/dates';
import { ACHIEVEMENT_CATALOG } from '../../domain/gamification';
import type { RewardSourceType, RewardStatus, XPRewardRecord } from '../../domain/types';
import {
  computeUpcomingStreakMilestones,
  XP_SOURCE_CATALOG,
  type ActiveDayDisplayStatus,
} from '../../domain/xpLedger';
import { useApp } from '../context/AppContext';
import { ChamferPanel, DualXpGauge, HexBadge } from '../design-system/hud';
import { OrbitalSignalSigil, SigilPreviewControl } from '../design-system/OrbitalSignalSigil';
import {
  mapLevelToSigilTier,
  ORBITAL_SIGIL_SPECS,
  type SigilTier,
} from '../design-system/orbitalSigilSpec';
import { Button, Dialog, SectionHeader, SegmentedTabs } from '../design-system/primitives';

const ACTIVITY_PAGE_SIZE = 10;

interface SourceNavigationTarget {
  label: string;
  route: string;
}

function getSourceNavigationTarget(entry: XPRewardRecord): SourceNavigationTarget | null {
  switch (entry.sourceType) {
    case 'planner_task':
      return { label: 'Open Daily Planner', route: '/planner' };
    case 'habit_completion': {
      const sep = entry.sourceEntityId.lastIndexOf(':');
      const habitId = sep > 0 ? entry.sourceEntityId.slice(0, sep) : '';
      return habitId
        ? { label: 'Open Habit', route: `/habits/${habitId}` }
        : { label: 'Open Habits', route: '/habits' };
    }
    case 'streak_milestone': {
      const sep = entry.sourceEntityId.lastIndexOf(':');
      const habitId = sep > 0 ? entry.sourceEntityId.slice(0, sep) : '';
      return habitId
        ? { label: 'Open Habit', route: `/habits/${habitId}` }
        : { label: 'Open Habits', route: '/habits' };
    }
    case 'goal_completion':
      return { label: 'Open Goal', route: `/goals/${entry.sourceEntityId}` };
    case 'goal_milestone':
      return { label: 'Open Goals', route: '/goals' };
    case 'challenge_completion':
      return { label: 'Open Challenges', route: '/challenges' };
    case 'focus_session':
      return { label: 'Open Focus', route: '/focus' };
    case 'workout_session':
      return { label: 'Open Movement', route: '/workouts' };
    case 'daily_reflection':
      return { label: 'Open Reflections', route: '/wellness' };
    case 'social_practice':
      return { label: 'Open Social Practice', route: '/social' };
    case 'breathing_session':
      return { label: 'Open Breathing', route: '/breathing' };
    case 'meal_logged':
      return { label: 'Open Nutrition', route: '/nutrition' };
    default:
      return null;
  }
}

function formatShortTimestamp(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 16);
  return dt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getRewardExplanation(entry: XPRewardRecord): string {
  if (entry.status === 'pending') {
    return `This reward is provisional for Day ${entry.sessionDayId}. It will be validated and committed permanently when the day closes. Uncompleting or deleting the underlying item before settlement reverses this pending XP.`;
  }
  if (entry.status === 'committed') {
    return `This reward was permanently committed on ${formatShortTimestamp(entry.committedAt ?? entry.updatedAt)}. Committed XP is immutable and permanently counts toward your Meridian level and unlocks.`;
  }
  return `This reward was reversed on ${formatShortTimestamp(entry.reversedAt ?? entry.updatedAt)} before commitment because the underlying item was uncompleted, reduced below target, removed, or no longer valid when Day ${entry.sessionDayId} settled.`;
}

function getSourceCategoryShort(sourceType: RewardSourceType): string {
  return XP_SOURCE_CATALOG[sourceType]?.displayName ?? sourceType;
}

export interface ExperienceCommandDeckProps {
  previewTier: SigilTier | null;
  onChangePreviewTier: (tier: SigilTier | null) => void;
}

export const ExperienceCommandDeck: React.FC<ExperienceCommandDeckProps> = ({
  previewTier,
  onChangePreviewTier,
}) => {
  const { data, levelInfo, xpSummary, closeActiveDay, ascensionTriggerId } = useApp();
  const navigate = useNavigate();

  const [ledgerFilter, setLedgerFilter] = useState<'all' | RewardStatus>('all');
  const [activityPage, setActivityPage] = useState(0);
  const [closingDay, setClosingDay] = useState(false);
  const [inspectedReward, setInspectedReward] = useState<XPRewardRecord | null>(null);
  const [settlementHistoryOpen, setSettlementHistoryOpen] = useState(false);

  const liveSigil = mapLevelToSigilTier(levelInfo.level);
  const activeTier: SigilTier = previewTier ?? liveSigil.tier;
  const activeSubTier: 0 | 1 = previewTier !== null ? 0 : liveSigil.subTier;
  const activeSpec = ORBITAL_SIGIL_SPECS[activeTier];

  const effectiveDayStatus: ActiveDayDisplayStatus = closingDay
    ? 'SETTLING'
    : xpSummary.activeDayUiStatus;

  const filteredLedger = useMemo(() => {
    const raw = data?.xpLedger ?? [];
    return raw.filter((r) => r.xpAmount > 0 && (ledgerFilter === 'all' || r.status === ledgerFilter));
  }, [data?.xpLedger, ledgerFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLedger.length / ACTIVITY_PAGE_SIZE));
  const safePage = Math.min(activityPage, totalPages - 1);
  const pageItems = useMemo(
    () =>
      filteredLedger.slice(
        safePage * ACTIVITY_PAGE_SIZE,
        safePage * ACTIVITY_PAGE_SIZE + ACTIVITY_PAGE_SIZE,
      ),
    [filteredLedger, safePage],
  );

  const upcomingStreaks = useMemo(() => {
    if (!data) return [];
    return computeUpcomingStreakMilestones({
      habits: data.habits,
      habitLogs: data.habitLogs,
      ledger: data.xpLedger ?? [],
      referenceDayId: xpSummary.activeDayId,
    }).slice(0, 3);
  }, [data, xpSummary.activeDayId]);

  const recentlyUnlockedRewards = useMemo(() => {
    const ledger = data?.xpLedger ?? [];
    return ledger
      .filter(
        (r) =>
          r.status === 'committed' &&
          (r.sourceType === 'achievement_unlock' || r.sourceType === 'streak_milestone'),
      )
      .sort((a, b) => (b.committedAt ?? b.updatedAt).localeCompare(a.committedAt ?? a.updatedAt))
      .slice(0, 4);
  }, [data?.xpLedger]);

  const upcomingAchievements = useMemo(() => {
    if (!data) return [];
    const unlockedIds = new Set(data.userAchievements.map((u) => u.id));
    return ACHIEVEMENT_CATALOG.filter((a) => !unlockedIds.has(a.id)).slice(0, 3);
  }, [data]);

  if (!data) return null;

  const daySessions = (data.daySessions ?? []).slice(0, 12);
  const hasValidTz = isValidTimezone(xpSummary.timeZone);
  const xpRemainingToNextPermanentLevel = Math.max(
    0,
    levelInfo.xpForNextLevel - xpSummary.committedXp,
  );

  const handleFilterChange = (next: 'all' | RewardStatus) => {
    setLedgerFilter(next);
    setActivityPage(0);
  };

  const handleCloseActiveDay = async () => {
    if (closingDay || effectiveDayStatus !== 'ACTIVE') return;
    setClosingDay(true);
    try {
      await closeActiveDay(xpSummary.activeDayId);
    } finally {
      setClosingDay(false);
    }
  };

  const dayStatusStyles: Record<
    ActiveDayDisplayStatus,
    { badge: string; label: string; summary: string }
  > = {
    ACTIVE: {
      badge: 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]',
      label: 'ACTIVE',
      summary: 'Valid pending rewards will commit permanently when today settles.',
    },
    SETTLING: {
      badge: 'border-[var(--highlight-primary)]/60 bg-[var(--highlight-primary)]/15 text-[var(--highlight-primary)]',
      label: 'SETTLING',
      summary: 'Validating live entities and locking in permanent XP...',
    },
    SETTLED: {
      badge: 'border-[var(--signal-emerald)]/50 bg-[var(--signal-emerald)]/12 text-[var(--signal-emerald)]',
      label: 'SETTLED',
      summary: 'Today is closed. New completions are still saved, but earn no extra XP for this settled day.',
    },
  };

  const inspectedNav = inspectedReward ? getSourceNavigationTarget(inspectedReward) : null;

  return (
    <div className="space-y-5" data-testid="experience-command-deck">
      {/* ================================================================== */}
      {/* ZONE 1 & ZONE 2 TOP DECK (First Viewport Priority)                 */}
      {/* ================================================================== */}
      <div className="grid lg:grid-cols-12 gap-4 items-stretch">
        {/* ZONE 1: Current Standing */}
        <ChamferPanel
          chamfer="lg"
          brackets
          accentTop
          className={`sigil-tier-${activeTier} lg:col-span-8 p-4 sm:p-5 flex flex-col justify-between gap-4`}
          data-testid="command-deck-zone-standing"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <OrbitalSignalSigil
                size={96}
                tier={activeTier}
                subTier={activeSubTier}
                progressPercent={levelInfo.progressPercent}
                ascensionTriggerId={ascensionTriggerId}
                isPreview={previewTier !== null}
              />
              <div className="min-w-0">
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--sigil-primary)] truncate">
                  {previewTier !== null
                    ? `Preview · ${activeSpec.code} (${activeSpec.levelRange})`
                    : `Zone 1 · Permanent Standing · ${activeSpec.code}`}
                </p>
                <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                  <h2
                    className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink-primary)] tracking-tight"
                    data-testid="vault-permanent-level"
                  >
                    LV {String(levelInfo.level).padStart(2, '0')}
                  </h2>
                  <span className="font-display text-base sm:text-lg font-semibold text-[var(--ink-secondary)] truncate">
                    {previewTier !== null ? activeSpec.meridianRanks[0] : levelInfo.title}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-[var(--ink-muted)] mt-0.5">
                  {xpRemainingToNextPermanentLevel} permanent XP needed for Level {levelInfo.level + 1}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-2 shrink-0">
              <SigilPreviewControl
                liveTier={liveSigil.tier}
                previewTier={previewTier}
                onChange={onChangePreviewTier}
              />
            </div>
          </div>

          {/* 3-Column Clear Permanent vs Pending vs Provisional Displayed Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 chamfer-xs border border-[var(--sigil-primary)]/40 bg-[var(--surface-canvas)]">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  Permanent XP
                </span>
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--sigil-primary)] shrink-0" />
              </div>
              <p
                className="font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)] mt-1"
                data-testid="vault-permanent-xp"
              >
                {xpSummary.committedXp}
              </p>
              <p className="font-mono text-[10px] text-[var(--ink-secondary)] mt-0.5">
                Committed · Immutable
              </p>
            </div>

            <div className="p-3 chamfer-xs border border-dashed border-[var(--highlight-primary)]/55 bg-[var(--surface-canvas)]">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--highlight-primary)]">
                  Pending XP
                </span>
                <Clock className="w-3.5 h-3.5 text-[var(--highlight-primary)] shrink-0" />
              </div>
              <p
                className="font-display text-2xl font-bold tabular-nums text-[var(--highlight-primary)] mt-1"
                data-testid="vault-pending-xp"
              >
                +{xpSummary.pendingXp}
              </p>
              <p className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5">
                Provisional · Reversible until close
              </p>
            </div>

            <div className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  Displayed XP
                </span>
                <span className="font-mono text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 border border-[var(--border-subtle)] text-[var(--ink-muted)]">
                  Provisional
                </span>
              </div>
              <p
                className="font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)] mt-1"
                data-testid="vault-displayed-xp"
              >
                {xpSummary.displayedXp}
              </p>
              <p className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5">
                Permanent + Pending
              </p>
            </div>
          </div>

          {/* DualXpGauge with Non-Color Pattern + Text Legend */}
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
              <span className="text-[var(--ink-secondary)]">
                Level {levelInfo.level} → Level {levelInfo.level + 1} ({levelInfo.xpIntoLevel} / {levelInfo.xpNeededInLevel} permanent XP)
              </span>
              {xpSummary.hasProvisionalLevelPreview && previewTier === null && (
                <span
                  data-testid="provisional-level-preview"
                  className="text-[11px] uppercase tracking-[0.06em] px-2 py-0.5 border border-dashed border-[var(--highlight-primary)] text-[var(--highlight-primary)]"
                >
                  Provisional preview: LV {xpSummary.provisionalLevel.level} upon close
                </span>
              )}
            </div>

            <DualXpGauge
              committedPercent={levelInfo.progressPercent}
              pendingPercent={xpSummary.pendingBarPercent}
              segments={24}
              height={12}
              committedColor="var(--sigil-primary)"
              pendingColor="var(--highlight-primary)"
              showEndMarkers
              label={`Level ${levelInfo.level} progression: ${xpSummary.committedXp} permanent XP and ${xpSummary.pendingXp} provisional pending XP`}
            />

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] font-mono text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 bg-[var(--sigil-primary)] border border-[var(--sigil-primary)]" aria-hidden="true" />
                Solid bar = Permanent XP
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-2 border border-dashed border-[var(--highlight-primary)]"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(135deg, var(--highlight-primary) 0px, var(--highlight-primary) 2px, transparent 2px, transparent 4px)',
                  }}
                  aria-hidden="true"
                />
                Hatched bar = Pending XP (provisional)
              </span>
            </div>
          </div>
        </ChamferPanel>

        {/* ZONE 2: Today's Experience */}
        <ChamferPanel
          chamfer="lg"
          accentTop
          accentColor={
            effectiveDayStatus === 'SETTLED'
              ? 'var(--signal-emerald)'
              : effectiveDayStatus === 'SETTLING'
                ? 'var(--highlight-primary)'
                : 'var(--accent-primary)'
          }
          className="lg:col-span-4 p-4 sm:p-5 flex flex-col justify-between gap-4"
          data-testid="command-deck-zone-today"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Zone 2 · Today&apos;s Experience
                </p>
                <h3 className="font-display text-lg font-semibold text-[var(--ink-primary)] mt-0.5">
                  Day {xpSummary.activeDayId}
                </h3>
              </div>
              <span
                data-testid="today-settlement-status"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] border chamfer-xs shrink-0 ${dayStatusStyles[effectiveDayStatus].badge}`}
              >
                {effectiveDayStatus === 'SETTLED' && <Lock className="w-3 h-3" />}
                {effectiveDayStatus === 'SETTLING' && <Loader2 className="w-3 h-3 animate-spin" />}
                {effectiveDayStatus === 'ACTIVE' && <Clock className="w-3 h-3" />}
                {dayStatusStyles[effectiveDayStatus].label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
              <div className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  Earned Today
                </p>
                <p className="font-display text-lg font-bold text-[var(--ink-primary)] mt-0.5">
                  +{xpSummary.earnedTodayTotalXp}
                </p>
                <p className="text-[10px] text-[var(--ink-muted)] mt-0.5">
                  {xpSummary.earnedTodayCommittedXp} perm · {xpSummary.earnedTodayPendingXp} pend
                </p>
              </div>

              <div className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  Pending Queue
                </p>
                <p className="font-display text-lg font-bold text-[var(--highlight-primary)] mt-0.5">
                  {xpSummary.awaitingCommitmentCount}
                </p>
                <p className="text-[10px] text-[var(--ink-muted)] mt-0.5">
                  {xpSummary.awaitingCommitmentCount === 1 ? 'active reward' : 'active rewards'}
                </p>
              </div>
            </div>

            {xpSummary.earnedTodayReversedXp > 0 && (
              <div className="px-3 py-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[var(--ink-muted)]">
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reversed today
                </span>
                <span className="text-[var(--ink-secondary)]">
                  -{xpSummary.earnedTodayReversedXp} XP ({xpSummary.reversedCountToday})
                </span>
              </div>
            )}

            <div className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-1.5 text-xs">
              <p className="text-[var(--ink-secondary)] leading-relaxed">
                {dayStatusStyles[effectiveDayStatus].summary}
              </p>
              {hasValidTz && (
                <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                  Settlement boundary: Local midnight · {xpSummary.timeZone}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {effectiveDayStatus === 'SETTLED' ? (
              <div
                data-testid="vault-day-settled-status"
                className="w-full px-3 py-2 chamfer-xs border border-[var(--signal-emerald)]/40 bg-[var(--signal-emerald)]/10 font-mono text-xs uppercase tracking-[0.08em] text-[var(--signal-emerald)] flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                Day Settled Permanently
              </div>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={effectiveDayStatus === 'SETTLING'}
                onClick={handleCloseActiveDay}
                data-testid="vault-close-day-btn"
                className="w-full"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {effectiveDayStatus === 'SETTLING' ? 'Settling Day...' : 'Close Day & Commit XP'}
              </Button>
            )}

            <button
              type="button"
              onClick={() => setSettlementHistoryOpen(true)}
              data-testid="open-settlement-history-btn"
              className="w-full py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              View Settlement History ({daySessions.length})
            </button>
          </div>
        </ChamferPanel>
      </div>

      {/* ================================================================== */}
      {/* ZONE 3 (Recent Experience Activity) & ZONE 4 (Progression/Targets) */}
      {/* ================================================================== */}
      <div className="grid lg:grid-cols-12 gap-4 items-start">
        {/* ZONE 3: Recent Experience Activity */}
        <ChamferPanel
          chamfer="md"
          className="lg:col-span-7 p-4 sm:p-5 space-y-4"
          data-testid="command-deck-zone-activity"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionHeader
              title="Recent Experience Activity"
              subtitle="Zone 3 · Click any record to inspect provenance or jump to its source"
            />
            <SegmentedTabs<'all' | RewardStatus>
              ariaLabel="Filter XP activity ledger"
              active={ledgerFilter}
              onChange={handleFilterChange}
              items={[
                { id: 'all', label: 'All' },
                { id: 'pending', label: `Pending (${xpSummary.awaitingCommitmentCount})` },
                { id: 'committed', label: 'Committed' },
                { id: 'reversed', label: 'Reversed' },
              ]}
            />
          </div>

          {pageItems.length === 0 ? (
            <div className="p-6 text-center border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-canvas)]">
              <p className="text-sm text-[var(--ink-secondary)]">
                No {ledgerFilter === 'all' ? '' : `${ledgerFilter} `}experience records yet.
              </p>
              <p className="text-xs text-[var(--ink-muted)] mt-1">
                Complete a task, habit, focus block, or reflection to record provisional pending XP.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-canvas)]"
                data-testid="experience-ledger-panel"
              >
                {pageItems.map((entry) => {
                  const statusMeta =
                    entry.status === 'committed'
                      ? {
                          text: 'Committed',
                          cls: 'border-[var(--signal-emerald)]/40 text-[var(--signal-emerald)] bg-[var(--signal-emerald)]/10',
                          icon: <CheckCircle2 className="w-3 h-3" />,
                        }
                      : entry.status === 'pending'
                        ? {
                            text: 'Pending',
                            cls: 'border-dashed border-[var(--highlight-primary)]/60 text-[var(--highlight-primary)] bg-[var(--highlight-primary)]/10',
                            icon: <Clock className="w-3 h-3" />,
                          }
                        : {
                            text: 'Reversed',
                            cls: 'border-[var(--border-subtle)] text-[var(--ink-muted)] bg-[var(--surface-subtle)]',
                            icon: <RotateCcw className="w-3 h-3" />,
                          };

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setInspectedReward(entry)}
                      data-testid={`ledger-row-${entry.status}`}
                      className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[var(--surface-subtle)]/70 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="font-medium text-[var(--ink-primary)] truncate">
                            {entry.label}
                          </p>
                        </div>
                        <p className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5 truncate">
                          {getSourceCategoryShort(entry.sourceType)} · Day {entry.sessionDayId} ·{' '}
                          {formatShortTimestamp(entry.committedAt ?? entry.reversedAt ?? entry.updatedAt)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            entry.status === 'reversed'
                              ? 'line-through text-[var(--ink-muted)]'
                              : entry.status === 'pending'
                                ? 'text-[var(--highlight-primary)]'
                                : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          +{entry.xpAmount} XP
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] uppercase tracking-[0.06em] border chamfer-xs ${statusMeta.cls}`}
                        >
                          {statusMeta.icon}
                          {statusMeta.text}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Bounded Pagination Controls */}
              {filteredLedger.length > ACTIVITY_PAGE_SIZE && (
                <div className="flex items-center justify-between text-xs font-mono text-[var(--ink-muted)] tabular-nums">
                  <span>
                    Showing {safePage * ACTIVITY_PAGE_SIZE + 1}–
                    {Math.min((safePage + 1) * ACTIVITY_PAGE_SIZE, filteredLedger.length)} of{' '}
                    {filteredLedger.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={safePage === 0}
                      onClick={() => setActivityPage((p) => Math.max(0, p - 1))}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={safePage >= totalPages - 1}
                      onClick={() => setActivityPage((p) => Math.min(totalPages - 1, p + 1))}
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </ChamferPanel>

        {/* ZONE 4: Progression & Milestones */}
        <ChamferPanel
          chamfer="md"
          className="lg:col-span-5 p-4 sm:p-5 space-y-4"
          data-testid="command-deck-zone-milestones"
        >
          <SectionHeader
            title="Progression & Milestones"
            subtitle="Zone 4 · Permanent targets only — pending evidence never unlocks achievements"
          />

          {/* Next Permanent Level Target */}
          <div className="p-3.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                <Target className="w-3.5 h-3.5" />
                Next Permanent Level
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                LV {levelInfo.level + 1}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              Requires <strong className="text-[var(--ink-primary)]">{xpRemainingToNextPermanentLevel} more permanent XP</strong>{' '}
              ({xpSummary.committedXp} / {levelInfo.xpForNextLevel} committed XP).
            </p>
            {xpSummary.hasProvisionalLevelPreview && (
              <p className="text-[11px] font-mono text-[var(--highlight-primary)]">
                Current pending XP provisionally crosses LV {xpSummary.provisionalLevel.level} once settled.
              </p>
            )}
          </div>

          {/* Committed Habit Streak Milestones */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
              Upcoming Habit Streak Milestones (Committed)
            </p>
            {upcomingStreaks.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)] p-3 border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-canvas)]">
                Build a committed daily habit streak (7, 14, 30, or 60 days) to earn permanent streak bonuses.
              </p>
            ) : (
              <ul className="space-y-2">
                {upcomingStreaks.map((st) => (
                  <li
                    key={`${st.habitId}-${st.nextTargetDays}`}
                    className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--ink-primary)] truncate">{st.habitName}</p>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                        {st.currentCommittedStreak}d committed · {st.daysRemaining}d to {st.label}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[var(--highlight-primary)] shrink-0">
                      +{st.xpReward} XP
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Recently Unlocked Permanent Rewards */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-[var(--signal-emerald)]" />
              Permanent Unlocks ({data.userAchievements.length} / {ACHIEVEMENT_CATALOG.length} achievements)
            </p>
            {recentlyUnlockedRewards.length === 0 ? (
              <div className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-1.5">
                <p className="text-xs text-[var(--ink-secondary)]">
                  No permanent achievement unlocks yet.
                </p>
                {upcomingAchievements.length > 0 && (
                  <ul className="space-y-1 pt-1">
                    {upcomingAchievements.map((ach) => (
                      <li key={ach.id} className="text-[11px] text-[var(--ink-muted)] flex items-center justify-between gap-2">
                        <span className="truncate">
                          <Award className="w-3 h-3 inline mr-1 text-[var(--ink-muted)]" />
                          {ach.title}: {ach.unlockConditionText}
                        </span>
                        <span className="font-mono shrink-0">+{ach.xpReward}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <ul className="space-y-2">
                {recentlyUnlockedRewards.map((item) => (
                  <li
                    key={item.id}
                    className="p-2.5 chamfer-xs border border-[var(--signal-emerald)]/35 bg-[var(--surface-canvas)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <HexBadge size={26} active color="var(--signal-emerald)">
                        <Trophy className="w-3 h-3" />
                      </HexBadge>
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--ink-primary)] truncate">{item.label}</p>
                        <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                          Permanent · Day {item.sessionDayId}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[var(--signal-emerald)] shrink-0">
                      +{item.xpAmount} XP
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </ChamferPanel>
      </div>

      {/* ================================================================== */}
      {/* Interactive Reward Record Inspector Dialog                         */}
      {/* ================================================================== */}
      <Dialog
        open={inspectedReward !== null}
        onClose={() => setInspectedReward(null)}
        title="Experience Reward Details"
      >
        {inspectedReward && (
          <div className="space-y-4" data-testid="reward-inspector-dialog">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  {getSourceCategoryShort(inspectedReward.sourceType)}
                </p>
                <h3 className="font-display text-lg font-semibold text-[var(--ink-primary)] mt-0.5">
                  {inspectedReward.label}
                </h3>
              </div>
              <span className="font-mono text-base font-bold tabular-nums text-[var(--ink-primary)] shrink-0">
                {inspectedReward.status === 'reversed' ? '0' : `+${inspectedReward.xpAmount}`} XP
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
              <div className="p-2.5 border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-canvas)]">
                <p className="text-[10px] uppercase text-[var(--ink-muted)]">Status</p>
                <p className="text-[var(--ink-primary)] uppercase font-semibold mt-0.5">
                  {inspectedReward.status}
                </p>
              </div>
              <div className="p-2.5 border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-canvas)]">
                <p className="text-[10px] uppercase text-[var(--ink-muted)]">Session Day</p>
                <p className="text-[var(--ink-primary)] font-semibold mt-0.5">
                  {inspectedReward.sessionDayId}
                </p>
              </div>
              <div className="p-2.5 border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-canvas)]">
                <p className="text-[10px] uppercase text-[var(--ink-muted)]">Recorded</p>
                <p className="text-[var(--ink-secondary)] mt-0.5">
                  {formatShortTimestamp(inspectedReward.createdAt)}
                </p>
              </div>
              <div className="p-2.5 border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-canvas)]">
                <p className="text-[10px] uppercase text-[var(--ink-muted)]">
                  {inspectedReward.status === 'committed'
                    ? 'Committed'
                    : inspectedReward.status === 'reversed'
                      ? 'Reversed'
                      : 'Updated'}
                </p>
                <p className="text-[var(--ink-secondary)] mt-0.5">
                  {formatShortTimestamp(
                    inspectedReward.committedAt ??
                      inspectedReward.reversedAt ??
                      inspectedReward.updatedAt,
                  )}
                </p>
              </div>
            </div>

            <div className="p-3 border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-subtle)]/50 text-xs text-[var(--ink-secondary)] leading-relaxed flex items-start gap-2">
              <Info className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
              <p>{getRewardExplanation(inspectedReward)}</p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={() => setInspectedReward(null)}>
                Close
              </Button>
              {inspectedNav && (
                <Button
                  size="sm"
                  onClick={() => {
                    const targetRoute = inspectedNav.route;
                    setInspectedReward(null);
                    navigate(targetRoute);
                  }}
                >
                  {inspectedNav.label}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </div>
        )}
      </Dialog>

      {/* ================================================================== */}
      {/* Day Settlement History Dialog                                      */}
      {/* ================================================================== */}
      <Dialog
        open={settlementHistoryOpen}
        onClose={() => setSettlementHistoryOpen(false)}
        title="Day Settlement History"
      >
        <div className="space-y-4" data-testid="day-settlement-history">
          <div className="p-3 border border-[var(--border-subtle)] chamfer-xs bg-[var(--surface-subtle)]/50 text-xs text-[var(--ink-secondary)] leading-relaxed">
            Days settle automatically after local midnight (or on demand). Settling validates live completions, locks valid pending XP permanently, and evaluates achievements. Actions logged after a day is settled are saved normally but receive no additional XP for that closed day.
          </div>

          {daySessions.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-4 text-center">
              No days have been settled yet. Complete activities today and close the day to see your first settlement record.
            </p>
          ) : (
            <ul className="space-y-2 max-h-[320px] overflow-y-auto">
              {daySessions.map((session) => (
                <li
                  key={session.dayId}
                  className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-xs font-mono tabular-nums space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ink-primary)]">{session.dayId}</span>
                    <span
                      className={`text-[10px] uppercase tracking-[0.08em] ${
                        session.status === 'closed'
                          ? 'text-[var(--signal-emerald)]'
                          : 'text-[var(--highlight-primary)]'
                      }`}
                    >
                      {session.status === 'closed' ? 'SETTLED' : session.status === 'closing' ? 'SETTLING' : 'ACTIVE'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
                    <span>
                      {session.committedRewardCount} committed
                      {session.invalidatedRewardCount > 0
                        ? ` · ${session.invalidatedRewardCount} invalidated`
                        : ''}
                    </span>
                    <span className="font-semibold text-[var(--ink-primary)]">
                      +{session.committedXpTotal} XP
                    </span>
                  </div>
                  {session.levelAfter > session.levelBefore && (
                    <p className="text-[10px] text-[var(--highlight-primary)]">
                      Permanent Level Up: LV {session.levelBefore} → LV {session.levelAfter}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="flex justify-end">
            <Button size="sm" variant="secondary" onClick={() => setSettlementHistoryOpen(false)}>
              Done
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
