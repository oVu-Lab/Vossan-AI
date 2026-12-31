#!/usr/bin/env node
/**
 * v8 production checks. Run after build with an isolated Chromium executable.
 * npx -p playwright-core -c 'node e2e/welcome-v5-verify.mjs --mode=matrix'
 * Keep the filename stable for existing automation.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  detectChromium, detectPlaywright, launchSwiftShaderBrowser,
  parseCliFlags, resolveRepoRoot, startCspStaticServer,
} from '../docs/design/welcome-v5-plan/tools/_shared.mjs';

const { flags } = parseCliFlags();
if (flags.help || process.argv.includes('-h')) {
  console.log('Options: --mode=core|matrix --update-posters [--posters-only] [--png-only] --chromium=<path> --root=<path> --snap-dir=<dir>');
  process.exit(0);
}
const root = resolveRepoRoot(flags.root);
const out = path.resolve(flags['snap-dir'] ?? '/tmp/vossan-v85-snaps');
const mode = flags['posters-only'] ? 'posters' : flags.mode ?? 'core';
const matrix = mode === 'matrix';
const require = createRequire(path.join(root, 'package.json'));
const report = { mode, out, failures: [], metrics: {}, posters: {}, screenshots: [] };
const fail = msg => { report.failures.push(msg); console.error(msg); };
const check = (ok, msg) => { if (!ok) fail(msg); };
const snap = async (page, label, fullPage = false) => {
  const png = await page.screenshot({ path: path.join(out, label + '.png'), fullPage, timeout: 25000 });
  report.screenshots.push(label);
  console.log('Captured', label);
  return png;
};
const step = (page, time) => page.evaluate(t => window.__wxStage.stepTo(t), time);
const id = (page, name) => page.getByTestId(name);

async function withPage(label, width, height, theme, fn, reduced = false) {
  const context = await browser.newContext({
    viewport: { width, height }, colorScheme: theme, deviceScaleFactor: 1,
    reducedMotion: reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block',
  });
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
    if (request.resourceType() !== 'document' || new URL(request.url()).pathname !== '/welcome') return route.continue();
    const response = await route.fetch();
    const headers = response.headers();
    headers['content-security-policy'] = server.csp.replace("style-src-attr 'unsafe-inline'", "style-src-attr 'none'");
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
  const box = await page.locator('.wx-field').boundingBox();
  if (!box || box.width < 900 || box.height < 220 || box.y + box.height > 900) throw Error('Invalid command viewport');
  const crop = { left:Math.round(box.x), top:Math.round(box.y), width:Math.round(box.width), height:Math.round(box.height) };
  console.log('Command field', crop);
  const frame = await sharp(texture).extract(crop)
    .flatten({ background: theme === 'dark' ? '#05070b' : '#f6fbff' }).png().toBuffer();
  const { channels } = await sharp(frame).stats();
  if (channels.every(c => c.max - c.min < 45)) throw Error('Blank stage');
  fs.writeFileSync(path.join(out, 'stage-' + theme + '.png'), frame);
  if (flags['png-only']) return;
  for (let quality = 66; quality >= 22; quality -= 4) {
    const data = await sharp(frame).avif({ quality, effort: 4, chromaSubsampling: '4:4:4' }).toBuffer();
    if (data.length > 60000) continue;
    fs.writeFileSync(path.join(root, 'src/presentation/marketing/welcome/fallback', 'hero-poster-' + theme + '.avif'), data);
    report.posters[theme] = { quality, bytes: data.length };
    console.log('Poster', theme, data.length);
    return;
  }
  throw Error('Could not fit AVIF into 60000 bytes');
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
    const field = document.querySelector('.wx-field').getBoundingClientRect();
    const node = document.querySelector('.wx-node').getBoundingClientRect();
    const title = document.querySelector('.wx-title').getBoundingClientRect();
    const command = document.querySelector('.wx-chain').getBoundingClientRect();
    const nodeOffset = Math.hypot(node.x+node.width/2-field.x-.68*field.width, node.y+node.height/2-field.y-.5*field.height);
    const heading = document.querySelector('.wx-title h1').getBoundingClientRect();
    const xp = document.querySelector('.wx-xp').getBoundingClientRect();
    const separated = heading.top >= xp.bottom || heading.right <= xp.left;
    const aligned = separated && heading.left >= 0 && heading.right <= innerWidth && nodeOffset < 1 && node.left >= field.left && node.right <= field.right &&
      title.bottom <= field.top + .5 && field.bottom <= command.top + .5 && node.top >= field.top && node.bottom <= field.bottom;
    const ports = [...document.querySelectorAll('.wx-keys button i')].every((el,i) => {
      const port = el.getBoundingClientRect();
      return Math.hypot(port.x+port.width/2-field.x-.36*field.width,port.y+port.height/2-field.y-(i+.5)*field.height/4) < 1;
    });
    const canvas = document.querySelector('canvas.wx-stage-canvas');
    return {
      aligned, ports, nodeOffset,
      overflow: document.documentElement.scrollWidth - innerWidth,
      inline: document.querySelectorAll('style,[style]').length, small, occluded,
      clearance: innerHeight - hero.bottom, headerOverlap: document.querySelector('.obs-header').getBoundingClientRect().bottom - hero.top,
      saira: [...document.fonts].some(f => f.family.includes('Saira Condensed') && f.status === 'loaded'),
      rendered: canvas?.dataset.stageReady === 'true' && window.__wxStage?.getStats().triangles > 0,
    };
  }, hero);
  report.metrics[label] = data;
  check(!data.overflow && !data.inline && !data.small.length && !data.occluded.length, label + ' layout/CSP: ' + JSON.stringify(data));
  if (hero) check(data.aligned && data.ports && data.clearance >= -.01 && data.headerOverlap <= .01 && data.saira && data.rendered, label + ' hero: ' + JSON.stringify(data));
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
  const sharp = require('sharp');
  const { data, info } = await sharp(painted).removeAlpha().raw().toBuffer({ resolveWithObject:true });
  const baseline = await sharp(unpainted).removeAlpha().raw().toBuffer();
  let visible = 0;
  for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(info.height, box.y + box.height); y++) {
    for (let x = Math.max(0, Math.floor(box.x)); x < Math.min(info.width, box.x + box.width); x++) {
      const n = (y * info.width + x) * 3;
      if (Math.max(Math.abs(data[n] - baseline[n]), Math.abs(data[n+1] - baseline[n+1]),
        Math.abs(data[n+2] - baseline[n+2])) > 32) visible++;
    }
  }
  report.metrics[label] = { visibleImpactPixels: visible };
  check(visible >= 120, label + ' hidden impact, only ' + visible + ' changed pixels');
}

async function chain(page, label) {
  const skill = key => id(page, 'core-satellite-' + key);
  const read = id(page, 'armor-vault-readout');
  const xp = async total => {
    check((await read.innerText()).includes(String(total)), label + ' unexpected score: ' + await read.innerText());
    const demo = page.locator('#demo [data-vfx-xp-target=true]');
    if (await demo.count()) check((await demo.first().innerText()).includes(String(total)), label + ' demo score mismatch ' + total);
  };
  await xp(6400);
  await skill('level').focus();
  await page.keyboard.press('ArrowDown');
  check(await skill('focus').evaluate(el => el.matches(':focus') && el.dataset.focus === 'true'), label + ' keyboard focus mismatch');
  await skill('habits').hover();
  check(await page.locator('.wx-field').getAttribute('data-cursor') === '2', label + ' hover failed to steer viewport');
  await xp(6400);
  await skill('focus').click();
  await page.locator('.wx-engine[data-steps="1"]').waitFor({ state:'attached' });
  await step(page, 1.58);
  await skill('habits').click();
  await step(page, 1.75);
  await snap(page, label + '-interaction');
  await step(page, 2.18);
  await skill('rest').click();
  await page.locator('.wx-engine[data-match=true]').waitFor({ state:'attached' });
  await step(page, 2.4);
  await snap(page, label + '-burst');
  await xp(6465);
  await step(page, 3.8);
  check(await skill('level').isDisabled(), label + ' accidental change not guarded');
  check(/unlink −65/i.test(await skill('rest').innerText()), label + ' Surge lacks the withdrawal cost');
  check(/Run Overdrive/i.test(await id(page, 'hero-try-live').innerText()), label + ' route CTA missing');
  await snap(page, label + '-overdrive');
  await skill('rest').click();
  await xp(6400);
  await skill('rest').click();
  await xp(6465);
  await jump(page, 'demo', 4.3);
  await xp(6465);
  await snap(page, label + '-demo');
  await audit(page, label + '-demo');
  const sprint = id(page, 'demo-focus-preset-sprint-3s');
  await sprint.click();
  await step(page, 7.32);
  await step(page, 7.57);
  await xp(6500);
  check(/13/.test(await read.innerText()), label + ' did not reach Lv 13');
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
  check(await id(page, 'demo-xp-pct').innerText() === '0%', label + ' meter did not settle');
  const badge = await page.locator('.wx-callout output').evaluate(el => {
    const style = getComputedStyle(el);
    return [style.color, style.backgroundColor];
  });
  check(badge[0] === 'rgb(7, 11, 20)' && badge[1] !== 'rgba(0, 0, 0, 0)', label + ' badge lost dark ink');
  await snap(page, label + '-lv13');
  await sprint.click();
  await step(page, 11.4);
  await xp(6500);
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
    await xp(6415);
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
  check(!cold.length, 'Unrequested chunks: ' + cold.join(', '));
  await id(page, 'marketing-theme-toggle').click();
  await page.reload({ waitUntil: 'networkidle' });
  for (const route of ['/welcome', '/about', '/pricing', '/']) {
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
  const skill = key => id(page, 'core-satellite-' + key);
  await skill('focus').press('Enter');
  await page.locator('.wx-engine[data-steps="1"]').waitFor({ state:'attached' });
  await skill('rest').press('Space');
  check(/6400/.test(await id(page, 'armor-vault-readout').innerText()), 'Invalid chain rewarded');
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

async function delayedCommands(page) {
  let resume;
  const held = new Promise(resolve => { resume = resolve; });
  let requests = 0;
  await page.route('**/welcome-demo-*.js', async route => {
    requests++;
    await held;
    await route.continue();
  });
  await open(page, '?vfx=off');
  try {
    for (const key of ['focus','habits','rest','level']) await id(page, 'core-satellite-' + key).click();
    check(requests > 0 && await page.locator('.wx-engine').getAttribute('data-steps') === '0', 'Weak-network test did not hold the engine');
  } finally { resume(); }
  await page.locator('.wx-engine[data-match=true]').waitFor({ state:'attached' });
  check(await id(page, 'core-satellite-level').isDisabled() && /6465/.test(await id(page, 'armor-vault-readout').innerText()), 'Fourth input bypassed the full chain');
  await id(page, 'hero-try-live').click();
  await id(page, 'demo-tab-planner').click();
  await id(page, 'hero-try-live').click();
  await page.locator('[data-testid=demo-tab-focus][aria-selected=true]').waitFor();
  await page.waitForFunction(() => Math.abs(document.querySelector('#demo').getBoundingClientRect().top) < 100);
  report.routeReplay = true;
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
  } else if (entry === 'WelcomeLiveDemo' || entry === 'welcome-demo') {
    if (entry === 'welcome-demo') await id(page, 'core-satellite-focus').click();
    await id(page, 'hero-try-live').click();
    await page.locator('[data-preview-unavailable=demo]').waitFor();
  } else {
    await id(page, 'core-satellite-focus').click();
    await page.locator('.wx-engine[data-steps="1"]').waitFor({ state:'attached' });
  }
  check(requests > 0 && navigations === 1, entry + ' missing chunk did not stay local');
  check(await id(page,'welcome-launch').isVisible() && await page.locator('#launch').isVisible(), entry + ' lost the page');
}

