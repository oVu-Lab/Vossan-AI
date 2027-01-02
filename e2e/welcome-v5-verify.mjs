#!/usr/bin/env node
/**
 * Welcome production checks. Run after build with an isolated Chromium executable.
 * Use --mode=matrix --mcp=<local-origin> to prepare isolated Playwright MCP checks.
 * Keep the filename stable for existing automation.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  SWIFTSHADER_LAUNCH_ARGS, detectChromium, detectPlaywright, launchSwiftShaderBrowser,
  parseCliFlags, readCspFromHeaders, resolveRepoRoot, startCspStaticServer,
} from '../docs/design/welcome-v5-plan/tools/_shared.mjs';

const { flags } = parseCliFlags();
if (flags.help || process.argv.includes('-h')) {
  console.log('Options: --mode=core|matrix --mcp=<local-origin> --update-posters [--posters-only] [--png-only] --chromium=<path> --root=<path> --snap-dir=<dir>');
  process.exit(0);
}
const root = resolveRepoRoot(flags.root);
const out = path.resolve(flags['snap-dir'] ?? '/tmp/vossan-welcome-matrix');
const mode = flags['posters-only'] ? 'posters' : flags.mode ?? 'core';
const matrix = mode === 'matrix';
const require = createRequire(path.join(root, 'package.json'));
const report = { mode, out, failures: [], metrics: {}, posters: {}, screenshots: [] };
const fail = msg => { report.failures.push(msg); console.error(msg); };
const check = (ok, msg) => { if (!ok) fail(msg); };
const snap = async (page, label, fullPage = false) => {
  const png = await page.screenshot({ path: out + '/' + label + '.png', fullPage, timeout: 25000 });
  report.screenshots.push(label);

  return png;
};
const step = (page, time) => page.evaluate(t => window.__wxStage.stepTo(t), time);
const id = (page, name) => page.getByTestId(name);

async function withPage(label, width, height, theme, fn, reduced = false) {
  const context = await browser.newContext({
    viewport: { width, height }, colorScheme: theme, deviceScaleFactor: 1,
    reducedMotion: reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block',
  });
  await context.addInitScript(value => {
    if (!localStorage.getItem('vossan_wx_theme')) localStorage.setItem('vossan_wx_theme', value);
  }, theme);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = new Set();
  page.on('pageerror', e => errors.add(e.message));
  page.on('console', m => { if (m.type() !== 'error') return;
    if (label.startsWith('missing-') && (/net::ERR_FAILED/.test(m.text()) ||
      (/dynamically imported module/.test(m.text()) && (m.text().includes(label.slice(8)) ||
        (label === 'missing-welcome-demo' && m.text().includes('/WelcomeLiveDemo-')))))) return;
    errors.add(m.text().slice(0, 300)); });
  await page.route('**/*', async route => {
    const request = route.request();
    if (!request.url().startsWith(server.baseUrl)) return route.abort();
    if (request.resourceType() !== 'document' || !/^\/(?:welcome\/?)?$/.test(request.url().slice(server.baseUrl.length).split('?')[0])) return route.continue();
    const response = await route.fetch();
    const headers = response.headers();
    headers['content-security-policy'] = server.csp;
    await route.fulfill({ response, headers });
  });
  try {
    await fn(page);
  } catch (e) {
    fail(label + ' ' + e.message.slice(0, 590));
    await snap(page, label + '-error').catch(() => {});
  } finally {
    for (const error of errors) fail(label + ' ' + error);
    await context.close();
  }
}

async function open(page, suffix = '', theme = 'dark') {
  await page.goto(server.baseUrl + '/welcome' + suffix, { waitUntil: 'networkidle' });
  if (await page.evaluate(() => document.documentElement.classList.contains('dark')) !== (theme === 'dark')) {
    await id(page, 'marketing-theme-toggle').click();
  }
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  if (suffix.includes('wxverify=1')) {
    await page.waitForFunction(() => !!window.__wxStage);
    await page.evaluate(() => window.__wxStage.ready);
    await step(page, 1.2);
  }
}

