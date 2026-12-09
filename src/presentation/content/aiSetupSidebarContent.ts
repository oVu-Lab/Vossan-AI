import type { AIConfigSnapshot, AIProviderType } from '../../domain/aiContracts';
import type { AgeBand } from '../../domain/ageBand';

export type AISetupSidebarVariant = 'custom' | 'gemini' | 'neutral';

export interface AISetupChecklistRow {
  readonly label: string;
  readonly text: string;
  readonly codeToken?: string;
  readonly textAfterCode?: string;
  readonly accentClass: string;
}

export interface AISetupChecklistPanelContent {
  readonly title: string;
  readonly rows: readonly AISetupChecklistRow[];
  readonly guideCtaLabel?: string;
}

export interface AISetupNeutralPanelContent {
  readonly title: string;
  readonly body: string;
}

export interface AISetupSidebarContentMap {
  readonly custom: AISetupChecklistPanelContent;
  readonly gemini: AISetupChecklistPanelContent;
  readonly neutral: AISetupNeutralPanelContent;
}

export function isMinorAgeBand(ageBand: AgeBand | null | undefined): boolean {
  return ageBand === '13_15' || ageBand === '16_17';
}

/**
 * Resolves which provider should be restored on load in AIProviderConnectPanel.
 *
 * For 13-17 cloud accounts, a stale locally stored 'gemini' selection is never
 * restored — it falls back to `null` ("no provider selected") without deleting
 * or renaming the stored key.
 */
export function resolveRestoredAIProvider(
  snap: Pick<AIConfigSnapshot, 'provider' | 'gemini' | 'custom'>,
  ageBand: AgeBand | null | undefined,
): AIProviderType | null {
  if (isMinorAgeBand(ageBand)) {
    return snap.provider === 'custom' && snap.custom.configured ? 'custom' : null;
  }
  if (snap.provider === 'gemini' && snap.gemini.configured) return 'gemini';
  if (snap.provider === 'custom' && snap.custom.configured) return 'custom';
  return null;
}

/**
 * Resolves which right-sidebar checklist panel to display on /ai-setup.
 *
 * 13-17 accounts must NEVER see the Gemini checklist or Gemini tips anywhere
 * in the sidebar, even if a stale 'gemini' selection is passed in.
 */
export function resolveAISetupSidebarVariant(
  selectedProvider: AIProviderType | null,
  ageBand: AgeBand | null | undefined,
): AISetupSidebarVariant {
  if (isMinorAgeBand(ageBand)) {
    return selectedProvider === 'custom' ? 'custom' : 'neutral';
  }
  if (selectedProvider === 'custom') return 'custom';
  if (selectedProvider === 'gemini') return 'gemini';
  return 'neutral';
}

export const AI_SETUP_SIDEBAR_CONTENT: AISetupSidebarContentMap = {
  custom: {
    title: 'Custom Provider Quick Checklist',
    rows: [
      {
        label: 'BASE URL',
        text: 'Must start with ',
        codeToken: 'https://',
        textAfterCode: " (copy it from your provider's docs)",
        accentClass: 'text-[var(--accent-strong)] dark:text-[var(--accent-primary)]',
      },
      {
        label: 'API KEY',
        text: 'Format depends on the provider; paste it exactly, no spaces',
        accentClass: 'text-[var(--signal-emerald)]',
      },
      {
        label: 'MODEL NAME',
        text: "Copy the exact model ID from your provider's docs",
        accentClass: 'text-[var(--highlight-primary)]',
      },
      {
        label: 'COST',
        text: 'Many providers are paid or give one-time starter credits; set a spending limit',
        accentClass: 'text-[var(--state-warning)]',
      },
      {
        label: 'UNDER 18',
        text: "Check the provider's age rules and get a parent's permission if required",
        accentClass: 'text-[var(--ink-secondary)]',
      },
    ],
    guideCtaLabel: 'Take the 2-minute guide',
  },
  gemini: {
    title: 'Gemini Key Quick Checklist',
    rows: [
      {
        label: 'Key Format',
        text: 'Starts with ',
        codeToken: 'AIza',
        textAfterCode: ' (~39 chars, no spaces)',
        accentClass: 'text-[var(--accent-strong)] dark:text-[var(--accent-primary)]',
      },
      {
        label: 'Free Tier',
        text: 'Works with Google AI Studio’s free API quota',
        accentClass: 'text-[var(--signal-emerald)]',
      },
      {
        label: 'Free Tier Data',
        text: "Free tier: Google may use your prompts to improve its products. Don't share private info.",
        accentClass: 'text-[var(--state-warning)]',
      },
      {
        label: 'Auto Routing',
        text: 'Models & fallbacks are selected automatically',
        accentClass: 'text-[var(--highlight-primary)]',
      },
    ],
  },
  neutral: {
    title: 'AI Setup Tips',
    body: 'Pick a provider to see setup tips. Vossan AI works fully without AI.',
  },
};
