export interface GeometryBuffers {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  aMaterialId: Float32Array;
  index: Uint16Array;
}

type Vec3 = readonly [number, number, number];
type Vec2 = readonly [number, number];

export function triangleCount(buf: GeometryBuffers): number {
  return buf.index.length / 3;
}

export function mergeBuffers(parts: GeometryBuffers[]): GeometryBuffers {
  let totalVerts = 0;
  let totalIndices = 0;

  for (const part of parts) {
    const vertCount = part.position.length / 3;
    totalVerts += vertCount;
    totalIndices += part.index.length;
  }

  if (totalVerts > 65535) {
    throw new RangeError(
      `Merged vertex count (${totalVerts}) exceeds Uint16Array index limit (65535)`,
    );
  }

  const position = new Float32Array(totalVerts * 3);
  const normal = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const aMaterialId = new Float32Array(totalVerts);
  const index = new Uint16Array(totalIndices);

  let vertOffset = 0;
  let idxOffset = 0;

  for (const part of parts) {
    const vertCount = part.position.length / 3;
    position.set(part.position, vertOffset * 3);
    normal.set(part.normal, vertOffset * 3);
    uv.set(part.uv, vertOffset * 2);
    aMaterialId.set(part.aMaterialId, vertOffset);

    for (let i = 0; i < part.index.length; i++) {
      index[idxOffset + i] = part.index[i] + vertOffset;
    }

    vertOffset += vertCount;
    idxOffset += part.index.length;
  }

  return { position, normal, uv, aMaterialId, index };
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize3(v: Vec3): Vec3 | null {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) return null;
  const inv = 1 / len;
  return [v[0] * inv, v[1] * inv, v[2] * inv];
}

class HardSurfaceBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private materialIds: number[] = [];
  private indices: number[] = [];

  private pushVertex(p: Vec3, n: Vec3, uv: Vec2, materialId: number): number {
    const idx = this.materialIds.length;
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.uvs.push(uv[0], uv[1]);
    this.materialIds.push(materialId);
    return idx;
  }

  pushFlatTri(
    v0: Vec3,
    v1: Vec3,
    v2: Vec3,
    uv0: Vec2,
    uv1: Vec2,
    uv2: Vec2,
    materialId: number,
  ): void {
    const n = normalize3(cross3(sub3(v1, v0), sub3(v2, v0)));
    if (!n) return;
    const i0 = this.pushVertex(v0, n, uv0, materialId);
    const i1 = this.pushVertex(v1, n, uv1, materialId);
    const i2 = this.pushVertex(v2, n, uv2, materialId);
    this.indices.push(i0, i1, i2);
  }

  pushFlatQuad(
    v0: Vec3,
    v1: Vec3,
    v2: Vec3,
    v3: Vec3,
    uv0: Vec2,
    uv1: Vec2,
    uv2: Vec2,
    uv3: Vec2,
    materialId: number,
  ): void {
    const n1 = normalize3(cross3(sub3(v1, v0), sub3(v2, v0)));
    const n2 = normalize3(cross3(sub3(v2, v0), sub3(v3, v0)));

    if (n1 && n2 && dot3(n1, n2) > 0.9999) {
      const n = normalize3(add3(n1, n2)) ?? n1;
      const i0 = this.pushVertex(v0, n, uv0, materialId);
      const i1 = this.pushVertex(v1, n, uv1, materialId);
      const i2 = this.pushVertex(v2, n, uv2, materialId);
      const i3 = this.pushVertex(v3, n, uv3, materialId);
      this.indices.push(i0, i1, i2, i0, i2, i3);
      return;
    }

    if (n1) {
      this.pushFlatTri(v0, v1, v2, uv0, uv1, uv2, materialId);
    }
    if (n2) {
      this.pushFlatTri(v0, v2, v3, uv0, uv2, uv3, materialId);
    }
  }

  /**
   * Extruded tapered prism in a right-handed basis (uAxis x vAxis = wAxis).
   * Cross-section at w0 is [-hu0..hu0] x [-hv0..hv0], at w1 is [-hu1..hu1] x [-hv1..hv1].
   */
  pushTaperedBox(
    origin: Vec3,
    uAxis: Vec3,
    vAxis: Vec3,
    wAxis: Vec3,
    hu0: number,
    hv0: number,
    w0: number,
    hu1: number,
    hv1: number,
    w1: number,
    materialId: number,
    capStart = true,
    capEnd = true,
  ): void {
    const pt = (u: number, v: number, w: number): Vec3 => [
      origin[0] + uAxis[0] * u + vAxis[0] * v + wAxis[0] * w,
      origin[1] + uAxis[1] * u + vAxis[1] * v + wAxis[1] * w,
      origin[2] + uAxis[2] * u + vAxis[2] * v + wAxis[2] * w,
    ];

    const a0 = pt(-hu0, -hv0, w0);
    const b0 = pt(hu0, -hv0, w0);
    const c0 = pt(hu0, hv0, w0);
    const d0 = pt(-hu0, hv0, w0);

    const a1 = pt(-hu1, -hv1, w1);
    const b1 = pt(hu1, -hv1, w1);
    const c1 = pt(hu1, hv1, w1);
    const d1 = pt(-hu1, hv1, w1);

    const uv00: Vec2 = [0, 0];
    const uv10: Vec2 = [1, 0];
    const uv11: Vec2 = [1, 1];
    const uv01: Vec2 = [0, 1];

    // -v side, +u side, +v side, -u side
    this.pushFlatQuad(a0, b0, b1, a1, uv00, uv10, uv11, uv01, materialId);
    this.pushFlatQuad(b0, c0, c1, b1, uv00, uv10, uv11, uv01, materialId);
    this.pushFlatQuad(c0, d0, d1, c1, uv00, uv10, uv11, uv01, materialId);
    this.pushFlatQuad(d0, a0, a1, d1, uv00, uv10, uv11, uv01, materialId);

    if (capStart) {
      this.pushFlatQuad(a0, d0, c0, b0, uv00, uv01, uv11, uv10, materialId);
    }
    if (capEnd) {
      this.pushFlatQuad(a1, b1, c1, d1, uv00, uv10, uv11, uv01, materialId);
    }
  }

  /**
   * Faceted cylinder/cone segment along wAxis in a right-handed basis (uAxis x vAxis = wAxis).
   */
  pushPolygonalTube(
    origin: Vec3,
    uAxis: Vec3,
    vAxis: Vec3,
    wAxis: Vec3,
    segments: number,
    r0: number,
    w0: number,
    r1: number,
    w1: number,
    materialId: number,
    capStart = true,
    capEnd = true,
  ): void {
    const ring = (r: number, w: number): Vec3[] => {
      const pts: Vec3[] = [];
      for (let i = 0; i < segments; i++) {
        const theta = (i / segments) * Math.PI * 2;
        const cu = Math.cos(theta) * r;
        const cv = Math.sin(theta) * r;
        pts.push([
          origin[0] + uAxis[0] * cu + vAxis[0] * cv + wAxis[0] * w,
          origin[1] + uAxis[1] * cu + vAxis[1] * cv + wAxis[1] * w,
          origin[2] + uAxis[2] * cu + vAxis[2] * cv + wAxis[2] * w,
        ]);
      }
      return pts;
    };

    const ring0 = ring(r0, w0);
    const ring1 = ring(r1, w1);

    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      const u0 = i / segments;
      const u1 = (i + 1) / segments;
      this.pushFlatQuad(
        ring0[i],
        ring0[next],
        ring1[next],
        ring1[i],
        [u0, 0],
        [u1, 0],
        [u1, 1],
        [u0, 1],
        materialId,
      );
    }

    if (capStart) {
      const c0 = add3(origin, scale3(wAxis, w0));
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments;
        this.pushFlatTri(c0, ring0[next], ring0[i], [0.5, 0.5], [1, 0.5], [0, 0.5], materialId);
      }
    }
    if (capEnd) {
      const c1 = add3(origin, scale3(wAxis, w1));
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments;
        this.pushFlatTri(c1, ring1[i], ring1[next], [0.5, 0.5], [0, 0.5], [1, 0.5], materialId);
      }
    }
  }

  build(): GeometryBuffers {
    if (this.materialIds.length > 65535) {
      throw new RangeError(
        `Vertex count (${this.materialIds.length}) exceeds Uint16Array index limit (65535)`,
      );
    }
    return {
      position: new Float32Array(this.positions),
      normal: new Float32Array(this.normals),
      uv: new Float32Array(this.uvs),
      aMaterialId: new Float32Array(this.materialIds),
      index: new Uint16Array(this.indices),
    };
  }
}

