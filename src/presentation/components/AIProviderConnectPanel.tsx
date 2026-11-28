import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  MousePointerClick,
  Radio,
  RefreshCw,
  Sliders,
  Trash2,
} from 'lucide-react';
import { GOOGLE_AI_STUDIO_API_KEY_URL } from '../../config/aiGovernanceConfig';
import type {
  AIConfigSnapshot,
  AIHealthStatus,
  AIProviderType,
  CustomDiscoveredModel,
} from '../../domain/aiContracts';
import { useApp } from '../context/AppContext';
import { Button, Input } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';

export interface AIProviderConnectPanelProps {
  mode: 'onboarding' | 'settings';
  onConnectionStatusChange?: (status: AIHealthStatus | null) => void;
}

const AIStudioCopyGuide: React.FC = () => {
  return (
    <div className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MousePointerClick className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
            What to Click in Google AI Studio
          </span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
          <Copy className="w-3 h-3" />
          Copy Key Icon
        </span>
      </div>

      {/* Annotated 4:1 Screenshot Viewport with Precision Lock-On Reticle */}
      <div className="group relative w-full aspect-[4/1] overflow-hidden chamfer-xs bg-[#171717] border border-[var(--border-strong)] image-frame-inset">
        <img
          src="/assets/aistudio/image_2eea2dc0.png"
          alt="Google AI Studio API key actions bar showing the Copy API key icon highlighted on the left"
          className="w-full h-full object-cover select-none"
          draggable={false}
        />

        {/* Subtle Tactical Dimming Mask on Right Non-Target Icons */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[72%] bg-gradient-to-l from-black/45 via-black/25 to-transparent transition-opacity duration-200 group-hover:opacity-75"
        />

        {/* Animated Target Reticle Locked Directly Onto the Copy Icon (14.75%, 51.8%) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[14.75%] top-[51.8%] -translate-x-1/2 -translate-y-1/2 h-[70%] aspect-square flex items-center justify-center"
        >
          {/* Expanding Sonar Pulse */}
          <span
            className="absolute inset-0 rounded-full border-2 border-[var(--accent-primary)] sigil-ripple [animation-duration:2.4s]"
          />
          {/* Rotating Dashed Precision Ring */}
          <svg
            viewBox="0 0 100 100"
            className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)] sigil-spin-cw [animation-duration:16s]"
          >
            <circle
              cx="50"
              cy="50"
              r="46"
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="2"
              strokeDasharray="10 8"
              opacity="0.85"
            />
          </svg>
          {/* Crisp Illuminated Lock Ring */}
          <span className="absolute inset-0 rounded-full border-2 border-[var(--accent-primary)] shadow-[0_0_18px_var(--accent-glow)]" />
        </div>

        {/* Crisp Callout Connector Tag Inside Frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:flex items-center gap-1.5 absolute left-[24%] top-1/2 -translate-y-1/2"
        >
          <span className="w-4 h-px bg-[var(--accent-primary)]" />
          <span className="px-2 py-0.5 chamfer-xs bg-[#080E18]/90 border border-[var(--accent-primary)]/70 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#67E8F9] shadow-sm whitespace-nowrap">
            Click here to copy key
          </span>
        </div>
      </div>

      <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
        In your Google AI Studio API Keys list, click the{' '}
        <span className="font-medium text-[var(--ink-primary)]">first icon on the left (Copy)</span> to copy your key,
        then paste it below.
      </p>
    </div>
  );
};

/**
 * Reusable AI Provider connection panel used in both Onboarding Stage B ("Connect Your AI")
 * and the Settings `/ai-setup` page.
 *
 * Security invariant:
 * - API keys live only in ephemeral React input state and are cleared immediately after saving
 *   to the server-side RAM vault via `/api/ai/config`.
 * - NEVER writes keys to IndexedDB or localStorage.
 */
export const AIProviderConnectPanel: React.FC<AIProviderConnectPanelProps> = ({
  mode,
  onConnectionStatusChange,
}) => {
  const { services, pushToast } = useApp();

  const [config, setConfig] = useState<AIConfigSnapshot | null>(null);
  const [provider, setProvider] = useState<AIProviderType>('gemini');
  const [showCustomPath, setShowCustomPath] = useState(false);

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
        setProvider(snap.provider);
        setShowCustomPath(snap.provider === 'custom');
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
    setShowCustomPath(next === 'custom');
    setFormError(null);
    updateConnectionStatus(null);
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
        updateConnectionStatus(result);
        if (result.connected) {
          playInterfaceSound('complete');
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
        setConfig(updated);
        if (customKeyInput.trim()) {
          setCustomKeyInput('');
          setShowCustomKey(false);
        }

        const result = await services.aiService.testConnection({ provider: 'custom' });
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
      const msg = err instanceof Error ? err.message : 'Unable to test AI connection.';
      setFormError(msg);
      updateConnectionStatus({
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
    <div className="space-y-5">
      {/* Settings Mode: Side-by-side provider selector */}
      {mode === 'settings' && (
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
      )}

      {/* Provider Form */}
      {loadingConfig ? (
        <p className="text-xs font-mono text-[var(--ink-muted)] py-3">Loading provider configuration...</p>
      ) : provider === 'gemini' ? (
        <div className="space-y-4">
          {mode === 'onboarding' ? (
            <div className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                    Step 1 · Get Your Key
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    Create or copy a free Gemini API key in Google AI Studio, then return here to paste and verify it.
                  </p>
                </div>
                <a
                  href={GOOGLE_AI_STUDIO_API_KEY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 chamfer-xs border border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors whitespace-nowrap shrink-0"
                >
                  Open Google AI Studio
                  <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                </a>
              </div>

              <AIStudioCopyGuide />
            </div>
          ) : (
            <div className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-3">
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                Use your own Gemini API key. Your AI requests use the provider&apos;s available API quota.
              </p>
              <AIStudioCopyGuide />
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="gemini-api-key-input" className="text-xs font-medium text-[var(--ink-secondary)]">
                Gemini API Key
              </label>
              {geminiKeyStored ? (
                <span className="font-mono text-[11px] text-[var(--state-success)]">
                  Personal key active on server
                </span>
              ) : geminiEnvReady ? (
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Server key available (or paste your own)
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
                    setGeminiKeyInput(e.target.value);
                    if (connectionStatus?.connected) {
                      updateConnectionStatus(null);
                    }
                  }}
                  placeholder={
                    geminiKeyStored
                      ? 'Saved in server session (enter a new key to replace)'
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
            <Button
              type="button"
              variant={connectionStatus?.connected ? 'secondary' : 'primary'}
              onClick={handleTestConnection}
              disabled={testing || saving}
            >
              {testing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Radio className="w-4 h-4" />
              )}
              {testing ? 'Testing Connection...' : 'Test Connection'}
            </Button>

            {mode === 'settings' && (
              <a
                href={GOOGLE_AI_STUDIO_API_KEY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] text-sm font-medium text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors whitespace-nowrap"
              >
                Open Google AI Studio
                <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              </a>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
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
                <span className="font-mono text-[11px] text-[var(--state-success)]">Key saved on server</span>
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
            <Button type="button" variant="secondary" onClick={handleFetchCustomModels} disabled={fetchingModels}>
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
            <Button
              type="button"
              variant={connectionStatus?.connected ? 'secondary' : 'primary'}
              onClick={handleTestConnection}
              disabled={testing || fetchingModels}
            >
              {testing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Radio className="w-4 h-4" />
              )}
              {testing ? 'Testing Connection...' : 'Test Connection'}
            </Button>
          </div>
        </div>
      )}

      {/* Unified Connection Status Banner */}
      {(formError || connectionStatus) && (
        <div
          role="status"
          aria-live="polite"
          data-testid="ai-connection-status"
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

      {/* Secondary Provider Selection Path in Onboarding Mode */}
      {mode === 'onboarding' && (
        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--ink-muted)]">
            {showCustomPath
              ? 'Using an OpenAI-compatible custom endpoint.'
              : 'Prefer an OpenAI-compatible provider instead of Gemini?'}
          </p>
          <button
            type="button"
            onClick={() => handleSelectProvider(showCustomPath ? 'gemini' : 'custom')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer whitespace-nowrap"
          >
            <Sliders className="w-3.5 h-3.5" />
            {showCustomPath ? 'Switch to Google Gemini' : 'Use Custom Provider'}
          </button>
        </div>
      )}
    </div>
  );
};
