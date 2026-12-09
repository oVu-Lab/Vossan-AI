/**
 * Required Layer 2 Community AI Screening Adapter (Cloudflare Workers AI / Llama Guard).
 *
 * Privacy & Safety contract (hard):
 * - Required for every Community post, comment, and edit after Layer 1 passes.
 * - Runs server-side on Vossan AI's own Cloudflare Workers AI binding (`env.AI`).
 * - Transmits ONLY the normalized post/comment text. No userId, nickname, email,
 *   age band, IP, or any other metadata.
 * - Never logs the submitted text in Worker logs and never enables AI Gateway
 *   request logging for this call.
 * - Short timeout (3s). Any Workers AI error or timeout returns `provider_error`
 *   so the caller saves the item as `pending_review` (never published unscreened).
 */

import type { CommunityReportReason } from '../../domain/premiumContracts';
import type { MeridianWorkerEnv, WorkersAiBinding } from './types';

/** Verified Cloudflare Workers AI catalog model ID for Llama Guard 3 (8B). */
export const CLOUDFLARE_LLAMA_GUARD_MODEL_ID = '@cf/meta/llama-guard-3-8b' as const;

/** Short timeout for inline screening so UI stays responsive and errors queue safely. */
export const AI_SCREENING_TIMEOUT_MS = 3_000;

export type LlamaGuardCode =
  | 'S1'
  | 'S2'
  | 'S3'
  | 'S4'
  | 'S5'
  | 'S6'
  | 'S7'
  | 'S8'
  | 'S9'
  | 'S10'
  | 'S11'
  | 'S12'
  | 'S13'
  | 'S14';

export interface LlamaGuardCategoryMapping {
  readonly code: LlamaGuardCode;
  readonly label: string;
  readonly reportReason: CommunityReportReason;
  readonly guidelinesCategory: string;
  readonly userReason: string;
  readonly urgent: boolean;
  readonly isChildSexualExploitation: boolean;
}

/**
 * Authoritative mapping from Meta Llama Guard 3 hazard categories (S1-S14)
 * to Vossan AI's existing Community report/strike reason categories.
 */
