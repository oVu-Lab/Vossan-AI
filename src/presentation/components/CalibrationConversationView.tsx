import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Edit3,
  PauseCircle,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  CALIBRATION_TOPICS,
  CORE_CALIBRATION_TOPIC_IDS,
  evaluateCalibrationSufficiency,
  normalizeCalibrationTopicId,
} from '../../domain/calibrationPrompt';
import type { CalibrationMessage, CalibrationSessionState } from '../../domain/types';
import { Button, MarkdownView } from '../design-system/primitives';
import { SegmentedGauge } from '../design-system/hud';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { CalibrationProcessingCore } from './CalibrationProcessingCore';
import {
  resolveCalibrationProcessingStage,
  shouldShowCalibrationProcessing,
  type CalibrationProcessingIntent,
} from './calibrationProcessingState';

export type CalibrationRetryAction = 'opening' | 'reply' | 'synthesis' | null;

export interface PendingCalibrationUserMessage {
  id: string;
  content: string;
  topicId?: string;
}

export interface PendingCalibrationRevision {
  rewindBeforeId: string;
  revisedText: string;
}

export interface CalibrationConversationViewProps {
  session: CalibrationSessionState;
  streamingText: string;
  isStreaming: boolean;
  isSynthesizing: boolean;
  isSwitchingModel?: boolean;
  processingIntent?: CalibrationProcessingIntent | null;
  processingActivationKey?: number;
  pendingUserMessage?: PendingCalibrationUserMessage | null;
  pendingRevision?: PendingCalibrationRevision | null;
  error: string | null;
  wasCancelled?: boolean;
  retryAction?: CalibrationRetryAction;
  onSendReply: (text: string) => Promise<void>;
  onSkipTopic: () => Promise<void>;
  onReviseAnswer: (userMessageId: string, revisedText: string) => Promise<void>;
  onPause: () => Promise<void>;
  onCancelRequest: () => void;
  onGeneratePlan: () => Promise<void>;
  onRetry?: () => Promise<void>;
}

/**
 * Animated signal telemetry bar that visualizes the AI Coach listening/responding
 * without distracting from readability.
 */
const CoachSignalWave: React.FC<{ active: boolean }> = ({ active }) => {
  const reduced = useReducedMotionSafe();
  const heights = [7, 13, 18, 11, 16, 9];

  return (
    <div className="flex items-center gap-[3px] h-5" aria-hidden="true">
      {heights.map((maxH, idx) => (
        <span
          key={idx}
          className={`w-[2.5px] bg-[var(--accent-primary)] transition-opacity duration-200 ${
            active && !reduced ? 'cal-wave-bar' : ''
          }`}
          style={{
            height: `${maxH}px`,
            transform: active && !reduced ? undefined : `scaleY(${active ? 0.72 : 0.3})`,
            opacity: active ? 0.88 : 0.4,
            animationDelay: active && !reduced ? `${idx * 110}ms` : undefined,
          }}
        />
      ))}
    </div>
  );
};

