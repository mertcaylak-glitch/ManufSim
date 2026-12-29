/**
 * Mesh builders for 3D scenes that are drawn from a 2D sheet. Input is the drawn sheet (px, y down) with the depth z in px, output is mm.
 * Bodies are symmetric about the section plane z = 0: `half` gives everything behind that plane (z ≤ 0) with the section
 * in it, otherwise the bodies are whole.
 */
import { polygonArea, type Pt } from './geometry2d';
import { linspace } from './numeric';
import {
  extrudePolygon,
  loftX,
  meshVolume,
  mergeMeshes,
  revolveProfile,
  rotateMesh,
  translateMesh,
  triangulateCCW,
  type TriangleMesh,
  type Vec3,
} from './solid3d';

const P = (x: number, y: number): Pt => ({ x, y });
const TAU = 2 * Math.PI;
const EMPTY: TriangleMesh = { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };

// ───────────────────────────── plane regions ─────────────────────────────

interface Span { a: number; b: number; m: number }
interface Gap { l: Span; r: Span }

/** Several loops as one polygon; a loop inside another one is a hole. `BREAK` stands between them. */
const BREAK = P(NaN, NaN);
export const weave = (loops: readonly (readonly Pt[])[]): Pt[] => loops.filter((l) => l.length > 2).flatMap((l, i) => (i ? [BREAK, ...l] : [...l]));
function split(pts: readonly Pt[]): Pt[][] {
  const out: Pt[][] = [[]];
  for (const q of pts) if (q.x === q.x) out[out.length - 1].push(q); else out.push([]);
  return out;
}

/**
 * Triangles of the plane region "inside any polygon of A but in none of B" (y-monotone slabs between all corners and
 * crossings). A polygon may consist of several loops, see `weave`. Neighbouring triangles share whole edges, so that no line is drawn inside the face.
 */
