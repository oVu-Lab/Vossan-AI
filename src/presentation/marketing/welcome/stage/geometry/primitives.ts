export interface GeometryBuffers {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  aMaterialId: Float32Array;
  index: Uint16Array;
}

type V3 = readonly [number, number, number];
type V2 = readonly [number, number];

const D2R = Math.PI / 180;
const TAU = Math.PI * 2;
const CROWN_ASYM = [0.05, -0.04, 0.03, -0.04] as const;

export const triangleCount = (b: GeometryBuffers): number => b.index.length / 3;

export function mergeBuffers(parts: GeometryBuffers[]): GeometryBuffers {
  let tv = 0, ti = 0;
  for (const p of parts) {
    tv += p.position.length / 3;
    ti += p.index.length;
  }
  if (tv > 65535) throw new RangeError(`Vertex overflow: ${tv}`);
  const position = new Float32Array(tv * 3);
  const normal = new Float32Array(tv * 3);
  const uv = new Float32Array(tv * 2);
  const aMaterialId = new Float32Array(tv);
  const index = new Uint16Array(ti);
  let vo = 0, io = 0;
  for (const p of parts) {
    const vc = p.position.length / 3;
    position.set(p.position, vo * 3);
    normal.set(p.normal, vo * 3);
    uv.set(p.uv, vo * 2);
    aMaterialId.set(p.aMaterialId, vo);
    for (let i = 0; i < p.index.length; i++) index[io + i] = p.index[i] + vo;
    vo += vc;
    io += p.index.length;
  }
  return { position, normal, uv, aMaterialId, index };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v: V3): V3 | null => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l < 1e-8 ? null : [v[0] / l, v[1] / l, v[2] / l];
};
const c01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

class Buf {
  p: number[] = [];
  n: number[] = [];
  u: number[] = [];
  m: number[] = [];
  i: number[] = [];

  v(p: V3, n: V3, uv: V2, m: number): number {
    const k = this.m.length;
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.u.push(c01(uv[0]), c01(uv[1]));
    this.m.push(m);
    return k;
  }

  tri(a: V3, b: V3, c: V3, ua: V2, ub: V2, uc: V2, m: number): void {
    const n = norm(cross(sub(b, a), sub(c, a)));
    if (!n) return;
    this.i.push(this.v(a, n, ua, m), this.v(b, n, ub, m), this.v(c, n, uc, m));
  }

  quad(a: V3, b: V3, c: V3, d: V3, ua: V2, ub: V2, uc: V2, ud: V2, m: number): void {
    const n1 = norm(cross(sub(b, a), sub(c, a)));
    const n2 = norm(cross(sub(c, a), sub(d, a)));
    if (n1 && n2 && n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] > 0.9999) {
      const n = norm(add(n1, n2)) ?? n1;
      const i0 = this.v(a, n, ua, m), i1 = this.v(b, n, ub, m), i2 = this.v(c, n, uc, m), i3 = this.v(d, n, ud, m);
      this.i.push(i0, i1, i2, i0, i2, i3);
      return;
    }
    if (n1) this.tri(a, b, c, ua, ub, uc, m);
    if (n2) this.tri(a, c, d, ua, uc, ud, m);
  }

  out(): GeometryBuffers {
    if (this.m.length > 65535) throw new RangeError(`Vertex overflow: ${this.m.length}`);
    return {
      position: new Float32Array(this.p),
      normal: new Float32Array(this.n),
      uv: new Float32Array(this.u),
      aMaterialId: new Float32Array(this.m),
      index: new Uint16Array(this.i),
    };
  }
}

const polar = (r: number, t: number, y: number): V3 => [Math.sin(t) * r, y, Math.cos(t) * r];

function stitchRings(b: Buf, r0: V3[], r1: V3[], v0: number, v1: number, m: number, u0Base = 0, uStep = 1 / r0.length, flip = false): void {
  const n = r0.length;
  for (let i = 0; i < n; i++) {
    const nx = (i + 1) % n;
    const u0 = u0Base + i * uStep;
    const u1 = u0Base + (i + 1) * uStep;
    if (flip) b.quad(r0[i], r1[i], r1[nx], r0[nx], [u0, v0], [u0, v1], [u1, v1], [u1, v0], m);
    else b.quad(r0[i], r0[nx], r1[nx], r1[i], [u0, v0], [u1, v0], [u1, v1], [u0, v1], m);
  }
}

