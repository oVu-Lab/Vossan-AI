import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  MousePointerClick,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GOOGLE_AI_STUDIO_API_KEY_URL } from '../../config/aiGovernanceConfig';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import {
  validateGeminiApiKeyFormat,
  type AIConfigSnapshot,
  type AIHealthStatus,
  type AIProviderType,
  type CustomDiscoveredModel,
} from '../../domain/aiContracts';
import {
  AI_NON_ADVICE_NOTICE,
  CUSTOM_PROVIDER_CONFIRMATION_CHECKBOX_TEXT,
  EligibilityError,
  PROVIDER_ELIGIBILITY_REGISTRY,
  createProviderEligibilityDeclaration,
  evaluateCombinedEligibility,
  resolveProviderEligibilityDeclaration,
} from '../../domain/eligibility';
import {
  evaluateGeminiAvailability,
  getGeminiRejectionPresentation,
  type GeminiAvailabilityDecision,
  type GeminiRegionCheckState,
} from '../../domain/geminiAvailability';
import type { RegionStatus } from '../../domain/regionPolicy';
import { PROVIDER_GUIDE_SEEN_STORAGE_KEY } from '../../domain/providerGuideData';
import { resolveRestoredAIProvider } from '../content/aiSetupSidebarContent';

const CustomProviderGuideModal = lazy(() => import('./CustomProviderGuideModal'));
import {
  getThirdPartyProviderKey,
  hasValidDisclosureConsent,
  recordDisclosureConsent,
  ThirdPartyDisclosureRequiredError,
  type ProviderIdentityInput,
} from '../../domain/permissions';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { Button, Input } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';
import { ThirdPartyAIDisclosureDialog } from './JustInTimeConsent';

export interface AIProviderConnectPanelProps {
  mode: 'onboarding' | 'settings';
  onConnectionStatusChange?: (status: AIHealthStatus | null) => void;
  onSelectedProviderChange?: (provider: AIProviderType | null) => void;
  openGuideSignal?: number;
  onContinue?: () => void;
}

