# Security

## Secret & API Key Isolation
- `GEMINI_API_KEY` is read exclusively inside `server.ts` from `process.env`.
- Zero API keys or tokens are ever embedded in client bundles, IndexedDB, `localStorage`, or JSON exports.
- `buildExportPayload` defensively strips any keys matching `/api[-_]?key|secret|token|password|passphrase/i`.

## Input Validation & Safe Rendering
- All domain mutations (habits, goals, tasks, challenges) and backup imports are validated with Zod (`src/domain/schemas.ts`).
- Server-side `/api/ai/generate` and `/api/ai/chat/stream` validate request bodies, allowed MIME types (`image/jpeg`, `image/png`, `image/webp`), and enforce a 5 MB image payload limit.
- AI Markdown responses render through `MarkdownView` using pure React elements—zero `dangerouslySetInnerHTML`, zero raw HTML injection.

## Camera & User Privacy
- Posture & Ergonomics mirror runs strictly in-browser (`navigator.mediaDevices.getUserMedia`) and never transmits video frames.
- Controlled AI context privacy toggles (`preferences.aiPrivacy`) govern which local categories are summarized when invoking AI features.
