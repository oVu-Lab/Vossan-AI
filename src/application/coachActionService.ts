import { APP_CONFIG } from '../config/appConfig';
import {
  AIError,
  type AIChatTurn,
} from '../domain/aiContracts';
import {
  buildCoachActionCorrectionPrompt,
  buildCoachActionSystemPrompt,
} from '../domain/coachActionPrompt';
import {
  COACH_ACTION_REGISTRY,
  CoachActionItemSchema,
  describeCoachAction,
  isSupportedCoachActionType,
  parseCoachActionEnvelopeStrict,
  type CoachActionEnvelope,
  type CoachActionItem,
  type CoachActionType,
} from '../domain/coachActionSchemas';
import { getDateKeyInTimezone, getDefaultTimezone, resolveTimezone, toDateKey } from '../domain/dates';
import type {
  CoachActionProposalRecord,
  Goal,
  GoalMilestone,
  Habit,
  Task,
} from '../domain/types';
import {
  buildGoalRecord,
  buildHabitRecord,
  buildMilestoneRecord,
  buildTaskRecord,
  mergeFocusSettings,
  normalizeComparableTitle,
  normalizeHabitSchedule,
  resolveGoalTargetDate,
} from '../domain/workspaceBuilders';
import type { AIService, CoachTurnPhase } from './aiService';
import { buildDecisionClassificationInput } from './contextBuilders';
import type { PersonalContextEngine } from './personalContextEngine';
import type {
  ActionExecutionRequest,
  AppDataSnapshot,
  BatchActionExecutionResult,
  CoachStructuredReplyResult,
  MeridianRepository,
  PersonalContextBudgetConfig,
  PersonalContextSelectionResult,
  SingleActionExecutionResult,
  XPServicePort,
} from './ports';

export type {
  ActionExecutionRequest,
  BatchActionExecutionResult,
  CoachStructuredReplyResult,
  SingleActionExecutionResult,
} from './ports';

/**
 * Structured AI Coach & Safe Action Execution Engine (L1 Application).
 *
 * Extends the exact AI Personal Calibration pipeline:
 * 1. Personal Context Engine retrieves relevant local data from IndexedDB.
 * 2. AI generates structured JSON via `AIService.generateCoachStructuredTurn`.
 * 3. Shared `parseStrictJsonWithSchema` (`parseCoachActionEnvelopeStrict`) parses & validates via Zod.
 * 4. Controlled single correction retry if strict JSON validation fails (reusing Calibration pattern).
 * 5. Reference existence, ownership, and duplicate rules are verified against live IndexedDB state.
 * 6. Proposals are presented to the user — NEVER executed automatically.
 * 7. Only user-confirmed actions execute via existing `MeridianRepository` methods with
 *    persistent idempotency keys and explicit destructive-action confirmation guards.
 */

const MAX_PERSISTED_EXECUTED_ACTION_IDS = 300;
const PRIMARY_OWNER_ID = 'primary' as const;

interface ReferenceValidationOutcome {
  ok: boolean;
  errorCode?: SingleActionExecutionResult['errorCode'];
  message?: string;
}

function formatConversationPrompt(
  turns: AIChatTurn[],
  maxTurns: number = APP_CONFIG.ai.contextEngine.maxCoachHistoryTurns,
): string {
  const sliced = turns.slice(-Math.max(1, maxTurns));
  const lines: string[] = ['CONVERSATION HISTORY:'];
  for (const turn of sliced) {
    lines.push(`${turn.role === 'user' ? 'User' : 'Meridian Coach'}: ${turn.content}`);
  }
  lines.push('');
  lines.push(
    'Respond to the latest User message using the Personal Context above. Return ONLY raw JSON matching schemaVersion "1.0".',
  );
  return lines.join('\n');
}

/**
 * Incrementally extracts and JSON-unescapes the visible `response.text` prose from a
 * streaming structured Coach JSON envelope so the UI displays incremental prose tokens
 * without ever leaking raw JSON syntax or incomplete escape sequences.
 */