/**
 * 16-facet truncated double-cone obsidian crystal (materialId = 0)
 * with beveled top/bottom caps and subtle equatorial chamfer band.
 */
export function createBicone(
  segments = 16,
  height = 2.2,
  radius = 0.85,
  truncation = 0.18,
): GeometryBuffers {
  const b = new HardSurfaceBuilder();
  const halfH = height * 0.5;
  const capRadius = radius * truncation;
  const capShoulderRadius = capRadius * 1.18;
  const capBevelH = height * 0.022;
  const eqBandHalfH = height * 0.016;

  // Profile from bottom (-halfH) to top (+halfH)
  const profile: Array<{ y: number; r: number; v: number }> = [
    { y: -halfH, r: capRadius, v: 0.0 },
    { y: -halfH + capBevelH, r: capShoulderRadius, v: 0.05 },
    { y: -eqBandHalfH, r: radius, v: 0.48 },
    { y: eqBandHalfH, r: radius, v: 0.52 },
    { y: halfH - capBevelH, r: capShoulderRadius, v: 0.95 },
    { y: halfH, r: capRadius, v: 1.0 },
  ];

  const rings: Vec3[][] = profile.map((station) => {
    const pts: Vec3[] = [];
    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      pts.push([
        Math.cos(theta) * station.r,
        station.y,
        Math.sin(theta) * station.r,
      ]);
    }
    return pts;
  });

  // Side facets (bottom-to-top, quad order ensures outward normals for x=r*cos, z=r*sin)
  for (let s = 0; s < profile.length - 1; s++) {
    const v0 = profile[s].v;
    const v1 = profile[s + 1].v;
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      const u0 = i / segments;
      const u1 = (i + 1) / segments;
      b.pushFlatQuad(
        rings[s][i],
        rings[s + 1][i],
        rings[s + 1][next],
        rings[s][next],
        [u0, v0],
        [u0, v1],
        [u1, v1],
        [u1, v0],
        0,
      );
    }
  }

  // Bottom flat cap (-Y normal)
  const bottomCenter: Vec3 = [0, -halfH, 0];
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    b.pushFlatTri(
      bottomCenter,
      rings[0][i],
      rings[0][next],
      [0.5, 0.5],
      [i / segments, 0],
      [(i + 1) / segments, 0],
      0,
    );
  }

  // Top flat cap (+Y normal)
  const topRing = rings[rings.length - 1];
  const topCenter: Vec3 = [0, halfH, 0];
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    b.pushFlatTri(
      topCenter,
      topRing[next],
      topRing[i],
      [0.5, 0.5],
      [(i + 1) / segments, 1],
      [i / segments, 1],
      0,
    );
  }

  return b.build();
}

/**
 * Inner high-energy reactor sphere (materialId = 3), flat-faceted for crisp specular glints.
 */
export function createInnerCore(radius = 0.22, lat = 8, lon = 12): GeometryBuffers {
  const b = new HardSurfaceBuilder();

  const pointAt = (iLat: number, iLon: number): Vec3 => {
    const phi = (iLat / lat) * Math.PI; // 0 (top +Y) to PI (bottom -Y)
    const theta = (iLon / lon) * Math.PI * 2;
    const sinPhi = Math.sin(phi);
    return [
      radius * sinPhi * Math.cos(theta),
      radius * Math.cos(phi),
      radius * sinPhi * Math.sin(theta),
    ];
  };

  for (let iLat = 0; iLat < lat; iLat++) {
    const v0 = iLat / lat;
    const v1 = (iLat + 1) / lat;
    for (let iLon = 0; iLon < lon; iLon++) {
      const nextLon = (iLon + 1) % lon;
      const u0 = iLon / lon;
      const u1 = (iLon + 1) / lon;

      const p00 = pointAt(iLat, iLon);
      const p01 = pointAt(iLat, nextLon);
      const p10 = pointAt(iLat + 1, iLon);
      const p11 = pointAt(iLat + 1, nextLon);

      if (iLat === 0) {
        // Top pole triangle (+Y outward)
        b.pushFlatTri(p00, p11, p10, [u0, v0], [u1, v1], [u0, v1], 3);
      } else if (iLat === lat - 1) {
        // Bottom pole triangle (-Y outward)
        b.pushFlatTri(p10, p00, p01, [u0, v1], [u0, v0], [u1, v0], 3);
      } else {
        b.pushFlatQuad(p00, p01, p11, p10, [u0, v0], [u1, v0], [u1, v1], [u0, v1], 3);
      }
    }
  }

  return b.build();
}

