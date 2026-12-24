import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  type GeometryBuffers,
  createArmorPetal,
  createBicone,
  createCoreCollar,
  createGimbalRing,
  createHydraulicStruts,
  createInnerCore,
  estimateVxCoreTriangles,
  mergeBuffers,
  triangleCount,
} from './primitives';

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
  }
  for (let i = 0; i < buf.aMaterialId.length; i++) {
    assert.ok(Number.isFinite(buf.aMaterialId[i]), `${label}: non-finite aMaterialId[${i}]`);
  }

  // Non-zero unit-length normals
  for (let v = 0; v < vertCount; v++) {
    const nx = buf.normal[v * 3];
    const ny = buf.normal[v * 3 + 1];
    const nz = buf.normal[v * 3 + 2];
    const len = Math.hypot(nx, ny, nz);
    assert.ok(
      Math.abs(len - 1) < 1e-4,
      `${label}: vertex ${v} normal length ${len} is not unit`,
    );
  }

  // In-range Uint16 indices and non-degenerate triangles
  for (let i = 0; i < buf.index.length; i += 3) {
    const i0 = buf.index[i];
    const i1 = buf.index[i + 1];
    const i2 = buf.index[i + 2];
    assert.ok(i0 < vertCount && i1 < vertCount && i2 < vertCount, `${label}: index out of bounds`);
    assert.ok(i0 !== i1 && i1 !== i2 && i0 !== i2, `${label}: degenerate triangle index`);
  }
}

function collectMaterialIds(buf: GeometryBuffers): Set<number> {
  const ids = new Set<number>();
  for (let i = 0; i < buf.aMaterialId.length; i++) {
    ids.add(buf.aMaterialId[i]);
  }
  return ids;
}

