<<<<<<< Updated upstream
# Vossan

![Vossan public preview](public/og/vossan-og.png)

**Your life, on a heads-up display.**

Vossan is the free, private AI Personal OS for habits, goals, focus, fitness, and growth — everything stays on your device.

## What it includes

- A HUD-style workspace for habits, goals, planning, focus, fitness, wellbeing, and personal growth.
- Optional AI coaching and calibration using your own provider key.
- A public feature, pricing, and policy site with static route prerendering.
- An installable PWA with offline support.

## Local-first privacy

Your profile and day-to-day workspace live in the browser's IndexedDB database. Vossan does not require an account for local use. AI requests are opt-in and use the provider/key you configure; optional hosted sync is separate from local mode. See [Local-First Architecture](docs/LOCAL_FIRST_ARCHITECTURE.md) and [Security](docs/SECURITY.md).

## Quick start

```sh
npm i
npm run dev
```

The development server starts at `http://localhost:3000`. To run validation:

```sh
npm run typecheck
npm test
npm run test:architecture
npm run build
```

The production build includes the static marketing prerender and bundle budget check. It does not require Chromium or Playwright. Browser smoke tests in `scripts/marketing-smoke.mjs` and `e2e/` are optional and require Playwright/Chromium.

## Deploy

The frontend is built to `dist/` for Cloudflare Pages. The Pages Function at `functions/api/[[path]].ts` forwards `/api/*` to the configured Worker Service Binding; D1 and Durable Object setup is documented in [Cloudflare Deployment](docs/CLOUDFLARE_DEPLOYMENT.md). Use the repository's deployment scripts and configuration checks before a production deploy.

## License

Vossan is licensed under the [Apache License 2.0](LICENSE).
=======
<div align="center">

# Vossan AI

**Your personal operating system. Powered by AI. Built around you.**

<img src="docs/screenshots/dashboard-dark.png" alt="Vossan AI dashboard showing daily focus, habits, tasks, and progress in a futuristic HUD interface" width="900" />

<br />

<a href="https://vossan-ai.pages.dev/"><strong>Try the live demo</strong></a>
&nbsp;·&nbsp;
<a href="docs/QUICK_START.md"><strong>Quick Start</strong></a>
&nbsp;·&nbsp;
<a href="#features">Explore features</a>

