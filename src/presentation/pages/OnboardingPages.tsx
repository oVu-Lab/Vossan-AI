import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { createInitialCalibrationSession } from '../../application/calibrationService';
import { APP_CONFIG } from '../../config/appConfig';
import { AIError, type AIHealthStatus, type AIProviderType } from '../../domain/aiContracts';
import type { AgeBand } from '../../domain/ageBand';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import {
  CALIBRATION_TOPICS,
  evaluateCalibrationSufficiency,
  normalizeCalibrationTopicId,
} from '../../domain/calibrationPrompt';
import { CalibrationResultSchema, type CalibrationResult } from '../../domain/calibrationSchemas';
import { getLegalPolicyById } from '../../domain/legalConsent';
import {
  recordDisclosureConsent,
  type ProviderIdentityInput,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';
import type { CalibrationSessionState, CoachingTone } from '../../domain/types';
import { AIProviderConnectPanel } from '../components/AIProviderConnectPanel';
import { ThirdPartyAIDisclosureDialog } from '../components/JustInTimeConsent';
import {
  CalibrationConversationView,
  type CalibrationRetryAction,
  type PendingCalibrationRevision,
  type PendingCalibrationUserMessage,
} from '../components/CalibrationConversationView';
import type { CalibrationProcessingIntent } from '../components/calibrationProcessingState';
import { CalibrationReviewView } from '../components/CalibrationReviewView';
import { CalibrationWorkspaceAnimation } from '../components/CalibrationWorkspaceAnimation';
import { LegalFooter } from '../components/LegalFooter';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { useLegalConsent } from '../context/LegalConsentContext';
import { usePremium } from '../context/PremiumContext';
import {
  AI_SETUP_SIDEBAR_CONTENT,
  resolveAISetupSidebarVariant,
} from '../content/aiSetupSidebarContent';
import { AmbientCommandBackdrop, CommandHeader, SegmentedGauge } from '../design-system/hud';
import { Button, Input, PageHeader, SectionHeader } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';
import { MeridianMark } from '../design-system/BrandMark';
import { trackMarketingEvent } from '../marketing/analytics';

/* Screen 1 (Welcome) lives in ./WelcomePage.tsx as its own lazy chunk. */

/* -------------------------------------------------------------------------- */
/* Screen 2: AI-Powered Personal Calibration Onboarding                       */
/* Stage A: Personal Introduction                                             */
/* Stage B: Connect Your AI                                                   */
/* Stage C: AI Personal Calibration (Conversation -> Review -> Initialize)    */
/* -------------------------------------------------------------------------- */

function parseDraftPlan(rawJson: string | null): CalibrationResult | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson);
    const checked = CalibrationResultSchema.safeParse(parsed);
    return checked.success ? checked.data : null;
  } catch {
    return null;
  }
}

