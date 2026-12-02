# AGENTS

## E2E Browser Testing Rules (macOS)

- When running Playwright scripts (such as `node e2e/scenario-a-ui.mjs` or `node e2e/run-browser.mjs`), always request escalated permissions to run outside the OS sandbox (`with_escalated_permissions: true`).
- Do NOT enable `chromiumSandbox: true`; keep the default `--no-sandbox` and `headless: true` flags in `e2e/run-browser.mjs`.

## Plan + Subagent Workflow Rules

Operate strictly in a **Main Thread (Architect/Planner) + Worker Subagent (Executor)** architecture to keep main context lean and avoid hitting token or quota limits:

1. **Plan First (Zero Raw Reads):** For any multi-file feature, refactor, or bug fix, outline a concise step-by-step execution plan in the main thread (or update `PLAN.md` for complex tasks) *before* modifying code.
2. **Mandatory Subagent Delegation (`worker`):**
   - **Codebase Exploration:** Never read more than 2 files directly in the main thread. Spawn `worker` subagent(s) to search directories, trace dependencies, and return only exact file paths, line numbers, and brief summaries.
   - **Test & E2E Execution:** Always delegate Playwright scripts (`e2e/*.mjs`), unit tests, and build checks to a `worker` subagent (remind it to request `with_escalated_permissions: true`). Have it return *only* pass/fail status and minimal error stack traces—never raw console dumps.
   - **Parallel Execution:** Spawn up to 3 `worker` subagents in parallel when investigating independent frontend/backend modules.
3. **Main Thread Discipline:** Reserve the main thread strictly for high-level planning, reviewing concise subagent reports, and applying targeted code edits.