// Save the rendered color attachment, excluding the DOM title and all controls.
async function poster(page, theme) {
  const sharp = require('sharp');
  const url = await page.locator('canvas.wx-stage-canvas').evaluate(el => el.toDataURL());
  const texture = Buffer.from(url.split(',')[1], 'base64');
  const box = await page.locator('.wx-hero').boundingBox();
  if (!box || box.y + box.height !== page.viewportSize().height) throw Error('Invalid stage viewport');
  const crop = { left:0, top:box.y, width:box.width, height:box.height };
  const background = theme === 'dark' ? '#05070b' : '#f6fbff';
  const sample = await sharp(texture).extract(crop).flatten({ background }).png().toBuffer();
  const file = path.join(out, 'stage-' + theme + box.width + '.png');
  fs.writeFileSync(file, sample);
  if (box.width !== 390) return;
  const frame = await sharp({ create: { width:1800, height:2250, channels:3, background } })
    .composite([{ input:await sharp(path.join(out, 'stage-' + theme + '1440.png')).resize(1800,1000,{ fit:'fill' }).png().toBuffer(), top:0, left:0 },
      { input:await sharp(sample).resize(700,1250,{ fit:'fill' }).png().toBuffer(), top:1000, left:0 }]).png().toBuffer();
  const { channels } = await sharp(frame).stats();
  if (channels.every(c => c.max - c.min < 45)) throw Error('Blank stage');
  fs.writeFileSync(path.join(out, 'stage-' + theme + '.png'), frame);
  if (flags['png-only']) return;
  const quality = 65;
  const data = await sharp(frame).avif({ quality, effort: 4 }).toBuffer();
  fs.writeFileSync(path.join(root, 'src/presentation/marketing/welcome/fallback', 'hero-poster-' + theme + '.avif'), data);
  report.posters[theme] = { quality, bytes: data.length };
}

async function audit(page, label, hero = false) {
  const data = await page.evaluate(first => {
    const small = [], occluded = [];
    const query = first ? '.obs-header button,.obs-header a,.wx-hero button,.wx-hero a' : 'main button,main a,main input,main summary,.obs-footer a';
    for (const el of document.querySelectorAll(query)) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || (!first && (r.top > innerHeight || r.bottom < 0))) continue;
      const name = el.dataset.testid || el.ariaLabel || el.textContent.trim().slice(0, 32);
      if (r.width < 43.99 || r.height < 43.99) small.push([name, r.width, r.height]);
      if (first) {
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (r.left < -.01 || r.right > innerWidth + .01 || r.top < -.01 || r.bottom > innerHeight + .01 || !el.contains(hit)) occluded.push(name);
      }
    }
    const hero = document.querySelector('.wx-hero').getBoundingClientRect();
    const heading = document.querySelector('.wx-title h1').getBoundingClientRect();
    const actions = document.querySelector('.wx-actions').getBoundingClientRect();
    const aligned = heading.left >= 0 && heading.right <= innerWidth && heading.bottom <= actions.top &&
      actions.bottom <= hero.bottom && document.querySelectorAll('.wx-hero button,.wx-hero a').length === 2;
    const singleStage = document.querySelectorAll('.wx-stage-canvas').length === 1;
    const canvas = document.querySelector('canvas.wx-stage-canvas');
    return {
      aligned, singleStage,
      overflow: document.documentElement.scrollWidth - innerWidth,
      inline: document.querySelectorAll('style').length, small, occluded,
      clearance: innerHeight - hero.bottom, headerOverlap: document.querySelector('.obs-header').getBoundingClientRect().bottom - hero.top,
      saira: [...document.fonts].some(f => f.family.includes('Saira Condensed') && f.status === 'loaded'),
      rendered: canvas?.dataset.stageReady === 'true' && window.__wxStage?.getStats().triangles > 0,
    };
  }, hero);
  report.metrics[label] = data;
  check(!data.overflow && !data.inline && !data.small.length && !data.occluded.length, label + ' layout/CSP: ' + JSON.stringify(data));
  if (hero) check(data.aligned && data.singleStage && Math.abs(data.clearance) <= .01 && Math.abs(data.headerOverlap) <= .01 && data.saira && data.rendered, label + ' hero: ' + JSON.stringify(data));
}

