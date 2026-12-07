# Quick Start

Get from zero to a working Vossan workspace, with or without AI.

[← Back to README](../README.md)

## Before you begin

Vossan's local-first core is free and needs no account. If you want AI features, you will need an API key from Google Gemini or a custom OpenAI-compatible HTTPS provider. Provider usage may have its own cost.

## Step 1 — Choose how to access Vossan

### Option A: Use the public web app

Open the live deployment at **https://vossan-ai.pages.dev/** in a modern browser. This is the fastest way to try Vossan; no installation is required. The app is installable as a PWA from supported browsers.

The app stores your workspace in that browser's local storage. Using a different browser or device creates a separate local workspace unless you use an optional account-based feature; multi-device sync is opt-in and its deployed behavior is not verified by this guide.

### Option B: Run your own instance locally

See [Local Development](#local-development) at the end of this guide for verified commands. No environment variables are required to boot the local app and use local-only features.

## Step 2 — First-time setup

1. On first launch, Vossan opens the welcome screen. Review and accept the terms to continue.
2. Choose **Start Personal Calibration** to let the AI Coach build an adaptive profile from your answers, or **Enter Dashboard Directly** to skip calibration. Calibration is an AI workflow and requires a configured provider.
3. To use AI, go to **AI Setup** from the bottom navigation.
4. Select a provider:
   - **Google Gemini:** obtain an API key from [Google AI Studio](https://aistudio.google.com/app/apikey). Gemini requires confirming you are 18 or older in the setup screen.
   - **Custom Provider:** enter an HTTPS base URL and API key for an OpenAI-compatible provider. The provider must allow browser requests (CORS) for the direct browser path.
5. Paste the key into Vossan's AI Setup screen and select **Test Connection**. Vossan validates the key format, calls the provider, shows a connected/failed status with latency, and clears the visible key field after a successful test.

Your BYOK key is stored in this browser's `localStorage` and sent directly from your browser to the provider. It is not stored in Vossan's backend. Browser storage is not a hardware-backed secret vault: device users, browser DevTools, same-origin scripts, and extensions with site access may be able to read it. Use a dedicated key and clear it on shared devices.

Before external AI requests, Vossan shows a disclosure explaining what is sent. You must consent to that provider and purpose; if you revoke or change the provider/purpose, consent is requested again. See [AI Integration](./AI/GEMINI_INTEGRATION.md) for provider details.

## Step 3 — Meet your AI Coach

Open **AI Coach** from the bottom navigation. Start with a prompt grounded in your workspace, for example:

> "Help me turn my goal of improving my writing habit into three realistic milestones for this month."

The Coach uses your messages, relevant conversation history, and the local workspace categories you allow (such as goals, habits, tasks, and reflections). You can adjust context categories in privacy preferences. The Coach can propose workspace actions, which are validated before they change your data.

Other implemented AI workflows include goal breakdown, daily plan generation, weekly progress review, food photo analysis, social practice feedback, and outfit feedback. Each uses the same provider and consent boundary.

## Step 4 — Set up your Personal OS

Build your workspace in this order:

1. **Goals:** open **Goals** and create your first goal with milestones. Use AI breakdown if you want help shaping the steps.
2. **Habits:** open **Habits** and add a habit you can repeat. Track completions and streaks there.
3. **Tasks and planning:** use **Daily Planner** to add tasks or generate a day plan, and **Calendar** for scheduled work.
4. **Dashboard:** return to **Dashboard** to see today's focus, priorities, progress, and suggested next action.
5. **Track progress:** use **Analytics**, **Weekly Report**, **Achievements**, and **Challenges** to review XP, streaks, and progress.

The exact screen catalog is in the [Feature Matrix](./FEATURE_MATRIX.md).

## Step 5 — Understand your data and privacy

### Where data is stored

Personal data is stored primarily in an IndexedDB database in your browser. Essential configuration, consent state, and BYOK provider configuration are stored in `localStorage`. Normal local workflows make no Vossan backend requests.

### What happens during AI requests

AI features send your message, relevant conversation history, and enabled workspace context directly to the provider you configured. Context controls limit categories but cannot guarantee removal of all personal information from a prompt. Browser/OS speech recognition used for dictation may process audio outside Vossan's control.

Optional account features, including sync and community, involve the Vossan backend and require explicit opt-in. Multi-device sync is implemented in source but its deployed behavior is not verified here. See [Runtime Truth](./RUNTIME_TRUTH.md).

### Backup, import, and reset

Go to **Data Management** to:

- export a versioned JSON backup of your workspace;
- import a previously exported file with a preview and conflict strategy;
- clear AI chat history;
- reset all local data after confirmation.

Exports strip credential-like fields, so your BYOK key is not included. Download periodic backups: clearing browser data, using private browsing, browser storage pressure, or long Safari inactivity periods can remove local data.

For more detail, read [Local-First Architecture](./LOCAL_FIRST_ARCHITECTURE.md), [AI Data Flow](./legal/AI_DATA_FLOW.md), and [Security](./SECURITY.md).

## Step 6 — Troubleshooting

### AI connection fails

- Confirm the provider and key are correct in **AI Setup**, then run **Test Connection** again.
- For a custom provider, verify the HTTPS base URL is correct and that the provider returns permissive CORS headers for browser requests. Direct-browser failures are reported; Vossan does not silently retry through a Vossan server.
- Check the provider's quota, model availability, and service status. Vossan may select among verified models automatically and report temporary failures.
- Reconfirm the third-party AI disclosure consent if you recently changed provider or purpose.

### Invalid API key

- Google AI Studio keys are typically `AQ.`-prefixed; legacy `AIza` keys may also be accepted. Vossan checks key shape and verifies authenticity with the provider.
- Paste the raw key, not a URL, example string, or quoted text.
- If you use a custom provider, confirm its key format with that provider.
- On a shared device, clear the key in AI Setup when finished.

### Browser storage problems

- Use a regular browser profile rather than private/incognito mode for your main workspace.
- Check that site data is not being cleared automatically.
- Keep an exported JSON backup before clearing site data or switching browsers.
- iOS Safari may clear storage after prolonged inactivity.

### Deployment or configuration errors

- The public app is at `https://vossan-ai.pages.dev/`. If it does not load, check your network and try again later.
- Local-first features do not require backend configuration.
- Optional account/sync features require a properly configured backend; see [Deployment](./DEPLOYMENT.md) and [Cloudflare Deployment](./CLOUDFLARE_DEPLOYMENT.md). Note that `docs/DEPLOYMENT.md` is partially stale: local `npm run dev` uses `MERIDIAN_PORT` (default 3000), and AI keys are normally entered in the UI rather than set as `GEMINI_API_KEY`.

### Build or dependency installation issues

- Run `npm install` again, then retry `npm run lint`, `npm test`, and `npm run build`.
- Verify you are using a Node.js version supported by your environment; this repository does not declare an `engines` field or `.nvmrc`.
- If you installed with a different package manager, prefer `npm` commands for reproducibility with the documented scripts.

## Local development

Prerequisites: Node.js with `npm`, and a modern browser. No `.env` file is required for basic local use.

```bash
git clone <your-repository-url> vossan-ai
cd vossan-ai
npm install
npm run dev
```

Open **http://localhost:3000**. Change the port with the optional `MERIDIAN_PORT` variable.

| Task | Command | Required? |
|---|---|---|
| Install dependencies | `npm install` | Required |
| Development server | `npm run dev` | Required to develop locally |
| Type check | `npm run lint` or `npm run typecheck` | Recommended |
| Unit tests | `npm test` | Recommended |
| Production build | `npm run build` | Required before `npm start` |
| Built server | `npm start` | Optional; expects a completed build |
| Preview built assets | `npm run preview` | Optional |

AI setup in local development uses the same **AI Setup** screen as the hosted app. A server-side `GEMINI_API_KEY` is only needed for an explicitly enabled operator-approved server proxy path, not for the default BYOK path.

For full deployment and configuration details, see [Deployment](./DEPLOYMENT.md), [Cloudflare Backend Architecture](./CLOUDFLARE_BACKEND_ARCHITECTURE.md), and [Testing](./TESTING.md).

[← Back to README](../README.md)