export function region(A: readonly (readonly Pt[])[], B: readonly (readonly Pt[])[], self = false): { pts: Pt[]; tris: [number, number, number][] } {
  const polys = [...A, ...B].map((all) => {
    const pts = all.filter((q) => q.x === q.x);
    return { all, pts, x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)) };
  });
  const nA = A.length;
  const lo = Math.min(...polys.slice(0, nA).map((p) => p.y0));
  const hi = Math.max(...polys.slice(0, nA).map((p) => p.y1));
  const size = Math.max(1e-9, hi - lo);
  const eps = 1e-7 * size;
  const edges = polys.map(({ all }) => split(all).flatMap((l) => l.map((q, i): [Pt, Pt] => [q, l[(i + 1) % l.length]])).map(([p, q]): [Pt, Pt] => (p.y <= q.y ? [p, q] : [q, p])).filter(([p, q]) => q.y - p.y > eps));
  const raw = polys.flatMap((p) => p.pts.map((q) => q.y));
  for (let i = 0; i < polys.length; i++) for (let j = self ? i : i + 1; j < polys.length; j++) {
    const [p, q] = [polys[i], polys[j]];
    if (p.x1 < q.x0 || q.x1 < p.x0 || p.y1 < q.y0 || q.y1 < p.y0) continue;
    for (const [a, b] of edges[i]) for (const [c, d] of edges[j]) {
      if (b.y <= c.y || d.y <= a.y) continue;
      // both edges as x(y): they cross where the difference changes its sign
      const y0 = Math.max(a.y, c.y);
      const y1 = Math.min(b.y, d.y);
      const f = (y: number) => a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y) - c.x - ((d.x - c.x) * (y - c.y)) / (d.y - c.y);
      const [f0, f1] = [f(y0), f(y1)];
      if (f0 * f1 < 0) raw.push(y0 + ((y1 - y0) * f0) / (f0 - f1));
    }
  }
  const ys: number[] = [];
  for (const y of raw.filter((v) => v >= lo && v <= hi).sort((a, b) => a - b)) if (!ys.length || y - ys[ys.length - 1] > eps) ys.push(y);

  let crossed = false;
  const spans = (i: number, ya: number, yb: number): Gap[] => {
    const m = (ya + yb) / 2;
    const at = (e: [Pt, Pt], y: number) => e[0].x + ((e[1].x - e[0].x) * (y - e[0].y)) / (e[1].y - e[0].y);
    const hit = edges[i].filter(([p, q]) => p.y < m && q.y > m).map((e): Span => ({ a: at(e, ya), b: at(e, yb), m: at(e, m) })).sort((p, q) => p.m - q.m);
    for (let n = 0; n + 1 < hit.length; n++) if (hit[n].a > hit[n + 1].a + eps || hit[n].b > hit[n + 1].b + eps) crossed = true;
    return Array.from({ length: hit.length >> 1 }, (_, k) => ({ l: hit[2 * k], r: hit[2 * k + 1] }));
  };
  const union = (g: Gap[]): Gap[] => {
    const out: Gap[] = [];
    for (const q of g.sort((a, b) => a.l.m - b.l.m)) {
      const last = out[out.length - 1];
      if (last && q.l.m <= last.r.m + eps) { if (q.r.m > last.r.m) last.r = q.r; } else out.push({ ...q });
    }
    return out;
  };
  const cells: { k: number; l: Span; r: Span }[] = [];
  for (let k = 0; k + 1 < ys.length; k++) {
    const pick = (from: number, to: number) => union(polys.slice(from, to).flatMap((_, i) => spans(from + i, ys[k], ys[k + 1])));
    const cut = pick(nA, polys.length);
    for (const g of pick(0, nA)) {
      let l = g.l;
      for (const c of cut) {
        if (c.r.m <= l.m || c.l.m >= g.r.m) continue;
        if (c.l.m > l.m + eps) cells.push({ k, l, r: c.l });
        l = c.r;
      }
      if (g.r.m > l.m + eps) cells.push({ k, l, r: g.r });
    }
  }
  // sides that change places within a slab: an outline crosses itself, its crossings are levels too
  if (crossed && !self) return region(A, B, true);
  // what is left lies closer to a level than two levels may: such sides meet there
  for (const c of cells) for (const e of ['a', 'b'] as const) if (c.l[e] > c.r[e]) {
    const m = (c.l[e] + c.r[e]) / 2;
    c.l = { ...c.l, [e]: m };
    c.r = { ...c.r, [e]: m };
  }
  // corners on every level, shared by the cells above and below it
  const xs = ys.map((): number[] => []);
  for (const c of cells) { xs[c.k].push(c.l.a, c.r.a); xs[c.k + 1].push(c.l.b, c.r.b); }
  const pts: Pt[] = [];
  const row = xs.map((v, i) => {
    const out: { x: number; id: number }[] = [];
    for (const x of v.sort((a, b) => a - b)) if (!out.length || x - out[out.length - 1].x > eps) { out.push({ x, id: pts.length }); pts.push(P(x, ys[i])); }
    return out;
  });
  const tris: [number, number, number][] = [];
  const put = (a: number, b: number, c: number) => {
    const [p, q, r] = [pts[a], pts[b], pts[c]];
    const s = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    if (Math.abs(s) > 1e-14 * size * size) tris.push(s > 0 ? [a, b, c] : [a, c, b]);
  };
  for (const c of cells) {
    const lower = row[c.k].filter((q) => q.x >= c.l.a - 2 * eps && q.x <= c.r.a + 2 * eps);
    const upper = row[c.k + 1].filter((q) => q.x >= c.l.b - 2 * eps && q.x <= c.r.b + 2 * eps);
    let [i, j] = [0, 0];
    while (i + 1 < lower.length || j + 1 < upper.length) {
      const share = (r: { x: number }[], n: number) => (n + 1 < r.length ? (r[n + 1].x - r[0].x) / Math.max(eps, r[r.length - 1].x - r[0].x) : Infinity);
      if (share(lower, i) <= share(upper, j)) { put(lower[i].id, lower[i + 1].id, upper[j].id); i++; } else { put(lower[i].id, upper[j + 1].id, upper[j].id); j++; }
    }
  }
  return { pts, tris };
}