async function jump(page, section, time) {
  await page.locator('#' + section).evaluate(e => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
  const lazy = { demo: 'live-demo-deck', modules: 'modules-active-bay', privacy: 'privacy-airgap-svg' };
  if (lazy[section]) await id(page, lazy[section]).waitFor({ state: 'attached' });
  await page.waitForTimeout(135);
  await step(page, time);
}

// Compare actual composited pixels with and without the transparent layer at
// the same virtual time. A nonempty canvas hidden behind an opaque plate fails.
async function visibleImpact(page, label) {
  const overlay = id(page, 'demo-impact');
  const painted = await snap(page, label);
  const box = await overlay.boundingBox();
  if (!box) throw Error('Impact canvas has no layout');
  const pointer = await overlay.evaluate(el => getComputedStyle(el).pointerEvents);
  check(pointer === 'none', label + ' intercepted controls');
  const unpainted = await overlay.evaluate(el => {
    el.hidden = true;
  }).then(() => page.screenshot()).finally(() => overlay.evaluate(el => { el.hidden = false; }));
  const visible = await page.evaluate(async ({ a, b, box }) => {
    const decode = async png => {
      const blob = new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type:'image/png' });
      const bitmap = await createImageBitmap(blob);
      const ctx = new OffscreenCanvas(innerWidth, innerHeight).getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      return ctx.getImageData(0, 0, innerWidth, innerHeight).data;
    };
    const data = await decode(a);
    const baseline = await decode(b);
    let count = 0;
    for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(innerHeight, box.y + box.height); y++) {
      for (let x = Math.max(0, Math.floor(box.x)); x < Math.min(innerWidth, box.x + box.width); x++) {
        const n = (y * innerWidth + x) * 4;
        if (Math.max(...[0,1,2].map(i => Math.abs(data[n+i] - baseline[n+i]))) > 32) count++;
      }
    }
    return count;
  }, { a:painted.toString('base64'), b:unpainted.toString('base64'), box });
  report.metrics[label] = { visibleImpactPixels: visible };
  check(visible >= 120, label + ' hidden impact, only ' + visible + ' changed pixels');
}

