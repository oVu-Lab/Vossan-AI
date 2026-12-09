import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bot, ExternalLink, RotateCcw, Sparkles } from 'lucide-react';
import {
  getProviderPricingBadgeLabel,
  PROVIDER_GUIDE_DISCLAIMER,
  PROVIDER_GUIDE_NOT_AI_BANNER,
  PROVIDER_GUIDE_SEEN_STORAGE_KEY,
  type ProviderGuideEntry,
} from '../../domain/providerGuideData';
import {
  PROVIDER_GUIDE_NODES,
  type ProviderGuideChoice,
  type ProviderGuideNodeId,
} from '../content/providerGuideScript';
import { Button, Dialog } from '../design-system/primitives';

export interface CustomProviderGuideModalProps {
  open: boolean;
  onClose: () => void;
  /**
   * Called when the user finishes or selects a provider.
   * Receives ONLY a verified HTTPS `baseUrl` (or undefined) — never an API key
   * and never checks any confirmation checkbox automatically.
   */
  onReadyToConnect?: (prefillBaseUrl?: string) => void;
}

interface TranscriptEntry {
  readonly id: string;
  readonly role: 'guide' | 'user';
  readonly text: string;
  readonly providers?: readonly ProviderGuideEntry[];
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const WORD_STREAM_INTERVAL_MS = 30; // 25–40 ms/word

/**
 * Scripted "Custom Provider Guide" modal (L3 Presentation).
 *
 * Guarantees:
 * - 100% pre-written local script; zero AI or network calls.
 * - Permanent top label ("Scripted guide — not a real AI. Everyone sees the same answers.").
 * - No free-text input and no ads.
 * - Streaming word-by-word animation with instant render on `prefers-reduced-motion`
 *   and a Skip / Show full answer control.
 */
export const CustomProviderGuideModal: React.FC<CustomProviderGuideModalProps> = ({
  open,
  onClose,
  onReadyToConnect,
}) => {
  const [history, setHistory] = useState<ProviderGuideNodeId[]>(['start']);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>(() => [
    {
      id: 'guide-0',
      role: 'guide',
      text: PROVIDER_GUIDE_NODES.start.message,
      providers: PROVIDER_GUIDE_NODES.start.providers,
    },
  ]);
  const [visibleWordCount, setVisibleWordCount] = useState<number>(() =>
    prefersReducedMotion() ? Number.MAX_SAFE_INTEGER : 0,
  );
  const [typingIndicator, setTypingIndicator] = useState<boolean>(() => !prefersReducedMotion());
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const currentNodeId = history[history.length - 1] ?? 'start';
  const currentNode = PROVIDER_GUIDE_NODES[currentNodeId];
  const latestEntry = transcript[transcript.length - 1];
  const latestWords = useMemo(
    () => (latestEntry?.role === 'guide' ? latestEntry.text.split(/\s+/).filter(Boolean) : []),
    [latestEntry],
  );
  const isStreaming =
    latestEntry?.role === 'guide' && visibleWordCount < latestWords.length;

  useEffect(() => {
    if (!open) return;
    try {
      window.localStorage.setItem(PROVIDER_GUIDE_SEEN_STORAGE_KEY, new Date().toISOString());
    } catch {
      // Best-effort local storage flag.
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!latestEntry || latestEntry.role !== 'guide') return;

    if (prefersReducedMotion()) {
      setTypingIndicator(false);
      setVisibleWordCount(latestWords.length);
      return;
    }

    setTypingIndicator(true);
    setVisibleWordCount(0);

    let intervalId: ReturnType<typeof setInterval> | null = null;
    const startTimer = setTimeout(() => {
      setTypingIndicator(false);
      let count = 0;
      intervalId = setInterval(() => {
        count += 1;
        setVisibleWordCount(count);
        if (count >= latestWords.length && intervalId !== null) {
          clearInterval(intervalId);
          intervalId = null;
        }
      }, WORD_STREAM_INTERVAL_MS);
    }, 120);

    return () => {
      clearTimeout(startTimer);
      if (intervalId !== null) clearInterval(intervalId);
    };
  }, [open, latestEntry?.id, latestEntry?.role, latestWords.length]);

  useEffect(() => {
    if (open) {
      logEndRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  }, [open, transcript.length, visibleWordCount]);

  const navigateToNode = (nodeId: ProviderGuideNodeId, userChipLabel?: string) => {
    const nextNode = PROVIDER_GUIDE_NODES[nodeId];
    setHistory((prev) => [...prev, nodeId]);
    setTranscript((prev) => {
      const nextEntries: TranscriptEntry[] = [...prev];
      if (userChipLabel) {
        nextEntries.push({
          id: `user-${nextEntries.length}`,
          role: 'user',
          text: userChipLabel,
        });
      }
      nextEntries.push({
        id: `guide-${nextEntries.length}`,
        role: 'guide',
        text: nextNode.message,
        providers: nextNode.providers,
      });
      return nextEntries;
    });
  };

  const handleChoice = (choice: ProviderGuideChoice) => {
    if (choice.action === 'ready_to_connect') {
      onReadyToConnect?.(undefined);
      onClose();
      return;
    }
    if (choice.nextNodeId) {
      navigateToNode(choice.nextNodeId, choice.label);
    }
  };

  const handleBack = () => {
    if (history.length <= 1) return;
    const nextHistory = history.slice(0, -1);
    const prevNodeId = nextHistory[nextHistory.length - 1] ?? 'start';
    const prevNode = PROVIDER_GUIDE_NODES[prevNodeId];
    setHistory(nextHistory);
    setTranscript((prev) => [
      ...prev,
      {
        id: `guide-${prev.length}`,
        role: 'guide',
        text: prevNode.message,
        providers: prevNode.providers,
      },
    ]);
  };

  const handleStartOver = () => {
    setHistory(['start']);
    setTranscript([
      {
        id: `guide-reset-${Date.now()}`,
        role: 'guide',
        text: PROVIDER_GUIDE_NODES.start.message,
        providers: PROVIDER_GUIDE_NODES.start.providers,
      },
    ]);
  };

  const handleSkipAnimation = () => {
    setTypingIndicator(false);
    setVisibleWordCount(latestWords.length);
  };

  const handleUseProvider = (entry: ProviderGuideEntry) => {
    if (entry.browserDirect !== 'yes' || !entry.baseUrl) return;
    onReadyToConnect?.(entry.baseUrl);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Vossan Guide · Custom Provider Setup"
      maxWidthClass="max-w-[720px]"
      fullScreenMobile
    >
      <div className="space-y-3" data-testid="custom-provider-guide-modal">
        {/* Permanent scripted-guide label */}
        <div
          data-testid="provider-guide-not-ai-banner"
          className="px-3 py-2 chamfer-xs border border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[11.5px] font-medium text-[var(--ink-primary)] flex items-center gap-2"
        >
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
          <span>{PROVIDER_GUIDE_NOT_AI_BANNER}</span>
        </div>

        {/* Scripted chat log */}
        <div
          aria-live="polite"
          aria-label="Vossan Guide conversation"
          className="max-h-80 overflow-y-auto space-y-3 p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]"
        >
          {transcript.map((entry, idx) => {
            const isLatestGuide = idx === transcript.length - 1 && entry.role === 'guide';
            const displayText = isLatestGuide
              ? typingIndicator
                ? ''
                : latestWords.slice(0, visibleWordCount).join(' ')
              : entry.text;
            const showProviders =
              entry.role === 'guide' &&
              entry.providers &&
              entry.providers.length > 0 &&
              (!isLatestGuide || !isStreaming);

            return (
              <div
                key={entry.id}
                className={`flex flex-col gap-1.5 ${
                  entry.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                {entry.role === 'guide' && (
                  <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <span className="w-5 h-5 chamfer-xs bg-[var(--accent-soft)] border border-[var(--accent-primary)]/40 flex items-center justify-center text-[var(--accent-primary)]">
                      <Bot className="w-3 h-3" />
                    </span>
                    <span>Vossan Guide</span>
                  </div>
                )}

                <div
                  className={`max-w-[92%] px-3 py-2 chamfer-xs text-xs leading-relaxed ${
                    entry.role === 'user'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-medium'
                      : 'border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]'
                  }`}
                >
                  {isLatestGuide && typingIndicator ? (
                    <span className="text-[var(--ink-muted)] font-mono" data-testid="provider-guide-typing">
                      Typing…
                    </span>
                  ) : (
                    displayText
                  )}
                </div>

                {showProviders && entry.providers && (
                  <div className="w-full space-y-2 pt-1" data-testid="provider-guide-cards">
                    {entry.providers.map((p) => (
                      <div
                        key={p.id}
                        className="p-2.5 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] space-y-1.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display font-semibold text-[var(--ink-primary)]">
                            {p.name}
                          </span>
                          <span className="font-mono text-[10px] uppercase tracking-[0.08em] px-1.5 py-0.5 chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                            {p.ageGroup === '13_plus' ? '13+' : '18+'} ·{' '}
                            {getProviderPricingBadgeLabel(p.pricingTier)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--ink-secondary)]">{p.ageNote}</p>
                        <p className="text-[11px] text-[var(--ink-secondary)]">{p.freeNote}</p>
                        {p.dataRegionNote && (
                          <p className="text-[11px] font-medium text-[var(--state-warning)]">
                            {p.dataRegionNote}
                          </p>
                        )}
                        {p.baseUrl && (
                          <p className="font-mono text-[10.5px] text-[var(--ink-muted)] break-all">
                            Base URL: {p.baseUrl}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {p.browserDirect === 'yes' && p.baseUrl && (
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              data-testid={`provider-guide-select-${p.id}`}
                              onClick={() => handleUseProvider(p)}
                              className="focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
                            >
                              Use {p.name} Base URL
                            </Button>
                          )}
                          <a
                            href={p.signupUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none px-1"
                          >
                            API keys
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <a
                            href={p.termsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-secondary)] hover:underline focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none px-1"
                          >
                            Official terms
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div ref={logEndRef} />
        </div>

        {/* Skip / Show full answer */}
        {isStreaming && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="provider-guide-skip-btn"
              onClick={handleSkipAnimation}
              className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none px-1.5 py-0.5"
            >
              Show full answer
            </button>
          </div>
        )}

        {/* Choice chips (no free-text input) */}
        <div className="flex flex-wrap gap-2" data-testid="provider-guide-choices">
          {currentNode.choices.map((choice) => (
            <Button
              key={choice.label}
              type="button"
              size="sm"
              variant={choice.action === 'ready_to_connect' ? 'primary' : 'secondary'}
              onClick={() => handleChoice(choice)}
              className="!whitespace-normal !shrink text-left h-auto py-1.5 leading-snug max-w-full focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
            >
              {choice.label}
            </Button>
          ))}
        </div>

        {/* Navigation controls: Back & Start over */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={history.length <= 1}
              onClick={handleBack}
              data-testid="provider-guide-back-btn"
              className="focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleStartOver}
              data-testid="provider-guide-restart-btn"
              className="focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Start over
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onClose}
            className="focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
          >
            Close
          </Button>
        </div>

        {/* Non-affiliation disclaimer */}
        <p className="text-[10.5px] text-[var(--ink-muted)] leading-relaxed">
          {PROVIDER_GUIDE_DISCLAIMER}
        </p>
      </div>
    </Dialog>
  );
};

export default CustomProviderGuideModal;
