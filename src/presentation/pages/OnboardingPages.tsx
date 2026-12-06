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
import { AIError, type AIHealthStatus } from '../../domain/aiContracts';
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
import { AmbientCommandBackdrop, ChamferPanel, SegmentedGauge } from '../design-system/hud';
import { Button, Input, PageHeader, SectionHeader } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';
import { MeridianMark } from '../design-system/BrandMark';

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome Page                                                     */
/* -------------------------------------------------------------------------- */
export const WelcomePage: React.FC = () => {
  const { data, updateProfile, updatePreferences } = useApp();
  const { termsEvaluation, acceptTerms, acknowledgePrivacy } = useLegalConsent();
  const navigate = useNavigate();
  const [termsChecked, setTermsChecked] = useState(false);

  const termsPolicy = getLegalPolicyById('terms');
  const canProceed = !termsEvaluation.requiresAcceptance || termsChecked;

  const hasInProgressCalibration = Boolean(
    data?.calibrationSession &&
      data.calibrationSession.stage !== 'complete' &&
      (data.calibrationSession.messages.length > 0 || data.calibrationSession.stage !== 'intro'),
  );

  const recordFirstUseLegalAcceptance = () => {
    if (termsEvaluation.requiresAcceptance) {
      acceptTerms(termsEvaluation.status === 'renewal_required' ? 'terms_renewal' : 'first_use_terms');
      acknowledgePrivacy();
    }
  };

  const handleStartCalibration = async () => {
    if (!canProceed) return;
    recordFirstUseLegalAcceptance();
    navigate('/onboarding');
  };

  const handleSkipToDashboard = async () => {
    if (!canProceed) return;
    recordFirstUseLegalAcceptance();
    await updateProfile({ onboardingCompleted: true });
    navigate('/');
  };

  return (
    <div className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col overflow-x-clip">
      <AmbientCommandBackdrop />

      <header className="relative z-10 h-11 px-4 lg:px-8 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <MeridianMark className="w-6 h-6" />
          <span className="font-display text-sm font-bold tracking-[0.14em] uppercase">{APP_CONFIG.name}</span>
        </div>
        <nav aria-label="Welcome page links" className="flex items-center gap-2 sm:gap-3">
          <Link
            to="/about"
            className="inline-flex min-h-[44px] sm:min-h-[28px] items-center text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
          >
            About
          </Link>
          <Link
            to="/pricing"
            className="inline-flex min-h-[44px] sm:min-h-[28px] items-center text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
          >
            Pricing
          </Link>
          <Link
            to="/contact"
            className="hidden sm:inline-flex sm:min-h-[28px] sm:items-center text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
          >
            Contact
          </Link>
          <Link
            to="/legal"
            className="inline-flex min-h-[44px] sm:min-h-[28px] items-center text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
          >
            Policies
          </Link>
          <Button size="sm" onClick={() => void handleStartCalibration()} disabled={!canProceed}>
            {hasInProgressCalibration ? 'Resume Calibration' : 'Begin Setup'}
          </Button>
        </nav>
      </header>

      <main className="relative z-10 flex-1 max-w-6xl mx-auto w-full px-4 lg:px-8 py-4 lg:py-6 grid lg:grid-cols-12 gap-5 lg:gap-6 items-center">
        <div className="lg:col-span-7 space-y-3.5">
          <div className="flex items-center gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              Independent AI Interface · Local-First Productivity Workspace
            </p>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight leading-[1.1] text-[var(--ink-primary)]">
            Organize your daily work and AI critique in one local workspace.
          </h1>
          <p className="text-xs sm:text-sm leading-relaxed text-[var(--ink-secondary)] max-w-xl">
            {APP_CONFIG.name} is an independent AI-powered interface and productivity tool for habits, daily planning,
            goals, focus sessions, and structured reflection. Your workspace stays local on your device by default, and
            optional AI features use your own provider credentials or supported server configurations — Vossan is not an
            AI model provider and is not affiliated with Google or Gemini.
          </p>
          <div className="max-w-xl chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-2 text-[11px] text-[var(--ink-secondary)] leading-snug">
            No country or age declaration is required to use Vossan locally. Individual AI providers apply their own
            eligibility rules only when you choose to connect or use them.
          </div>

          {!termsEvaluation.requiresAcceptance ? (
            <div className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--ink-secondary)] flex items-center gap-2 max-w-xl">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--signal-emerald)] shrink-0" />
              <span>
                Terms of Service (v{termsEvaluation.currentPolicyVersion}) accepted.{' '}
                <Link to="/legal/terms" className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
                  Terms of Service
                </Link>
                {' · '}
                <Link to="/legal/privacy" className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
                  Privacy Policy
                </Link>
              </span>
            </div>
          ) : (
            <label className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-2.5 flex items-start gap-2.5 cursor-pointer max-w-xl min-h-[44px]">
              <input
                type="checkbox"
                data-testid="welcome-terms-checkbox"
                aria-label="I have read and accept the Terms of Service and Privacy Policy"
                checked={termsChecked}
                onChange={(e) => setTermsChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
              />
              <span className="text-xs text-[var(--ink-secondary)] leading-snug">
                I have read and accept the{' '}
                <Link
                  to="/legal/terms"
                  className="inline-flex min-h-[44px] sm:min-h-0 items-center font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  Terms of Service (v{termsPolicy?.version ?? termsEvaluation.currentPolicyVersion})
                </Link>{' '}
                and acknowledge the{' '}
                <Link
                  to="/legal/privacy"
                  className="inline-flex min-h-[44px] sm:min-h-0 items-center font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  Privacy Policy
                </Link>
                . Accepting does not upload local data or enable optional cloud, AI, or ad features.
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <Button
              size="md"
              onClick={() => void handleStartCalibration()}
              disabled={!canProceed}
              data-testid="welcome-start-calibration"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {hasInProgressCalibration ? 'Resume Personal Calibration' : 'Start Personal Calibration'}
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => void handleSkipToDashboard()}
              disabled={!canProceed}
              data-testid="welcome-skip-dashboard"
            >
              {data?.profile.onboardingCompleted ? 'Return to Dashboard' : 'Enter Dashboard Directly'}
            </Button>
          </div>
          <div className="pt-3.5 border-t border-[var(--border-subtle)] grid sm:grid-cols-3 gap-3.5 text-xs">
            <div>
              <p className="font-display text-[11px] font-semibold tracking-wider uppercase text-[var(--ink-primary)]">
                AI Personal Setup
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)] mt-1 leading-snug">
                A short guided conversation turns your goals, habits, and routine into a tailored workspace.
              </p>
            </div>
            <div>
              <p className="font-display text-[11px] font-semibold tracking-wider uppercase text-[var(--ink-primary)]">
                Local-First Privacy
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)] mt-1 leading-snug">
                IndexedDB storage on your device with full JSON export and deletion controls.
              </p>
            </div>
            <div>
              <p className="font-display text-[11px] font-semibold tracking-wider uppercase text-[var(--ink-primary)]">
                Your Own AI Key
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)] mt-1 leading-snug">
                Store your Google Gemini or Custom Provider key locally on this device—sent directly to your provider, never uploaded to Vossan AI servers.
              </p>
            </div>
          </div>
        </div>

        {/* Vossan AI Hex-Core Alignment Schematic */}
        <div className="lg:col-span-5">
          <ChamferPanel chamfer="lg" brackets accentTop className="p-4 sm:p-5">
            <svg viewBox="0 0 320 320" className="w-full max-w-[240px] lg:max-w-[270px] mx-auto h-auto" aria-label="Vossan AI daily alignment schematic">
              <defs>
                <linearGradient id="meridianCoreArc" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--accent-primary)" />
                  <stop offset="55%" stopColor="var(--signal-emerald)" />
                  <stop offset="100%" stopColor="var(--highlight-primary)" />
                </linearGradient>
              </defs>

              <polygon
                points="160,18 283,89 283,231 160,302 37,231 37,89"
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="1.25"
              />
              <circle
                cx="160"
                cy="160"
                r="112"
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth="1"
                strokeDasharray="3 7"
                className="hud-reticle-spin"
                style={{ transformOrigin: '160px 160px' }}
              />
              <circle cx="160" cy="160" r="88" fill="none" stroke="var(--surface-subtle)" strokeWidth="10" />
              <path
                d="M84 204 A88 88 0 1 1 236 204"
                fill="none"
                stroke="url(#meridianCoreArc)"
                strokeWidth="10"
                strokeLinecap="butt"
              />
              <line x1="160" y1="26" x2="160" y2="42" stroke="var(--accent-primary)" strokeWidth="2" />
              <line x1="160" y1="278" x2="160" y2="294" stroke="var(--border-strong)" strokeWidth="1.5" />
              <line x1="44" y1="160" x2="58" y2="160" stroke="var(--border-strong)" strokeWidth="1.5" />
              <line x1="262" y1="160" x2="276" y2="160" stroke="var(--border-strong)" strokeWidth="1.5" />
              <polygon points="160,64 167,72 160,80 153,72" fill="var(--accent-primary)" />
              <line x1="72" y1="224" x2="248" y2="224" stroke="var(--border-strong)" strokeWidth="1" />

              <text
                x="160"
                y="152"
                textAnchor="middle"
                fill="var(--ink-primary)"
                fontSize="22"
                fontWeight="700"
                letterSpacing="0.06em"
                fontFamily="var(--font-display)"
              >
                CALIBRATE
              </text>
              <text
                x="160"
                y="178"
                textAnchor="middle"
                fill="var(--accent-primary)"
                fontSize="10.5"
                letterSpacing="0.14em"
                fontFamily="var(--font-mono)"
              >
                GOALS · HABITS · PLAN · FOCUS
              </text>
              <text
                x="66"
                y="246"
                textAnchor="start"
                fill="var(--ink-muted)"
                fontSize="9.5"
                fontFamily="var(--font-mono)"
              >
                GUIDED SETUP
              </text>
              <text
                x="254"
                y="246"
                textAnchor="end"
                fill="var(--ink-muted)"
                fontSize="9.5"
                fontFamily="var(--font-mono)"
              >
                LOCAL PRIVACY
              </text>
            </svg>
          </ChamferPanel>
        </div>
      </main>

      <div className="relative z-10 max-w-6xl mx-auto w-full px-4 lg:px-8">
        <LegalFooter />
      </div>
    </div>
  );
};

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
  const { data, services, applyCalibrationPlan, updatePreferences, refreshData, pushToast } = useApp();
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
          ? 'Request cancelled. Your progress is preserved—click Retry to continue.'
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
    <div className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col items-center justify-center gap-3 p-3 sm:p-4 overflow-x-clip">
      <AmbientCommandBackdrop />

      <ChamferPanel
        chamfer="lg"
        brackets
        accentTop
        className={`relative z-10 w-full transition-all duration-300 p-4 sm:p-5 ${
          isWideStage ? 'max-w-4xl' : 'max-w-2xl'
        }`}
      >
        {/* Top Calibration Stage Progress Bar */}
        <div className="space-y-2 pb-3.5 border-b border-[var(--border-subtle)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MeridianMark className="w-5 h-5" />
              <span className="font-display text-xs sm:text-sm font-bold tracking-[0.12em] uppercase">
                {APP_CONFIG.name} Calibration
              </span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              {stageMeta.label}
            </span>
          </div>
          <SegmentedGauge
            percent={Math.round((stageMeta.number / 3) * 100)}
            segments={3}
            height={5}
            label={stageMeta.label}
          />
        </div>

        {/* STAGE A: PERSONAL INTRODUCTION */}
        {session.stage === 'intro' && (
          <div className="py-3.5 space-y-3.5">
            <div className="space-y-1">
              <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight">
                Let&apos;s set up your personal coach
              </h1>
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
                    className={`w-full text-left p-2.5 chamfer-sm border transition-colors cursor-pointer ${
                      toneInput === opt.id
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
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
          <div className="py-3 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  API Key Setup · Required Once Before Calibration
                </p>
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight">
                  Connect Google Gemini
                </h1>
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                Stored locally; requests go directly to Google Gemini.
              </p>
            </div>

            <AIProviderConnectPanel
              mode="onboarding"
              onConnectionStatusChange={setConnectionStatus}
              onContinue={handleContinueFromConnectAI}
            />

            <div className="flex items-center justify-between gap-3 pt-1">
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
              <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                {connectionStatus?.connected ? 'Ready for Step 4' : 'Steps 1 → 4'}
              </span>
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
      </ChamferPanel>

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
export const AISetupPage: React.FC = () => {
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

  return (
    <div className="space-y-2.5">
      <PageHeader title="AI Setup" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
        <ChamferPanel chamfer="lg" accentTop className="lg:col-span-8 p-3 space-y-2 min-w-0">
          <SectionHeader title="AI Provider" />
          <AIProviderConnectPanel mode="settings" />
        </ChamferPanel>

        <div className="lg:col-span-4 flex flex-col gap-2.5 min-w-0">
          <ChamferPanel chamfer="md" accentTop className="p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                Gemini Key Quick Checklist
              </h2>
            </div>
            <ul className="space-y-1.5 text-[11px] leading-snug text-[var(--ink-secondary)]">
              <li className="flex items-start justify-between gap-2 pb-1 border-b border-[var(--border-subtle)]">
                <span className="font-mono text-[9.5px] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)] shrink-0">
                  Key Format
                </span>
                <span className="text-right">Starts with <code className="font-mono text-[var(--ink-primary)]">AIza</code> (~39 chars, no spaces)</span>
              </li>
              <li className="flex items-start justify-between gap-2 pb-1 border-b border-[var(--border-subtle)]">
                <span className="font-mono text-[9.5px] uppercase text-[var(--signal-emerald)] shrink-0">
                  Free Tier
                </span>
                <span className="text-right">Works with Google AI Studio’s free API quota</span>
              </li>
              <li className="flex items-start justify-between gap-2">
                <span className="font-mono text-[9.5px] uppercase text-[var(--highlight-primary)] shrink-0">
                  Auto Routing
                </span>
                <span className="text-right">Models &amp; fallbacks are selected automatically</span>
              </li>
            </ul>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-3 space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                Privacy &amp; Keys
              </h2>
            </div>
            <p className="text-[11px] leading-snug text-[var(--ink-secondary)]">
              Keys stay in your browser and are never uploaded to Vossan servers or exported.
            </p>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-3 flex-1 flex flex-col justify-between gap-2">
            <div>
              <SectionHeader title="Related" />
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
                    className="flex items-center justify-between gap-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
                  >
                    <span className="truncate">{link.label}</span>
                    <ArrowRight className="w-3 h-3 text-[var(--ink-muted)] shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          </ChamferPanel>
        </div>
      </div>
    </div>
  );
};