async function viewport(width, height, theme) {
  const label = width + '-' + theme;
  await withPage(label, width, height, theme, async page => {
    await open(page, '?wxverify=1&wxtier=t2', theme);
    if (width === 1440 && (flags['update-posters'] || mode === 'posters')) await poster(page, theme);
    if (mode === 'posters') return;
    const first = await snap(page, label + '-idle');
    await audit(page, label, true);
    if (matrix && width !== 1440) {
      for (const [i, key] of ['focus','habits','rest'].entries()) {
        await id(page, 'core-satellite-' + key).click();
        await page.locator(`.wx-engine[data-steps="${i+1}"]`).waitFor();
        await step(page, 1.6 + i * .4);
        if ([375,390].includes(width) && i < 2) {
          await audit(page, label + '-step-' + (i + 1), true);
          await snap(page, label + '-step-' + (i + 1));
        }
      }
      await step(page, 4);
      await audit(page, label + '-linked', true);
      await snap(page, label + '-linked');
      const reroute = id(page, 'armor-vault-trigger');
      check(await reroute.getAttribute('title') === 'Switch route and remove 65 XP' &&
        await reroute.getAttribute('aria-label') === await reroute.getAttribute('title'), label + ' stale reroute warning');
      if (width === 390) {
        await jump(page, 'launch', 5);
        await snap(page, label + '-launch');
        await audit(page, label + '-launch');
      }
    }
    if (width === 1440) {
      await step(page, 1.2);
      check(first.equals(await page.screenshot()), label + ' repeat frame differs');
      await chain(page, label);
      await sections(page, label);
    }
  });
}

