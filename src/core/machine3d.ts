/**
 * Machine-tool bodies shared by the 3D scenes of the machining modules: lathe with chuck and tailstock, turning tool, curled chips,
 * fluted sections and bodies made of closed loops (gears, threads, hobs). Lathe scenes: work axis = x, y up, the operator and the tool on
 * the +z side; the top of the work turns towards the operator and runs down onto the tool.
 */
import type { Pt } from './geometry2d';
import { fmt, fmtScaled, scaleForce } from './format';
import { flip, type Kit } from './kit3d';
import { DEG } from './numeric';
import { EMPTY, sheetOf } from './parts3d';
import {
  boxSolid,
  cylinderSolid,
  extrudePolygon,
  meshVolume,
  mergeMeshes,
  revolveProfile,
  rotateMesh,
  wireAlong,
  type SolidPart,
  type SolidVector,
  type TriangleMesh,
  type Vec3,
} from './solid3d';

const TAU = 2 * Math.PI;
const P = (x: number, y: number): Pt => ({ x, y });
const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const force = (N: number) => fmtScaled(scaleForce(N), 3);

/** Flat piece seen from above: outline in (x, z), thickness from y0 to y1. */
export const plate = (pts: readonly Pt[], y0: number, y1: number): TriangleMesh => rotateMesh(extrudePolygon(pts, { z0: -y1, z1: -y0 }), 'x', Math.PI / 2);

/** Curled chip that leaves `from` along `dir` and winds with `phase` (turns). */
export function curl(from: Vec3, dir: Vec3, phase: number, o: { len: number; r: number; w: number; pitch?: number }): TriangleMesh {
  const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const u = V(dir.x / l, dir.y / l, dir.z / l);
  const h = Math.hypot(u.x, u.z) || 1;
  const a = h > 0.2 ? V(u.z / h, 0, -u.x / h) : V(1, 0, 0);
  const b = V(u.y * a.z - u.z * a.y, u.z * a.x - u.x * a.z, u.x * a.y - u.y * a.x);
  const pitch = o.pitch ?? Math.max(3.2 * o.w, o.r * 1.1);
  const n = Math.round((o.len / pitch) * 14);
  return wireAlong(
    Array.from({ length: n + 1 }, (_, i) => {
      const s = (i / n) * o.len;
      const t = (s / pitch) * TAU - phase * TAU;
      const r = o.r * Math.min(1, s / (2 * o.r));
      const [c, d] = [r * Math.cos(t), r * Math.sin(t)];
      return V(from.x + u.x * s + a.x * c + b.x * d, from.y + u.y * s + a.y * c + b.y * d - (s / o.len) ** 2 * o.len * 0.18, from.z + u.z * s + a.z * c + b.z * d);
    }),
    o.w / 2,
    6,
  );
}

