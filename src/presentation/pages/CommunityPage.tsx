import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Flag,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  User,
  UserX,
} from 'lucide-react';
import type {
  CommunityBlock,
  CommunityCommentRecord,
  CommunityFeedResponse,
  CommunityPostCategory,
  CommunityPostDetailResponse,
  CommunityPostRecord,
  CommunityReportReason,
  CommunityStanding,
  PublicCommunityProfile,
} from '../../domain/premiumContracts';
import {
  COMMUNITY_REPORT_REASONS,
  COMMUNITY_SCREENING_DISCLOSURE_NOTICE,
  COMMUNITY_SCREENING_NOTICE_STORAGE_KEY,
} from '../../domain/premiumContracts';
import { AdBlockPremiumGate, AdSenseSlot } from '../components/AdSenseSlot';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { AnimatePresence, motion } from 'motion/react';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { MECHA_SPRING_SNAPPY, triggerMicroHaptic, useSessionDraft } from '../design-system/interactionCraft';
import { playInterfaceSound } from '../design-system/sound';
import { CommandHeader } from '../design-system/hud';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
import {
  Button,
  Dialog,
  ErrorState,
  Input,
  Select,
  SkeletonBlock,
  TextArea,
} from '../design-system/primitives';


function extractScreeningRejection(
  err: unknown,
): { mappedCategory?: string; message: string } | null {
  if (!err || typeof err !== 'object') return null;
  const rec = err as { appealEligible?: unknown; mappedCategory?: unknown; message?: unknown };
  if (rec.appealEligible !== true) return null;
  return {
    mappedCategory: typeof rec.mappedCategory === 'string' ? rec.mappedCategory : undefined,
    message: typeof rec.message === 'string' ? rec.message : 'Blocked by automated safety screening.',
  };
}

const CATEGORY_OPTIONS: Array<{ value: CommunityPostCategory; label: string }> = [
  { value: 'milestone', label: 'Milestone' },
  { value: 'habit_tip', label: 'Habit Tip' },
  { value: 'reflection_prompt', label: 'Reflection Prompt' },
  { value: 'accountability', label: 'Accountability' },
  { value: 'question', label: 'Question' },
];