/**
 * Internal containment collar & 6 vertical energy conduit ribs tucked behind the petals
 * (materialId = 2 machined graphite, materialId = 4 glowing ice conduits).
 */
export function createCoreCollar(isMobile = false): GeometryBuffers {
  const b = new HardSurfaceBuilder();
  const ringSegments = isMobile ? 18 : 24;

  const pushChamferedRing = (
    yCenter: number,
    rInner: number,
    rOuter: number,
    halfH: number,
    chamfer: number,
    materialId: number,
  ): void => {
    const profile: Array<{ r: number; y: number }> = [
      { r: rInner, y: yCenter - halfH },
      { r: rOuter - chamfer, y: yCenter - halfH },
      { r: rOuter, y: yCenter - halfH + chamfer },
      { r: rOuter, y: yCenter + halfH - chamfer },
      { r: rOuter - chamfer, y: yCenter + halfH },
      { r: rInner, y: yCenter + halfH },
    ];

    const loops: Vec3[][] = profile.map((p) => {
      const pts: Vec3[] = [];
      for (let i = 0; i < ringSegments; i++) {
        const theta = (i / ringSegments) * Math.PI * 2;
        pts.push([Math.cos(theta) * p.r, p.y, Math.sin(theta) * p.r]);
      }
      return pts;
    });

    for (let s = 0; s < profile.length; s++) {
      const nextS = (s + 1) % profile.length;
      const v0 = s / profile.length;
      const v1 = (s + 1) / profile.length;
      for (let i = 0; i < ringSegments; i++) {
        const nextI = (i + 1) % ringSegments;
        const u0 = i / ringSegments;
        const u1 = (i + 1) / ringSegments;
        b.pushFlatQuad(
          loops[s][i],
          loops[nextS][i],
          loops[nextS][nextI],
          loops[s][nextI],
          [u0, v0],
          [u0, v1],
          [u1, v1],
          [u1, v0],
          materialId,
        );
      }
    }
  };

  // Twin upper and lower machined graphite containment rings (tucked inside armor radius ~1.06)
  pushChamferedRing(0.54, 0.89, 1.04, 0.065, 0.018, 2);
  pushChamferedRing(-0.54, 0.89, 1.04, 0.065, 0.018, 2);

  // Subtle recessed inner glowing ice accent rings revealed when petals open
  pushChamferedRing(0.45, 0.9, 0.98, 0.018, 0.005, 4);
  pushChamferedRing(-0.45, 0.9, 0.98, 0.018, 0.005, 4);

  // 6 vertical machined rib housings + glowing ice energy conduit ribs
  const ribCount = 6;
  const yAxis: Vec3 = [0, 1, 0];

  for (let k = 0; k < ribCount; k++) {
    const theta = (k / ribCount) * Math.PI * 2;
    const radial: Vec3 = [Math.cos(theta), 0, Math.sin(theta)];
    // Tangent so tangent x radial = +Y (right-handed basis: u=radial, v=yAxis, w=radial x yAxis = tangent)
    const tangent: Vec3 = cross3(radial, yAxis);

    // Tapered graphite housing strut spanning between and beyond the twin collar rings
    b.pushTaperedBox(
      scale3(radial, 0.96),
      tangent,
      radial,
      yAxis,
      0.068,
      0.06,
      -0.66,
      0.052,
      0.05,
      -0.46,
      2,
      true,
      false,
    );
    b.pushTaperedBox(
      scale3(radial, 0.96),
      tangent,
      radial,
      yAxis,
      0.052,
      0.05,
      -0.46,
      0.052,
      0.05,
      0.46,
      2,
      false,
      false,
    );
    b.pushTaperedBox(
      scale3(radial, 0.96),
      tangent,
      radial,
      yAxis,
      0.052,
      0.05,
      0.46,
      0.068,
      0.06,
      0.66,
      2,
      false,
      true,
    );

    // Glowing ice vertical conduit core inlaid along outer face of housing (materialId = 4)
    b.pushTaperedBox(
      scale3(radial, 1.015),
      tangent,
      radial,
      yAxis,
      0.022,
      0.018,
      -0.58,
      0.022,
      0.018,
      0.58,
      4,
      true,
      true,
    );
  }

  return b.build();
}

