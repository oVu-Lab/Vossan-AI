import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { QualityGovernor, SOFTWARE_RENDERER_RE, resolveInitialQuality } from './qualityGovernor';

describe('resolveInitialQuality (v7)', () => {
  it('locks verify mode without downgrading for SwiftShader software renderer', () => {
    const q = resolveInitialQuality({
      search: '?wxverify=1&wxtier=t3',
      reducedMotion: true,
      saveData: true,
      hardwareConcurrency: 2,
      deviceMemory: 2,
      rendererString: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))',
      devicePixelRatio: 2,
    });
    assert.equal(q.verifyMode, true);
    assert.equal(q.governorEnabled, false);
    assert.equal(q.dpr, 1);
    assert.equal(q.renderScale, 1);
    assert.equal(q.tier, 't3');
    assert.equal(q.bloomLevels, 2);
    assert.equal(q.maxSparks, 72);
    assert.equal(q.isSoftwareRenderer, true);
  });

  it('defaults verify mode tier to t2 when wxtier is omitted', () => {
    const q = resolveInitialQuality({ search: '?wxverify=1', reducedMotion: false, devicePixelRatio: 2 });
    assert.equal(q.verifyMode, true);
    assert.equal(q.tier, 't2');
    assert.equal(q.dpr, 1);
    assert.equal(q.governorEnabled, false);
  });

  it('resolves t0s and disables governor for reducedMotion or ?vfx=off', () => {
    for (const env of [{ search: '', reducedMotion: true, vfxAttr: 'overdrive' }, { search: '?vfx=off', reducedMotion: false, vfxAttr: 'overdrive' }]) {
      const r = resolveInitialQuality(env);
      assert.equal(r.tier, 't0s');
      assert.equal(r.governorEnabled, false);
      assert.equal(r.bloomLevels, 0);
      assert.equal(r.maxSparks, 0);
    }
  });

  it('maps lite, standard, and overdrive preferences with desktop/mobile spark caps', () => {
    const lite = resolveInitialQuality({ search: '', reducedMotion: false, vfxAttr: 'lite', devicePixelRatio: 2 });
    assert.equal(lite.tier, 't1'); assert.equal(lite.bloomLevels, 0); assert.equal(lite.maxSparks, 18);

    const std = resolveInitialQuality({ search: '', reducedMotion: false, storedVfx: 'standard', devicePixelRatio: 2 });
    assert.equal(std.tier, 't2'); assert.equal(std.bloomLevels, 2); assert.equal(std.maxSparks, 36);

    const ovDesktop = resolveInitialQuality({ search: '', reducedMotion: false, vfxAttr: 'overdrive', isMobileViewport: false });
    assert.equal(ovDesktop.tier, 't3'); assert.equal(ovDesktop.bloomLevels, 2); assert.equal(ovDesktop.maxSparks, 72);

    const ovMobile = resolveInitialQuality({ search: '', reducedMotion: false, vfxAttr: 'overdrive', isMobileViewport: true });
    assert.equal(ovMobile.tier, 't3'); assert.equal(ovMobile.maxSparks, 36);
  });

  it('caps tier to t1 for saveData, low CPU+RAM, and SwiftShader normal mode', () => {
    assert.equal(resolveInitialQuality({ search: '', reducedMotion: false, vfxAttr: 'overdrive', saveData: true }).tier, 't1');
    assert.equal(resolveInitialQuality({ search: '', reducedMotion: false, vfxAttr: 'overdrive', hardwareConcurrency: 4, deviceMemory: 4 }).tier, 't1');
    assert.equal(SOFTWARE_RENDERER_RE.test('SwiftShader'), true);
    const sw = resolveInitialQuality({ search: '', reducedMotion: false, vfxAttr: 'overdrive', rendererString: 'SwiftShader', devicePixelRatio: 2 });
    assert.equal(sw.tier, 't1'); assert.equal(sw.renderScale, 1); assert.equal(sw.dpr, 1); assert.equal(sw.governorEnabled, false);
  });
});

describe('QualityGovernor', () => {
  it('steps DPR then tier down under sustained >18ms frames and enters demandOnly at >40ms', () => {
    const gov = new QualityGovernor({ tier: 't3', dpr: 2.0, enabled: true });
    let now = 0;
    const transitions: Array<{ dpr: number; tier: string; demandOnly: boolean }> = [];
    for (let i = 0; i < 400; i++) {
      now += 25;
      const res = gov.recordFrame(25, now);
      if (res.changed) transitions.push({ dpr: res.dpr, tier: res.tier, demandOnly: res.demandOnly });
    }
    assert.deepEqual(transitions, [
      { dpr: 1.5, tier: 't3', demandOnly: false },
      { dpr: 1.0, tier: 't3', demandOnly: false },
      { dpr: 0.75, tier: 't3', demandOnly: false },
      { dpr: 0.75, tier: 't2', demandOnly: false },
      { dpr: 0.75, tier: 't1', demandOnly: false },
    ]);
    const slow = new QualityGovernor({ tier: 't1', dpr: 0.75, enabled: true });
    let snow = 0;
    for (let i = 0; i < 150; i++) { snow += 55; slow.recordFrame(55, snow); }
    assert.equal(slow.demandOnly, true);
  });

  it('never raises the tier above the request on a fast device', () => {
    for (const tier of ['t1', 't2'] as const) {
      const governor = new QualityGovernor({ tier, dpr: 2 });
      for (let i = 0; i < 3000; i++) governor.recordFrame(4, i * 8);
      assert.equal(governor.tier, tier);
    }
  });

  it('steps up one notch after 5s below 11ms and resets on spike', () => {
    const gov = new QualityGovernor({ tier: 't3', dpr: 2.0, enabled: true });
    let now = 0;
    for (let i = 0; i < 300; i++) { now += 55; gov.recordFrame(55, now); }
    assert.equal(gov.demandOnly, true);
    const up: Array<{ demandOnly: boolean; tier: string; dpr: number }> = [];
    for (let i = 0; i < 3500; i++) {
      now += 10;
      const res = gov.recordFrame(6, now);
      if (res.changed) up.push({ demandOnly: res.demandOnly, tier: res.tier, dpr: res.dpr });
    }
    assert.deepEqual(up, [
      { demandOnly: false, tier: 't1', dpr: 0.75 },
      { demandOnly: false, tier: 't2', dpr: 0.75 },
      { demandOnly: false, tier: 't3', dpr: 0.75 },
      { demandOnly: false, tier: 't3', dpr: 1.0 },
      { demandOnly: false, tier: 't3', dpr: 1.5 },
      { demandOnly: false, tier: 't3', dpr: 2.0 },
    ]);
    const resetGov = new QualityGovernor({ tier: 't1', dpr: 0.75, enabled: true });
    resetGov.emaMs = 8;
    resetGov.recordFrame(8, 1000); resetGov.recordFrame(8, 5500);
    assert.equal(resetGov.belowStepUpMs, 4500);
    for (let i = 0; i < 30; i++) resetGov.recordFrame(30, 5600 + i * 20);
    assert.equal(resetGov.belowStepUpMs, 0);
  });
});
