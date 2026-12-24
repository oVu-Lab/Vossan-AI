import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  QualityGovernor,
  SOFTWARE_RENDERER_RE,
  resolveInitialQuality,
} from './qualityGovernor';

describe('resolveInitialQuality', () => {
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
    assert.equal(q.bloomLevels, 5);
    assert.equal(q.useAnamorphicStreak, true);
    assert.equal(q.maxSparks, 128);
    assert.equal(q.isSoftwareRenderer, true);
  });

  it('defaults verify mode tier to t2 when wxtier is omitted', () => {
    const q = resolveInitialQuality({
      search: '?wxverify=1',
      reducedMotion: false,
      devicePixelRatio: 2,
    });

    assert.equal(q.verifyMode, true);
    assert.equal(q.tier, 't2');
    assert.equal(q.dpr, 1);
    assert.equal(q.governorEnabled, false);
  });

  it('resolves t0s and disables governor for reducedMotion or ?vfx=off', () => {
    const reduced = resolveInitialQuality({
      search: '',
      reducedMotion: true,
      vfxAttr: 'overdrive',
    });
    assert.equal(reduced.tier, 't0s');
    assert.equal(reduced.governorEnabled, false);
    assert.equal(reduced.bloomLevels, 0);
    assert.equal(reduced.maxSparks, 0);

    const vfxOff = resolveInitialQuality({
      search: '?vfx=off',
      reducedMotion: false,
      vfxAttr: 'overdrive',
    });
    assert.equal(vfxOff.tier, 't0s');
    assert.equal(vfxOff.governorEnabled, false);
    assert.equal(vfxOff.bloomLevels, 0);
    assert.equal(vfxOff.maxSparks, 0);
  });

  it('maps lite, standard, and overdrive preferences', () => {
    const lite = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      vfxAttr: 'lite',
      devicePixelRatio: 2,
    });
    assert.equal(lite.tier, 't1');
    assert.equal(lite.bloomLevels, 0);
    assert.equal(lite.useAnamorphicStreak, false);
    assert.equal(lite.maxSparks, 32);

    const standard = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      storedVfx: 'standard',
      devicePixelRatio: 2,
    });
    assert.equal(standard.tier, 't2');
    assert.equal(standard.bloomLevels, 4);
    assert.equal(standard.useAnamorphicStreak, true);
    assert.equal(standard.maxSparks, 96);

    const overdrive = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      vfxAttr: 'overdrive',
      devicePixelRatio: 2,
    });
    assert.equal(overdrive.tier, 't3');
    assert.equal(overdrive.bloomLevels, 5);
    assert.equal(overdrive.useAnamorphicStreak, true);
    assert.equal(overdrive.maxSparks, 128);
  });

  it('caps tier to t1 for saveData or low CPU+RAM', () => {
    const saveData = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      vfxAttr: 'overdrive',
      saveData: true,
    });
    assert.equal(saveData.tier, 't1');

    const lowSpec = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      vfxAttr: 'overdrive',
      hardwareConcurrency: 4,
      deviceMemory: 4,
    });
    assert.equal(lowSpec.tier, 't1');
  });

  it('caps SwiftShader normal mode to t1, renderScale 0.5, dpr 1', () => {
    assert.equal(SOFTWARE_RENDERER_RE.test('SwiftShader'), true);
    const sw = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      vfxAttr: 'overdrive',
      rendererString: 'SwiftShader',
      devicePixelRatio: 2,
    });
    assert.equal(sw.isSoftwareRenderer, true);
    assert.equal(sw.tier, 't1');
    assert.equal(sw.renderScale, 0.5);
    assert.equal(sw.dpr, 1);
    assert.equal(sw.governorEnabled, true);
  });

  it('configures mobile T2 vs desktop T2 vs T3 bloom and renderScale', () => {
    const mobileT2 = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      isMobileViewport: true,
      devicePixelRatio: 2,
    });
    assert.equal(mobileT2.tier, 't2');
    assert.equal(mobileT2.bloomLevels, 3);
    assert.equal(mobileT2.renderScale, 0.75);
    assert.equal(mobileT2.useAnamorphicStreak, false);

    const desktopT2 = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      isMobileViewport: false,
      devicePixelRatio: 2,
    });
    assert.equal(desktopT2.tier, 't2');
    assert.equal(desktopT2.bloomLevels, 4);
    assert.equal(desktopT2.renderScale, 1);
    assert.equal(desktopT2.useAnamorphicStreak, true);

    const t3 = resolveInitialQuality({
      search: '',
      reducedMotion: false,
      vfxAttr: 'overdrive',
      isMobileViewport: true,
      devicePixelRatio: 2,
    });
    assert.equal(t3.tier, 't3');
    assert.equal(t3.bloomLevels, 5);
    assert.equal(t3.useAnamorphicStreak, true);
  });
});

