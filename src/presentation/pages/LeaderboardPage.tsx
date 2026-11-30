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

  if (!experience.showPremiumFeatures) {
    return (
      <div className="space-y-5">
        <PageHeader
          kicker="Premium Mode"
          title="Leaderboard"
          subtitle="Enable Premium Mode in your Profile to view verified XP rankings."
        />
        <ChamferPanel chamfer="lg" className="p-6 space-y-3">
          <p className="text-sm text-[var(--ink-secondary)]">
            Vossan AI is currently in Free Local-First Mode. Enable Premium Mode (free during preview) from your Profile page to participate in the verified XP Leaderboard.
          </p>
          <Link to="/profile">
            <Button>Go to Profile</Button>
          </Link>
        </ChamferPanel>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="leaderboard-page">
      <PageHeader
        kicker="Premium · Verified XP"
        title="Leaderboard"
        subtitle="Rankings derived strictly from server-validated committed XP ledger entries. No private reflections or Coach history are ever shared."
      />

      <AdBlockPremiumGate featureName="Leaderboard">
        {!account ? (
          <ChamferPanel chamfer="lg" className="p-6 space-y-3">
            <p className="text-sm text-[var(--ink-secondary)]">
              Sign in to a Vossan AI cloud account in your Profile and sync your committed XP ledger to appear on and view the cross-device Leaderboard.
            </p>
            <Link to="/profile">
              <Button>Sign In on Profile</Button>
            </Link>
          </ChamferPanel>
        ) : (
          <div className="space-y-4">
            {/* Period Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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

            {/* Current User Standing */}
            {board?.currentUserEntry && (
              <ChamferPanel chamfer="md" accentTop className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Trophy className="w-5 h-5 text-[var(--highlight-primary)]" />
                  <div>
                    <p className="text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      Your Standing · {board.periodKey}
                    </p>
                    <p className="text-sm font-semibold text-[var(--ink-primary)]">
                      Rank #{board.currentUserEntry.rank} · {board.currentUserEntry.displayName}{' '}
                      <span className="font-mono text-xs text-[var(--accent-primary)]">
                        @{board.currentUserEntry.handle}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="text-right font-mono text-xs">
                  <p className="text-[var(--ink-primary)] font-semibold">{board.currentUserEntry.periodXp} Period XP</p>
                  <p className="text-[var(--ink-muted)]">
                    LV {board.currentUserEntry.level} · {board.currentUserEntry.verifiedXp} Total Verified XP
                  </p>
                </div>
              </ChamferPanel>
            )}

            {/* Main Table */}
            {loading && !board ? (
              <SkeletonBlock className="h-64" />
            ) : error ? (
              <ErrorState title="Could not load leaderboard" message={error} onRetry={loadLeaderboard} />
            ) : !board || board.entries.length === 0 ? (
              <ChamferPanel chamfer="lg" className="p-8 text-center space-y-2">
                <Medal className="w-8 h-8 text-[var(--ink-muted)] mx-auto" />
                <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                  No verified XP entries for this period yet
                </h2>
                <p className="text-sm text-[var(--ink-secondary)] max-w-md mx-auto">
                  Complete daily actions, settle your day session, and run Multi-Device Sync from Profile to post verified XP ledger entries.
                </p>
              </ChamferPanel>
            ) : (
              <ChamferPanel chamfer="lg" className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        <th className="py-3 px-4">Rank</th>
                        <th className="py-3 px-4">Member</th>
                        <th className="py-3 px-4">Level</th>
                        <th className="py-3 px-4 text-right">Period XP</th>
                        <th className="py-3 px-4 text-right">Verified Total</th>
                        <th className="py-3 px-4 text-right">Rewards</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                      {board.entries.map((entry) => {
                        const isSelf = entry.userId === account.userId;
                        return (
                          <tr
                            key={entry.userId}
                            className={isSelf ? 'bg-[var(--accent-soft)]/50' : 'hover:bg-[var(--surface-subtle)]/50'}
                          >
                            <td className="py-3 px-4 font-mono font-bold text-[var(--ink-primary)]">
                              #{entry.rank}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-[var(--ink-primary)]">{entry.displayName}</span>
                                <span className="font-mono text-xs text-[var(--ink-muted)]">@{entry.handle}</span>
                                {entry.equippedBadgeId && (
                                  <Award className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-[var(--ink-secondary)]">
                              LV {entry.level} · {entry.title}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-[var(--accent-primary)]">
                              {entry.periodXp}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs text-[var(--ink-secondary)]">
                              {entry.verifiedXp}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs text-[var(--ink-muted)]">
                              {entry.committedRewardCount}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination & Tie-Breaker Footer */}
                <div className="p-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--ink-muted)]">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    <span>{board.tieBreakerRule}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </Button>
                    <span className="font-mono">Page {board.page}</span>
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