export function createPrismShard(isMobile = false, variant = 0): GeometryBuffers {
  const b = new Buf();
  const a = CROWN_ASYM[((variant % 4) + 4) % 4];
  const halfAz = 42 * D2R;
  const st: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-1.19, 0.14, 0.06, 0.72, 0],
    [-0.90, 0.34, 0.15, 0.80, -a * 0.12],
    [-0.52, 0.59, 0.26, 0.89, a * 0.18],
    [-0.14, 0.84, 0.38, 0.96, a * 0.42],
    [0.20 + a * 0.45, 1.08, 0.48, 1.0, a * 0.75],
    [0.44 + a * 0.75, 0.83, 0.38, 0.95, a * 0.5],
    [0.70 + a, 0.55, 0.26, 0.88, a * 0.3],
    [0.96 + a * 0.5, 0.28, 0.13, 0.80, a * 0.1],
    [1.19, 0.048, 0.02, 0.66, 0],
  ];

  const rings = st.map(([y, rOut, rIn, sp, sk]) => {
    const az = halfAz * sp;
    const bs = Math.min(1, rOut / 0.42);
    const ri = rIn + 0.032 * bs;
    const rc = Math.max(0.015, rIn - 0.022 * bs);
    const ro = Math.max(ri + 0.025 * bs, rOut * 0.78);
    const rh = Math.max(ri + 0.02 * bs, rOut * 0.72 - 0.02 * bs);
    const o: V3[] = [
      polar(ro, -az, y),
      polar(rOut * 0.90, -az * 0.58 + sk * 0.25, y),
      polar(rOut * 0.985, -az * 0.18 + sk * 0.45, y),
      polar(rOut, az * 0.14 + sk * 0.55, y),
      polar(rOut * 0.89, az * 0.58 + sk * 0.25, y),
      polar(ro, az, y),
      polar(rh, az * 0.86, y),
    ];
    const ir = polar(ri, az * 0.78, y);
    const il = polar(ri, -az * 0.78, y);
    const cl = polar(rh, -az * 0.86, y);
    const pts = isMobile
      ? [...o, ir, il, cl]
      : [...o, ir, polar(rc + 0.014 * bs, az * 0.36, y), polar(rc, 0, y), polar(rc + 0.014 * bs, -az * 0.36, y), il, cl];
    return { pts, l: il, r: ir };
  });

  const vs = st.map(([y]) => (y + 1.19) / 2.38);
  for (let s = 0; s < st.length - 1; s++) stitchRings(b, rings[s].pts, rings[s + 1].pts, vs[s], vs[s + 1], 0);

  const cap = (pts: V3[], y: number, vc: number, top: boolean): void => {
    let cx = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cz += p[2]; }
    const ctr: V3 = [cx / pts.length, y, cz / pts.length];
    for (let i = 0; i < pts.length; i++) {
      const nx = (i + 1) % pts.length;
      const u0 = i / pts.length, u1 = (i + 1) / pts.length;
      if (top) b.tri(ctr, pts[i], pts[nx], [0.5, vc], [u0, vc], [u1, vc], 0);
      else b.tri(ctr, pts[nx], pts[i], [0.5, vc], [u1, vc], [u0, vc], 0);
    }
  };
  cap(rings[0].pts, st[0][0], 0, false);
  cap(rings[st.length - 1].pts, st[st.length - 1][0], 1, true);

  for (const sgn of [-1, 1] as const) {
    const sl: Array<[V3, V3, V3, V3]> = st.map((_, s) => {
      const base = sgn > 0 ? rings[s].r : rings[s].l;
      const t = s === 0 || s === st.length - 1 ? 0.35 : 1;
      const hw = 0.0125 * t, dp = 0.014 * t;
      return [
        [base[0] + sgn * hw * 0.4, base[1], base[2] + dp * 0.85],
        [base[0] + sgn * hw, base[1], base[2] - dp * 0.35],
        [base[0] - sgn * hw * 0.5, base[1], base[2] - dp],
        [base[0] - sgn * hw * 0.7, base[1], base[2] + dp * 0.3],
      ];
    });
    const emitQ = (p0: V3, p1: V3, p2: V3, p3: V3, ua: number, ub: number, v0: number, v1: number): void => {
      if (sgn > 0) b.quad(p0, p1, p2, p3, [ua, v0], [ub, v0], [ub, v1], [ua, v1], 4);
      else b.quad(p1, p0, p3, p2, [ub, v0], [ua, v0], [ua, v1], [ub, v1], 4);
    };
    for (let s = 0; s < st.length - 1; s++) {
      const p = sl[s], q = sl[s + 1];
      emitQ(p[0], p[1], q[1], q[0], 0.22, 0.5, vs[s], vs[s + 1]);
      emitQ(p[1], p[2], q[2], q[1], 0.5, 0.78, vs[s], vs[s + 1]);
      if (!isMobile) emitQ(p[2], p[3], q[3], q[2], 0.22, 0.78, vs[s], vs[s + 1]);
    }
    const b0 = sl[0], bt = sl[st.length - 1];
    if (sgn > 0) {
      b.tri(b0[0], b0[2], b0[1], [0.22, 0], [0.78, 0], [0.5, 0], 4);
      b.tri(bt[0], bt[1], bt[2], [0.22, 1], [0.5, 1], [0.78, 1], 4);
    } else {
      b.tri(b0[0], b0[1], b0[2], [0.22, 0], [0.5, 0], [0.78, 0], 4);
      b.tri(bt[0], bt[2], bt[1], [0.22, 1], [0.78, 1], [0.5, 1], 4);
    }
  }
  return b.out();
}

