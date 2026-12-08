<div align="center">

# Vossan AI

**Your life, on a heads-up display.**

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
[![Version](https://img.shields.io/badge/version-1.0.0--rc.1-lightgrey.svg)](package.json)

</div>

Vossan AI is a **free, local-first Personal OS** (Web / PWA) for organizing goals, habits, tasks, focus sessions, fitness, wellbeing, and personal growth.

Your day-to-day workspace lives in your browser's IndexedDB database. **No account is required for the local-first core**, and normal local work makes zero Vossan backend requests.

## Plans and Launch Scope

- **Free Local Workspace (Global, Account-Free):** Full offline-first workspace stored in IndexedDB with JSON backup export/import, XP progression, themes, and PWA install support. Zero personal data leaves your device.
- **Free Premium (US-First Cloud Account):** Optional opt-in cloud sync (with separate opt-in for consumer health data), nickname-only Leaderboard, age-segmented text-only Community (13-17 teen space and 18+ adult space, no images or DMs), and non-personalized ads. Cloud registration, sync, community, and ads fail closed for restricted/unknown regions (EEA, UK, CH, and unknown/Tor) at launch.
- **Opt-In BYOK AI:** No pre-selected default AI provider. Connect your own OpenAI-compatible provider or Google Gemini (`Advanced (18+)` only, hidden for under-18 cloud accounts and disabled in restricted regions) directly from your browser. Provider usage is governed by your chosen provider's terms and billing.
- **Paid Premium (`$0.99/mo`):** Coming Soon (gated off at launch via `ENABLE_PAID_PREMIUM=false`).

## Features

<a name="features"></a>

- **Daily Command Center:** Brings today's focus, priorities, habits, tasks, focus time, and goal progress into one HUD screen.
- **Goals, Habits, Tasks & Calendar:** Create goals with milestones, track habit streaks, and organize daily execution.
- **Growth, Fitness & Wellbeing:** Workouts, nutrition, social practice, breathing, focus sessions, challenges, achievements, weekly reports, and XP progression. See the [Feature Matrix](docs/FEATURE_MATRIX.md).
- **Optional AI Coach & Calibration:** Guided calibration, goal breakdown, daily planning, and reflection using explicit context controls and disclosure consent. See [AI Integration](docs/AI/GEMINI_INTEGRATION.md) and [Personal Context & Actions](docs/AI/PERSONAL_CONTEXT_AND_ACTIONS.md).
- **Your Data in Your Hands:** Export versioned JSON backups, import with conflict preview, clear AI history, or reset local storage from **Data Management**.

## Production Stack vs. Local Dev Files

- **Production Stack (Cloudflare Pages + Worker):** Static frontend built to `dist/` and deployed to Cloudflare Pages (`wrangler.pages.jsonc`). The Pages Function at `functions/api/[[path]].ts` proxies `/api/*` to the Cloudflare Worker (`wrangler.worker.jsonc`) with D1 and Durable Objects. See [Cloudflare Deployment](docs/CLOUDFLARE_DEPLOYMENT.md).
- **Local Development Server (`server.ts`):** Express server used only for local development (`npm run dev` / `npm start`) to mount Vite middleware and preview routes locally; production traffic runs on Cloudflare Pages + Worker.
- **App Metadata (`metadata.json`):** Static descriptor for app capabilities and description.

## Quick Start

Requires Node.js `>= 22.0.0`.

```sh
npm ci
npm run dev
```

The development server starts at `http://localhost:3000`.

### Validation & Build

```sh
npm run typecheck
npm run test:architecture
npm run build
npm test
npm run test:worker
```

The production build generates OG assets, sitemap, Vite bundle, static route prerendering, and verifies the `/welcome` initial JS gzip budget (`<= 180 KB`).

## Documentation

- [Quick Start](docs/QUICK_START.md)
- [Product Specification](docs/PRODUCT_SPEC.md)
- [Feature Matrix](docs/FEATURE_MATRIX.md)
- [Runtime Truth & Feature Availability](docs/RUNTIME_TRUTH.md)
- [Architecture Overview](docs/architecture/OVERVIEW.md)
- [Local-First Architecture](docs/LOCAL_FIRST_ARCHITECTURE.md)
- [AI Integration](docs/AI/GEMINI_INTEGRATION.md)
- [Security](docs/SECURITY.md)
- [Cloudflare Deployment](docs/CLOUDFLARE_DEPLOYMENT.md)
- [Testing](docs/TESTING.md)
- [Contributing](docs/CONTRIBUTING.md)
- [Legal & Privacy Policies](docs/legal/README.md)
- [Documentation Index](docs/README.md)

## License

Vossan AI is licensed under the [Apache License 2.0](LICENSE).
