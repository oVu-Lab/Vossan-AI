import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GOOGLE_AI_STUDIO_API_KEY_URL } from '../../config/aiGovernanceConfig';
import { APP_CONFIG } from '../../config/appConfig';
import type {
  AIConfigSnapshot,
  AIHealthStatus,
  AIProviderType,
  CustomDiscoveredModel,
} from '../../domain/aiContracts';
import type { CoachingTone } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { Button, Input, PageHeader, SectionHeader } from '../design-system/primitives';
import { AmbientCommandBackdrop, ChamferPanel, SegmentedGauge } from '../design-system/hud';
import { playInterfaceSound } from '../design-system/sound';
import { MeridianMark } from '../layout/AppShell';

const FOCUS_OPTIONS = [
  'Deep Focus',
  'Daily Consistency',
  'Clear Communication',
  'Sustainable Movement',
  'Calm Reflection',
  'Career & Skills',
  'Creative Craft',
];

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome Page                                                     */
/* -------------------------------------------------------------------------- */
export const WelcomePage: React.FC = () => {
  const { data, updateProfile } = useApp();
  const navigate = useNavigate();

  const handleSkipToDashboard = async () => {
    await updateProfile({ onboardingCompleted: true });
    navigate('/');
  };

  return (
    <div className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col overflow-x-clip">
      <AmbientCommandBackdrop />

      <header className="relative z-10 h-16 px-6 lg:px-12 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]/90 backdrop-blur-md">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <MeridianMark className="w-7 h-7" />
          <span className="font-display text-base font-bold tracking-[0.14em] uppercase">{APP_CONFIG.name}</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/about"
            className="text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
          >
            About
          </Link>
          <Button size="sm" onClick={() => navigate('/onboarding')}>
            Begin Setup
          </Button>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-6xl mx-auto w-full px-6 py-12 lg:py-16 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-[var(--accent-primary)] inline-block shrink-0" aria-hidden="true" />
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              Free · Local-First · Personal Operating System
            </p>
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-[1.12] text-[var(--ink-primary)]">
            Build steady days with clarity, not pressure.
          </h1>
          <p className="text-base leading-relaxed text-[var(--ink-secondary)] max-w-xl">
            {APP_CONFIG.name} brings together AI personal coaching, date-aware habit tracking, structured daily planning,
            goals, sustainable movement, focus tools, and honest analytics — stored privately on your device.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button size="lg" onClick={() => navigate('/onboarding')}>
              Personalize Workspace
              <ArrowRight className="w-4 h-4" />
            </Button>
            <Button variant="secondary" size="lg" onClick={handleSkipToDashboard}>
              {data?.profile.onboardingCompleted ? 'Return to Dashboard' : 'Enter Dashboard Directly'}
            </Button>
          </div>
          <div className="pt-6 border-t border-[var(--border-subtle)] grid sm:grid-cols-3 gap-5 text-sm">
            <div>
              <p className="font-display text-xs font-semibold tracking-wider uppercase text-[var(--ink-primary)]">
                Local-First Privacy
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed">
                IndexedDB persistence on your device with full JSON export and deletion controls.
              </p>
            </div>
            <div>
              <p className="font-display text-xs font-semibold tracking-wider uppercase text-[var(--ink-primary)]">
                Grounded AI Coach
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed">
                Practical guidance anchored in recorded facts — never inventing progress or shaming misses.
              </p>
            </div>
            <div>
              <p className="font-display text-xs font-semibold tracking-wider uppercase text-[var(--ink-primary)]">
                Adaptive PWA
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed">
                Works offline on desktop, tablet, and mobile with installable app support.
              </p>
            </div>
          </div>
        </div>

        {/* Meridian Hex-Core Alignment Schematic */}
        <div className="lg:col-span-5">
          <ChamferPanel chamfer="lg" brackets accentTop className="p-6 sm:p-8">
            <svg viewBox="0 0 320 320" className="w-full h-auto" aria-label="Meridian daily alignment schematic">
              <defs>
                <linearGradient id="meridianCoreArc" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--accent-primary)" />
                  <stop offset="55%" stopColor="var(--signal-emerald)" />
                  <stop offset="100%" stopColor="var(--highlight-primary)" />
                </linearGradient>
              </defs>

              {/* Outer technical hexagon frame */}
              <polygon
                points="160,18 283,89 283,231 160,302 37,231 37,89"
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="1.25"
              />

              {/* Rotating dashed reticle ring */}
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

              {/* Inner calibration track */}
              <circle cx="160" cy="160" r="88" fill="none" stroke="var(--surface-subtle)" strokeWidth="10" />
              <path
                d="M84 204 A88 88 0 1 1 236 204"
                fill="none"
                stroke="url(#meridianCoreArc)"
                strokeWidth="10"
                strokeLinecap="butt"
              />

              {/* Cardinal technical ticks */}
              <line x1="160" y1="26" x2="160" y2="42" stroke="var(--accent-primary)" strokeWidth="2" />
              <line x1="160" y1="278" x2="160" y2="294" stroke="var(--border-strong)" strokeWidth="1.5" />
              <line x1="44" y1="160" x2="58" y2="160" stroke="var(--border-strong)" strokeWidth="1.5" />
              <line x1="262" y1="160" x2="276" y2="160" stroke="var(--border-strong)" strokeWidth="1.5" />

              {/* Center core diamond node */}
              <polygon points="160,64 167,72 160,80 153,72" fill="var(--accent-primary)" />

              {/* Horizon divider */}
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
                STEADY ARC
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
                HABITS · PLAN · FOCUS · REVIEW
              </text>
              <text
                x="80"
                y="246"
                textAnchor="start"
                fill="var(--ink-muted)"
                fontSize="10.5"
                fontFamily="var(--font-mono)"
              >
                MORNING CLARITY
              </text>
              <text
                x="240"
                y="246"
                textAnchor="end"
                fill="var(--ink-muted)"
                fontSize="10.5"
                fontFamily="var(--font-mono)"
              >
                EVENING REVIEW
              </text>
            </svg>
          </ChamferPanel>
        </div>
      </main>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 2: Onboarding Page                                                  */
/* -------------------------------------------------------------------------- */
export const OnboardingPage: React.FC = () => {
  const { data, updateProfile, updatePreferences, loadSampleData } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState(data?.profile.displayName === 'Explorer' ? '' : data?.profile.displayName ?? '');
  const [focusAreas, setFocusAreas] = useState<string[]>(data?.profile.focusAreas ?? ['Deep Focus', 'Daily Consistency']);
  const [tone, setTone] = useState<CoachingTone>(data?.preferences.coachingTone ?? 'direct');
  const [includeStarterKit, setIncludeStarterKit] = useState(true);
  const [saving, setSaving] = useState(false);

  const toggleFocus = (area: string) => {
    playInterfaceSound('toggle');
    setFocusAreas((prev) => (prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]));
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await updateProfile({
        displayName: name.trim() || 'Explorer',
        focusAreas: focusAreas.length > 0 ? focusAreas : ['Daily Consistency'],
        onboardingCompleted: true,
      });
      await updatePreferences({ coachingTone: tone });
      if (includeStarterKit && (data?.habits.length ?? 0) === 0) {
        await loadSampleData();
      }
      playInterfaceSound('complete');
      navigate('/');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex items-center justify-center p-6 overflow-x-clip">
      <AmbientCommandBackdrop />

      <ChamferPanel chamfer="lg" brackets accentTop className="relative z-10 w-full max-w-xl p-6 sm:p-8">
        <div className="space-y-3 pb-5 border-b border-[var(--border-subtle)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <MeridianMark className="w-6 h-6" />
              <span className="font-display text-sm font-bold tracking-[0.12em] uppercase">
                {APP_CONFIG.name} Calibration
              </span>
            </div>
            <span className="text-xs font-mono tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              Step {step} / 3
            </span>
          </div>
          <SegmentedGauge
            percent={Math.round((step / 3) * 100)}
            segments={3}
            height={6}
            label={`Onboarding step ${step} of 3`}
          />
        </div>

        {step === 1 && (
          <div className="py-6 space-y-5">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">How should Meridian greet you?</h1>
              <p className="text-sm text-[var(--ink-secondary)] mt-1">
                Everything stays stored locally in your browser. No account required.
              </p>
            </div>
            <Input
              label="Display name"
              placeholder="e.g., Julian"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)] mb-2.5">
                What are you focusing on right now?
              </p>
              <div className="flex flex-wrap gap-2">
                {FOCUS_OPTIONS.map((area) => {
                  const active = focusAreas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => toggleFocus(area)}
                      aria-pressed={active}
                      className={`px-3.5 py-2 text-xs font-medium chamfer-xs border transition-colors cursor-pointer min-h-[38px] ${
                        active
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] border-[var(--accent-primary)]'
                          : 'bg-[var(--surface-canvas)] text-[var(--ink-secondary)] border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {area}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-between pt-4">
              <Button variant="ghost" onClick={() => navigate('/welcome')}>
                Back
              </Button>
              <Button onClick={() => setStep(2)}>
                Next: Coaching Style
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="py-6 space-y-5">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                Choose your AI coaching voice
              </h1>
              <p className="text-sm text-[var(--ink-secondary)] mt-1">
                You can adjust this anytime in AI Setup or Settings.
              </p>
            </div>
            <div className="space-y-3">
              {(
                [
                  {
                    id: 'direct',
                    title: 'Direct & Practical',
                    desc: 'Concise observations and concrete next steps without motivational fluff.',
                  },
                  {
                    id: 'warm',
                    title: 'Warm & Encouraging',
                    desc: 'Steady, supportive perspective that emphasizes sustainable momentum.',
                  },
                  {
                    id: 'analytical',
                    title: 'Analytical & Pattern-Focused',
                    desc: 'Structured synthesis linking your habits, focus blocks, and goal milestones.',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    playInterfaceSound('toggle');
                    setTone(opt.id);
                  }}
                  className={`w-full text-left p-4 chamfer-sm border transition-colors cursor-pointer ${
                    tone === opt.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">{opt.title}</p>
                  <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">{opt.desc}</p>
                </button>
              ))}
            </div>
            <div className="flex justify-between pt-4">
              <Button variant="ghost" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button onClick={() => setStep(3)}>
                Next: Starting Workspace
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="py-6 space-y-5">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">Choose how to start</h1>
              <p className="text-sm text-[var(--ink-secondary)] mt-1">
                Start with a blank slate or load a clearly labeled starter kit of example habits, goals, and tasks to
                explore right away.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  playInterfaceSound('toggle');
                  setIncludeStarterKit(true);
                }}
                className={`p-4 text-left chamfer-sm border cursor-pointer transition-colors ${
                  includeStarterKit
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
                }`}
              >
                <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">Starter Sample Kit</p>
                <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed">
                  Adds 3 habits, 2 goals, today&apos;s plan, and sample history so analytics and heatmaps come alive
                  immediately. Clearly labeled and removable in one click.
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  playInterfaceSound('toggle');
                  setIncludeStarterKit(false);
                }}
                className={`p-4 text-left chamfer-sm border cursor-pointer transition-colors ${
                  !includeStarterKit
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
                }`}
              >
                <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">Clean Slate</p>
                <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed">
                  Begin completely empty and create your own habits, tasks, and goals from scratch.
                </p>
              </button>
            </div>
            <div className="flex justify-between pt-4">
              <Button variant="ghost" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button onClick={handleFinish} disabled={saving}>
                {saving ? 'Preparing Workspace...' : 'Enter Meridian'}
                <CheckCircle2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </ChamferPanel>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 3: AI Setup (Minimal Provider Configuration & Privacy Notice)       */