export const OnboardingPage: React.FC = () => {
  const { data, services, applyCalibrationPlan, updateProfile, updatePreferences, refreshData, pushToast } = useApp();
  const navigate = useNavigate();

  const [session, setSession] = useState<CalibrationSessionState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [pendingAiDisclosure, setPendingAiDisclosure] = useState<{
    provider: ProviderIdentityInput;
    purpose: ThirdPartyDisclosurePurpose;
  } | null>(null);

  // Stage A local form state
  const [nameInput, setNameInput] = useState('');
  const [toneInput, setToneInput] = useState<CoachingTone>('direct');

  // Stage B gating state (must pass a live test before continuing)
  const [connectionStatus, setConnectionStatus] = useState<AIHealthStatus | null>(null);
  const [stageBProvider, setStageBProvider] = useState<AIProviderType | null>('gemini');
  const [openGuideSignal, setOpenGuideSignal] = useState(0);
  const [skippingAi, setSkippingAi] = useState(false);

  // Stage C conversation & review state
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isSwitchingModel, setIsSwitchingModel] = useState(false);
  const [processingIntent, setProcessingIntent] = useState<CalibrationProcessingIntent | null>(null);
  const [processingActivationKey, setProcessingActivationKey] = useState(0);
  const [pendingUserMessage, setPendingUserMessage] = useState<PendingCalibrationUserMessage | null>(null);
  const [pendingRevision, setPendingRevision] = useState<PendingCalibrationRevision | null>(null);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [requestCancelled, setRequestCancelled] = useState(false);
  const [retryAction, setRetryAction] = useState<CalibrationRetryAction>(null);

  const [reviewPlan, setReviewPlan] = useState<CalibrationResult | null>(null);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [initCompleted, setInitCompleted] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const openingTriggeredRef = useRef(false);
  const autoReviewTriggeredKeyRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeRequestIdRef = useRef(0);
  const activeActionRef = useRef<CalibrationRetryAction>(null);
  const defaultProfileRef = useRef({
    displayName:
      data?.profile.displayName && data.profile.displayName !== 'Explorer'
        ? data.profile.displayName
        : '',
    coachingTone: (data?.preferences.coachingTone ?? 'direct') as CoachingTone,
  });

  useEffect(() => {
    defaultProfileRef.current = {
      displayName:
        data?.profile.displayName && data.profile.displayName !== 'Explorer'
          ? data.profile.displayName
          : '',
      coachingTone: (data?.preferences.coachingTone ?? 'direct') as CoachingTone,
    };
  }, [data?.profile.displayName, data?.preferences.coachingTone]);

  // Abort any in-flight request only when OnboardingPage unmounts
  useEffect(() => {
    return () => {
      activeRequestIdRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  // Listen for transmission-boundary disclosure events while outside AppShell (e.g. Stage C resume)
  useEffect(() => {
    const onRequired = (event: Event) => {
      const detail = (event as CustomEvent).detail as
        | { provider: ProviderIdentityInput; purpose: ThirdPartyDisclosurePurpose }
        | undefined;
      if (detail?.provider && detail?.purpose) {
        setPendingAiDisclosure(detail);
      }
    };
    window.addEventListener('vossan:ai-disclosure-required', onRequired);
    return () => window.removeEventListener('vossan:ai-disclosure-required', onRequired);
  }, []);

  const confirmOnboardingAiDisclosure = async () => {
    if (!pendingAiDisclosure || !data) return;
    await updatePreferences({
      aiDisclosures: recordDisclosureConsent(
        data.preferences.aiDisclosures,
        pendingAiDisclosure.provider,
        pendingAiDisclosure.purpose,
      ),
    });
    setPendingAiDisclosure(null);
    pushToast({
      title: 'AI data sharing acknowledged',
      description: 'You can now retry this calibration step.',
      tone: 'info',
    });
  };

  // Hydrate persisted CalibrationSessionState from IndexedDB once on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const existing = await services.calibrationService.loadSession();
      if (!active) return;

      if (existing && existing.stage !== 'complete') {
        const restoredStage = existing.stage === 'initializing' ? 'review' : existing.stage;
        const draft = parseDraftPlan(existing.draftResultJson);
        const safeStage = restoredStage === 'review' && !draft ? 'conversation' : restoredStage;
        const restored: CalibrationSessionState = {
          ...existing,
          stage: safeStage,
        };
        setSession(restored);
        setNameInput(restored.displayName);
        setToneInput(restored.coachingTone);
        if (draft) {
          setReviewPlan(draft);
        }
        if (restoredStage === 'review' && !draft) {
          setConversationError(
            restored.lastError ||
              'Your draft workspace plan could not be restored. Your calibration conversation is preserved—click Review Proposed Workspace to regenerate it.',
          );
          setRetryAction('synthesis');
        } else if (restored.lastError) {
          if (safeStage === 'review') {
            setReviewError(restored.lastError);
          } else {
            setConversationError(restored.lastError);
          }
        }
      } else {
        const { displayName, coachingTone } = defaultProfileRef.current;
        const fresh = createInitialCalibrationSession(displayName, coachingTone);
        setSession(fresh);
        setNameInput(displayName);
        setToneInput(coachingTone);
      }
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, [services]);

  const startManagedController = useCallback((action: CalibrationRetryAction) => {
    abortRef.current?.abort();
    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;
    activeActionRef.current = action;
    const controller = new AbortController();
    abortRef.current = controller;
    return { requestId, controller };
  }, []);

  const syncPersistedSession = useCallback(async () => {
    const latest = await services.calibrationService.loadSession();
    if (latest) {
      setSession(latest);
    }
    return latest;
  }, [services]);

  // Begin AI conversation automatically when entering Stage C with zero messages
  const beginConversationOpening = useCallback(
    async (targetSession: CalibrationSessionState) => {
      const { requestId, controller } = startManagedController('opening');

      setIsStreaming(true);
      setIsSwitchingModel(false);
      setStreamingText('');
      setProcessingIntent('opening');
      setProcessingActivationKey((k) => k + 1);
      setPendingUserMessage(null);
      setPendingRevision(null);
      setConversationError(null);
      setRequestCancelled(false);
      setRetryAction(null);

      try {
        const updated = await services.calibrationService.startConversation({
          session: targetSession,
          signal: controller.signal,
          onSwitchingModel: () => {
            if (activeRequestIdRef.current === requestId) {
              setIsSwitchingModel(true);
              setStreamingText('');
            }
          },
          onDelta: (visible) => {
            if (activeRequestIdRef.current === requestId) {
              if (visible.trim().length > 0) setIsSwitchingModel(false);
              setStreamingText(visible);
            }
          },
        });
        if (activeRequestIdRef.current === requestId) {
          setSession(updated);
        }
      } catch (err) {
        if (activeRequestIdRef.current !== requestId) return;
        const cancelled = err instanceof AIError && err.code === 'CANCELLED';
        setRequestCancelled(cancelled);
        setRetryAction('opening');
        const formatted = formatUserFacingAIError(err, { context: 'calibration' });
        setConversationError(
          cancelled
            ? 'Opening request cancelled. Click Retry when you are ready to begin.'
            : formatted.message,
        );
      } finally {
        if (activeRequestIdRef.current === requestId) {
          activeActionRef.current = null;
          setIsStreaming(false);
          setIsSwitchingModel(false);
          setStreamingText('');
          setProcessingIntent(null);
        }
      }
    },
    [services, startManagedController],
  );

  const runAutomaticReviewTransition = useCallback(
    async (targetSession: CalibrationSessionState) => {
      const { requestId, controller } = startManagedController('synthesis');

      setIsSynthesizing(true);
      setIsSwitchingModel(false);
      setProcessingIntent('synthesis');
      setProcessingActivationKey((k) => k + 1);
      setPendingUserMessage(null);
      setPendingRevision(null);
      setConversationError(null);
      setRequestCancelled(false);
      setRetryAction(null);
      setReviewError(null);

      try {
        const outcome = await services.calibrationService.completePendingReviewTransition({
          session: targetSession,
          signal: controller.signal,
          onSwitchingModel: () => {
            if (activeRequestIdRef.current === requestId) {
              setIsSwitchingModel(true);
            }
          },
        });
        if (activeRequestIdRef.current !== requestId) return;
        setSession(outcome.session);
        if (outcome.transitioned && outcome.result) {
          playInterfaceSound('complete');
          setReviewPlan(outcome.result);
        }
      } catch (err) {
        if (activeRequestIdRef.current !== requestId) return;
        const cancelled = err instanceof AIError && err.code === 'CANCELLED';
        setRequestCancelled(cancelled);
        setRetryAction('synthesis');
        const formatted = formatUserFacingAIError(err, { context: 'plan' });
        setConversationError(
          cancelled
            ? 'Plan generation cancelled. Your conversation is preserved—click Retry when ready.'
            : formatted.message,
        );
        syncPersistedSession().catch(() => {});
      } finally {
        if (activeRequestIdRef.current === requestId) {
          activeActionRef.current = null;
          setIsSynthesizing(false);
          setIsSwitchingModel(false);
          setProcessingIntent(null);
        }
      }
    },
    [services, startManagedController, syncPersistedSession],
  );

  useEffect(() => {
    if (!hydrated || !session) return;
    if (session.stage === 'conversation' && session.messages.length === 0 && !openingTriggeredRef.current) {
      openingTriggeredRef.current = true;
      beginConversationOpening(session);
    }
  }, [hydrated, session, beginConversationOpening]);

  // Automatically transition to Review Proposed Workspace when a completed assistant response
  // emitted `<VOSSAN_CALIBRATION_READY_FOR_REVIEW>` (including recovery after page refresh).
  useEffect(() => {
    if (!hydrated || !session) return;
    if (
      session.stage === 'conversation' &&
      session.pendingReviewTransition &&
      !isStreaming &&
      !isSynthesizing
    ) {
      const transitionKey = `${session.initializationId}:${session.messages.length}`;
      if (autoReviewTriggeredKeyRef.current === transitionKey) return;
      autoReviewTriggeredKeyRef.current = transitionKey;
      runAutomaticReviewTransition(session);
    }
  }, [hydrated, session, isStreaming, isSynthesizing, runAutomaticReviewTransition]);

  const stageMeta = useMemo(() => {
    const stage = session?.stage ?? 'intro';
    if (stage === 'intro') return { number: 1, label: 'Stage 1 / 3 · Personal Introduction' };
    if (stage === 'connect_ai') return { number: 2, label: 'Stage 2 / 3 · Connect Your AI' };
    if (stage === 'review') return { number: 3, label: 'Stage 3 / 3 · Review Your Workspace' };
    if (stage === 'initializing' || stage === 'complete') {
      return { number: 3, label: 'Stage 3 / 3 · Initializing Workspace' };
    }
    return { number: 3, label: 'Stage 3 / 3 · AI Personal Calibration' };
  }, [session?.stage]);

  if (!hydrated || !session) {
    return (
      <div className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex items-center justify-center p-6">
        <AmbientCommandBackdrop />
        <p className="relative z-10 font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          Loading Vossan AI Calibration...
        </p>
      </div>
    );
  }

  /* ---- Stage A Handlers ---- */
  const handleContinueFromIntro = async () => {
    playInterfaceSound('toggle');
    const saved = await services.calibrationService.saveSession({
      ...session,
      displayName: nameInput.trim(),
      coachingTone: toneInput,
      stage: 'connect_ai',
      pausedAt: null,
    });
    setSession(saved);
  };

  /* ---- Stage B Handlers ---- */
  const handleContinueFromConnectAI = async () => {
    if (!connectionStatus?.connected) return;
    playInterfaceSound('complete');
    openingTriggeredRef.current = false;
    const saved = await services.calibrationService.saveSession({
      ...session,
      stage: 'conversation',
      pausedAt: null,
      lastError: null,
    });
    setSession(saved);
  };

  const handleSkipAiToWorkspace = async () => {
    if (skippingAi) return;
    setSkippingAi(true);
    try {
      playInterfaceSound('toggle');
      const trimmedName = (nameInput || session.displayName).trim();
      await updateProfile({
        ...(trimmedName ? { displayName: trimmedName } : {}),
        onboardingCompleted: true,
      });
      await updatePreferences({ coachingTone: toneInput });
      await services.calibrationService.saveSession({
        ...session,
        displayName: trimmedName || session.displayName,
        coachingTone: toneInput,
        pausedAt: new Date().toISOString(),
      });
      pushToast({
        title: 'Local workspace ready',
        description: 'You can connect an AI provider anytime in AI Setup.',
        tone: 'info',
      });
      navigate('/', { replace: true });
    } catch (err) {
      pushToast({
        title: 'Could not launch local workspace',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
      setSkippingAi(false);
    }
  };

  /* ---- Stage C Conversation Handlers ---- */
  const handleCancelRequest = () => {
    const cancelledAction = activeActionRef.current ?? (isSynthesizing ? 'synthesis' : session.messages.length === 0 ? 'opening' : 'reply');
    activeRequestIdRef.current += 1;
    activeActionRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;

    setIsStreaming(false);
    setIsSynthesizing(false);
    setIsSwitchingModel(false);
    setStreamingText('');
    setProcessingIntent(null);
    setPendingUserMessage(null);
    setPendingRevision(null);
    setRequestCancelled(true);
    setRetryAction(cancelledAction);
    setConversationError(
      cancelledAction === 'synthesis'
        ? 'Plan generation cancelled. Your calibration conversation is preserved—click Retry whenever you are ready.'
        : 'Request cancelled. Your calibration progress is preserved—click Retry to continue without duplicating your answer.',
    );
    syncPersistedSession().catch(() => {});
  };

  const handleSendReply = async (text: string) => {
    const { requestId, controller } = startManagedController('reply');

    setPendingUserMessage({
      id: `pending-user-${requestId}`,
      content: text.trim(),
      topicId: session.currentTopicId,
    });
    setPendingRevision(null);
    setProcessingIntent('reply');
    setProcessingActivationKey((k) => k + 1);
    setIsStreaming(true);
    setIsSwitchingModel(false);
    setStreamingText('');
    setConversationError(null);
    setRequestCancelled(false);
    setRetryAction(null);
    try {
      const updated = await services.calibrationService.sendUserReply({
        session,
        userText: text,
        signal: controller.signal,
        onSwitchingModel: () => {
          if (activeRequestIdRef.current === requestId) {
            setIsSwitchingModel(true);
            setStreamingText('');
          }
        },
        onDelta: (visible) => {
          if (activeRequestIdRef.current === requestId) {
            if (visible.trim().length > 0) setIsSwitchingModel(false);
            setStreamingText(visible);
          }
        },
      });
      if (activeRequestIdRef.current === requestId) {
        setSession(updated);
      }
    } catch (err) {
      await syncPersistedSession();
      if (activeRequestIdRef.current !== requestId) return;
      const cancelled = err instanceof AIError && err.code === 'CANCELLED';
      setRequestCancelled(cancelled);
      setRetryAction('reply');
      const formatted = formatUserFacingAIError(err, { context: 'calibration' });
      setConversationError(
        cancelled
          ? 'Request cancelled. Your answer is saved—click Retry to get the next question.'
          : formatted.message,
      );
    } finally {
      if (activeRequestIdRef.current === requestId) {
        activeActionRef.current = null;
        setIsStreaming(false);
        setIsSwitchingModel(false);
        setStreamingText('');
        setProcessingIntent(null);
        setPendingUserMessage(null);
      }
    }
  };

  const handleSkipTopic = async () => {
    const { requestId, controller } = startManagedController('reply');
    const canon = normalizeCalibrationTopicId(session.currentTopicId);
    const topicLabel = CALIBRATION_TOPICS.find((t) => t.id === canon)?.label ?? 'this topic';

    setPendingUserMessage({
      id: `pending-skip-${requestId}`,
      content: `Let's skip ${topicLabel} for now and move on.`,
      topicId: session.currentTopicId,
    });
    setPendingRevision(null);
    setProcessingIntent('skip');
    setProcessingActivationKey((k) => k + 1);
    setIsStreaming(true);
    setIsSwitchingModel(false);
    setStreamingText('');
    setConversationError(null);
    setRequestCancelled(false);
    setRetryAction(null);
    try {
      const updated = await services.calibrationService.skipCurrentTopic({
        session,
        signal: controller.signal,
        onSwitchingModel: () => {
          if (activeRequestIdRef.current === requestId) {
            setIsSwitchingModel(true);
            setStreamingText('');
          }
        },
        onDelta: (visible) => {
          if (activeRequestIdRef.current === requestId) {
            if (visible.trim().length > 0) setIsSwitchingModel(false);
            setStreamingText(visible);
          }
        },
      });
      if (activeRequestIdRef.current === requestId) {
        setSession(updated);
      }
    } catch (err) {
      await syncPersistedSession();
      if (activeRequestIdRef.current !== requestId) return;
      const cancelled = err instanceof AIError && err.code === 'CANCELLED';
      setRequestCancelled(cancelled);
      setRetryAction('reply');
      const formatted = formatUserFacingAIError(err, { context: 'calibration' });
      setConversationError(
        cancelled
          ? 'Request cancelled. Your progress is saved—click Retry to continue.'
          : formatted.message,
      );
    } finally {
      if (activeRequestIdRef.current === requestId) {
        activeActionRef.current = null;
        setIsStreaming(false);
        setIsSwitchingModel(false);
        setStreamingText('');
        setProcessingIntent(null);
        setPendingUserMessage(null);
      }
    }
  };

  const handleReviseAnswer = async (userMessageId: string, revisedText: string) => {
    const { requestId, controller } = startManagedController('reply');

    setPendingUserMessage(null);
    setPendingRevision({
      rewindBeforeId: userMessageId,
      revisedText: revisedText.trim(),
    });
    setProcessingIntent('revision');
    setProcessingActivationKey((k) => k + 1);
    setIsStreaming(true);
    setIsSwitchingModel(false);
    setStreamingText('');
    setConversationError(null);
    setRequestCancelled(false);
    setRetryAction(null);
    try {
      const updated = await services.calibrationService.reviseFromUserMessage({
        session,
        userMessageId,
        revisedText,
        signal: controller.signal,
        onSwitchingModel: () => {
          if (activeRequestIdRef.current === requestId) {
            setIsSwitchingModel(true);
            setStreamingText('');
          }
        },
        onDelta: (visible) => {
          if (activeRequestIdRef.current === requestId) {
            if (visible.trim().length > 0) setIsSwitchingModel(false);
            setStreamingText(visible);
          }
        },
      });
      if (activeRequestIdRef.current === requestId) {
        setSession(updated);
      }
    } catch (err) {
      await syncPersistedSession();
      if (activeRequestIdRef.current !== requestId) return;
      const cancelled = err instanceof AIError && err.code === 'CANCELLED';
      setRequestCancelled(cancelled);
      setRetryAction('reply');
      const formatted = formatUserFacingAIError(err, { context: 'calibration' });
      setConversationError(
        cancelled
          ? 'Revision request cancelled. Your updated answer is saved—click Retry to continue.'
          : formatted.message,
      );
    } finally {
      if (activeRequestIdRef.current === requestId) {
        activeActionRef.current = null;
        setIsStreaming(false);
        setIsSwitchingModel(false);
        setStreamingText('');
        setProcessingIntent(null);
        setPendingRevision(null);
      }
    }
  };

  const handlePauseCalibration = async () => {
    playInterfaceSound('toggle');
    // Abort any in-flight request immediately so pausing always works cleanly
    activeRequestIdRef.current += 1;
    activeActionRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setIsSynthesizing(false);
    setIsSwitchingModel(false);
    setStreamingText('');
    setProcessingIntent(null);
    setPendingUserMessage(null);
    setPendingRevision(null);

    const latestPersisted = await services.calibrationService.loadSession();
    const sessionToPause =
      latestPersisted && latestPersisted.messages.length >= session.messages.length
        ? latestPersisted
        : session;

    await services.calibrationService.pauseSession(sessionToPause);
    await refreshData();
    pushToast({
      title: 'Calibration progress saved',
      description: 'You can resume right where you left off anytime.',
      tone: 'info',
    });
    navigate('/');
  };

  const handleGeneratePlan = async () => {
    if (isSynthesizing) return;
    const { requestId, controller } = startManagedController('synthesis');

    setIsSynthesizing(true);
    setIsSwitchingModel(false);
    setProcessingIntent('synthesis');
    setProcessingActivationKey((k) => k + 1);
    setPendingUserMessage(null);
    setPendingRevision(null);
    setConversationError(null);
    setRequestCancelled(false);
    setRetryAction(null);
    setReviewError(null);
    try {
      const { result, session: updatedSession } = await services.calibrationService.synthesizeCalibrationPlan({
        session,
        signal: controller.signal,
        onSwitchingModel: () => {
          if (activeRequestIdRef.current === requestId) {
            setIsSwitchingModel(true);
          }
        },
      });
      if (activeRequestIdRef.current !== requestId) return;
      playInterfaceSound('complete');
      setSession(updatedSession);
      setReviewPlan(result);
    } catch (err) {
      if (activeRequestIdRef.current !== requestId) return;
      const cancelled = err instanceof AIError && err.code === 'CANCELLED';
      setRequestCancelled(cancelled);
      setRetryAction('synthesis');
      const formatted = formatUserFacingAIError(err, { context: 'plan' });
      setConversationError(
        cancelled
          ? 'Plan generation cancelled. Your conversation is preserved—click Retry when ready.'
          : formatted.message,
      );
    } finally {
      if (activeRequestIdRef.current === requestId) {
        activeActionRef.current = null;
        setIsSynthesizing(false);
        setIsSwitchingModel(false);
        setProcessingIntent(null);
      }
    }
  };

  const handleRetryConversationAction = async () => {
    if (retryAction === 'synthesis') {
      await handleGeneratePlan();
      return;
    }

    const latest = (await services.calibrationService.loadSession()) ?? session;
    if (latest.messages.length === 0) {
      await beginConversationOpening(latest);
      return;
    }

    const { requestId, controller } = startManagedController('reply');
    setIsStreaming(true);
    setIsSwitchingModel(false);
    setStreamingText('');
    setProcessingIntent('reply');
    setProcessingActivationKey((k) => k + 1);
    setPendingUserMessage(null);
    setPendingRevision(null);
    setConversationError(null);
    setRequestCancelled(false);
    setRetryAction(null);

    try {
      const updated = await services.calibrationService.retryPendingCoachReply({
        session: latest,
        signal: controller.signal,
        onSwitchingModel: () => {
          if (activeRequestIdRef.current === requestId) {
            setIsSwitchingModel(true);
            setStreamingText('');
          }
        },
        onDelta: (visible) => {
          if (activeRequestIdRef.current === requestId) {
            if (visible.trim().length > 0) setIsSwitchingModel(false);
            setStreamingText(visible);
          }
        },
      });
      if (activeRequestIdRef.current === requestId) {
        setSession(updated);
      }
    } catch (err) {
      await syncPersistedSession();
      if (activeRequestIdRef.current !== requestId) return;
      const cancelled = err instanceof AIError && err.code === 'CANCELLED';
      setRequestCancelled(cancelled);
      setRetryAction('reply');
      const formatted = formatUserFacingAIError(err, { context: 'calibration' });
      setConversationError(
        cancelled
          ? 'Request cancelled. Your progress is saved—click Retry to continue.'
          : formatted.message,
      );
    } finally {
      if (activeRequestIdRef.current === requestId) {
        activeActionRef.current = null;
        setIsStreaming(false);
        setIsSwitchingModel(false);
        setStreamingText('');
        setProcessingIntent(null);
      }
    }
  };

  /* ---- Stage C Review & Transactional Init Handlers ---- */
  const handleUpdateReviewPlan = (next: CalibrationResult) => {
    setReviewPlan(next);
    setReviewError(null);
    services.calibrationService
      .saveSession({
        ...session,
        draftResultJson: JSON.stringify(next),
      })
      .catch(() => {});
  };

  const handleConfirmCreateWorkspace = async () => {
    if (!reviewPlan || creatingWorkspace) return;
    setCreatingWorkspace(true);
    setReviewError(null);
    setInitCompleted(false);
    setSession((prev) => (prev ? { ...prev, stage: 'initializing' } : prev));

    try {
      const minVisualDelay = new Promise((resolve) => setTimeout(resolve, 1100));
      const [applyResult] = await Promise.all([
        applyCalibrationPlan(session, reviewPlan),
        minVisualDelay,
      ]);

      trackMarketingEvent('calibration_completed');
      setInitCompleted(true);
      setSession(applyResult.snapshot.calibrationSession ?? { ...session, stage: 'complete' });
      setTimeout(() => {
        navigate('/', { replace: true });
      }, 850);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to commit your initial workspace.';
      setReviewError(msg);
      setSession((prev) => (prev ? { ...prev, stage: 'review', initializationStatus: 'failed' } : prev));
      setCreatingWorkspace(false);
    }
  };

  const isWideStage =
    session.stage === 'connect_ai' || session.stage === 'conversation' || session.stage === 'review';

  return (
    <div className="relative min-h-screen bg-[var(--vossan-l0-void)] text-[var(--ink-primary)] flex flex-col items-center justify-center gap-4 p-3 sm:p-5 overflow-x-clip">
      <AmbientCommandBackdrop pathname="/onboarding" />

      <section
        className={`vossan-bay relative z-10 w-full transition-all duration-300 p-4 sm:p-6 ${
          isWideStage ? 'max-w-4xl' : 'max-w-2xl'
        }`}
      >
        {/* Cockpit Initialization Sequence Header */}
        <div className="space-y-2.5 pb-4 border-b border-[var(--endfield-hairline)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <MeridianMark className="w-5 h-5" />
              <span className="font-display text-xs sm:text-sm font-bold tracking-[0.12em] uppercase">
                {APP_CONFIG.name} Calibration
              </span>
            </div>
            <div className="flex items-center gap-2">
              {(['01 Intro', '02 AI Link', '03 Calibrate'] as const).map((stepLabel, idx) => {
                const active = stageMeta.number === idx + 1;
                const done = stageMeta.number > idx + 1;
                return (
                  <span
                    key={stepLabel}
                    className={`font-mono text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 transition-colors ${
                      active
                        ? 'text-[var(--endfield-accent)] border-b-2 border-[var(--endfield-accent)] font-semibold'
                        : done
                          ? 'text-[var(--signal-emerald)]'
                          : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {stepLabel}
                  </span>
                );
              })}
            </div>
          </div>
          <SegmentedGauge
            percent={Math.round((stageMeta.number / 3) * 100)}
            segments={3}
            height={4}
            label={stageMeta.label}
          />
        </div>

        {/* STAGE A: PERSONAL INTRODUCTION */}
        {session.stage === 'intro' && (
          <div className="py-3.5 space-y-3.5">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight">
                  Let&apos;s set up your personal coach
                </h1>
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 chamfer-xs border border-[var(--endfield-accent)]/45 bg-[var(--accent-soft)] text-[var(--endfield-accent)]">
                  ~60s setup
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-snug">
                Start with two essentials—your Vossan AI Coach will learn everything else through a short guided conversation.
              </p>
            </div>

            <Input
              label="What should Vossan AI call you?"
              placeholder="e.g., Maya"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
            />

            <div className="space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                Preferred coaching voice
              </p>
              <div className="grid sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'direct',
                      title: 'Direct & Practical',
                      desc: 'Concise questions and concrete next steps without fluff.',
                    },
                    {
                      id: 'warm',
                      title: 'Warm & Encouraging',
                      desc: 'Steady, supportive perspective built around sustainable momentum.',
                    },
                    {
                      id: 'analytical',
                      title: 'Analytical & Pattern-Focused',
                      desc: 'Structured synthesis connecting habits, focus blocks, and milestones.',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      playInterfaceSound('toggle');
                      setToneInput(opt.id);
                    }}
                    className={`mecha-detent-node w-full text-left p-3 chamfer-sm border transition-colors cursor-pointer ${
                      toneInput === opt.id
                        ? 'border-[var(--endfield-accent)] bg-[var(--accent-soft)] shadow-[0_0_18px_-10px_var(--endfield-accent)]'
                        : 'border-[var(--endfield-hairline)] bg-[var(--vossan-l1-well)]/60 hover:border-[var(--endfield-hairline-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="font-display text-xs font-semibold text-[var(--ink-primary)]">{opt.title}</p>
                      {toneInput === opt.id && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--ink-secondary)] mt-1 leading-snug">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-between pt-2">
              <Button variant="ghost" size="sm" onClick={() => navigate('/welcome')}>
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </Button>
              <Button size="sm" onClick={handleContinueFromIntro}>
                Next: Connect Your AI
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* STAGE B: CONNECT YOUR AI (API KEY SETUP) */}
        {session.stage === 'connect_ai' && (
          <div className="py-3 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--endfield-accent)]">
                  API Key Setup · ~60s Setup · Stored Locally in Browser
                </p>
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight">
                  {stageBProvider === 'custom' ? 'Connect Custom AI Provider' : 'Connect Google Gemini'}
                </h1>
              </div>
              <button
                type="button"
                data-testid="top-open-provider-guide-button"
                onClick={() => {
                  playInterfaceSound('toggle');
                  setOpenGuideSignal((prev) => prev + 1);
                }}
                className="inline-flex items-center justify-center gap-2 min-h-[34px] px-3 py-1.5 chamfer-xs border border-[var(--endfield-accent)]/75 bg-[var(--accent-soft)] text-[var(--ink-primary)] hover:bg-[var(--endfield-accent)]/20 transition-colors cursor-pointer text-xs font-semibold shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" />
                <span>Need help? Open Interactive Setup Guide (18+ Free Tier &amp; 13+ Options)</span>
              </button>
            </div>

            <AIProviderConnectPanel
              mode="onboarding"
              onSelectedProviderChange={setStageBProvider}
              onConnectionStatusChange={setConnectionStatus}
              onContinue={handleContinueFromConnectAI}
              openGuideSignal={openGuideSignal}
            />

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-[var(--endfield-hairline)]">
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  const back = await services.calibrationService.saveSession({
                    ...session,
                    stage: 'intro',
                  });
                  setSession(back);
                }}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Introduction
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={skippingAi}
                data-testid="onboarding-skip-ai-workspace"
                onClick={() => void handleSkipAiToWorkspace()}
              >
                {skippingAi ? 'Opening workspace...' : 'Skip AI for now — launch local workspace'}
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* STAGE C (1): INTERACTIVE AI PERSONAL CALIBRATION CONVERSATION */}
        {session.stage === 'conversation' && (
          <div className="pt-3">
            <CalibrationConversationView
              session={session}
              streamingText={streamingText}
              isStreaming={isStreaming}
              isSynthesizing={isSynthesizing}
              isSwitchingModel={isSwitchingModel}
              processingIntent={processingIntent}
              processingActivationKey={processingActivationKey}
              pendingUserMessage={pendingUserMessage}
              pendingRevision={pendingRevision}
              error={conversationError}
              wasCancelled={requestCancelled}
              retryAction={retryAction}
              onSendReply={handleSendReply}
              onSkipTopic={handleSkipTopic}
              onReviseAnswer={handleReviseAnswer}
              onPause={handlePauseCalibration}
              onCancelRequest={handleCancelRequest}
              onGeneratePlan={handleGeneratePlan}
              onRetry={handleRetryConversationAction}
            />
          </div>
        )}

        {/* STAGE C (2): FINAL REVIEW SCREEN */}
        {session.stage === 'review' && reviewPlan && (
          <div className="pt-3">
            <CalibrationReviewView
              plan={reviewPlan}
              missingCoreTopics={evaluateCalibrationSufficiency(session).missingCoreTopics}
              onChangePlan={handleUpdateReviewPlan}
              onBackToConversation={async () => {
                playInterfaceSound('toggle');
                const back = await services.calibrationService.saveSession({
                  ...session,
                  stage: 'conversation',
                  pendingReviewTransition: false,
                });
                setSession(back);
              }}
              onConfirmCreate={handleConfirmCreateWorkspace}
              creating={creatingWorkspace}
              error={reviewError}
            />
          </div>
        )}

        {/* STAGE C (3): WORKSPACE INITIALIZATION ANIMATION */}
        {(session.stage === 'initializing' || session.stage === 'complete') && (
          <CalibrationWorkspaceAnimation
            counts={{
              goals: reviewPlan?.goals.length ?? 0,
              milestones:
                reviewPlan?.goals.reduce((sum, g) => sum + g.milestones.length, 0) ?? 0,
              habits: reviewPlan?.habits.length ?? 0,
              plans: reviewPlan?.initialPlans.length ?? 0,
              focusMinutes: reviewPlan?.focusSettings?.preferredSessionMinutes ?? 25,
            }}
            completed={initCompleted || session.stage === 'complete'}
          />
        )}
      </section>

      <div className={`relative z-10 w-full ${isWideStage ? 'max-w-4xl' : 'max-w-2xl'}`}>
        <LegalFooter />
      </div>

      {pendingAiDisclosure && (
        <ThirdPartyAIDisclosureDialog
          open={Boolean(pendingAiDisclosure)}
          provider={pendingAiDisclosure.provider}
          purpose={pendingAiDisclosure.purpose}
          onCancel={() => setPendingAiDisclosure(null)}
          onConfirm={() => void confirmOnboardingAiDisclosure()}
        />
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 3: AI Setup (Provider Configuration & Privacy Notice)               */
/* -------------------------------------------------------------------------- */
export interface AISetupSidebarCardProps {
  selectedProvider: AIProviderType | null;
  ageBand?: AgeBand | null;
  onOpenGuide?: () => void;
}

export const AISetupSidebarCard: React.FC<AISetupSidebarCardProps> = ({
  selectedProvider,
  ageBand,
  onOpenGuide,
}) => {
  const variant = resolveAISetupSidebarVariant(selectedProvider, ageBand);

  if (variant === 'neutral') {
    const content = AI_SETUP_SIDEBAR_CONTENT.neutral;
    return (
      <section
        className="space-y-2 pb-3 border-b border-[var(--endfield-hairline)]"
        data-testid="ai-setup-sidebar-checklist"
        data-sidebar-variant="neutral"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" />
          <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
            {content.title}
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">{content.body}</p>
      </section>
    );
  }

  const content = AI_SETUP_SIDEBAR_CONTENT[variant];

  return (
    <section
      className="space-y-2.5 pb-3.5 border-b border-[var(--endfield-hairline)]"
      data-testid="ai-setup-sidebar-checklist"
      data-sidebar-variant={variant}
    >
      <div className="flex items-center gap-2">
        <Sparkles className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" />
        <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
          {content.title}
        </h2>
      </div>
      <ul className="space-y-2 text-[11.5px] leading-snug text-[var(--ink-secondary)]">
        {content.rows.map((row, idx) => (
          <li
            key={row.label}
            className={`flex items-start justify-between gap-2 ${
              idx < content.rows.length - 1 ? 'pb-1.5 border-b border-[var(--endfield-hairline)]' : ''
            }`}
          >
            <span className={`font-mono text-[9.5px] uppercase shrink-0 ${row.accentClass}`}>
              {row.label}
            </span>
            <span className="text-right">
              {row.text}
              {row.codeToken && (
                <code className="font-mono text-[var(--ink-primary)]">{row.codeToken}</code>
              )}
              {row.textAfterCode ?? ''}
            </span>
          </li>
        ))}
      </ul>
      {content.guideCtaLabel && onOpenGuide && (
        <div className="pt-1">
          <button
            type="button"
            data-testid="sidebar-open-provider-guide-button"
            onClick={onOpenGuide}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--endfield-accent)] hover:underline cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            {content.guideCtaLabel}
          </button>
        </div>
      )}
    </section>
  );
};

export const AISetupPage: React.FC = () => {
  const { account } = usePremium();
  const [selectedProvider, setSelectedProvider] = useState<AIProviderType | null>(null);
  const [openGuideSignal, setOpenGuideSignal] = useState(0);

  const aiSetupUtilityConfig = useMemo(
    () => ({
      id: 'ai-setup',
      title: 'Workspace',
      subtitle: 'AI Provider',
      groups: [
        {
          id: 'ai-setup-workspace',
          title: 'Configuration',
          items: [
            { id: 'ai-ws-setup', kind: 'link' as const, label: 'AI Setup', icon: 'sliders' as const, to: '/ai-setup', active: true },
            { id: 'ai-ws-settings', kind: 'link' as const, label: 'Settings', icon: 'settings' as const, to: '/settings' },
            { id: 'ai-ws-privacy', kind: 'link' as const, label: 'Privacy', icon: 'shield' as const, to: '/privacy' },
            { id: 'ai-ws-data', kind: 'link' as const, label: 'Data Backup', icon: 'database' as const, to: '/data' },
            { id: 'ai-ws-profile', kind: 'link' as const, label: 'Profile', icon: 'user' as const, to: '/profile' },
          ],
        },
      ],
    }),
    [],
  );
  useRegisterContextualUtility(aiSetupUtilityConfig);

  const handleOpenGuideFromSidebar = useCallback(() => {
    setOpenGuideSignal((prev) => prev + 1);
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <CommandHeader
        code="AI-01"
        title="AI Setup"
        subtitle="Connect your own API key directly from this browser"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--endfield-hairline)]">
            <div className="flex items-center gap-2">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                Provider Connection
              </h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                · ~60s Setup · Local Storage
              </span>
            </div>
            <button
              type="button"
              data-testid="top-open-provider-guide-button"
              onClick={handleOpenGuideFromSidebar}
              className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 chamfer-xs border border-[var(--endfield-accent)]/75 bg-[var(--accent-soft)] text-[var(--ink-primary)] hover:bg-[var(--endfield-accent)]/20 transition-colors cursor-pointer text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" />
              <span>Need help? Open Interactive Setup Guide (18+ Free Tier &amp; 13+ Options)</span>
            </button>
          </div>
          <AIProviderConnectPanel
            mode="settings"
            onSelectedProviderChange={setSelectedProvider}
            openGuideSignal={openGuideSignal}
          />
        </div>

        <aside className="lg:col-span-4 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-5 flex flex-col gap-4 min-w-0">
          <AISetupSidebarCard
            selectedProvider={selectedProvider}
            ageBand={account?.ageBand}
            onOpenGuide={handleOpenGuideFromSidebar}
          />

          <section className="space-y-1.5 pb-3.5 border-b border-[var(--endfield-hairline)]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" />
              <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                Privacy &amp; Keys
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Keys stay in your browser and are never uploaded to Vossan servers or exported.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Related
            </h2>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { label: 'AI Coach', to: '/coach' },
                { label: 'Settings', to: '/settings' },
                { label: 'Privacy', to: '/privacy' },
                { label: 'Data Backup', to: '/data' },
              ].map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="flex items-center justify-between gap-1 chamfer-xs border border-[var(--endfield-hairline)] bg-[var(--vossan-l1-well)]/50 px-2.5 py-2 text-xs text-[var(--ink-primary)] hover:border-[var(--endfield-accent)] transition-colors"
                >
                  <span className="truncate">{link.label}</span>
                  <ArrowRight className="w-3 h-3 text-[var(--ink-muted)] shrink-0" />
                </Link>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