export const CommunityPage: React.FC = () => {
  const { services, pushToast } = useApp();
  const { experience, account } = usePremium();

  const [categoryFilter, setCategoryFilter] = useSyncedQueryParam<string>(
    'category',
    ['', 'milestone', 'habit_tip', 'reflection_prompt', 'accountability', 'question'],
    '',
  );
  const [page, setPage] = useState(1);
  const [feed, setFeed] = useState<CommunityFeedResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<CommunityPostCategory>('milestone');
  const [newTitle, setNewTitle] = useSessionDraft('community:new-post:title', '');
  const [newBody, setNewBody] = useSessionDraft('community:new-post:body', '');
  const [submittingPost, setSubmittingPost] = useState(false);
  const [submittingPostEdit, setSubmittingPostEdit] = useState(false);
  const [submittingCommentEdit, setSubmittingCommentEdit] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);

  // Post Detail & Comments
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [postDetail, setPostDetail] = useState<CommunityPostDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  // Editing own post / comment
  const [editingPost, setEditingPost] = useState<CommunityPostRecord | null>(null);
  const [editPostTitle, setEditPostTitle] = useState('');
  const [editPostBody, setEditPostBody] = useState('');
  const [editingComment, setEditingComment] = useState<CommunityCommentRecord | null>(null);
  const [editCommentBody, setEditCommentBody] = useState('');

  // Reporting modal
  const [reportTarget, setReportTarget] = useState<{ type: 'post' | 'comment'; id: string } | null>(null);
  const [reportReason, setReportReason] = useState<CommunityReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');

  // Public Profile modal
  const [viewedProfile, setViewedProfile] = useState<PublicCommunityProfile | null>(null);

  // Community standing (guidelines / screening disclosure / bans / pauses) and blocks
  const [standing, setStanding] = useState<CommunityStanding | null>(null);
  const [guidelinesChecked, setGuidelinesChecked] = useState(false);
  const [screeningRejection, setScreeningRejection] = useState<{
    targetType: 'post' | 'comment';
    mappedCategory?: string;
    message: string;
  } | null>(null);
  const [requestingHumanReview, setRequestingHumanReview] = useState(false);
  const [blocks, setBlocks] = useState<CommunityBlock[]>([]);
  const [blockingUserId, setBlockingUserId] = useState<string | null>(null);
  const [unblockingUserId, setUnblockingUserId] = useState<string | null>(null);

  const loadStanding = useCallback(async () => {
    if (!account) return;
    try {
      const res = await services.premiumService.getCommunityStanding();
      setStanding(res);
      setGuidelinesChecked(Boolean(res.guidelinesAcceptedAtIso));
    } catch {
      // Standing is best-effort: the feed still works without it.
    }
  }, [account, services.premiumService]);

  const loadBlocks = useCallback(async () => {
    if (!account) return;
    try {
      const res = await services.premiumService.listCommunityBlocks();
      setBlocks(res);
    } catch {
      // Blocks list is best-effort.
    }
  }, [account, services.premiumService]);

  useEffect(() => {
    void loadStanding();
    void loadBlocks();
  }, [loadStanding, loadBlocks]);

  const screeningNoticeShown = Boolean(standing?.screeningNoticeShownAtIso);

  const recordScreeningNoticeLocal = (iso: string) => {
    try {
      window.localStorage.setItem(COMMUNITY_SCREENING_NOTICE_STORAGE_KEY, iso);
    } catch {
      // Best-effort local timestamp mirror.
    }
  };

  const handleRequestHumanReview = async () => {
    if (!screeningRejection || requestingHumanReview) return;
    setRequestingHumanReview(true);
    try {
      await services.premiumService.submitCommunityAppeal({
        targetType: screeningRejection.targetType,
        mappedCategory: screeningRejection.mappedCategory,
        reason: screeningRejection.message,
      });
      setScreeningRejection(null);
      pushToast({
        title: 'Human review requested',
        description: 'A moderator will review your screening appeal.',
        tone: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Could not submit review request',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setRequestingHumanReview(false);
    }
  };
  const pausedUntilMs = standing?.pausedUntilIso
    ? new Date(standing.pausedUntilIso).getTime()
    : null;
  const isPaused = pausedUntilMs !== null && pausedUntilMs > Date.now();
  const isBanned = Boolean(standing?.banned);

  const loadFeed = useCallback(async () => {
    if (!experience.showPremiumFeatures || !account) return;
    setLoading(true);
    setError(null);
    try {
      const res = await services.premiumService.listCommunityPosts({
        page,
        pageSize: 12,
        category: categoryFilter || undefined,
      });
      setFeed(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load community feed.');
    } finally {
      setLoading(false);
    }
  }, [experience.showPremiumFeatures, account, services.premiumService, page, categoryFilter]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const openPostDetail = useCallback(
    async (postId: string) => {
      setSelectedPostId(postId);
      setDetailLoading(true);
      try {
        const detail = await services.premiumService.getCommunityPostDetail(postId, 1);
        setPostDetail(detail);
      } catch (err) {
        pushToast({
          title: 'Could not load post',
          description: err instanceof Error ? err.message : 'Please try again.',
          tone: 'error',
        });
      } finally {
        setDetailLoading(false);
      }
    },
    [services.premiumService, pushToast],
  );

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingPost(true);
    setScreeningRejection(null);
    try {
      const guidelinesAlreadyAccepted = Boolean(standing?.guidelinesAcceptedAtIso);
      if (!guidelinesAlreadyAccepted) {
        if (!guidelinesChecked) {
          pushToast({
            title: 'Please agree to the Community Guidelines',
            description: 'Read and agree to the Community Guidelines before publishing.',
            tone: 'error',
          });
          return;
        }
        const accepted = await services.premiumService.acceptCommunityGuidelines();
        if (accepted.screeningNoticeShownAtIso) {
          recordScreeningNoticeLocal(accepted.screeningNoticeShownAtIso);
        }
        await loadStanding();
      } else if (!screeningNoticeShown) {
        const ack = await services.premiumService.acknowledgeCommunityScreeningNotice();
        recordScreeningNoticeLocal(ack.screeningNoticeShownAtIso);
        await loadStanding();
      }
      const created = await services.premiumService.createCommunityPost({
        category: newCategory,
        title: newTitle.trim(),
        body: newBody.trim(),
      });
      setNewTitle('');
      setNewBody('');
      setComposerOpen(false);
      setPage(1);
      playInterfaceSound('complete');
      triggerMicroHaptic('confirm');
      emitMechaVfx({
        x: Math.round(window.innerWidth * 0.5),
        y: Math.round(window.innerHeight * 0.34),
        color: '#2CF6FF',
        xpLabel: undefined,
        sparkCount: 10,
      });
      await loadFeed();
      pushToast({
        title:
          created.status === 'pending_review'
            ? 'Your post is being reviewed.'
            : 'Post published to Community',
        tone: created.status === 'pending_review' ? 'info' : 'success',
      });
    } catch (err) {
      const rejection = extractScreeningRejection(err);
      if (rejection) {
        setScreeningRejection({
          targetType: 'post',
          mappedCategory: rejection.mappedCategory,
          message: rejection.message,
        });
      }
      pushToast({
        title: 'Could not publish post',
        description: err instanceof Error ? err.message : 'Please check your input.',
        tone: 'error',
      });
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleBlockAuthor = async (authorUserId: string, authorDisplayName: string) => {
    if (blockingUserId) return;
    setBlockingUserId(authorUserId);
    try {
      await services.premiumService.blockCommunityUser(authorUserId);
      setViewedProfile(null);
      await loadBlocks();
      await loadFeed();
      pushToast({ title: `Blocked ${authorDisplayName}`, tone: 'info' });
    } catch (err) {
      pushToast({
        title: 'Could not block user',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setBlockingUserId(null);
    }
  };

  const handleUnblockUser = async (blockedUserId: string) => {
    if (unblockingUserId) return;
    setUnblockingUserId(blockedUserId);
    try {
      await services.premiumService.unblockCommunityUser(blockedUserId);
      await loadBlocks();
      await loadFeed();
      pushToast({ title: 'User unblocked', tone: 'info' });
    } catch (err) {
      pushToast({
        title: 'Could not unblock user',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setUnblockingUserId(null);
    }
  };

  const handleUpdatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost || submittingPostEdit) return;
    setSubmittingPostEdit(true);
    try {
      const updated = await services.premiumService.updateCommunityPost(editingPost.id, {
        title: editPostTitle.trim(),
        body: editPostBody.trim(),
      });
      setEditingPost(null);
      await loadFeed();
      if (selectedPostId === editingPost.id) await openPostDetail(editingPost.id);
      pushToast({
        title: updated.status === 'pending_review' ? 'Your post is being reviewed.' : 'Post updated',
        tone: updated.status === 'pending_review' ? 'info' : 'success',
      });
    } catch (err) {
      const rejection = extractScreeningRejection(err);
      if (rejection) {
        setScreeningRejection({
          targetType: 'post',
          mappedCategory: rejection.mappedCategory,
          message: rejection.message,
        });
      }
      pushToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSubmittingPostEdit(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (deletingItemId) return;
    setDeletingItemId(postId);
    try {
      await services.premiumService.deleteCommunityPost(postId);
      if (selectedPostId === postId) {
        setSelectedPostId(null);
        setPostDetail(null);
      }
      await loadFeed();
      pushToast({ title: 'Post deleted', tone: 'info' });
    } catch (err) {
      pushToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleCreateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPostId || !commentBody.trim()) return;
    setSubmittingComment(true);
    try {
      if (!screeningNoticeShown) {
        const ack = await services.premiumService.acknowledgeCommunityScreeningNotice();
        recordScreeningNoticeLocal(ack.screeningNoticeShownAtIso);
        await loadStanding();
      }
      const created = await services.premiumService.createCommunityComment(selectedPostId, commentBody.trim());
      setCommentBody('');
      await openPostDetail(selectedPostId);
      await loadFeed();
      pushToast({
        title: created.status === 'pending_review' ? 'Your post is being reviewed.' : 'Comment posted',
        tone: created.status === 'pending_review' ? 'info' : 'success',
      });
    } catch (err) {
      const rejection = extractScreeningRejection(err);
      if (rejection) {
        setScreeningRejection({
          targetType: 'comment',
          mappedCategory: rejection.mappedCategory,
          message: rejection.message,
        });
      }
      pushToast({
        title: 'Could not post comment',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleUpdateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingComment || !selectedPostId || submittingCommentEdit) return;
    setSubmittingCommentEdit(true);
    try {
      const updated = await services.premiumService.updateCommunityComment(editingComment.id, editCommentBody.trim());
      setEditingComment(null);
      await openPostDetail(selectedPostId);
      pushToast({
        title: updated.status === 'pending_review' ? 'Your post is being reviewed.' : 'Comment updated',
        tone: updated.status === 'pending_review' ? 'info' : 'success',
      });
    } catch (err) {
      const rejection = extractScreeningRejection(err);
      if (rejection) {
        setScreeningRejection({
          targetType: 'comment',
          mappedCategory: rejection.mappedCategory,
          message: rejection.message,
        });
      }
      pushToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSubmittingCommentEdit(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!selectedPostId || deletingItemId) return;
    setDeletingItemId(commentId);
    try {
      await services.premiumService.deleteCommunityComment(commentId);
      await openPostDetail(selectedPostId);
      await loadFeed();
      pushToast({ title: 'Comment deleted', tone: 'info' });
    } catch (err) {
      pushToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || submittingReport) return;
    setSubmittingReport(true);
    try {
      const res = await services.premiumService.reportCommunityContent({
        targetType: reportTarget.type,
        targetId: reportTarget.id,
        reason: reportReason,
        details: reportDetails.trim() || undefined,
      });
      setReportTarget(null);
      setReportDetails('');
      pushToast({
        title: res.alreadyReported ? 'Already reported' : 'Report submitted',
        description: res.targetAutoHidden
          ? 'This content has been hidden pending moderation review.'
          : 'Thank you for helping keep the community constructive.',
        tone: 'info',
      });
      if (res.targetAutoHidden) {
        await loadFeed();
        if (selectedPostId) await openPostDetail(selectedPostId);
      }
    } catch (err) {
      pushToast({
        title: 'Report failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleOpenProfile = async (handle: string) => {
    try {
      const prof = await services.premiumService.getPublicCommunityProfile(handle);
      setViewedProfile(prof);
    } catch (err) {
      pushToast({
        title: 'Could not load public profile',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const renderCommunityPreviewDeck = () => (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start pt-3 border-t border-[var(--border-subtle)]">
      <section className="lg:col-span-7 space-y-2.5">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
          Discussion Channels
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {['Milestone', 'Habit Tip', 'Reflection Prompt', 'Accountability', 'Question'].map((name) => (
            <div
              key={name}
              className="px-3 py-2 border-l-2 border-l-[var(--accent-primary)] border-y border-r border-[var(--border-subtle)] bg-[var(--surface-panel)]/45 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-primary)]"
            >
              {name}
            </div>
          ))}
        </div>
      </section>

      <section className="lg:col-span-5 lg:border-l lg:border-[var(--border-subtle)] lg:pl-4 space-y-2">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--signal-emerald)]">
          Privacy &amp; Safety
        </h2>
        <ul className="space-y-1.5 text-xs text-[var(--ink-secondary)]">
          <li>• Shows only display name, @handle, and level.</li>
          <li>• Edit or delete your posts and comments anytime.</li>
          <li>• One-click reporting with automatic safety holds.</li>
        </ul>
      </section>
    </div>
  );

  if (!experience.showPremiumFeatures) {
    return (
      <div className="flex flex-col gap-3">
        <CommandHeader code="COM-01" title="Community" subtitle="Peer milestones, habit systems, and reflection prompts" />
        <div className="py-3 px-4 border-l-2 border-l-[var(--accent-primary)] border-y border-r border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
            Enable Premium Mode in Profile to join Community discussions.
          </p>
          <Link to="/profile" className="shrink-0">
            <Button size="sm" className="vossan-focal-cta">Go to Profile</Button>
          </Link>
        </div>
        {renderCommunityPreviewDeck()}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3" data-testid="community-page">
      <CommandHeader
        code="COM-01"
        title="Community"
        subtitle="Milestones, habit tips, and accountability threads"
        actions={
          account ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Category Filter"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="vossan-hw-interactive min-h-[44px] sm:min-h-[28px] px-2.5 py-1 mecha-input text-xs text-[var(--ink-primary)] focus:outline-none"
              >
                <option value="">All Categories</option>
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Button size="sm" className="vossan-focal-cta" onClick={() => setComposerOpen(true)} data-testid="new-post-button">
                <Plus className="w-3.5 h-3.5" />
                New Post
              </Button>
            </div>
          ) : undefined
        }
      />

      <AdBlockPremiumGate featureName="Community">
        {!account ? (
          <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
            <div className="py-3 px-4 border-l-2 border-l-[var(--accent-primary)] border-y border-r border-[var(--border-subtle)] bg-[var(--surface-panel)]/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
                Sign in on Profile to view the feed and join discussions.
              </p>
              <Link to="/profile" className="shrink-0">
                <Button size="sm" className="vossan-focal-cta">Sign In on Profile</Button>
              </Link>
            </div>
            {renderCommunityPreviewDeck()}
          </div>
        ) : (
          <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
            {/* Standing banner (PR 3): banned / paused state */}
            {(isBanned || isPaused) && (
              <div
                className="px-3.5 py-2.5 border-l-2 border-l-[var(--state-danger)] border-y border-r border-[var(--border-subtle)] bg-[var(--surface-panel)]/65"
                data-testid="community-standing-banner"
              >
                <p className="text-xs text-[var(--ink-primary)]">
                  {isBanned
                    ? `Your community access is suspended${standing?.bannedReason ? `: ${standing.bannedReason}` : '.'}`
                    : `Your community access is paused until ${standing?.pausedUntilIso ? new Date(standing.pausedUntilIso).toLocaleString() : 'further notice'}.`}
                </p>
              </div>
            )}

            {/* Feed */}
            {loading && !feed ? (
              <SkeletonBlock className="h-48" />
            ) : error ? (
              <ErrorState title="Could not load community feed" message={error} onRetry={loadFeed} />
            ) : !feed || feed.posts.length === 0 ? (
              <div className="py-10 px-4 border-y border-[var(--border-subtle)] flex flex-col items-center justify-center text-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center chamfer-xs border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                  <MessageSquare className="w-4 h-4" />
                </span>
                <h2 className="font-display text-sm font-bold text-[var(--ink-primary)]">
                  {categoryFilter ? 'No posts in this category yet' : 'No posts yet'}
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] max-w-md">
                  {categoryFilter
                    ? 'Try clearing the category filter or publish the first thread here.'
                    : 'Start the conversation by sharing a milestone, habit tip, or reflection prompt.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {categoryFilter && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setCategoryFilter('');
                        setPage(1);
                      }}
                    >
                      Show all categories
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setComposerOpen(true)}>
                    <Plus className="w-3.5 h-3.5" />
                    New Post
                  </Button>
                </div>
              </div>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`community-${categoryFilter || 'all'}-${page}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
                transition={MECHA_SPRING_SNAPPY}
                className="flex min-h-0 flex-1 flex-col gap-3"
              >
                <div
                  className={`mecha-anchor-stream grid ${
                    feed.posts.length === 1 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'
                  } gap-3 items-stretch`}
                >
                  <AnimatePresence initial={false} mode="popLayout">
                  {feed.posts.map((post) => (
                    <motion.article
                      layout
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, transition: { duration: 0.08 } }}
                      transition={MECHA_SPRING_SNAPPY}
                      key={post.id}
                      className="vossan-hw-container p-3.5 border-t-2 border-t-[var(--border-strong)] hover:border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/50 transition-colors flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                              <span className="px-1.5 py-0.5 chamfer-xs font-mono text-[10px] uppercase tracking-[0.08em] border border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                                {post.category.replace('_', ' ')}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleOpenProfile(post.author.handle)}
                                className="font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] cursor-pointer truncate"
                              >
                                {post.author.displayName}{' '}
                                <span className="font-mono text-[var(--ink-muted)]">@{post.author.handle}</span>
                              </button>
                              <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                                LV {post.author.level} · {new Date(post.createdAtIso).toLocaleDateString()}
                                {post.edited ? ' · edited' : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void openPostDetail(post.id)}
                              className="text-left font-display text-sm font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-primary)] cursor-pointer block truncate w-full"
                            >
                              {post.title}
                            </button>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {post.isOwnPost ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setEditingPost(post);
                                    setEditPostTitle(post.title);
                                    setEditPostBody(post.body);
                                  }}
                                  aria-label="Edit post"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => void handleDeletePost(post.id)}
                                  disabled={Boolean(deletingItemId)}
                                  aria-label="Delete post"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-[var(--state-danger)]" />
                                </Button>
                              </>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setReportTarget({ type: 'post', id: post.id })}
                                  aria-label="Report post"
                                >
                                  <Flag className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  data-testid={`block-author-${post.author.userId}`}
                                  disabled={blockingUserId === post.author.userId}
                                  onClick={() => void handleBlockAuthor(post.author.userId, post.author.displayName)}
                                  aria-label={`Block ${post.author.displayName}`}
                                >
                                  <UserX className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                                </Button>
                              </>
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-[var(--ink-secondary)] whitespace-pre-wrap leading-snug line-clamp-3">
                          {post.body}
                        </p>
                      </div>

                      <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
                        <Button size="sm" variant="secondary" onClick={() => void openPostDetail(post.id)}>
                          <MessageSquare className="w-3.5 h-3.5" />
                          {post.commentCount} {post.commentCount === 1 ? 'Comment' : 'Comments'}
                        </Button>
                      </div>
                    </motion.article>
                  ))}
                  </AnimatePresence>
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </Button>
                  <span className="font-mono text-xs text-[var(--ink-muted)] px-1">Page {feed.page}</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!feed.hasMore || loading}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </motion.div>
              </AnimatePresence>
            )}

            {/* Blocked Users (PR 3) */}
            <section className="pt-3 border-t border-[var(--border-subtle)] space-y-2" data-testid="community-blocked-users">
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                Blocked Users
              </h2>
              {blocks.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">
                  No blocked users. Blocked authors are hidden from your feed.
                </p>
              ) : (
                <div className="space-y-2">
                  {blocks.map((b) => (
                    <div
                      key={b.blockedUserId}
                      className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-medium text-[var(--ink-primary)]">
                          {b.blockedDisplayName}{' '}
                          <span className="font-mono text-[var(--ink-muted)]">@{b.blockedHandle}</span>
                        </p>
                        <p className="text-[var(--ink-muted)] text-[11px]">
                          Blocked {new Date(b.createdAtIso).toLocaleDateString()}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        data-testid={`unblock-user-${b.blockedUserId}`}
                        disabled={unblockingUserId === b.blockedUserId}
                        onClick={() => void handleUnblockUser(b.blockedUserId)}
                      >
                        {unblockingUserId === b.blockedUserId ? 'Unblocking...' : 'Unblock'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </AdBlockPremiumGate>

      {/* New Post Dialog */}
      <Dialog open={composerOpen} onClose={() => setComposerOpen(false)} title="Create Community Post" maxWidthClass="max-w-lg">
        <form onSubmit={handleCreatePost} className="space-y-4">
          <Select
            label="Category"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as CommunityPostCategory)}
            options={CATEGORY_OPTIONS}
          />
          <Input
            label="Title"
            required
            minLength={3}
            maxLength={140}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Share a milestone, habit system, or question..."
          />
          <TextArea
            label="Body"
            required
            minLength={5}
            maxLength={3000}
            rows={5}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Write something constructive for fellow Vossan AI members..."
          />
          <label className="flex items-start gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              data-testid="community-guidelines-checkbox"
              checked={guidelinesChecked}
              onChange={(e) => setGuidelinesChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
            />
            <span>
              I have read and agree to the{' '}
              <Link to="/legal/community-guidelines" className="underline text-[var(--accent-primary)]">
                Community Guidelines
              </Link>
              .
            </span>
          </label>
          {!screeningNoticeShown && (
            <div
              data-testid="community-screening-disclosure-notice"
              className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-xs text-[var(--ink-secondary)] leading-relaxed"
            >
              {COMMUNITY_SCREENING_DISCLOSURE_NOTICE}
            </div>
          )}
          {screeningRejection && screeningRejection.targetType === 'post' && (
            <div
              role="alert"
              data-testid="community-screening-rejection"
              className="p-3 chamfer-xs border border-[var(--state-warning)]/60 bg-[var(--surface-canvas)] space-y-2 text-xs"
            >
              <p className="text-[var(--ink-primary)] font-medium">
                {screeningRejection.mappedCategory
                  ? `Blocked (${screeningRejection.mappedCategory.replace(/_/g, ' ')})`
                  : 'Blocked by safety screening'}
              </p>
              <p className="text-[var(--ink-secondary)]">{screeningRejection.message}</p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="request-human-review-button"
                disabled={requestingHumanReview}
                onClick={() => void handleRequestHumanReview()}
              >
                {requestingHumanReview ? 'Submitting...' : 'Request human review'}
              </Button>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setComposerOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submittingPost}>
              {submittingPost ? 'Publishing...' : 'Publish Post'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Edit Post Dialog */}
      <Dialog open={Boolean(editingPost)} onClose={() => setEditingPost(null)} title="Edit Post" maxWidthClass="max-w-lg">
        <form onSubmit={handleUpdatePost} className="space-y-4">
          <Input
            label="Title"
            required
            minLength={3}
            maxLength={140}
            value={editPostTitle}
            onChange={(e) => setEditPostTitle(e.target.value)}
          />
          <TextArea
            label="Body"
            required
            minLength={5}
            maxLength={3000}
            rows={5}
            value={editPostBody}
            onChange={(e) => setEditPostBody(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditingPost(null)} disabled={submittingPostEdit}>
              Cancel
            </Button>
            <Button type="submit" disabled={submittingPostEdit}>
              {submittingPostEdit ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Post Detail & Comments Dialog */}
      <Dialog
        open={Boolean(selectedPostId)}
        onClose={() => {
          setSelectedPostId(null);
          setPostDetail(null);
        }}
        title={postDetail?.post.title ?? 'Discussion'}
        maxWidthClass="max-w-2xl"
      >
        {detailLoading || !postDetail ? (
          <SkeletonBlock className="h-40" />
        ) : (
          <div className="space-y-4">
            <div className="space-y-2 pb-4 border-b border-[var(--border-subtle)]">
              <p className="text-xs font-mono text-[var(--ink-muted)]">
                {postDetail.post.author.displayName} (@{postDetail.post.author.handle}) · LV{' '}
                {postDetail.post.author.level} · {new Date(postDetail.post.createdAtIso).toLocaleString()}
              </p>
              <p className="text-sm text-[var(--ink-secondary)] whitespace-pre-wrap leading-relaxed">
                {postDetail.post.body}
              </p>
            </div>

            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {postDetail.comments.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">No comments yet. Add the first reply below.</p>
              ) : (
                postDetail.comments.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--ink-primary)]">
                        {c.author.displayName}{' '}
                        <span className="font-mono text-[var(--ink-muted)]">@{c.author.handle}</span>
                        {c.edited ? <span className="text-[var(--ink-muted)]"> · edited</span> : null}
                      </span>
                      <div className="flex items-center gap-1">
                        {c.isOwnComment ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingComment(c);
                                setEditCommentBody(c.body);
                              }}
                              className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                              aria-label="Edit comment"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteComment(c.id)}
                              disabled={Boolean(deletingItemId)}
                              className="p-1 text-[var(--state-danger)] cursor-pointer"
                              aria-label="Delete comment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setReportTarget({ type: 'comment', id: c.id })}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                            aria-label="Report comment"
                          >
                            <Flag className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-[var(--ink-secondary)] whitespace-pre-wrap">{c.body}</p>
                  </div>
                ))
              )}
            </div>

            {!screeningNoticeShown && (
              <div
                data-testid="community-comment-screening-disclosure"
                className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[11px] text-[var(--ink-secondary)] leading-relaxed"
              >
                {COMMUNITY_SCREENING_DISCLOSURE_NOTICE}
              </div>
            )}
            {screeningRejection && screeningRejection.targetType === 'comment' && (
              <div
                role="alert"
                data-testid="community-screening-rejection"
                className="p-3 chamfer-xs border border-[var(--state-warning)]/60 bg-[var(--surface-canvas)] space-y-2 text-xs"
              >
                <p className="text-[var(--ink-primary)] font-medium">
                  {screeningRejection.mappedCategory
                    ? `Blocked (${screeningRejection.mappedCategory.replace(/_/g, ' ')})`
                    : 'Blocked by safety screening'}
                </p>
                <p className="text-[var(--ink-secondary)]">{screeningRejection.message}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="request-human-review-button"
                  disabled={requestingHumanReview}
                  onClick={() => void handleRequestHumanReview()}
                >
                  {requestingHumanReview ? 'Submitting...' : 'Request human review'}
                </Button>
              </div>
            )}
            <form onSubmit={handleCreateComment} className="flex gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex-1">
                <Input
                  label="Add a comment"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a constructive reply..."
                  maxLength={1200}
                />
              </div>
              <Button type="submit" disabled={submittingComment || !commentBody.trim()} className="self-end">
                <Send className="w-4 h-4" />
                Reply
              </Button>
            </form>
          </div>
        )}
      </Dialog>

      {/* Edit Comment Dialog */}
      <Dialog open={Boolean(editingComment)} onClose={() => setEditingComment(null)} title="Edit Comment" maxWidthClass="max-w-md">
        <form onSubmit={handleUpdateComment} className="space-y-4">
          <TextArea
            label="Comment"
            required
            rows={3}
            maxLength={1200}
            value={editCommentBody}
            onChange={(e) => setEditCommentBody(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditingComment(null)} disabled={submittingCommentEdit}>
              Cancel
            </Button>
            <Button type="submit" disabled={submittingCommentEdit}>
              {submittingCommentEdit ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Report Content Dialog */}
      <Dialog open={Boolean(reportTarget)} onClose={() => setReportTarget(null)} title="Report Content" maxWidthClass="max-w-md">
        <form onSubmit={handleReportSubmit} className="space-y-4">
          <Select
            label="Reason"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value as CommunityReportReason)}
            options={[...COMMUNITY_REPORT_REASONS]}
          />
          {reportReason === 'eating_disorder_self_harm' && (
            <div
              data-testid="community-crisis-resources"
              className="p-3 chamfer-xs border border-[var(--state-warning)]/60 bg-[var(--surface-canvas)] text-xs text-[var(--ink-secondary)] leading-relaxed"
            >
              If you are struggling, call or text 988 (Suicide &amp; Crisis Lifeline) or text HOME
              to 741741. If you are in immediate danger, call 911.
            </div>
          )}
          <TextArea
            label="Additional Details (optional)"
            rows={3}
            maxLength={500}
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Briefly explain the issue..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReportTarget(null)} disabled={submittingReport}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={submittingReport}>
              {submittingReport ? 'Submitting...' : 'Submit Report'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Controlled Public Profile Dialog */}
      <Dialog
        open={Boolean(viewedProfile)}
        onClose={() => setViewedProfile(null)}
        title={viewedProfile ? `${viewedProfile.displayName} (@${viewedProfile.handle})` : 'Public Profile'}
        maxWidthClass="max-w-sm"
      >
        {viewedProfile && (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2 text-[var(--accent-primary)] font-mono text-xs">
              <User className="w-4 h-4" />
              <span>
                Level {viewedProfile.level} · {viewedProfile.title} · {viewedProfile.verifiedXp} Verified XP
              </span>
            </div>
            {viewedProfile.bio && <p className="text-[var(--ink-secondary)]">{viewedProfile.bio}</p>}
            <p className="text-xs text-[var(--ink-muted)] font-mono">
              Joined {new Date(viewedProfile.joinedAtIso).toLocaleDateString()} · {viewedProfile.postCount ?? 0} posts
            </p>
            {viewedProfile.userId !== account?.userId && (
              <div className="pt-2 border-t border-[var(--border-subtle)]">
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid={`block-author-${viewedProfile.userId}`}
                  disabled={blockingUserId === viewedProfile.userId}
                  onClick={() => void handleBlockAuthor(viewedProfile.userId, viewedProfile.displayName)}
                >
                  <UserX className="w-3.5 h-3.5" />
                  Block Author
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {account?.ageBand !== '13_15' && account?.ageBand !== '16_17' && (
        <AdSenseSlot placementId="community_feed_banner" />
      )}
    </div>
  );
};