/** Builder for lathe scenes: px of the plan view to mm, x measured from the chuck face. */
export function lathe(k: number, xFace: number, turns: number) {
  const X = (x: number) => (x - xFace) / k;
  const R = (r: number) => r / k;
  const spin = (m: TriangleMesh) => rotateMesh(m, 'x', TAU * turns);
  const cyl = (x0: number, x1: number, r: number, seg = 60) => cylinderSolid({ x0: X(x0), x1: X(x1), r: R(r), axis: 'x', segments: seg });
  return {
    X, R, spin, cyl,
    /** Solid of revolution from (x, r) points in px. */
    rev: (pts: readonly Pt[], cutaway = false) => revolveProfile(pts.map((q) => ({ x: X(q.x), r: R(q.y) })), { axis: 'x', cutaway, segments: cutaway ? 54 : 72 }),
    plan: (pts: readonly Pt[], y0: number, y1: number) => plate(pts.map((q) => P(X(q.x), R(q.y))), R(y0), R(y1)),
    /** Three-jaw chuck: the jaws hold a bar of radius rb. */
    chuck: (rb: number, Rc: number): SolidPart[] => {
      const jaw = Math.max(8, Rc * 0.24);
      const w = Math.max(7, rb * 0.22);
      const jaws = [0, 1, 2].map((i) => {
        const side = extrudePolygon([P(xFace, rb), P(xFace + 18, rb), P(xFace + 18, rb + jaw * 0.55), P(xFace + 8, rb + jaw), P(xFace, rb + jaw)].map((q) => P(X(q.x), R(q.y))), { z0: -R(w), z1: R(w) });
        return rotateMesh(side, 'x', (i * TAU) / 3);
      });
      const sockets = [0, 1, 2].map((i) => rotateMesh(boxSolid({ x0: X(xFace - 35), x1: X(xFace - 23), y0: R(Rc * 0.9), y1: R(Rc * 1.03), z0: -R(5), z1: R(5) }), 'x', ((i + 0.5) * TAU) / 3));
      return [
        { id: 'chuck', role: 'frame', mesh: spin(mergeMeshes([cyl(xFace - 46, xFace - 12, Rc), cyl(xFace - 12, xFace, Rc * 0.9), ...sockets])) },
        { id: 'jaws', role: 'die', mesh: spin(mergeMeshes(jaws)) },
      ];
    },
    /** Chalk line along the bar: makes the rotation visible. */
    chalk: (id: string, x0: number, x1: number, r: number): SolidPart[] =>
      x1 - x0 < 3 || r < 2 ? [] : [{ id, role: 'tool', edges: false, mesh: spin(mergeMeshes([0, 1].map((i) => rotateMesh(boxSolid({ x0: X(x0), x1: X(x1), y0: R(r * 0.97), y1: R(r * 1.006), z0: -R(0.9), z1: R(0.9) }), 'x', i * Math.PI)))) }],
    centre: (x: number, r: number): SolidPart => ({ id: 'tailstock', role: 'ram', mesh: revolveProfile([P(x, 0), P(x + r * 1.35, r * 0.78), P(x + r * 1.35, r), P(x + r * 2.25, r), P(x + r * 2.25, r * 0.8), P(x + r * 4.2, r * 0.8), P(x + r * 4.2, 0)].map((q) => ({ x: X(q.x), r: R(q.y) })), { axis: 'x', segments: 40 }) }),
    /** Cutting force on the tool tip (down), surface speed over the top of the bar (towards the operator). */
    forceAt: (x: number, r: number, Fc: number): SolidVector => ({ from: V(X(x + 4), R(50), R(r + 5)), to: V(X(x + 4), R(3), R(r + 5)), kind: 'force', label: `F_c = ${force(Fc)}` }),
    speedAt: (x: number, r: number, v: number): SolidVector => ({ from: V(X(x), R(r + 6), -R(26)), to: V(X(x), R(r + 6), R(26)), kind: 'velocity', label: `V = ${fmt(v, 4)} m/min` }),
    at: (x: number, y: number, z: number) => V(X(x), R(y), R(z)),
  };
}
export type Lathe = ReturnType<typeof lathe>;

/** Insert holder for turning: nose at (x, r), main edge at κ_r = 90°. */
export const turningTool = (L: Lathe, x: number, r: number): SolidPart[] => {
  const q = (a: number, b: number) => P(x + a, r + b);
  return [
    { id: 'insert', role: 'insert', mesh: L.plan([q(0, 0), q(0, 21), q(21.5, 24), q(21.5, 3)], -6, 0) },
    { id: 'holder', role: 'ram', mesh: mergeMeshes([L.plan([q(2, 4), q(20, 6), q(29, 14), q(32, 30), q(32, 80), q(1, 80), q(1, 26)], -26, -6), L.plan([q(1, 25), q(29, 27), q(32, 32), q(32, 80), q(1, 80)], -6, 2)]) },
  ];
};

/** Section of a two-flute drill of radius 1. */
export const fluteSection = (): Pt[] =>
  Array.from({ length: 44 }, (_, i) => {
    const a = (i / 44) * TAU;
    const b = a % Math.PI;
    const land = 42 * DEG;
    const r = b <= land ? 1 : 1 - 0.6 * Math.sin((Math.PI * (b - land)) / (Math.PI - land)) ** 0.75;
    return P(r * Math.cos(a), r * Math.sin(a));
  });

// ───────────────────────────── bodies of closed loops ─────────────────────────────

/**
 * Body between closed loops of points (every loop round the same axis, same number of points), closed by a fan at both ends. `flat`: every
 * face has its own normal (gear teeth, knurls); otherwise smooth round the loop and sharp from loop to loop (thread flanks).
 */