/**
 * Sculpted angular beveled chest-reactor armor cowl centered in local space
 * (+Z outward, Y vertical, hinged from base/back).
 * - Multi-segment angular silhouette: 5-segment tapered upper shoulder cowl + flared lower skirt
 * - Central spine ridge with recessed channel & 3 embedded physical emissive vent strips (materialId = 4)
 * - 0.03 chamfered bevel perimeter
 * - Solid inner backing plate + chamfer trim (materialId = 2)
 * - Ceramic/obsidian outer shell (materialId = 1)
 * - Local UVs mapped cleanly 0..1 across the face
 */
export function createArmorPetal(): GeometryBuffers {
  const b = new HardSurfaceBuilder();

  const maxHalfWidth = 0.46;
  const minY = -0.96;
  const maxY = 0.98;
  const bevel = 0.03;

  interface Station {
    y: number;
    halfW: number;
    zOuter: number;
    zBack: number;
  }

  // 7 stations -> 6 vertical segments (flared lower skirt + 5-segment tapered upper/mid shoulder cowl)
  const stations: Station[] = [
    { y: -0.96, halfW: 0.19, zOuter: 0.025, zBack: -0.055 }, // bottom skirt tip
    { y: -0.68, halfW: 0.42, zOuter: 0.088, zBack: -0.058 }, // flared lower skirt
    { y: -0.28, halfW: 0.34, zOuter: 0.082, zBack: -0.058 }, // lower intake waist notch
    { y: 0.08, halfW: 0.46, zOuter: 0.125, zBack: -0.062 }, // mid-chest broadest shoulder crest
    { y: 0.46, halfW: 0.39, zOuter: 0.105, zBack: -0.060 }, // upper shoulder bevel
    { y: 0.76, halfW: 0.28, zOuter: 0.072, zBack: -0.056 }, // upper cowl taper
    { y: 0.98, halfW: 0.14, zOuter: 0.028, zBack: -0.052 }, // top cowl apex
  ];

  const toUv = (x: number, y: number): Vec2 => [
    Math.min(1, Math.max(0, 0.5 + x / (2 * maxHalfWidth))),
    Math.min(1, Math.max(0, (y - minY) / (maxY - minY))),
  ];

  interface ProfilePoint {
    p: Vec3;
    uv: Vec2;
  }

  // Cross-section perimeter points ordered CCW around +Y (front -X -> +X, then back +X -> -X).
  // Segment i (from i to i+1) material ID is returned separately for clean material boundaries.
  const buildRing = (s: Station): ProfilePoint[] => {
    const w = s.halfW;
    const wBevel = Math.max(0.08, w - bevel);
    const midX = wBevel * 0.62;
    const ridgeX = Math.min(wBevel * 0.34, 0.068);
    const grooveX = 0.026;

    const zGroove = s.zOuter - 0.008;
    const zRidge = s.zOuter + 0.026;
    const zWing = s.zOuter - 0.016;
    const zEdgeFront = s.zOuter - 0.042;
    const zChamferRear = s.zOuter - 0.068;
    const zBackCenter = s.zBack - 0.014;

    const coords: Vec3[] = [
      [-w, s.y, zChamferRear], // 0: left bevel outer edge
      [-wBevel, s.y, zEdgeFront], // 1: left chamfer top
      [-midX, s.y, zWing], // 2: left armor wing plane
      [-ridgeX, s.y, zRidge], // 3: left spine ridge peak
      [-grooveX, s.y, zGroove], // 4: left spine groove wall
      [grooveX, s.y, zGroove], // 5: right spine groove wall
      [ridgeX, s.y, zRidge], // 6: right spine ridge peak
      [midX, s.y, zWing], // 7: right armor wing plane
      [wBevel, s.y, zEdgeFront], // 8: right chamfer top
      [w, s.y, zChamferRear], // 9: right bevel outer edge
      [w - bevel * 0.6, s.y, s.zBack], // 10: right inner backing chamfer
      [midX * 0.65, s.y, zBackCenter], // 11: right inner backing recess
      [-midX * 0.65, s.y, zBackCenter], // 12: left inner backing recess
      [-w + bevel * 0.6, s.y, s.zBack], // 13: left inner backing chamfer
    ];

    return coords.map((p) => ({ p, uv: toUv(p[0], p[1]) }));
  };

  // Segment material IDs around the 14-point ring:
  // 0..3 & 5..8 = ceramic/obsidian outer shell + chamfer (1)
  // 4 = recessed central spine groove floor (2 machined graphite)
  // 9..13 = side return lip + inner chamfer trim + solid backing plate (2)
  const segMaterials = [1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 2, 2, 2, 2];

  const rings = stations.map(buildRing);

  for (let j = 0; j < rings.length - 1; j++) {
    const r0 = rings[j];
    const r1 = rings[j + 1];
    for (let i = 0; i < r0.length; i++) {
      const next = (i + 1) % r0.length;
      b.pushFlatQuad(
        r0[i].p,
        r0[next].p,
        r1[next].p,
        r1[i].p,
        r0[i].uv,
        r0[next].uv,
        r1[next].uv,
        r1[i].uv,
        segMaterials[i],
      );
    }
  }

  // Solid bottom & top cap fans (materialId = 2 machined graphite end caps)
  const capLoop = (ring: ProfilePoint[], isTop: boolean): void => {
    const y = ring[0].p[1];
    const center: Vec3 = [0, y, (ring[4].p[2] + ring[11].p[2]) * 0.5];
    const centerUv = toUv(center[0], center[1]);
    for (let i = 0; i < ring.length; i++) {
      const next = (i + 1) % ring.length;
      if (isTop) {
        b.pushFlatTri(center, ring[i].p, ring[next].p, centerUv, ring[i].uv, ring[next].uv, 2);
      } else {
        b.pushFlatTri(center, ring[next].p, ring[i].p, centerUv, ring[next].uv, ring[i].uv, 2);
      }
    }
  };

  capLoop(rings[0], false);
  capLoop(rings[rings.length - 1], true);

  // Embedded physical emissive vent strips (materialId = 4) along central spine groove
  // Interpolate groove Z smoothly between stations so vents hug the sculpted spine
  const grooveZAtY = (y: number): number => {
    for (let j = 0; j < stations.length - 1; j++) {
      const s0 = stations[j];
      const s1 = stations[j + 1];
      if (y >= s0.y && y <= s1.y) {
        const t = (y - s0.y) / (s1.y - s0.y);
        return s0.zOuter + (s1.zOuter - s0.zOuter) * t - 0.008;
      }
    }
    return stations[0].zOuter - 0.008;
  };

  const ventSpans: Array<[number, number]> = [
    [-0.48, -0.18],
    [-0.08, 0.26],
    [0.36, 0.66],
  ];

  for (const [vy0, vy1] of ventSpans) {
    const z0 = grooveZAtY(vy0);
    const z1 = grooveZAtY(vy1);
    const wVent = 0.019;
    const wTop = 0.013;
    const hRaise = 0.018;

    const a0: Vec3 = [-wVent, vy0, z0];
    const b0: Vec3 = [wVent, vy0, z0];
    const c0: Vec3 = [wTop, vy0 + 0.015, z0 + hRaise];
    const d0: Vec3 = [-wTop, vy0 + 0.015, z0 + hRaise];

    const a1: Vec3 = [-wVent, vy1, z1];
    const b1: Vec3 = [wVent, vy1, z1];
    const c1: Vec3 = [wTop, vy1 - 0.015, z1 + hRaise];
    const d1: Vec3 = [-wTop, vy1 - 0.015, z1 + hRaise];

    // Top glowing face + chamfered side walls + tapered end caps (all outward normals)
    b.pushFlatQuad(d0, c0, c1, d1, toUv(-wTop, vy0), toUv(wTop, vy0), toUv(wTop, vy1), toUv(-wTop, vy1), 4);
    b.pushFlatQuad(b0, b1, c1, c0, toUv(wVent, vy0), toUv(wVent, vy1), toUv(wTop, vy1), toUv(wTop, vy0), 4);
    b.pushFlatQuad(a0, d0, d1, a1, toUv(-wVent, vy0), toUv(-wTop, vy0), toUv(-wTop, vy1), toUv(-wVent, vy1), 4);
    b.pushFlatQuad(a0, b0, c0, d0, toUv(-wVent, vy0), toUv(wVent, vy0), toUv(wTop, vy0), toUv(-wTop, vy0), 4);
    b.pushFlatQuad(a1, d1, c1, b1, toUv(-wVent, vy1), toUv(-wTop, vy1), toUv(wTop, vy1), toUv(wVent, vy1), 4);
  }

  // Solid inner hinge bracket & stiffening rib on backing plate (materialId = 2)
  b.pushTaperedBox(
    [0, -0.45, -0.068],
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
    0.11,
    0.028,
    -0.24,
    0.08,
    0.022,
    0.34,
    2,
    true,
    true,
  );

  return b.build();
}