export function createInnerCrystalCore(radius = 0.30, isMobile = false): GeometryBuffers {
  const b = new Buf();
  const sides = isMobile ? 6 : 8;
  const hh = radius * (0.34 / 0.30);
  const st: ReadonlyArray<readonly [number, number]> = isMobile
    ? [[-hh * 0.52, radius * 0.68], [0, radius], [hh * 0.52, radius * 0.68]]
    : [[-hh * 0.54, radius * 0.66], [-hh * 0.06, radius], [hh * 0.44, radius * 0.74]];
  const rings = st.map(([y, r]) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const t = (i / sides) * TAU;
      return [Math.cos(t) * r, y, Math.sin(t) * r];
    }),
  );
  for (let s = 0; s < rings.length - 1; s++) {
    stitchRings(b, rings[s], rings[s + 1], (st[s][0] + hh) / (2 * hh), (st[s + 1][0] + hh) / (2 * hh), 3, 0, 1 / sides, true);
  }
  const top = rings[rings.length - 1];
  for (let i = 0; i < sides; i++) {
    const nx = (i + 1) % sides;
    const u0 = i / sides, u1 = (i + 1) / sides;
    b.tri([0, -hh, 0], rings[0][i], rings[0][nx], [0.5, 0], [u0, 0.25], [u1, 0.25], 3);
    b.tri([0, hh, 0], top[nx], top[i], [0.5, 1], [u1, 0.75], [u0, 0.75], 3);
  }
  return b.out();
}

export function createOuterCrystalShell(radius = 0.46, isMobile = false): GeometryBuffers {
  const b = new Buf();
  const r = radius, ry = radius * 1.35;
  const verts: V3[] = [[r, 0, 0], [-r, 0, 0], [0, ry, 0], [0, -ry, 0], [0, 0, r], [0, 0, -r]];
  const edges: ReadonlyArray<readonly [number, number]> = [
    [2, 0], [2, 4], [2, 1], [2, 5],
    [3, 0], [3, 4], [3, 1], [3, 5],
    [0, 4], [4, 1], [1, 5], [5, 0],
  ];
  const sides = isMobile ? 4 : 6;
  const rr = isMobile ? 0.014 : 0.015;
  for (const [ia, ib] of edges) {
    const a = verts[ia], c = verts[ib];
    const dir = norm(sub(c, a));
    if (!dir) continue;
    const p0 = sub(a, mul(dir, rr * 0.45));
    const p1 = add(c, mul(dir, rr * 0.45));
    const ua = norm(cross(Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], dir)) ?? [1, 0, 0];
    const va = cross(dir, ua);
    const ring = (ctr: V3): V3[] =>
      Array.from({ length: sides }, (_, i) => {
        const t = (i / sides) * TAU + Math.PI * 0.25;
        return add(ctr, add(mul(ua, Math.cos(t) * rr), mul(va, Math.sin(t) * rr)));
      });
    stitchRings(b, ring(p0), ring(p1), 0, 1, 3);
  }
  return b.out();
}