export function loopBody(rows: readonly (readonly Vec3[])[], flat = false): TriangleMesh {
  if (rows.length < 2 || rows[0].length < 3) return EMPTY;
  const n = rows[0].length;
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const tri = (a: Vec3, b: Vec3, c: Vec3) => {
    const [p, q] = [V(b.x - a.x, b.y - a.y, b.z - a.z), V(c.x - a.x, c.y - a.y, c.z - a.z)];
    const m = [p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x];
    const l = Math.hypot(...m);
    if (!(l > 1e-12)) return;
    const i = pos.length / 3;
    for (const w of [a, b, c]) { pos.push(w.x, w.y, w.z); nrm.push(m[0] / l, m[1] / l, m[2] / l); }
    idx.push(i, i + 1, i + 2);
  };
  const cap = (r: readonly Vec3[], up: boolean) => {
    const c = r.reduce((s, q) => V(s.x + q.x / n, s.y + q.y / n, s.z + q.z / n), V(0, 0, 0));
    for (let j = 0; j < n; j++) { const [a, b] = [r[j], r[(j + 1) % n]]; if (up) tri(c, b, a); else tri(c, a, b); }
  };
  cap(rows[0], true);
  cap(rows[rows.length - 1], false);
  if (flat) for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) {
    const [a, b, c, d] = [rows[i][j], rows[i][(j + 1) % n], rows[i + 1][(j + 1) % n], rows[i + 1][j]];
    tri(a, b, c);
    tri(a, c, d);
  }
  const caps: TriangleMesh = { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
  const closed = (r: readonly Vec3[]) => [...r, r[0]];
  const m = flat ? caps : mergeMeshes([caps, ...rows.slice(1).map((r, i) => sheetOf([closed(rows[i]), closed(r)], false))]);
  return meshVolume(m) < 0 ? flip(m) : m;
}

/** Outline in the (z, y) plane of the sheet (px), extruded along x. */
export const prismX = (k: Kit, zy: readonly { z: number; y: number }[], x0: number, x1: number): TriangleMesh =>
  (x1 - x0 > 1e-3 ? rotateMesh(extrudePolygon(zy.map((q) => P(-q.z * k.u, k.Y(q.y))), { z0: k.X(x0), z1: k.X(x1) }), 'y', Math.PI / 2) : EMPTY);

/**
 * Skin whose rows follow a helix, so that the crests of a thread stay sharp: r(d, a) = radius at the distance d along the axis and the
 * angle a, `at` = place in the scene. Threads run as d = pitch·a/360° (hand 1) or the other way (hand −1). `caps` closes both ends.
 */
export function helixSkin(o: { len: number; pitch: number; hand: 1 | -1; per: number; a0: number; a1: number; cols: number; r: (d: number, a: number) => number; at: (d: number, r: number, a: number) => Vec3; caps?: boolean }): TriangleMesh {
  const { len, pitch, hand, per, a0, a1, cols, r, at } = o;
  const as = Array.from({ length: cols + 1 }, (_, j) => a0 + ((a1 - a0) * j) / cols);
  const extra = Math.ceil(((a1 - a0) / TAU) * per) + 1;
  const rows: { d: number[]; q: Vec3[] }[] = [];
  for (let i = -extra; i <= Math.ceil((len / pitch) * per) + extra; i++) {
    const d = as.map((a) => Math.min(len, Math.max(0, pitch * (i / per + (hand * (a - a0)) / TAU))));
    rows.push({ d, q: d.map((v, j) => at(v, r(v, as[j]), as[j])) });
  }
  const bands = rows.slice(1).flatMap((b, i) => (b.d.every((v, j) => Math.abs(v - rows[i].d[j]) < 1e-9) ? [] : [sheetOf([rows[i].q, b.q], false)]));
  if (o.caps) for (const d of [0, len]) {
    const rim = as.map((a) => at(d, r(d, a), a));
    bands.push(sheetOf([rim.map(() => at(d, 0, 0)), rim], d > 0));
  }
  const m = mergeMeshes(bands);
  return o.caps && meshVolume(m) < 0 ? flip(m) : m;
}