/**
 * Hexagonal-profile machined gimbal ring (materialId = 2) with radial graduation lugs
 * and 4 cardinal precision mount collars + tiny ice accent indicator pips (materialId = 4).
 */
export function createGimbalRing(
  radius = 1.9,
  tubeRadius = 0.068,
  tickCount = 24,
  isMobile = false,
): GeometryBuffers {
  const b = new HardSurfaceBuilder();
  const actualTicks = isMobile ? Math.min(tickCount, 12) : Math.min(tickCount, 24);
  const ringSegments = isMobile ? 48 : 72;
  const tubeSides = 8; // crisp octagonal machined profile

  // Build main hexagonal ring in XY plane (dP/dTheta x dP/dPhi points outward)
  const rings: Vec3[][] = [];
  for (let i = 0; i < ringSegments; i++) {
    const theta = (i / ringSegments) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const profile: Vec3[] = [];
    for (let j = 0; j < tubeSides; j++) {
      const phi = (j / tubeSides) * Math.PI * 2;
      const rLocal = radius + tubeRadius * Math.cos(phi);
      const zLocal = tubeRadius * Math.sin(phi);
      profile.push([rLocal * cosT, rLocal * sinT, zLocal]);
    }
    rings.push(profile);
  }

  for (let i = 0; i < ringSegments; i++) {
    const nextI = (i + 1) % ringSegments;
    const u0 = i / ringSegments;
    const u1 = (i + 1) / ringSegments;
    for (let j = 0; j < tubeSides; j++) {
      const nextJ = (j + 1) % tubeSides;
      const v0 = j / tubeSides;
      const v1 = (j + 1) / tubeSides;
      b.pushFlatQuad(
        rings[i][j],
        rings[nextI][j],
        rings[nextI][nextJ],
        rings[i][nextJ],
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
        2,
      );
    }
  }

  // Radial graduation lugs along outer rim
  const zAxis: Vec3 = [0, 0, 1];
  for (let k = 0; k < actualTicks; k++) {
    const theta = (k / actualTicks) * Math.PI * 2;
    const radial: Vec3 = [Math.cos(theta), Math.sin(theta), 0];
    // Right-handed basis: tangent x zAxis = radial
    const tangent: Vec3 = cross3(zAxis, radial);
    const isMajor = k % (isMobile ? 3 : 6) === 0;
    const lugLen = isMajor ? 0.088 : 0.052;
    const lugHalfW = isMajor ? 0.026 : 0.017;
    const lugHalfZ = isMajor ? 0.036 : 0.024;

    b.pushTaperedBox(
      scale3(radial, radius + tubeRadius * 0.82),
      tangent,
      zAxis,
      radial,
      lugHalfW,
      lugHalfZ,
      0,
      lugHalfW * 0.72,
      lugHalfZ * 0.72,
      lugLen,
      2,
      false,
      true,
    );
  }

  // 4 cardinal precision mount collars (0°, 90°, 180°, 270°) with ice accent pips
  for (let c = 0; c < 4; c++) {
    const theta = c * (Math.PI * 0.5);
    const radial: Vec3 = [Math.cos(theta), Math.sin(theta), 0];
    const tangent: Vec3 = cross3(zAxis, radial);
    const collarCenter = scale3(radial, radius);

    // Outer machined clamp collar wrapping the ring
    b.pushTaperedBox(
      collarCenter,
      radial,
      zAxis,
      tangent,
      tubeRadius * 1.65,
      tubeRadius * 1.45,
      -0.09,
      tubeRadius * 1.65,
      tubeRadius * 1.45,
      0.09,
      2,
      true,
      true,
    );

    // Twin glowing ice indicator pips (materialId = 4) on front (+Z) face of each cardinal collar
    for (const side of [-1, 1]) {
      const pipOrigin = add3(
        add3(collarCenter, scale3(tangent, side * 0.052)),
        scale3(zAxis, tubeRadius * 1.42),
      );
      b.pushTaperedBox(
        pipOrigin,
        radial,
        tangent,
        zAxis,
        0.024,
        0.012,
        0,
        0.018,
        0.009,
        0.016,
        4,
        false,
        true,
      );
    }
  }

  return b.build();
}

