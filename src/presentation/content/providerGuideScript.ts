/**
 * Scripted Custom Provider Guide Conversation Graph (L3 Presentation Content).
 *
 * 100% pre-written, deterministic, zero AI or network calls.
 * Every user sees the exact same scripted answers.
 */

import {
  getEligibleGuideProviders,
  PROVIDER_GUIDE_LAST_VERIFIED,
  type ProviderGuideEntry,
} from '../../domain/providerGuideData';

export type ProviderGuideNodeId =
  | 'start'
  | 'what_is_api_key'
  | 'key_safety'
  | 'pick_age'
  | 'pick_budget_teen'
  | 'pick_budget_adult'
  | 'results_teen_free'
  | 'results_teen_paid'
  | 'results_adult_free'
  | 'results_adult_all'
  | 'about_ollama'
  | 'how_to_connect';

export interface ProviderGuideChoice {
  readonly label: string;
  readonly nextNodeId?: ProviderGuideNodeId;
  readonly action?: 'ready_to_connect';
}

export interface ProviderGuideNode {
  readonly id: ProviderGuideNodeId;
  readonly message: string;
  readonly providers?: readonly ProviderGuideEntry[];
  readonly choices: readonly ProviderGuideChoice[];
}

export function buildTeenFreeResultsMessage(
  eligibleProviders: readonly ProviderGuideEntry[],
): string {
  if (eligibleProviders.length > 0) {
    return `These verified 13+ OpenAI-compatible providers offer an ongoing free API tier and work directly from your browser as of ${PROVIDER_GUIDE_LAST_VERIFIED}. Under-18 users should check each provider’s rules and get a parent or guardian’s permission where required. Pick one to pre-fill its Base URL, then paste your own API key.`;
  }
  return `As of ${PROVIDER_GUIDE_LAST_VERIFIED}, none of the verified 13+ OpenAI-compatible providers that work directly from a browser offer an ongoing free API tier in the US. If you want a free tier, a parent or legal guardian (18+) can create their own account with one of the recommended 18+ free-tier API providers (such as Google Gemini, OpenRouter, Groq, or Cohere), agree to that provider’s terms, and give you an API key to paste into Vossan AI with their permission. Otherwise, Cerebras and Fireworks AI offer one-time starter credits (then paid), and Mistral, Hugging Face, OpenAI, Together AI, and DeepSeek require paid credits. Every non-AI feature in Vossan AI also works completely free offline without an AI key.`;
}

const teenFreeProviders = getEligibleGuideProviders('13_17', true);