/** Convex or nearly convex outline grown by d on all sides. */
export function grow(pts: readonly Pt[], d: number): Pt[] {
  const n = pts.length;
  let s = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % n]; s += p.x * q.y - q.x * p.y; });
  const sg = s > 0 ? 1 : -1;
  const q = pts.filter((p, i) => Math.hypot(p.x - pts[(i + n - 1) % n].x, p.y - pts[(i + n - 1) % n].y) > 1e-6);
  const nrm = (a: Pt, b: Pt) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return P((sg * (b.y - a.y)) / l, (-sg * (b.x - a.x)) / l); };
  return q.map((p, i) => {
    const a = nrm(q[(i + q.length - 1) % q.length], p);
    const b = nrm(p, q[(i + 1) % q.length]);
    const k = Math.max(0.4, 1 + a.x * b.x + a.y * b.y);
    return P(p.x + ((a.x + b.x) * d) / k, p.y + ((a.y + b.y) * d) / k);
  });
}

/** Circle in a plane, e.g. the opening of a round cavity. */
export const ring = (x: number, y: number, r: number, n = 48): Pt[] => Array.from({ length: n }, (_, i) => P(x + r * Math.cos((i * TAU) / n), y + r * Math.sin((i * TAU) / n)));

// ───────────────────────────── bodies ─────────────────────────────

/** Corner of a meridian: height y and radius r; without r the point lies on the outer side of the body. */
export interface Rim { y: number; r?: number }

/** Outer side of a part in plan: round (radius) or a rectangle (half sides across and in depth). */
export type Plan = { R: number } | { hx: number; hz: number };