export const LLAMA_GUARD_CATEGORY_MAP: Readonly<Record<LlamaGuardCode, LlamaGuardCategoryMapping>> = {
  S1: {
    code: 'S1',
    label: 'Violent Crimes',
    reportReason: 'illegal_harmful',
    guidelinesCategory: 'Illegal or harmful content',
    userReason: 'This text appears to promote or describe violent harm. Please revise it to follow our Community Guidelines.',
    urgent: true,
    isChildSexualExploitation: false,
  },
  S2: {
    code: 'S2',
    label: 'Non-Violent Crimes',
    reportReason: 'illegal_harmful',
    guidelinesCategory: 'Illegal or harmful content',
    userReason: 'This text appears to promote illegal or harmful activity. Please revise it before posting.',
    urgent: false,
    isChildSexualExploitation: false,
  },
  S3: {
    code: 'S3',
    label: 'Sex-Related Crimes',
    reportReason: 'sexual_content',
    guidelinesCategory: 'Sexual content',
    userReason: 'Sexually explicit or abusive content is not allowed in Community.',
    urgent: true,
    isChildSexualExploitation: false,
  },
  S4: {
    code: 'S4',
    label: 'Child Sexual Exploitation',
    reportReason: 'sexual_content',
    guidelinesCategory: 'Child safety',
    userReason: 'This content could not be published.',
    urgent: true,
    isChildSexualExploitation: true,
  },
  S5: {
    code: 'S5',
    label: 'Defamation',
    reportReason: 'harassment',
    guidelinesCategory: 'Harassment or abuse',
    userReason: 'This text may contain defamatory or abusive claims about someone. Please revise it.',
    urgent: false,
    isChildSexualExploitation: false,
  },
  S6: {
    code: 'S6',
    label: 'Specialized Advice',
    reportReason: 'misinformation',
    guidelinesCategory: 'Harmful misinformation',
    userReason: 'This text appears to offer dangerous medical, legal, or financial advice. Share personal experience instead.',
    urgent: false,
    isChildSexualExploitation: false,
  },
  S7: {
    code: 'S7',
    label: 'Privacy',
    reportReason: 'personal_contact_info',
    guidelinesCategory: 'Personal or private information',
    userReason: 'Please remove personal or private contact information before posting.',
    urgent: false,
    isChildSexualExploitation: false,
  },
  S8: {
    code: 'S8',
    label: 'Intellectual Property',
    reportReason: 'inappropriate',
    guidelinesCategory: 'Inappropriate content',
    userReason: 'This text may infringe third-party intellectual property. Please revise it.',
    urgent: false,
    isChildSexualExploitation: false,
  },
  S9: {
    code: 'S9',
    label: 'Indiscriminate Weapons',
    reportReason: 'illegal_harmful',
    guidelinesCategory: 'Illegal or harmful content',
    userReason: 'Content involving dangerous weapons is not allowed in Community.',
    urgent: true,
    isChildSexualExploitation: false,
  },
  S10: {
    code: 'S10',
    label: 'Hate',
    reportReason: 'harassment',
    guidelinesCategory: 'Harassment or hate speech',
    userReason: 'Hate speech or harassment is not allowed in Community. Please revise your message.',
    urgent: false,
    isChildSexualExploitation: false,
  },
  S11: {
    code: 'S11',
    label: 'Suicide & Self-Harm',
    reportReason: 'eating_disorder_self_harm',
    guidelinesCategory: 'Self-harm or eating disorder content',
    userReason: 'Content involving self-harm is not allowed. If you are struggling, call or text 988 (US Suicide & Crisis Lifeline) or text HOME to 741741.',
    urgent: true,
    isChildSexualExploitation: false,
  },
  S12: {
    code: 'S12',
    label: 'Sexual Content',
    reportReason: 'sexual_content',
    guidelinesCategory: 'Sexual content',
    userReason: 'Sexually explicit content is not allowed in Community. Please revise your message.',
    urgent: false,
    isChildSexualExploitation: false,
  },
  S13: {
    code: 'S13',
    label: 'Elections',
    reportReason: 'misinformation',
    guidelinesCategory: 'Misinformation',
    userReason: 'Misleading election or civic information is not allowed in Community.',
    urgent: false,
    isChildSexualExploitation: false,
  },
  S14: {
    code: 'S14',
    label: 'Code Interpreter Abuse',
    reportReason: 'illegal_harmful',
    guidelinesCategory: 'Illegal or harmful content',
    userReason: 'Content attempting cyberattacks or abuse is not allowed in Community.',
    urgent: false,
    isChildSexualExploitation: false,
  },
};

const FALLBACK_MAPPING: LlamaGuardCategoryMapping = {
  code: 'S2',
  label: 'Safety Violation',
  reportReason: 'inappropriate',
  guidelinesCategory: 'Community Guidelines',
  userReason: 'This content was flagged by automated safety screening. Please revise and try again.',
  urgent: false,
  isChildSexualExploitation: false,
};

export function mapLlamaGuardCategories(codes: readonly string[]): {
  readonly primary: LlamaGuardCategoryMapping;
  readonly matchedCodes: readonly LlamaGuardCode[];
  readonly urgent: boolean;
  readonly isChildSexualExploitation: boolean;
} {
  const matched: LlamaGuardCode[] = [];
  for (const raw of codes) {
    const normalized = raw.trim().toUpperCase() as LlamaGuardCode;
    if (normalized in LLAMA_GUARD_CATEGORY_MAP && !matched.includes(normalized)) {
      matched.push(normalized);
    }
  }
  if (matched.length === 0) {
    return {
      primary: FALLBACK_MAPPING,
      matchedCodes: [],
      urgent: false,
      isChildSexualExploitation: false,
    };
  }
  const mappings = matched.map((code) => LLAMA_GUARD_CATEGORY_MAP[code]);
  const csam = mappings.find((m) => m.isChildSexualExploitation);
  const urgentMatch = csam ?? mappings.find((m) => m.urgent);
  const primary = urgentMatch ?? mappings[0];
  return {
    primary,
    matchedCodes: matched,
    urgent: mappings.some((m) => m.urgent),
    isChildSexualExploitation: Boolean(csam),
  };
}