export function createOpticalOrbitArc(
  radius = 1.66,
  tubeRadius = 0.014,
  arcDeg = 250,
  isMobile = false,
): GeometryBuffers {
  const seg = isMobile ? 40 : 64;
  const rs = isMobile ? 4 : 6;
  const arcRad = arcDeg * D2R;
  const t0 = -arcRad * 0.5;
  const minR = 0.0012;
  const stride = rs + 1;
  const p: number[] = [], n: number[] = [], uv: number[] = [], m: number[] = [], idx: number[] = [];

  const pv = (pt: V3, nr: V3, tc: V2): number => {
    const k = m.length;
    p.push(pt[0], pt[1], pt[2]);
    n.push(nr[0], nr[1], nr[2]);
    uv.push(c01(tc[0]), c01(tc[1]));
    m.push(4);
    return k;
  };

  const rings: V3[][] = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const e = c01(Math.min(u / 0.26, (1 - u) / 0.26));
    const lr = minR + (tubeRadius - minR) * e * e * (3 - 2 * e);
    const th = t0 + u * arcRad;
    const st = Math.sin(th), ct = Math.cos(th);
    const pts: V3[] = [];
    for (let j = 0; j <= rs; j++) {
      const ph = ((j % rs) / rs) * TAU;
      const cp = Math.cos(ph), sp = Math.sin(ph);
      const rg = radius + lr * cp;
      const pt: V3 = [st * rg, lr * sp, ct * rg];
      pv(pt, [st * cp, sp, ct * cp], [u, j / rs]);
      if (j < rs) pts.push(pt);
    }
    rings.push(pts);
  }

  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < rs; j++) {
      const a = i * stride + j, b = a + stride;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }

  const cap = (ring: V3[], th: number, uc: number, end: boolean): void => {
    const s = end ? 1 : -1;
    const nr: V3 = [Math.cos(th) * s, 0, -Math.sin(th) * s];
    const c = pv([Math.sin(th) * radius, 0, Math.cos(th) * radius], nr, [uc, 0.5]);
    const ri = ring.map((pt, j) => pv(pt, nr, [uc, j / rs]));
    for (let j = 0; j < rs; j++) {
      const nj = (j + 1) % rs;
      idx.push(c, end ? ri[j] : ri[nj], end ? ri[nj] : ri[j]);
    }
  };
  cap(rings[0], t0, 0, false);
  cap(rings[seg], t0 + arcRad, 1, true);

  return {
    position: new Float32Array(p),
    normal: new Float32Array(n),
    uv: new Float32Array(uv),
    aMaterialId: new Float32Array(m),
    index: new Uint16Array(idx),
  };
}

export function createMicroCrystalShard(scale = 0.14, isMobile = false): GeometryBuffers {
  const b = new Buf();
  const s = scale;
  const qr = (y: number, rx: number, rz: number, sx: number, sz: number): V3[] => [
    [(sx + rx) * s, y * s, sz * s],
    [sx * s, y * s, (sz + rz) * s],
    [(sx - rx) * s, y * s, sz * s],
    [sx * s, y * s, (sz - rz) * s],
  ];
  const conn = (r0: V3[], r1: V3[], v0: number, v1: number, m: number): void =>
    stitchRings(b, r0, r1, v0, v1, m, m === 4 ? 0.28 : 0, m === 4 ? 0.11 : 0.25, true);

  const bot: V3 = [-0.04 * s, -1.16 * s, 0.03 * s];
  const top: V3 = [0.06 * s, 1.16 * s, -0.02 * s];
  const bLo = qr(-0.06, 0.28, 0.16, 0, 0);
  const bHi = qr(0.06, 0.30, 0.17, 0.015, -0.008);
  const uSh = qr(0.60, 0.15, 0.09, 0.04, -0.015);
  const loR = isMobile ? bLo : qr(-0.60, 0.15, 0.09, -0.025, 0.018);
  const hiR = isMobile ? uSh : qr(0.84, 0.09, 0.05, 0.055, -0.02);
  const vLo = isMobile ? 0.45 : 0.22;
  const vHi = isMobile ? 0.78 : 0.88;

  for (let i = 0; i < 4; i++) {
    const nx = (i + 1) % 4;
    b.tri(bot, loR[i], loR[nx], [0.5, 0], [i * 0.25, vLo], [(i + 1) * 0.25, vLo], 0);
    b.tri(top, hiR[nx], hiR[i], [0.5, 1], [0.28 + (i + 1) * 0.11, vHi], [0.28 + i * 0.11, vHi], 4);
  }
  if (!isMobile) conn(loR, bLo, 0.22, 0.45, 0);
  conn(bLo, bHi, 0.45, 0.55, 4);
  conn(bHi, uSh, 0.55, 0.78, 0);
  if (!isMobile) conn(uSh, hiR, 0.78, 0.88, 0);
  return b.out();
}

export function estimateVxCoreTriangles(isMobile = false): number {
  const ar = isMobile ? 0.022 : 0.018;
  return (
    [0, 1, 2, 3].reduce((acc, v) => acc + triangleCount(createPrismShard(isMobile, v)), 0) +
    triangleCount(createInnerCrystalCore(0.30, isMobile)) +
    triangleCount(createOuterCrystalShell(0.46, isMobile)) +
    triangleCount(createOpticalOrbitArc(1.66, ar, 250, isMobile)) +
    triangleCount(createOpticalOrbitArc(1.38, ar, 242, isMobile)) +
    8 * triangleCount(createMicroCrystalShard(0.14, isMobile))
  );
}