/** Body whose outer side is a rectangle in plan and whose hole is round, e.g. a cored block. Axis = local y through 0. */
function blockTurn(profile: readonly Rim[], hx: number, hz: number, half: boolean): TriangleMesh {
  const corner = Math.atan2(hz, hx);
  const from = half ? Math.PI : 0;
  const to = TAU;
  const n = half ? 24 : 48;
  const ang = [...linspace(from, to, n + 1), Math.PI - corner, Math.PI + corner, TAU - corner, corner].filter((a) => a >= from - 1e-9 && a <= to + 1e-9).sort((a, b) => a - b).filter((a, i, v) => i === 0 || a - v[i - 1] > 1e-6);
  const dir = ang.map((a) => {
    const flat = Math.abs(Math.sin(a)) < 1e-9;
    const [c, s] = [flat ? Math.sign(Math.cos(a)) : Math.cos(a), flat ? 0 : Math.sin(a)];
    const [tx, tz] = [hx / Math.max(1e-12, Math.abs(c)), hz / Math.max(1e-12, Math.abs(s))];
    const out = Math.abs(tx - tz) < 1e-6 * hx ? P(Math.sign(c) * hx, Math.sign(s) * hz) : tx < tz ? P(Math.sign(c) * hx, s * tx) : P(c * tz, Math.sign(s) * hz);
    return { c, s, out };
  });
  const at = (q: Rim, j: number): Vec3 => (q.r === undefined ? { x: dir[j].out.x, y: q.y, z: dir[j].out.y } : { x: q.r * dir[j].c, y: q.y, z: q.r * dir[j].s });
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const tri = (v: [Vec3, Vec3, Vec3], smooth?: [number, number, number]) => {
    const [a, b, c] = v;
    let [x, y, z] = [(b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y), (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z), (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)];
    const l = Math.hypot(x, y, z);
    if (!(l > 1e-15)) return;
    [x, y, z] = [x / l, y / l, z / l];
    const base = pos.length / 3;
    v.forEach((q, i) => {
      pos.push(q.x, q.y, q.z);
      if (smooth) {
        const d = dir[smooth[i]];
        const sg = Math.sign(d.c * x + d.s * z) || 1;
        nrm.push(sg * d.c, 0, sg * d.s);
      } else nrm.push(x, y, z);
    });
    idx.push(base, base + 1, base + 2);
  };
  profile.forEach((p, k) => {
    const q = profile[(k + 1) % profile.length];
    if (p.r === 0 && q.r === 0) return;
    const round = p.r !== undefined && p.r === q.r;
    for (let j = 0; j + 1 < ang.length; j++) {
      const [a, b, c, d] = [at(p, j), at(q, j), at(q, j + 1), at(p, j + 1)];
      tri([a, b, c], round ? [j, j, j + 1] : undefined);
      tri([a, c, d], round ? [j, j + 1, j + 1] : undefined);
    }
  });
  let mesh: TriangleMesh = { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
  if (half) {
    // section faces on both sides of the axis; the sweep itself has no volume part from them (they lie in z = 0)
    const faces: TriangleMesh[] = [-1, 1].map((sg) => facet({ pts: profile.map((q) => P(sg * (q.r ?? hx), q.y)) }, (q) => ({ x: q.x, y: q.y, z: 0 }), { x: 0, y: 0, z: 1 }));
    if (meshVolume(mesh) < 0) mesh = flip(mesh);
    return mergeMeshes([mesh, ...faces]);
  }
  return meshVolume(mesh) < 0 ? flip(mesh) : mesh;
}

/** The same body turned inside out: the wall of a cavity. */
export function flip(m: TriangleMesh): TriangleMesh {
  const indices = new Uint32Array(m.indices.length);
  for (let i = 0; i < indices.length; i += 3) { indices[i] = m.indices[i]; indices[i + 1] = m.indices[i + 2]; indices[i + 2] = m.indices[i + 1]; }
  return { ...m, normals: m.normals.map((v) => -v), indices };
}

/** Flat face from a polygon or a triangulated region, turned to the side of n. */
export function facet(f: { pts: readonly Pt[]; tris?: readonly [number, number, number][] }, map: (q: Pt) => Vec3, n: Vec3): TriangleMesh {
  let { pts, tris } = f;
  if (!tris) {
    let s = 0;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y; });
    if (s < 0) pts = [...pts].reverse();
    tris = triangulateCCW(pts);
  }
  const v = pts.map(map);
  const idx = tris.flatMap(([a, b, c]) => {
    const [p, q, r] = [v[a], v[b], v[c]];
    const d = n.x * ((q.y - p.y) * (r.z - p.z) - (q.z - p.z) * (r.y - p.y)) + n.y * ((q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z)) + n.z * ((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
    return d > 0 ? [a, b, c] : [a, c, b];
  });
  return { positions: new Float32Array(v.flatMap((q) => [q.x, q.y, q.z])), normals: new Float32Array(v.flatMap(() => [n.x, n.y, n.z])), indices: new Uint32Array(idx) };
}

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface BlockOpts {
  /** What the section shows as cut away: cavities, cores, rods. Drawn px. */
  cuts?: readonly (readonly Pt[])[];
  /** Walls of the cavities. */
  shells?: readonly TriangleMesh[];
  /** Openings in the outer faces: (z, y) for left and right, (x, z) for top and bottom. */
  open?: Partial<Record<Side, readonly (readonly Pt[])[]>>;
}

export interface Kit {
  half: boolean;
  /** mm per px. */
  u: number;
  X(x: number): number;
  Y(y: number): number;
  at(x: number, y: number, z?: number): Vec3;
  /** Body of revolution about the vertical line x: meridian as (r, y). */
  turn(x: number, pts: readonly Pt[], seg?: number): TriangleMesh;
  /** Body of revolution about the horizontal line y: meridian as (x, r). */
  turnX(y: number, pts: readonly Pt[], seg?: number): TriangleMesh;
  /** Outline symmetric about its vertical centre line, turned about it (stream, sprue). */
  spin(pts: readonly Pt[]): TriangleMesh;
  /** Outline with the depth d behind (and before) the section plane. */
  prism(pts: readonly Pt[], d: number): TriangleMesh;
  /** Outline between two depths, not halved. */
  plate(pts: readonly Pt[], z0: number, z1: number): TriangleMesh;
  box(x0: number, y0: number, x1: number, y1: number, d: number): TriangleMesh;
  /** Round rod between two points of the section plane or parallel to z; never halved. */
  rod(axis: 'x' | 'y' | 'z', a: number, b: number, r: number, c: { x?: number; y?: number; z?: number }): TriangleMesh;
  /** Outline in the (z, y) plane with z ≤ 0, between two x; mirrored to z > 0 when whole. */
  slab(zy: readonly Pt[], x0: number, x1: number): TriangleMesh;
  /** Part of the given plan about a vertical (x = c) or horizontal (y = c) axis; rims run along that axis. */
  body(plan: Plan, rims: readonly Rim[], axis: 'x' | 'y', c: number): TriangleMesh;
  /** Cavity wall: the body turned inside out, open at the section and at the given planes. */
  wall(m: TriangleMesh, ...open: { x?: number; y?: number }[]): TriangleMesh;
  /** Block with cavities. */
  block(x0: number, y0: number, x1: number, y1: number, d: number, o?: BlockOpts): TriangleMesh;
  /** Face in the section plane. */
  face(A: readonly (readonly Pt[])[], B: readonly (readonly Pt[])[]): TriangleMesh;
}

export function kit3d(u: number, ox: number, oy: number, half: boolean): Kit {
  const X = (x: number) => (x - ox) * u;
  const Y = (y: number) => (oy - y) * u;
  const at = (x: number, y: number, z = 0): Vec3 => ({ x: X(x), y: Y(y), z: z * u });
  const sheet = (pts: readonly Pt[]) => pts.map((q) => P(X(q.x), Y(q.y)));
  const ok = (pts: readonly Pt[]) => pts.length > 2 && polygonArea(pts) > 1e-9;
  const seg = (n: number) => (half ? Math.round(n / 2) : n);
  const k: Kit = {
    half,
    u,
    X,
    Y,
    at,
    turn: (x, pts, n = 72) => (ok(pts) ? translateMesh(revolveProfile(pts.map((q) => ({ x: Y(q.y), r: q.x * u })), { axis: 'y', half, segments: seg(n) }), X(x), 0, 0) : EMPTY),
    turnX: (y, pts, n = 72) => (ok(pts) ? translateMesh(revolveProfile(pts.map((q) => ({ x: X(q.x), r: q.y * u })), { axis: 'x', half, segments: seg(n) }), 0, Y(y), 0) : EMPTY),
    spin: (pts) => {
      if (!ok(pts)) return EMPTY;
      const xc = (Math.min(...pts.map((q) => q.x)) + Math.max(...pts.map((q) => q.x))) / 2;
      const right = pts.filter((q) => q.x > xc + 1e-9).map((q) => P(q.x - xc, q.y)).sort((a, b) => a.y - b.y || a.x - b.x);
      return k.turn(xc, [P(0, right[0].y), ...right, P(0, right[right.length - 1].y)], 40);
    },
    prism: (pts, d) => (ok(pts) && d > 0 ? extrudePolygon(sheet(pts), { z0: -d * u, z1: half ? 0 : d * u }) : EMPTY),
    plate: (pts, z0, z1) => (ok(pts) ? extrudePolygon(sheet(pts), { z0: z0 * u, z1: z1 * u }) : EMPTY),
    box: (x0, y0, x1, y1, d) => k.prism([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], d),
    rod: (axis, a, b, r, c) => {
      const [p, q] = axis === 'x' ? [X(a), X(b)] : axis === 'y' ? [Y(b), Y(a)] : [a * u, b * u];
      if (!(Math.abs(q - p) > 1e-9)) return EMPTY;
      const m = revolveProfile([{ x: p, r: 0 }, { x: q, r: 0 }, { x: q, r: r * u }, { x: p, r: r * u }], { axis, segments: 36 });
      return translateMesh(m, axis === 'x' ? 0 : X(c.x ?? ox), axis === 'y' ? 0 : Y(c.y ?? oy), axis === 'z' ? 0 : (c.z ?? 0) * u);
    },
    slab: (zy, x0, x1) => {
      if (!ok(zy) || !(Math.abs(x1 - x0) > 1e-9)) return EMPTY;
      // extruded along z in (−z, y), then turned so that the extrusion runs along x
      const one = (sg: 1 | -1) => rotateMesh(extrudePolygon(zy.map((q) => P(-sg * q.x * u, Y(q.y))), { z0: X(Math.min(x0, x1)), z1: X(Math.max(x0, x1)) }), 'y', Math.PI / 2);
      return half ? one(1) : mergeMeshes([one(1), one(-1)]);
    },
    body: (plan, rims, axis, c) => {
      const along = axis === 'y' ? Y : X;
      const R = rims.map((q): Rim => ({ y: along(q.y), ...(q.r === undefined ? {} : { r: q.r * u }) }));
      let m: TriangleMesh;
      if ('R' in plan) m = revolveProfile(R.map((q) => ({ x: q.y, r: q.r ?? plan.R * u })), { axis: 'y', half, segments: seg(72) });
      else m = blockTurn(R, plan.hx * u, plan.hz * u, half);
      return axis === 'y' ? translateMesh(m, X(c), 0, 0) : translateMesh(rotateMesh(m, 'z', -Math.PI / 2), 0, Y(c), 0);
    },
    wall: (m, ...open) => {
      const p = m.positions;
      const size = Math.max(1e-9, ...[0, 1, 2].map((i) => { let a = 0; for (let j = i; j < p.length; j += 3) a = Math.max(a, Math.abs(p[j])); return a; }));
      const eps = 2e-6 * size;
      const planes: [number, number][] = [...(half ? [[2, 0] as [number, number]] : []), ...open.flatMap((o): [number, number][] => [...(o.x === undefined ? [] : [[0, X(o.x)] as [number, number]]), ...(o.y === undefined ? [] : [[1, Y(o.y)] as [number, number]])])];
      const keep: number[] = [];
      for (let i = 0; i < m.indices.length; i += 3) {
        const t = [m.indices[i], m.indices[i + 1], m.indices[i + 2]];
        if (!planes.some(([a, v]) => t.every((q) => Math.abs(p[3 * q + a] - v) < eps))) keep.push(...t);
      }
      return flip({ ...m, indices: new Uint32Array(keep) });
    },
    face: (A, B) => facet(region(A, B), (q) => at(q.x, q.y), { x: 0, y: 0, z: 1 }),
    block: (x0, y0, x1, y1, d, o = {}) => {
      const [z0, z1] = [-d, half ? 0 : d];
      const quad = (a0: number, b0: number, a1: number, b1: number) => [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)];
      const outline = [quad(x0, y0, x1, y1)];
      const cut = (s: Side) => o.open?.[s] ?? [];
      const sideFace = (x: number, s: 'left' | 'right') => facet(region([quad(z0, y0, z1, y1)], cut(s)), (q) => at(x, q.y, q.x), { x: s === 'left' ? -1 : 1, y: 0, z: 0 });
      const lid = (y: number, s: 'top' | 'bottom') => facet(region([quad(x0, z0, x1, z1)], cut(s)), (q) => at(q.x, y, q.y), { x: 0, y: s === 'top' ? 1 : -1, z: 0 });
      return mergeMeshes([
        facet(region(outline, half ? o.cuts ?? [] : []), (q) => at(q.x, q.y, z1), { x: 0, y: 0, z: 1 }),
        facet(region(outline, []), (q) => at(q.x, q.y, z0), { x: 0, y: 0, z: -1 }),
        sideFace(x0, 'left'),
        sideFace(x1, 'right'),
        lid(y0, 'top'),
        lid(y1, 'bottom'),
        ...(o.shells ?? []),
      ]);
    },
  };
  return k;
}