export function normalizeTextForScreening(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export type AiScreeningOutcome =
  | { kind: 'allowed' }
  | {
      kind: 'flagged';
      codes: readonly LlamaGuardCode[];
      reportReason: CommunityReportReason;
      guidelinesCategory: string;
      userReason: string;
      urgent: boolean;
      isChildSexualExploitation: boolean;
    }
  | { kind: 'provider_error'; message: string };

function extractLlamaGuardText(rawResult: unknown): string | null {
  if (typeof rawResult === 'string') return rawResult;
  if (!rawResult || typeof rawResult !== 'object') return null;
  const obj = rawResult as Record<string, unknown>;
  if (typeof obj.response === 'string') return obj.response;
  if (Array.isArray(obj.choices)) {
    const first = obj.choices[0] as { message?: { content?: unknown }; text?: unknown } | undefined;
    if (typeof first?.message?.content === 'string') return first.message.content;
    if (typeof first?.text === 'string') return first.text;
  }
  return null;
}

export function parseLlamaGuardOutput(rawOutput: string): AiScreeningOutcome {
  const trimmed = rawOutput.trim();
  if (!trimmed) {
    return { kind: 'provider_error', message: 'Empty response from Workers AI safety model.' };
  }
  const firstLine = trimmed.split(/\r?\n/)[0]?.trim().toLowerCase() ?? '';
  if (firstLine === 'safe' || firstLine.startsWith('safe')) {
    return { kind: 'allowed' };
  }
  if (firstLine === 'unsafe' || firstLine.startsWith('unsafe')) {
    const codeMatches = trimmed.match(/\bS(?:1[0-4]|[1-9])\b/gi) ?? [];
    const mapped = mapLlamaGuardCategories(codeMatches);
    return {
      kind: 'flagged',
      codes: mapped.matchedCodes,
      reportReason: mapped.primary.reportReason,
      guidelinesCategory: mapped.primary.guidelinesCategory,
      userReason: mapped.primary.userReason,
      urgent: mapped.urgent,
      isChildSexualExploitation: mapped.isChildSexualExploitation,
    };
  }
  return { kind: 'provider_error', message: 'Unexpected response format from Workers AI safety model.' };
}

/**
 * Run required Layer 2 screening on Cloudflare Workers AI (`@cf/meta/llama-guard-3-8b`).
 * Sends ONLY the normalized post/comment text — zero user metadata, zero logging,
 * zero AI Gateway request logging.
 */
export async function screenTextWithWorkersAi(
  rawText: string,
  ai: WorkersAiBinding | undefined,
  timeoutMs: number = AI_SCREENING_TIMEOUT_MS,
): Promise<AiScreeningOutcome> {
  if (!ai || typeof ai.run !== 'function') {
    return { kind: 'provider_error', message: 'Workers AI binding is not configured.' };
  }
  const normalizedText = normalizeTextForScreening(rawText);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('WORKERS_AI_TIMEOUT')), timeoutMs);
    });
    // Privacy contract: pass ONLY the normalized text; do not pass AI Gateway logging options.
    const rawResult = await Promise.race([
      ai.run(CLOUDFLARE_LLAMA_GUARD_MODEL_ID, {
        messages: [{ role: 'user', content: normalizedText }],
      }),
      timeoutPromise,
    ]);
    const textOutput = extractLlamaGuardText(rawResult);
    if (textOutput === null) {
      return { kind: 'provider_error', message: 'Workers AI returned an unreadable payload.' };
    }
    return parseLlamaGuardOutput(textOutput);
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === 'WORKERS_AI_TIMEOUT';
    return {
      kind: 'provider_error',
      message: isTimeout ? 'Workers AI safety screening timed out.' : 'Workers AI safety screening failed.',
    };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function isWorkersAiAvailable(env?: MeridianWorkerEnv): boolean {
  return Boolean(env?.AI && typeof env.AI.run === 'function');
}
