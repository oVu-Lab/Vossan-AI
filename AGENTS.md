## E2E Browser Testing Rules (macOS)
- When running Playwright scripts (such as `node e2e/scenario-a-ui.mjs` or `node e2e/run-browser.mjs`), always request escalated permissions to run outside the OS sandbox (`with_escalated_permissions: true`).
- Do NOT enable `chromiumSandbox: true`; keep the default `--no-sandbox` and `headless: true` flags in `e2e/run-browser.mjs`.