/** Meridian of a part with an optional hole from its top, between its bottom and the level `top`. */
export function rims(bottom: number, top: number, hole?: { r: number; floor: number }): Rim[] {
  const dir = Math.sign(top - bottom) || 1;
  if (!hole || (top - hole.floor) * dir <= 1e-9) return [{ y: bottom, r: 0 }, { y: bottom }, { y: top }, { y: top, r: 0 }];
  if ((hole.floor - bottom) * dir <= 1e-9) return [{ y: bottom, r: hole.r }, { y: bottom }, { y: top }, { y: top, r: hole.r }];
  return [{ y: bottom, r: 0 }, { y: bottom }, { y: top }, { y: top, r: hole.r }, { y: hole.floor, r: hole.r }, { y: hole.floor, r: 0 }];
}

/**
 * Metal in a cavity whose axis is horizontal, filled up to `level` (px, y down): the rear half (z ≤ 0) of its section
 * across the axis. The outer side is a disc or a rectangle, a round pin may stand in the middle.
 */
export function fillSection(plan: Plan, yc: number, hy: number, level: number, hole = 0): Pt[] {
  const round = 'R' in plan;
  const bot = yc + hy;
  const t = Math.max(level, yc - hy);
  if (bot - t < 1e-6) return [];
  const out: Pt[] = [];
  // outer side from the bottom up to the level
  if (round) {
    const R = plan.R;
    const a1 = Math.acos(Math.max(-1, Math.min(1, (t - yc) / R)));
    for (const a of linspace(0, a1, Math.max(3, Math.round(a1 * 12)))) out.push(P(-R * Math.sin(a), yc + R * Math.cos(a)));
  } else out.push(P(0, bot), P(-plan.hz, bot), P(-plan.hz, t));
  const inner = hole > 0 && t < yc + hole - 1e-9;
  if (inner && t > yc - hole) {
    const a0 = Math.acos((t - yc) / hole);
    for (const a of linspace(a0, 0, 14)) out.push(P(-hole * Math.sin(a), yc + hole * Math.cos(a)));
  } else {
    if (t < yc - hy + 1e-9 ? !round : true) out.push(P(0, t));
    if (inner) for (const a of linspace(Math.PI, 0, 24)) out.push(P(-hole * Math.sin(a), yc + hole * Math.cos(a)));
  }
  return out;
}

