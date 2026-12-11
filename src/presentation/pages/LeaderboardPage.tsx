import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, ChevronLeft, ChevronRight, Flag, Medal, RefreshCw, ShieldCheck, Trophy } from 'lucide-react';
import type {
  CommunityReportReason,
  LeaderboardPageResponse,
  LeaderboardPeriod,
} from '../../domain/premiumContracts';
import { COMMUNITY_REPORT_REASONS } from '../../domain/premiumContracts';
import { AdBlockPremiumGate, AdSenseSlot } from '../components/AdSenseSlot';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { AnimatePresence, motion } from 'motion/react';
import { MECHA_SPRING_SNAPPY } from '../design-system/interactionCraft';
import { CommandHeader } from '../design-system/hud';
import {
  Button,
  Dialog,
  ErrorState,
  SegmentedTabs,
  Select,
  SkeletonBlock,
  TextArea,
} from '../design-system/primitives';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';

const LEADERBOARD_PERIODS = ['weekly', 'monthly', 'all_time'] as const;

export const LeaderboardPage: React.FC = () => {
  const { services, pushToast } = useApp();
  const { experience, account, updateAccountProfile } = usePremium();
  const [period, setPeriod] = useSyncedQueryParam<LeaderboardPeriod>('period', LEADERBOARD_PERIODS, 'weekly');
  const [page, setPage] = useState(1);
  const [board, setBoard] = useState<LeaderboardPageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visibilityBusy, setVisibilityBusy] = useState(false);

  const [nicknameReportTarget, setNicknameReportTarget] = useState<{
    userId: string;
    displayName: string;
    handle: string;
  } | null>(null);
  const [nicknameReportReason, setNicknameReportReason] = useState<CommunityReportReason>('spam');
  const [nicknameReportDetails, setNicknameReportDetails] = useState('');
  const [submittingNicknameReport, setSubmittingNicknameReport] = useState(false);

  const handleNicknameReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nicknameReportTarget || submittingNicknameReport) return;
    setSubmittingNicknameReport(true);
    try {
      await services.premiumService.reportLeaderboardNickname({
        targetUserId: nicknameReportTarget.userId,
        reason: nicknameReportReason,
        details: nicknameReportDetails.trim() || undefined,
      });
      setNicknameReportTarget(null);
      setNicknameReportDetails('');
      pushToast({ title: 'Nickname report submitted', tone: 'info' });
    } catch (err) {
      pushToast({
        title: 'Report failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSubmittingNicknameReport(false);
    }
  };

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

  // Leaderboard visibility: routed through CSRF-protected PremiumContext PATCH /api/auth/profile
  const handleVisibilityToggle = async (next: boolean) => {
    if (!account || visibilityBusy) return;
    setVisibilityBusy(true);
    try {
      await updateAccountProfile({ leaderboardOptedIn: next });
      pushToast({
        title: next ? 'You are now visible on the Leaderboard' : 'You are now hidden from the Leaderboard',
        description: next
          ? 'Your nickname, level, and verified XP appear in rankings.'
          : 'Your nickname no longer appears in rankings. You can re-enable it anytime.',
        tone: 'info',
      });
      await loadLeaderboard();
    } catch (err) {
      pushToast({
        title: 'Could not update leaderboard visibility',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setVisibilityBusy(false);
    }
  };

  const renderLeaderboardPrinciples = () => (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-[var(--endfield-hairline)]">
      {[
        {
          icon: <ShieldCheck className="w-4 h-4 text-[var(--endfield-accent)]" />,
          title: 'Verified Committed XP',
          detail: 'Computed strictly from settled daily XP ledger entries.',
        },
        {
          icon: <Trophy className="w-4 h-4 text-[var(--highlight-primary)]" />,
          title: 'Weekly, Monthly & All-Time',
          detail: 'Fresh seasonal resets alongside long-term standing.',
        },
        {
          icon: <Award className="w-4 h-4 text-[var(--signal-emerald)]" />,
          title: 'Handle & Badge Only',
          detail: 'Private habits, tasks, and notes never leave your device.',
        },
      ].map((item) => (
        <div key={item.title} className="space-y-1">
          <div className="flex items-center gap-2">
            {item.icon}
            <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">{item.title}</h2>
          </div>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{item.detail}</p>
        </div>
      ))}
    </div>
  );

  if (!experience.showPremiumFeatures) {
    return (
      <div className="flex flex-col gap-5">
        <CommandHeader code="LB-01" title="Leaderboard" subtitle="Verified XP standings" />
        <div className="border-l-2 border-l-[var(--endfield-accent)] pl-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
              Enable Premium Mode to join verified rankings
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Opt-in standings use your nickname and settled XP only — never your private workspace data.
            </p>
          </div>
          <Link to="/profile" className="vossan-focal-cta min-h-[36px] px-4 py-1.5 text-xs shrink-0">
            Go to Profile
          </Link>
        </div>
        {renderLeaderboardPrinciples()}
      </div>
    );
  }

  const topThree = board && board.page === 1 && board.entries.length >= 3 ? board.entries.slice(0, 3) : null;

  return (
    <div className="flex flex-col gap-4" data-testid="leaderboard-page">
      <CommandHeader
        code="LB-01"
        title="Leaderboard"
        subtitle={board ? `${board.periodKey} standings` : 'Verified XP standings'}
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
              <Button
                variant="secondary"
                size="sm"
                className="vossan-hw-interactive"
                onClick={() => void loadLeaderboard()}
                disabled={loading}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          ) : undefined
        }
      />

      <AdBlockPremiumGate featureName="Leaderboard">
        {!account ? (
          <div className="flex flex-col gap-5">
            <div className="border-l-2 border-l-[var(--endfield-accent)] pl-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
                  Sign in to view verified rankings
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Sign in on Profile and sync your XP ledger to appear on the seasonal board.
                </p>
              </div>
              <Link to="/profile" className="vossan-focal-cta min-h-[36px] px-4 py-1.5 text-xs shrink-0">
                Sign In on Profile
              </Link>
            </div>
            {renderLeaderboardPrinciples()}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Inline Visibility Strip + Current Standing */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[var(--endfield-hairline)]">
              <label className="flex items-center gap-2.5 text-xs text-[var(--ink-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="toggle-leaderboard-visibility"
                  disabled={visibilityBusy}
                  checked={Boolean(account.leaderboardOptedIn)}
                  onChange={(e) => void handleVisibilityToggle(e.target.checked)}
                  className="mecha-hit-expand w-4 h-4 accent-[var(--endfield-accent)] cursor-pointer"
                />
                <span>
                  <strong className="text-[var(--ink-primary)]">Show me on the Leaderboard</strong>
                  {' · '}
                  {account.ageBand === '13_15'
                    ? 'Hidden by default for ages 13–15 (nickname only).'
                    : 'Nickname only — hide anytime.'}
                </span>
              </label>

              {board?.currentUserEntry && (
                <div className="flex items-baseline gap-3 font-mono text-xs vossan-tabular shrink-0">
                  <span className="text-[var(--endfield-accent)] font-bold">
                    Rank #{board.currentUserEntry.rank}
                  </span>
                  <span className="text-[var(--ink-primary)] font-semibold">
                    {board.currentUserEntry.periodXp} XP
                  </span>
                  <span className="text-[var(--ink-muted)]">
                    LV {board.currentUserEntry.level}
                  </span>
                </div>
              )}
            </div>

            <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${period}-${page}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={MECHA_SPRING_SNAPPY}
              className="flex flex-col gap-4"
            >
            {/* Asymmetric Podium Strip (Top 3 on Page 1) */}
            {topThree && (
              <section aria-label="Top 3 standings" className="grid grid-cols-1 md:grid-cols-12 gap-3 pb-2">
                {topThree.map((entry, idx) => (
                  <div
                    key={entry.userId}
                    className={`vossan-hw-container border-l-2 pl-3.5 py-2 flex items-baseline justify-between gap-3 ${
                      idx === 0
                        ? 'md:col-span-6 border-l-[var(--highlight-primary)] bg-[var(--surface-subtle)]/40 pr-3'
                        : 'md:col-span-3 border-l-[var(--endfield-accent)]/60 pr-2'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                        #{entry.rank} · LV {entry.level}
                      </span>
                      <p className="font-display text-sm font-bold text-[var(--ink-primary)] truncate">
                        {entry.displayName}
                      </p>
                      <p className="font-mono text-[10.5px] text-[var(--ink-muted)] truncate">@{entry.handle}</p>
                    </div>
                    <span className="font-mono text-sm font-bold vossan-tabular text-[var(--endfield-accent)] shrink-0">
                      {entry.periodXp} XP
                    </span>
                  </div>
                ))}
              </section>
            )}

            {/* Main Rank Ledger */}
            {loading && !board ? (
              <SkeletonBlock className="h-48" />
            ) : error ? (
              <ErrorState title="Could not load leaderboard" message={error} onRetry={loadLeaderboard} />
            ) : !board || board.entries.length === 0 ? (
              <div className="py-10 flex flex-col items-center text-center gap-2">
                <Medal className="w-5 h-5 text-[var(--endfield-accent)]" />
                <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
                  No verified XP entries for this period yet
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] max-w-md">
                  Complete daily actions, settle your day session, and sync from Profile to post verified XP entries.
                </p>
              </div>
            ) : (
              <div className="border-t border-b border-[var(--endfield-hairline)]">
                <div className="overflow-x-auto max-h-[60vh] overflow-y-auto overscroll-contain mecha-anchor-stream">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-[var(--surface-canvas)] z-10">
                      <tr className="border-b border-[var(--endfield-hairline)] text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                        <th className="py-2.5 px-3">Rank</th>
                        <th className="py-2.5 px-3">Member</th>
                        <th className="py-2.5 px-3">Level</th>
                        <th className="py-2.5 px-3 text-right">Period XP</th>
                        <th className="py-2.5 px-3 text-right">Verified</th>
                        <th className="py-2.5 px-3 text-right">Rewards</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--endfield-hairline)]/70 text-xs">
                      {board.entries.map((entry) => {
                        const isSelf = entry.userId === account.userId;
                        return (
                          <tr
                            key={entry.userId}
                            className={isSelf ? 'bg-[var(--accent-soft)]/50' : 'hover:bg-[var(--surface-subtle)]/40'}
                          >
                            <td className="py-2 px-3 font-mono font-bold vossan-tabular text-[var(--ink-primary)]">
                              #{entry.rank}
                            </td>
                            <td className="py-2 px-3">
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-[var(--ink-primary)]">{entry.displayName}</span>
                                <span className="font-mono text-[11px] text-[var(--ink-muted)]">@{entry.handle}</span>
                                {entry.equippedBadgeId && (
                                  <Award className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] vossan-tabular text-[var(--ink-secondary)]">
                              LV {entry.level} · {entry.title}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold vossan-tabular text-[var(--endfield-accent)]">
                              {entry.periodXp}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-[11px] vossan-tabular text-[var(--ink-secondary)]">
                              {entry.verifiedXp}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-[11px] vossan-tabular text-[var(--ink-muted)]">
                              {entry.committedRewardCount}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {!isSelf && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  data-testid={`report-nickname-${entry.userId}`}
                                  onClick={() =>
                                    setNicknameReportTarget({
                                      userId: entry.userId,
                                      displayName: entry.displayName,
                                      handle: entry.handle,
                                    })
                                  }
                                  aria-label={`Report nickname of ${entry.displayName}`}
                                >
                                  <Flag className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination & Tie-Breaker Footer */}
                <div className="px-3 py-2.5 border-t border-[var(--endfield-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" />
                    <span>{board.tieBreakerRule}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="vossan-hw-interactive"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </Button>
                    <span className="font-mono vossan-tabular px-1">Page {board.page}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="vossan-hw-interactive"
                      disabled={!board.hasMore || loading}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
            </motion.div>
            </AnimatePresence>
          </div>
        )}
      </AdBlockPremiumGate>

      {/* Report Nickname Dialog */}
      <Dialog
        open={Boolean(nicknameReportTarget)}
        onClose={() => setNicknameReportTarget(null)}
        title={
          nicknameReportTarget
            ? `Report Nickname: ${nicknameReportTarget.displayName} (@${nicknameReportTarget.handle})`
            : 'Report Nickname'
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleNicknameReportSubmit} className="space-y-4">
          <Select
            label="Reason"
            value={nicknameReportReason}
            onChange={(e) => setNicknameReportReason(e.target.value as CommunityReportReason)}
            options={[...COMMUNITY_REPORT_REASONS]}
          />
          <TextArea
            label="Details (optional)"
            rows={3}
            value={nicknameReportDetails}
            onChange={(e) => setNicknameReportDetails(e.target.value)}
            placeholder="Share any helpful context for moderation review."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setNicknameReportTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submittingNicknameReport}>
              {submittingNicknameReport ? 'Submitting...' : 'Submit Report'}
            </Button>
          </div>
        </form>
      </Dialog>

      <AdSenseSlot placementId="leaderboard_banner" />
    </div>
  );
};
