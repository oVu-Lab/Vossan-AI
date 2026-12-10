import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, MessageSquare, Mic, MicOff, Send, Sparkles, Trash2 } from 'lucide-react';
import { PROMPT_TEMPLATES, SOCIAL_SCENARIOS } from '../../domain/aiContracts';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { getBrowserPermissionExplainer } from '../../domain/permissions';
import { AISocialFeedbackSchema } from '../../domain/schemas';
import type { SocialSession } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { PermissionExplainerDialog, queryNativePermissionState } from '../components/JustInTimeConsent';
import { NeuralThinkingCard } from '../components/NeuralThinkingCard';
import { Button, ConfirmDialog, ErrorState, InlineMarkdown, Input, MarkdownView, PageHeader, SectionHeader } from '../design-system/primitives';
import { ChamferPanel } from '../design-system/hud';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export const SocialPracticePage: React.FC = () => {
  const { data, services, saveSocialSession, deleteSocialSession, pushToast } = useApp();
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(SOCIAL_SCENARIOS[0].id);
  const [activeSession, setActiveSession] = useState<SocialSession | null>(null);
  const [confirmDeleteSession, setConfirmDeleteSession] = useState<SocialSession | null>(null);
  const [replyInput, setReplyInput] = useState('');
  const [reflectionInput, setReflectionInput] = useState('');
  const [streamingReply, setStreamingReply] = useState('');
  const [composerTxKey, setComposerTxKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [micExplainerOpen, setMicExplainerOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showAllScenarios, setShowAllScenarios] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, []);

  const socialUtilityConfig = useMemo(() => {
    if (!data) return null;
    return {
      id: 'social-practice',
      title: 'Practice Console',
      subtitle: `${data.socialSessions.length} saved sessions`,
      groups: [
        {
          id: 'social-related',
          title: 'Related',
          items: [
            { id: 'social-coach', kind: 'link' as const, label: 'AI Coach', icon: 'sparkles' as const, to: '/coach' },
            { id: 'social-planner', kind: 'link' as const, label: 'Daily Planner', icon: 'checkSquare' as const, to: '/planner' },
          ],
        },
      ],
    };
  }, [data]);
  useRegisterContextualUtility(socialUtilityConfig);

  if (!data) return null;

  const stopVoiceInput = () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  };

  const beginVoiceRecognition = async () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      pushToast({
        title: 'Voice input unavailable in this browser',
        description: 'You can continue typing your practice response.',
        tone: 'info',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      pushToast({
        title: 'Microphone access not granted',
        description: getBrowserPermissionExplainer('microphone').deniedFallback,
        tone: 'info',
      });
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setReplyInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      pushToast({
        title: 'Voice input could not start',
        description: 'You can continue typing your response normally.',
        tone: 'info',
      });
    }
  };

  const handleVoiceToggle = async () => {
    if (listening) {
      stopVoiceInput();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      pushToast({
        title: 'Voice input unavailable in this browser',
        description: 'You can continue typing your practice response.',
        tone: 'info',
      });
      return;
    }
    const state = await queryNativePermissionState('microphone');
    if (state === 'granted') {
      await beginVoiceRecognition();
      return;
    }
    if (state === 'denied') {
      pushToast({
        title: 'Microphone access was previously declined',
        description: getBrowserPermissionExplainer('microphone').deniedFallback,
        tone: 'info',
      });
      return;
    }
    if (state === 'unsupported') {
      pushToast({
        title: 'Microphone unavailable',
        description: 'You can continue typing your response normally.',
        tone: 'info',
      });
      return;
    }
    setMicExplainerOpen(true);
  };

  const scenario = SOCIAL_SCENARIOS.find((s) => s.id === selectedScenarioId) ?? SOCIAL_SCENARIOS[0];

  const startScenario = async (scenarioId: string) => {
    const sc = SOCIAL_SCENARIOS.find((s) => s.id === scenarioId) ?? SOCIAL_SCENARIOS[0];
    setSelectedScenarioId(sc.id);
    setError(null);
    const now = new Date().toISOString();
    const session: SocialSession = {
      id: `soc-${Date.now()}`,
      scenarioId: sc.id,
      scenarioTitle: sc.title,
      messages: [{ role: 'assistant', content: sc.openingLine, timestamp: now }],
      userReflection: '',
      createdAt: now,
      updatedAt: now,
    };
    setActiveSession(session);
    setReflectionInput('');
    await saveSocialSession(session, false);
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !replyInput.trim() || busy) return;
    setError(null);

    const userMsg = { role: 'user' as const, content: replyInput.trim(), timestamp: new Date().toISOString() };
    const updatedMessages = [...activeSession.messages, userMsg];
    const nextSession: SocialSession = {
      ...activeSession,
      messages: updatedMessages,
      updatedAt: new Date().toISOString(),
    };
    setComposerTxKey((k) => k + 1);
    setActiveSession(nextSession);
    setReplyInput('');
    await saveSocialSession(nextSession, false);

    setBusy(true);
    setStreamingReply('');
    let accumulated = '';
    try {
      const sc = SOCIAL_SCENARIOS.find((s) => s.id === activeSession.scenarioId) ?? scenario;
      const res = await services.aiService.streamConversation({
        capabilityId: 'social_roleplay_turn',
        systemInstruction: PROMPT_TEMPLATES.socialRoleplaySystem(sc.title, sc.partnerRole),
        messages: updatedMessages.map((m) => ({ role: m.role, content: m.content })),
        onDelta: (chunk) => {
          accumulated += chunk;
          setStreamingReply(accumulated);
        },
      });
      const finalReply = res.text || accumulated;
      const withReply: SocialSession = {
        ...nextSession,
        messages: [
          ...updatedMessages,
          { role: 'assistant', content: finalReply.trim(), timestamp: new Date().toISOString() },
        ],
        updatedAt: new Date().toISOString(),
      };
      setActiveSession(withReply);
      await saveSocialSession(withReply, false);
    } catch (err) {
      setError(formatUserFacingAIError(err, { context: 'general' }).message);
    } finally {
      setBusy(false);
      setStreamingReply('');
    }
  };

  const requestFeedback = async () => {
    if (!activeSession || feedbackLoading) return;
    setFeedbackLoading(true);
    setError(null);
    try {
      const transcript = activeSession.messages
        .map((m) => `${m.role === 'user' ? 'User' : 'Partner'}: ${m.content}`)
        .join('\n');
      const { data: fb } = await services.aiService.generateStructured({
        capabilityId: 'social_session_feedback',
        systemInstruction: PROMPT_TEMPLATES.socialFeedbackSystem(activeSession.scenarioTitle),
        prompt: `Review this practice conversation:\n${transcript}\nUser self-reflection: ${reflectionInput || 'None provided'}`,
        schema: AISocialFeedbackSchema,
      });

      const finished: SocialSession = {
        ...activeSession,
        userReflection: reflectionInput.trim(),
        feedback: fb,
        updatedAt: new Date().toISOString(),
      };
      setActiveSession(finished);
      await saveSocialSession(finished, true);
      pushToast({ title: 'Communication feedback generated', tone: 'success' });
    } catch (err) {
      setError(formatUserFacingAIError(err, { context: 'general' }).message);
    } finally {
      setFeedbackLoading(false);
    }
  };

  const scenarioCategories = ['All', ...Array.from(new Set(SOCIAL_SCENARIOS.map((s) => s.category)))];
  const filteredScenarios =
    categoryFilter === 'All'
      ? SOCIAL_SCENARIOS
      : SOCIAL_SCENARIOS.filter((s) => s.category === categoryFilter);
  const activeScenarioMeta =
    SOCIAL_SCENARIOS.find((s) => s.id === (activeSession?.scenarioId ?? selectedScenarioId)) ??
    filteredScenarios[0] ??
    scenario;

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <PageHeader title="Social Practice" />
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter scenarios by category">
          {scenarioCategories.map((cat) => {
            const selected = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  const nextList = cat === 'All' ? SOCIAL_SCENARIOS : SOCIAL_SCENARIOS.filter((s) => s.category === cat);
                  if (nextList.length > 0 && !nextList.some((s) => s.id === selectedScenarioId)) {
                    setSelectedScenarioId(nextList[0].id);
                  }
                }}
                className={`px-2.5 py-1 chamfer-xs text-[11px] font-medium border transition-colors cursor-pointer ${
                  selected
                    ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {cat}
              </button>
            );
          })}
          {data.socialSessions.length > 0 && (
            <button
              type="button"
              onClick={() => setHistoryOpen((open) => !open)}
              aria-expanded={historyOpen}
              className="vossan-quiet-action px-2.5 py-1 chamfer-xs text-[11px] font-medium"
            >
              History ({data.socialSessions.length})
            </button>
          )}
        </div>
      </div>

      {/* Single Focal Rehearsal Stage */}
      <section className="flex-1 min-h-0 flex flex-col gap-3">
        <div className="vossan-bay-hero flex-1 min-h-[280px] lg:min-h-0 p-4 sm:p-6 flex flex-col gap-5 overflow-y-auto overscroll-contain">
          {!activeSession ? (
            <>
              <div className="flex flex-col gap-4 pb-5 border-b border-[var(--border-subtle)]">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-2 max-w-2xl">
                    <div className="flex items-center gap-2">
                      <span className="vossan-index-tag">{activeScenarioMeta.category}</span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                        Interactive Roleplay
                      </span>
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
                      {activeScenarioMeta.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
                      <strong className="text-[var(--ink-primary)] font-medium">Partner:</strong> {activeScenarioMeta.partnerRole}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                      <strong className="text-[var(--ink-secondary)] font-medium">Coaching cue:</strong> {activeScenarioMeta.tips}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => startScenario(activeScenarioMeta.id)}
                    className="vossan-focal-cta min-h-[42px] px-5 py-2.5 text-xs shrink-0 self-start"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Start Rehearsal</span>
                  </button>
                </div>

                <div className="vossan-well-concentric grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5">
                  <div className="px-2.5 py-1.5">
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Input Mode</p>
                    <p className="text-xs font-medium text-[var(--ink-primary)] mt-0.5">Text or Live Voice</p>
                  </div>
                  <div className="px-2.5 py-1.5 sm:border-l border-[var(--border-subtle)]">
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Evaluation</p>
                    <p className="text-xs font-medium text-[var(--ink-primary)] mt-0.5">6-Point Coaching Rubric</p>
                  </div>
                  <div className="px-2.5 py-1.5 sm:border-l border-[var(--border-subtle)]">
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Privacy</p>
                    <p className="text-xs font-medium text-[var(--ink-primary)] mt-0.5">Saved locally in vault</p>
                  </div>
                </div>
              </div>

              {/* Curated Armored Scenario Cartridges (4 by default on All + progressive disclosure) */}
              {(() => {
                const isTruncated = categoryFilter === 'All' && !showAllScenarios && filteredScenarios.length > 4;
                const displayedScenarios = isTruncated ? filteredScenarios.slice(0, 4) : filteredScenarios;
                return (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 bg-[var(--endfield-accent)] shadow-[0_0_6px_var(--endfield-accent)]" aria-hidden="true" />
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                          {isTruncated
                            ? `CURATED SCENARIOS (${displayedScenarios.length} OF ${filteredScenarios.length})`
                            : `SCENARIO CARTRIDGES (${filteredScenarios.length})`}
                        </p>
                      </div>
                      {categoryFilter === 'All' && filteredScenarios.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setShowAllScenarios((prev) => !prev)}
                          className="vossan-quiet-action px-2.5 py-1 chamfer-xs font-mono text-[10px] uppercase tracking-[0.1em]"
                        >
                          {showAllScenarios ? 'Show fewer' : `Show all (${filteredScenarios.length})`}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {displayedScenarios.map((sc, idx) => {
                        const isSelected = activeScenarioMeta.id === sc.id;
                        return (
                          <button
                            key={sc.id}
                            type="button"
                            data-active={isSelected ? 'true' : 'false'}
                            onClick={() => setSelectedScenarioId(sc.id)}
                            className="vossan-cartridge vossan-interactive text-left px-3 py-2.5 flex flex-col gap-1 cursor-pointer"
                          >
                            <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)] truncate">
                              SC-0{idx + 1} · {sc.category}
                            </span>
                            <span className="font-display text-[12.5px] font-bold text-[var(--ink-primary)] truncate">
                              {sc.title}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] shrink-0">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                    Active Rehearsal · {activeScenarioMeta.category}
                  </p>
                  <h2 className="font-display text-base font-bold text-[var(--ink-primary)] truncate">
                    {activeSession.scenarioTitle}
                  </h2>
                  <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
                    Cue: {activeScenarioMeta.tips}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setActiveSession(null)}
                  >
                    Switch Scenario
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={requestFeedback}
                    disabled={feedbackLoading || activeSession.messages.length < 2}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {feedbackLoading
                      ? 'Reviewing...'
                      : activeSession.feedback
                        ? 'Refresh Feedback'
                        : 'End & Get Feedback'}
                  </Button>
                </div>
              </div>

              <div className="space-y-2 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
                {activeSession.messages.map((m, i) => (
                  <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`relative overflow-hidden max-w-[84%] chamfer-xs px-3 py-2 text-xs sm:text-sm leading-snug ${
                        m.role === 'user'
                          ? 'chat-tx-enter bg-[var(--accent-primary)] text-[var(--accent-ink)] font-medium'
                          : 'chat-rx-enter bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-[var(--ink-primary)]'
                      }`}
                    >
                      {m.role === 'assistant' && (
                        <span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]" />
                      )}
                      {m.role === 'assistant' ? <MarkdownView content={m.content} compact /> : m.content}
                    </div>
                  </div>
                ))}
                {busy && !streamingReply && (
                  <div className="flex justify-start">
                    <NeuralThinkingCard
                      channelLabel="ROLEPLAY // PARTNER"
                      compact
                      className="w-full max-w-[84%]"
                    />
                  </div>
                )}
                {busy && streamingReply && (
                  <div className="flex justify-start">
                    <div className="chat-rx-enter relative overflow-hidden max-w-[84%] chamfer-xs px-3 py-2 text-xs sm:text-sm bg-[var(--surface-canvas)] border border-[var(--accent-primary)]/50">
                      <span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]" />
                      <MarkdownView content={streamingReply} compact streaming />
                    </div>
                  </div>
                )}
              </div>

              {error && <ErrorState message={error} />}

              <form onSubmit={sendReply} className="relative flex gap-1.5 pt-1 shrink-0">
                {composerTxKey > 0 && (
                  <span
                    key={composerTxKey}
                    aria-hidden="true"
                    className="chat-composer-tx pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                  />
                )}
                <input
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  placeholder={listening ? 'Listening for your voice response...' : 'Type your natural response...'}
                  aria-label="Roleplay response"
                  className="flex-1 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-1 text-xs sm:text-sm min-h-[34px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
                <Button
                  type="button"
                  size="sm"
                  variant={listening ? 'primary' : 'secondary'}
                  onClick={handleVoiceToggle}
                  disabled={busy}
                  aria-label={listening ? 'Stop voice dictation' : 'Dictate response with microphone'}
                  title={listening ? 'Stop voice dictation' : 'Optional voice dictation'}
                >
                  {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </Button>
                <Button type="submit" size="sm" disabled={busy || !replyInput.trim()}>
                  <Send className="w-3.5 h-3.5" />
                  Reply
                </Button>
              </form>

              <div className="pt-1.5 border-t border-[var(--border-subtle)] shrink-0">
                <Input
                  label="Quick self-reflection (optional)"
                  placeholder="How comfortable did that exchange feel?"
                  value={reflectionInput}
                  onChange={(e) => setReflectionInput(e.target.value)}
                />
              </div>

              {activeSession.feedback && (
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5 shrink-0">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--signal-emerald)]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Communication Rubric Feedback</span>
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-xs">
                    {[
                      { label: 'Clarity', value: activeSession.feedback.clarity },
                      { label: 'Relevance', value: activeSession.feedback.relevance },
                      { label: 'Active Listening', value: activeSession.feedback.listening },
                      { label: 'Structure', value: activeSession.feedback.structure },
                      { label: 'Confidence', value: activeSession.feedback.confidenceInLanguage },
                      { label: 'Next Practice', value: activeSession.feedback.suggestedPractice },
                    ].map((row) => (
                      <div key={row.label} className="p-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">{row.label}</p>
                        <MarkdownView content={row.value} compact className="text-[var(--ink-secondary)] mt-0.5" />
                      </div>
                    ))}
                  </div>
                  {activeSession.feedback.improvements.length > 0 && (
                    <div className="text-xs text-[var(--ink-secondary)]">
                      <p className="font-semibold text-[var(--ink-primary)] mb-0.5">Practical Refinements:</p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {activeSession.feedback.improvements.map((imp, idx) => (
                          <li key={idx}><InlineMarkdown content={imp} /></li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Collapsible Practice History (zero dead space when empty) */}
        {historyOpen && data.socialSessions.length > 0 && (
          <div className="vossan-bay p-3.5 shrink-0 max-h-[200px] overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[var(--border-subtle)]">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                Saved Sessions ({data.socialSessions.length})
              </span>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                Hide
              </button>
            </div>
            <ul className="hud-row-list">
              {data.socialSessions.slice(0, 8).map((session) => (
                <li
                  key={session.id}
                  className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSession(session);
                      setReflectionInput(session.userReflection);
                      setHistoryOpen(false);
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="truncate text-xs font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] transition-colors">
                      {session.scenarioTitle}
                    </p>
                    <p className="font-mono text-[10px] vossan-tabular text-[var(--ink-muted)]">
                      {session.createdAt.slice(0, 10)} · {session.messages.length} turns
                      {session.feedback ? ' · Feedback' : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteSession(session)}
                    aria-label={`Delete session ${session.scenarioTitle}`}
                    className="shrink-0 p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <PermissionExplainerDialog
        open={micExplainerOpen}
        kind="microphone"
        onCancel={() => setMicExplainerOpen(false)}
        onConfirm={() => {
          setMicExplainerOpen(false);
          void beginVoiceRecognition();
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteSession)}
        title="Delete this practice session?"
        description={`"${confirmDeleteSession?.scenarioTitle ?? ''}" and its conversation history will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete session"
        onConfirm={() => {
          const session = confirmDeleteSession;
          if (activeSession?.id === session?.id) setActiveSession(null);
          setConfirmDeleteSession(null);
          if (session) void deleteSocialSession(session.id, true);
        }}
        onCancel={() => setConfirmDeleteSession(null)}
      />
    </div>
  );
};
