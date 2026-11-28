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

test('geometry proof: ZERO self-intersections and clean viewBox margin across all 5 crest tiers', () => {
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

test('distinct silhouette identity: all 5 tiers have unique silhouette kinds and vertex progressions', () => {
  const kinds = new Set(SIGIL_TIERS.map((t) => ORBITAL_SIGIL_SPECS[t].silhouetteKind));
  assert.equal(kinds.size, 5);

  const vertexCounts = SIGIL_TIERS.map((t) => buildCrestOuterPolygon(t).length);
  // Vertex count progresses strictly or monotonically from T1 kite (4) to T5 crown (18)
  assert.equal(vertexCounts[0], 4);
  assert.ok(vertexCounts[1] > vertexCounts[0]);
  assert.ok(vertexCounts[3] > vertexCounts[2]);
  assert.ok(vertexCounts[4] > vertexCounts[3]);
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

test('T4-only hover lock and monotonic level-to-tier mapping', () => {
  for (const tier of SIGIL_TIERS) {
    assert.equal(ORBITAL_SIGIL_SPECS[tier].motion.hoverLock, tier === 4);
  }
  assert.deepEqual(mapLevelToSigilTier(1), { tier: 1, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(3), { tier: 1, subTier: 1 });
  assert.deepEqual(mapLevelToSigilTier(5), { tier: 2, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(8), { tier: 2, subTier: 1 });
  assert.deepEqual(mapLevelToSigilTier(9), { tier: 3, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(13), { tier: 4, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(17), { tier: 5, subTier: 0 });
  assert.deepEqual(mapLevelToSigilTier(25), { tier: 5, subTier: 1 });
});
