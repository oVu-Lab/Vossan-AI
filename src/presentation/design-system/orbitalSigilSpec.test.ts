import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapLevelToSigilTier,
  ORBITAL_SIGIL_SPECS,
  segmentsProperlyIntersect,
  SIGIL_TIERS,
  verifyTierGeometry,
} from './orbitalSigilSpec';

test('geometry proof: ZERO unintended segment or ring crossings across all 5 tiers and sub-tiers', () => {
  for (const tier of SIGIL_TIERS) {
    for (const subTier of [0, 1] as const) {
      const result = verifyTierGeometry(tier, subTier);
      assert.equal(
        result.valid,
        true,
        `Tier ${tier} (subTier ${subTier}) failed geometry proof: ${result.violations.join('; ')}`,
      );
      assert.ok(result.measured.coreToDial >= 10, `T${tier} coreToDial too tight: ${result.measured.coreToDial}`);
      assert.ok(result.measured.dialToArc >= 2.0, `T${tier} dialToArc too tight: ${result.measured.dialToArc}`);
      assert.ok(result.measured.arcToInnerOrbit >= 1.5, `T${tier} arcToInnerOrbit too tight: ${result.measured.arcToInnerOrbit}`);
      assert.ok(
        result.measured.minInterOrbitClearance >= 1.2,
        `T${tier} inter-orbit clearance too tight: ${result.measured.minInterOrbitClearance}`,
      );
      assert.ok(
        result.measured.outerViewportMargin >= 1.5,
        `T${tier} outerViewportMargin too tight: ${result.measured.outerViewportMargin}`,
      );
    }
  }
});

test('segmentsProperlyIntersect detects real X-crossings and ignores disjoint or adjacent edges', () => {
  assert.equal(
    segmentsProperlyIntersect(
      { id: 'a', x1: 0, y1: 0, x2: 10, y2: 10 },
      { id: 'b', x1: 0, y1: 10, x2: 10, y2: 0 },
    ),
    true,
  );
  assert.equal(
    segmentsProperlyIntersect(
      { id: 'a', x1: 0, y1: 0, x2: 10, y2: 0 },
      { id: 'b', x1: 10, y1: 0, x2: 10, y2: 10 },
    ),
    false,
  );
  assert.equal(
    segmentsProperlyIntersect(
      { id: 'a', x1: 0, y1: 0, x2: 5, y2: 0 },
      { id: 'b', x1: 0, y1: 4, x2: 5, y2: 4 },
    ),
    false,
  );
});

test('100% palette remapping: no primary, bright, deep, or pip color leaks across tiers', () => {
  const primaries = new Set<string>();
  const brights = new Set<string>();
  const deeps = new Set<string>();
  const pips = new Set<string>();

  for (const tier of SIGIL_TIERS) {
    const theme = ORBITAL_SIGIL_SPECS[tier].theme;
    primaries.add(theme.primary.toLowerCase());
    brights.add(theme.bright.toLowerCase());
    deeps.add(theme.deep.toLowerCase());
    pips.add(theme.pip.toLowerCase());
  }

  assert.equal(primaries.size, 5);
  assert.equal(brights.size, 5);
  assert.equal(deeps.size, 5);
  assert.equal(pips.size, 5);
});

test('exact §12 tier motion periods, T4-only hover lock, and T5-only comet specification', () => {
  // T1: 1 ring 24s, 0 satellites, pulse 2.4s
  assert.equal(ORBITAL_SIGIL_SPECS[1].rings.length, 1);
  assert.equal(ORBITAL_SIGIL_SPECS[1].rings[0].periodSeconds, 24);
  assert.equal(ORBITAL_SIGIL_SPECS[1].satellites.length, 0);
  assert.equal(ORBITAL_SIGIL_SPECS[1].motion.corePeriodSeconds, 2.4);

  // T2: 1 ring 18s, 1 satellite 6s
  assert.equal(ORBITAL_SIGIL_SPECS[2].rings.length, 1);
  assert.equal(ORBITAL_SIGIL_SPECS[2].rings[0].periodSeconds, 18);
  assert.equal(ORBITAL_SIGIL_SPECS[2].satellites.length, 1);
  assert.equal(ORBITAL_SIGIL_SPECS[2].satellites[0].periodSeconds, 6);

  // T3: 2 rings (12s dashed CCW), 2 satellites (4s & 7s), 8s ping ripple
  assert.equal(ORBITAL_SIGIL_SPECS[3].rings.length, 2);
  assert.equal(ORBITAL_SIGIL_SPECS[3].rings[1].dashed, true);
  assert.equal(ORBITAL_SIGIL_SPECS[3].rings[1].periodSeconds, 12);
  assert.equal(ORBITAL_SIGIL_SPECS[3].satellites.length, 2);
  assert.deepEqual(
    ORBITAL_SIGIL_SPECS[3].satellites.map((s) => s.periodSeconds),
    [4, 7],
  );
  assert.equal(ORBITAL_SIGIL_SPECS[3].motion.ripplePeriodSeconds, 8);

  // T4: 2 counter-rotating rings (10s & 16s), 3 satellites, 6s beam sweep, hoverLock ONLY on T4
  assert.equal(ORBITAL_SIGIL_SPECS[4].rings.length, 2);
  assert.deepEqual(
    ORBITAL_SIGIL_SPECS[4].rings.map((r) => r.periodSeconds),
    [10, 16],
  );
  assert.equal(ORBITAL_SIGIL_SPECS[4].satellites.length, 3);
  assert.equal(ORBITAL_SIGIL_SPECS[4].motion.beamSweepPeriodSeconds, 6);
  for (const tier of SIGIL_TIERS) {
    assert.equal(ORBITAL_SIGIL_SPECS[tier].motion.hoverLock, tier === 4);
  }

  // T5: 3 rings at 3 distinct periods, 3 satellites + 1 comet on outermost ring, 5s shockwave
  assert.equal(ORBITAL_SIGIL_SPECS[5].rings.length, 3);
  assert.equal(new Set(ORBITAL_SIGIL_SPECS[5].rings.map((r) => r.periodSeconds)).size, 3);
  assert.equal(ORBITAL_SIGIL_SPECS[5].satellites.length, 4);
  assert.equal(ORBITAL_SIGIL_SPECS[5].satellites.filter((s) => s.isComet).length, 1);
  assert.equal(ORBITAL_SIGIL_SPECS[5].motion.ripplePeriodSeconds, 5);
  assert.equal(ORBITAL_SIGIL_SPECS[5].motion.rippleKind, 'shockwave');
});

test('mapLevelToSigilTier maps Meridian levels monotonically across 5 tiers with sub-tiers', () => {
  assert.deepEqual(mapLevelToSigilTier(1), { tier: 1, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(3), { tier: 1, subTier: 1 });
  assert.deepEqual(mapLevelToSigilTier(5), { tier: 2, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(8), { tier: 2, subTier: 1 });
  assert.deepEqual(mapLevelToSigilTier(9), { tier: 3, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(13), { tier: 4, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(17), { tier: 5, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(25), { tier: 5, subTier: 1 });
});
