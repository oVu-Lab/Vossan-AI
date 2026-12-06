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
