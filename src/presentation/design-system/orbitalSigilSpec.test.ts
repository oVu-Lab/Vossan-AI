import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCrestOuterPolygon,
  mapLevelToSigilTier,
  ORBITAL_SIGIL_SPECS,
  segmentsProperlyIntersect,
  SIGIL_TIERS,
  verifyTierGeometry,
} from './orbitalSigilSpec';

test('geometry proof: ZERO self-intersections and clean viewBox margin across all 5 insignia tiers', () => {
  for (const tier of SIGIL_TIERS) {
    const result = verifyTierGeometry(tier);
    assert.equal(
      result.valid,
      true,
      `Tier ${tier} failed geometry proof: ${result.violations.join('; ')}`,
    );
    assert.ok(result.minViewportMargin >= 3, `T${tier} viewport margin too tight: ${result.minViewportMargin}`);
  }
});

test('distinct silhouette identity: all 5 tiers have unique silhouette kinds and non-trivial polygons', () => {
  const kinds = new Set(SIGIL_TIERS.map((t) => ORBITAL_SIGIL_SPECS[t].silhouetteKind));
  assert.equal(kinds.size, 5);
  for (const tier of SIGIL_TIERS) {
    assert.ok(buildCrestOuterPolygon(tier).length >= 6);
  }
});

test('escalating dynamic motion progression across T1 -> T5 (rings, satellites, comet, ripples, beam, hover lock)', () => {
  // T1: 1 ring, 0 satellites, pulse core
  assert.equal(ORBITAL_SIGIL_SPECS[1].rings.length, 1);
  assert.equal(ORBITAL_SIGIL_SPECS[1].satellites.length, 0);

  // T2: 1 ring, 1 satellite
  assert.equal(ORBITAL_SIGIL_SPECS[2].rings.length, 1);
  assert.equal(ORBITAL_SIGIL_SPECS[2].satellites.length, 1);

  // T3: 2 counter-rotating rings, 2 satellites, ping ripple
  assert.equal(ORBITAL_SIGIL_SPECS[3].rings.length, 2);
  assert.equal(ORBITAL_SIGIL_SPECS[3].satellites.length, 2);
  assert.equal(ORBITAL_SIGIL_SPECS[3].motion.rippleKind, 'ping');

  // T4: 2 rings, 3 satellites, 6s beam sweep, T4-only hover lock
  assert.equal(ORBITAL_SIGIL_SPECS[4].rings.length, 2);
  assert.equal(ORBITAL_SIGIL_SPECS[4].satellites.length, 3);
  assert.equal(ORBITAL_SIGIL_SPECS[4].motion.beamSweepPeriodSeconds, 6);
  for (const tier of SIGIL_TIERS) {
    assert.equal(ORBITAL_SIGIL_SPECS[tier].motion.hoverLock, tier === 4);
  }

  // T5: 3 rings at 3 distinct periods, 4 satellites including 1 comet, shockwave ripple
  assert.equal(ORBITAL_SIGIL_SPECS[5].rings.length, 3);
  assert.equal(new Set(ORBITAL_SIGIL_SPECS[5].rings.map((r) => r.periodSeconds)).size, 3);
  assert.equal(ORBITAL_SIGIL_SPECS[5].satellites.length, 4);
  assert.equal(ORBITAL_SIGIL_SPECS[5].satellites.filter((s) => s.isComet).length, 1);
  assert.equal(ORBITAL_SIGIL_SPECS[5].motion.rippleKind, 'shockwave');

  // Center emblems stay anchored upright across all 5 tiers (never spinning like a loader)
  for (const tier of SIGIL_TIERS) {
    assert.notEqual(String(ORBITAL_SIGIL_SPECS[tier].motion.coreBehavior), 'spin');
    assert.notEqual(String(ORBITAL_SIGIL_SPECS[tier].motion.coreBehavior), 'radiate');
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
});

test('100% palette remapping: no primary, primaryLight, bright, deep, or pip color leaks across tiers', () => {
  const primaries = new Set<string>();
  const primaryLights = new Set<string>();
  const brights = new Set<string>();
  const deeps = new Set<string>();
  const pips = new Set<string>();

  for (const tier of SIGIL_TIERS) {
    const theme = ORBITAL_SIGIL_SPECS[tier].theme;
    primaries.add(theme.primary.toLowerCase());
    primaryLights.add(theme.primaryLight.toLowerCase());
    brights.add(theme.bright.toLowerCase());
    deeps.add(theme.deep.toLowerCase());
    pips.add(theme.pip.toLowerCase());
  }

  assert.equal(primaries.size, 5);
  assert.equal(primaryLights.size, 5);
  assert.equal(brights.size, 5);
  assert.equal(deeps.size, 5);
  assert.equal(pips.size, 5);
});

test('monotonic level-to-tier mapping preserved', () => {
  assert.deepEqual(mapLevelToSigilTier(1), { tier: 1, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(3), { tier: 1, subTier: 1 });
  assert.deepEqual(mapLevelToSigilTier(5), { tier: 2, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(9), { tier: 3, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(13), { tier: 4, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(17), { tier: 5, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(25), { tier: 5, subTier: 1 });
});
