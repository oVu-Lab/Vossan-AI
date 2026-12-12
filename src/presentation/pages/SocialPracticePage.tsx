import { motion } from 'motion/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, MessageSquare, Mic, MicOff, Send, Sparkles, Trash2 } from 'lucide-react';
import { PROMPT_TEMPLATES, SOCIAL_SCENARIOS } from '../../domain/aiContracts';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { getBrowserPermissionExplainer } from '../../domain/permissions';
import { AISocialFeedbackSchema } from '../../domain/schemas';
import type { SocialSession } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { triggerMicroHaptic, useRovingTabindex, MECHA_SPRING_SNAPPY } from '../design-system/interactionCraft';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
import { PermissionExplainerDialog, queryNativePermissionState } from '../components/JustInTimeConsent';
import { NeuralThinkingCard } from '../components/NeuralThinkingCard';
import { Button, ConfirmDialog, ErrorState, InlineMarkdown, MarkdownView } from '../design-system/primitives';
import { CommandHeader } from '../design-system/hud';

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
  const [categoryFilter, setCategoryFilter] = useSyncedQueryParam<string>('cat', null, 'All');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showAllScenarios, setShowAllScenarios] = useState(false);
  const [waveformEngaged, setWaveformEngaged] = useState(false);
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
    setHistoryOpen(false);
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
  const isTruncated = categoryFilter === 'All' && !showAllScenarios && filteredScenarios.length > 4;
  const displayedChannelList = isTruncated ? filteredScenarios.slice(0, 4) : filteredScenarios;
  const activeChannelIdx = Math.max(
    0,
    displayedChannelList.findIndex((s) => s.id === (selectedScenarioId || displayedChannelList[0]?.id)),
  );
  const { getItemProps: getChannelItemProps } = useRovingTabindex({
    count: displayedChannelList.length,
    activeIndex: activeChannelIdx,
    onSelect: (idx) => {
      const target = displayedChannelList[idx];
      if (target) {
        triggerMicroHaptic('detent');
        setSelectedScenarioId(target.id);
      }
    },
  });
  const activeScenarioMeta =
    SOCIAL_SCENARIOS.find((s) => s.id === (activeSession?.scenarioId ?? selectedScenarioId)) ??
    filteredScenarios[0] ??
    scenario;

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <CommandHeader
        code="SC-00"
        title="Social Practice"
        telemetryTestId="social-telemetry-ribbon"
        telemetry={[
          {
            label: 'Channels',
            value: SOCIAL_SCENARIOS.length,
            accentColor: 'var(--accent-primary)',
            active: true,
          },
          {
            label: 'Saved',
            value: data.socialSessions.length,
            accentColor: 'var(--signal-emerald)',
            active: data.socialSessions.length > 0,
          },
        ]}
        actions={
          data.socialSessions.length > 0 ? (
            <button
              type="button"
              data-testid="social-history-toggle"
              onClick={() => setHistoryOpen((open) => !open)}
              aria-expanded={historyOpen}
              className={`px-2.5 py-1 chamfer-xs text-[11px] font-medium border transition-colors cursor-pointer ${
                historyOpen
                  ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {historyOpen ? 'Close Saved' : `Saved Sessions (${data.socialSessions.length})`}
            </button>
          ) : undefined
        }
      />

      {/* Quiet Inline Text Category Tabs */}
      {!activeSession && !historyOpen && (
        <div
          className="flex flex-nowrap sm:flex-wrap items-center gap-4 overflow-x-auto max-w-full border-b border-[var(--border-subtle)]/70 [scrollbar-width:none] shrink-0"
          role="group"
          aria-label="Filter scenarios by category"
        >
          {scenarioCategories.map((cat) => {
            const selected = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  const nextList =
                    cat === 'All' ? SOCIAL_SCENARIOS : SOCIAL_SCENARIOS.filter((s) => s.category === cat);
                  if (nextList.length > 0 && !nextList.some((s) => s.id === selectedScenarioId)) {
                    setSelectedScenarioId(nextList[0].id);
                  }
                }}
                aria-pressed={selected}
                data-active={selected ? 'true' : 'false'}
                className={`shrink-0 whitespace-nowrap pb-2 text-xs transition-colors border-b-2 -mb-px cursor-pointer ${
                  selected
                    ? 'border-[var(--endfield-accent)] text-[var(--ink-primary)] font-semibold'
                    : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {/* Primary Stage (Single-Scroll Cockpit — Zero Nested Vertical Scrollbars) */}
      <section
        aria-label="Social rehearsal stage"
        data-testid="social-primary-stage"
        className={`flex-1 min-h-0 flex flex-col gap-3 ${
          historyOpen || activeSession ? 'lg:overflow-hidden' : 'overflow-y-auto overscroll-contain'
        }`}
      >
        {historyOpen && data.socialSessions.length > 0 ? (
          /* Dedicated Full-Stage Saved Sessions View (Zero Nested Scroll) */
          <div className="flex-1 min-h-0 flex flex-col gap-2" data-testid="social-saved-sessions-view">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] shrink-0">
              <div className="flex items-center gap-2">
                <span className="endfield-invert-plate">SC-02</span>
                <h2 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                  Saved Sessions ({data.socialSessions.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Back</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
              <ul className="divide-y divide-[var(--border-subtle)]/75">
                {data.socialSessions.map((session) => (
                  <li
                    key={session.id}
                    className="group flex items-center justify-between gap-3 py-2.5 pl-3 pr-1 border-l-2 border-l-transparent hover:border-l-[var(--endfield-accent)] hover:bg-[var(--surface-subtle)]/40 transition-colors"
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
                      <p className="truncate text-sm font-medium text-[var(--ink-primary)] group-hover:text-[var(--accent-primary)] transition-colors">
                        {session.scenarioTitle}
                      </p>
                      <p className="font-mono text-[10.5px] vossan-tabular text-[var(--ink-muted)] mt-0.5">
                        {session.createdAt.slice(0, 10)} · {session.messages.length} turns
                        {session.feedback ? ' · Rubric Feedback' : ''}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSession(session)}
                      aria-label={`Delete session ${session.scenarioTitle}`}
                      className="shrink-0 p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : !activeSession ? (
          /* Spacious Briefing Hero + Clean 4-Channel Strip (Zero Fake Telemetry) */
          <div className="flex-1 min-h-0 flex flex-col justify-between gap-4">
            <div className="flex-1 min-h-0 py-6 px-2 sm:px-4 flex items-center">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center w-full">
                {/* Left 7 cols: Single Unmistakable Focal Point */}
                <motion.div
                  key={activeScenarioMeta.id}
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={MECHA_SPRING_SNAPPY}
                  className="lg:col-span-7 space-y-4 min-w-0"
                >
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                    {activeScenarioMeta.category}
                  </p>

                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink-primary)] leading-tight">
                    {activeScenarioMeta.title}
                  </h2>

                  <div className="border-l-2 border-[var(--endfield-accent)]/65 pl-4 py-0.5 space-y-1.5 max-w-xl">
                    <p className="text-xs sm:text-[13.5px] text-[var(--ink-primary)] leading-relaxed">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] mr-2">
                        Partner
                      </span>
                      {activeScenarioMeta.partnerRole}
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--endfield-signal)] mr-2">
                        Cue
                      </span>
                      {activeScenarioMeta.tips}
                    </p>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      data-testid="social-start-rehearsal-cta"
                      onClick={() => startScenario(activeScenarioMeta.id)}
                      onMouseEnter={() => setWaveformEngaged(true)}
                      onMouseLeave={() => setWaveformEngaged(false)}
                      onFocus={() => setWaveformEngaged(true)}
                      onBlur={() => setWaveformEngaged(false)}
                      className="vossan-focal-cta min-h-[40px] px-6 py-2 text-xs shrink-0"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Start Rehearsal</span>
                    </button>
                  </div>
                </motion.div>

                {/* Right 5 cols: Living GPU-Composited Floating Minimal Acoustic Waveform */}
                {(() => {
                  const activeScenarioIdx = Math.max(
                    0,
                    SOCIAL_SCENARIOS.findIndex((s) => s.id === activeScenarioMeta.id),
                  );
                  const barDurations = ['2.2s', '2.7s', '3.2s'] as const;
                  return (
                    <div
                      data-testid="social-acoustic-waveform"
                      data-engaged={waveformEngaged ? 'true' : 'false'}
                      data-scenario-idx={activeScenarioIdx}
                      onMouseEnter={() => setWaveformEngaged(true)}
                      onMouseLeave={() => setWaveformEngaged(false)}
                      className="vossan-acoustic-waveform lg:col-span-5 hidden sm:flex items-center justify-center px-2"
                    >
                      <svg
                        viewBox="0 0 360 112"
                        className="w-full max-w-[360px] h-[108px] overflow-visible select-none"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient
                            id="gzCommsWave"
                            gradientUnits="userSpaceOnUse"
                            x1="12"
                            y1="56"
                            x2="348"
                            y2="56"
                          >
                            <stop offset="0%" stopColor="var(--endfield-accent)" stopOpacity="0.14" />
                            <stop offset="50%" stopColor="var(--endfield-accent)" stopOpacity="0.92" />
                            <stop offset="100%" stopColor="var(--endfield-signal)" stopOpacity="0.48" />
                          </linearGradient>
                          <mask
                            id="gzCommsWaveMask"
                            maskUnits="userSpaceOnUse"
                            maskContentUnits="userSpaceOnUse"
                            x="12"
                            y="0"
                            width="336"
                            height="112"
                          >
                            <path
                              d="M 12 56 Q 56 78, 100 56 T 188 56 T 276 56 T 364 56 T 452 56 T 540 56"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="1"
                              strokeOpacity="0.28"
                              className="vossan-wave-echo"
                            />
                            <path
                              d="M 12 56 Q 56 22, 100 56 T 188 56 T 276 56 T 364 56 T 452 56 T 540 56"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="1.5"
                              className="vossan-wave-carrier"
                            />
                          </mask>
                        </defs>
                        {[
                          12, 20, 34, 18, 44, 62, 38, 76, 54, 82, 46, 70, 36, 58, 78, 50, 64, 30, 42, 24, 16, 12,
                        ].map((h, i) => {
                          const x = 24 + i * 14.8;
                          const y = 56 - h / 2;
                          const isPeak = h >= 74;
                          const rawMod =
                            0.9 +
                            Math.sin(activeScenarioIdx * 1.15 + i * 0.58) * 0.16 +
                            Math.cos(activeScenarioIdx * 0.7 - i * 0.31) * 0.08;
                          const scenarioScale = Number(Math.min(1.12, Math.max(0.65, rawMod)).toFixed(3));
                          const appliedScale = Number(
                            (scenarioScale * (waveformEngaged ? 1.06 : 1)).toFixed(3),
                          );
                          return (
                            <g
                              key={i}
                              className="vossan-eq-tune"
                              data-bar-idx={i}
                              data-scenario-scale={scenarioScale}
                              style={{ transform: `scaleY(${appliedScale})` }}
                            >
                              <rect
                                x={x}
                                y={y}
                                width="5"
                                height={h}
                                fill={isPeak ? 'var(--endfield-signal)' : 'var(--endfield-accent)'}
                                fillOpacity={isPeak ? 0.72 : 0.28 + h / 190}
                                className="vossan-eq-bar"
                                style={{
                                  animationDelay: `${(i * -0.14).toFixed(2)}s`,
                                  animationDuration: barDurations[i % 3],
                                }}
                              />
                            </g>
                          );
                        })}
                        <rect
                          x="12"
                          y="0"
                          width="336"
                          height="112"
                          fill="url(#gzCommsWave)"
                          mask="url(#gzCommsWaveMask)"
                          className="vossan-wave-fill"
                        />
                      </svg>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Bottom 4-Channel Strip (Clean Title + Category Only) */}
            <div className="shrink-0 space-y-2 pt-2 border-t border-[var(--border-subtle)]/60">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Scenarios
                </p>
                {categoryFilter === 'All' && filteredScenarios.length > 4 && (
                  <button
                    type="button"
                    data-testid="social-toggle-all-channels"
                    onClick={() => setShowAllScenarios((prev) => !prev)}
                    className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-secondary)] hover:text-[var(--endfield-accent)] cursor-pointer transition-colors"
                  >
                    {showAllScenarios ? 'Show fewer' : `Show all (${filteredScenarios.length})`}
                  </button>
                )}
              </div>

              <div
                data-testid="social-frequency-rail"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
              >
                {displayedChannelList.map((sc, chanIdx) => {
                  const isSelected = activeScenarioMeta.id === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      {...getChannelItemProps(chanIdx)}
                      data-active={isSelected ? 'true' : 'false'}
                      onClick={() => {
                        triggerMicroHaptic('detent');
                        setSelectedScenarioId(sc.id);
                      }}
                      className="vossan-freq-channel relative overflow-hidden min-w-0 text-left px-3.5 py-2.5 flex flex-col justify-between gap-1 cursor-pointer"
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="social-channel-lock"
                          transition={MECHA_SPRING_SNAPPY}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[var(--endfield-accent)]"
                        />
                      )}
                      <span
                        className={`font-mono text-[9.5px] uppercase tracking-[0.12em] truncate ${
                          isSelected ? 'text-[var(--endfield-accent)]' : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {sc.category}
                      </span>
                      <span className="font-display text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                        {sc.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Active Rehearsal Stage: Pinned Header + Single Scrollable Transcript + Pinned Composer */
          <div className="flex-1 min-h-0 flex flex-col gap-2" data-testid="social-active-rehearsal">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] shrink-0">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  Active Rehearsal · {activeScenarioMeta.category}
                </p>
                <h2 className="font-display text-base font-bold text-[var(--ink-primary)] truncate">
                  {activeSession.scenarioTitle}
                </h2>
                <p className="text-[11px] text-[var(--ink-secondary)] truncate mt-0.5">
                  Cue: {activeScenarioMeta.tips}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" variant="ghost" onClick={() => setActiveSession(null)}>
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
                      : 'End & Feedback'}
                </Button>
              </div>
            </div>

            {/* ONLY Scrollable Container During Rehearsal */}
            <div
              data-testid="social-transcript"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 space-y-2.5"
            >
              {activeSession.messages.map((m, i) => (
                <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`relative overflow-hidden max-w-[84%] chamfer-xs px-3.5 py-2.5 text-xs sm:text-sm leading-snug ${
                      m.role === 'user'
                        ? 'chat-tx-enter vossan-tx-bubble bg-[var(--accent-soft)] border border-[var(--accent-primary)]/45 text-[var(--ink-primary)] font-medium'
                        : 'chat-rx-enter vossan-rx-bubble bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-[var(--ink-primary)]'
                    }`}
                  >
                    <p
                      className={`font-mono text-[8.5px] font-semibold uppercase tracking-[0.14em] mb-1 ${
                        m.role === 'user'
                          ? 'text-right text-[var(--endfield-accent)]'
                          : 'text-[var(--endfield-signal)]'
                      }`}
                    >
                      {m.role === 'user' ? 'YOU' : 'PARTNER'}
                    </p>
                    {m.role === 'assistant' ? <MarkdownView content={m.content} compact /> : m.content}
                  </div>
                </div>
              ))}
              {busy && !streamingReply && (
                <div className="flex justify-start">
                  <NeuralThinkingCard channelLabel="Practice Partner" compact className="w-full max-w-[84%]" />
                </div>
              )}
              {busy && streamingReply && (
                <div className="flex justify-start">
                  <div className="chat-rx-enter relative overflow-hidden max-w-[84%] chamfer-xs px-3 py-2 text-xs sm:text-sm bg-[var(--surface-canvas)] border border-[var(--accent-primary)]/50">
                    <span
                      aria-hidden="true"
                      className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]"
                    />
                    <MarkdownView content={streamingReply} compact streaming />
                  </div>
                </div>
              )}

              {activeSession.feedback && (
                <div className="pt-2.5 mt-2 border-t border-[var(--border-subtle)] space-y-1.5">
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
                      <div
                        key={row.label}
                        className="p-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]"
                      >
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">
                          {row.label}
                        </p>
                        <MarkdownView content={row.value} compact className="text-[var(--ink-secondary)] mt-0.5" />
                      </div>
                    ))}
                  </div>
                  {activeSession.feedback.improvements.length > 0 && (
                    <div className="text-xs text-[var(--ink-secondary)]">
                      <p className="font-semibold text-[var(--ink-primary)] mb-0.5">Practical Refinements:</p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {activeSession.feedback.improvements.map((imp, idx) => (
                          <li key={idx}>
                            <InlineMarkdown content={imp} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            {error && <ErrorState message={error} />}

            {/* Pinned Bottom Composer + Compact Reflection Strip */}
            <div
              data-testid="social-composer-footer"
              className="shrink-0 pt-2 border-t border-[var(--border-subtle)] space-y-1.5"
            >
              <form onSubmit={sendReply} className="relative flex gap-1.5">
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
                <button
                  type="button"
                  onClick={handleVoiceToggle}
                  disabled={busy}
                  aria-label={listening ? 'Stop voice dictation' : 'Dictate response with microphone'}
                  title={listening ? 'Stop voice dictation' : 'Optional voice dictation'}
                  className={`h-[34px] px-2.5 inline-flex items-center justify-center chamfer-xs border transition-colors cursor-pointer disabled:opacity-45 ${listening ? 'border-[var(--signal-emerald)]/70 bg-[var(--signal-emerald)]/15 text-[var(--signal-emerald)]' : 'border-[var(--border-strong)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--ink-primary)]'}`}
                >
                  {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="submit"
                  disabled={busy || !replyInput.trim()}
                  className={`h-[34px] px-3.5 inline-flex items-center gap-1.5 chamfer-xs border text-xs font-semibold transition-colors ${!busy && replyInput.trim() ? 'border-[var(--accent-primary)]/70 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/20 cursor-pointer' : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)]/60 text-[var(--ink-muted)] cursor-not-allowed'}`}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="social-reflection-input"
                  className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)] shrink-0"
                >
                  Reflection
                </label>
                <input
                  id="social-reflection-input"
                  type="text"
                  placeholder="Optional: how comfortable did that exchange feel?"
                  value={reflectionInput}
                  onChange={(e) => setReflectionInput(e.target.value)}
                  className="flex-1 bg-transparent border-b border-[var(--border-subtle)] focus:border-[var(--accent-primary)] px-1 py-0.5 text-[11.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
              </div>
            </div>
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