/* -------------------------------------------------------------------------- */
export const AISetupPage: React.FC = () => {
  const { services, pushToast } = useApp();

  const [config, setConfig] = useState<AIConfigSnapshot | null>(null);
  const [provider, setProvider] = useState<AIProviderType>('gemini');

  // Ephemeral input fields — never stored in IndexedDB or localStorage
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [showGeminiKey, setShowGeminiKey] = useState(false);

  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customKeyInput, setCustomKeyInput] = useState('');
  const [showCustomKey, setShowCustomKey] = useState(false);
  const [customModels, setCustomModels] = useState<CustomDiscoveredModel[]>([]);
  const [selectedCustomModel, setSelectedCustomModel] = useState('');
  const [manualModelEntry, setManualModelEntry] = useState(false);
  const [discoveryMessage, setDiscoveryMessage] = useState<string | null>(null);

  const [loadingConfig, setLoadingConfig] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<AIHealthStatus | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    services.aiService
      .getConfig()
      .then((snap) => {
        if (!active) return;
        setConfig(snap);
        setProvider(snap.provider);
        setCustomBaseUrl(snap.custom.baseUrl);
        setCustomModels(snap.custom.discoveredModels);
        setSelectedCustomModel(snap.custom.selectedModel);
      })
      .catch(() => {
        if (!active) return;
        setFormError('Unable to load AI provider settings from the local server.');
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, [services]);

  const handleSelectProvider = async (next: AIProviderType) => {
    playInterfaceSound('toggle');
    setProvider(next);
    setFormError(null);
    setConnectionStatus(null);
    try {
      const updated = await services.aiService.saveConfig({ provider: next });
      setConfig(updated);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to switch AI provider.');
    }
  };

  const handleSaveGeminiKey = async (): Promise<AIConfigSnapshot | null> => {
    setFormError(null);
    setSaving(true);
    try {
      const updated = await services.aiService.saveConfig({
        provider: 'gemini',
        geminiApiKey: geminiKeyInput.trim() || undefined,
      });
      setConfig(updated);
      if (geminiKeyInput.trim()) {
        setGeminiKeyInput('');
        setShowGeminiKey(false);
      }
      return updated;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save Gemini configuration.';
      setFormError(msg);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (target: AIProviderType) => {
    setFormError(null);
    setConnectionStatus(null);
    try {
      const updated = await services.aiService.clearUserKey(target);
      setConfig(updated);
      if (target === 'gemini') {
        setGeminiKeyInput('');
      } else {
        setCustomKeyInput('');
      }
      pushToast({
        title: target === 'gemini' ? 'Custom Gemini key removed' : 'Custom provider API key removed',
        tone: 'info',
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to remove API key.');
    }
  };

  const handleFetchCustomModels = async () => {
    setFormError(null);
    setDiscoveryMessage(null);
    const trimmedUrl = customBaseUrl.trim();
    if (!trimmedUrl) {
      setFormError('Enter an HTTPS Base URL before fetching models.');
      return;
    }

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
      const msg = err instanceof Error ? err.message : 'Unable to fetch models from this endpoint.';
      setFormError(msg);
    } finally {
      setFetchingModels(false);
    }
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
      setFormError(err instanceof Error ? err.message : 'Unable to save selected model.');
    }
  };

  const handleTestConnection = async () => {
    setFormError(null);
    setTesting(true);
    try {
      if (provider === 'gemini') {
        const saved = await handleSaveGeminiKey();
        if (!saved) return;
        const result = await services.aiService.testConnection({ provider: 'gemini' });
        setConnectionStatus(result);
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
        setConfig(updated);
        if (customKeyInput.trim()) {
          setCustomKeyInput('');
          setShowCustomKey(false);
        }

        const result = await services.aiService.testConnection({ provider: 'custom' });
        setConnectionStatus(result);
        pushToast({
          title: result.connected ? 'Custom provider connected' : 'Connection test failed',
          description: result.latencyMs ? `Verified in ${result.latencyMs} ms` : result.message,
          tone: result.connected ? 'success' : 'error',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to test AI connection.';
      setFormError(msg);
      setConnectionStatus({
        provider,
        configured: false,
        connected: false,
        status: 'error',
        message: msg,
      });
    } finally {
      setTesting(false);
    }
  };

  const geminiKeyStored = Boolean(config?.gemini.hasUserKey);
  const geminiEnvReady = Boolean(config?.gemini.hasServerDefaultKey);
  const customKeyStored = Boolean(config?.custom.hasApiKey);

  return (
    <div className="space-y-8 max-w-3xl">
      <PageHeader
        kicker="AI Configuration"
        title="AI Setup"
        subtitle="Connect your AI provider. Meridian routes requests securely through the server and handles model selection automatically for Google Gemini."
      />

      {/* Section 1: AI Provider */}
      <ChamferPanel chamfer="lg" accentTop className="p-6 space-y-6">
        <SectionHeader
          title="AI Provider"
          subtitle="Choose Google Gemini (recommended) or connect an OpenAI-compatible HTTPS endpoint."
        />

        {/* Provider Selector */}
        <div role="radiogroup" aria-label="AI Provider" className="grid sm:grid-cols-2 gap-3">
          <button
            type="button"
            role="radio"
            aria-checked={provider === 'gemini'}
            onClick={() => handleSelectProvider('gemini')}
            className={`text-left p-4 chamfer-sm border transition-colors cursor-pointer ${
              provider === 'gemini'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                Google Gemini (Default)
              </span>
              {provider === 'gemini' && <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />}
            </div>
            <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed">
              Automatic model routing and built-in quota protection.
            </p>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={provider === 'custom'}
            onClick={() => handleSelectProvider('custom')}
            className={`text-left p-4 chamfer-sm border transition-colors cursor-pointer ${
              provider === 'custom'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                Custom Provider
              </span>
              {provider === 'custom' && <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />}
            </div>
            <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed">
              Connect any OpenAI-compatible HTTPS endpoint with model discovery.
            </p>
          </button>
        </div>

        {/* Provider-Specific Configuration */}
        {loadingConfig ? (
          <p className="text-xs font-mono text-[var(--ink-muted)]">Loading provider configuration...</p>
        ) : provider === 'gemini' ? (
          <div className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Use your own Gemini API key. Your AI requests use the provider&apos;s available API quota.
            </p>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="gemini-api-key-input"
                  className="text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Gemini API Key
                </label>
                {geminiKeyStored ? (
                  <span className="font-mono text-[11px] text-[var(--state-success)]">
                    Personal key active on server
                  </span>
                ) : geminiEnvReady ? (
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Server default key available (optional override)
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    id="gemini-api-key-input"
                    type={showGeminiKey ? 'text' : 'password'}
                    value={geminiKeyInput}
                    onChange={(e) => setGeminiKeyInput(e.target.value)}
                    placeholder={
                      geminiKeyStored
                        ? 'Enter a new key to replace your saved session key'
                        : 'Paste your Gemini API key (AIza...)'
                    }
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] pl-3.5 pr-10 py-2.5 text-sm font-mono text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[42px]"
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
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button onClick={handleTestConnection} disabled={testing || saving}>
                <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
                {testing ? 'Testing Connection...' : 'Test Connection'}
              </Button>
              <a
                href={GOOGLE_AI_STUDIO_API_KEY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] text-sm font-medium text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors whitespace-nowrap"
              >
                Get Free Gemini API Key
                <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              </a>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
            <Input
              id="custom-base-url-input"
              label="Base URL (HTTPS)"
              value={customBaseUrl}
              onChange={(e) => setCustomBaseUrl(e.target.value)}
              placeholder="https://api.provider.example/v1"
              autoComplete="off"
              spellCheck={false}
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="custom-api-key-input"
                  className="text-xs font-medium text-[var(--ink-secondary)]"
                >
                  API Key
                </label>
                {customKeyStored && (
                  <span className="font-mono text-[11px] text-[var(--state-success)]">
                    Key saved on server
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    id="custom-api-key-input"
                    type={showCustomKey ? 'text' : 'password'}
                    value={customKeyInput}
                    onChange={(e) => setCustomKeyInput(e.target.value)}
                    placeholder={
                      customKeyStored
                        ? 'Enter a new key to replace your saved session key'
                        : 'Paste your provider API key'
                    }
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] pl-3.5 pr-10 py-2.5 text-sm font-mono text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[42px]"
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

            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={handleFetchCustomModels} disabled={fetchingModels}>
                <RefreshCw className={`w-4 h-4 ${fetchingModels ? 'animate-spin' : ''}`} />
                {fetchingModels ? 'Fetching Models...' : 'Fetch Models'}
              </Button>
              {discoveryMessage && (
                <span className="text-xs text-[var(--ink-secondary)]">{discoveryMessage}</span>
              )}
            </div>

            {/* Model selection dropdown from discovery, or graceful manual fallback */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="custom-model-select"
                  className="text-xs font-medium text-[var(--ink-secondary)]"
                >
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
                  className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[42px]"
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
                  className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm font-mono text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[42px]"
                />
              )}
            </div>

            <div className="pt-1">
              <Button onClick={handleTestConnection} disabled={testing || fetchingModels}>
                <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
                {testing ? 'Testing Connection...' : 'Test Connection'}
              </Button>
            </div>
          </div>
        )}

        {/* Single unified Connection Status / Error line */}
        {(formError || connectionStatus) && (
          <div
            role="status"
            aria-live="polite"
            className={`p-3.5 chamfer-xs border text-xs flex items-start gap-2.5 ${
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
              <p className="font-medium">
                {formError
                  ? 'Configuration Error'
                  : connectionStatus?.connected
                    ? `Connected${connectionStatus.latencyMs ? ` · ${connectionStatus.latencyMs} ms` : ''}`
                    : 'Not Connected'}
              </p>
              <p className="text-[var(--ink-secondary)] leading-relaxed">
                {formError ?? connectionStatus?.message}
              </p>
            </div>
          </div>
        )}
      </ChamferPanel>

      {/* Section 2: Concise Privacy Notice */}
      <ChamferPanel chamfer="md" className="p-6 space-y-3">
        <div className="flex items-center gap-2 text-[var(--accent-primary)]">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
            Privacy
          </h2>
        </div>
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          AI features send the information required for your request to your selected AI provider. This may include text,
          images, or other content you choose to submit. Your provider processes this data under its own privacy
          policies. Do not submit sensitive personal information.
        </p>
        <div className="pt-1">
          <Link
            to="/privacy"
            className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
          >
            Read full Privacy Information
          </Link>
        </div>
      </ChamferPanel>
    </div>
  );
};

// Keep icon exports intact if referenced elsewhere
export { Compass, Cpu, Layers, ShieldCheck, Sliders, Sparkles };
