import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, MessageSquare, Mic, MicOff, Send, Sparkles, Trash2 } from 'lucide-react';
import { PROMPT_TEMPLATES, SOCIAL_SCENARIOS } from '../../domain/aiContracts';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { getBrowserPermissionExplainer } from '../../domain/permissions';
import { AISocialFeedbackSchema } from '../../domain/schemas';
import type { SocialSession } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { PermissionExplainerDialog, queryNativePermissionState } from '../components/JustInTimeConsent';
import { Button, ConfirmDialog, ErrorState, InlineMarkdown, MarkdownView, PageHeader, SectionHeader, TextArea } from '../design-system/primitives';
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
  const [busy, setBusy] = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [micExplainerOpen, setMicExplainerOpen] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, []);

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

  const activeScenarioMeta = SOCIAL_SCENARIOS.find((s) => s.id === (activeSession?.scenarioId ?? selectedScenarioId)) ?? scenario;

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Communication & Confidence"
        title="Social Practice Simulator"
        subtitle="Rehearse real conversations in a calm, judgment-free sandbox and review structured feedback on clarity, listening, and communication craft."
      />

      {/* Full-Width Compact 4-Column Scenario Option Grid (eliminates tall left-rail stacking & lower-right void) */}
      <section aria-label="Practice scenarios" className="space-y-2.5">
        <SectionHeader
          title="Practice Scenarios"
          subtitle="Select any realistic conversation to launch or switch your rehearsal"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {SOCIAL_SCENARIOS.map((sc) => {
            const isCurrent = activeSession?.scenarioId === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => startScenario(sc.id)}
                aria-pressed={isCurrent}
                className={`w-full text-left p-3 chamfer-sm border transition-colors cursor-pointer flex flex-col justify-between gap-1 ${
                  isCurrent
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] hud-interactive'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] truncate">
                      {sc.category}
                    </p>
                    {isCurrent && (
                      <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)] mt-0.5 leading-snug">
                    {sc.title}
                  </p>
                </div>
                <p className="text-[11px] text-[var(--ink-secondary)] line-clamp-2 leading-snug">{sc.tips}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Balanced 2-Column Workspace: Active Roleplay Stage (8 cols) + Scenario Brief & History (4 cols) */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Active Roleplay Stage */}
        <section className="lg:col-span-8">
          <ChamferPanel chamfer="md" brackets accentTop className="p-4 sm:p-5 space-y-4">
            {!activeSession ? (
              <div className="py-6 text-center space-y-3">
                <MessageSquare className="w-7 h-7 mx-auto text-[var(--accent-primary)]" />
                <div>
                  <h2 className="font-display text-lg font-semibold">Select a scenario above to begin</h2>
                  <p className="text-xs sm:text-sm text-[var(--ink-secondary)] mt-1 max-w-md mx-auto">
                    Practice starting conversations, answering interview questions, or navigating disagreements calmly.
                  </p>
                </div>
                <Button size="sm" onClick={() => startScenario(SOCIAL_SCENARIOS[0].id)}>
                  Start: {SOCIAL_SCENARIOS[0].title}
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                      Active Rehearsal · {activeScenarioMeta.category}
                    </p>
                    <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--ink-primary)] truncate">{activeSession.scenarioTitle}</h2>
                    <p className="lg:hidden text-xs text-[var(--ink-secondary)] mt-0.5">
                      Tip: {activeScenarioMeta.tips}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={requestFeedback}
                    disabled={feedbackLoading || activeSession.messages.length < 2}
                    className="shrink-0"
                  >
                    <Sparkles className="w-4 h-4" />
                    {feedbackLoading
                      ? 'Reviewing...'
                      : activeSession.feedback
                        ? 'Refresh Feedback'
                        : 'End & Get Feedback'}
                  </Button>
                </div>

                <div className="space-y-2.5 max-h-[320px] overflow-y-auto overscroll-contain pr-1">
                  {activeSession.messages.map((m, i) => (
                    <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[84%] chamfer-sm px-3.5 py-2 text-sm leading-relaxed ${
                          m.role === 'user'
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-medium'
                            : 'bg-[var(--surface-canvas)] border border-[var(--border-subtle)] border-l-2 border-l-[var(--accent-primary)] text-[var(--ink-primary)]'
                        }`}
                      >
                        {m.role === 'assistant' ? <MarkdownView content={m.content} /> : m.content}
                      </div>
                    </div>
                  ))}
                  {busy && streamingReply && (
                    <div className="flex justify-start">
                      <div className="max-w-[84%] chamfer-sm px-3.5 py-2 text-sm bg-[var(--surface-canvas)] border border-[var(--accent-primary)]/50">
                        <MarkdownView content={streamingReply} streaming />
                      </div>
                    </div>
                  )}
                </div>

                {error && <ErrorState message={error} />}

                <form onSubmit={sendReply} className="flex gap-2">
                  <input
                    value={replyInput}
                    onChange={(e) => setReplyInput(e.target.value)}
                    placeholder={listening ? 'Listening for your voice response...' : 'Type your natural response...'}
                    aria-label="Roleplay response"
                    className="flex-1 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3.5 py-2 text-sm min-h-[40px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                  />
                  <Button
                    type="button"
                    variant={listening ? 'primary' : 'secondary'}
                    onClick={handleVoiceToggle}
                    disabled={busy}
                    aria-label={listening ? 'Stop voice dictation' : 'Dictate response with microphone'}
                    title={listening ? 'Stop voice dictation' : 'Optional voice dictation'}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </Button>
                  <Button type="submit" disabled={busy || !replyInput.trim()}>
                    <Send className="w-4 h-4" />
                    Reply
                  </Button>
                </form>

                <div className="pt-2.5 border-t border-[var(--border-subtle)]">
                  <TextArea
                    label="Your quick self-reflection (optional)"
                    rows={2}
                    placeholder="How comfortable did that exchange feel? What phrasing felt most authentic?"
                    value={reflectionInput}
                    onChange={(e) => setReflectionInput(e.target.value)}
                  />
                </div>

                {/* Structured Rubric Feedback */}
                {activeSession.feedback && (
                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                    <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.1em] text-[var(--signal-emerald)]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Communication Rubric Feedback</span>
                    </div>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                      {[
                        { label: 'Clarity', value: activeSession.feedback.clarity },
                        { label: 'Relevance', value: activeSession.feedback.relevance },
                        { label: 'Active Listening', value: activeSession.feedback.listening },
                        { label: 'Structure', value: activeSession.feedback.structure },
                        { label: 'Confidence in Language', value: activeSession.feedback.confidenceInLanguage },
                        { label: 'Suggested Next Practice', value: activeSession.feedback.suggestedPractice },
                      ].map((row) => (
                        <div key={row.label} className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                          <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">{row.label}</p>
                          <MarkdownView content={row.value} compact className="text-[var(--ink-secondary)] mt-1" />
                        </div>
                      ))}
                    </div>
                    {activeSession.feedback.improvements.length > 0 && (
                      <div className="text-xs text-[var(--ink-secondary)]">
                        <p className="font-semibold text-[var(--ink-primary)] mb-1">Practical Refinements:</p>
                        <ul className="list-disc pl-5 space-y-1">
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
          </ChamferPanel>
        </section>

        {/* Right Companion Column: Scenario Context Brief & Saved Session History */}
        <aside className="lg:col-span-4 space-y-4">
          <ChamferPanel chamfer="md" className="p-4 space-y-2.5">
            <SectionHeader title="Scenario Brief" subtitle={activeScenarioMeta.category} />
            <div className="space-y-2 text-xs">
              <div className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">Partner Role</p>
                <p className="text-[var(--ink-primary)] mt-0.5 leading-snug">{activeScenarioMeta.partnerRole}</p>
              </div>
              <div className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">Coaching Cue</p>
                <p className="text-[var(--ink-secondary)] mt-0.5 leading-snug">{activeScenarioMeta.tips}</p>
              </div>
            </div>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-4 space-y-2.5">
            <SectionHeader title="Practice History" subtitle={`${data.socialSessions.length} saved locally`} />
            {data.socialSessions.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">Your completed practice sessions appear here.</p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] max-h-[240px] overflow-y-auto overscroll-contain pr-1">
                {data.socialSessions.map((sess) => (
                  <li key={sess.id} className="py-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSession(sess);
                        setReflectionInput(sess.userReflection);
                      }}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <p className="text-xs sm:text-sm font-medium text-[var(--ink-primary)] truncate">{sess.scenarioTitle}</p>
                      <p className="text-[11px] text-[var(--ink-muted)] font-mono">
                        {sess.createdAt.slice(0, 10)} · {sess.messages.length} turns
                        {sess.feedback ? ' · Feedback' : ''}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSession(sess)}
                      aria-label={`Delete session ${sess.scenarioTitle}`}
                      className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </ChamferPanel>
        </aside>
      </div>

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
