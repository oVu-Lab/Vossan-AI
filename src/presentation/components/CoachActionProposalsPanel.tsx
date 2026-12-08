import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Repeat,
  ShieldAlert,
  SlidersHorizontal,
  Target,
  Timer,
  X,
  XCircle,
} from 'lucide-react';
import type { CoachActionProposalRecord } from '../../domain/types';
import { Button } from '../design-system/primitives';
import { ChamferPanel, HexBadge } from '../design-system/hud';
import { MOTION_TRANSITIONS, useReducedMotionSafe } from '../design-system/motion';

export interface CoachActionProposalsPanelProps {
  proposals: CoachActionProposalRecord[];
  executingIds: Record<string, boolean>;
  batchExecuting?: boolean;
  onConfirm: (proposal: CoachActionProposalRecord, destructiveConfirmed: boolean) => Promise<void>;
  onReject: (proposal: CoachActionProposalRecord) => Promise<void>;
  onConfirmAllSafe: () => Promise<void>;
  onRejectAll: () => Promise<void>;
}

const DOMAIN_META: Record<
  CoachActionProposalRecord['domain'],
  { label: string; color: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  goals: { label: 'Goals', color: 'var(--accent-primary)', Icon: Target },
  habits: { label: 'Habits', color: 'var(--signal-emerald)', Icon: Repeat },
  plans: { label: 'Planner', color: 'var(--highlight-primary)', Icon: CalendarClock },
  focus: { label: 'Focus', color: 'var(--accent-primary)', Icon: Timer },
  profile: { label: 'Preferences', color: 'var(--accent-strong)', Icon: SlidersHorizontal },
};

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  category: 'Category',
  horizon: 'Horizon',
  priority: 'Priority',
  status: 'Status',
  targetDate: 'Target Date',
  dueDate: 'Due Date',
  date: 'Date',
  block: 'Time Block',
  estimatedMinutes: 'Duration',
  recurrence: 'Recurrence',
  frequencyType: 'Cadence',
  selectedWeekdays: 'Weekdays',
  weeklyTarget: 'Weekly Target',
  targetValue: 'Daily Target',
  unit: 'Unit',
  preferredTime: 'Reminder',
  paused: 'Paused',
  archived: 'Archive',
  completed: 'Completed',
  preferredSessionMinutes: 'Session Length',
  breakMinutes: 'Break Length',
  dailyGoalMinutes: 'Daily Focus Goal',
  distractingSites: 'Blocked Sites',
  focusRoutineSteps: 'Pre-Focus Routine',
  usageBoundaryNote: 'Boundary Note',
  displayName: 'Display Name',
  bio: 'Bio',
  coachingTone: 'Coaching Tone',
  focusAreas: 'Focus Areas',
  enabledModules: 'Enabled Modules',
  reason: 'Reason',
  notes: 'Notes',
  milestones: 'Milestones',
};

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatPayloadPreview(payload: Record<string, unknown>): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [];

  for (const [key, raw] of Object.entries(payload)) {
    if (raw === undefined || raw === null || raw === '') continue;
    // Skip raw internal database IDs in visual preview to keep copy human-readable
    if (key === 'goalId' || key === 'habitId' || key === 'planId' || key === 'milestoneId') continue;

    const label = FIELD_LABELS[key] ?? key;

    if (key === 'selectedWeekdays' && Array.isArray(raw)) {
      const days = raw
        .map((d) => (typeof d === 'number' && WEEKDAY_NAMES[d] ? WEEKDAY_NAMES[d] : String(d)))
        .join(', ');
      if (days) rows.push({ label, value: days });
      continue;
    }

    if (key === 'milestones' && Array.isArray(raw)) {
      const titles = raw
        .map((m) => (typeof m === 'object' && m !== null && 'title' in m ? String((m as { title: unknown }).title) : ''))
        .filter(Boolean);
      if (titles.length > 0) {
        rows.push({ label, value: titles.join(' · ') });
      }
      continue;
    }

    if (Array.isArray(raw)) {
      if (raw.length > 0) {
        rows.push({ label, value: raw.map(String).join(', ') });
      }
      continue;
    }

    if (typeof raw === 'boolean') {
      rows.push({ label, value: raw ? 'Yes' : 'No' });
      continue;
    }

    if (typeof raw === 'number') {
      if (
        key === 'estimatedMinutes' ||
        key === 'preferredSessionMinutes' ||
        key === 'breakMinutes' ||
        key === 'dailyGoalMinutes'
      ) {
        rows.push({ label, value: `${raw} min` });
      } else if (key === 'weeklyTarget') {
        rows.push({ label, value: `${raw}x / week` });
      } else {
        rows.push({ label, value: String(raw) });
      }
      continue;
    }

    if (typeof raw === 'string') {
      rows.push({ label, value: raw.replace(/_/g, ' ') });
    }
  }

  return rows.slice(0, 6);
}