const AIStudioCopyGuide: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const steps = [
    {
      num: '1',
      title: 'Open Google AI Studio',
      detail: 'Click "Get Gemini API Key" and sign in with Google.',
    },
    {
      num: '2',
      title: 'Click "Create API key"',
      detail: 'Top-right button in AI Studio (free tier project works).',
    },
    {
      num: '3',
      title: 'Copy the AIza… key',
      detail: 'Click the leftmost Copy icon on your key row below.',
    },
    {
      num: '4',
      title: 'Paste & Test in Step 2',
      detail: 'Paste only the key (~39 chars, no spaces) and test.',
    },
  ];

  return (
    <div className="space-y-1.5 pt-1.5 border-t border-[var(--border-subtle)]">
      {/* Clear 4-Step Visual Checklist */}
      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {steps.map((s) => (
          <li
            key={s.num}
            className="flex items-start gap-2 px-2 py-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)]"
          >
            <span className="w-4 h-4 mt-0.5 chamfer-xs bg-[var(--accent-soft)] border border-[var(--accent-primary)]/45 text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
              {s.num}
            </span>
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] font-semibold text-[var(--ink-primary)]">{s.title}</p>
              <p className="text-[10.5px] text-[var(--ink-secondary)] mt-0.5">{s.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <MousePointerClick className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
            Where to Click in Google AI Studio
          </span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
          <Copy className="w-3 h-3" />
          Leftmost Copy Icon
        </span>
      </div>

      {/* Annotated Screenshot Viewport with Static Precision Reticle (Zero GPU Animation) */}
      <div
        className={`relative w-full overflow-hidden chamfer-xs bg-[#171717] border border-[var(--border-strong)] image-frame-inset ${
          compact ? 'h-[50px]' : 'aspect-[4.5/1]'
        }`}
      >
        <img
          src="/assets/aistudio/image_2eea2dc0.png"
          alt="Google AI Studio API key actions bar showing the Copy API key icon highlighted on the left"
          className="w-full h-full object-cover select-none"
          draggable={false}
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[72%] bg-gradient-to-l from-black/55 via-black/30 to-transparent"
        />

        {/* Crisp Static Target Reticle Locked Onto the Copy Icon */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[14.75%] top-[51.8%] -translate-x-1/2 -translate-y-1/2 h-[74%] aspect-square flex items-center justify-center"
        >
          <span className="absolute -inset-1 chamfer-xs border border-dashed border-[var(--accent-primary)]/75" />
          <span className="absolute inset-0 chamfer-xs border-2 border-[var(--accent-primary)]" />
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:flex items-center gap-1.5 absolute left-[22.5%] top-1/2 -translate-y-1/2"
        >
          <span className="w-5 h-px bg-[var(--accent-primary)]" />
          <span className="px-2 py-0.5 chamfer-xs bg-[#08090C]/95 border border-[var(--accent-primary)]/80 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-strong)] whitespace-nowrap">
            Click this icon to copy your key
          </span>
        </div>
      </div>
    </div>
  );
};

interface StepBadgeProps {
  step: number;
  done: boolean;
  active: boolean;
}

const StepBadge: React.FC<StepBadgeProps> = ({ step, done, active }) => (
  <span
    className={`w-7 h-7 chamfer-xs flex items-center justify-center font-mono text-xs font-bold shrink-0 transition-colors ${
      done
        ? 'bg-[var(--signal-emerald)] text-[#020810]'
        : active
          ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)]'
          : 'border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-muted)]'
    }`}
  >
    {done ? <Check className="w-4 h-4" /> : step}
  </span>
);

function getActionableConnectionHint(message: string, selectedProvider: AIProviderType): string {
  const lower = message.toLowerCase();
  if (lower.includes('eligibility') || lower.includes('18+')) {
    return 'Review the Google Gemini API 18+ eligibility section above and confirm your eligibility before testing.';
  }
  if (lower.includes('verification') || lower.includes('turnstile')) {
    return 'Complete the human verification check and click Test Connection again.';
  }
  if (lower.includes('spaces') || lower.includes('unsupported characters') || lower.includes('website url') || lower.includes('complete api key') || lower.includes('placeholder')) {
    return 'Copy only the API key string from Google AI Studio and paste it cleanly into Step 2.';
  }
  if (lower.includes('auth') || lower.includes('invalid') || lower.includes('401') || lower.includes('403') || lower.includes('api key')) {
    return selectedProvider === 'gemini'
      ? 'Make sure you copied the full Gemini API key from Google AI Studio without extra spaces, or create a new key and test again.'
      : 'Verify your API key and HTTPS endpoint URL, then re-test the connection.';
  }
  if (lower.includes('quota') || lower.includes('429') || lower.includes('rate')) {
    return 'This key reached its current rate or daily quota limit. Wait a minute or switch to another key.';
  }
  if (lower.includes('network') || lower.includes('timeout') || lower.includes('fetch') || lower.includes('unavailable')) {
    return 'Check your internet connection and retry in a few seconds.';
  }
  return 'Double-check your key in Step 2 and click Test Connection again.';
}

/**
 * Step-by-step visual AI Provider connection panel used in both Onboarding Stage B
 * ("API Key Setup") and Settings (`/ai-setup`).
 *
 * Security invariant:
 * - Free local-first API keys are persisted strictly in browser-local storage via DirectBrowserAIProvider,
 *   sent directly to the selected provider via HTTP headers, never uploaded to Meridian Workers, and never
 *   written to IndexedDB or JSON exports.
 */
export const AIProviderConnectPanel: React.FC<AIProviderConnectPanelProps> = ({
  mode,
  onConnectionStatusChange,
  onSelectedProviderChange,
  openGuideSignal = 0,
  onContinue,
}) => {
  const { services, data, updatePreferences, pushToast } = useApp();
  const { account } = usePremium();
  // Teen cloud accounts (13-17) never get Gemini: Google's terms require 18+.
  const isMinorCloudAccount = account?.ageBand === '13_15' || account?.ageBand === '16_17';

  const [config, setConfig] = useState<AIConfigSnapshot | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<AIProviderType | null>(() => (mode === 'onboarding' && !isMinorCloudAccount ? 'gemini' : null));
  const [showCustomPath, setShowCustomPath] = useState(false);
  // Region gate for Gemini (fail closed, with distinct states for loading,
  // network/server error, unknown/VPN region, and blocked region). Never caches
  // failed or unknown results.
  const [regionState, setRegionState] = useState<GeminiRegionCheckState>({ status: 'loading' });
  const [geminiRejection, setGeminiRejection] = useState<GeminiAvailabilityDecision | null>(null);
  const regionReqSeqRef = useRef(0);

  const checkRegionStatus = useCallback(async (): Promise<GeminiRegionCheckState> => {
    const seq = regionReqSeqRef.current + 1;
    regionReqSeqRef.current = seq;
    setRegionState({ status: 'loading' });
    setGeminiRejection(null);
    try {
      const res = await fetch('/api/region-status', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        const failed: GeminiRegionCheckState = {
          status: 'error',
          httpStatus: res.status,
        };
        if (regionReqSeqRef.current === seq) setRegionState(failed);
        return failed;
      }
      const region = (await res.json()) as RegionStatus | null;
      if (!region || typeof region !== 'object' || typeof region.country !== 'string') {
        const failed: GeminiRegionCheckState = { status: 'error' };
        if (regionReqSeqRef.current === seq) setRegionState(failed);
        return failed;
      }
      const loaded: GeminiRegionCheckState = { status: 'loaded', region };
      if (regionReqSeqRef.current === seq) setRegionState(loaded);
      return loaded;
    } catch (err) {
      const failed: GeminiRegionCheckState = {
        status: 'error',
        errorMessage: err instanceof Error ? err.message : undefined,
      };
      if (regionReqSeqRef.current === seq) setRegionState(failed);
      return failed;
    }
  }, []);

  useEffect(() => {
    void checkRegionStatus();
    return () => {
      regionReqSeqRef.current += 1;
    };
  }, [checkRegionStatus]);

  const geminiSelectDecision = useMemo(
    () =>
      evaluateGeminiAvailability({
        ageBand: account?.ageBand ?? null,
        regionState,
        requireConfirmation: false,
        requireDisclosure: false,
      }),
    [account?.ageBand, regionState],
  );
  const regionGeminiAllowed = geminiSelectDecision.allowed;

  // Ephemeral input fields — never stored in IndexedDB or localStorage
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [openedStudio, setOpenedStudio] = useState(false);
  const [showCopyGuide, setShowCopyGuide] = useState(true);

  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customKeyInput, setCustomKeyInput] = useState('');
  const [showCustomKey, setShowCustomKey] = useState(false);
  const [customModels, setCustomModels] = useState<CustomDiscoveredModel[]>([]);
  const [selectedCustomModel, setSelectedCustomModel] = useState('');
  const [manualModelEntry, setManualModelEntry] = useState(false);
  const [discoveryMessage, setDiscoveryMessage] = useState<string | null>(null);

  // Custom provider self-confirmation state (all ages)
  const [customTermsUrl, setCustomTermsUrl] = useState('');
  const [customTermsReviewedConfirmed, setCustomTermsReviewedConfirmed] = useState(false);
  const [savingCustomDeclaration, setSavingCustomDeclaration] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideSeen, setGuideSeen] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        Boolean(window.localStorage.getItem(PROVIDER_GUIDE_SEEN_STORAGE_KEY))
      );
    } catch {
      return false;
    }
  });
  const [geminiTermsReviewedConfirmed, setGeminiTermsReviewedConfirmed] = useState(false);
  const [settingsStep, setSettingsStep] = useState<1 | 2 | 3>(1);
  const [showEligibilityDetails, setShowEligibilityDetails] = useState(mode !== 'settings');
  useEffect(() => {
    if (mode === 'settings') setShowEligibilityDetails(false);
  }, [mode]);
  const [savingGeminiDeclaration, setSavingGeminiDeclaration] = useState(false);

  const [loadingConfig, setLoadingConfig] = useState(true);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<AIHealthStatus | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [disclosureRequired, setDisclosureRequired] = useState(false);
  const [disclosureDialogOpen, setDisclosureDialogOpen] = useState(false);
  const [pendingDisclosureAction, setPendingDisclosureAction] = useState<'test_connection' | 'fetch_models' | null>(null);
  const testInFlightRef = useRef(false);
  const testRequestSeqRef = useRef(0);
  const fetchModelsInFlightRef = useRef(false);
  const geminiEligibilitySectionRef = useRef<HTMLDivElement | null>(null);
  const geminiEligibilityCheckboxRef = useRef<HTMLInputElement | null>(null);

  const providerEligibility = data?.preferences.providerEligibility ?? {};
  const geminiProviderKey = getThirdPartyProviderKey({ provider: 'gemini' });
  const savedGeminiDeclaration = resolveProviderEligibilityDeclaration(
    providerEligibility,
    geminiProviderKey,
  );
  const customProviderKey = useMemo(
    () =>
      getThirdPartyProviderKey({
        provider: 'custom',
        customBaseUrl: customBaseUrl.trim() || undefined,
      }),
    [customBaseUrl],
  );
  const customProviderHost = useMemo(() => {
    const trimmed = customBaseUrl.trim();
    if (!trimmed) return '';
    try {
      return new URL(trimmed).host.toLowerCase();
    } catch {
      return '';
    }
  }, [customBaseUrl]);

  const savedCustomDeclaration =
    customProviderHost
      ? providerEligibility[customProviderKey] ?? null
      : null;

  useEffect(() => {
    if (!savedCustomDeclaration) {
      setCustomTermsUrl('');
      setCustomTermsReviewedConfirmed(false);
      return;
    }
    setCustomTermsUrl(savedCustomDeclaration.providerTermsUrl ?? '');
    setCustomTermsReviewedConfirmed(savedCustomDeclaration.reviewedOfficialTerms);
  }, [savedCustomDeclaration]);

  const geminiEligibility = useMemo(
    () =>
      evaluateCombinedEligibility({
        feature: 'ai_byok_gemini',
        provider: {
          providerId: 'gemini',
          providerKey: geminiProviderKey,
          declaration: savedGeminiDeclaration,
        },
      }),
    [geminiProviderKey, savedGeminiDeclaration],
  );

  const customEligibility = useMemo(
    () =>
      evaluateCombinedEligibility({
        feature: 'ai_byok_custom',
        provider: {
          providerId: 'custom',
          providerKey: customProviderKey,
          declaration: savedCustomDeclaration,
        },
      }),
    [customProviderKey, savedCustomDeclaration],
  );

  const activeEligibility = selectedProvider === 'gemini' ? geminiEligibility : customEligibility;
  const geminiTermsUrl = PROVIDER_ELIGIBILITY_REGISTRY.gemini.officialTermsUrl ?? 'https://ai.google.dev/gemini-api/terms';

  const updateConnectionStatus = (next: AIHealthStatus | null) => {
    setConnectionStatus(next);
    onConnectionStatusChange?.(next);
  };

  useEffect(() => {
    let active = true;
    services.aiService
      .getConfig()
      .then((snap) => {
        if (!active) return;
        setConfig(snap);
        // Restore the saved provider ONLY when that provider actually has a
        // key configured; for 13-17 accounts, never restore a stale 'gemini'
        // selection (fall back to null without deleting or renaming the key).
        const restored = resolveRestoredAIProvider(snap, account?.ageBand);
        const initialProvider =
          restored ??
          (mode === 'onboarding' && !isMinorCloudAccount && snap.provider !== 'custom'
            ? 'gemini'
            : null);
        setSelectedProvider(initialProvider);
        setShowCustomPath(initialProvider === 'custom' || snap.provider === 'custom');
        setCustomBaseUrl(snap.custom.baseUrl);
        setCustomModels(snap.custom.discoveredModels);
        setSelectedCustomModel(snap.custom.selectedModel);
      })
      .catch(() => {
        if (!active) return;
        setFormError('Unable to load local AI provider settings.');
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, [services, account?.ageBand, mode, isMinorCloudAccount]);

  // If account metadata resolves asynchronously as 13-17, clear any stale
  // in-memory 'gemini' selection without touching stored keys.
  useEffect(() => {
    if (isMinorCloudAccount && selectedProvider === 'gemini') {
      setSelectedProvider(null);
    }
  }, [isMinorCloudAccount, selectedProvider]);

  useEffect(() => {
    onSelectedProviderChange?.(
      isMinorCloudAccount && selectedProvider === 'gemini' ? null : selectedProvider,
    );
  }, [isMinorCloudAccount, selectedProvider, onSelectedProviderChange]);

  useEffect(() => {
    if (openGuideSignal > 0) {
      setGuideOpen(true);
      setGuideSeen(true);
    }
  }, [openGuideSignal]);

  const focusGeminiEligibilitySection = () => {
    geminiEligibilitySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (geminiEligibilityCheckboxRef.current) {
      geminiEligibilityCheckboxRef.current.focus();
    } else {
      geminiEligibilitySectionRef.current?.focus();
    }
  };

  useEffect(() => {
    if (
      !loadingConfig &&
      selectedProvider === 'gemini' &&
      typeof window !== 'undefined' &&
      window.location.hash === '#gemini-eligibility'
    ) {
      focusGeminiEligibilitySection();
    }
  }, [loadingConfig, selectedProvider]);

  const handleSelectProvider = async (next: AIProviderType) => {
    if (next === 'gemini') {
      let currentRegionState = regionState;
      if (currentRegionState.status !== 'loaded' || currentRegionState.region.geminiAllowed !== true) {
        // Re-check live region status if still loading or previously failed/unknown (never cache failed/unknown)
        if (currentRegionState.status === 'loading' || currentRegionState.status === 'error') {
          currentRegionState = await checkRegionStatus();
        }
      }
      const decision = evaluateGeminiAvailability({
        ageBand: account?.ageBand ?? null,
        regionState: currentRegionState,
        requireConfirmation: false,
        requireDisclosure: false,
      });
      if (!decision.allowed) {
        setGeminiRejection(decision);
        setFormError(decision.message);
        return;
      }
    }
    playInterfaceSound('toggle');
    testRequestSeqRef.current += 1;
    setSelectedProvider(next);
    setShowCustomPath(next === 'custom');
    setGeminiRejection(null);
    setFormError(null);
    updateConnectionStatus(null);
    try {
      const updated = await services.aiService.saveConfig({ provider: next });
      setConfig(updated);
    } catch (err) {
      setFormError(formatUserFacingAIError(err, { context: 'connection' }).message);
    }
  };



  const handleClearKey = async (target: AIProviderType) => {
    testRequestSeqRef.current += 1;
    setFormError(null);
    updateConnectionStatus(null);
    try {
      const updated = await services.aiService.clearUserKey(target);
      setConfig(updated);
      if (target === 'gemini') {
        setGeminiKeyInput('');
      } else {
        setCustomKeyInput('');
      }
      pushToast({
        title: target === 'gemini' ? 'Personal Gemini key removed' : 'Custom provider API key removed',
        tone: 'info',
      });
    } catch (err) {
      setFormError(formatUserFacingAIError(err, { context: 'connection' }).message);
    }
  };

  const handleSaveCustomDeclaration = async () => {
    setFormError(null);
    if (!customProviderHost) {
      setFormError('Enter a valid HTTPS Base URL before saving your provider confirmation.');
      return;
    }
    if (!customTermsReviewedConfirmed) {
      setFormError('Confirm that you meet this provider’s minimum age and terms of use before saving.');
      return;
    }

    setSavingCustomDeclaration(true);
    try {
      const nextDeclaration = createProviderEligibilityDeclaration({
        providerKey: customProviderKey,
        providerHost: customProviderHost,
        providerTermsUrl: customTermsUrl.trim() || null,
        providerMinimumAgeKnown: true,
        providerMinimumAge: null,
        userRegionRestrictedByProvider: false,
      });

      const nextMap = {
        ...providerEligibility,
        [customProviderKey]: nextDeclaration,
      };
      await updatePreferences({ providerEligibility: nextMap });
      pushToast({
        title: 'Custom provider confirmation saved',
        description: 'Recorded locally on this device for ' + customProviderHost + '.',
        tone: 'info',
      });
    } catch (err) {
      setFormError(formatUserFacingAIError(err, { context: 'connection' }).message);
    } finally {
      setSavingCustomDeclaration(false);
    }
  };

  const handleClearCustomDeclaration = async () => {
    if (!savedCustomDeclaration) return;
    setSavingCustomDeclaration(true);
    try {
      const nextMap = { ...providerEligibility };
      delete nextMap[customProviderKey];
      await updatePreferences({ providerEligibility: nextMap });
      pushToast({
        title: 'Custom provider declaration removed',
        tone: 'info',
      });
    } finally {
      setSavingCustomDeclaration(false);
    }
  };

  const saveGeminiDeclarationRecord = async () => {
    const declaration = createProviderEligibilityDeclaration({
      providerKey: geminiProviderKey,
      providerHost: 'generativelanguage.googleapis.com',
      providerLabel: 'Google Gemini API',
      providerTermsUrl: geminiTermsUrl,
      providerMinimumAgeKnown: true,
      providerMinimumAge: 18,
      userRegionRestrictedByProvider: false,
      verifiedByVossan: true,
    });
    await updatePreferences({
      providerEligibility: {
        ...providerEligibility,
        [geminiProviderKey]: declaration,
      },
    });
    setGeminiTermsReviewedConfirmed(false);
  };

  const handleSaveGeminiDeclaration = async () => {
    setFormError(null);
    setGeminiRejection(null);
    const decision = evaluateGeminiAvailability({
      ageBand: account?.ageBand ?? null,
      regionState,
      hasValidConfirmation: geminiTermsReviewedConfirmed,
      requireConfirmation: true,
      requireDisclosure: false,
    });
    if (!decision.allowed) {
      setGeminiRejection(decision);
      setFormError(decision.message);
      if (decision.action === 'open_confirmation') {
        focusGeminiEligibilitySection();
      }
      return;
    }
    setSavingGeminiDeclaration(true);
    try {
      await saveGeminiDeclarationRecord();
      pushToast({
        title: 'Gemini eligibility confirmed',
        description: 'Google’s 18+ API-user rule recorded for this device.',
        tone: 'info',
      });
    } catch (err) {
      setFormError(formatUserFacingAIError(err, { context: 'connection' }).message);
    } finally {
      setSavingGeminiDeclaration(false);
    }
  };

  const handleClearGeminiDeclaration = async () => {
    if (!savedGeminiDeclaration) return;
    setSavingGeminiDeclaration(true);
    try {
      const nextMap = { ...providerEligibility };
      delete nextMap[geminiProviderKey];
      delete nextMap.gemini;
      await updatePreferences({ providerEligibility: nextMap });
      pushToast({ title: 'Gemini eligibility declaration removed', tone: 'info' });
    } finally {
      setSavingGeminiDeclaration(false);
    }
  };

  const executeFetchCustomModels = async () => {
    if (fetchModelsInFlightRef.current) return;
    setFormError(null);
    setDisclosureRequired(false);
    setDiscoveryMessage(null);
    if (!customEligibility.allowed) {
      setFormError(customEligibility.message);
      return;
    }
    const trimmedUrl = customBaseUrl.trim();
    if (!trimmedUrl) {
      setFormError('Enter an HTTPS Base URL before fetching models.');
      return;
    }

    fetchModelsInFlightRef.current = true;
    setFetchingModels(true);
    try {
      const result = await services.aiService.fetchCustomModels({
        baseUrl: trimmedUrl,
        apiKey: customKeyInput.trim() || undefined,
      });
      setCustomModels(result.models);
      setDiscoveryMessage(result.message);
      setManualModelEntry(!result.supported || result.models.length === 0);

      if (result.models.length > 0 && !selectedCustomModel) {
        const firstId = result.models[0].id;
        setSelectedCustomModel(firstId);
        const updated = await services.aiService.saveConfig({
          provider: 'custom',
          customBaseUrl: trimmedUrl,
          customApiKey: customKeyInput.trim() || undefined,
          customModel: firstId,
        });
        setConfig(updated);
        if (customKeyInput.trim()) {
          setCustomKeyInput('');
          setShowCustomKey(false);
        }
      } else {
        const refreshed = await services.aiService.getConfig();
        setConfig(refreshed);
        if (customKeyInput.trim()) {
          setCustomKeyInput('');
          setShowCustomKey(false);
        }
      }
    } catch (err) {
      if (err instanceof ThirdPartyDisclosureRequiredError) {
        setDisclosureRequired(true);
        setPendingDisclosureAction('fetch_models');
        setDisclosureDialogOpen(true);
        return;
      }
      if (err instanceof EligibilityError) {
        setFormError(err.message);
        return;
      }
      setFormError(formatUserFacingAIError(err, { context: 'connection' }).message);
    } finally {
      fetchModelsInFlightRef.current = false;
      setFetchingModels(false);
    }
  };

  const handleFetchCustomModels = async () => {
    if (fetchModelsInFlightRef.current) return;
    setFormError(null);
    setDisclosureRequired(false);
    setDiscoveryMessage(null);
    if (!customEligibility.allowed) {
      setFormError(customEligibility.message);
      return;
    }
    const trimmedUrl = customBaseUrl.trim();
    if (!trimmedUrl) {
      setFormError('Enter an HTTPS Base URL before fetching models.');
      return;
    }
    const customIdentity: ProviderIdentityInput = {
      provider: 'custom',
      customBaseUrl: trimmedUrl,
    };
    if (!hasValidDisclosureConsent(data?.preferences.aiDisclosures, customIdentity, 'coach_conversation')) {
      setPendingDisclosureAction('fetch_models');
      setDisclosureDialogOpen(true);
      return;
    }
    await executeFetchCustomModels();
  };

  const handleSelectCustomModel = async (modelId: string) => {
    setSelectedCustomModel(modelId);
    setFormError(null);
    try {
      const updated = await services.aiService.saveConfig({
        provider: 'custom',
        customBaseUrl: customBaseUrl.trim() || undefined,
        customApiKey: customKeyInput.trim() || undefined,
        customModel: modelId,
      });
      setConfig(updated);
      if (customKeyInput.trim()) {
        setCustomKeyInput('');
        setShowCustomKey(false);
      }
    } catch (err) {
      setFormError(formatUserFacingAIError(err, { context: 'connection' }).message);
    }
  };

  const activeDisclosureIdentity: ProviderIdentityInput = useMemo(
    () =>
      selectedProvider === 'custom'
        ? { provider: 'custom', customBaseUrl: customBaseUrl.trim() || config?.custom.baseUrl }
        : { provider: 'gemini' },
    [selectedProvider, customBaseUrl, config?.custom.baseUrl],
  );

  const executeTestConnection = async (options?: { eligibilityConfirmedNow?: boolean }) => {
    if (testInFlightRef.current) return;
    // Local alias: after this guard `provider` is a non-null AIProviderType.
    const provider = selectedProvider;
    if (!provider) {
      setFormError('Choose an AI provider above before testing the connection.');
      updateConnectionStatus(null);
      return;
    }
    if (provider === 'gemini') {
      const decision = evaluateGeminiAvailability({
        ageBand: account?.ageBand ?? null,
        regionState,
        requireConfirmation: false,
        requireDisclosure: false,
      });
      if (!decision.allowed) {
        setGeminiRejection(decision);
        setFormError(decision.message);
        return;
      }
    }
    setGeminiRejection(null);
    setFormError(null);
    setDisclosureRequired(false);

    const gateAllowed =
      services.aiDisclosureGate?.evaluateAIProviderEligibility?.(activeDisclosureIdentity)?.allowed;
    const isEligibleNow =
      gateAllowed ?? (activeEligibility.allowed || Boolean(options?.eligibilityConfirmedNow));
    if (!isEligibleNow) {
      setFormError(activeEligibility.message);
      updateConnectionStatus({
        provider,
        configured: false,
        connected: false,
        status: 'error',
        message: activeEligibility.message,
      });
      return;
    }

    let normalizedGeminiKey: string | undefined;
    if (provider === 'gemini') {
      if (geminiKeyInput.length > 0) {
        const validation = validateGeminiApiKeyFormat(geminiKeyInput);
        if (!validation.valid) {
          setFormError(validation.error);
          updateConnectionStatus(null);
          return;
        }
        normalizedGeminiKey = validation.normalizedKey;
      } else if (!config?.gemini.hasUserKey && !config?.gemini.hasServerDefaultKey) {
        setFormError('Paste your Gemini API key in Step 2 before testing the connection.');
        updateConnectionStatus(null);
        return;
      }
    }

    const requestSeq = testRequestSeqRef.current + 1;
    testRequestSeqRef.current = requestSeq;
    testInFlightRef.current = true;
    setTesting(true);
    updateConnectionStatus(null);
    try {
      if (provider === 'gemini') {
        const result = await services.aiService.testConnection({
          provider: 'gemini',
          geminiApiKey: normalizedGeminiKey,
        });
        if (testRequestSeqRef.current !== requestSeq) return;
        updateConnectionStatus(result);
        if (result.connected) {
          playInterfaceSound('complete');
          const refreshed = await services.aiService.getConfig();
          if (testRequestSeqRef.current !== requestSeq) return;
          setConfig(refreshed);
          if (normalizedGeminiKey) {
            setGeminiKeyInput('');
            setShowGeminiKey(false);
          }
        }
        pushToast({
          title: result.connected ? 'Google Gemini connected' : 'Connection test failed',
          description: result.latencyMs ? `Verified in ${result.latencyMs} ms` : result.message,
          tone: result.connected ? 'success' : 'error',
        });
      } else {
        const trimmedUrl = customBaseUrl.trim();
        const trimmedModel = selectedCustomModel.trim();
        if (!trimmedUrl) {
          setFormError('Enter an HTTPS Base URL first.');
          return;
        }
        if (!trimmedModel) {
          setFormError('Fetch and choose a model (or enter a model ID) before testing.');
          return;
        }

        const updated = await services.aiService.saveConfig({
          provider: 'custom',
          customBaseUrl: trimmedUrl,
          customApiKey: customKeyInput.trim() || undefined,
          customModel: trimmedModel,
        });
        if (testRequestSeqRef.current !== requestSeq) return;
        setConfig(updated);
        if (customKeyInput.trim()) {
          setCustomKeyInput('');
          setShowCustomKey(false);
        }

        const result = await services.aiService.testConnection({ provider: 'custom' });
        if (testRequestSeqRef.current !== requestSeq) return;
        updateConnectionStatus(result);
        if (result.connected) {
          playInterfaceSound('complete');
        }
        pushToast({
          title: result.connected ? 'Custom provider connected' : 'Connection test failed',
          description: result.latencyMs ? `Verified in ${result.latencyMs} ms` : result.message,
          tone: result.connected ? 'success' : 'error',
        });
      }
    } catch (err) {
      if (testRequestSeqRef.current !== requestSeq) return;
      if (err instanceof ThirdPartyDisclosureRequiredError) {
        setDisclosureRequired(true);
        setPendingDisclosureAction('test_connection');
        setDisclosureDialogOpen(true);
        return;
      }
      const msg = formatUserFacingAIError(err, { context: 'connection' }).message;
      setFormError(msg);
      updateConnectionStatus({
        provider,
        configured: false,
        connected: false,
        status: 'error',
        message: msg,
      });
    } finally {
      testInFlightRef.current = false;
      setTesting(false);
    }
  };

  const handleTestConnection = async () => {
    if (testInFlightRef.current) return;
    const provider = selectedProvider;
    if (!provider) {
      setFormError('Choose an AI provider above before testing the connection.');
      updateConnectionStatus(null);
      return;
    }
    if (provider === 'gemini') {
      const decision = evaluateGeminiAvailability({
        ageBand: account?.ageBand ?? null,
        regionState,
        requireConfirmation: false,
        requireDisclosure: false,
      });
      if (!decision.allowed) {
        setGeminiRejection(decision);
        setFormError(decision.message);
        return;
      }
    }
    setGeminiRejection(null);
    setFormError(null);
    setDisclosureRequired(false);

    let eligibilityConfirmedNow = false;
    if (provider === 'gemini' && !geminiEligibility.allowed) {
      if (geminiTermsReviewedConfirmed) {
        setSavingGeminiDeclaration(true);
        try {
          await saveGeminiDeclarationRecord();
          eligibilityConfirmedNow = true;
        } catch (err) {
          setFormError(formatUserFacingAIError(err, { context: 'connection' }).message);
          return;
        } finally {
          setSavingGeminiDeclaration(false);
        }
      } else {
        const missingConf = getGeminiRejectionPresentation('CONFIRMATION_MISSING');
        setGeminiRejection({
          allowed: false,
          loading: false,
          code: 'CONFIRMATION_MISSING',
          message: missingConf.message,
          action: missingConf.action,
          actionLabel: missingConf.actionLabel,
        });
        setFormError(missingConf.message);
        updateConnectionStatus(null);
        focusGeminiEligibilitySection();
        return;
      }
    } else if (!activeEligibility.allowed) {
      setFormError(activeEligibility.message);
      updateConnectionStatus({
        provider,
        configured: false,
        connected: false,
        status: 'error',
        message: activeEligibility.message,
      });
      return;
    }

    if (provider === 'gemini') {
      if (geminiKeyInput.length > 0) {
        const validation = validateGeminiApiKeyFormat(geminiKeyInput);
        if (!validation.valid) {
          setFormError(validation.error);
          updateConnectionStatus(null);
          return;
        }
      } else if (!config?.gemini.hasUserKey && !config?.gemini.hasServerDefaultKey) {
        setFormError('Paste your Gemini API key in Step 2 before testing the connection.');
        updateConnectionStatus(null);
        return;
      }
    } else {
      if (!customBaseUrl.trim()) {
        setFormError('Enter an HTTPS Base URL first.');
        return;
      }
      if (!selectedCustomModel.trim()) {
        setFormError('Fetch and choose a model (or enter a model ID) before testing.');
        return;
      }
    }

    if (!hasValidDisclosureConsent(data?.preferences.aiDisclosures, activeDisclosureIdentity, 'coach_conversation')) {
      setPendingDisclosureAction('test_connection');
      setDisclosureDialogOpen(true);
      return;
    }

    await executeTestConnection({ eligibilityConfirmedNow });
  };

  const handleConfirmDisclosure = async () => {
    setDisclosureDialogOpen(false);
    setDisclosureRequired(false);
    setFormError(null);
    await updatePreferences({
      aiDisclosures: recordDisclosureConsent(
        data?.preferences.aiDisclosures,
        activeDisclosureIdentity,
        'coach_conversation',
      ),
    });
    const nextAction = pendingDisclosureAction;
    setPendingDisclosureAction(null);
    if (nextAction === 'test_connection') {
      await executeTestConnection();
    } else if (nextAction === 'fetch_models') {
      await executeFetchCustomModels();
    }
  };

  const geminiKeyStored = Boolean(config?.gemini.hasUserKey);
  const geminiEnvReady = Boolean(config?.gemini.hasServerDefaultKey);
  const customKeyStored = Boolean(config?.custom.hasApiKey);

  const typedKeyValidation =
    geminiKeyInput.length > 0 ? validateGeminiApiKeyFormat(geminiKeyInput) : null;
  const geminiFormatError =
    typedKeyValidation && !typedKeyValidation.valid ? typedKeyValidation.error : null;
  const hasValidTypedGeminiKey = Boolean(typedKeyValidation?.valid);
  const hasGeminiKeyReady = hasValidTypedGeminiKey || geminiKeyStored || geminiEnvReady;
  const isConnected = Boolean(connectionStatus?.connected);

  const step1Done = openedStudio || hasGeminiKeyReady || isConnected;
  const step2Done = hasGeminiKeyReady || isConnected;
  const step3Done = isConnected;

  // No provider is pre-selected in either mode: Settings and Onboarding both
  // show an explicit choose prompt until a provider with a configured key
  // is picked (or a saved configured provider is restored above).
  const displayProvider: AIProviderType | null = selectedProvider;

  return (
    <div className="space-y-2">
      {/* Settings Mode: Provider Selector */}
      {mode === 'settings' && (
        <div role="radiogroup" aria-label="AI Provider" className="grid sm:grid-cols-2 gap-2">
          {!isMinorCloudAccount && (
          <button
            type="button"
            role="radio"
            aria-checked={selectedProvider === 'gemini'}
            disabled={geminiSelectDecision.code === 'REGION_BLOCKED'}
            onClick={() => void handleSelectProvider('gemini')}
            className={`text-left p-2 chamfer-sm border transition-colors ${geminiSelectDecision.code === 'REGION_BLOCKED' ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${
              selectedProvider === 'gemini'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                Google Gemini
              </span>
              {selectedProvider === 'gemini' && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />}
            </div>
            <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5 leading-snug">
              Advanced (18+) · required under Google’s terms.
              {geminiSelectDecision.loading
                ? ' Checking regional availability…'
                : geminiSelectDecision.message
                  ? ` ${geminiSelectDecision.message}`
                  : ''}
            </p>
          </button>
          )}

          <button
            type="button"
            role="radio"
            aria-checked={selectedProvider === 'custom'}
            onClick={() => void handleSelectProvider('custom')}
            className={`text-left p-2 chamfer-sm border transition-colors cursor-pointer ${
              selectedProvider === 'custom'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                Custom Provider
              </span>
              {selectedProvider === 'custom' && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />}
            </div>
            <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5 leading-snug">
              Any OpenAI-compatible HTTPS endpoint once you confirm you meet its terms.
            </p>
          </button>
        </div>
      )}

      {mode === 'settings' && selectedProvider === 'gemini' && (
        <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Gemini setup steps">
          {(
            [
              [1, '1 · Get Key', step1Done],
              [2, '2 · Paste Key', step2Done],
              [3, '3 · Test', step3Done],
            ] as const
          ).map(([step, label, done]) => (
            <button
              key={step}
              type="button"
              role="tab"
              aria-selected={settingsStep === step}
              onClick={() => setSettingsStep(step)}
              className={`min-h-[28px] px-2 py-1 chamfer-xs border font-mono text-[10px] uppercase tracking-[0.06em] transition-colors cursor-pointer ${
                settingsStep === step
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold'
                  : done
                    ? 'border-[var(--signal-emerald)]/40 text-[var(--ink-secondary)]'
                    : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {loadingConfig ? (
        <p className="text-xs font-mono text-[var(--ink-muted)] py-2">Loading provider configuration...</p>
      ) : displayProvider === 'gemini' ? (
        <div className="space-y-2" data-testid="gemini-setup-stepper">
          {/* Gemini has its own independent eligibility requirements. No global age/region declaration is used. */}
          <div
            id="gemini-eligibility"
            ref={geminiEligibilitySectionRef}
            tabIndex={-1}
            data-testid="gemini-provider-eligibility"
            className="px-2.5 py-2 chamfer-sm border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs space-y-1.5 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {geminiEligibility.allowed ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--state-success)] shrink-0" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5 text-[var(--state-warning)] shrink-0" />
                )}
                <p className="font-semibold text-[var(--ink-primary)] truncate">
                  Google Gemini API — Independent Eligibility
                </p>
                {savedGeminiDeclaration && (
                  <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    · 18+ Confirmed ({new Date(savedGeminiDeclaration.declaredAtIso).toLocaleDateString()})
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {mode === 'settings' && (
                  <button
                    type="button"
                    onClick={() => setShowEligibilityDetails((prev) => !prev)}
                    aria-expanded={showEligibilityDetails}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    {showEligibilityDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    {showEligibilityDetails ? 'Hide details' : 'Details'}
                  </button>
                )}
                {savedGeminiDeclaration && (
                  <button
                    type="button"
                    disabled={savingGeminiDeclaration}
                    onClick={() => void handleClearGeminiDeclaration()}
                    className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:underline cursor-pointer"
                  >
                    Clear Declaration
                  </button>
                )}
                <a
                  href={geminiTermsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  Terms
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => handleSelectProvider('custom')}
                  className="text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline cursor-pointer"
                >
                  Use Custom Provider
                </button>
              </div>
            </div>

            {(mode !== 'settings' || showEligibilityDetails) && (
              <div className="space-y-1 pl-5.5 text-[11px] leading-snug text-[var(--ink-secondary)]">
                <p>
                  Google’s Gemini API Additional Terms require API users to be 18 or older and restrict some regions.
                  Vossan enforces this rule only for Gemini connections; it does not apply Gemini’s 18+ rule to Vossan
                  itself or to other providers.
                </p>
                <p>{geminiEligibility.message}</p>
                <p data-testid="gemini-free-tier-warning">
                  <strong>Google Gemini Free-Tier Warning:</strong> Outside the EEA, UK, and Switzerland, Google may use
                  unpaid/free-tier prompts and responses to improve its products, and human reviewers may read them. Do
                  not submit sensitive, confidential, or personal information to unpaid Gemini services.
                </p>
              </div>
            )}

            {!savedGeminiDeclaration && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 pl-5.5">
                <label className="flex items-start gap-2 text-[11.5px] text-[var(--ink-secondary)] cursor-pointer">
                  <input
                    ref={geminiEligibilityCheckboxRef}
                    type="checkbox"
                    data-testid="gemini-provider-terms-checkbox"
                    checked={geminiTermsReviewedConfirmed}
                    onChange={(e) => {
                      setGeminiTermsReviewedConfirmed(e.target.checked);
                      if (e.target.checked) setFormError(null);
                    }}
                    className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)] shrink-0"
                  />
                  <span>
                    I confirm I am 18 or older, I have reviewed Google’s Gemini API Additional Terms, and I am not
                    located in a region where Google restricts the Gemini API.
                  </span>
                </label>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="save-gemini-provider-declaration"
                  disabled={!geminiTermsReviewedConfirmed || savingGeminiDeclaration}
                  onClick={() => void handleSaveGeminiDeclaration()}
                  className="shrink-0"
                >
                  {savingGeminiDeclaration ? 'Saving...' : 'Save Gemini Eligibility'}
                </Button>
              </div>
            )}
          </div>

          {/* STEP 1: GET GEMINI API KEY */}
          {(mode !== 'settings' || settingsStep === 1) && (
          <div
            className={`p-2.5 chamfer-sm border transition-colors space-y-2 ${
              step1Done
                ? 'border-[var(--signal-emerald)]/40 bg-[var(--surface-canvas)]'
                : 'border-[var(--accent-primary)]/50 bg-[var(--surface-canvas)]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <StepBadge step={1} done={step1Done} active={!step1Done} />
                <div className="space-y-0.5 min-w-0">
                  <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                    Get Your Free Gemini API Key
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                    Takes ~30 seconds in Google AI Studio — follow the 4 steps below, then paste your key in Step 2.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={GOOGLE_AI_STUDIO_API_KEY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    playInterfaceSound('toggle');
                    setOpenedStudio(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[32px] px-3 py-1.5 chamfer-xs bg-[var(--accent-primary)] text-[var(--accent-ink)] text-xs font-semibold hover:opacity-95 transition-opacity whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Get Gemini API Key
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                {mode === 'settings' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setSettingsStep(2)}
                  >
                    Next: Paste Key
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>

            {/* Step-by-Step Visual Guide (Always visible on Step 1 in settings; collapsible in stacked onboarding) */}
            {mode === 'settings' ? (
              <AIStudioCopyGuide compact />
            ) : (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setShowCopyGuide((v) => !v)}
                  aria-expanded={showCopyGuide}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  {showCopyGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {showCopyGuide ? 'Hide step-by-step key guide' : 'Show step-by-step guide & where to click in Google AI Studio'}
                </button>
                {showCopyGuide && <AIStudioCopyGuide />}
              </div>
            )}
          </div>
          )}

          {/* STEP 2: PASTE API KEY */}
          {(mode !== 'settings' || settingsStep === 2) && (
          <div
            className={`p-2.5 chamfer-sm border transition-colors space-y-2 ${
              step2Done && isConnected
                ? 'border-[var(--signal-emerald)]/40 bg-[var(--surface-canvas)]'
                : step1Done && !step2Done
                  ? 'border-[var(--accent-primary)]/50 bg-[var(--surface-canvas)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <StepBadge step={2} done={step2Done} active={step1Done && !step2Done} />
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="gemini-api-key-input" className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                    Paste API Key
                  </label>
                  {geminiKeyStored ? (
                    <span className="font-mono text-[11px] text-[var(--state-success)]">
                      Key saved locally on this device
                    </span>
                  ) : geminiEnvReady ? (
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      Ready to test (or paste yours)
                    </span>
                  ) : hasValidTypedGeminiKey ? (
                    <span
                      className={`font-mono text-[11px] ${
                        geminiEligibility.allowed || geminiTermsReviewedConfirmed
                          ? 'text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                          : 'text-[var(--state-warning)]'
                      }`}
                    >
                      {geminiEligibility.allowed || geminiTermsReviewedConfirmed
                        ? 'Ready to test'
                        : 'Confirm 18+ eligibility above'}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="gemini-api-key-input"
                      type={showGeminiKey ? 'text' : 'password'}
                      value={geminiKeyInput}
                      onChange={(e) => {
                        testRequestSeqRef.current += 1;
                        setGeminiKeyInput(e.target.value);
                        setFormError(null);
                        if (connectionStatus) {
                          updateConnectionStatus(null);
                        }
                      }}
                      placeholder={
                        geminiKeyStored
                          ? 'Saved locally on this device (paste a new key to replace)'
                          : 'Paste your Gemini API key'
                      }
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={geminiFormatError ? true : undefined}
                      className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] pl-3.5 pr-10 py-2.5 text-sm font-mono text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[42px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGeminiKey((v) => !v)}
                      aria-label={showGeminiKey ? 'Hide API key' : 'Show API key'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {geminiKeyStored && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleClearKey('gemini')}
                      aria-label="Clear saved Gemini API key"
                    >
                      <Trash2 className="w-4 h-4" />
                      Clear
                    </Button>
                  )}
                  {mode === 'settings' && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setSettingsStep(3);
                        void handleTestConnection();
                      }}
                      disabled={testing || savingGeminiDeclaration || (!hasValidTypedGeminiKey && !geminiKeyStored && !geminiEnvReady)}
                      className="shrink-0"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      Save &amp; Test
                    </Button>
                  )}
                </div>

                {geminiFormatError ? (
                  <p role="alert" data-testid="gemini-key-format-error" className="text-[11px] text-[var(--state-warning)]">
                    {geminiFormatError}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                      Format: <code className="font-mono text-[var(--ink-primary)]">AIza…</code> (~39 chars, no spaces) · stored only in this browser.
                    </span>
                    {mode === 'settings' && (
                      <button
                        type="button"
                        onClick={() => setSettingsStep(1)}
                        className="text-[11px] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                      >
                        ← Need a key? View guide
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
          )}

          {/* STEP 3: TEST CONNECTION */}
          {(mode !== 'settings' || settingsStep === 3) && (
          <div
            className={`p-2.5 chamfer-sm border transition-colors space-y-2 ${
              isConnected
                ? 'border-[var(--signal-emerald)]/50 bg-[var(--signal-emerald)]/6'
                : step2Done
                  ? 'border-[var(--accent-primary)]/50 bg-[var(--surface-canvas)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <StepBadge step={3} done={step3Done} active={step2Done && !step3Done} />
                <div className="space-y-0.5 min-w-0">
                  <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                    Test Connection
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {testing
                      ? 'Checking your key with Google Gemini...'
                      : isConnected
                        ? `Verified and ready${connectionStatus?.latencyMs ? ` (${connectionStatus.latencyMs} ms)` : ''}.`
                        : !geminiEligibility.allowed
                          ? geminiTermsReviewedConfirmed
                            ? 'Click Test Connection to save your 18+ confirmation and verify your key with Google Gemini.'
                            : 'Confirm the 18+ Gemini eligibility check above, then test your key.'
                          : 'Verify your key works before starting calibration.'}
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant={isConnected ? 'secondary' : 'primary'}
                onClick={handleTestConnection}
                disabled={testing || savingGeminiDeclaration}
                className="shrink-0"
              >
                {testing ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : isConnected ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)]" />
                ) : (
                  <Radio className="w-4 h-4" />
                )}
                {testing ? 'Testing...' : isConnected ? 'Re-test Connection' : 'Test Connection'}
              </Button>
            </div>

            {!geminiEligibility.allowed && (
              <div
                role="status"
                aria-live="polite"
                data-testid="gemini-eligibility-inline-notice"
                className="ml-0 sm:ml-10 p-3 chamfer-xs border border-[var(--state-warning)]/50 bg-[var(--state-warning)]/10 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-[var(--state-warning)] shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-[var(--ink-primary)]">
                      Gemini Eligibility Required
                    </p>
                    <p className="text-[var(--ink-secondary)] leading-relaxed">
                      {geminiTermsReviewedConfirmed
                        ? 'Your 18+ confirmation is checked above. Click Save Gemini Eligibility or Test Connection to save it and verify your key.'
                        : 'Gemini is unavailable because the required 18+ eligibility confirmation has not been completed. No API request will be sent until you confirm.'}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="review-gemini-eligibility-btn"
                  onClick={focusGeminiEligibilitySection}
                  className="shrink-0"
                >
                  Review Eligibility Requirements
                </Button>
              </div>
            )}

            {disclosureRequired && (
              <div
                role="alert"
                data-testid="ai-disclosure-required"
                className="ml-0 sm:ml-10 p-3 chamfer-xs border border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-xs text-[var(--ink-primary)]"
              >
                <p className="font-semibold">AI data-sharing disclosure required</p>
                <p className="text-[var(--ink-secondary)] leading-relaxed mt-1">
                  No request was sent. Review the disclosure dialog, choose Continue to accept or Cancel to decline, then retry this action manually.
                </p>
              </div>
            )}

            {/* Inline Status Feedback */}
            {(formError || connectionStatus) && (
              <div
                role="status"
                aria-live="polite"
                data-testid="ai-connection-status"
                className={`ml-0 sm:ml-10 p-3 chamfer-xs border text-xs flex items-start gap-2.5 ${
                  formError || (connectionStatus && !connectionStatus.connected)
                    ? 'border-[var(--state-danger)]/50 bg-[var(--state-danger)]/8 text-[var(--ink-primary)]'
                    : 'border-[var(--state-success)]/50 bg-[var(--state-success)]/10 text-[var(--ink-primary)]'
                }`}
              >
                {formError || (connectionStatus && !connectionStatus.connected) ? (
                  <AlertCircle className="w-4 h-4 text-[var(--state-danger)] shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[var(--state-success)] shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="font-semibold">
                    {formError
                      ? /18\+|eligibility/i.test(formError)
                        ? 'Gemini Eligibility Required'
                        : 'Connection Check Needed'
                      : connectionStatus?.connected
                        ? `Gemini Connected${connectionStatus.latencyMs ? ` · ${connectionStatus.latencyMs} ms` : ''}`
                        : 'Connection Failed'}
                  </p>
                  <p className="text-[var(--ink-secondary)] leading-relaxed">
                    {formError ?? connectionStatus?.message}
                  </p>
                  {(formError || (connectionStatus && !connectionStatus.connected)) && (
                    <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                      Tip: {getActionableConnectionHint(formError ?? connectionStatus?.message ?? '', selectedProvider ?? 'custom')}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
          )}

          {/* STEP 4: CONTINUE TO PERSONAL CALIBRATION (Onboarding Mode Only) */}
          {mode === 'onboarding' && onContinue && (
            <div
              className={`p-4 chamfer-sm border transition-colors ${
                isConnected
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] opacity-85'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <StepBadge step={4} done={false} active={isConnected} />
                  <div className="space-y-0.5 min-w-0">
                    <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                      Continue to Personal Calibration
                    </h2>
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      {isConnected
                        ? 'API setup is complete. Next, your AI Coach will learn your goals, schedule, and habits.'
                        : 'Complete Step 3 to unlock your adaptive Personal Calibration interview.'}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={onContinue}
                  disabled={!isConnected}
                  className="shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                  Continue to Calibration
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : displayProvider === 'custom' ? (
        /* Custom OpenAI-Compatible Provider Path */
        <div className="space-y-4 p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          <Input
            id="custom-base-url-input"
            label="Base URL (HTTPS)"
            value={customBaseUrl}
            onChange={(e) => {
              setCustomBaseUrl(e.target.value);
              if (connectionStatus?.connected) updateConnectionStatus(null);
            }}
            placeholder="https://api.provider.example/v1"
            autoComplete="off"
            spellCheck={false}
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="custom-api-key-input" className="text-xs font-medium text-[var(--ink-secondary)]">
                API Key
              </label>
              {customKeyStored && (
                <span className="font-mono text-[11px] text-[var(--state-success)]">Key saved locally</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  id="custom-api-key-input"
                  type={showCustomKey ? 'text' : 'password'}
                  value={customKeyInput}
                  onChange={(e) => {
                    setCustomKeyInput(e.target.value);
                    if (connectionStatus?.connected) updateConnectionStatus(null);
                  }}
                  placeholder={
                    customKeyStored
                      ? 'Enter a new key to replace your locally saved key'
                      : 'Paste your provider API key'
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] pl-3.5 pr-10 py-2.5 text-sm font-mono text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[42px]"
                />
                <button
                  type="button"
                  onClick={() => setShowCustomKey((v) => !v)}
                  aria-label={showCustomKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  {showCustomKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {customKeyStored && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleClearKey('custom')}
                  aria-label="Clear saved custom API key"
                >
                  <Trash2 className="w-4 h-4" />
                  Clear
                </Button>
              )}
            </div>
          </div>

          {/* Independent Custom Provider Terms & Eligibility Declaration */}
          <div
            data-testid="custom-provider-eligibility-form"
            className="p-3.5 chamfer-sm border border-[var(--border-strong)] bg-[var(--surface-elevated)] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <p className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                  Custom Provider Terms &amp; Eligibility
                </p>
              </div>
              <span
                data-testid="custom-provider-eligibility-status"
                data-status={customEligibility.status}
                className={`font-mono text-[10px] uppercase tracking-[0.08em] px-2 py-0.5 chamfer-xs border ${
                  customEligibility.allowed
                    ? 'border-[var(--state-success)]/45 bg-[var(--state-success)]/10 text-[var(--ink-primary)]'
                    : 'border-[var(--state-warning)]/45 bg-[var(--state-warning)]/10 text-[var(--ink-primary)]'
                }`}
              >
                {customEligibility.allowed
                  ? 'Declared · Unverified by Vossan'
                  : customEligibility.primaryErrorCode ?? 'Declaration Required'}
              </span>
            </div>

            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              You can connect any custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms. HTTPS-only transport, SSRF protection, and third-party transmission disclosure always apply.
            </p>

            <div className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="custom-provider-terms-url"
                    className="block text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    Provider official terms URL (optional)
                  </label>
                  <input
                    id="custom-provider-terms-url"
                    type="url"
                    value={customTermsUrl}
                    onChange={(e) => setCustomTermsUrl(e.target.value)}
                    placeholder="https://provider.example/terms"
                    className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[38px]"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="custom-provider-terms-checkbox"
                    checked={customTermsReviewedConfirmed}
                    onChange={(e) => setCustomTermsReviewedConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)] shrink-0"
                  />
                  <span>{CUSTOM_PROVIDER_CONFIRMATION_CHECKBOX_TEXT}</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={savingCustomDeclaration || !customProviderHost || !customTermsReviewedConfirmed}
                    onClick={handleSaveCustomDeclaration}
                    data-testid="save-custom-provider-declaration"
                  >
                    {savingCustomDeclaration ? 'Saving...' : 'Save Provider Confirmation'}
                  </Button>
                  {savedCustomDeclaration && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={savingCustomDeclaration}
                      onClick={handleClearCustomDeclaration}
                    >
                      Clear Declaration
                    </Button>
                  )}
                </div>

                {!customEligibility.allowed && (
                  <p className="text-[11px] text-[var(--state-warning)] leading-relaxed">
                    {customEligibility.message}
                  </p>
                )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={handleFetchCustomModels}
              disabled={fetchingModels || !customEligibility.allowed}
            >
              <RefreshCw className={`w-4 h-4 ${fetchingModels ? 'animate-spin' : ''}`} />
              {fetchingModels ? 'Fetching Models...' : 'Fetch Models'}
            </Button>
            {discoveryMessage && <span className="text-xs text-[var(--ink-secondary)]">{discoveryMessage}</span>}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="custom-model-select" className="text-xs font-medium text-[var(--ink-secondary)]">
                Model
              </label>
              {customModels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setManualModelEntry((v) => !v)}
                  className="text-xs text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  {manualModelEntry ? 'Select from fetched list' : 'Enter model ID manually'}
                </button>
              )}
            </div>

            {customModels.length > 0 && !manualModelEntry ? (
              <select
                id="custom-model-select"
                value={selectedCustomModel}
                onChange={(e) => handleSelectCustomModel(e.target.value)}
                className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[42px]"
              >
                <option value="">Select a discovered model...</option>
                {customModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.supportsVision ? ' (Vision)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="custom-model-select"
                type="text"
                value={selectedCustomModel}
                onChange={(e) => setSelectedCustomModel(e.target.value)}
                onBlur={() => {
                  if (selectedCustomModel.trim()) {
                    handleSelectCustomModel(selectedCustomModel.trim());
                  }
                }}
                placeholder="Fetch models above or type a model ID (e.g., gpt-4o-mini)"
                className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm font-mono text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[42px]"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button
              type="button"
              variant={isConnected ? 'secondary' : 'primary'}
              onClick={handleTestConnection}
              disabled={testing || fetchingModels || !customEligibility.allowed}
            >
              {testing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Radio className="w-4 h-4" />}
              {testing ? 'Testing Connection...' : 'Test Connection'}
            </Button>

            {mode === 'onboarding' && onContinue && (
              <Button type="button" onClick={onContinue} disabled={!isConnected}>
                Continue to Calibration
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
          </div>

          {disclosureRequired && (
            <div
              role="alert"
              data-testid="ai-disclosure-required"
              className="p-3 chamfer-xs border border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-xs text-[var(--ink-primary)]"
            >
              <p className="font-semibold">AI data-sharing disclosure required</p>
              <p className="text-[var(--ink-secondary)] leading-relaxed mt-1">
                No request was sent. Review the disclosure dialog, choose Continue to accept or Cancel to decline, then retry this action manually.
              </p>
            </div>
          )}

          {(formError || connectionStatus) && (
            <div
              role="status"
              aria-live="polite"
              data-testid="ai-connection-status"
              className={`p-3 chamfer-xs border text-xs flex items-start gap-2.5 ${
                formError || (connectionStatus && !connectionStatus.connected)
                  ? 'border-[var(--state-danger)]/50 bg-[var(--state-danger)]/8 text-[var(--ink-primary)]'
                  : 'border-[var(--state-success)]/50 bg-[var(--state-success)]/8 text-[var(--ink-primary)]'
              }`}
            >
              {formError || (connectionStatus && !connectionStatus.connected) ? (
                <AlertCircle className="w-4 h-4 text-[var(--state-danger)] shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[var(--state-success)] shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {formError
                    ? 'Configuration Error'
                    : connectionStatus?.connected
                      ? `Connected${connectionStatus.latencyMs ? ` · ${connectionStatus.latencyMs} ms` : ''}`
                      : 'Not Connected'}
                </p>
                <p className="text-[var(--ink-secondary)] leading-relaxed">
                  {formError ?? connectionStatus?.message}
                </p>
                {geminiRejection?.action === 'retry_region' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    data-testid="gemini-status-retry-button"
                    onClick={() => void checkRegionStatus()}
                    className="mt-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {geminiRejection.actionLabel ?? 'Retry'}
                  </Button>
                )}
                {geminiRejection?.action === 'open_confirmation' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    data-testid="gemini-open-confirmation-button"
                    onClick={focusGeminiEligibilitySection}
                    className="mt-1.5"
                  >
                    {geminiRejection.actionLabel ?? 'Open 18+ confirmation'}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2 py-2">
          <p data-testid="ai-provider-choose-prompt" className="text-xs text-[var(--ink-secondary)]">
            {isMinorCloudAccount
              ? 'Google Gemini is for users 18 and older. You can connect any custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms, or use all non-AI features locally without AI.'
              : geminiSelectDecision.loading
                ? 'Checking regional availability… You can also connect a custom OpenAI-compatible HTTPS provider anytime.'
                : geminiSelectDecision.message
                  ? `${geminiSelectDecision.message} You can connect any custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms, or use all non-AI features locally without AI.`
                  : 'Choose a provider above to set up AI. No provider is selected until you pick one.'}
          </p>
          {(geminiRejection?.action === 'retry_region' || geminiSelectDecision.action === 'retry_region') && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="gemini-region-retry-button"
              onClick={() => void checkRegionStatus()}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry region check
            </Button>
          )}
        </div>
      )}

      {/* Scripted Custom Provider Guide trigger + non-advice notice */}
      <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p
          data-testid="ai-non-advice-notice"
          className="text-[11px] text-[var(--ink-muted)] leading-relaxed"
        >
          {AI_NON_ADVICE_NOTICE}
        </p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="open-provider-guide-button"
          onClick={() => {
            setGuideOpen(true);
            setGuideSeen(true);
          }}
          className="shrink-0 self-start sm:self-center"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {guideSeen ? 'Replay guide' : 'New to this? Take the 2-minute guide'}
        </Button>
      </div>

      {/* Secondary Provider Selection Path in Onboarding Mode */}
      {mode === 'onboarding' && (
        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--ink-muted)]">
            {isMinorCloudAccount
              ? 'Google Gemini requires 18+ and is hidden for teen accounts. You can connect a custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms.'
              : showCustomPath
                ? 'Using an OpenAI-compatible custom endpoint.'
                : 'Have an OpenAI-compatible endpoint instead of Gemini?'}
          </p>
          {(!showCustomPath || (!isMinorCloudAccount && regionGeminiAllowed)) && (
            <button
              type="button"
              onClick={() => handleSelectProvider(showCustomPath ? 'gemini' : 'custom')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer whitespace-nowrap"
            >
              <Sliders className="w-3.5 h-3.5" />
              {showCustomPath ? 'Switch to Google Gemini' : 'Use Custom Provider'}
            </button>
          )}
        </div>
      )}

      {guideOpen && (
        <Suspense fallback={null}>
          <CustomProviderGuideModal
            open={guideOpen}
            onClose={() => setGuideOpen(false)}
            onReadyToConnect={(prefillBaseUrl) => {
              if (
                prefillBaseUrl &&
                (prefillBaseUrl === 'native:gemini' ||
                  prefillBaseUrl.includes('generativelanguage.googleapis.com')) &&
                !isMinorCloudAccount
              ) {
                setSelectedProvider('gemini');
                setShowCustomPath(false);
                setFormError(null);
                return;
              }
              setSelectedProvider('custom');
              setShowCustomPath(true);
              setFormError(null);
              if (prefillBaseUrl) {
                setCustomBaseUrl(prefillBaseUrl);
                setCustomKeyInput('');
                setCustomTermsReviewedConfirmed(false);
              }
            }}
          />
        </Suspense>
      )}

      <ThirdPartyAIDisclosureDialog
        open={disclosureDialogOpen}
        provider={activeDisclosureIdentity}
        purpose="coach_conversation"
        onCancel={() => {
          setDisclosureDialogOpen(false);
          setPendingDisclosureAction(null);
          setDisclosureRequired(true);
        }}
        onConfirm={() => void handleConfirmDisclosure()}
      />
    </div>
  );
};