export const CalibrationConversationView: React.FC<CalibrationConversationViewProps> = ({
  session,
  streamingText,
  isStreaming,
  isSynthesizing,
  isSwitchingModel = false,
  processingIntent = null,
  processingActivationKey = 0,
  pendingUserMessage = null,
  pendingRevision = null,
  error,
  wasCancelled = false,
  retryAction = null,
  onSendReply,
  onSkipTopic,
  onReviseAnswer,
  onPause,
  onCancelRequest,
  onGeneratePlan,
  onRetry,
}) => {
  const [input, setInput] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [composerTxKey, setComposerTxKey] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const reduced = useReducedMotionSafe();

  const isBusy = isStreaming || isSynthesizing;
  const canonicalCurrentTopic = normalizeCalibrationTopicId(session.currentTopicId);
  const currentTopicDef =
    CALIBRATION_TOPICS.find((t) => t.id === canonicalCurrentTopic) ?? CALIBRATION_TOPICS[0];
  const sufficiency = evaluateCalibrationSufficiency(session);
  const progressPct = session.readyForReview ? 100 : sufficiency.progressPercent;
  const lastMessage = session.messages[session.messages.length - 1];
  const hasPendingCoachReply = lastMessage?.role === 'user';
  const canGenerateEarly = sufficiency.canGenerateEarly && !isBusy;
  const coreTopics = CALIBRATION_TOPICS.filter((t) => CORE_CALIBRATION_TOPIC_IDS.includes(t.id));
  const optionalTopics = CALIBRATION_TOPICS.filter((t) => t.optional);

  // Immediately surface newly submitted answers or revisions in the transcript while the real request runs
  const displayedMessages: CalibrationMessage[] = React.useMemo(() => {
    if (pendingRevision) {
      const idx = session.messages.findIndex((m) => m.id === pendingRevision.rewindBeforeId);
      const base = idx >= 0 ? session.messages.slice(0, idx) : session.messages;
      return [
        ...base,
        {
          id: `pending-revision-${pendingRevision.rewindBeforeId}`,
          role: 'user',
          content: pendingRevision.revisedText,
          topicId: session.currentTopicId,
          createdAt: session.updatedAt,
        },
      ];
    }

    if (pendingUserMessage) {
      const last = session.messages[session.messages.length - 1];
      const alreadyCommitted =
        last?.role === 'user' && last.content.trim() === pendingUserMessage.content.trim();
      if (!alreadyCommitted) {
        return [
          ...session.messages,
          {
            id: pendingUserMessage.id,
            role: 'user',
            content: pendingUserMessage.content,
            topicId: pendingUserMessage.topicId ?? session.currentTopicId,
            createdAt: session.updatedAt,
          },
        ];
      }
    }

    return session.messages;
  }, [session.messages, session.currentTopicId, session.updatedAt, pendingUserMessage, pendingRevision]);

  const hasVisibleStreamingText = isStreaming && streamingText.trim().length > 0;
  const showProcessingCore = shouldShowCalibrationProcessing({
    isStreaming,
    streamingText,
    isSynthesizing,
    hasError: Boolean(error),
  });
  const effectiveUserMessageCount = displayedMessages.filter((m) => m.role === 'user').length;
  const processingStage = resolveCalibrationProcessingStage({
    intent: processingIntent,
    isSynthesizing,
    isSwitchingModel,
    userMessageCount: effectiveUserMessageCount,
    totalMessageCount: displayedMessages.length,
  });

  useEffect(() => {
    if (!isBusy) {
      setElapsedSeconds(0);
      return;
    }
    const started = Date.now();
    const interval = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(interval);
  }, [isBusy, processingActivationKey]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [displayedMessages.length, streamingText, showProcessingCore, isSynthesizing, error]);

  useEffect(() => {
    if (!isBusy && !editingMsgId) {
      inputRef.current?.focus();
    }
  }, [isBusy, editingMsgId]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isBusy) return;
    playInterfaceSound('toggle');
    setComposerTxKey((k) => k + 1);
    setInput('');
    await onSendReply(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleConfirmRevision = async () => {
    if (!editingMsgId || !editingText.trim() || isBusy) return;
    const msgId = editingMsgId;
    const text = editingText.trim();
    setEditingMsgId(null);
    setEditingText('');
    playInterfaceSound('toggle');
    await onReviseAnswer(msgId, text);
  };

  const retryButtonLabel =
    retryAction === 'synthesis'
      ? 'Retry Generating Plan'
      : session.messages.length === 0
        ? 'Retry Starting Calibration'
        : 'Retry Coach Reply';

  return (
    <div className="space-y-4">
      {/* Compact Header & Progress Telemetry */}
      <div className="space-y-3 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CoachSignalWave active={isBusy} />
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                AI Personal Calibration · {currentTopicDef.label}
                {currentTopicDef.optional ? ' (Optional)' : ''}
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">{currentTopicDef.summary}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isBusy && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onCancelRequest}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Cancel Request
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onPause}
            >
              <PauseCircle className="w-4 h-4" />
              Pause &amp; Resume Later
            </Button>
          </div>
        </div>

        {/* Core 5-Pillar Sufficiency Strip + Optional Areas */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <span className="text-[var(--ink-secondary)]">
              Core Context: <strong className="text-[var(--ink-primary)]">{sufficiency.coreCoveredOrSkippedCount}/{sufficiency.coreTotalCount}</strong>
            </span>
            <span className="text-[var(--ink-muted)] truncate">{sufficiency.summaryHint}</span>
          </div>
          <SegmentedGauge
            percent={session.readyForReview ? 100 : Math.max(10, progressPct)}
            segments={coreTopics.length}
            height={5}
            label={`Calibration sufficiency ${progressPct}%`}
          />
          <div className="grid grid-cols-5 gap-1.5" aria-label="Core calibration areas">
            {coreTopics.map((topic) => {
              const status = sufficiency.topicStatuses[topic.id];
              const isActive = canonicalCurrentTopic === topic.id && !session.readyForReview;
              return (
                <div
                  key={topic.id}
                  className={`px-2 py-1.5 text-center font-mono text-[10px] truncate border chamfer-xs transition-colors ${
                    isActive
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--ink-primary)] font-semibold'
                      : status === 'sufficient'
                        ? 'border-[var(--signal-emerald)]/40 bg-[var(--signal-emerald)]/10 text-[var(--signal-emerald)]'
                        : status === 'needs_followup'
                          ? 'border-[var(--highlight-primary)]/60 bg-[var(--highlight-primary)]/12 text-[var(--highlight-primary)]'
                          : status === 'skipped'
                            ? 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)] line-through opacity-70'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)]'
                  }`}
                  title={`${topic.label} — ${status.replace('_', ' ')}`}
                >
                  {topic.shortLabel}
                  {status === 'needs_followup' ? ' ?' : ''}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[var(--ink-muted)]">
            <span className="uppercase tracking-[0.1em]">Optional:</span>
            {optionalTopics.map((topic) => {
              const status = sufficiency.topicStatuses[topic.id];
              const isActive = canonicalCurrentTopic === topic.id && !session.readyForReview;
              return (
                <span
                  key={topic.id}
                  className={`px-1.5 py-0.5 chamfer-xs border ${
                    isActive
                      ? 'border-[var(--accent-primary)] text-[var(--ink-primary)]'
                      : status === 'sufficient'
                        ? 'border-[var(--signal-emerald)]/40 text-[var(--signal-emerald)]'
                        : status === 'skipped'
                          ? 'border-[var(--border-subtle)] line-through opacity-60'
                          : 'border-[var(--border-subtle)]'
                  }`}
                >
                  {topic.shortLabel}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Conversation Transcript Surface */}
      <div
        ref={scrollRef}
        className="space-y-3.5 max-h-[380px] sm:max-h-[420px] overflow-y-auto pr-1"
        aria-live="polite"
      >
        {displayedMessages.length === 0 && !isBusy && !error && (
          <div className="p-5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-center space-y-2">
            <p className="text-sm text-[var(--ink-secondary)]">
              Ready to begin your personal calibration with Vossan AI Coach.
            </p>
            {onRetry && (
              <Button size="sm" variant="secondary" onClick={onRetry}>
                Begin Conversation
              </Button>
            )}
          </div>
        )}

        {displayedMessages.map((msg) => {
          const isAssistant = msg.role === 'assistant';
          const isEditing = editingMsgId === msg.id;

          return (
            <motion.div
              key={msg.id}
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className={`flex ${isAssistant ? 'justify-start' : 'justify-end'}`}
            >
              <div
                className={`relative overflow-hidden max-w-[90%] sm:max-w-[82%] p-4 chamfer-sm border space-y-2 ${
                  isAssistant
                    ? 'chat-rx-enter bg-[var(--surface-canvas)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                    : 'chat-tx-enter bg-[var(--accent-soft)] border-[var(--accent-primary)]/45 text-[var(--ink-primary)]'
                }`}
              >
                {isAssistant && (
                  <span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]" />
                )}
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    {isAssistant ? 'Vossan AI Coach' : session.displayName || 'You'}
                  </span>
                  {!isAssistant && !isBusy && !isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(msg.id);
                        setEditingText(msg.content);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--ink-muted)] hover:text-[var(--accent-primary)] cursor-pointer"
                      aria-label="Revise this answer"
                    >
                      <Edit3 className="w-3 h-3" />
                      Revise
                    </button>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      className="w-full chamfer-xs border border-[var(--accent-primary)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingMsgId(null);
                          setEditingText('');
                        }}
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </Button>
                      <Button type="button" size="sm" onClick={handleConfirmRevision} disabled={!editingText.trim()}>
                        <Check className="w-3.5 h-3.5" />
                        Update &amp; Continue
                      </Button>
                    </div>
                  </div>
                ) : isAssistant ? (
                  <MarkdownView content={msg.content} />
                ) : (
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                )}
              </div>
            </motion.div>
          );
        })}

        {/* Animated AI Intelligence Processing Core (active before first streamed text or during synthesis) */}
        {showProcessingCore && (
          <div className="flex justify-start">
            <CalibrationProcessingCore
              stage={processingStage}
              currentTopicId={canonicalCurrentTopic}
              coreSufficientCount={sufficiency.coreSufficientCount}
              coreTotalCount={sufficiency.coreTotalCount}
              needsFollowUp={sufficiency.needsFollowUpTopics.length > 0}
              elapsedSeconds={elapsedSeconds}
              onCancel={onCancelRequest}
              activationKey={`${processingActivationKey}-${processingStage}`}
              className={
                processingStage === 'opening' || processingStage === 'synthesis'
                  ? 'w-full'
                  : 'w-full sm:max-w-[86%]'
              }
            />
          </div>
        )}

        {/* Live Streaming Coach Bubble (replaces processing core immediately once text arrives) */}
        {hasVisibleStreamingText && (
          <div className="flex justify-start" data-testid="calibration-streaming-bubble">
            <div className="chat-rx-enter relative overflow-hidden max-w-[90%] sm:max-w-[82%] p-4 chamfer-sm border border-[var(--accent-primary)]/50 bg-[var(--surface-canvas)] space-y-2">
              <span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]" />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                    Vossan AI Coach
                  </span>
                  <span aria-hidden="true" className="text-[10px] text-[var(--ink-muted)]">
                    ·
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                    Responding{elapsedSeconds > 0 ? ` · ${elapsedSeconds}s` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCancelRequest}
                  className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] hover:text-[var(--state-danger)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <MarkdownView content={streamingText} streaming={!reduced} />
            </div>
          </div>
        )}
      </div>

      {/* Error / Cancelled Notice with Non-Duplicating Retry */}
      {error && !isBusy && (
        <div
          role="alert"
          className={`p-3.5 chamfer-xs border text-xs flex items-start gap-2.5 ${
            wasCancelled
              ? 'border-[var(--border-strong)] bg-[var(--surface-canvas)]'
              : 'border-[var(--state-danger)]/50 bg-[var(--state-danger)]/8'
          }`}
        >
          <AlertCircle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              wasCancelled ? 'text-[var(--accent-primary)]' : 'text-[var(--state-danger)]'
            }`}
          />
          <div className="space-y-1.5 flex-1">
            <p className="font-medium text-[var(--ink-primary)]">
              {wasCancelled ? 'Request Cancelled' : 'Calibration Interrupted'}
            </p>
            <p className="text-[var(--ink-secondary)] leading-relaxed">{error}</p>
            {onRetry && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button size="sm" variant="secondary" onClick={onRetry}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  {retryButtonLabel}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pending Reply Recovery Banner (e.g., after pausing or reloading mid-turn) */}
      {!error && !isBusy && hasPendingCoachReply && onRetry && (
        <div className="p-3.5 chamfer-xs border border-[var(--accent-primary)]/45 bg-[var(--accent-soft)] text-xs flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <p className="font-medium text-[var(--ink-primary)]">Your last answer is saved</p>
            <p className="text-[var(--ink-secondary)]">
              Continue from your saved reply to receive the AI Coach&apos;s next question without duplicating your answer.
            </p>
          </div>
          <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
            <RotateCcw className="w-3.5 h-3.5" />
            Get Next Question
          </Button>
        </div>
      )}

      {/* Ready-for-Review Banner */}
      {session.readyForReview && !isStreaming && (
        <div className="p-4 chamfer-sm border border-[var(--signal-emerald)]/50 bg-[var(--signal-emerald)]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">
              Enough context gathered for your starter workspace
            </p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Review and edit every proposed goal, habit, and plan before Vossan AI creates anything.
            </p>
          </div>
          <Button
            type="button"
            onClick={onGeneratePlan}
            disabled={isSynthesizing}
            className="shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            {isSynthesizing ? 'Synthesizing Plan...' : 'Review Proposed Workspace'}
          </Button>
        </div>
      )}

      {/* Reply Input Bar with Composer TX Beam */}
      <form onSubmit={handleSubmit} className="relative space-y-3 pt-2 border-t border-[var(--border-subtle)]">
        {composerTxKey > 0 && (
          <span
            key={composerTxKey}
            aria-hidden="true"
            className="chat-composer-tx pointer-events-none absolute inset-x-0 top-0 h-[3px]"
          />
        )}
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
          <div className="flex-1">
            <label htmlFor="calibration-reply-input" className="sr-only">
              Your response to Vossan AI Coach
            </label>
            <textarea
              ref={inputRef}
              id="calibration-reply-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isBusy}
              placeholder="Share a brief, honest answer... (Enter to send)"
              className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] resize-none"
            />
          </div>
          <Button
            type="submit"
            disabled={!input.trim() || isBusy}
            className="sm:min-h-[60px]"
          >
            <Send className="w-4 h-4" />
            Send
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onSkipTopic}
              disabled={isBusy || session.messages.length === 0}
            >
              <SkipForward className="w-3.5 h-3.5" />
              {currentTopicDef.optional ? `Skip ${currentTopicDef.shortLabel}` : 'Skip This Question'}
            </Button>
          </div>

          {!session.readyForReview && canGenerateEarly ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onGeneratePlan}
              disabled={isSynthesizing}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isSynthesizing ? 'Synthesizing Plan...' : 'Finish Early & Review'}
            </Button>
          ) : !session.readyForReview ? (
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">
              Cover {Math.max(1, 3 - sufficiency.coreSufficientCount)} more core{' '}
              {3 - sufficiency.coreSufficientCount === 1 ? 'area' : 'areas'} to unlock review
            </span>
          ) : null}
        </div>
      </form>
    </div>
  );
};