/**
 * 4 articulated twin-stage hydraulic piston rods (45°, 135°, 225°, 315°)
 * extending diagonally outward from gimbal mounts toward the offscreen gantry bay (materialId = 2).
 */
export function createHydraulicStruts(): GeometryBuffers {
  const b = new HardSurfaceBuilder();
  const angles = [
    Math.PI * 0.25,
    Math.PI * 0.75,
    Math.PI * 1.25,
    Math.PI * 1.75,
  ];
  const zAxis: Vec3 = [0, 0, 1];

  for (const theta of angles) {
    const radial: Vec3 = [Math.cos(theta), Math.sin(theta), 0];
    // Right-handed basis: tangent x zAxis = radial
    const tangent: Vec3 = cross3(zAxis, radial);
    const origin: Vec3 = [0, 0, 0];

    // 1. Gimbal-side clevis mount & pivot knuckle (r = 1.88 .. 2.04)
    b.pushTaperedBox(
      origin,
      tangent,
      zAxis,
      radial,
      0.082,
      0.082,
      1.88,
      0.072,
      0.072,
      2.04,
      2,
      true,
      true,
    );
    b.pushPolygonalTube(
      scale3(radial, 1.96),
      radial,
      tangent,
      zAxis,
      8,
      0.040,
      -0.10,
      0.040,
      0.10,
      2,
      true,
      true,
    );

    // 2. Compact heavy hydraulic damper barrel (r = 2.02 .. 2.28)
    b.pushPolygonalTube(
      origin,
      tangent,
      zAxis,
      radial,
      8,
      0.064,
      2.02,
      0.058,
      2.28,
      2,
      false,
      true,
    );

    // 3. Machined actuator end-cap knuckle inside the bay (r = 2.26 .. 2.40) — never clips mid-air
    b.pushTaperedBox(
      origin,
      tangent,
      zAxis,
      radial,
      0.084,
      0.078,
      2.26,
      0.064,
      0.060,
      2.40,
      2,
      true,
      true,
    );

    // 4. Tiny emissive lock indicator pip on end-cap face
    b.pushTaperedBox(
      origin,
      tangent,
      zAxis,
      radial,
      0.032,
      0.020,
      2.39,
      0.024,
      0.015,
      2.43,
      4,
      false,
      true,
    );
  }

  return b.build();
}

/**
 * Exact triangle count for the full §3.4 vxCore assembly:
 * 1 bicone + 1 inner core + 1 collar + 6 petals + 1 gimbal ring + (isMobile ? 0 : 1 hydraulic strut set).
 */
export function estimateVxCoreTriangles(isMobile: boolean): number {
  const bicone = triangleCount(createBicone());
  const innerCore = triangleCount(createInnerCore());
  const collar = triangleCount(createCoreCollar(isMobile));
  const petal = triangleCount(createArmorPetal());
  const gimbal = triangleCount(createGimbalRing(1.9, isMobile ? 0.08 : 0.068, isMobile ? 12 : 24, isMobile));
  const struts = isMobile ? 0 : triangleCount(createHydraulicStruts());

  return bicone + innerCore + collar + 6 * petal + gimbal + struts;
}
