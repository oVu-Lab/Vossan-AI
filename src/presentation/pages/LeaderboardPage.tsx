import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, ChevronLeft, ChevronRight, Medal, RefreshCw, ShieldCheck, Trophy } from 'lucide-react';
import type { LeaderboardPageResponse, LeaderboardPeriod } from '../../domain/premiumContracts';
import { AdBlockPremiumGate, AdSenseSlot } from '../components/AdSenseSlot';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { ChamferPanel } from '../design-system/hud';
import { Button, ErrorState, PageHeader, SegmentedTabs, SkeletonBlock } from '../design-system/primitives';

export const LeaderboardPage: React.FC = () => {
  const { services } = useApp();
  const { experience, account } = usePremium();
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [page, setPage] = useState(1);
  const [board, setBoard] = useState<LeaderboardPageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    if (!experience.showPremiumFeatures || !account) return;
    setLoading(true);
    setError(null);
    try {
      const res = await services.premiumService.getLeaderboard({ period, page, pageSize: 20 });
      setBoard(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [experience.showPremiumFeatures, account, services.premiumService, period, page]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  const renderLeaderboardPreviewDeck = () => (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
      {[
        {
          icon: <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />,
          kicker: 'Anti-Inflation Ledger',
          title: 'Verified Committed XP Only',
          detail:
            'Standings are computed strictly from server-validated committed XP ledger entries after daily session settlement — never unchecked same-day clicks.',
        },
        {
          icon: <Trophy className="w-4 h-4 text-[var(--highlight-primary)]" />,
          kicker: 'Three Ranking Horizons',
          title: 'Weekly, Monthly & All-Time',
          detail:
            'Fresh weekly and monthly cycles let anyone compete on current consistency while all-time standings honor sustained long-term effort.',
        },
        {
          icon: <Award className="w-4 h-4 text-[var(--signal-emerald)]" />,
          kicker: 'Minimal Public Surface',
          title: 'Handle, Level & Badge Only',
          detail:
            'Only your public display name, @handle, rank, and equipped badge appear. Private habits, tasks, reflections, and meals never leave your device.',
        },
      ].map((card) => (
        <ChamferPanel key={card.title} chamfer="md" accentTop className="p-3.5 sm:p-4 flex flex-col justify-between gap-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              {card.icon}
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                {card.kicker}
              </span>
            </div>
            <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">{card.title}</h2>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{card.detail}</p>
          </div>
        </ChamferPanel>
      ))}
    </div>
  );

  if (!experience.showPremiumFeatures) {
    return (
      <div className="space-y-3">
        <PageHeader
          kicker="Premium Mode"
          title="Leaderboard"
          subtitle="Enable Premium Mode in your Profile to view verified XP rankings."
        />
        <ChamferPanel chamfer="lg" accentTop className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
            Vossan AI is currently in Free Local-First Mode. Enable Premium Mode (free during preview) from your Profile page to participate in the verified XP Leaderboard.
          </p>
          <Link to="/profile" className="shrink-0">
            <Button size="sm">Go to Profile</Button>
          </Link>
        </ChamferPanel>
        {renderLeaderboardPreviewDeck()}
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="leaderboard-page">
      <PageHeader
        kicker="Premium · Verified XP"
        title="Leaderboard"
        subtitle="Rankings derived strictly from server-validated committed XP ledger entries."
        actions={
          account ? (
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedTabs<LeaderboardPeriod>
                ariaLabel="Leaderboard ranking period"
                active={period}
                onChange={(next) => {
                  setPeriod(next);
                  setPage(1);
                }}
                items={[
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'all_time', label: 'All Time' },
                ]}
              />
              <Button variant="secondary" size="sm" onClick={() => void loadLeaderboard()} disabled={loading}>
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          ) : undefined
        }
      />

      <AdBlockPremiumGate featureName="Leaderboard">
        {!account ? (
          <div className="space-y-3">
            <ChamferPanel chamfer="lg" accentTop className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
                Sign in to a Vossan AI cloud account in your Profile and sync your committed XP ledger to appear on and view the cross-device Leaderboard.
              </p>
              <Link to="/profile" className="shrink-0">
                <Button size="sm">Sign In on Profile</Button>
              </Link>
            </ChamferPanel>
            {renderLeaderboardPreviewDeck()}
          </div>
        ) : (
          <div className="space-y-3">
            {/* Current User Standing */}
            {board?.currentUserEntry && (
              <ChamferPanel chamfer="md" accentTop className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <Trophy className="w-4 h-4 text-[var(--highlight-primary)] shrink-0" />
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      Your Standing · {board.periodKey}
                    </span>
                    <span className="text-xs font-semibold text-[var(--ink-primary)]">
                      Rank #{board.currentUserEntry.rank} · {board.currentUserEntry.displayName}{' '}
                      <span className="font-mono text-[11px] text-[var(--accent-primary)]">
                        @{board.currentUserEntry.handle}
                      </span>
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                  <span className="text-[var(--ink-primary)] font-semibold">{board.currentUserEntry.periodXp} Period XP</span>
                  <span className="text-[var(--ink-muted)]">
                    LV {board.currentUserEntry.level} · {board.currentUserEntry.verifiedXp} Verified
                  </span>
                </div>
              </ChamferPanel>
            )}

            {/* Main Table */}
            {loading && !board ? (
              <SkeletonBlock className="h-48" />
            ) : error ? (
              <ErrorState title="Could not load leaderboard" message={error} onRetry={loadLeaderboard} />
            ) : !board || board.entries.length === 0 ? (
              <ChamferPanel chamfer="lg" className="p-5 text-center space-y-1.5">
                <Medal className="w-6 h-6 text-[var(--ink-muted)] mx-auto" />
                <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                  No verified XP entries for this period yet
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
                  Complete daily actions, settle your day session, and run Multi-Device Sync from Profile to post verified XP ledger entries.
                </p>
              </ChamferPanel>
            ) : (
              <ChamferPanel chamfer="lg" className="overflow-hidden">
                <div className="overflow-x-auto max-h-[58vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-[var(--surface-elevated)] z-10">
                      <tr className="border-b border-[var(--border-subtle)] text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        <th className="py-2 px-3">Rank</th>
                        <th className="py-2 px-3">Member</th>
                        <th className="py-2 px-3">Level</th>
                        <th className="py-2 px-3 text-right">Period XP</th>
                        <th className="py-2 px-3 text-right">Verified Total</th>
                        <th className="py-2 px-3 text-right">Rewards</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                      {board.entries.map((entry) => {
                        const isSelf = entry.userId === account.userId;
                        return (
                          <tr
                            key={entry.userId}
                            className={isSelf ? 'bg-[var(--accent-soft)]/50' : 'hover:bg-[var(--surface-subtle)]/50'}
                          >
                            <td className="py-1.5 px-3 font-mono font-bold text-[var(--ink-primary)]">
                              #{entry.rank}
                            </td>
                            <td className="py-1.5 px-3">
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-[var(--ink-primary)]">{entry.displayName}</span>
                                <span className="font-mono text-[11px] text-[var(--ink-muted)]">@{entry.handle}</span>
                                {entry.equippedBadgeId && (
                                  <Award className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
                                )}
                              </div>
                            </td>
                            <td className="py-1.5 px-3 font-mono text-[11px] text-[var(--ink-secondary)]">
                              LV {entry.level} · {entry.title}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono font-semibold text-[var(--accent-primary)]">
                              {entry.periodXp}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono text-[11px] text-[var(--ink-secondary)]">
                              {entry.verifiedXp}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono text-[11px] text-[var(--ink-muted)]">
                              {entry.committedRewardCount}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination & Tie-Breaker Footer */}
                <div className="px-3 py-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                    <span>{board.tieBreakerRule}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </Button>
                    <span className="font-mono px-1">Page {board.page}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!board.hasMore || loading}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </ChamferPanel>
            )}
          </div>
        )}
      </AdBlockPremiumGate>

      <AdSenseSlot placementId="leaderboard_banner" />
    </div>
  );
};
