/**
 * Bodies from plane regions "in A but not in B" of a drawing: extruded between two depths, in steps of depth on both sides of the section
 * plane, laid flat as a plate, or turned about an upright line. Curved borders get soft normals. Lengths are px of the drawing.
 */
import type { Pt } from './geometry2d';
import { facet, kit3d, region, weave, type Kit } from './kit3d';
import { linspace } from './numeric';
import { EMPTY } from './parts3d';
import { V, quad } from './pieces3d';
import { mergeMeshes, rotateMesh, translateMesh, type TriangleMesh, type Vec3 } from './solid3d';
import { P, TAU } from './tech';

export type Loops = readonly (readonly Pt[])[];
/** Liquid stands back from the section by this much, so that the edge of its cavity covers it. */
export const BACK = 0.4;

/** Everything but the inside of the loops: cutting this away leaves what lies in them. */
export const outside = (...loops: Loops): Pt[] => weave([quad(-2000, -2000, 3000, 3000), ...loops]);

/** Closed outline without the points that lie closer than e to the line of their neighbours (Douglas-Peucker). */
export function plain(l: readonly Pt[], e: number): Pt[] {
  if (l.length < 12) return [...l];
  const keep = new Uint8Array(l.length);
  const half = l.length >> 1;
  const stack: [number, number][] = [[0, half], [half, l.length - 1]];
  keep[0] = keep[half] = keep[l.length - 1] = 1;
  for (let q = stack.pop(); q; q = stack.pop()) {
    const [a, b] = q;
    const [p0, d] = [l[a], P(l[b].x - l[a].x, l[b].y - l[a].y)];
    const L = Math.hypot(d.x, d.y);
    let [far, at] = [e, -1];
    for (let i = a + 1; i < b; i++) {
      const [x, y] = [l[i].x - p0.x, l[i].y - p0.y];
      const w = L > 1e-9 ? Math.abs(x * d.y - y * d.x) / L : Math.hypot(x, y);
      if (w > far) [far, at] = [w, i];
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return l.filter((_, i) => keep[i]);
}
/** Area inside a closed outline. */
export const loopArea = (l: readonly Pt[]) => Math.abs(l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2);

interface Edge { a: Pt; b: Pt; na: Pt; nb: Pt }
/** Border of a triangulated region: directed edges, inside on their left, with the normals of the sheet (soft along curves). */
function border(r: ReturnType<typeof region>): Edge[] {
  const n = r.pts.length;
  const open = new Map<number, [number, number]>();
  for (const t of r.tris) for (let i = 0; i < 3; i++) {
    const [a, b] = [t[i], t[(i + 1) % 3]];
    if (!open.delete(b * n + a)) open.set(a * n + b, [a, b]);
  }
  const list = [...open.values()];
  const nrm = list.map(([a, b]) => { const [p, q] = [r.pts[a], r.pts[b]]; const l = Math.hypot(q.x - p.x, q.y - p.y) || 1; return P((q.y - p.y) / l, -(q.x - p.x) / l); });
  const at = new Map<number, number[]>();
  list.forEach(([a, b], i) => { for (const v of [a, b]) at.set(v, [...(at.get(v) ?? []), i]); });
  const soft = (v: number, i: number) => {
    let [x, y] = [0, 0];
    for (const j of at.get(v)!) if (nrm[i].x * nrm[j].x + nrm[i].y * nrm[j].y > 0.75) { x += nrm[j].x; y += nrm[j].y; }
    const l = Math.hypot(x, y) || 1;
    return P(x / l, y / l);
  };
  return list.map(([a, b], i) => ({ a: r.pts[a], b: r.pts[b], na: soft(a, i), nb: soft(b, i) }));
}

class Sink {
  private pos: number[] = [];
  private nrm: number[] = [];
  private idx: number[] = [];
  /** Four corners in any sense of rotation; it is turned to the side of the normals. */
  quad(v: readonly Vec3[], n: readonly Vec3[]) {
    const s = this.pos.length / 3;
    const cross = (a: Vec3, b: Vec3, c: Vec3) => V((b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y), (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z), (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    const put = (i: number, j: number, k: number) => {
      const m = cross(v[i], v[j], v[k]);
      if (Math.hypot(m.x, m.y, m.z) < 1e-12) return;
      const d = m.x * (n[i].x + n[j].x + n[k].x) + m.y * (n[i].y + n[j].y + n[k].y) + m.z * (n[i].z + n[j].z + n[k].z);
      this.idx.push(s + i, ...(d > 0 ? [s + j, s + k] : [s + k, s + j]));
    };
    v.forEach((q, i) => { this.pos.push(q.x, q.y, q.z); this.nrm.push(n[i].x, n[i].y, n[i].z); });
    put(0, 1, 2);
    put(0, 2, 3);
  }
  mesh = (): TriangleMesh => ({ positions: new Float32Array(this.pos), normals: new Float32Array(this.nrm), indices: new Uint32Array(this.idx) });
}

/** The region "in A but not in B" between two depths. */
export function carve(k: Kit, A: Loops, B: Loops, z0: number, z1: number): TriangleMesh {
  const a = A.filter((l) => l.length > 2);
  if (!a.length || !(z1 - z0 > 1e-6)) return EMPTY;
  const r = region(a, B.filter((l) => l.length > 2));
  if (!r.tris.length) return EMPTY;
  const s = new Sink();
  for (const e of border(r)) {
    const [na, nb] = [V(e.na.x, -e.na.y, 0), V(e.nb.x, -e.nb.y, 0)];
    s.quad([k.at(e.a.x, e.a.y, z0), k.at(e.b.x, e.b.y, z0), k.at(e.b.x, e.b.y, z1), k.at(e.a.x, e.a.y, z1)], [na, nb, nb, na]);
  }
  const cap = (z: number, n: 1 | -1) => facet(r, (q) => k.at(q.x, q.y, z), V(0, 0, n));
  return mergeMeshes([s.mesh(), cap(z1, 1), cap(z0, -1)]);
}

/** Steps of depth from the section plane outwards: up to the half depth d the body has the section "A without B". */
export function steps(k: Kit, list: readonly { d: number; A: Loops; B?: Loops }[], back = 0): TriangleMesh {
  let at = 0;
  return mergeMeshes(list.flatMap(({ d, A, B = [] }) => {
    const from = at;
    at = d;
    if (from === 0) return [carve(k, A, B, -d, k.half ? -back : d)];
    return [carve(k, A, B, -d, -from), ...(k.half ? [] : [carve(k, A, B, from, d)])];
  }));
}

/** The region "in A but not in B" of the right half of a sheet (x = radius), turned about the upright line x = xc. */
export function turned(k: Kit, xc: number, A: Loops, B: Loops = [], o: { back?: number; seg?: number } = {}): TriangleMesh {
  const a = A.filter((l) => l.length > 2);
  if (!a.length) return EMPTY;
  const r = region(a, [quad(-3000, -3000, 0, 3000), ...B.filter((l) => l.length > 2)]);
  if (!r.tris.length) return EMPTY;
  const seg = Math.round((o.seg ?? 72) / (k.half ? 2 : 1));
  const ang = linspace(k.half ? Math.PI : 0, TAU, seg + 1).map((t, i) => (k.half && (i === 0 || i === seg) ? [i ? 1 : -1, 0] : [Math.cos(t), Math.sin(t)]));
  const s = new Sink();
  for (const e of border(r)) {
    if (e.a.x < 1e-4 && e.b.x < 1e-4) continue; // on the axis
    for (let i = 0; i < seg; i++) {
      const [[c0, s0], [c1, s1]] = [ang[i], ang[i + 1]];
      const at = (q: Pt, c: number, z: number) => k.at(xc + q.x * c, q.y, q.x * z);
      const n = (m: Pt, c: number, z: number) => V(m.x * c, -m.y, m.x * z);
      s.quad([at(e.a, c0, s0), at(e.b, c0, s0), at(e.b, c1, s1), at(e.a, c1, s1)], [n(e.na, c0, s0), n(e.nb, c0, s0), n(e.nb, c1, s1), n(e.na, c1, s1)]);
    }
  }
  const m = mergeMeshes([s.mesh(), ...(k.half ? [1, -1].map((g) => facet(r, (q) => k.at(xc + g * q.x, q.y), V(0, 0, 1))) : [])]);
  return k.half && o.back ? translateMesh(m, 0, 0, -o.back * k.u) : m;
}

/**
 * Plate seen from above: loops with x across and y = depth z (towards the viewer), between the heights y0 (top) and y1 of the drawing.
 * When the scene is halved, only what lies behind the section plane.
 */
export function flat(k: Kit, A: Loops, B: Loops, y0: number, y1: number): TriangleMesh {
  if (!(y1 - y0 > 1e-6)) return EMPTY;
  const plan = kit3d(k.u, 0, 0, false);
  const m = carve(plan, A, k.half ? [...B, quad(-3000, 0, 3000, 3000)] : B, 0, y1 - y0);
  const turn = (v: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i += 3) { out[i] = v[i] + dx; out[i + 1] = v[i + 2] + dy; out[i + 2] = -v[i + 1]; }
    return out;
  };
  return { positions: turn(m.positions, k.X(0), k.Y(y1)), normals: turn(m.normals, 0, 0), indices: m.indices };
}

/** Region "in A but not in B" of (x, radius) turned about the horizontal line yc. */
export function turnedX(k: Kit, yc: number, A: Loops, B: Loops = [], seg = 72): TriangleMesh {
  const up = kit3d(k.u, 0, 0, k.half);
  const f = (l: readonly Pt[]) => l.map((q) => P(q.y, -k.X(q.x) / k.u));
  return translateMesh(rotateMesh(turned(up, 0, A.map(f), B.map(f), { seg }), 'z', -Math.PI / 2), 0, k.Y(yc), 0);
}
