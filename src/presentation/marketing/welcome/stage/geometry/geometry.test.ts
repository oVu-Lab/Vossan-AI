import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  type GeometryBuffers,
  createInnerCrystalCore,
  createMicroCrystalShard,
  createOpticalOrbitArc,
  createOuterCrystalShell,
  createPrismShard,
  estimateVxCoreTriangles,
  mergeBuffers,
  triangleCount,
} from './primitives';

const ALLOWED_MATERIAL_IDS = new Set([0, 3, 4]);

function assertValidGeometry(buf: GeometryBuffers, label: string): void {
  const vertCount = buf.position.length / 3;
  assert.ok(vertCount > 0, `${label}: expected non-zero vertex count`);
  assert.equal(buf.position.length % 3, 0, `${label}: position length divisible by 3`);
  assert.equal(buf.normal.length, buf.position.length, `${label}: normal length matches position`);
  assert.equal(buf.uv.length, vertCount * 2, `${label}: uv length matches 2 * vertCount`);
  assert.equal(buf.aMaterialId.length, vertCount, `${label}: aMaterialId length matches vertCount`);
  assert.equal(buf.index.length % 3, 0, `${label}: index length divisible by 3`);
  assert.ok(buf.index.length > 0, `${label}: expected non-zero index count`);

  for (let i = 0; i < buf.position.length; i++) {
    assert.ok(Number.isFinite(buf.position[i]), `${label}: non-finite position[${i}]`);
    assert.ok(Number.isFinite(buf.normal[i]), `${label}: non-finite normal[${i}]`);
  }
  for (let i = 0; i < buf.uv.length; i++) {
    assert.ok(Number.isFinite(buf.uv[i]), `${label}: non-finite uv[${i}]`);
    assert.ok(buf.uv[i] >= 0 && buf.uv[i] <= 1, `${label}: uv[${i}]=${buf.uv[i]} out of [0,1]`);
  }
  for (let i = 0; i < buf.aMaterialId.length; i++) {
    const id = buf.aMaterialId[i];
    assert.ok(Number.isFinite(id), `${label}: non-finite aMaterialId[${i}]`);
    assert.ok(ALLOWED_MATERIAL_IDS.has(id), `${label}: disallowed materialId ${id}`);
  }

  // Unit-length flat normals
  for (let v = 0; v < vertCount; v++) {
    const len = Math.hypot(buf.normal[v * 3], buf.normal[v * 3 + 1], buf.normal[v * 3 + 2]);
    assert.ok(Math.abs(len - 1) < 1e-4, `${label}: vertex ${v} normal length ${len} is not unit`);
  }

  // Valid Uint16 indices and non-degenerate triangles
  for (let i = 0; i < buf.index.length; i += 3) {
    const i0 = buf.index[i];
    const i1 = buf.index[i + 1];
    const i2 = buf.index[i + 2];
    assert.ok(i0 < vertCount && i1 < vertCount && i2 < vertCount, `${label}: index out of bounds`);
    assert.ok(i0 !== i1 && i1 !== i2 && i0 !== i2, `${label}: degenerate triangle index`);

    const ax = buf.position[i1 * 3] - buf.position[i0 * 3];
    const ay = buf.position[i1 * 3 + 1] - buf.position[i0 * 3 + 1];
    const az = buf.position[i1 * 3 + 2] - buf.position[i0 * 3 + 2];
    const bx = buf.position[i2 * 3] - buf.position[i0 * 3];
    const by = buf.position[i2 * 3 + 1] - buf.position[i0 * 3 + 1];
    const bz = buf.position[i2 * 3 + 2] - buf.position[i0 * 3 + 2];
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    assert.ok(Math.hypot(cx, cy, cz) > 1e-8, `${label}: zero-area triangle ${i / 3}`);
  }
}

function collectMaterialIds(buf: GeometryBuffers): number[] {
  const ids = new Set<number>();
  for (let i = 0; i < buf.aMaterialId.length; i++) {
    ids.add(buf.aMaterialId[i]);
  }
  return [...ids].sort((a, b) => a - b);
}

