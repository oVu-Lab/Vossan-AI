#!/usr/bin/env node
// Scenario A: real-UI Goal -> Task -> Reflection workflow with IndexedDB verification and reload persistence.
// All records originate from UI interactions. No direct IndexedDB writes. Read-only IDB snapshots only.
import fs from 'node:fs';
import path from 'node:path';
import { createHarnessContext, snapshotIndexedDB, buildEvidence, writeEvidence } from './run-browser.mjs';

const STORES = ['profile', 'goals', 'tasks', 'reflections', 'xpLedger', 'daySessions'];
const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const goalTitle = `E2E Goal ${runId}`;
const goalDescription = `E2E goal description ${runId}`;
const goalNotes = `E2E goal notes ${runId}`;
const goalTargetDate = '2027-01-15';
const taskTitle = `E2E Task ${runId}`;
const taskNotes = `E2E task notes ${runId}`;
const taskCategory = `E2E-${runId}`;
const reflContent = `E2E reflection ${runId}: steady progress during automated verification.`;
const reflWin = `E2E win ${runId}`;

const log = (...a) => console.log(...a);
const verdicts = {};
const details = {};
const snapshots = [];
const records = {};
const ctx = {};

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

function expectFields(rec, expected, label) {
  const bad = [];
  for (const [k, v] of Object.entries(expected)) {
    if (JSON.stringify(rec?.[k]) !== JSON.stringify(v)) {
      bad.push(`${k}: expected ${JSON.stringify(v)} got ${JSON.stringify(rec?.[k])}`);
    }
  }
  check(bad.length === 0, `${label} field mismatch: ${bad.join('; ')}`);
}

async function snap(h, label) {
  const s = await snapshotIndexedDB(h.page, STORES);
  const counts = {};
  for (const [k, v] of Object.entries(s.stores || {})) counts[k] = v?.missing ? -1 : v?.count;
  snapshots.push({ label, capturedAt: s.capturedAt, ok: s.ok, dbName: s.dbName, counts, stores: s.stores });
  log(`[idb] ${label}: ${JSON.stringify(counts)}`);
  return s;
}

async function waitForRecord(h, store, pred, timeoutMs = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await snapshotIndexedDB(h.page, [store]);
    const recs = s.stores?.[store]?.records;
    if (Array.isArray(recs)) {
      const matches = recs.filter(pred);
      if (matches.length) return { matches, all: recs };
    }
    await h.page.waitForTimeout(250);
  }
  return { matches: [], all: [] };
}

async function waitRecordGone(h, store, pred, timeoutMs = 10000) {
  const t0 = Date.now();
  let remaining = [];
  while (Date.now() - t0 < timeoutMs) {
    const s = await snapshotIndexedDB(h.page, [store]);
    const recs = s.stores?.[store]?.records;
    if (Array.isArray(recs)) {
      remaining = recs.filter(pred);
      if (remaining.length === 0) return { gone: true, remaining: [] };
    }
    await h.page.waitForTimeout(250);
  }
  return { gone: false, remaining };
}

async function step(h, name, deps, fn) {
  const blocked = deps.filter((d) => verdicts[d] !== 'PASS');
  if (blocked.length) {
    verdicts[name] = 'NOT RUN';
    details[name] = { reason: `prerequisite not PASS: ${blocked.join(', ')}` };
    log(`[step] ${name}: NOT RUN (${details[name].reason})`);
    return false;
  }
  try {
    const d = await fn();
    verdicts[name] = 'PASS';
    details[name] = d || {};
    log(`[step] ${name}: PASS`);
    return true;
  } catch (e) {
    verdicts[name] = 'FAIL';
    details[name] = { error: e?.stack || String(e) };
    log(`[step] ${name}: FAIL ${e?.message || e}`);
    try { await h.screenshot(`scenario-a-ui-FAIL-${name}.png`); } catch { /* ignore */ }
    return false;
  }
}

async function closeDialogOrExplain(dialog) {
  try {
    await dialog.waitFor({ state: 'hidden', timeout: 8000 });
  } catch {
    const txt = await dialog.innerText().catch(() => '');
    throw new Error(`Dialog did not close after submit. Dialog text: ${txt.slice(0, 600)}`);
  }
}

function newestMtime(dir) {
  let newest = 0;
  try {
    for (const f of fs.readdirSync(dir, { recursive: true })) {
      const p = path.join(dir, String(f));
      const st = fs.statSync(p);
      if (st.isFile() && st.mtimeMs > newest) newest = st.mtimeMs;
    }
  } catch { /* ignore */ }
  return newest;
}

