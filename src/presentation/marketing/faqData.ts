import { LEGAL_DISCLAIMERS } from './marketingConfig';

export interface FaqItem {
  id: string;
  question: string;
  /** Plain-text answer (also used verbatim in the FAQPage JSON-LD). */
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: 'free',
    question: 'Is it really free?',
    answer:
      'Yes. The local-first Free Plan costs $0, needs no account, shows no ads and is open source under Apache-2.0. Optional hosted sync and community features are free with non-personalized ads (Free Premium) or ad-free for $0.99/month (Paid Premium). AI provider usage is billed separately by your provider.',
  },
  {
    id: 'data',
    question: 'Where is my data?',
    answer:
      'On your device. Vossan stores your workspace in your browser’s IndexedDB. Nothing is uploaded unless you opt into Premium sync, where sensitive categories can be end-to-end encrypted (AES-256-GCM) before they leave your device.',
  },
  {
    id: 'ai-key',
    question: 'Do I need an AI key?',
    answer:
      'No. Habits, goals, planner, focus, workouts and analytics work without AI. To use the AI Coach and other AI features, bring your own key for Gemini or an OpenAI-compatible HTTPS endpoint. Your key is stored on this device and requests go directly to your provider — Vossan servers never see your key.',
  },
  {
    id: 'affiliation',
    question: 'Is Vossan affiliated with Google or Gemini?',
    answer: `No. ${LEGAL_DISCLAIMERS.notProvider} ${LEGAL_DISCLAIMERS.noAgeDeclaration}`,
  },
  {
    id: 'export',
    question: 'Can I export or delete my data?',
    answer:
      'Yes. Data Management includes a full local JSON export and a local storage reset. If you use Premium cloud features, cloud account data export and permanent cloud account deletion are included too.',
  },
  {
    id: 'offline',
    question: 'Does it work offline, and can I install it as an app?',
    answer:
      'Yes. Vossan is a Progressive Web App: core workflows run offline once loaded, and you can install it to your home screen or desktop on Android, iOS and desktop browsers.',
  },
] as const;