<br /><br />

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Live demo](https://img.shields.io/badge/demo-live-brightgreen.svg)](https://vossan-ai.pages.dev/)
[![Local-first](https://img.shields.io/badge/storage-local--first-00bcd4.svg)](docs/LOCAL_FIRST_ARCHITECTURE.md)
[![Version](https://img.shields.io/badge/version-0.0.0-lightgrey.svg)](package.json)

</div>

---

Vossan is a **free, local-first Personal OS** for organizing your goals, habits, tasks, and personal growth. It combines a futuristic command-center interface with an AI Coach that works with the context you choose to share.

Your workspace lives primarily in your browser. **No account is required for the local-first core**, and normal local work makes no Vossan backend requests. When you choose to use AI, your data goes to the AI provider you configure — not into a Vossan-hosted personal database.

> **Free means free.** The local-first app and its core features need no subscription. AI features require an API key from an external provider, and that provider's usage may have its own cost.

---

## What makes Vossan different?

| | |
|---|---|
| **Free Personal OS** | Use the local-first core without a paid plan or account. Optional AI features use a provider you configure yourself. |
| **Local-first by design** | Your workspace is stored in IndexedDB in your browser — not in a Vossan cloud database by default. |
| **AI Coach with context** | Coaching, planning, and reflection grounded in the goals, habits, and notes you choose to make available. |
| **A futuristic HUD** | A command-center dashboard with levels, XP, streaks, themes, and responsive layouts. |

### Free, with clear boundaries

Vossan's local-first core is free to use and does not require a subscription. You can set up your workspace, track habits and goals, plan your day, and export your data without signing in.

AI features need an external provider. By default, Vossan connects directly from your browser to Google Gemini using your own API key (BYOK); a custom OpenAI-compatible HTTPS provider is also supported. **Provider usage may incur charges and is governed by that provider's terms — it is not necessarily free.** See [Quick Start](docs/QUICK_START.md) for the exact setup flow.

### Local-first: your data stays in your browser

Personal records — your profile, goals, habits, tasks, reflections, AI conversations, XP, and preferences — are stored locally in an IndexedDB database managed by Dexie. Normal local actions generate **zero Vossan backend (`/api/*`) requests**.

The boundary is simple:

- **Local application data:** stays in IndexedDB in your browser.
- **AI requests:** when you use an AI feature, your messages, relevant conversation history, and the workspace categories you allow are sent directly to the provider you configured. Context controls limit which categories are included, but they cannot guarantee removal of all personal information from a prompt.
- **Accounts and cloud features:** optional and off by default. Account-based features such as multi-device sync are opt-in; multi-device sync and account flows are implemented in source, but their deployed behavior is not verified by this documentation. See [Runtime Truth](docs/RUNTIME_TRUTH.md).

You can export a JSON backup, import it back, clear AI history, or reset local data from **Data Management**. Clearing browser storage may permanently remove your local workspace unless you have exported a backup. Read more in [Local-First Architecture](docs/LOCAL_FIRST_ARCHITECTURE.md) and [AI Data Flow](docs/legal/AI_DATA_FLOW.md).

### AI Coach

The AI Coach is a central part of the Vossan workflow, not a separate chat widget. It can help you:

- work through personal-calibration questions during onboarding;
- break goals into milestones and generate task drafts;
- build a daily plan from your workspace context;
- review weekly progress and support reflection;
- reason about goals, habits, and plans with context you choose to share.

AI responses can propose validated workspace actions. Context selection is governed by your privacy preferences, and an explicit disclosure gate blocks provider requests until you consent to that provider and purpose. See [AI Integration](docs/AI/GEMINI_INTEGRATION.md) and [Personal Context & Actions](docs/AI/PERSONAL_CONTEXT_AND_ACTIONS.md).

### Interface: a personal command center

Vossan's interface is deliberately HUD-inspired: angular panels, signal colors, a daily codex, progress rings, XP and levels, streaks, and a bottom command bar. It is designed to feel like a cockpit for your day rather than a generic productivity dashboard.

<p align="center">
  <img src="docs/screenshots/dashboard-dark.png" alt="Dark-mode Vossan dashboard" width="720" />
  <br /><em>Dashboard — dark theme (interface preview)</em>
</p>

<p align="center">
  <img src="docs/screenshots/dashboard-light.png" alt="Light-mode Vossan dashboard" width="720" />
  <br /><em>Dashboard — light theme (interface preview)</em>
</p>

<p align="center">
  <img src="docs/screenshots/profile-mobile.png" alt="Vossan profile screen on mobile" width="260" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/settings-mobile.png" alt="Vossan settings screen on mobile" width="260" />
  <br /><em>Profile and settings — mobile layout (interface preview)</em>
</p>

The screenshots above are interface previews captured from the application; they are not guaranteed to match every deployed build detail.

---

## Features

<a name="features"></a>

### Daily command center

The dashboard brings today's focus, priorities, habits, tasks, focus time, and goal progress into one screen. It suggests a next action so you know where to begin.

### Goals and milestones

Create goals, track milestones, and use AI-assisted goal breakdown when you want help turning an intention into steps.

### Habits and daily execution

Build habits, track completion and streaks, and see today's progress alongside your planned work.

### Tasks and planning

Use the Daily Planner and Calendar to organize tasks, plan a day, or generate task drafts with AI.

### Growth and progression

Workouts, nutrition, social practice, breathing, focus sessions, challenges, achievements, weekly reports, and XP progression are available as part of the broader workspace. The exact capabilities of each screen are catalogued in the [Feature Matrix](docs/FEATURE_MATRIX.md).

### AI calibration and reflection

Personal Calibration builds an adaptive profile from your answers. Weekly review and reflection workflows help you look back at progress with AI assistance.

### Your data, in your hands

Export a versioned JSON backup, import it with a preview and conflict strategy, clear AI history, or reset all local data after confirmation. Exports strip credential-like fields.

---

## Architecture and privacy at a glance

```text
Your browser
├── IndexedDB (Dexie) — personal workspace, XP, AI history, preferences
├── localStorage — essential config, consent, and BYOK provider config
└── AI Coach / features
    └── direct HTTPS request → Google Gemini or your custom provider

Optional, opt-in only
└── Vossan backend / Cloudflare Workers — accounts, sync, and other hosted features
```

- **Primary store:** IndexedDB in your browser.
- **AI transport:** browser-direct by default; an explicit server proxy exists but is not the default.
- **Backend:** optional. Normal local-first usage makes no backend requests.
- **Consent:** third-party AI requests require explicit disclosure consent; ad consent defaults to unknown/denied.
- **Limitations:** browser local storage is not a hardware-backed secret vault; provider requests leave your device; clearing browser data can remove your workspace.

For deeper detail, see [Architecture Overview](docs/architecture/OVERVIEW.md), [Security](docs/SECURITY.md), [Threat Model](docs/THREAT_MODEL.md), and [Platform Limitations](docs/PLATFORM_LIMITATIONS.md).

### Current vs. planned

| Implemented in source and available in the local app | Planned, opt-in, or not verified in deployment |
|---|---|
| Local workspace, IndexedDB storage, JSON export/import/reset | Paid Premium payments (not implemented) |
| AI Coach, calibration, goal/habit/task assistance, context controls | Cloud API Key Vault (not implemented) |
| XP, achievements, challenges, themes, PWA install prompt | Gemini Live / real-time audio (not implemented) |
| Direct browser-to-provider AI with BYOK | Multi-device sync and account features (implemented in source, opt-in; deployed behavior not verified) |

---

## Get started

The fastest path is the [live demo](https://vossan-ai.pages.dev/). On first launch, accept the terms, then choose personal calibration or enter the dashboard directly.

For local installation, self-hosting, and AI setup, follow the [Quick Start Guide](docs/QUICK_START.md).

## Documentation

- [Quick Start](docs/QUICK_START.md)
- [Product Specification](docs/PRODUCT_SPEC.md)
- [Feature Matrix](docs/FEATURE_MATRIX.md)
- [Runtime Truth & Feature Availability](docs/RUNTIME_TRUTH.md)
- [Architecture Overview](docs/architecture/OVERVIEW.md)
- [Local-First Architecture](docs/LOCAL_FIRST_ARCHITECTURE.md)
- [AI Integration](docs/AI/GEMINI_INTEGRATION.md)
- [Security](docs/SECURITY.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Testing](docs/TESTING.md)
- [Contributing](docs/CONTRIBUTING.md)
- [Legal & Privacy Drafts](docs/legal/README.md)
- [Documentation Index](docs/README.md)

## Contributing and security

Contributions are welcome. Start with [CONTRIBUTING.md](docs/CONTRIBUTING.md) and the [Testing Guide](docs/TESTING.md). Please report security issues privately according to [SECURITY.md](docs/SECURITY.md).

## License

Licensed under the [Apache License 2.0](LICENSE).
>>>>>>> Stashed changes