export function extractStreamingCoachReplyText(rawJsonBuffer: string): string {
  const match = /"response"\s*:\s*\{[\s\S]*?"text"\s*:\s*"/.exec(rawJsonBuffer);
  if (!match) return '';
  let i = match.index + match[0].length;
  let out = '';
  while (i < rawJsonBuffer.length) {
    const ch = rawJsonBuffer[i];
    if (ch === '"') {
      break;
    }
    if (ch === '\\') {
      if (i + 1 >= rawJsonBuffer.length) {
        break;
      }
      const next = rawJsonBuffer[i + 1];
      switch (next) {
        case '"':
          out += '"';
          i += 2;
          break;
        case '\\':
          out += '\\';
          i += 2;
          break;
        case '/':
          out += '/';
          i += 2;
          break;
        case 'b':
          out += '\b';
          i += 2;
          break;
        case 'f':
          out += '\f';
          i += 2;
          break;
        case 'n':
          out += '\n';
          i += 2;
          break;
        case 'r':
          out += '\r';
          i += 2;
          break;
        case 't':
          out += '\t';
          i += 2;
          break;
        case 'u': {
          if (i + 5 >= rawJsonBuffer.length) {
            return out;
          }
          const hex = rawJsonBuffer.slice(i + 2, i + 6);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            out += String.fromCharCode(parseInt(hex, 16));
            i += 6;
          } else {
            out += 'u';
            i += 2;
          }
          break;
        }
        default:
          out += next;
          i += 2;
          break;
      }
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

function buildDeterministicIdempotencyKey(
  messageId: string,
  index: number,
  action: CoachActionItem,
): string {
  const slug = action.actionId ? action.actionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : `idx${index}`;
  return `coachact:${messageId}:${index}:${action.type}:${slug}`;
}

export class CoachActionService {
  private readonly nowProvider: () => number;
  private readonly xpService?: XPServicePort;
  private readonly inFlightKeys = new Set<string>();

  constructor(
    private readonly repository: MeridianRepository,
    private readonly aiService: AIService,
    private readonly contextEngine: PersonalContextEngine,
    options?: { now?: () => number; xpService?: XPServicePort },
  ) {
    this.nowProvider = options?.now ?? (() => Date.now());
    this.xpService = options?.xpService;
  }

  /**
   * Runs one full AI Coach turn:
   * - Loads local IndexedDB snapshot via repository
   * - Runs Decision 1 classification + Personal Context Engine selection
   * - Calls AI for structured JSON envelope
   * - Validates strictly with Zod (with at most 1 controlled correction retry)
   * - Validates references, ownership, and duplicates without mutating the database
   */
  async runCoachTurn(params: {
    conversationId: string;
    messageId: string;
    userMessage: string;
    historyTurns: AIChatTurn[];
    todayKey?: string;
    contextBudget?: PersonalContextBudgetConfig;
    onPhaseChange?: (phase: CoachTurnPhase) => void;
    onDelta?: (visibleTextSoFar: string) => void;
    onResetStream?: (info: { failedModel: string; reason: string }) => void;
    signal?: AbortSignal;
  }): Promise<CoachStructuredReplyResult> {
    const cleanMessage = params.userMessage.trim();
    if (!cleanMessage) {
      throw new AIError('INVALID_INPUT', 'Please enter a message for the AI Coach.', false);
    }
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Request was cancelled.', false);
    }

    params.onPhaseChange?.('selecting_context');
    const snapshot = await this.repository.loadAll();
    const configuredTz = resolveTimezone(snapshot.preferences.timeZone ?? getDefaultTimezone());
    const todayKey = params.todayKey ?? getDateKeyInTimezone(new Date(this.nowProvider()), configuredTz);

    const turnsWithLatest: AIChatTurn[] =
      params.historyTurns.length > 0 &&
      params.historyTurns[params.historyTurns.length - 1].role === 'user' &&
      params.historyTurns[params.historyTurns.length - 1].content.trim() === cleanMessage
        ? params.historyTurns
        : [...params.historyTurns, { role: 'user', content: cleanMessage }];

    const classificationInput = buildDecisionClassificationInput({
      currentMessage: cleanMessage,
      historyTurns: turnsWithLatest,
      privacy: snapshot.preferences.aiPrivacy,
      profile: snapshot.profile,
      goals: snapshot.goals,
      habits: snapshot.habits,
      tasks: snapshot.tasks,
      reflections: snapshot.reflections,
      workouts: snapshot.workoutSessions,
      meals: snapshot.meals,
    });

    let capturedContext: PersonalContextSelectionResult | null = null;
    let lastSystemInstruction = '';
    let lastPrompt = '';
    let rawStreamBuffer = '';
    let lastVisibleStreamText = '';

    const firstResponse = await this.aiService.generateCoachStructuredTurn({
      capabilityId: 'personal_coach_chat',
      classificationInput,
      messages: turnsWithLatest,
      onPhaseChange: params.onPhaseChange,
      onResetStream: (info) => {
        rawStreamBuffer = '';
        lastVisibleStreamText = '';
        params.onResetStream?.(info);
      },
      onDelta: params.onDelta
        ? (chunk: string) => {
            rawStreamBuffer += chunk;
            const visible = extractStreamingCoachReplyText(rawStreamBuffer);
            if (visible && visible !== lastVisibleStreamText) {
              lastVisibleStreamText = visible;
              params.onDelta!(visible);
            }
          }
        : undefined,
      signal: params.signal,
      buildSystemAndPrompt: (decisionContextPlan, guidance) => {
        const selection = this.contextEngine.selectContextFromSnapshot(snapshot, {
          userMessage: cleanMessage,
          conversationId: params.conversationId,
          recentTurns: turnsWithLatest,
          decisionContextPlan,
          todayKey,
          budget: params.contextBudget,
        });
        capturedContext = selection;
        lastSystemInstruction = buildCoachActionSystemPrompt({
          tone: snapshot.preferences.coachingTone,
          todayDateKey: todayKey,
          contextBlock: selection.contextBlock,
          calibrationPromptVersion: selection.calibrationReference.promptVersion,
          responseStyle: guidance?.responseStyle,
          intent: guidance?.intent,
        });
        lastPrompt = formatConversationPrompt(turnsWithLatest, decisionContextPlan.maxHistoryTurns);
        return {
          systemInstruction: lastSystemInstruction,
          prompt: lastPrompt,
        };
      },
    });

    const contextSelection =
      capturedContext ??
      this.contextEngine.selectContextFromSnapshot(snapshot, {
        userMessage: cleanMessage,
        conversationId: params.conversationId,
        recentTurns: turnsWithLatest,
        todayKey,
        budget: params.contextBudget,
      });

    params.onPhaseChange?.('validating');
    let envelope: CoachActionEnvelope | null = null;
    let retriedCorrection = false;
    let finalModel = firstResponse.model;

    const firstCheck = parseCoachActionEnvelopeStrict(firstResponse.text);
    if (firstCheck.ok && firstCheck.data) {
      envelope = firstCheck.data;
    } else {
      if (params.signal?.aborted) {
        throw new AIError('CANCELLED', 'Request was cancelled.', false);
      }
      // Controlled single correction retry (exact same invariant as CalibrationService)
      retriedCorrection = true;
      params.onPhaseChange?.('correcting');
      const correctionPrompt = [
        lastPrompt,
        '',
        buildCoachActionCorrectionPrompt(
          firstResponse.text,
          firstCheck.errorSummary ?? 'Malformed structured coach JSON output.',
        ),
      ].join('\n');

      const secondResponse = await this.aiService.generateRawJson({
        capabilityId: 'personal_coach_chat',
        complexityOverride: firstResponse.coachRouting.selectedComplexity,
        systemInstruction: lastSystemInstruction,
        prompt: correctionPrompt,
        signal: params.signal,
      });
      finalModel = secondResponse.model || finalModel;

      params.onPhaseChange?.('validating');
      const secondCheck = parseCoachActionEnvelopeStrict(secondResponse.text);
      if (secondCheck.ok && secondCheck.data) {
        envelope = secondCheck.data;
      } else if (!secondResponse.text.trim()) {
        throw new AIError(
          'EMPTY_RESPONSE',
          'The AI returned no response. Your message is preserved so you can try again.',
          true,
        );
      } else {
        throw new AIError(
          'INVALID_RESPONSE',
          'The AI response was incomplete or malformed. Your message is preserved and no workspace changes were made.',
          true,
        );
      }
    }

    const proposals = this.buildValidatedProposals({
      envelope,
      snapshot,
      messageId: params.messageId,
      todayKey,
    });

    return {
      responseText: envelope.response.text,
      followUpPrompts:
        envelope.response.followUpPrompts && envelope.response.followUpPrompts.length > 0
          ? envelope.response.followUpPrompts
          : proposals.length > 0
            ? ['Adjust any of the proposed details', 'Explain why this fits my current pace']
            : ['Turn that into a concrete plan for today', 'What obstacle should I watch for?'],
      proposals,
      contextSelection,
      model: finalModel,
      coachRouting: firstResponse.coachRouting,
      retriedCorrection,
    };
  }

  /**
   * Converts Zod-validated envelope actions into UI-ready `CoachActionProposalRecord[]`,
   * performing reference existence, ownership, and duplicate checks upfront without
   * mutating IndexedDB.
   */
  buildValidatedProposals(params: {
    envelope: CoachActionEnvelope;
    snapshot: AppDataSnapshot;
    messageId: string;
    todayKey?: string;
    ownerId?: string;
  }): CoachActionProposalRecord[] {
    const todayKey = params.todayKey ?? toDateKey();
    const ownerId = params.ownerId ?? PRIMARY_OWNER_ID;

    return params.envelope.actions.map((action, index) => {
      const registry = COACH_ACTION_REGISTRY[action.type];
      const idempotencyKey = buildDeterministicIdempotencyKey(params.messageId, index, action);
      const check = this.validateActionAgainstSnapshot(action, params.snapshot, todayKey, ownerId);

      return {
        id: `${params.messageId}-act-${index}`,
        idempotencyKey,
        type: action.type,
        domain: registry.domain,
        label: registry.label,
        summary: describeCoachAction(action),
        riskLevel: registry.riskLevel,
        requiresConfirmation: true, // Always require confirmation regardless of AI flag
        payload: structuredClone(action.payload) as Record<string, unknown>,
        status: check.ok ? 'pending' : 'invalid',
        validationError: check.ok ? undefined : check.message,
      };
    });
  }

  /**
   * Validates ownership, referenced record existence, and duplicate prevention against
   * a live `AppDataSnapshot`.
   */
  validateActionAgainstSnapshot(
    action: CoachActionItem,
    snapshot: AppDataSnapshot,
    todayKey: string,
    ownerId: string = PRIMARY_OWNER_ID,
  ): ReferenceValidationOutcome {
    if (ownerId !== snapshot.profile.id) {
      return {
        ok: false,
        errorCode: 'OWNERSHIP_MISMATCH',
        message: 'Workspace ownership verification failed for this action.',
      };
    }

    switch (action.type) {
      case 'create_goal': {
        const targetNorm = normalizeComparableTitle(action.payload.title);
        const dup = snapshot.goals.find(
          (g) => g.status !== 'completed' && normalizeComparableTitle(g.title) === targetNorm,
        );
        if (dup) {
          return {
            ok: false,
            errorCode: 'DUPLICATE_RECORD',
            message: `An active goal named "${dup.title}" already exists (id: ${dup.id}).`,
          };
        }
        return { ok: true };
      }

      case 'update_goal': {
        const goal = snapshot.goals.find((g) => g.id === action.payload.goalId);
        if (!goal) {
          return {
            ok: false,
            errorCode: 'RECORD_NOT_FOUND',
            message: `Referenced goal "${action.payload.goalId}" does not exist in your workspace.`,
          };
        }
        return { ok: true };
      }

      case 'delete_goal': {
        const goal = snapshot.goals.find((g) => g.id === action.payload.goalId);
        if (!goal) {
          return {
            ok: false,
            errorCode: 'RECORD_NOT_FOUND',
            message: `Referenced goal "${action.payload.goalId}" does not exist in your workspace.`,
          };
        }
        return { ok: true };
      }

      case 'create_milestone': {
        const goal = snapshot.goals.find((g) => g.id === action.payload.goalId);
        if (!goal) {
          return {
            ok: false,
            errorCode: 'RECORD_NOT_FOUND',
            message: `Referenced goal "${action.payload.goalId}" does not exist in your workspace.`,
          };
        }
        const normTitle = normalizeComparableTitle(action.payload.title);
        const dup = snapshot.milestones.find(
          (m) => m.goalId === goal.id && normalizeComparableTitle(m.title) === normTitle,
        );
        if (dup) {
          return {
            ok: false,
            errorCode: 'DUPLICATE_RECORD',
            message: `Milestone "${dup.title}" already exists on goal "${goal.title}".`,
          };
        }
        return { ok: true };
      }

      case 'update_milestone': {
        const ms = snapshot.milestones.find((m) => m.id === action.payload.milestoneId);
        if (!ms) {
          return {
            ok: false,
            errorCode: 'RECORD_NOT_FOUND',
            message: `Referenced milestone "${action.payload.milestoneId}" does not exist in your workspace.`,
          };
        }
        if (action.payload.goalId && ms.goalId !== action.payload.goalId) {
          return {
            ok: false,
            errorCode: 'OWNERSHIP_MISMATCH',
            message: `Milestone "${ms.id}" does not belong to goal "${action.payload.goalId}".`,
          };
        }
        const parentGoal = snapshot.goals.find((g) => g.id === ms.goalId);
        if (!parentGoal) {
          return {
            ok: false,
            errorCode: 'RECORD_NOT_FOUND',
            message: `Parent goal "${ms.goalId}" for milestone "${ms.id}" no longer exists.`,
          };
        }
        return { ok: true };
      }

      case 'create_habit': {
        const normTitle = normalizeComparableTitle(action.payload.title);
        const dup = snapshot.habits.find(
          (h) => !h.archived && normalizeComparableTitle(h.name) === normTitle,
        );
        if (dup) {
          return {
            ok: false,
            errorCode: 'DUPLICATE_RECORD',
            message: `An active habit named "${dup.name}" already exists (id: ${dup.id}).`,
          };
        }
        return { ok: true };
      }

      case 'update_habit':
      case 'archive_habit':
      case 'update_habit_schedule': {
        const habit = snapshot.habits.find((h) => h.id === action.payload.habitId);
        if (!habit) {
          return {
            ok: false,
            errorCode: 'RECORD_NOT_FOUND',
            message: `Referenced habit "${action.payload.habitId}" does not exist in your workspace.`,
          };
        }
        return { ok: true };
      }

      case 'create_plan': {
        if (action.payload.goalId) {
          const goal = snapshot.goals.find((g) => g.id === action.payload.goalId);
          if (!goal) {
            return {
              ok: false,
              errorCode: 'RECORD_NOT_FOUND',
              message: `Linked goal "${action.payload.goalId}" does not exist in your workspace.`,
            };
          }
        }
        const targetDate = action.payload.date ?? todayKey;
        const normTitle = normalizeComparableTitle(action.payload.title);
        const dup = snapshot.tasks.find(
          (t) =>
            t.date === targetDate &&
            t.block === action.payload.block &&
            normalizeComparableTitle(t.title) === normTitle,
        );
        if (dup) {
          return {
            ok: false,
            errorCode: 'DUPLICATE_RECORD',
            message: `Plan item "${dup.title}" is already scheduled on ${targetDate} (${dup.block}).`,
          };
        }
        return { ok: true };
      }

      case 'update_plan': {
        const task = snapshot.tasks.find((t) => t.id === action.payload.planId);
        if (!task) {
          return {
            ok: false,
            errorCode: 'RECORD_NOT_FOUND',
            message: `Referenced plan item "${action.payload.planId}" does not exist in your workspace.`,
          };
        }
        if (action.payload.goalId) {
          const goal = snapshot.goals.find((g) => g.id === action.payload.goalId);
          if (!goal) {
            return {
              ok: false,
              errorCode: 'RECORD_NOT_FOUND',
              message: `Linked goal "${action.payload.goalId}" does not exist in your workspace.`,
            };
          }
        }
        return { ok: true };
      }

      case 'reschedule_plan':
      case 'complete_plan_item': {
        const task = snapshot.tasks.find((t) => t.id === action.payload.planId);
        if (!task) {
          return {
            ok: false,
            errorCode: 'RECORD_NOT_FOUND',
            message: `Referenced plan item "${action.payload.planId}" does not exist in your workspace.`,
          };
        }
        return { ok: true };
      }

      case 'update_focus_settings':
      case 'update_confirmed_preferences':
        return { ok: true };
    }
  }

  /**
   * Executes a single user-confirmed action proposal through existing Meridian repository
   * operations. Enforces:
   * - Explicit user confirmation (`userConfirmed === true`)
   * - Explicit destructive confirmation for `delete_goal` / `archive_habit`
   * - Supported action type registry lookup
   * - Fresh Zod payload validation
   * - In-flight & persistent IndexedDB idempotency deduplication
   * - Live record reference, ownership, and duplicate validation
   * - Never claims success before IndexedDB write confirms
   */
  async executeConfirmedAction(
    request: ActionExecutionRequest,
    todayKey: string = toDateKey(),
  ): Promise<{ result: SingleActionExecutionResult; snapshot: AppDataSnapshot }> {
    const { proposal, userConfirmed, destructiveConfirmed, ownerId = PRIMARY_OWNER_ID } = request;

    if (!userConfirmed) {
      const snapshot = await this.repository.loadAll();
      return {
        result: {
          proposalId: proposal.id,
          idempotencyKey: proposal.idempotencyKey,
          type: proposal.type,
          status: 'rejected',
          errorCode: 'CONFIRMATION_REQUIRED',
          message: 'Action was not executed because explicit user confirmation is required.',
          affectedRecordIds: [],
        },
        snapshot,
      };
    }

    if (!isSupportedCoachActionType(proposal.type)) {
      const snapshot = await this.repository.loadAll();
      return {
        result: {
          proposalId: proposal.id,
          idempotencyKey: proposal.idempotencyKey,
          type: proposal.type,
          status: 'failed',
          errorCode: 'UNSUPPORTED_ACTION',
          message: `Action type "${proposal.type}" is not supported by Meridian's action registry.`,
          affectedRecordIds: [],
        },
        snapshot,
      };
    }

    const registryEntry = COACH_ACTION_REGISTRY[proposal.type];
    if (registryEntry.riskLevel === 'destructive' && !destructiveConfirmed) {
      const snapshot = await this.repository.loadAll();
      return {
        result: {
          proposalId: proposal.id,
          idempotencyKey: proposal.idempotencyKey,
          type: proposal.type,
          status: 'failed',
          errorCode: 'DESTRUCTIVE_CONFIRMATION_REQUIRED',
          message: `"${registryEntry.label}" is a destructive action and requires explicit secondary confirmation.`,
          affectedRecordIds: [],
        },
        snapshot,
      };
    }

    // Re-validate strictly with Zod before touching IndexedDB
    const parsedAction = CoachActionItemSchema.safeParse({
      type: proposal.type,
      payload: proposal.payload,
      summary: proposal.summary,
      requiresConfirmation: true,
    });
    if (!parsedAction.success) {
      const issues = parsedAction.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join('.') || 'payload'}: ${i.message}`)
        .join('; ');
      const snapshot = await this.repository.loadAll();
      return {
        result: {
          proposalId: proposal.id,
          idempotencyKey: proposal.idempotencyKey,
          type: proposal.type,
          status: 'failed',
          errorCode: 'VALIDATION_ERROR',
          message: `Action payload failed validation: ${issues}`,
          affectedRecordIds: [],
        },
        snapshot,
      };
    }

    // Prevent concurrent double-click races in-memory
    if (this.inFlightKeys.has(proposal.idempotencyKey)) {
      const snapshot = await this.repository.loadAll();
      return {
        result: {
          proposalId: proposal.id,
          idempotencyKey: proposal.idempotencyKey,
          type: proposal.type,
          status: 'skipped_duplicate',
          errorCode: 'ALREADY_EXECUTED',
          message: 'This action is already being applied.',
          affectedRecordIds: [],
        },
        snapshot,
      };
    }

    this.inFlightKeys.add(proposal.idempotencyKey);
    try {
      const snapshot = await this.repository.loadAll();
      const executedSet = new Set(snapshot.preferences.executedCoachActionIds ?? []);

      if (executedSet.has(proposal.idempotencyKey)) {
        return {
          result: {
            proposalId: proposal.id,
            idempotencyKey: proposal.idempotencyKey,
            type: proposal.type,
            status: 'skipped_duplicate',
            errorCode: 'ALREADY_EXECUTED',
            message: 'This action was already executed previously (idempotency guard).',
            affectedRecordIds: proposal.affectedRecordIds ?? [],
          },
          snapshot,
        };
      }

      const refCheck = this.validateActionAgainstSnapshot(
        parsedAction.data,
        snapshot,
        todayKey,
        ownerId,
      );
      if (!refCheck.ok) {
        return {
          result: {
            proposalId: proposal.id,
            idempotencyKey: proposal.idempotencyKey,
            type: proposal.type,
            status: 'failed',
            errorCode: refCheck.errorCode,
            message: refCheck.message ?? 'Action reference check failed.',
            affectedRecordIds: [],
          },
          snapshot,
        };
      }

      const nowMs = this.nowProvider();
      const nowIso = new Date(nowMs).toISOString();
      const outcome = await this.dispatchToExistingServices(
        parsedAction.data,
        snapshot,
        proposal.idempotencyKey,
        todayKey,
        nowIso,
        nowMs,
      );

      // Persist idempotency key ONLY after repository execution succeeds
      const freshAfterWrite = await this.repository.loadAll();
      const nextExecutedIds = Array.from(
        new Set([...(freshAfterWrite.preferences.executedCoachActionIds ?? []), proposal.idempotencyKey]),
      ).slice(-MAX_PERSISTED_EXECUTED_ACTION_IDS);

      await this.repository.savePreferences({
        ...freshAfterWrite.preferences,
        executedCoachActionIds: nextExecutedIds,
        updatedAt: nowIso,
      });

      const finalSnapshot = await this.repository.loadAll();
      return {
        result: {
          proposalId: proposal.id,
          idempotencyKey: proposal.idempotencyKey,
          type: proposal.type,
          status: 'executed',
          message: outcome.message,
          affectedRecordIds: outcome.affectedRecordIds,
          executedAt: nowIso,
        },
        snapshot: finalSnapshot,
      };
    } catch (err) {
      const snapshot = await this.repository.loadAll();
      return {
        result: {
          proposalId: proposal.id,
          idempotencyKey: proposal.idempotencyKey,
          type: proposal.type,
          status: 'failed',
          errorCode: 'EXECUTION_FAILED',
          message: err instanceof Error ? err.message : 'Database execution failed.',
          affectedRecordIds: [],
        },
        snapshot,
      };
    } finally {
      this.inFlightKeys.delete(proposal.idempotencyKey);
    }
  }

  /**
   * Executes multiple user-confirmed proposals sequentially, tracking per-action results
   * and isolating partial failures so unrelated records and valid sibling actions remain safe.
   */
  async executeConfirmedBatch(
    requests: ActionExecutionRequest[],
    todayKey: string = toDateKey(),
  ): Promise<BatchActionExecutionResult> {
    const results: SingleActionExecutionResult[] = [];
    let succeededCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    for (const req of requests) {
      const { result } = await this.executeConfirmedAction(req, todayKey);
      results.push(result);
      if (result.status === 'executed') succeededCount += 1;
      else if (result.status === 'skipped_duplicate') skippedCount += 1;
      else failedCount += 1;
    }

    const snapshot = await this.repository.loadAll();
    return {
      results,
      succeededCount,
      failedCount,
      skippedCount,
      snapshot,
    };
  }

  /**
   * Marks a proposal as rejected by the user without mutating any workspace records.
   */
  rejectProposal(proposal: CoachActionProposalRecord): CoachActionProposalRecord {
    return {
      ...proposal,
      status: 'rejected',
      resultMessage: 'Rejected by user — no workspace changes applied.',
      decidedAt: new Date(this.nowProvider()).toISOString(),
    };
  }

  private async dispatchToExistingServices(
    action: CoachActionItem,
    snapshot: AppDataSnapshot,
    idempotencyKey: string,
    todayKey: string,
    nowIso: string,
    nowMs: number,
  ): Promise<{ message: string; affectedRecordIds: string[] }> {
    // Deterministic suffix derived from idempotencyKey so retries cannot mint colliding random IDs
    const keyTag = idempotencyKey.replace(/[^a-zA-Z0-9]/g, '').slice(-12);

    switch (action.type) {
      case 'create_goal': {
        const goalId = `goal-ai-${nowMs}-${keyTag}`;
        const goal: Goal = buildGoalRecord({
          id: goalId,
          title: action.payload.title,
          description: action.payload.description,
          category: action.payload.category,
          horizon: action.payload.horizon,
          priority: action.payload.priority,
          targetDate: action.payload.targetDate,
          notes: action.payload.notes ?? 'Created via AI Coach after your confirmation.',
          todayKey,
          nowIso,
        });
        await this.repository.upsertGoal(goal);
        const affected = [goalId];
        if (action.payload.milestones && action.payload.milestones.length > 0) {
          for (let i = 0; i < action.payload.milestones.length; i += 1) {
            const ms = action.payload.milestones[i];
            const msId = `ms-ai-${nowMs}-${keyTag}-${i + 1}`;
            await this.repository.upsertMilestone(
              buildMilestoneRecord({
                id: msId,
                goalId,
                title: ms.title,
                dueDate: ms.dueDate,
                order: i,
                completed: false,
              }),
            );
            affected.push(msId);
          }
        }
        return {
          message: `Created goal "${goal.title}"${action.payload.milestones?.length ? ` with ${action.payload.milestones.length} milestone(s)` : ''}.`,
          affectedRecordIds: affected,
        };
      }

      case 'update_goal': {
        const existing = snapshot.goals.find((g) => g.id === action.payload.goalId)!;
        const nextHorizon = action.payload.horizon ?? existing.horizon;
        const updated: Goal = {
          ...existing,
          ...(action.payload.title !== undefined ? { title: action.payload.title } : {}),
          ...(action.payload.description !== undefined ? { description: action.payload.description } : {}),
          ...(action.payload.category !== undefined ? { category: action.payload.category } : {}),
          ...(action.payload.horizon !== undefined ? { horizon: action.payload.horizon } : {}),
          ...(action.payload.priority !== undefined ? { priority: action.payload.priority } : {}),
          ...(action.payload.status !== undefined ? { status: action.payload.status } : {}),
          ...(action.payload.targetDate !== undefined
            ? { targetDate: resolveGoalTargetDate(action.payload.targetDate, nextHorizon, todayKey) }
            : {}),
          ...(action.payload.notes !== undefined ? { notes: action.payload.notes } : {}),
          updatedAt: nowIso,
        };
        if (this.xpService) {
          await this.xpService.saveGoal(updated, new Date(nowMs));
        } else {
          await this.repository.upsertGoal(updated);
        }
        return {
          message: `Updated goal "${updated.title}".`,
          affectedRecordIds: [updated.id],
        };
      }

      case 'delete_goal': {
        const existing = snapshot.goals.find((g) => g.id === action.payload.goalId)!;
        if (this.xpService) {
          await this.xpService.deleteGoal(existing.id, new Date(nowMs));
        } else {
          await this.repository.deleteGoal(existing.id);
        }
        return {
          message: `Deleted goal "${existing.title}" and its milestones.`,
          affectedRecordIds: [existing.id],
        };
      }

      case 'create_milestone': {
        const goal = snapshot.goals.find((g) => g.id === action.payload.goalId)!;
        const existingCount = snapshot.milestones.filter((m) => m.goalId === goal.id).length;
        const msId = `ms-ai-${nowMs}-${keyTag}`;
        const ms: GoalMilestone = buildMilestoneRecord({
          id: msId,
          goalId: goal.id,
          title: action.payload.title,
          dueDate: action.payload.dueDate,
          order: existingCount,
          completed: false,
        });
        await this.repository.upsertMilestone(ms);
        return {
          message: `Added milestone "${ms.title}" to goal "${goal.title}".`,
          affectedRecordIds: [msId],
        };
      }

      case 'update_milestone': {
        const existing = snapshot.milestones.find((m) => m.id === action.payload.milestoneId)!;
        const updated: GoalMilestone = {
          ...existing,
          ...(action.payload.title !== undefined ? { title: action.payload.title } : {}),
          ...(action.payload.completed !== undefined ? { completed: action.payload.completed } : {}),
          ...(action.payload.dueDate !== undefined ? { dueDate: action.payload.dueDate ?? undefined } : {}),
        };
        await this.repository.upsertMilestone(updated);
        if (this.xpService && action.payload.completed !== undefined) {
          await this.xpService.toggleMilestone(updated.id, action.payload.completed, new Date(nowMs));
        }
        return {
          message: `Updated milestone "${updated.title}".`,
          affectedRecordIds: [updated.id],
        };
      }

      case 'create_habit': {
        const habitId = `hab-ai-${nowMs}-${keyTag}`;
        const habit: Habit = buildHabitRecord({
          id: habitId,
          title: action.payload.title,
          description: action.payload.description,
          category: action.payload.category,
          frequencyType: action.payload.frequencyType,
          selectedWeekdays: action.payload.selectedWeekdays,
          weeklyTarget: action.payload.weeklyTarget,
          targetValue: action.payload.targetValue,
          unit: action.payload.unit,
          preferredTime: action.payload.preferredTime,
          notes: action.payload.notes ?? 'Created via AI Coach after your confirmation.',
          styleIndex: snapshot.habits.length,
          todayKey,
          nowIso,
        });
        await this.repository.upsertHabit(habit);
        return {
          message: `Created habit "${habit.name}" (${habit.frequencyType.replace('_', ' ')}).`,
          affectedRecordIds: [habitId],
        };
      }

      case 'update_habit': {
        const existing = snapshot.habits.find((h) => h.id === action.payload.habitId)!;
        const updated: Habit = {
          ...existing,
          ...(action.payload.title !== undefined ? { name: action.payload.title } : {}),
          ...(action.payload.description !== undefined ? { description: action.payload.description } : {}),
          ...(action.payload.category !== undefined ? { category: action.payload.category } : {}),
          ...(action.payload.targetValue !== undefined ? { targetValue: action.payload.targetValue } : {}),
          ...(action.payload.unit !== undefined ? { unit: action.payload.unit } : {}),
          ...(action.payload.paused !== undefined ? { paused: action.payload.paused } : {}),
          ...(action.payload.notes !== undefined ? { notes: action.payload.notes } : {}),
          updatedAt: nowIso,
        };
        await this.repository.upsertHabit(updated);
        return {
          message: `Updated habit "${updated.name}".`,
          affectedRecordIds: [updated.id],
        };
      }

      case 'archive_habit': {
        const existing = snapshot.habits.find((h) => h.id === action.payload.habitId)!;
        const archived = action.payload.archived ?? true;
        const updated: Habit = {
          ...existing,
          archived,
          updatedAt: nowIso,
        };
        await this.repository.upsertHabit(updated);
        return {
          message: `${archived ? 'Archived' : 'Restored'} habit "${updated.name}".`,
          affectedRecordIds: [updated.id],
        };
      }

      case 'update_habit_schedule': {
        const existing = snapshot.habits.find((h) => h.id === action.payload.habitId)!;
        const normalized = normalizeHabitSchedule({
          frequencyType: action.payload.frequencyType,
          selectedWeekdays: action.payload.selectedWeekdays,
          weeklyTarget: action.payload.weeklyTarget,
        });
        const updated: Habit = {
          ...existing,
          frequencyType: normalized.frequencyType,
          selectedWeekdays: normalized.selectedWeekdays,
          weeklyTarget: normalized.weeklyTarget,
          ...(action.payload.preferredTime !== undefined
            ? { reminderTime: action.payload.preferredTime ?? undefined }
            : {}),
          updatedAt: nowIso,
        };
        await this.repository.upsertHabit(updated);
        return {
          message: `Updated schedule for "${updated.name}" (${updated.frequencyType.replace('_', ' ')}, ${updated.weeklyTarget}x/week).`,
          affectedRecordIds: [updated.id],
        };
      }

      case 'create_plan': {
        const taskId = `task-ai-${nowMs}-${keyTag}`;
        const date = action.payload.date ?? todayKey;
        const blockCount = snapshot.tasks.filter(
          (t) => t.date === date && t.block === action.payload.block,
        ).length;
        const task: Task = buildTaskRecord({
          id: taskId,
          title: action.payload.title,
          notes: action.payload.notes ?? 'Planned via AI Coach after your confirmation.',
          date,
          block: action.payload.block,
          priority: action.payload.priority,
          category: action.payload.category,
          estimatedMinutes: action.payload.estimatedMinutes,
          recurrence: action.payload.recurrence,
          goalId: action.payload.goalId ?? undefined,
          order: blockCount,
          nowIso,
        });
        await this.repository.upsertTask(task);
        return {
          message: `Scheduled "${task.title}" on ${task.date} (${task.block}).`,
          affectedRecordIds: [taskId],
        };
      }

      case 'update_plan': {
        const existing = snapshot.tasks.find((t) => t.id === action.payload.planId)!;
        const updated: Task = {
          ...existing,
          ...(action.payload.title !== undefined ? { title: action.payload.title } : {}),
          ...(action.payload.notes !== undefined ? { notes: action.payload.notes } : {}),
          ...(action.payload.block !== undefined ? { block: action.payload.block } : {}),
          ...(action.payload.priority !== undefined ? { priority: action.payload.priority } : {}),
          ...(action.payload.category !== undefined ? { category: action.payload.category } : {}),
          ...(action.payload.estimatedMinutes !== undefined
            ? { estimatedMinutes: action.payload.estimatedMinutes }
            : {}),
          ...(action.payload.recurrence !== undefined ? { recurrence: action.payload.recurrence } : {}),
          ...(action.payload.goalId !== undefined ? { goalId: action.payload.goalId ?? undefined } : {}),
          updatedAt: nowIso,
        };
        await this.repository.upsertTask(updated);
        return {
          message: `Updated plan item "${updated.title}".`,
          affectedRecordIds: [updated.id],
        };
      }

      case 'reschedule_plan': {
        const existing = snapshot.tasks.find((t) => t.id === action.payload.planId)!;
        const updated: Task = {
          ...existing,
          date: action.payload.date,
          block: action.payload.block ?? existing.block,
          updatedAt: nowIso,
        };
        await this.repository.upsertTask(updated);
        return {
          message: `Rescheduled "${updated.title}" to ${updated.date} (${updated.block}).`,
          affectedRecordIds: [updated.id],
        };
      }

      case 'complete_plan_item': {
        const existing = snapshot.tasks.find((t) => t.id === action.payload.planId)!;
        const completed = action.payload.completed ?? true;
        if (this.xpService) {
          await this.xpService.toggleTask(existing.id, completed, new Date(nowMs));
        } else {
          const updated: Task = {
            ...existing,
            completed,
            completedAt: completed ? nowIso : undefined,
            updatedAt: nowIso,
          };
          await this.repository.upsertTask(updated);
        }
        return {
          message: `Marked "${existing.title}" as ${completed ? 'completed' : 'incomplete'}.`,
          affectedRecordIds: [existing.id],
        };
      }

      case 'update_focus_settings': {
        const updated = mergeFocusSettings(snapshot.focusSettings, {
          preferredSessionMinutes: action.payload.preferredSessionMinutes,
          breakMinutes: action.payload.breakMinutes,
          dailyGoalMinutes: action.payload.dailyGoalMinutes,
          distractingSites: action.payload.distractingSites,
          focusRoutineSteps: action.payload.focusRoutineSteps,
          usageBoundaryNote: action.payload.usageBoundaryNote,
        });
        await this.repository.saveFocusSettings(updated);
        return {
          message: `Updated Focus settings (${updated.preferredSessionMinutes ?? 25}m session / ${updated.breakMinutes ?? 5}m break, ${updated.dailyGoalMinutes}m daily goal).`,
          affectedRecordIds: ['primary'],
        };
      }

      case 'update_confirmed_preferences': {
        const affected: string[] = [];
        const hasProfileChange =
          action.payload.displayName !== undefined ||
          action.payload.bio !== undefined ||
          action.payload.focusAreas !== undefined;

        if (hasProfileChange) {
          await this.repository.saveProfile({
            ...snapshot.profile,
            ...(action.payload.displayName !== undefined ? { displayName: action.payload.displayName } : {}),
            ...(action.payload.bio !== undefined ? { bio: action.payload.bio } : {}),
            ...(action.payload.focusAreas !== undefined ? { focusAreas: [...action.payload.focusAreas] } : {}),
            updatedAt: nowIso,
          });
          affected.push('profile:primary');
        }

        const hasPrefsChange =
          action.payload.coachingTone !== undefined || action.payload.enabledModules !== undefined;

        if (hasPrefsChange) {
          await this.repository.savePreferences({
            ...snapshot.preferences,
            ...(action.payload.coachingTone !== undefined
              ? { coachingTone: action.payload.coachingTone }
              : {}),
            ...(action.payload.enabledModules !== undefined
              ? { enabledModules: Array.from(new Set(action.payload.enabledModules)) }
              : {}),
            updatedAt: nowIso,
          });
          affected.push('preferences:primary');
        }

        return {
          message: 'Updated your confirmed profile and coaching preferences.',
          affectedRecordIds: affected.length > 0 ? affected : ['primary'],
        };
      }
    }
  }
}

export type SupportedActionTypeList = CoachActionType[];
