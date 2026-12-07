import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Crosshair,
  Edit3,
  Layers,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { AIError, type AICoachRoutingSummary } from '../../domain/aiContracts';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { EligibilityError } from '../../domain/eligibility';
import type { CoachTurnPhase } from '../../application/ports';
import { toDateKey } from '../../domain/dates';
import {
  hasValidDisclosureConsent,
  recordDisclosureConsent,
  type ProviderIdentityInput,
} from '../../domain/permissions';
import type {
  AIConversation,
  AIMessage,
  CoachActionProposalRecord,
  CoachContextSummary,
} from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { CoachActionProposalsPanel } from '../components/CoachActionProposalsPanel';
import { ThirdPartyAIDisclosureDialog } from '../components/JustInTimeConsent';
import { Button, ConfirmDialog, EmptyState, ErrorState, MarkdownView, PageHeader } from '../design-system/primitives';
import { ChamferPanel, SegmentedGauge } from '../design-system/hud';
import { MOTION_TRANSITIONS, useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { useHudIntensity, type HudIntensityLevel } from '../design-system/useHudIntensity';

const CoachWaveform: React.FC<{ level: HudIntensityLevel; paused: boolean }> = ({ level, paused }) => (
  <span aria-hidden="true" className={`coach-waveform inline-flex h-5 items-center gap-[2px] ${level === 'minimal' ? 'coach-waveform-static' : paused ? 'coach-waveform-paused' : ''}`}>
    {Array.from({ length: level === 'max' ? 24 : 3 }, (_, index) => (
      <span
        key={index}
        className={`coach-waveform-bar ${level === 'max' ? 'coach-waveform-max' : level === 'standard' ? 'coach-waveform-standard' : ''}`}
        style={{ animationDelay: `${(index % 8) * 70}ms` }}
      />
    ))}
  </span>
);

const STARTER_PROMPTS = [
  'Give me my daily feedback — how are my goals, habits, and experience progressing today?',
  'Add a daily 20-minute reading habit in the evening and a plan item to set up my book tonight.',
  'Create a 30-day goal for deep focus mastery with two realistic milestones.',
  'Help me adjust my focus timer settings to 40-minute sessions with 10-minute breaks.',
];

const CATEGORY_LABELS: Record<string, string> = {
  profile_preferences: 'Profile',
  calibration: 'Calibration',
  experience: 'Experience (XP)',
  goals: 'Goals',
  habits: 'Habits',
  plans: 'Plans',
  focus: 'Focus',
  workouts: 'Workouts',
  nutrition: 'Nutrition',
  reflections: 'Reflections',
  challenges_achievements: 'Challenges',
  analytics: 'Analytics',
  coach_history: 'Prior Threads',
};

const PHASE_STEPS: ReadonlyArray<{
  id: CoachTurnPhase;
  shortLabel: string;
  headline: string;
  detail: string;
  progress: number;
}> = [
  {
    id: 'selecting_context',
    shortLabel: 'Context',
    headline: 'Reviewing Your Context',
    detail: 'Gathering your relevant goals, habits, and plans...',
    progress: 22,
  },
  {
    id: 'classifying',
    shortLabel: 'Understanding',
    headline: 'Understanding Your Request',
    detail: 'Reviewing your question to tailor the response...',
    progress: 45,
  },
  {
    id: 'generating',
    shortLabel: 'Writing',
    headline: 'Preparing Response',
    detail: 'Writing coaching advice and any suggested updates...',
    progress: 74,
  },
  {
    id: 'switching_model',
    shortLabel: 'Retrying',
    headline: 'Optimizing Response',
    detail: 'Taking a faster path to complete your response...',
    progress: 68,
  },
  {
    id: 'validating',
    shortLabel: 'Checking',
    headline: 'Checking Suggestions',
    detail: 'Reviewing suggested updates before showing them to you...',
    progress: 94,
  },
  {
    id: 'correcting',
    shortLabel: 'Formatting',
    headline: 'Formatting Response',
    detail: 'Polishing your response for clarity...',
    progress: 86,
  },
];

function getPhaseMeta(phase: CoachTurnPhase | null) {
  return PHASE_STEPS.find((s) => s.id === phase) ?? PHASE_STEPS[0];
}

function formatRoutingBadge(routing: AICoachRoutingSummary | null): string {
  if (!routing) {
    return 'Ready';
  }
  return 'Personalized';
}

export const AICoachPage: React.FC = () => {
  const {
    data,
    services,
    saveConversation,
    deleteConversation,
    saveMessage,
    saveTask,
    updatePreferences,
    refreshData,
    pushToast,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state as { initialPrompt?: string } | null;
  const reducedMotion = useReducedMotionSafe();
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [respondingConvId, setRespondingConvId] = useState<string | null>(null);
  const [input, setInput] = useState(navState?.initialPrompt ?? '');
  const [isResponding, setIsResponding] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [turnPhase, setTurnPhase] = useState<CoachTurnPhase | null>(null);
  const [errorState, setErrorState] = useState<{
    convId: string | null;
    code: string;
    title: string;
    message: string;
    needsSetup: boolean;
    setupPath: string;
    retryable: boolean;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<AIConversation | null>(null);
  const [lastRoutedModel, setLastRoutedModel] = useState<string | null>(null);
  const [lastRouting, setLastRouting] = useState<AICoachRoutingSummary | null>(null);
  const [contextLensOpen, setContextLensOpen] = useState(false);
  const [executingProposalIds, setExecutingProposalIds] = useState<Record<string, boolean>>({});
  const [batchExecutingMsgId, setBatchExecutingMsgId] = useState<string | null>(null);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [activeProvider, setActiveProvider] = useState<ProviderIdentityInput>({ provider: 'gemini' });
  const [pendingTurn, setPendingTurn] = useState<{
    promptText: string;
    existingConvId?: string;
    skipUserPersist: boolean;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const turnInFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    if (!activeConvId && data && data.conversations.length > 0) {
      setActiveConvId(data.conversations[0].id);
    }
  }, [data, activeConvId]);

  useEffect(() => () => {
    mountedRef.current = false;
    abortRef.current?.abort();
  }, []);

  useEffect(() => {
    const cancelInFlightTurn = () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
    window.addEventListener('pagehide', cancelInFlightTurn);
    return () => window.removeEventListener('pagehide', cancelInFlightTurn);
  }, []);

  const activeMessages = useMemo(() => {
    if (!data || !activeConvId) return [];
    return data.messages.filter((m) => m.conversationId === activeConvId);
  }, [data, activeConvId]);

  // Show the actual Context Engine selection from the most recent assistant message,
  // or compute a live local preview for the current draft input.
  const activeContextSummary: CoachContextSummary | null = useMemo(() => {
    const latestWithContext = [...activeMessages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.contextSummary);
    if (latestWithContext?.contextSummary) {
      return latestWithContext.contextSummary;
    }
    if (!data) return null;
    const preview = services.personalContextEngine.selectContextFromSnapshot(data, {
      userMessage: input.trim() || 'Daily check-in overview',
      conversationId: activeConvId ?? undefined,
    });
    return preview.summary;
  }, [activeMessages, data, services, input, activeConvId]);

  useEffect(() => {
    if (activeMessages.length === 0 && !isResponding && !streamingText) return;
    const scroller = endRef.current?.parentElement;
    if (scroller) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }, [activeMessages.length, isResponding, streamingText]);

  const coachUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'ai-coach',
            title: 'Coach Console',
            subtitle: `${data.conversations.length} threads`,
            summary: [
              { label: 'Threads', value: String(data.conversations.length), accent: 'cyan' as const },
              {
                label: 'Messages',
                value: String(data.messages.filter((m) => m.conversationId === activeConvId).length),
                accent: 'emerald' as const,
              },
            ],
            groups: [
              {
                id: 'coach-settings',
                title: 'Coach Settings',
                items: [
                  { id: 'coach-setup', kind: 'link' as const, label: 'AI Setup', icon: 'sliders' as const, to: '/ai-setup' },
                  { id: 'coach-settings-link', kind: 'link' as const, label: 'Preferences', icon: 'settings' as const, to: '/settings' },
                  { id: 'coach-weekly', kind: 'link' as const, label: 'Weekly Report', icon: 'fileText' as const, to: '/reports/weekly' },
                ],
              },
            ],
          }
        : null,
    [data, activeConvId],
  );
  useRegisterContextualUtility(coachUtilityConfig);

  if (!data) return null;

  const startNewConversation = async (): Promise<string> => {
    const now = new Date().toISOString();
    const conv: AIConversation = {
      id: `conv-${Date.now()}`,
      title: 'New Coaching Session',
      createdAt: now,
      updatedAt: now,
    };
    await saveConversation(conv);
    setActiveConvId(conv.id);
    setErrorState(null);
    return conv.id;
  };

  const handleRenameSubmit = async (conv: AIConversation) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      await saveConversation({ ...conv, title: trimmed, updatedAt: new Date().toISOString() });
    }
    setRenamingId(null);
  };

  const handleDeleteConv = async (convId: string) => {
    if (respondingConvId === convId) {
      abortRef.current?.abort();
    }
    await deleteConversation(convId);
    if (activeConvId === convId) {
      const remaining = data.conversations.filter((c) => c.id !== convId);
      setActiveConvId(remaining[0]?.id ?? null);
      setErrorState(null);
      setStreamingText('');
      setTurnPhase(null);
    }
  };

  const executeCoachTurn = async (promptText: string, existingConvId?: string, skipUserPersist = false) => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt || isResponding || turnInFlightRef.current) return;

    turnInFlightRef.current = true;
    setErrorState(null);
    let convId = existingConvId ?? activeConvId;
    let userMessagePersisted = false;
    let responseReceived = false;
    try {
      if (!convId) {
        convId = await startNewConversation();
      }

      const now = new Date().toISOString();
      const conversationSnapshot = await services.repository.loadAll();
      if (!conversationSnapshot.conversations.some((c) => c.id === convId)) {
        throw new AIError('PERSISTENCE_FAILED', 'This conversation is no longer available on this device.', false);
      }
      const existingConv = conversationSnapshot.conversations.find((c) => c.id === convId);
      const prevMsgs = conversationSnapshot.messages.filter((m) => m.conversationId === convId);

      if (!skipUserPersist) {
        const userMsg: AIMessage = {
          id: `msg-${Date.now()}-u`,
          conversationId: convId,
          role: 'user',
          content: cleanPrompt,
          createdAt: now,
        };
        await saveMessage(userMsg);
        userMessagePersisted = true;

        if (!existingConv || existingConv.title === 'New Coaching Session') {
          await saveConversation({
            id: convId,
            title: cleanPrompt.slice(0, 44) + (cleanPrompt.length > 44 ? '...' : ''),
            createdAt: existingConv?.createdAt ?? now,
            updatedAt: now,
          });
        } else {
          await saveConversation({ ...existingConv, updatedAt: now });
        }
        if (mountedRef.current) setInput('');
      }

      let baseMsgs = prevMsgs;
      if (skipUserPersist) {
        let lastUserIdx = -1;
        for (let i = prevMsgs.length - 1; i >= 0; i -= 1) {
          if (prevMsgs[i].role === 'user') {
            lastUserIdx = i;
            break;
          }
        }
        if (lastUserIdx >= 0) {
          baseMsgs = prevMsgs.slice(0, lastUserIdx + 1);
        }
      }

      const historyTurns = [
        ...baseMsgs.map((m) => ({ role: m.role, content: m.content })),
        ...(skipUserPersist ? [] : [{ role: 'user' as const, content: cleanPrompt }]),
      ];

      const controller = new AbortController();
      abortRef.current = controller;
      setRespondingConvId(convId);
      setIsResponding(true);
      setStreamingText('');
      setTurnPhase('selecting_context');

      const assistantMessageId = `msg-${Date.now()}-a`;
      const result = await services.coachActionService.runCoachTurn({
        conversationId: convId,
        messageId: assistantMessageId,
        userMessage: cleanPrompt,
        historyTurns,
        onPhaseChange: (phase) => setTurnPhase(phase),
        onResetStream: () => {
          if (!controller.signal.aborted) {
            setStreamingText('');
          }
        },
        onDelta: (visibleText) => {
          if (!controller.signal.aborted) {
            setStreamingText(visibleText);
          }
        },
        signal: controller.signal,
      });
      if (result.model) {
        setLastRoutedModel(result.model);
      }
      setLastRouting(result.coachRouting);

      if (!result.responseText.trim()) {
        throw new AIError('EMPTY_RESPONSE', 'The AI returned an empty response.', true);
      }
      responseReceived = true;
      if (!controller.signal.aborted) {
        const latestSnapshot = await services.repository.loadAll();
        const targetStillExists = latestSnapshot.conversations.some((c) => c.id === convId);
        const duplicateExists = latestSnapshot.messages.some(
          (m) => m.conversationId === convId && m.id === assistantMessageId,
        );
        if (!targetStillExists) {
          throw new AIError('PERSISTENCE_FAILED', 'This conversation was removed before the reply arrived.', false);
        }
        if (!duplicateExists) {
          try {
            await saveMessage({
              id: assistantMessageId,
              conversationId: convId,
              role: 'assistant',
              content: result.responseText.trim(),
              followUpPrompts: result.followUpPrompts,
              actionProposals: result.proposals.length > 0 ? result.proposals : undefined,
              contextSummary: result.contextSelection.summary,
              createdAt: new Date().toISOString(),
            });
          } catch {
            throw new AIError(
              'PERSISTENCE_FAILED',
              'The reply could not be saved on this device.',
              true,
              undefined,
              { errorOrigin: 'client' },
            );
          }
        }
        if (result.proposals.length > 0) {
          playInterfaceSound('confirm');
        }
      }
    } catch (err) {
      const rawErr = err;
      const isPersistenceFailure =
        rawErr instanceof AIError && rawErr.code === 'PERSISTENCE_FAILED';
      const canRestoreDraft = !skipUserPersist && !userMessagePersisted;
      if (canRestoreDraft && mountedRef.current) {
        setInput(cleanPrompt);
      }
      const persistenceErr = isPersistenceFailure
        ? rawErr
        : canRestoreDraft
          ? new AIError(
              'PERSISTENCE_FAILED',
              'Your message could not be saved locally.',
              true,
              undefined,
              { errorOrigin: 'client' },
            )
          : rawErr;
      const formatted = formatUserFacingAIError(persistenceErr, {
        context: 'coach',
        messageSent: userMessagePersisted,
        responseReceived,
      });
      if (formatted.isCancelled) {
        pushToast({ title: 'Coach response cancelled', description: 'No workspace changes were made.', tone: 'info' });
      } else {
        setErrorState({
          convId,
          code: formatted.code ?? 'AI_ERROR',
          title: formatted.title,
          message: `${formatted.message} ${formatted.messageSent ? 'Your message was sent.' : 'Your message was not sent.'} ${formatted.responseReceived ? 'A response was received but could not be saved.' : 'No response was received.'}`,
          needsSetup: formatted.isAuthError || formatted.isEligibilityError,
          setupPath: formatted.isGeminiEligibilityRequired ? '/ai-setup#gemini-eligibility' : '/ai-setup',
          retryable: formatted.retryable,
        });
      }
    } finally {
      turnInFlightRef.current = false;
      abortRef.current = null;
      if (mountedRef.current) {
        setIsResponding(false);
        setRespondingConvId(null);
        setStreamingText('');
        setTurnPhase(null);
      }
    }
  };

  const runCoachTurn = async (promptText: string, existingConvId?: string, skipUserPersist = false) => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt || isResponding || turnInFlightRef.current) return;

    let identity: ProviderIdentityInput = { provider: 'gemini' };
    try {
      const cfg = await services.aiService.getConfig();
      identity = { provider: cfg.provider, customBaseUrl: cfg.custom.baseUrl };
    } catch {
      // Keep default identity label when offline or unhydrated
    }
    setActiveProvider(identity);

    const eligibilityDecision = services.aiDisclosureGate?.evaluateAIProviderEligibility?.(identity);
    if (eligibilityDecision && !eligibilityDecision.allowed) {
      const eligibilityErr = new EligibilityError(
        eligibilityDecision.primaryErrorCode ?? 'PROVIDER_POLICY_UNKNOWN',
        eligibilityDecision.message,
        eligibilityDecision.status,
        'provider',
        eligibilityDecision,
      );
      const formatted = formatUserFacingAIError(eligibilityErr, { context: 'coach' });
      setErrorState({
        convId: existingConvId ?? activeConvId,
        code: eligibilityErr.code,
        title: formatted.title,
        message: `${formatted.message} Your message was not sent. No response was received.`,
        needsSetup: true,
        setupPath: formatted.isGeminiEligibilityRequired ? '/ai-setup#gemini-eligibility' : '/ai-setup',
        retryable: false,
      });
      return;
    }

    if (!hasValidDisclosureConsent(data.preferences.aiDisclosures, identity, 'coach_conversation')) {
      setPendingTurn({ promptText: cleanPrompt, existingConvId, skipUserPersist });
      setDisclosureOpen(true);
      return;
    }

    await executeCoachTurn(cleanPrompt, existingConvId, skipUserPersist);
  };

  const handleConfirmDisclosure = async () => {
    setDisclosureOpen(false);
    await updatePreferences({
      aiDisclosures: recordDisclosureConsent(
        data.preferences.aiDisclosures,
        activeProvider,
        'coach_conversation',
      ),
    });
    const next = pendingTurn;
    setPendingTurn(null);
    if (next) {
      await executeCoachTurn(next.promptText, next.existingConvId, next.skipUserPersist);
    }
  };

  const stopGeneration = () => {
    abortRef.current?.abort();
  };

  const handleRegenerate = async () => {
    const lastUser = [...activeMessages].reverse().find((m) => m.role === 'user');
    if (!lastUser || !activeConvId) return;
    setErrorState(null);
    await runCoachTurn(lastUser.content, activeConvId, true);
  };

  const handleCopy = async (msg: AIMessage) => {
    await navigator.clipboard.writeText(msg.content);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleAddActionAsTask = async (excerpt: string) => {
    const title = excerpt.replace(/[*#`-]/g, '').trim().slice(0, 90);
    if (!title) return;
    const now = new Date().toISOString();
    await saveTask({
      id: `task-${Date.now()}`,
      title,
      notes: 'Saved from AI Coach conversation after your confirmation.',
      date: toDateKey(),
      block: 'afternoon',
      priority: 'medium',
      category: 'Coaching Action',
      estimatedMinutes: 25,
      recurrence: 'none',
      completed: false,
      order: data.tasks.length,
      createdAt: now,
      updatedAt: now,
    });
    pushToast({ title: 'Added action to Today’s Planner', description: title, tone: 'success' });
  };

  const handleConfirmProposal = async (
    msg: AIMessage,
    proposal: CoachActionProposalRecord,
    destructiveConfirmed: boolean,
  ) => {
    setExecutingProposalIds((prev) => ({ ...prev, [proposal.id]: true }));
    try {
      const { result } = await services.coachActionService.executeConfirmedAction({
        proposal,
        userConfirmed: true,
        destructiveConfirmed,
      });

      const updatedProposals = (msg.actionProposals ?? []).map((p) =>
        p.id === proposal.id
          ? {
              ...p,
              status: result.status,
              resultMessage: result.message,
              affectedRecordIds: result.affectedRecordIds,
              decidedAt: result.executedAt ?? new Date().toISOString(),
            }
          : p,
      );

      await saveMessage({ ...msg, actionProposals: updatedProposals });
      await refreshData();

      if (result.status === 'executed') {
        playInterfaceSound('complete');
        pushToast({
          title: `${proposal.label} applied`,
          description: result.message,
          tone: 'success',
        });
      } else if (result.status === 'skipped_duplicate') {
        pushToast({
          title: 'Action already applied',
          description: result.message,
          tone: 'info',
        });
      } else {
        pushToast({
          title: `${proposal.label} could not be applied`,
          description: result.message,
          tone: 'error',
        });
      }
    } catch (err) {
      pushToast({
        title: `${proposal.label} failed`,
        description: err instanceof Error ? err.message : 'Unexpected storage error while applying action.',
        tone: 'error',
      });
    } finally {
      setExecutingProposalIds((prev) => {
        const next = { ...prev };
        delete next[proposal.id];
        return next;
      });
    }
  };

  const handleRejectProposal = async (msg: AIMessage, proposal: CoachActionProposalRecord) => {
    const rejected = services.coachActionService.rejectProposal(proposal);
    const updatedProposals = (msg.actionProposals ?? []).map((p) =>
      p.id === proposal.id ? rejected : p,
    );
    await saveMessage({ ...msg, actionProposals: updatedProposals });
    playInterfaceSound('toggle');
    pushToast({
      title: 'Proposal rejected',
      description: 'No workspace records were changed.',
      tone: 'info',
    });
  };

  const handleConfirmAllSafe = async (msg: AIMessage) => {
    const safePending = (msg.actionProposals ?? []).filter(
      (p) => p.status === 'pending' && p.riskLevel === 'standard',
    );
    if (safePending.length === 0) return;

    setBatchExecutingMsgId(msg.id);
    try {
      const batch = await services.coachActionService.executeConfirmedBatch(
        safePending.map((proposal) => ({
          proposal,
          userConfirmed: true,
          destructiveConfirmed: false,
        })),
      );

      const byId = new Map(batch.results.map((r) => [r.proposalId, r]));
      const updatedProposals = (msg.actionProposals ?? []).map((p) => {
        const res = byId.get(p.id);
        if (!res) return p;
        return {
          ...p,
          status: res.status,
          resultMessage: res.message,
          affectedRecordIds: res.affectedRecordIds,
          decidedAt: res.executedAt ?? new Date().toISOString(),
        };
      });

      await saveMessage({ ...msg, actionProposals: updatedProposals });
      await refreshData();

      if (batch.succeededCount > 0 && batch.failedCount === 0) {
        playInterfaceSound('complete');
        pushToast({
          title: `Applied ${batch.succeededCount} workspace changes`,
          description: 'All confirmed updates are saved in your local database.',
          tone: 'success',
        });
      } else if (batch.succeededCount > 0 && batch.failedCount > 0) {
        pushToast({
          title: `Applied ${batch.succeededCount}, ${batch.failedCount} failed`,
          description: 'Review each action card below for exact results.',
          tone: 'error',
        });
      } else {
        pushToast({
          title: 'No actions were applied',
          description: 'Review the action details below.',
          tone: 'error',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Batch execution interrupted',
        description: err instanceof Error ? err.message : 'Review each action card below for exact status.',
        tone: 'error',
      });
    } finally {
      setBatchExecutingMsgId(null);
    }
  };

  const handleRejectAll = async (msg: AIMessage) => {
    const updatedProposals = (msg.actionProposals ?? []).map((p) =>
      p.status === 'pending' ? services.coachActionService.rejectProposal(p) : p,
    );
    await saveMessage({ ...msg, actionProposals: updatedProposals });
    playInterfaceSound('toggle');
    pushToast({
      title: 'All pending proposals rejected',
      description: 'Your local workspace remains unchanged.',
      tone: 'info',
    });
  };

  const contextTokenPct = activeContextSummary
    ? Math.min(
        100,
        Math.round((activeContextSummary.estimatedTokens / Math.max(1, activeContextSummary.tokenBudget)) * 100),
      )
    : 0;

  return (
    <div className="flex flex-col gap-2 lg:h-full lg:min-h-0">
      <PageHeader
        title="AI Personal Coach"
        actions={
          <Button size="sm" onClick={startNewConversation}>
            <MessageSquarePlus className="w-3.5 h-3.5" />
            New Thread
          </Button>
        }
      />

      <div className="grid min-h-0 lg:flex-1 lg:grid-cols-12 gap-2">
        {/* Conversation Thread Rail */}
        <ChamferPanel as="aside" chamfer="md" className="lg:col-span-3 p-2.5 flex flex-col max-h-[180px] lg:max-h-full lg:h-full">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border-subtle)]">
            <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">
              Threads ({data.conversations.length})
            </p>
            <span className="font-mono text-[9.5px] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              {data.preferences.coachingTone}
            </span>
          </div>
          {data.conversations.length === 0 ? (
            <div className="mecha-empty-bay flex-1 flex flex-col items-center justify-center gap-1.5 p-3 text-center">
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 items-center justify-center chamfer-xs border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </span>
              <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                CH-00 // STANDBY
              </p>
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
                No threads yet.
              </p>
            </div>
          ) : (
            <ul className="space-y-1 overflow-y-auto overscroll-contain flex-1">
              {data.conversations.map((conv) => {
                const isActive = conv.id === activeConvId;
                return (
                  <li
                    key={conv.id}
                    className={`group relative chamfer-xs pl-2.5 pr-2 py-1.5 transition-colors border ${
                      isActive
                        ? 'bg-[var(--surface-subtle)] border-[var(--accent-hover)]/45 border-l-2 border-l-[var(--accent-hover)] shadow-[inset_2px_0_10px_-3px_rgba(44,232,255,0.45)]'
                        : 'bg-[var(--surface-elevated)]/70 border-[var(--border-subtle)]/60 hover:bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {renamingId === conv.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleRenameSubmit(conv);
                        }}
                        className="flex items-center gap-1"
                      >
                        <input
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          autoFocus
                          className="w-full text-base sm:text-xs px-1.5 py-0.5 border border-[var(--accent-primary)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]"
                        />
                        <button type="submit" aria-label="Save title" className="p-1 text-[var(--accent-primary)] cursor-pointer">
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConvId(conv.id);
                          }}
                          className="text-left text-xs font-medium text-[var(--ink-primary)] truncate flex-1 cursor-pointer py-0.5"
                        >
                          {conv.title}
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(conv.id);
                              setRenameDraft(conv.title);
                            }}
                            aria-label={`Rename ${conv.title}`}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteConv(conv)}
                            aria-label={`Delete ${conv.title}`}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </ChamferPanel>

        {/* Main Communication Workspace */}
        <ChamferPanel chamfer="md" brackets accentTop className="hud-glass relative lg:col-span-9 flex flex-col min-h-[340px] sm:min-h-[380px] max-h-[65dvh] lg:h-full lg:max-h-full">
          <span aria-hidden="true" className="hud-scrim pointer-events-none absolute inset-0 z-0 opacity-60" />
          <div className="relative z-10 px-3 py-1.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-secondary)]">
                Coach Channel
              </span>
              {activeContextSummary && (
                <button
                  type="button"
                  onClick={() => setContextLensOpen((o) => !o)}
                  aria-expanded={contextLensOpen}
                  className="inline-flex items-center gap-1 font-mono text-[10px] tracking-[0.08em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  <Layers className="w-3 h-3" />
                  Context Lens ({activeContextSummary.selectedCategories.length})
                  {contextLensOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
            </div>
            <span className="inline-flex min-h-[32px] items-center border border-[var(--border-glow)] px-2 font-mono text-[11px] uppercase tracking-wide text-[var(--accent-strong)] dark:text-[var(--accent-primary)]" data-testid="coach-routing-status">
              AI LINK ·{' '}
              {isResponding && respondingConvId === activeConvId
                ? `${getPhaseMeta(turnPhase).headline}...`
                : formatRoutingBadge(lastRouting)}
            </span>
          </div>

          {/* Collapsible Personal Context Lens */}
          <AnimatePresence initial={false}>
            {contextLensOpen && activeContextSummary && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                transition={MOTION_TRANSITIONS.standard}
                className="relative z-10 overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]/45"
              >
                <div className="px-3.5 py-2 grid sm:grid-cols-12 gap-2.5 items-start">
                  <div className="sm:col-span-8 space-y-1">
                    <p className="font-mono text-[9.5px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">
                      Selected Local Context
                      {activeContextSummary.calibrationReused
                        ? ' · Calibration Applied'
                        : ''}
                    </p>
                    <p className="text-[11px] text-[var(--ink-primary)] leading-snug">
                      {activeContextSummary.selectedCategories
                        .map((c) => CATEGORY_LABELS[c] ?? c)
                        .join(' · ')}
                    </p>
                    {activeContextSummary.summarizedCategories.length > 0 && (
                      <p className="text-[10.5px] text-[var(--ink-muted)]">
                        Summarized:{' '}
                        {activeContextSummary.summarizedCategories
                          .map((c) => CATEGORY_LABELS[c] ?? c)
                          .join(', ')}
                      </p>
                    )}
                    {activeContextSummary.omittedCategories.length > 0 && (
                      <p className="text-[10.5px] text-[var(--ink-muted)]">
                        Privacy-scoped:{' '}
                        {activeContextSummary.omittedCategories
                          .map((c) => CATEGORY_LABELS[c] ?? c)
                          .join(', ')}
                      </p>
                    )}
                  </div>
                  <div className="sm:col-span-4 space-y-1">
                    <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)] tabular-nums">
                      <span>Context Usage</span>
                      <span className="text-[var(--ink-primary)]">{contextTokenPct}%</span>
                    </div>
                    <SegmentedGauge
                      percent={contextTokenPct}
                      segments={14}
                      height={5}
                      label="Personal context token budget usage"
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="relative z-10 flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-3">
            {activeMessages.length === 0 && !(isResponding && respondingConvId === activeConvId) ? (
              <div className="py-2 space-y-3">
                <EmptyState
                  compact
                  title="What would you like clarity on today?"
                />
                <div className="grid sm:grid-cols-2 gap-2">
                  {STARTER_PROMPTS.map((prompt, index) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => runCoachTurn(prompt)}
                      className="group relative flex items-center justify-between gap-2.5 text-left pl-3.5 pr-2.5 py-2.5 mecha-keycap transition-colors cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-[2px] top-[4px] bottom-[4px] w-[2.5px] bg-[var(--accent-strong)] opacity-75 transition-[background-color,box-shadow,opacity] duration-150 group-hover:bg-[var(--accent-primary)] group-hover:opacity-100 group-hover:shadow-[0_0_8px_var(--accent-primary)]"
                      />
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className="block font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                          CMD-{String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="block text-xs text-[var(--ink-primary)] leading-snug">
                          {prompt}
                        </span>
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="w-3.5 h-3.5 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)]"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {activeMessages.map((msg) => (
                  <article
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase text-[var(--ink-muted)] mb-1 inline-flex items-center gap-1.5">
                      {msg.role === 'user' ? (
                        <>
                          <span className="text-[var(--accent-strong)]">OPERATOR // TX</span>
                          <span>· {data.profile.displayName}</span>
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true" className="h-[5px] w-[5px] bg-[var(--accent-hover)] shadow-[0_0_6px_var(--accent-hover)]" />
                          <span className="text-[var(--ink-secondary)]">VOSSAN://COACH · DIRECT</span>
                        </>
                      )}
                    </span>
                    <div
                      className={`relative max-w-[90%] chamfer-sm overflow-hidden ${
                        msg.role === 'user'
                          ? 'bg-[var(--surface-panel)] border border-[var(--border-strong)] border-r-[3px] border-r-[var(--accent-hover)] px-3.5 py-2.5 text-[var(--ink-primary)] shadow-[0_8px_22px_rgba(0,0,0,0.65)]'
                          : 'bg-[var(--surface-elevated)] border border-[var(--border-subtle)] px-4 py-3 text-[var(--ink-primary)] shadow-[0_12px_28px_rgba(0,0,0,0.72)]'
                      }`}
                    >
                      {msg.role === 'assistant' && (
                        <span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]" />
                      )}
                      {msg.role === 'user' ? (
                        <p className="text-xs sm:text-[13px] whitespace-pre-wrap font-medium leading-relaxed">{msg.content}</p>
                      ) : (
                        <div className="pt-0.5 leading-relaxed">
                          <MarkdownView content={msg.content} />
                        </div>
                      )}
                    </div>

                    {msg.role === 'assistant' && msg.actionProposals && msg.actionProposals.length > 0 && (
                      <CoachActionProposalsPanel
                        proposals={msg.actionProposals}
                        executingIds={executingProposalIds}
                        batchExecuting={batchExecutingMsgId === msg.id}
                        onConfirm={(proposal, destructiveConfirmed) =>
                          handleConfirmProposal(msg, proposal, destructiveConfirmed)
                        }
                        onReject={(proposal) => handleRejectProposal(msg, proposal)}
                        onConfirmAllSafe={() => handleConfirmAllSafe(msg)}
                        onRejectAll={() => handleRejectAll(msg)}
                      />
                    )}

                    {msg.role === 'assistant' && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg)}
                          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer px-1 py-0.5"
                        >
                          {copiedId === msg.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          onClick={handleRegenerate}
                          disabled={isResponding}
                          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer px-1 py-0.5"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Regenerate
                        </button>
                        {(!msg.actionProposals || msg.actionProposals.length === 0) && (
                          <button
                            type="button"
                            onClick={() => handleAddActionAsTask(msg.content.split('\n')[0] || 'Coaching follow-up')}
                            className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer px-1 py-0.5"
                          >
                            Save as Task
                          </button>
                        )}
                      </div>
                    )}

                    {msg.role === 'assistant' && msg.followUpPrompts && msg.followUpPrompts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {msg.followUpPrompts.map((fp) => (
                          <button
                            key={fp}
                            type="button"
                            disabled={isResponding}
                            onClick={() => runCoachTurn(fp)}
                            className="group relative inline-flex items-center gap-1.5 text-[11px] pl-3 pr-2.5 py-1.5 mecha-keycap text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
                          >
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-[2px] top-[3px] bottom-[3px] w-[2px] bg-[var(--accent-primary)] group-hover:bg-[var(--accent-hover)] transition-colors"
                            />
                            <ChevronRight aria-hidden="true" className="w-3 h-3 text-[var(--accent-strong)] shrink-0" />
                            <span>{fp}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                ))}

                {isResponding && respondingConvId === activeConvId && streamingText.length > 0 && (
                  <motion.article
                    initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={MOTION_TRANSITIONS.standard}
                    className="flex flex-col items-start"
                    data-testid="coach-streaming-message"
                  >
                    <span className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--accent-primary)] mb-0.5 flex items-center gap-2">
                      <Sparkles className="w-3 h-3" />
                      VOSSAN://COACH · STREAMING
                      <CoachWaveform level={hudIntensity.level} paused={hudIntensity.paused} />
                    </span>
                    <div className="relative max-w-[90%] chamfer-sm overflow-hidden px-4 py-3 bg-[var(--surface-elevated)] border border-[var(--border-strong)] text-[var(--ink-primary)]"><span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]" />
                      <MarkdownView content={streamingText} streaming={!reducedMotion} />
                      <span aria-hidden="true" className="coach-streaming-caret">▍</span>
                    </div>
                  </motion.article>
                )}

                {isResponding && respondingConvId === activeConvId && streamingText.length === 0 && (() => {
                  const activePhase = getPhaseMeta(turnPhase);
                  const visibleStages = PHASE_STEPS.slice(0, 4);
                  const activeIndex =
                    turnPhase === 'correcting'
                      ? 3
                      : Math.max(
                          0,
                          visibleStages.findIndex((s) => s.id === (turnPhase ?? 'selecting_context')),
                        );
                  return (
                    <motion.article
                      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={MOTION_TRANSITIONS.standard}
                      className="flex flex-col items-start"
                      data-testid="coach-phase-indicator"
                    >
                      <span className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--accent-primary)] mb-0.5 flex items-center gap-2">
                        <Sparkles className="w-3 h-3" />
                        Vossan AI Coach · {activePhase.headline}
                        <CoachWaveform level={hudIntensity.level} paused={hudIntensity.paused} />
                      </span>
                      <div className="w-full max-w-[88%] chamfer-sm px-3 py-2.5 bg-[var(--surface-canvas)] border border-[var(--accent-primary)]/50 border-l-2 border-l-[var(--accent-primary)] space-y-2">
                        <div className="grid grid-cols-4 gap-1.5">
                          {visibleStages.map((stage, idx) => {
                            const isDone = idx < activeIndex;
                            const isCurrent = idx === activeIndex;
                            const isCorrecting = isCurrent && turnPhase === 'correcting';
                            return (
                              <div
                                key={stage.id}
                                className={`chamfer-xs px-1.5 py-0.5 border font-mono text-[9.5px] uppercase tracking-[0.06em] text-center transition-colors ${
                                  isCorrecting
                                    ? 'border-[var(--highlight-primary)] bg-[var(--highlight-primary)]/15 text-[var(--highlight-primary)]'
                                    : isCurrent
                                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                                      : isDone
                                        ? 'border-[var(--state-success)]/45 bg-[var(--state-success)]/10 text-[var(--state-success)]'
                                        : 'border-[var(--border-subtle)] text-[var(--ink-muted)]'
                                }`}
                              >
                                {isCorrecting ? 'Correct' : stage.shortLabel}
                              </div>
                            );
                          })}
                        </div>
                        <p className="font-mono text-[11px] text-[var(--ink-secondary)]">
                          {activePhase.detail}
                        </p>
                        <div className="w-48">
                          <SegmentedGauge
                            percent={activePhase.progress}
                            segments={12}
                            height={5}
                            label={activePhase.headline}
                          />
                        </div>
                      </div>
                    </motion.article>
                  );
                })()}
              </>
            )}

            {errorState && errorState.convId === activeConvId && (
              <ErrorState
                title={errorState.title}
                message={errorState.message}
                action={
                  errorState.needsSetup ? (
                    <Button variant="primary" size="sm" onClick={() => navigate(errorState.setupPath)}>
                      Open AI Setup
                    </Button>
                  ) : undefined
                }
                onRetry={errorState.retryable ? handleRegenerate : undefined}
              />
            )}
            <div ref={endRef} />
          </div>

          {/* Compact Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runCoachTurn(input);
            }}
            className="relative z-10 p-2.5 border-t border-[var(--border-subtle)] flex items-end gap-2 bg-[var(--surface-subtle)]/40"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  runCoachTurn(input);
                }
              }}
              placeholder="Ask your coach or request workspace updates..."
              aria-label="Message AI Personal Coach"
              className="flex-1 resize-none chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-base sm:text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            {isResponding && respondingConvId === activeConvId ? (
              <Button size="sm" variant="danger" onClick={stopGeneration} aria-label="Stop generation">
                <Square className="w-3.5 h-3.5" />
                Stop
              </Button>
            ) : (
              <Button
                size="sm"
                type="submit"
                disabled={!input.trim() || isResponding}
                title={isResponding ? 'A response is still generating in another conversation.' : undefined}
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </Button>
            )}
          </form>
        </ChamferPanel>
      </div>

      <ThirdPartyAIDisclosureDialog
        open={disclosureOpen}
        provider={activeProvider}
        purpose="coach_conversation"
        onCancel={() => {
          setDisclosureOpen(false);
          setPendingTurn(null);
        }}
        onConfirm={handleConfirmDisclosure}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteConv)}
        title="Delete this conversation?"
        description={`"${confirmDeleteConv?.title ?? 'Conversation'}" and its full coach history will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete conversation"
        onConfirm={() => {
          const conv = confirmDeleteConv;
          setConfirmDeleteConv(null);
          if (conv) void handleDeleteConv(conv.id);
        }}
        onCancel={() => setConfirmDeleteConv(null)}
      />
    </div>
  );
};