describe('vxCore procedural geometry primitives', () => {
  it('generates valid buffers for all generators', () => {
    const parts: Array<[string, GeometryBuffers]> = [
      ['bicone', createBicone()],
      ['innerCore', createInnerCore()],
      ['coreCollar(desktop)', createCoreCollar(false)],
      ['coreCollar(mobile)', createCoreCollar(true)],
      ['armorPetal', createArmorPetal()],
      ['gimbalRing(desktop)', createGimbalRing(1.9, 0.045, 72, false)],
      ['gimbalRing(mobile)', createGimbalRing(1.9, 0.045, 36, true)],
      ['hydraulicStruts', createHydraulicStruts()],
    ];

    for (const [name, buf] of parts) {
      assertValidGeometry(buf, name);
    }
  });

  it('merges buffers cleanly with offset indices and exact triangle count', () => {
    const a = createBicone();
    const b = createInnerCore();
    const merged = mergeBuffers([a, b]);
    assertValidGeometry(merged, 'merged');
    assert.equal(triangleCount(merged), triangleCount(a) + triangleCount(b));
    assert.equal(mergeBuffers([]).index.length, 0);
  });

  it('stays within desktop (1000..18000) and mobile (<=9000, <desktop) triangle budgets', (t) => {
    const desktopTris = estimateVxCoreTriangles(false);
    const mobileTris = estimateVxCoreTriangles(true);

    t.diagnostic(
      `vxCore triangles -> desktop: ${desktopTris}, mobile: ${mobileTris} (` +
        `bicone=${triangleCount(createBicone())}, ` +
        `innerCore=${triangleCount(createInnerCore())}, ` +
        `collar=${triangleCount(createCoreCollar(false))}/${triangleCount(createCoreCollar(true))}, ` +
        `petal=${triangleCount(createArmorPetal())}x6, ` +
        `gimbal=${triangleCount(createGimbalRing(1.9, 0.045, 72, false))}/${triangleCount(createGimbalRing(1.9, 0.045, 36, true))}, ` +
        `struts=${triangleCount(createHydraulicStruts())})`,
    );

    assert.ok(desktopTris >= 1000, `desktop tris (${desktopTris}) must be >= 1000`);
    assert.ok(desktopTris <= 18000, `desktop tris (${desktopTris}) must be <= 18000`);
    assert.ok(mobileTris <= 9000, `mobile tris (${mobileTris}) must be <= 9000`);
    assert.ok(mobileTris < desktopTris, `mobile tris (${mobileTris}) must be < desktop (${desktopTris})`);
  });

  it('produces outward-facing normals on closed convex cores', () => {
    for (const [name, buf] of [
      ['bicone', createBicone()],
      ['innerCore', createInnerCore()],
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
        assert.ok(cx * nx + cy * ny + cz * nz > 0, `${name}: triangle ${i / 3} normal faces inward`);
      }
    }
  });

  it('createBicone spans height [-1.1, 1.1] and equatorial radius 0.85 with materialId 0', () => {
    const bicone = createBicone(16, 2.2, 0.85, 0.18);
    let minY = Infinity;
    let maxY = -Infinity;
    let maxRadial = 0;

    for (let i = 0; i < bicone.position.length; i += 3) {
      const x = bicone.position[i];
      const y = bicone.position[i + 1];
      const z = bicone.position[i + 2];
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      maxRadial = Math.max(maxRadial, Math.hypot(x, z));
    }

    assert.ok(Math.abs(minY + 1.1) < 1e-5, `expected minY -1.1, got ${minY}`);
    assert.ok(Math.abs(maxY - 1.1) < 1e-5, `expected maxY 1.1, got ${maxY}`);
    assert.ok(Math.abs(maxRadial - 0.85) < 1e-5, `expected equatorial radius 0.85, got ${maxRadial}`);
    assert.deepEqual([...collectMaterialIds(bicone)], [0]);
  });

  it('createInnerCore uses materialId 3 and radius 0.22', () => {
    const core = createInnerCore(0.22, 8, 12);
    let maxR = 0;
    for (let i = 0; i < core.position.length; i += 3) {
      maxR = Math.max(
        maxR,
        Math.hypot(core.position[i], core.position[i + 1], core.position[i + 2]),
      );
    }
    assert.ok(Math.abs(maxR - 0.22) < 1e-5, `expected radius 0.22, got ${maxR}`);
    assert.deepEqual([...collectMaterialIds(core)], [3]);
  });

  it('createCoreCollar includes graphite (2) and glowing ice conduits (4)', () => {
    const collar = createCoreCollar(false);
    const mats = collectMaterialIds(collar);
    assert.ok(mats.has(2), 'collar should have materialId 2');
    assert.ok(mats.has(4), 'collar should have materialId 4');
  });

  it('createArmorPetal has solid thickness, clean 0..1 UVs, and materials 1, 2, 4', () => {
    const petal = createArmorPetal();
    const mats = collectMaterialIds(petal);
    assert.ok(mats.has(1), 'petal outer shell should have materialId 1');
    assert.ok(mats.has(2), 'petal backing/trim should have materialId 2');
    assert.ok(mats.has(4), 'petal emissive vent strip should have materialId 4');

    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < petal.position.length; i += 3) {
      minZ = Math.min(minZ, petal.position[i + 2]);
      maxZ = Math.max(maxZ, petal.position[i + 2]);
    }
    assert.ok(maxZ - minZ > 0.12, `petal should be solid sculpted armor, thickness was ${maxZ - minZ}`);

    for (let i = 0; i < petal.uv.length; i++) {
      assert.ok(petal.uv[i] >= 0 && petal.uv[i] <= 1, `petal uv[${i}]=${petal.uv[i]} out of [0,1]`);
    }
  });

  it('createGimbalRing spans radius ~1.9 and uses materials 2 and 4', () => {
    const gimbal = createGimbalRing(1.9, 0.045, 72, false);
    const mats = collectMaterialIds(gimbal);
    assert.ok(mats.has(2), 'gimbal should have materialId 2');
    assert.ok(mats.has(4), 'gimbal cardinal pips should have materialId 4');

    let minR = Infinity;
    let maxR = -Infinity;
    for (let i = 0; i < gimbal.position.length; i += 3) {
      const r = Math.hypot(gimbal.position[i], gimbal.position[i + 1]);
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
    }
    assert.ok(minR > 1.75 && minR < 1.9, `gimbal minR (${minR}) out of expected range`);
    assert.ok(maxR > 1.9 && maxR < 2.08, `gimbal maxR (${maxR}) out of expected range`);
  });

  it('createHydraulicStruts places 4 diagonal pistons using materials 2 and 4', () => {
    const struts = createHydraulicStruts();
    assert.deepEqual([...collectMaterialIds(struts)], [2, 4]);

    const quadrants = new Set<string>();
    for (let i = 0; i < struts.position.length; i += 3) {
      const x = struts.position[i];
      const y = struts.position[i + 1];
      if (Math.hypot(x, y) > 2.2) {
        quadrants.add(`${x >= 0 ? '+' : '-'}${y >= 0 ? '+' : '-'}`);
      }
    }
    assert.deepEqual([...quadrants].sort(), ['++', '+-', '-+', '--']);
  });
});
