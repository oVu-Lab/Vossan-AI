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
} from 'lucide-react';
import type {
  CommunityCommentRecord,
  CommunityFeedResponse,
  CommunityPostCategory,
  CommunityPostDetailResponse,
  CommunityPostRecord,
  CommunityReportReason,
  PublicCommunityProfile,
} from '../../domain/premiumContracts';
import { AdBlockPremiumGate, AdSenseSlot } from '../components/AdSenseSlot';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { ChamferPanel } from '../design-system/hud';
import {
  Button,
  Dialog,
  ErrorState,
  Input,
  PageHeader,
  Select,
  SkeletonBlock,
  TextArea,
} from '../design-system/primitives';

const CATEGORY_OPTIONS: Array<{ value: CommunityPostCategory; label: string }> = [
  { value: 'milestone', label: 'Milestone' },
  { value: 'habit_tip', label: 'Habit Tip' },
  { value: 'reflection_prompt', label: 'Reflection Prompt' },
  { value: 'accountability', label: 'Accountability' },
  { value: 'question', label: 'Question' },
];

const REPORT_REASONS: Array<{ value: CommunityReportReason; label: string }> = [
  { value: 'spam', label: 'Spam or self-promotion' },
  { value: 'harassment', label: 'Harassment or abusive language' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'misinformation', label: 'Harmful misinformation' },
  { value: 'other', label: 'Other' },
];