async function consoleRun(page, label) {
  await id(page, 'hero-try-live').click();
  await page.waitForFunction(() => location.hash === '#demo');
  await jump(page, 'demo', 2.4);
  const read = page.locator('#demo [data-vfx-xp-target=true]');
  const xp = async total => {
    check((await read.innerText()).includes(String(total)), label + ' unexpected demo score: ' + await read.innerText());
    check((await page.locator('#launch .wx-exit').innerText()).includes(String(total)), label + ' footer total out of sync');
  };
  await xp(6400);
  await snap(page, label + '-demo');
  await audit(page, label + '-demo');
  await id(page, 'demo-task-t1').click();
  await xp(6420);
  await id(page, 'demo-task-t2').click();
  await xp(6440);
  await id(page, 'demo-tab-habits').click();
  await id(page, 'demo-habit-run').click();
  await xp(6455);
  await id(page, 'demo-habit-journal').click();
  await xp(6470);
  await id(page, 'demo-tab-focus').click();
  await step(page, 4.3);
  const sprint = id(page, 'demo-focus-preset-sprint-3s');
  await sprint.click();
  await step(page, 7.29);
  await xp(6470);
  await step(page, 7.32);
  await step(page, 7.57);
  await xp(6505);
  check(/13/.test(await page.locator('.wx-callout output').innerText()), label + ' did not reach Lv 13');
  await step(page, 7.78);
  check(await id(page, 'demo-xp-pct').innerText() === '100%', label + ' missed level cap');
  await visibleImpact(page, label + '-lv13-impact');
  await id(page, 'demo-tab-habits').click();
  await step(page, 7.84);
  check(await id(page, 'demo-xp-pct').innerText() === '100%', label + ' tab interrupted peak');
  await id(page, 'demo-tab-focus').click();
  await step(page, 7.95);
  check(await id(page, 'demo-xp-pct').innerText() === '0%', label + ' new level did not start at zero');
  await step(page, 8.33);
  check(/13/.test(await id(page, 'demo-level-slab').innerText()), label + ' meter did not roll over');
  check(await id(page, 'demo-xp-pct').innerText() === '1%', label + ' meter did not settle');
  const receipt = await page.locator('.wx-callout output').evaluate(el => {
    const style = getComputedStyle(el);
    const luminance = rgb => {
      const [r, g, b] = rgb.match(/\d+/g).map(Number).map(c => c / 255)
        .map(s => s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    const a = luminance(style.color), b = luminance(style.backgroundColor);
    return { opaque: style.backgroundColor.startsWith('rgb('), contrast: (Math.max(a,b)+.05)/(Math.min(a,b)+.05) };
  });
  check(receipt.opaque && receipt.contrast >= 4.5, label + ' LV13 receipt contrast ' + JSON.stringify(receipt));
  check(await page.locator('[role=tabpanel] > :not([inert])').count() === 1, label + ' duplicate active channels');
  await snap(page, label + '-lv13');
  await sprint.click();
  await step(page, 11.4);
  await xp(6505);
  await id(page, 'demo-reset-btn').click();
  await xp(6400);
  for (const tab of ['habits', 'planner']) {
    await id(page, 'demo-tab-' + tab).click();
    const at = tab === 'habits' ? 11.65 : 12.55;
    await step(page, at);
    await snap(page, label + '-' + tab);
    await audit(page, label + '-' + tab);
    const item = tab === 'habits' ? 'demo-habit-run' : 'demo-task-t1';
    await id(page, item).click();
    await step(page, at + .21);
    await xp(tab === 'planner' ? 6420 : 6415);
    await visibleImpact(page, label + '-' + tab + '-impact');
    await step(page, at + .64);
    await id(page, item).click();
    await xp(6400);
  }
}

async function sections(page, label) {
  const anchors = ['modules', 'privacy', 'how', 'proof', 'pricing', 'faq', 'launch'];
  for (const [index, section] of anchors.entries()) {
    await jump(page, section, 14 + index);
    if (section === 'modules') {
      await id(page, 'module-card-habits').click();
      await page.locator('[data-testid=modules-active-bay][data-active-module=habits]').waitFor();
      await id(page, 'module-card-focus').hover();
      check(await id(page, 'module-card-habits').getAttribute('aria-pressed') === 'true' &&
        await id(page, 'modules-active-bay').getAttribute('data-active-module') === 'habits', 'Hover changed the selected module');
      check(await id(page, 'modules-active-spec-link').getAttribute('href') === '/features/habits', 'Wrong active module');
    } else if (section === 'privacy') {
      await id(page, 'privacy-mode-e2ee').click();
      check(/Encrypted before upload/i.test(await id(page, 'privacy-mode-status').innerText()), 'Missing E2EE path');
    }
    await step(page, 14.35 + index);
    await snap(page, label + '-' + section);
    await audit(page, label + '-' + section);
  }
  await page.evaluate(() => scrollTo({ top:0, behavior:'instant' }));
  await step(page, 22);
  await snap(page, label + '-full', true);
}

async function smoke(page) {
  const cold = [];
  const track = req => { if (/welcome-(stage|fx|demo|blueprints)|WelcomeLiveDemo/i.test(req.url())) cold.push(req.url()); };
  page.on('request', track);
  await open(page);
  await page.waitForTimeout(400);
  page.off('request', track);
  report.cold = cold;
  check(cold.some(url => /welcome-stage/.test(url)), 'Stage did not preload');
  await id(page, 'marketing-theme-toggle').click();
  await page.reload({ waitUntil: 'networkidle' });
  for (const route of ['/welcome', '/about', '/pricing', '/welcome/', '/']) {
    if (route !== '/welcome') await page.goto(server.baseUrl + route, { waitUntil: 'networkidle' });
    if (route !== '/') check(await page.evaluate(() => !document.documentElement.classList.contains('dark')), route + ' lost light theme');
  }
}

async function controls(page, mobile) {
  await open(page, mobile ? '' : '?vfx=off');
  if (!mobile) {
    await page.keyboard.press('Tab');
    for (const name of ['marketing-header-launch', 'welcome-launch']) {
      const cta = id(page, name);
      await cta.focus();
      const inset = await cta.evaluate(el => {
        const style = getComputedStyle(el.querySelector('.obs-cta-face') ?? el);
        return el.matches(':focus-visible') && style.outlineStyle === 'solid' &&
          parseFloat(style.outlineWidth) >= 2 && parseFloat(style.outlineOffset) <= -5;
      });
      check(inset, name + ' lacks a visible inset keyboard ring');
    }
  }
  const button = mobile ? page.getByRole('button', { name:'Open menu' }) : id(page, 'marketing-vfx-toggle');
  await button.press('Enter');
  const panel = mobile ? '#wx-nav' : '#wx-vfx-menu';
  await page.locator(panel + ' :focus').waitFor();
  await page.keyboard.press('Escape');
  check(await button.evaluate(el => el === document.activeElement), 'Escape lost focus');
  await button.click();
  await page.locator(panel).waitFor();
  await page.mouse.click(4, 3);
  await page.locator(panel).waitFor({ state: 'hidden' });
  for (const tier of ['lite', 'overdrive', 'standard']) {
    await button.click();
    await page.locator(panel).getByRole('radio', { name: tier, exact: true }).click();
    check(await page.locator('.wx-root').getAttribute('data-wx-vfx') === tier, 'Tier mismatch ' + tier);
  }
  await page.mouse.click(mobile ? 272 : 900, 430);
  await page.waitForTimeout(240);
  const data = await page.evaluate(() => ({
    static: document.querySelector('.wx-root').dataset.static,
    canvases: document.querySelectorAll('canvas.wx-stage-canvas').length,
    running: document.getAnimations().filter(a => a.playState === 'running').length,
  }));
  check(data.static === 'true' && !data.canvases && !data.running, 'Static mode animated: ' + JSON.stringify(data));
  const count = await page.evaluate(() => {
    let launches = 0;
    window.addEventListener('vossan:launch', () => { launches++; });
    document.querySelector('[data-testid="welcome-launch"]').click();
    return launches;
  });
  check(count === 1, 'Launch did not emit exactly once');
}

async function delayedConsole(page) {
  let resume;
  const held = new Promise(resolve => { resume = resolve; });
  await page.route('**/welcome-demo-*.js', async route => {
    await held;
    await route.continue();
  });
  await open(page, '?vfx=off');
  try {
    const pending = page.waitForRequest('**/welcome-demo-*.js');
    await id(page, 'hero-try-live').click();
    await pending;
    check(!await id(page, 'live-demo-deck').count(), 'Deferred console mounted early');
    check(await id(page, 'welcome-launch').isEnabled(), 'Slow console blocked launch');
  } finally { resume(); }
  await id(page, 'demo-task-t1').click();
  check((await page.locator('.wx-meter').innerText()).includes('6420'), 'Delayed console did not settle');
}

async function unavailable(page, entry) {
  let requests = 0, navigations = 0;
  page.on('request', request => { if (request.resourceType() === 'document') navigations++; });
  await page.route('**/' + entry + '-*.js', route => { requests++; return route.abort(); });
  await open(page);
  if (entry === 'welcome-blueprints') {
    await page.locator('.wx-top nav a[href$="#modules"]').click();
    await page.locator('[data-preview-unavailable=modules] a').first().waitFor();
    await page.locator('#privacy').scrollIntoViewIfNeeded();
    await page.locator('[data-preview-unavailable=privacy]').waitFor();
  } else if (entry === 'welcome-demo') {
    await id(page, 'hero-try-live').click();
    await page.locator('[data-preview-unavailable=demo]').waitFor();
  } else {
    await page.mouse.click(931, 444);
    await page.waitForLoadState('networkidle');
    await id(page, 'hero-try-live').click();
    await id(page, 'demo-task-t1').waitFor();
  }
  check(requests > 0 && navigations === 1, entry + ' missing chunk did not stay local');
  check(await id(page,'welcome-launch').isVisible() && await page.locator('#launch').isVisible(), entry + ' lost the page');
}

async function viewport(width, height, theme) {
  const label = width + '-' + theme;
  await withPage(label, width, height, theme, async page => {
    await open(page, '?wxverify=1&wxtier=t2', theme);
    if (mode === 'posters' || (flags['update-posters'] && [1440,390].includes(width))) {
      await poster(page, theme);
      if (mode === 'posters') return;
    }
    await audit(page, label, true);
    const first = await snap(page, label);
    if (width === 1440 || width === 390) {
      await step(page, 1.2);
      check(first.equals(await page.screenshot()), label + ' repeat frame differs');
      await page.mouse.click(width * .78, height * .62);
      await step(page, 1.355);
      const cut = await snap(page, label + '-cut');
      check(!first.equals(cut), label + ' cut did not render');
      await audit(page, label + '-cut', true);
      await id(page,'welcome-launch').hover();
      await step(page, 2.2);
      await audit(page, label + '-lock', true);
      check(await page.locator('.wx-sight').evaluate(el => {
        const s = getComputedStyle(el);
        return s.visibility === 'hidden' || s.opacity === '0';
      }), label + ' duplicate CTA sight');
      await page.mouse.move(0, 0);
      if (width === 390) {
        await jump(page, 'launch', 5);
        await snap(page, label + '-launch');
        await audit(page, label + '-launch');
      } else {
        await consoleRun(page, label);
        await sections(page, label);
      }
    }
  });
}

async function runCase(test) {
  const [name, w, h, theme] = test;
  if (name === 'viewport') return viewport(w, h, theme);
  if (name === 'smoke') return withPage(name, 1440, 900, 'dark', smoke);
  if (name === 'slow-demo') return withPage(name, 1024, 768, 'dark', delayedConsole);
  if (name === 'reduced') return withPage(name, 360, 800, 'dark', page => controls(page, true), true);
  if (name === 'off') return withPage(name, 1280, 720, 'dark', page => controls(page, false));
  return withPage('missing-' + name, 1280, 720, 'dark', page => unavailable(page, name));
}

const dimensions = [[1440,900], [390,844]];
if (mode !== 'posters') dimensions.push([360,800]);
if (matrix) dimensions.push([1280,720], [1024,768], [768,1024], [375,667], [2100,900]);
const cases = mode === 'posters' ? [] : [['smoke']];
for (const theme of ['dark', 'light']) {
  for (const [width, height] of dimensions) cases.push(['viewport', width, height, theme]);
}
if (matrix) {
  for (const name of ['slow-demo','welcome-demo','welcome-blueprints','welcome-stage','welcome-fx','reduced','off']) cases.push([name]);
}

if (!fs.existsSync(path.join(root, 'dist/index.html'))) throw Error('Build dist first.');
fs.mkdirSync(out, { recursive:true });
// MCP runs the same assertions with a fresh context per case. Node only prepares the
// callbacks here. The MCP client collects their returned reports in execution order.
if (flags.mcp) {
  const baseUrl = new URL(flags.mcp);
  if (baseUrl.hostname !== '127.0.0.1' || mode === 'posters' || flags['update-posters']) throw Error('Expected local matrix or core run');
  const config = { server: { baseUrl:baseUrl.origin, csp:readCspFromHeaders(root) }, flags, mode, out, report };
  const helpers = [withPage, open, audit, jump, visibleImpact, consoleRun, sections, smoke, controls, delayedConsole, unavailable, viewport, runCase];
  for (const [i, test] of cases.entries()) {
    const callback = `async page => {
      const browser = await page.context().browser().browserType().launch({
        headless: true, args: ${JSON.stringify(SWIFTSHADER_LAUNCH_ARGS)}
      });
      const {server, flags, mode, out, report} = ${JSON.stringify(config)};
      const fail = msg => report.failures.push(msg);
      const check = ${check}, snap = ${snap}, step = ${step}, id = ${id};
      ${helpers.join('\n')}
      try { await runCase(${JSON.stringify(test)}); } finally { await browser.close(); }
      return report;
    }`;
    fs.writeFileSync(path.join(out, 'case-' + i + '.js'), callback);
  }
  console.log('Prepared', cases.length, 'Playwright MCP cases in', out);
  process.exit(0);
}
const bin = process.env.PATH.split(path.delimiter).find(dir => fs.existsSync(path.join(dir, 'playwright-core')));
const pw = bin ? require(path.resolve(bin, '../playwright-core')) : detectPlaywright(root).module;
if (!pw) throw Error('Use npx -p playwright-core or PLAYWRIGHT_MODULE_PATH.');
const executable = detectChromium(pw, flags.chromium);
if (!executable.ok) throw Error(executable.reason);
const browser = await launchSwiftShaderBrowser(pw, executable.executablePath);
const server = await startCspStaticServer(root);
try {
  for (const test of cases) await runCase(test);
} finally {
  fs.writeFileSync(path.join(out, mode + '.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
console.log(mode, report.screenshots.length, 'captures,', report.failures.length, 'failures');
if (report.failures.length) process.exitCode = 1;
