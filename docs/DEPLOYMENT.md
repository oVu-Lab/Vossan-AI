# Deployment & Operations

## Environment Variables
Define variables in `.env` (see `.env.example`):
- `GEMINI_API_KEY`: Server-side Gemini API key used by `server.ts`.
- `PORT`: Server listening port (defaults to `3000`).

## Local Development
```bash
npm install
npm run dev
```
Starts `server.ts` on `http://localhost:3000`, serving `/api/ai/*` alongside Vite middleware and PWA manifest/service worker assets.

## Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```
Builds the optimized client bundle and Workbox service worker into `dist/` (with `navigateFallbackDenylist: [/^\/api\//]` so API routes are never hijacked by the SPA shell) and serves the app via Express.