function getStatusPresentation(status: CoachActionProposalRecord['status']): {
  label: string;
  colorClass: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (status) {
    case 'executed':
      return {
        label: 'Applied',
        colorClass: 'text-[var(--state-success)]',
        Icon: CheckCircle2,
      };
    case 'rejected':
      return {
        label: 'Rejected',
        colorClass: 'text-[var(--ink-muted)]',
        Icon: XCircle,
      };
    case 'skipped_duplicate':
      return {
        label: 'Already Applied',
        colorClass: 'text-[var(--ink-secondary)]',
        Icon: CheckCircle2,
      };
    case 'invalid':
      return {
        label: 'Blocked',
        colorClass: 'text-[var(--state-danger)]',
        Icon: AlertTriangle,
      };
    case 'failed':
      return {
        label: 'Failed',
        colorClass: 'text-[var(--state-danger)]',
        Icon: AlertTriangle,
      };
    default:
      return {
        label: 'Awaiting Confirmation',
        colorClass: 'text-[var(--accent-strong)] dark:text-[var(--accent-primary)]',
        Icon: Clock,
      };
  }
}

export const CoachActionProposalsPanel: React.FC<CoachActionProposalsPanelProps> = ({
  proposals,
  executingIds,
  batchExecuting = false,
  onConfirm,
  onReject,
  onConfirmAllSafe,
  onRejectAll,
}) => {
  const reducedMotion = useReducedMotionSafe();
  const [armedDestructiveId, setArmedDestructiveId] = useState<string | null>(null);

  if (proposals.length === 0) return null;

  const pendingProposals = proposals.filter((p) => p.status === 'pending');
  const pendingSafeProposals = pendingProposals.filter((p) => p.riskLevel === 'standard');
  const appliedCount = proposals.filter((p) => p.status === 'executed').length;

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={MOTION_TRANSITIONS.panel}
      className="w-full max-w-[92%] mt-2.5"
      data-testid="coach-action-proposals-panel"
    >
      <ChamferPanel chamfer="sm" brackets accentTop className="p-3.5 sm:p-4 space-y-3">
        {/* Deck Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <p className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--ink-secondary)]">
              Proposed Workspace Changes · {proposals.length}{' '}
              {proposals.length === 1 ? 'Action' : 'Actions'}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
              {pendingProposals.length > 0
                ? 'Nothing is saved to your local database until you confirm.'
                : appliedCount > 0
                  ? `${appliedCount} change${appliedCount === 1 ? '' : 's'} committed to local storage.`
                  : 'All proposed changes have been reviewed.'}
            </p>
          </div>

          {pendingSafeProposals.length >= 2 && (
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="primary"
                disabled={batchExecuting}
                onClick={onConfirmAllSafe}
              >
                {batchExecuting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                Confirm Safe ({pendingSafeProposals.length})
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={batchExecuting}
                onClick={onRejectAll}
              >
                Reject All
              </Button>
            </div>
          )}
        </div>

        {/* Individual Action Cards (60ms stagger reveal) */}
        <div className="space-y-2.5">
          {proposals.map((proposal, idx) => {
            const domainMeta = DOMAIN_META[proposal.domain];
            const DomainIcon = domainMeta.Icon;
            const statusMeta = getStatusPresentation(proposal.status);
            const StatusIcon = statusMeta.Icon;
            const isDestructive = proposal.riskLevel === 'destructive';
            const isExecuting = Boolean(executingIds[proposal.id]) || batchExecuting;
            const isPending = proposal.status === 'pending';
            const isArmed = armedDestructiveId === proposal.id;
            const previewRows = formatPayloadPreview(proposal.payload);

            return (
              <div
                key={proposal.id}
                style={reducedMotion ? undefined : ({ '--stagger-delay': `${idx * 60}ms` } as React.CSSProperties)}
                className={`chat-stagger-in chamfer-xs p-3 border transition-colors ${
                  proposal.status === 'executed'
                    ? 'bg-[var(--surface-canvas)] border-[var(--state-success)]/45 border-l-2 border-l-[var(--state-success)]'
                    : isDestructive && isPending
                      ? 'bg-[var(--surface-canvas)] border-[var(--state-danger)]/45 border-l-2 border-l-[var(--state-danger)]'
                      : proposal.status === 'invalid' || proposal.status === 'failed'
                        ? 'bg-[var(--surface-canvas)] border-[var(--state-danger)]/35 border-l-2 border-l-[var(--state-danger)]'
                        : proposal.status === 'rejected'
                          ? 'bg-[var(--surface-subtle)]/50 border-[var(--border-subtle)] opacity-75'
                          : 'bg-[var(--surface-canvas)] border-[var(--border-strong)] border-l-2 border-l-[var(--accent-primary)]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <HexBadge
                    size={36}
                    active={proposal.status === 'executed' || isPending}
                    reticle={proposal.status === 'executed'}
                    color={
                      proposal.status === 'executed'
                        ? 'var(--state-success)'
                        : isDestructive
                          ? 'var(--state-danger)'
                          : domainMeta.color
                    }
                  >
                    {isDestructive ? (
                      <ShieldAlert className="w-4 h-4" />
                    ) : (
                      <DomainIcon className="w-4 h-4" />
                    )}
                  </HexBadge>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">
                          {domainMeta.label} · {proposal.label}
                          {isDestructive ? ' · Destructive' : ''}
                        </p>
                        <p className="text-sm font-medium text-[var(--ink-primary)] mt-0.5">
                          {proposal.summary}
                        </p>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[10px] tracking-[0.1em] uppercase shrink-0 ${statusMeta.colorClass}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5" />
                        {statusMeta.label}
                      </span>
                    </div>

                    {/* Structured Human-Readable Field Preview (never raw JSON) */}
                    {previewRows.length > 0 && (
                      <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-1 pt-1.5 border-t border-[var(--border-subtle)]/70 text-xs">
                        {previewRows.map((row) => (
                          <div key={row.label} className="flex items-baseline gap-2 min-w-0">
                            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] shrink-0">
                              {row.label}:
                            </dt>
                            <dd className="text-[var(--ink-secondary)] truncate">{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}

                    {/* Validation or Result Message */}
                    {(proposal.validationError || proposal.resultMessage) && (
                      <p
                        className={`text-xs leading-relaxed ${
                          proposal.status === 'executed'
                            ? 'text-[var(--state-success)]'
                            : proposal.status === 'invalid' || proposal.status === 'failed'
                              ? 'text-[var(--state-danger)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {proposal.resultMessage ?? proposal.validationError}
                      </p>
                    )}

                    {/* Confirmation Controls */}
                    {isPending && (
                      <div className="pt-1">
                        <AnimatePresence mode="wait" initial={false}>
                          {isDestructive && isArmed ? (
                            <motion.div
                              key="armed"
                              initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
                              transition={MOTION_TRANSITIONS.fast}
                              className="p-2.5 chamfer-xs border border-[var(--state-danger)]/55 bg-[var(--state-danger)]/10 space-y-2"
                            >
                              <p className="text-xs font-medium text-[var(--state-danger)] flex items-center gap-1.5">
                                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                                {proposal.type === 'delete_goal'
                                  ? 'This permanently removes the goal and its milestones from local storage.'
                                  : 'This will archive the habit out of your active daily tracker.'}
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={isExecuting}
                                  onClick={async () => {
                                    await onConfirm(proposal, true);
                                    setArmedDestructiveId(null);
                                  }}
                                >
                                  {isExecuting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}
                                  {proposal.type === 'delete_goal'
                                    ? 'Confirm Permanent Delete'
                                    : 'Confirm Archive'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={isExecuting}
                                  onClick={() => setArmedDestructiveId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </motion.div>
                          ) : (
                            <motion.div
                              key="idle"
                              initial={reducedMotion ? false : { opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={reducedMotion ? undefined : { opacity: 0 }}
                              transition={MOTION_TRANSITIONS.fast}
                              className="flex flex-wrap items-center gap-2"
                            >
                              {isDestructive ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={isExecuting}
                                  onClick={() => setArmedDestructiveId(proposal.id)}
                                >
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  Review Destructive Action
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={isExecuting}
                                  onClick={() => onConfirm(proposal, false)}
                                >
                                  {isExecuting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}
                                  Confirm & Apply
                                </Button>
                              )}

                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isExecuting}
                                onClick={() => onReject(proposal)}
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </Button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </ChamferPanel>
    </motion.div>
  );
};