describe('QualityGovernor', () => {
  it('steps DPR down along ladder then steps tier down under sustained >18ms frames', () => {
    const gov = new QualityGovernor({ tier: 't3', dpr: 2.0, enabled: true });
    let now = 0;
    const transitions: Array<{ dpr: number; tier: string; demandOnly: boolean }> = [];

    for (let i = 0; i < 400; i += 1) {
      now += 25;
      const res = gov.recordFrame(25, now);
      if (res.changed) {
        transitions.push({
          dpr: res.dpr,
          tier: res.tier,
          demandOnly: res.demandOnly,
        });
      }
    }

    assert.deepEqual(transitions, [
      { dpr: 1.5, tier: 't3', demandOnly: false },
      { dpr: 1.0, tier: 't3', demandOnly: false },
      { dpr: 0.75, tier: 't3', demandOnly: false },
      { dpr: 0.75, tier: 't2', demandOnly: false },
      { dpr: 0.75, tier: 't1', demandOnly: false },
    ]);
    assert.equal(gov.tier, 't1');
    assert.equal(gov.dpr, 0.75);
    assert.equal(gov.demandOnly, false);
  });

  it('sets demandOnly when already at t1 and emaMs > 40 sustained without dropping to static poster', () => {
    const gov = new QualityGovernor({ tier: 't1', dpr: 0.75, enabled: true });
    let now = 0;
    let enteredDemandOnly = false;

    for (let i = 0; i < 150; i += 1) {
      now += 55;
      const res = gov.recordFrame(55, now);
      if (res.changed && res.demandOnly) {
        enteredDemandOnly = true;
      }
    }

    assert.equal(enteredDemandOnly, true);
    assert.equal(gov.demandOnly, true);
    assert.equal(gov.tier, 't1');
  });

  it('steps up one notch after continuous 5s below 11ms and resets belowStepUpMs', () => {
    const gov = new QualityGovernor({ tier: 't3', dpr: 2.0, enabled: true });
    let now = 0;

    // Drive down all the way to t1, dpr=0.75, demandOnly=true
    for (let i = 0; i < 300; i += 1) {
      now += 55;
      gov.recordFrame(55, now);
    }
    assert.equal(gov.tier, 't1');
    assert.equal(gov.dpr, 0.75);
    assert.equal(gov.demandOnly, true);

    // Feed <11ms frames so EMA drops below 11ms, then verify 5s hold steps up one notch at a time.
    const stepUps: Array<{ demandOnly: boolean; tier: string; dpr: number }> = [];
    for (let i = 0; i < 3500; i += 1) {
      now += 10;
      const res = gov.recordFrame(6, now);
      if (res.changed) {
        stepUps.push({
          demandOnly: res.demandOnly,
          tier: res.tier,
          dpr: res.dpr,
        });
      }
    }

    assert.deepEqual(stepUps, [
      { demandOnly: false, tier: 't1', dpr: 0.75 },
      { demandOnly: false, tier: 't2', dpr: 0.75 },
      { demandOnly: false, tier: 't3', dpr: 0.75 },
      { demandOnly: false, tier: 't3', dpr: 1.0 },
      { demandOnly: false, tier: 't3', dpr: 1.5 },
      { demandOnly: false, tier: 't3', dpr: 2.0 },
    ]);
    assert.equal(gov.belowStepUpMs < 5000, true);
  });

  it('resets belowStepUpMs if emaMs rises above 11ms before 5000ms elapses', () => {
    const gov = new QualityGovernor({ tier: 't2', dpr: 1.0, enabled: true });
    gov.tier = 't1';
    gov.dpr = 0.75;
    gov.emaMs = 8;

    // 4500ms below 11ms -> should not step up yet
    gov.recordFrame(8, 1000);
    gov.recordFrame(8, 5500);
    assert.equal(gov.tier, 't1');
    assert.equal(gov.belowStepUpMs, 4500);

    // Spike EMA above 11ms -> resets belowStepUpMs
    for (let i = 0; i < 30; i += 1) {
      gov.recordFrame(30, 5600 + i * 20);
    }
    assert.equal(gov.emaMs >= 11, true);
    assert.equal(gov.belowStepUpMs, 0);
  });
});