if (!fs.existsSync(path.join(root, 'dist/index.html'))) throw Error('Build dist first.');
fs.mkdirSync(out, { recursive:true });
const bin = process.env.PATH.split(path.delimiter).find(dir => fs.existsSync(path.join(dir, 'playwright-core')));
const pw = bin ? require(path.resolve(bin, '../playwright-core')) : detectPlaywright(root).module;
if (!pw) throw Error('Use npx -p playwright-core or PLAYWRIGHT_MODULE_PATH.');
const executable = detectChromium(pw, flags.chromium);
if (!executable.ok) throw Error(executable.reason);
const browser = await launchSwiftShaderBrowser(pw, executable.executablePath);
const server = await startCspStaticServer(root);
try {
  const dimensions = mode === 'posters' ? [[1440, 900]] : [[1440, 900], [390, 844], [360, 800]];
  if (matrix) dimensions.push([1280, 720], [1024, 768], [768, 1024], [375, 667], [2100, 900]);
  if (mode !== 'posters') await withPage('smoke', 1440, 900, 'dark', smoke);
  for (const theme of ['dark', 'light']) {
    for (const [width, height] of dimensions) await viewport(width, height, theme);
  }
  if (matrix) {
    await withPage('slow-demo', 1024, 768, 'dark', delayedCommands);
    for (const entry of ['WelcomeLiveDemo', 'welcome-demo', 'welcome-blueprints', 'welcome-stage', 'welcome-fx']) {
      await withPage('missing-' + entry, 1280, 720, 'dark', page => unavailable(page, entry));
    }
    await withPage('reduced', 360, 800, 'dark', page => controls(page, true), true);
    await withPage('off', 1280, 720, 'dark', page => controls(page, false));
  }
} finally {
  fs.writeFileSync(path.join(out, mode + '.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
console.log(mode, report.screenshots.length, 'captures,', report.failures.length, 'failures');
if (report.failures.length) process.exitCode = 1;