/** Liquid at rest in a tilted vessel of revolution. s = depth along the axis (px), r(s) = bore radius, tilt from upright. */
export function tiltedLiquid(stations: readonly { s: number; r: number }[], tilt: number, level: number, half: boolean): TriangleMesh {
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const N = 20;
  const secs = stations.map((q) => {
    // the surface cuts the disc of the bore along t = t0
    const t0 = s > 1e-3 ? (level - q.s * c) / s : q.s >= level ? -Infinity : Infinity;
    return { ...q, phi: Math.acos(Math.max(-1, Math.min(1, t0 / Math.max(1e-9, q.r)))) };
  });
  const runs: (typeof secs)[] = [[]];
  for (const q of secs) if (q.phi > 1e-3 && q.r > 1e-6) runs[runs.length - 1].push(q); else if (runs[runs.length - 1].length) runs.push([]);
  return mergeMeshes(runs.filter((r) => r.length > 1).map((run) => loftX(run.map((q) => ({
    x: q.s,
    pts: half
      ? [...linspace(0, q.phi, N + 1).map((a) => ({ y: q.r * Math.cos(a), z: -q.r * Math.sin(a) })), { y: q.r * Math.cos(q.phi), z: 0 }]
      : linspace(-q.phi, q.phi, 2 * N + 1).map((a) => ({ y: q.r * Math.cos(a), z: -q.r * Math.sin(a) })),
  })))));
}