describe('vxCore suspended obsidian prism geometry primitives', () => {
  it('generates valid buffers with only material IDs 0, 3, and 4', () => {
    const parts: Array<[string, GeometryBuffers]> = [
      ['prismShard(desktop,v0)', createPrismShard(false, 0)],
      ['prismShard(desktop,v1)', createPrismShard(false, 1)],
      ['prismShard(desktop,v2)', createPrismShard(false, 2)],
      ['prismShard(desktop,v3)', createPrismShard(false, 3)],
      ['prismShard(mobile,v0)', createPrismShard(true, 0)],
      ['prismShard(mobile,v1)', createPrismShard(true, 1)],
      ['prismShard(mobile,v2)', createPrismShard(true, 2)],
      ['prismShard(mobile,v3)', createPrismShard(true, 3)],
      ['innerCrystalCore(desktop)', createInnerCrystalCore(0.30, false)],
      ['innerCrystalCore(mobile)', createInnerCrystalCore(0.30, true)],
      ['outerCrystalShell(desktop)', createOuterCrystalShell(0.46, false)],
      ['outerCrystalShell(mobile)', createOuterCrystalShell(0.46, true)],
      ['opticalOrbitArc(desktop)', createOpticalOrbitArc(1.66, 0.014, 250, false)],
      ['opticalOrbitArc(mobile)', createOpticalOrbitArc(1.66, 0.014, 250, true)],
      ['microCrystalShard(desktop)', createMicroCrystalShard(0.14, false)],
      ['microCrystalShard(mobile)', createMicroCrystalShard(0.14, true)],
    ];

    for (const [name, buf] of parts) {
      assertValidGeometry(buf, name);
    }
  });

  it('merges buffers cleanly with offset indices and exact triangle count', () => {
    const a = createPrismShard(false, 0);
    const b = createInnerCrystalCore(0.30, false);
    const merged = mergeBuffers([a, b]);
    assertValidGeometry(merged, 'merged');
    assert.equal(triangleCount(merged), triangleCount(a) + triangleCount(b));
    assert.equal(mergeBuffers([]).index.length, 0);
  });

  it('stays within desktop [2200..4200] and mobile (<=2800, <desktop) triangle budgets', (t) => {
    const desktopTris = estimateVxCoreTriangles(false);
    const mobileTris = estimateVxCoreTriangles(true);

    t.diagnostic(
      `vxCore prism triangles -> desktop: ${desktopTris}, mobile: ${mobileTris} (` +
        `shard=${triangleCount(createPrismShard(false, 0))}/${triangleCount(createPrismShard(true, 0))}x4, ` +
        `innerCore=${triangleCount(createInnerCrystalCore(0.30, false))}/${triangleCount(createInnerCrystalCore(0.30, true))}, ` +
        `outerShell=${triangleCount(createOuterCrystalShell(0.46, false))}/${triangleCount(createOuterCrystalShell(0.46, true))}, ` +
        `arcOuter=${triangleCount(createOpticalOrbitArc(1.66, 0.014, 250, false))}/${triangleCount(createOpticalOrbitArc(1.66, 0.014, 250, true))}, ` +
        `arcInner=${triangleCount(createOpticalOrbitArc(1.38, 0.014, 242, false))}/${triangleCount(createOpticalOrbitArc(1.38, 0.014, 242, true))}, ` +
        `micro=${triangleCount(createMicroCrystalShard(0.14, false))}/${triangleCount(createMicroCrystalShard(0.14, true))}x8)`,
    );

    assert.ok(desktopTris >= 2200 && desktopTris <= 4200, `desktop tris (${desktopTris}) must be in [2200, 4200]`);
    assert.ok(mobileTris <= 2800, `mobile tris (${mobileTris}) must be <= 2800`);
    assert.ok(mobileTris < desktopTris, `mobile tris (${mobileTris}) must be < desktop (${desktopTris})`);
  });

  it('produces outward-facing normals on convex inner crystal core (desktop & mobile)', () => {
    for (const [label, buf] of [
      ['innerCrystalCore(desktop)', createInnerCrystalCore(0.30, false)],
      ['innerCrystalCore(mobile)', createInnerCrystalCore(0.30, true)],
    ] as const) {
      for (let i = 0; i < buf.index.length; i += 3) {
        const i0 = buf.index[i];
        const i1 = buf.index[i + 1];
        const i2 = buf.index[i + 2];
        const cx = (buf.position[i0 * 3] + buf.position[i1 * 3] + buf.position[i2 * 3]) / 3;
        const cy = (buf.position[i0 * 3 + 1] + buf.position[i1 * 3 + 1] + buf.position[i2 * 3 + 1]) / 3;
        const cz = (buf.position[i0 * 3 + 2] + buf.position[i1 * 3 + 2] + buf.position[i2 * 3 + 2]) / 3;
        const nx = buf.normal[i0 * 3];
        const ny = buf.normal[i0 * 3 + 1];
        const nz = buf.normal[i0 * 3 + 2];
        assert.ok(cx * nx + cy * ny + cz * nz > 0, `${label}: triangle ${i / 3} normal faces inward`);
      }
    }
  });

  it('assigns exact allowed materials to each generator', () => {
    assert.deepEqual(collectMaterialIds(createPrismShard(false, 0)), [0, 4]);
    assert.deepEqual(collectMaterialIds(createPrismShard(true, 2)), [0, 4]);
    assert.deepEqual(collectMaterialIds(createInnerCrystalCore(0.30, false)), [3]);
    assert.deepEqual(collectMaterialIds(createInnerCrystalCore(0.30, true)), [3]);
    assert.deepEqual(collectMaterialIds(createOuterCrystalShell(0.46, false)), [3]);
    assert.deepEqual(collectMaterialIds(createOuterCrystalShell(0.46, true)), [3]);
    assert.deepEqual(collectMaterialIds(createOpticalOrbitArc(1.66, 0.014, 250, false)), [4]);
    assert.deepEqual(collectMaterialIds(createOpticalOrbitArc(1.66, 0.014, 250, true)), [4]);
    assert.deepEqual(collectMaterialIds(createMicroCrystalShard(0.14, false)), [0, 4]);
    assert.deepEqual(collectMaterialIds(createMicroCrystalShard(0.14, true)), [0, 4]);
  });

  it('createPrismShard spans [-1.19, +1.19] vertically and ~1.08 outer radius', () => {
    for (let variant = 0; variant < 4; variant++) {
      const shard = createPrismShard(false, variant);
      let minY = Infinity;
      let maxY = -Infinity;
      let maxR = 0;
      for (let i = 0; i < shard.position.length; i += 3) {
        minY = Math.min(minY, shard.position[i + 1]);
        maxY = Math.max(maxY, shard.position[i + 1]);
        maxR = Math.max(maxR, Math.hypot(shard.position[i], shard.position[i + 2]));
      }
      assert.ok(Math.abs(minY + 1.19) < 1e-4, `variant ${variant}: minY ${minY} != -1.19`);
      assert.ok(Math.abs(maxY - 1.19) < 1e-4, `variant ${variant}: maxY ${maxY} != +1.19`);
      assert.ok(maxR >= 1.0 && maxR <= 1.15, `variant ${variant}: maxR ${maxR} out of expected ~1.08`);
    }
  });

  it('createOpticalOrbitArc is non-closed (<300 deg) with tapered tips thinner than mid-arc', () => {
    const radius = 1.66;
    for (const isMobile of [false, true]) {
      const arc = createOpticalOrbitArc(radius, 0.014, 250, isMobile);
      const angles: number[] = [];
      let maxTipThickness = 0;
      let maxMidThickness = 0;

      const vertCount = arc.position.length / 3;
      for (let v = 0; v < vertCount; v++) {
        const x = arc.position[v * 3];
        const y = arc.position[v * 3 + 1];
        const z = arc.position[v * 3 + 2];
        const u = arc.uv[v * 2];
        const theta = Math.atan2(x, z);
        angles.push(theta);

        const rOffset = Math.hypot(Math.hypot(x, z) - radius, y);
        if (u < 0.01 || u > 0.99) {
          maxTipThickness = Math.max(maxTipThickness, rOffset);
        } else if (u > 0.4 && u < 0.6) {
          maxMidThickness = Math.max(maxMidThickness, rOffset);
        }
      }

      angles.sort((a, b) => a - b);
      let maxGap = angles[0] + Math.PI * 2 - angles[angles.length - 1];
      for (let i = 1; i < angles.length; i++) {
        maxGap = Math.max(maxGap, angles[i] - angles[i - 1]);
      }
      const spanDeg = (Math.PI * 2 - maxGap) * (180 / Math.PI);

      assert.ok(spanDeg < 300, `arc span (${spanDeg.toFixed(1)} deg) must be < 300 deg`);
      assert.ok(maxTipThickness < maxMidThickness * 0.25, `tip (${maxTipThickness}) should be much thinner than mid (${maxMidThickness})`);
    }
  });
});