async function main() {
  const startedAt = new Date().toISOString();
  let h;
  try {
    h = await createHarnessContext();
  } catch (err) {
    console.error('[BLOCKED] browser harness failed to launch. Exact error:');
    console.error(err?.stack || String(err));
    process.exitCode = 2;
    return;
  }
  const page = h.page;
  log(`[run] runId=${runId}`);

  const srcNewest = newestMtime(path.join(h.REPO, 'src'));
  const distIndexMtime = fs.statSync(path.join(h.DIST, 'index.html')).mtimeMs;
  const sourceFreshness = {
    newestSrcMtime: new Date(srcNewest).toISOString(),
    distIndexMtime: new Date(distIndexMtime).toISOString(),
    distOlderThanSource: srcNewest > distIndexMtime,
  };
  log(`[dist] freshness: ${JSON.stringify(sourceFreshness)}`);

  try {
    // 1. Initial load and first-launch routing
    await step(h, 'initialLoad', [], async () => {
      const nav = await h.goto(`${h.ORIGIN}/`);
      await page.waitForURL(/welcome/, { timeout: 15000 });
      const h1 = await page.locator('h1').first().innerText();
      await h.screenshot('scenario-a-ui-01-welcome.png');
      await snap(h, '00-initial');
      return { loadMs: nav.durationMs, finalUrl: page.url(), h1, redirectedToWelcome: true };
    });

    // 2. Onboarding via real UI. Entry is gated on Terms acceptance; platform eligibility is a provider-side
    //    concern and is not required for local-first use. AI calibration needs a live provider key and is NOT exercised.
    await step(h, 'onboarding', ['initialLoad'], async () => {
      // HUD redesign: the primary CTA is always enabled and opens the consent dialog that holds
      // the same Terms checkbox + accept buttons (skipped entirely when Terms were already accepted).
      const launchBtn = page.locator('[data-testid="welcome-launch"]');
      check(await launchBtn.isEnabled(), 'Launch Vossan CTA must be enabled on first visit');
      await launchBtn.click();
      const enterBtn = page.locator('[data-testid="welcome-skip-dashboard"]');
      check(await enterBtn.isDisabled(), 'Enter Dashboard Directly should be disabled before eligibility and Terms are provided');
      const termsBox = page.locator('[data-testid="welcome-terms-checkbox"]');
      if (await termsBox.isVisible().catch(() => false)) {
        await termsBox.check();
      }
      await enterBtn.click();
      await page.waitForURL((u) => u.pathname === '/', { timeout: 15000 });
      const r = await waitForRecord(h, 'profile', (p) => p.onboardingCompleted === true);
      check(r.matches.length === 1, 'profile.onboardingCompleted=true was not persisted to IndexedDB');
      await page.waitForTimeout(800);
      check(new URL(page.url()).pathname === '/', `unexpected redirect after onboarding: ${page.url()}`);
      await h.screenshot('scenario-a-ui-02-onboarded.png');
      await snap(h, '01-after-onboarding');
      return { finalUrl: page.url(), note: 'Real Terms acceptance exercised; AI calibration path not exercised (requires live AI provider)' };
    });

    // 3. Goal creation through /goals dialog
    await step(h, 'goalCreateUi', ['onboarding'], async () => {
      const before = await snap(h, '02-before-goal');
      ctx.goalsBefore = before.stores?.goals?.records || [];
      check(!JSON.stringify(ctx.goalsBefore).includes(runId), 'run marker already present before goal creation');
      await h.goto(`${h.ORIGIN}/goals`);
      await page.getByRole('button', { name: /create first goal|new goal|add goal|create goal/i }).first().click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor({ state: 'visible', timeout: 10000 });
      await dialog.getByLabel('Goal title', { exact: true }).fill(goalTitle);
      await dialog.getByLabel('Why does this matter?', { exact: true }).fill(goalDescription);
      await dialog.getByLabel('Horizon', { exact: true }).selectOption('medium');
      await dialog.getByLabel('Priority', { exact: true }).selectOption('high');
      await dialog.getByLabel('Target date', { exact: true }).fill(goalTargetDate);
      await dialog.getByLabel('Notes', { exact: true }).fill(goalNotes);
      ctx.goalCategory = await dialog.getByLabel('Category', { exact: true }).inputValue();
      await dialog.getByRole('button', { name: 'Create Goal', exact: true }).click();
      await closeDialogOrExplain(dialog);
      await page.getByText(goalTitle).first().waitFor({ state: 'visible', timeout: 10000 });
      await h.screenshot('scenario-a-ui-03-goal-created.png');
      return { goalTitle, category: ctx.goalCategory };
    });

    await step(h, 'goalIdb', ['goalCreateUi'], async () => {
      const r = await waitForRecord(h, 'goals', (g) => g.title === goalTitle);
      check(r.matches.length === 1, `expected exactly 1 goal record, found ${r.matches.length}`);
      const g = r.matches[0];
      expectFields(g, {
        title: goalTitle,
        description: goalDescription,
        category: ctx.goalCategory,
        horizon: 'medium',
        targetDate: goalTargetDate,
        status: 'active',
        priority: 'high',
        notes: goalNotes,
        linkedHabitIds: [],
        reflections: [],
      }, 'goal');
      check(typeof g.id === 'string' && g.id.startsWith('goal-'), `unexpected goal id ${g.id}`);
      const after = await snap(h, '03-after-goal');
      const afterCount = after.stores?.goals?.count;
      check(afterCount === ctx.goalsBefore.length + 1, `goals count ${ctx.goalsBefore.length} -> ${afterCount}, expected +1`);
      records.goal = g;
      return { id: g.id, record: g, countBefore: ctx.goalsBefore.length, countAfter: afterCount };
    });

    // 4. Task creation through /planner dialog
    await step(h, 'taskCreateUi', ['goalIdb'], async () => {
      const before = await snap(h, '04-before-task');
      ctx.tasksBefore = before.stores?.tasks?.records || [];
      check(!JSON.stringify(ctx.tasksBefore).includes(runId), 'run marker already present before task creation');
      await h.goto(`${h.ORIGIN}/planner`);
      await page.getByRole('button', { name: /new task|add task|new planned task/i }).first().click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor({ state: 'visible', timeout: 10000 });
      await dialog.getByLabel('Task title', { exact: true }).fill(taskTitle);
      await dialog.getByLabel('Day block', { exact: true }).selectOption('morning');
      await dialog.getByLabel('Priority', { exact: true }).selectOption('high');
      await dialog.getByLabel('Category', { exact: true }).fill(taskCategory);
      await dialog.getByLabel('Est. minutes', { exact: true }).fill('45');
      await dialog.getByLabel('Recurrence', { exact: true }).selectOption('none');
      await dialog.getByLabel('Notes', { exact: true }).fill(taskNotes);
      ctx.taskLinked = false;
      try {
        await dialog.getByLabel('Link to goal (optional)', { exact: true }).selectOption(records.goal.id, { timeout: 3000 });
        ctx.taskLinked = true;
      } catch { /* linking is optional; recorded in evidence */ }
      await dialog.getByRole('button', { name: 'Create Task', exact: true }).click();
      await closeDialogOrExplain(dialog);
      await page.getByText(taskTitle).first().waitFor({ state: 'visible', timeout: 10000 });
      await h.screenshot('scenario-a-ui-04-task-created.png');
      return { taskTitle, linkedToGoalViaUi: ctx.taskLinked };
    });

    await step(h, 'taskIdb', ['taskCreateUi'], async () => {
      const r = await waitForRecord(h, 'tasks', (t) => t.title === taskTitle);
      check(r.matches.length === 1, `expected exactly 1 task record, found ${r.matches.length}`);
      const t = r.matches[0];
      expectFields(t, {
        title: taskTitle,
        notes: taskNotes,
        block: 'morning',
        priority: 'high',
        category: taskCategory,
        estimatedMinutes: 45,
        recurrence: 'none',
        completed: false,
        goalId: ctx.taskLinked ? records.goal.id : undefined,
      }, 'task');
      check(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(t.date), `task date malformed: ${t.date}`);
      check(typeof t.id === 'string' && t.id.startsWith('task-'), `unexpected task id ${t.id}`);
      const after = await snap(h, '05-after-task');
      const afterCount = after.stores?.tasks?.count;
      check(afterCount === ctx.tasksBefore.length + 1, `tasks count ${ctx.tasksBefore.length} -> ${afterCount}, expected +1`);
      records.task = t;
      return { id: t.id, record: t, countBefore: ctx.tasksBefore.length, countAfter: afterCount, goalLinkVerified: ctx.taskLinked };
    });

    // 5. Reflection through the Daily Reflection form on /planner
    await step(h, 'reflectionCreateUi', ['taskIdb'], async () => {
      const before = await snap(h, '06-before-reflection');
      ctx.reflBefore = before.stores?.reflections?.records || [];
      check(!JSON.stringify(ctx.reflBefore).includes(runId), 'run marker already present before reflection');
      await page.getByLabel('What stood out today?', { exact: true }).fill(reflContent);
      await page.getByLabel('One win or gratitude', { exact: true }).fill(reflWin);
      await page.getByLabel('Energy level', { exact: true }).selectOption('5');
      await page.getByRole('button', { name: /save (additional )?reflection/i }).click();
      await page.getByText(reflContent).first().waitFor({ state: 'visible', timeout: 10000 });
      await h.screenshot('scenario-a-ui-05-reflection-saved.png');
      return { reflContent };
    });

    await step(h, 'reflectionIdb', ['reflectionCreateUi'], async () => {
      const r = await waitForRecord(h, 'reflections', (x) => x.content === reflContent);
      check(r.matches.length === 1, `expected exactly 1 reflection record, found ${r.matches.length}`);
      const x = r.matches[0];
      expectFields(x, {
        content: reflContent,
        gratitudeOrWin: reflWin,
        energyLevel: 5,
        date: records.task.date,
      }, 'reflection');
      check(typeof x.id === 'string' && x.id.startsWith('ref-'), `unexpected reflection id ${x.id}`);
      const after = await snap(h, '07-after-reflection');
      const afterCount = after.stores?.reflections?.count;
      check(afterCount === ctx.reflBefore.length + 1, `reflections count ${ctx.reflBefore.length} -> ${afterCount}, expected +1`);
      records.reflection = x;
      return { id: x.id, record: x, countBefore: ctx.reflBefore.length, countAfter: afterCount };
    });

    // 6. Reload and re-verify
    await step(h, 'reload', ['goalIdb', 'taskIdb', 'reflectionIdb'], async () => {
      const t0 = Date.now();
      const resp = await page.reload({ waitUntil: 'load', timeout: 30000 });
      h.navigationEvents.push({
        url: page.url(), type: 'reload', startedAt: new Date(t0).toISOString(), ok: resp ? resp.ok() : true,
        status: resp?.status?.() ?? null, finalUrl: page.url(), error: null, durationMs: Date.now() - t0,
      });
      await page.waitForTimeout(1500);
      ctx.reloadSnap = await snap(h, '08-after-reload');
      check(ctx.reloadSnap.ok, 'IndexedDB snapshot failed after reload');
      return { url: page.url() };
    });

    const reloadCheck = (store, key, expected, label) => async () => {
      const recs = ctx.reloadSnap.stores?.[store]?.records || [];
      const found = recs.filter((r) => r.id === records[key].id);
      check(found.length === 1, `${label}: expected 1 record with id ${records[key].id} after reload, found ${found.length}`);
      expectFields(found[0], expected, `${label} (post-reload)`);
      return { id: found[0].id, identicalToPreReload: JSON.stringify(found[0]) === JSON.stringify(records[key]), record: found[0] };
    };
    await step(h, 'reloadGoal', ['reload'], reloadCheck('goals', 'goal', {
      title: goalTitle, description: goalDescription, category: ctx.goalCategory, horizon: 'medium',
      targetDate: goalTargetDate, status: 'active', priority: 'high', notes: goalNotes,
    }, 'goal'));
    await step(h, 'reloadTask', ['reload'], reloadCheck('tasks', 'task', {
      title: taskTitle, notes: taskNotes, block: 'morning', priority: 'high', category: taskCategory,
      estimatedMinutes: 45, recurrence: 'none', completed: false, date: records.task?.date, goalId: records.task?.goalId,
    }, 'task'));
    await step(h, 'reloadReflection', ['reload'], reloadCheck('reflections', 'reflection', {
      content: reflContent, gratitudeOrWin: reflWin, energyLevel: 5, date: records.reflection?.date,
    }, 'reflection'));

    await step(h, 'reloadUiVisible', ['reload'], async () => {
      await page.getByText(taskTitle).first().waitFor({ state: 'visible', timeout: 10000 });
      await page.getByText(reflContent).first().waitFor({ state: 'visible', timeout: 10000 });
      await h.screenshot('scenario-a-ui-06-after-reload-planner.png');
      await h.goto(`${h.ORIGIN}/goals`);
      await page.getByText(goalTitle).first().waitFor({ state: 'visible', timeout: 10000 });
      await h.screenshot('scenario-a-ui-07-after-reload-goals.png');
      return { plannerShowsTaskAndReflection: true, goalsShowsGoal: true };
    });

    // Destructive deletion must never remove data before an explicit confirmation.
    await step(h, 'goalDeleteConfirmation', ['reloadUiVisible'], async () => {
      const isGoal = (g) => g.id === records.goal.id;
      const confirmBtn = page.getByTestId('confirm-dialog-confirm');
      check(!(await confirmBtn.isVisible().catch(() => false)), 'confirmation dialog must be closed before delete is requested');

      await page.getByRole('button', { name: `Delete goal ${goalTitle}` }).click();
      await confirmBtn.waitFor({ state: 'visible', timeout: 10000 });
      const pending = await waitForRecord(h, 'goals', isGoal, 1000);
      check(pending.matches.length === 1, 'goal must still exist in IndexedDB while confirmation is pending');
      await h.screenshot('scenario-a-ui-08-delete-confirmation.png');

      // Cancelling keeps the record untouched.
      await page.getByRole('dialog', { name: 'Delete this goal?' }).getByRole('button', { name: 'Cancel' }).click();
      await confirmBtn.waitFor({ state: 'hidden', timeout: 5000 });
      const afterCancel = await waitForRecord(h, 'goals', isGoal, 3000);
      check(afterCancel.matches.length === 1, 'goal must still exist after cancelling deletion');

      // Confirming removes it.
      await page.getByRole('button', { name: `Delete goal ${goalTitle}` }).click();
      await confirmBtn.waitFor({ state: 'visible', timeout: 10000 });
      await confirmBtn.click();
      const gone = await waitRecordGone(h, 'goals', isGoal);
      check(gone.gone, 'goal was not removed from IndexedDB after confirming deletion');
      await h.screenshot('scenario-a-ui-09-after-goal-delete.png');
      return { pendingKeptRecord: true, cancelKeptRecord: true, confirmedDeletionRemovedRecord: true };
    });
  } finally {
    let serviceWorkerRuntime = null;
    try {
      serviceWorkerRuntime = await page.evaluate(async () => ({
        registrationsBlockedByHarness: window.__VOSSAN_E2E_SW_REGISTRATIONS_BLOCKED__ || 0,
        activeRegistrations: navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : null,
        hasController: navigator.serviceWorker ? Boolean(navigator.serviceWorker.controller) : null,
      }));
    } catch (e) {
      serviceWorkerRuntime = { error: String(e) };
    }
    const allPass = Object.keys(verdicts).length > 0 && Object.values(verdicts).every((v) => v === 'PASS');
    const overall = allPass ? 'PASS' : (Object.values(verdicts).includes('FAIL') ? 'FAIL' : 'NOT DETERMINED');
    const evidence = buildEvidence(h, {
      scenario: 'A',
      variant: 'ui-workflow',
      runId,
      startedAt,
      finishedAt: new Date().toISOString(),
      overall,
      verdicts,
      details,
      records,
      snapshots,
      serviceWorkerRuntime,
      sourceFreshness,
    });
    try { writeEvidence(h.REPO, 'scenario-a-ui-evidence.json', evidence); } catch (e) { console.error('[evidence] write failed', e); }

    log('\n===== SCENARIO A VERDICTS =====');
    for (const [k, v] of Object.entries(verdicts)) log(`${v.padEnd(8)} ${k}`);
    log(`OVERALL  ${overall}`);
    log(`runId=${runId} browser=${h.browser?.version?.()}`);
    const cats = evidence.network?.countsByCategory;
    log(`[network] total=${evidence.network?.coverage?.totalRequests} byCategory=${JSON.stringify(cats)} failed=${(evidence.network?.failedRequests || []).length}`);
    log(`[console] total=${(evidence.consoleMessages || []).length} errors=${(evidence.consoleMessages || []).filter((m) => m.type === 'error').length} pageErrors=${(evidence.pageErrors || []).length}`);
    log(`[sw] ${JSON.stringify(serviceWorkerRuntime)} stubbed=${(h.distStats?.serviceWorker || []).length}`);
    process.exitCode = overall === 'PASS' ? 0 : 1;
    await h.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
