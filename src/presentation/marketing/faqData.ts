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
      'Yes. The local-first Free Plan costs $0, needs no account, shows no ads, and is open source under Apache-2.0. Optional hosted sync and community features are free with non-personalized ads (Free Premium; zero ads on Teen Community pages). Ad-free Paid Premium ($0.99/month) is Coming Soon and not yet available for purchase. AI provider usage is billed separately by your provider.',
  },
  {
    id: 'data',
    question: 'Where is my data?',
    answer:
      'Local-first by default — stays on your device unless you opt into Cloud Sync or BYOK AI. Vossan AI stores your workspace in your browser’s IndexedDB, and optional Premium sync encrypts sensitive reflections and AI chats end-to-end (AES-256-GCM) before upload.',
  },
  {
    id: 'ai-key',
    question: 'Do I need an AI key?',
    answer:
      'No. Habits, goals, planner, focus, workouts, and analytics work without AI, and no AI provider is pre-selected by default. To use AI features, bring your own key in browser-direct mode (your API key stays in your browser in default mode). Google Gemini is labeled Advanced (18+), hidden for 13–17 cloud accounts, and disabled in restricted regions; on Google’s unpaid/free tier outside EEA/UK/CH, Google may use prompts to improve products and human reviewers may read them, so do not submit sensitive personal data. You can connect any custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms.',
  },
  {
    id: 'affiliation',
    question: 'Is Vossan AI affiliated with Google or Gemini?',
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
      'Yes. Vossan AI is a Progressive Web App: core workflows run offline once loaded, and you can install it to your home screen or desktop on Android, iOS and desktop browsers.',
  },
] as const;