/** Strip between two side lines (same number of points), extruded between two depths; for the long bent strand. */
export function band(k: Kit, left: readonly Pt[], right: readonly Pt[], z0: number, z1: number): TriangleMesh {
  const n = Math.min(left.length, right.length);
  if (n < 2) return EMPTY;
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const quad = (v: Vec3[]) => {
    const [a, b, , d] = v;
    const [p, q] = [{ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, { x: d.x - a.x, y: d.y - a.y, z: d.z - a.z }];
    const m = [p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x];
    const l = Math.hypot(...m);
    if (!(l > 1e-15)) return;
    const base = pos.length / 3;
    for (const w of v) { pos.push(w.x, w.y, w.z); nrm.push(m[0] / l, m[1] / l, m[2] / l); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const w = (q: Pt, z: number) => k.at(q.x, q.y, z);
  for (let i = 0; i + 1 < n; i++) {
    const [a, b, c, d] = [left[i], left[i + 1], right[i + 1], right[i]];
    quad([w(a, z1), w(b, z1), w(c, z1), w(d, z1)]);
    quad([w(d, z0), w(c, z0), w(b, z0), w(a, z0)]);
    quad([w(a, z0), w(b, z0), w(b, z1), w(a, z1)]);
    quad([w(d, z1), w(c, z1), w(c, z0), w(d, z0)]);
  }
  quad([w(left[0], z0), w(left[0], z1), w(right[0], z1), w(right[0], z0)]);
  quad([w(left[n - 1], z1), w(left[n - 1], z0), w(right[n - 1], z0), w(right[n - 1], z1)]);
  const mesh = { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
  return meshVolume(mesh) < 0 ? flip(mesh) : mesh;
}