export const CommunityPage: React.FC = () => {
  const { services, pushToast } = useApp();
  const { experience, account } = usePremium();

  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [feed, setFeed] = useState<CommunityFeedResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<CommunityPostCategory>('milestone');
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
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
    try {
      await services.premiumService.createCommunityPost({
        category: newCategory,
        title: newTitle.trim(),
        body: newBody.trim(),
      });
      setNewTitle('');
      setNewBody('');
      setComposerOpen(false);
      setPage(1);
      await loadFeed();
      pushToast({ title: 'Post published to Community', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not publish post',
        description: err instanceof Error ? err.message : 'Please check your input.',
        tone: 'error',
      });
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleUpdatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost || submittingPostEdit) return;
    setSubmittingPostEdit(true);
    try {
      await services.premiumService.updateCommunityPost(editingPost.id, {
        title: editPostTitle.trim(),
        body: editPostBody.trim(),
      });
      setEditingPost(null);
      await loadFeed();
      if (selectedPostId === editingPost.id) await openPostDetail(editingPost.id);
      pushToast({ title: 'Post updated', tone: 'success' });
    } catch (err) {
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
      await services.premiumService.createCommunityComment(selectedPostId, commentBody.trim());
      setCommentBody('');
      await openPostDetail(selectedPostId);
      await loadFeed();
      pushToast({ title: 'Comment posted', tone: 'success' });
    } catch (err) {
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
      await services.premiumService.updateCommunityComment(editingComment.id, editCommentBody.trim());
      setEditingComment(null);
      await openPostDetail(selectedPostId);
      pushToast({ title: 'Comment updated', tone: 'success' });
    } catch (err) {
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
      <ChamferPanel chamfer="md" accentTop className="lg:col-span-7 p-3.5 sm:p-4 space-y-2.5">
        <div>
          <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
            Discussion Channels
          </p>
          <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)] mt-0.5">
            Structured Topics for Real Progress
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {[
            { name: 'Milestone', detail: 'Celebrate finished goals, streak recoveries, and completed focus sprints.' },
            { name: 'Habit Tip', detail: 'Share sustainable cues, friction reducers, and realistic weekly schedules.' },
            { name: 'Reflection Prompt', detail: 'Compare end-of-week takeaways and thoughtful review questions.' },
            { name: 'Accountability', detail: 'Post a concrete commitment for the week and check back in.' },
            { name: 'Question', detail: 'Ask peers how they handle scheduling bottlenecks or low-energy weeks.' },
          ].map((ch) => (
            <div
              key={ch.name}
              className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-1"
            >
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                {ch.name}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">{ch.detail}</p>
            </div>
          ))}
        </div>
      </ChamferPanel>

      <ChamferPanel chamfer="md" accentTop accentColor="var(--signal-emerald)" className="lg:col-span-5 p-3.5 sm:p-4 flex flex-col justify-between gap-3">
        <div className="space-y-2.5">
          <div>
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--signal-emerald)]">
              Constructive Space
            </p>
            <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)] mt-0.5">
              Privacy &amp; Moderation Standards
            </h2>
          </div>
          <div className="space-y-2">
            {[
              {
                title: 'Minimal Public Identity',
                detail: 'Posts show only your chosen display name, @handle, and level. Private workspace entries are never exposed.',
              },
              {
                title: 'Full Author Control',
                detail: 'Edit or permanently delete any post or comment you publish at any time.',
              },
              {
                title: 'One-Click Reporting',
                detail: 'Flag spam or off-topic posts directly; community reports trigger automatic safety holds for review.',
              },
            ].map((rule) => (
              <div
                key={rule.title}
                className="p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]"
              >
                <p className="text-xs font-semibold text-[var(--ink-primary)]">{rule.title}</p>
                <p className="text-[11px] text-[var(--ink-secondary)] leading-snug mt-0.5">{rule.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </ChamferPanel>
    </div>
  );

  if (!experience.showPremiumFeatures) {
    return (
      <div className="space-y-3">
        <PageHeader
          kicker="Premium Mode"
          title="Community"
          subtitle="Enable Premium Mode in your Profile to join the Vossan AI Community."
        />
        <ChamferPanel chamfer="lg" accentTop className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
            Vossan AI is currently running in Free Local-First Mode. Enable Premium Mode (free during preview) from your Profile page to access Community discussions.
          </p>
          <Link to="/profile" className="shrink-0">
            <Button size="sm">Go to Profile</Button>
          </Link>
        </ChamferPanel>
        {renderCommunityPreviewDeck()}
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="community-page">
      <PageHeader
        kicker="Premium · Peer Accountability"
        title="Community"
        subtitle="Share milestones, habit systems, and questions. Only your public handle, display name, and level are shown."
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
                className="min-h-[44px] sm:min-h-[28px] px-2.5 py-1 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              >
                <option value="">All Categories</option>
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Button size="sm" onClick={() => setComposerOpen(true)} data-testid="new-post-button">
                <Plus className="w-3.5 h-3.5" />
                New Post
              </Button>
            </div>
          ) : undefined
        }
      />

      <AdBlockPremiumGate featureName="Community">
        {!account ? (
          <div className="space-y-3">
            <ChamferPanel chamfer="lg" accentTop className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
                Sign in to a Vossan AI cloud account in your Profile to view the community feed, publish posts, and join discussions.
              </p>
              <Link to="/profile" className="shrink-0">
                <Button size="sm">Sign In on Profile</Button>
              </Link>
            </ChamferPanel>
            {renderCommunityPreviewDeck()}
          </div>
        ) : (
          <div className="space-y-3">
            {/* Feed */}
            {loading && !feed ? (
              <SkeletonBlock className="h-48" />
            ) : error ? (
              <ErrorState title="Could not load community feed" message={error} onRetry={loadFeed} />
            ) : !feed || feed.posts.length === 0 ? (
              <ChamferPanel chamfer="lg" className="p-5 text-center space-y-1.5">
                <MessageSquare className="w-6 h-6 text-[var(--ink-muted)] mx-auto" />
                <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                  No posts yet
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Start the conversation by sharing a milestone, habit tip, or reflection prompt.
                </p>
              </ChamferPanel>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch">
                  {feed.posts.map((post) => (
                    <ChamferPanel key={post.id} chamfer="md" className="p-3 flex flex-col justify-between gap-2">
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
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setReportTarget({ type: 'post', id: post.id })}
                                aria-label="Report post"
                              >
                                <Flag className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                              </Button>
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
                    </ChamferPanel>
                  ))}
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
              </div>
            )}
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
            options={REPORT_REASONS}
          />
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
          </div>
        )}
      </Dialog>

      <AdSenseSlot placementId="community_feed_banner" />
    </div>
  );
};