export const PROVIDER_GUIDE_NODES: Readonly<Record<ProviderGuideNodeId, ProviderGuideNode>> = {
  start: {
    id: 'start',
    message:
      'Hi! I am Vossan Guide. You can use all of Vossan AI without connecting any AI provider. If you want AI coaching, you can connect your own OpenAI-compatible HTTPS provider. What would you like to know first?',
    choices: [
      { label: 'What is an API key?', nextNodeId: 'what_is_api_key' },
      { label: 'Help me pick a provider', nextNodeId: 'pick_age' },
      { label: 'How do I paste my key safely?', nextNodeId: 'key_safety' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
  what_is_api_key: {
    id: 'what_is_api_key',
    message:
      'An API key is a private password from an AI provider that lets Vossan AI send your prompt directly from your browser to that provider. You only need three things: the provider’s HTTPS Base URL, your API key, and a model ID.',
    choices: [
      { label: 'Help me pick a provider', nextNodeId: 'pick_age' },
      { label: 'Is my key safe?', nextNodeId: 'key_safety' },
      { label: 'How do I connect?', nextNodeId: 'how_to_connect' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
  key_safety: {
    id: 'key_safety',
    message:
      'Your custom API key stays in your browser on this device. Vossan AI sends requests directly over HTTPS to the provider you choose and never uploads your key to Vossan AI servers. You can clear or revoke your key at any time.',
    choices: [
      { label: 'Help me pick a provider', nextNodeId: 'pick_age' },
      { label: 'How do I connect?', nextNodeId: 'how_to_connect' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
  pick_age: {
    id: 'pick_age',
    message:
      'Different AI providers set their own minimum age rules. Which age group applies to you?',
    choices: [
      { label: "I'm 13–17", nextNodeId: 'pick_budget_teen' },
      { label: "I'm 18 or older", nextNodeId: 'pick_budget_adult' },
    ],
  },
  pick_budget_teen: {
    id: 'pick_budget_teen',
    message:
      'Got it. Are you looking for an ongoing free API tier, or are starter credits / paid API credits okay (with a parent or guardian’s permission where required)?',
    choices: [
      { label: 'Ongoing free API tier only', nextNodeId: 'results_teen_free' },
      { label: 'Starter credits or paid credits are okay', nextNodeId: 'results_teen_paid' },
      { label: 'What about local models (Ollama)?', nextNodeId: 'about_ollama' },
    ],
  },
  pick_budget_adult: {
    id: 'pick_budget_adult',
    message:
      'Are you looking for a provider with an ongoing free API tier, or do you want to see all verified options?',
    choices: [
      { label: 'Ongoing free API tier', nextNodeId: 'results_adult_free' },
      { label: 'Show all verified providers', nextNodeId: 'results_adult_all' },
      { label: 'What about local models (Ollama)?', nextNodeId: 'about_ollama' },
    ],
  },
  results_teen_free: {
    id: 'results_teen_free',
    message: buildTeenFreeResultsMessage(teenFreeProviders),
    providers: teenFreeProviders,
    choices: [
      { label: 'View 18+ free-tier providers (for a parent)', nextNodeId: 'results_adult_free' },
      { label: 'See starter-credit & paid 13+ providers', nextNodeId: 'results_teen_paid' },
      { label: 'What about Ollama?', nextNodeId: 'about_ollama' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
  results_teen_paid: {
    id: 'results_teen_paid',
    message: `These verified OpenAI-compatible providers allow ages 13+ (under-18 users should check each provider’s rules and get a parent or guardian’s permission where required) and work directly from your browser as of ${PROVIDER_GUIDE_LAST_VERIFIED}. Pick one to pre-fill its Base URL, then paste your own API key.`,
    providers: getEligibleGuideProviders('13_17', false),
    choices: [
      { label: 'How do I connect?', nextNodeId: 'how_to_connect' },
      { label: 'What about Ollama?', nextNodeId: 'about_ollama' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
  results_adult_free: {
    id: 'results_adult_free',
    message: `These verified 18+ OpenAI-compatible providers offer an ongoing free API tier with rate limits and work directly from your browser as of ${PROVIDER_GUIDE_LAST_VERIFIED}. Pick one to pre-fill its Base URL, then paste your own API key.`,
    providers: getEligibleGuideProviders('18_plus', true),
    choices: [
      { label: 'Show all verified providers', nextNodeId: 'results_adult_all' },
      { label: 'How do I connect?', nextNodeId: 'how_to_connect' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
  results_adult_all: {
    id: 'results_adult_all',
    message: `Here are all verified OpenAI-compatible providers that work directly from your browser as of ${PROVIDER_GUIDE_LAST_VERIFIED}. Pick one to pre-fill its Base URL, then paste your own API key.`,
    providers: getEligibleGuideProviders('18_plus', false),
    choices: [
      { label: 'How do I connect?', nextNodeId: 'how_to_connect' },
      { label: 'What about Ollama?', nextNodeId: 'about_ollama' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
  about_ollama: {
    id: 'about_ollama',
    message:
      'Ollama runs AI models locally on your own computer without a cloud account. However, Vossan AI requires HTTPS endpoints with SSRF protection, so local Ollama endpoints are not supported in Vossan AI yet.',
    choices: [
      { label: 'Help me pick a cloud provider', nextNodeId: 'pick_age' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
  how_to_connect: {
    id: 'how_to_connect',
    message:
      'Three quick steps: 1) Paste your provider’s HTTPS Base URL (or pick a provider in this guide to pre-fill it). 2) Paste your API key from that provider’s dashboard. 3) Read and check the confirmation box, then click Fetch Models and Test Connection.',
    choices: [
      { label: 'Help me pick a provider', nextNodeId: 'pick_age' },
      { label: "I'm ready to connect", action: 'ready_to_connect' },
    ],
  },
};
