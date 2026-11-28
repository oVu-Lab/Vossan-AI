import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Check,
  Copy,
  Edit3,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { AIError } from '../../domain/aiContracts';
import { toDateKey } from '../../domain/dates';
import {
  hasValidDisclosureConsent,
  recordDisclosureConsent,
  type ProviderIdentityInput,
} from '../../domain/permissions';
import type { AIConversation, AIMessage } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { ThirdPartyAIDisclosureDialog } from '../components/JustInTimeConsent';
import { Button, EmptyState, ErrorState, MarkdownView, PageHeader } from '../design-system/primitives';
import { ChamferPanel } from '../design-system/hud';

const STARTER_PROMPTS = [
  'Review my recorded habits and tasks today — what is my single best next step?',
  'Help me plan a sustainable week without overloading my afternoons.',
  'Give me 3 focused reflection questions based on my current goals.',
  'Suggest a gentle routine to wind down after work and protect my focus tomorrow.',
];

export const AICoachPage: React.FC = () => {
  const { data, services, saveConversation, deleteConversation, saveMessage, saveTask, updatePreferences, pushToast } = useApp();
  const location = useLocation();
  const navState = location.state as { initialPrompt?: string } | null;

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [input, setInput] = useState(navState?.initialPrompt ?? '');
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [lastRoutedModel, setLastRoutedModel] = useState<string | null>(null);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [activeProvider, setActiveProvider] = useState<ProviderIdentityInput>({ provider: 'gemini' });
  const [pendingTurn, setPendingTurn] = useState<{
    promptText: string;
    existingConvId?: string;
    skipUserPersist: boolean;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeConvId && data && data.conversations.length > 0) {
      setActiveConvId(data.conversations[0].id);
    }
  }, [data, activeConvId]);

  const activeMessages = useMemo(() => {
    if (!data || !activeConvId) return [];
    return data.messages.filter((m) => m.conversationId === activeConvId);
  }, [data, activeConvId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, streamingText]);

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
    setLastError(null);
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
    await deleteConversation(convId);
    if (activeConvId === convId) {
      const remaining = data.conversations.filter((c) => c.id !== convId);
      setActiveConvId(remaining[0]?.id ?? null);
    }
  };

  const executeCoachTurn = async (promptText: string, existingConvId?: string, skipUserPersist = false) => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt || isStreaming) return;

    setLastError(null);
    let convId = existingConvId ?? activeConvId;
    if (!convId) {
      convId = await startNewConversation();
    }

    const now = new Date().toISOString();
    const existingConv = data.conversations.find((c) => c.id === convId);
    const prevMsgs = data.messages.filter((m) => m.conversationId === convId);

    if (!skipUserPersist) {
      const userMsg: AIMessage = {
        id: `msg-${Date.now()}-u`,
        conversationId: convId,
        role: 'user',
        content: cleanPrompt,
        createdAt: now,
      };
      await saveMessage(userMsg);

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
      setInput('');
    }

    const historyTurns = [
      ...prevMsgs.map((m) => ({ role: m.role, content: m.content })),
      ...(skipUserPersist ? [] : [{ role: 'user' as const, content: cleanPrompt }]),
    ];

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);
    setStreamingText('');

    let accumulated = '';
    try {
      const response = await services.aiService.streamCoachConversation({
        coachingTone: data.preferences.coachingTone,
        coachContext: {
          profile: data.profile,
          privacy: data.preferences.aiPrivacy,
          habits: data.habits,
          habitLogs: data.habitLogs,
          goals: data.goals,
          milestones: data.milestones,
          tasks: data.tasks,
          reflections: data.reflections,
          workouts: data.workoutSessions,
          meals: data.meals,
        },
        messages: historyTurns,
        signal: controller.signal,
        onDelta: (chunk) => {
          accumulated += chunk;
          setStreamingText(accumulated);
        },
      });

      if (response.model) {
        setLastRoutedModel(response.model);
      }
      const finalText = response.text || accumulated;
      if (finalText.trim()) {
        await saveMessage({
          id: `msg-${Date.now()}-a`,
          conversationId: convId,
          role: 'assistant',
          content: finalText.trim(),
          followUpPrompts: [
            'Turn that into a 25-minute task for today',
            'What obstacle should I watch out for?',
          ],
          createdAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      if (err instanceof AIError && err.code === 'CANCELLED') {
        if (accumulated.trim()) {
          await saveMessage({
            id: `msg-${Date.now()}-a`,
            conversationId: convId,
            role: 'assistant',
            content: `${accumulated.trim()}\n\n*(Stopped)*`,
            createdAt: new Date().toISOString(),
          });
        }
      } else {
        setLastError(err instanceof Error ? err.message : 'Unable to reach AI Coach.');
      }
    } finally {
      setIsStreaming(false);
      setStreamingText('');
      abortRef.current = null;
    }
  };

  const runCoachTurn = async (promptText: string, existingConvId?: string, skipUserPersist = false) => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt || isStreaming) return;

    let identity: ProviderIdentityInput = { provider: 'gemini' };
    try {
      const cfg = await services.aiService.getConfig();
      identity = { provider: cfg.provider, customBaseUrl: cfg.custom.baseUrl };
    } catch {
      // Keep default identity label when offline or unhydrated
    }
    setActiveProvider(identity);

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

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Context-Aware Intelligence"
        title="AI Personal Coach"
        subtitle="Direct, practical coaching grounded in your recorded habits, goals, and reflections. Conversations stay saved locally on your device."
        actions={
          <Button onClick={startNewConversation}>
            <MessageSquarePlus className="w-4 h-4" />
            New Conversation
          </Button>
        }
      />

      <div className="grid lg:grid-cols-12 gap-5 min-h-[600px]">
        {/* Conversation Thread Rail */}
        <ChamferPanel as="aside" chamfer="md" className="lg:col-span-3 p-4 flex flex-col max-h-[660px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border-subtle)]">
            <p className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">
              Threads ({data.conversations.length})
            </p>
            <span className="font-mono text-[10px] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              {data.preferences.coachingTone}
            </span>
          </div>
          {data.conversations.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-4 leading-relaxed">
              Start a conversation to save your coaching threads locally.
            </p>
          ) : (
            <ul className="space-y-1 overflow-y-auto overscroll-contain flex-1">
              {data.conversations.map((conv) => {
                const isActive = conv.id === activeConvId;
                return (
                  <li
                    key={conv.id}
                    className={`group chamfer-xs p-2 transition-colors border ${
                      isActive
                        ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/45'
                        : 'border-transparent hover:bg-[var(--surface-subtle)]'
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
                          className="w-full text-xs px-2 py-1 border border-[var(--accent-primary)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]"
                        />
                        <button type="submit" aria-label="Save title" className="p-1 text-[var(--accent-primary)] cursor-pointer">
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveConvId(conv.id)}
                          className="text-left text-xs font-medium text-[var(--ink-primary)] truncate flex-1 cursor-pointer py-1"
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
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteConv(conv.id)}
                            aria-label={`Delete ${conv.title}`}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
        <ChamferPanel chamfer="md" brackets accentTop className="lg:col-span-9 flex flex-col max-h-[660px]">
          <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--ink-secondary)]">
              Meridian Coach Channel
            </span>
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              {isStreaming
                ? 'Receiving response...'
                : lastRoutedModel
                  ? `Routed: ${lastRoutedModel}`
                  : 'Automatic routing'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
            {activeMessages.length === 0 && !isStreaming ? (
              <div className="py-6 space-y-6">
                <EmptyState
                  title="What would you like clarity on today?"
                  description="Your coach receives only compact summaries relevant to your request and never modifies your local data without your approval."
                />
                <div className="grid sm:grid-cols-2 gap-3">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => runCoachTurn(prompt)}
                      className="text-left p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] hud-interactive text-xs text-[var(--ink-primary)] leading-relaxed transition-colors cursor-pointer"
                    >
                      {prompt}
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
                    <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)] mb-1">
                      {msg.role === 'user' ? data.profile.displayName : 'Meridian Coach'}
                    </span>
                    <div
                      className={`max-w-[88%] chamfer-sm px-4 py-3 ${
                        msg.role === 'user'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)]'
                          : 'bg-[var(--surface-canvas)] border border-[var(--border-subtle)] border-l-2 border-l-[var(--accent-primary)] text-[var(--ink-primary)]'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <p className="text-sm whitespace-pre-wrap font-medium">{msg.content}</p>
                      ) : (
                        <MarkdownView content={msg.content} />
                      )}
                    </div>

                    {msg.role === 'assistant' && (
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg)}
                          className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer px-1.5 py-1"
                        >
                          {copiedId === msg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          onClick={handleRegenerate}
                          disabled={isStreaming}
                          className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer px-1.5 py-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Regenerate
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddActionAsTask(msg.content.split('\n')[0] || 'Coaching follow-up')}
                          className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer px-1.5 py-1"
                        >
                          Save first point as Task
                        </button>
                      </div>
                    )}

                    {msg.role === 'assistant' && msg.followUpPrompts && msg.followUpPrompts.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {msg.followUpPrompts.map((fp) => (
                          <button
                            key={fp}
                            type="button"
                            disabled={isStreaming}
                            onClick={() => runCoachTurn(fp)}
                            className="text-xs px-3 py-1.5 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hud-interactive hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
                          >
                            {fp}
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                ))}

                {isStreaming && (
                  <article className="flex flex-col items-start">
                    <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--accent-primary)] mb-1">
                      Meridian Coach · Streaming
                    </span>
                    <div className="max-w-[88%] chamfer-sm px-4 py-3 bg-[var(--surface-canvas)] border border-[var(--accent-primary)]/50 border-l-2 border-l-[var(--accent-primary)]">
                      {streamingText ? (
                        <MarkdownView content={streamingText} />
                      ) : (
                        <p className="font-mono text-xs text-[var(--ink-muted)]">Synthesizing your recorded context...</p>
                      )}
                    </div>
                  </article>
                )}
              </>
            )}

            {lastError && (
              <ErrorState title="AI Coach request failed" message={lastError} onRetry={handleRegenerate} />
            )}
            <div ref={endRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runCoachTurn(input);
            }}
            className="p-4 border-t border-[var(--border-subtle)] flex items-end gap-2.5 bg-[var(--surface-subtle)]/40"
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
              placeholder="Ask for a daily check-in, habit feedback, or a calm plan..."
              aria-label="Message AI Personal Coach"
              className="flex-1 resize-none chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            {isStreaming ? (
              <Button variant="danger" onClick={stopGeneration} aria-label="Stop generation">
                <Square className="w-4 h-4" />
                Stop
              </Button>
            ) : (
              <Button type="submit" disabled={!input.trim()}>
                <Send className="w-4 h-4" />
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
    </div>
  );
};
