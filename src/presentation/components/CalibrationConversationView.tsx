import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Edit3,
  PauseCircle,
  Send,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import { CALIBRATION_TOPICS } from '../../domain/calibrationPrompt';
import type { CalibrationSessionState } from '../../domain/types';
import { Button } from '../design-system/primitives';
import { SegmentedGauge } from '../design-system/hud';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';

export interface CalibrationConversationViewProps {
  session: CalibrationSessionState;
  streamingText: string;
  isStreaming: boolean;
  isSynthesizing: boolean;
  error: string | null;
  onSendReply: (text: string) => Promise<void>;
  onSkipTopic: () => Promise<void>;
  onReviseAnswer: (userMessageId: string, revisedText: string) => Promise<void>;
  onPause: () => Promise<void>;
  onGeneratePlan: () => Promise<void>;
  onRetryStart?: () => Promise<void>;
}

/**
 * Animated signal telemetry bar that visualizes the AI Coach listening/responding
 * without distracting from readability.
 */
const CoachSignalWave: React.FC<{ active: boolean }> = ({ active }) => {
  const reduced = useReducedMotionSafe();
  const heights = [6, 12, 18, 10, 16, 8];

  return (
    <div className="flex items-center gap-[3px] h-5" aria-hidden="true">
      {heights.map((maxH, idx) => (
        <motion.span
          key={idx}
          className="w-[2.5px] bg-[var(--accent-primary)]"
          animate={
            active && !reduced
              ? { height: [4, maxH, 5, Math.max(6, maxH - 4), 4], opacity: [0.55, 1, 0.7, 1, 0.55] }
              : { height: active ? Math.round(maxH * 0.75) : 4, opacity: active ? 0.85 : 0.4 }
          }
          transition={
            active && !reduced
              ? { duration: 1.1, repeat: Infinity, delay: idx * 0.11, ease: 'easeInOut' }
              : { duration: 0.25 }
          }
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
  error,
  onSendReply,
  onSkipTopic,
  onReviseAnswer,
  onPause,
  onGeneratePlan,
  onRetryStart,
}) => {
  const [input, setInput] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const reduced = useReducedMotionSafe();

  const currentTopicDef =
    CALIBRATION_TOPICS.find((t) => t.id === session.currentTopicId) ?? CALIBRATION_TOPICS[0];
  const coveredCount = new Set([...session.completedTopics, ...session.skippedTopics]).size;
  const progressPct = Math.min(100, Math.round((coveredCount / CALIBRATION_TOPICS.length) * 100));
  const userTurns = session.messages.filter((m) => m.role === 'user').length;
  const canGeneratePlan = userTurns >= 2 && !isStreaming && !isSynthesizing;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [session.messages.length, streamingText, isStreaming]);

  useEffect(() => {
    if (!isStreaming && !isSynthesizing && !editingMsgId) {
      inputRef.current?.focus();
    }
  }, [isStreaming, isSynthesizing, editingMsgId]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming || isSynthesizing) return;
    playInterfaceSound('toggle');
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
    if (!editingMsgId || !editingText.trim() || isStreaming || isSynthesizing) return;
    const msgId = editingMsgId;
    const text = editingText.trim();
    setEditingMsgId(null);
    setEditingText('');
    playInterfaceSound('toggle');
    await onReviseAnswer(msgId, text);
  };

  return (
    <div className="space-y-4">
      {/* Compact Header & Progress Telemetry */}
      <div className="space-y-3 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CoachSignalWave active={isStreaming || isSynthesizing} />
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                AI Personal Calibration · {currentTopicDef.label}
                {currentTopicDef.optional ? ' (Optional)' : ''}
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">{currentTopicDef.summary}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onPause}
              disabled={isStreaming || isSynthesizing}
            >
              <PauseCircle className="w-4 h-4" />
              Pause &amp; Resume Later
            </Button>
          </div>
        </div>

        {/* Topic Segment Strip */}
        <div className="space-y-2">
          <SegmentedGauge
            percent={session.readyForReview ? 100 : Math.max(12, progressPct)}
            segments={CALIBRATION_TOPICS.length}
            height={5}
            label={`Calibration progress ${progressPct}%`}
          />
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5" aria-label="Calibration topics">
            {CALIBRATION_TOPICS.map((topic) => {
              const isCompleted = session.completedTopics.includes(topic.id);
              const isSkipped = session.skippedTopics.includes(topic.id);
              const isActive = session.currentTopicId === topic.id && !session.readyForReview;
              return (
                <div
                  key={topic.id}
                  className={`px-2 py-1 text-center font-mono text-[10px] truncate border chamfer-xs transition-colors ${
                    isActive
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--ink-primary)] font-semibold'
                      : isCompleted
                        ? 'border-[var(--signal-emerald)]/40 bg-[var(--signal-emerald)]/10 text-[var(--signal-emerald)]'
                        : isSkipped
                          ? 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)] line-through opacity-70'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)]'
                  }`}
                  title={`${topic.label}${topic.optional ? ' (Optional)' : ''}`}
                >
                  {topic.shortLabel}
                </div>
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
        {session.messages.length === 0 && !isStreaming && !error && (
          <div className="p-5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-center space-y-2">
            <p className="text-sm text-[var(--ink-secondary)]">
              Connecting with your Meridian AI Coach to start your personal setup...
            </p>
            {onRetryStart && (
              <Button size="sm" variant="secondary" onClick={onRetryStart}>
                Begin Conversation
              </Button>
            )}
          </div>
        )}

        {session.messages.map((msg) => {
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
                className={`max-w-[90%] sm:max-w-[82%] p-4 chamfer-sm border space-y-2 ${
                  isAssistant
                    ? 'bg-[var(--surface-canvas)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                    : 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/45 text-[var(--ink-primary)]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    {isAssistant ? 'Meridian AI Coach' : session.displayName || 'You'}
                  </span>
                  {!isAssistant && !isStreaming && !isSynthesizing && !isEditing && (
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
                ) : (
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                )}
              </div>
            </motion.div>
          );
        })}

        {/* Live Streaming Coach Bubble */}
        {isStreaming && (
          <div className="flex justify-start">
            <div className="max-w-[90%] sm:max-w-[82%] p-4 chamfer-sm border border-[var(--accent-primary)]/45 bg-[var(--surface-canvas)] space-y-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  Meridian AI Coach
                </span>
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">Thinking...</span>
              </div>
              <p className="text-sm leading-relaxed whitespace-pre-wrap text-[var(--ink-primary)]">
                {streamingText || 'Preparing your next question...'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Error Notice */}
      {error && (
        <div
          role="alert"
          className="p-3.5 chamfer-xs border border-[var(--state-danger)]/50 bg-[var(--state-danger)]/8 text-xs flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[var(--state-danger)] shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            <p className="font-medium text-[var(--ink-primary)]">Calibration Interrupted</p>
            <p className="text-[var(--ink-secondary)] leading-relaxed">{error}</p>
            {session.messages.length === 0 && onRetryStart && (
              <Button size="sm" variant="secondary" onClick={onRetryStart} className="mt-1.5">
                Retry Starting Calibration
              </Button>
            )}
          </div>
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
              Review and edit every proposed goal, habit, and plan before Meridian creates anything.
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

      {/* Reply Input Bar */}
      <form onSubmit={handleSubmit} className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
          <div className="flex-1">
            <label htmlFor="calibration-reply-input" className="sr-only">
              Your response to Meridian AI Coach
            </label>
            <textarea
              ref={inputRef}
              id="calibration-reply-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isStreaming || isSynthesizing}
              placeholder="Share a brief, honest answer... (Enter to send)"
              className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] resize-none"
            />
          </div>
          <Button
            type="submit"
            disabled={!input.trim() || isStreaming || isSynthesizing}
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
              disabled={isStreaming || isSynthesizing || session.messages.length === 0}
            >
              <SkipForward className="w-3.5 h-3.5" />
              {currentTopicDef.optional ? `Skip ${currentTopicDef.shortLabel}` : 'Skip This Question'}
            </Button>
          </div>

          {!session.readyForReview && canGeneratePlan && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onGeneratePlan}
              disabled={isSynthesizing}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isSynthesizing ? 'Synthesizing Plan...' : 'Finish & Review Plan'}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
};
