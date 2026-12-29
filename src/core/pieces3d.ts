/**
 * Small helpers shared by the 3D scenes of the modules, on top of `kit3d` and `parts3d`: what a scene function returns, texts,
 * boxes and upright round bodies away from the section plane. Lengths are px of the drawing.
 */
import type { Pt } from './geometry2d';
import { facet, kit3d, region, type Kit } from './kit3d';
import { EMPTY, Q, planPrism, ringZ, spoke, type Px } from './parts3d';
import type { Scene } from './shapes';
import { mergeMeshes, translateMesh, type SolidLabel, type SolidOptions, type SolidPart, type SolidScene, type SolidVector, type TriangleMesh, type Vec3 } from './solid3d';
import { P } from './tech';

export type Body = Pick<SolidScene, 'parts' | 'viewDir' | 'uncut' | 'clipBox' | 'scale'> & { vectors?: SolidVector[]; labels: SolidLabel[]; name: string };

/** What is flush with a powder or liquid surface stands out by this much (px), so that both can be told apart. */
export const PROUD = 0.45;

export const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const quad = (x0: number, y0: number, x1: number, y1: number): Pt[] => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
export const label = (at: Vec3, text: string, tone: SolidLabel['tone'] = 'part'): SolidLabel => ({ at, text, tone });

/** Box between two depths (px); nothing if one side is too thin. */
export const slab = (k: Kit, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): TriangleMesh =>
  (x1 - x0 > 1e-3 && y1 - y0 > 1e-3 && z1 - z0 > 1e-3 ? k.plate(quad(x0, y0, x1, y1), z0, z1) : EMPTY);

/** Body of revolution about the upright line (x, z): meridian as (r, y). It is halved with the scene unless `whole`. */
export function turnAt(k: Kit, x: number, z: number, pts: readonly Pt[], whole = false, seg = 48): TriangleMesh {
  const w = kit3d(k.u, 0, 0, k.half && !whole);
  return translateMesh(w.turn(0, pts, seg), k.X(x), k.Y(0), z * k.u);
}
/** Upright cylinder between two heights. */
export const post = (k: Kit, x: number, z: number, r: number, y0: number, y1: number, r0 = 0): TriangleMesh => (y1 - y0 > 1e-3 ? turnAt(k, x, z, quad(r0, y0, r, y1), true) : EMPTY);

/** Body with four corners below and four above, each going round the same way (px). */
export function hexa(k: Kit, low: readonly Px[], top: readonly Px[]): TriangleMesh {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const all = [...low, ...top].map((q) => k.at(q.x, q.y, q.z));
  const c = all.reduce((s, q) => V(s.x + q.x / 8, s.y + q.y / 8, s.z + q.z / 8), V(0, 0, 0));
  const face = (f: number[]) => {
    const [a, b, d] = [all[f[0]], all[f[1]], all[f[3]]];
    const [p, q] = [V(b.x - a.x, b.y - a.y, b.z - a.z), V(d.x - a.x, d.y - a.y, d.z - a.z)];
    let n = V(p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x);
    const l = Math.hypot(n.x, n.y, n.z) || 1;
    const out = n.x * (a.x - c.x) + n.y * (a.y - c.y) + n.z * (a.z - c.z) >= 0;
    n = V((out ? n.x : -n.x) / l, (out ? n.y : -n.y) / l, (out ? n.z : -n.z) / l);
    const i = pos.length / 3;
    for (const j of out ? f : [...f].reverse()) { pos.push(all[j].x, all[j].y, all[j].z); nrm.push(n.x, n.y, n.z); }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  face([3, 2, 1, 0]);
  face([4, 5, 6, 7]);
  for (let i = 0; i < 4; i++) face([i, (i + 1) % 4, 4 + ((i + 1) % 4), 4 + i]);
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
}

/** Scene of a gallery: data strip and stages of its drawing, which has no real dimensions. */
export function galleryScene(flat: Pick<Scene, 'hud' | 'stages'>, { name, ...body }: Body, o: SolidOptions): SolidScene {
  return { ...body, hud: flat.hud ?? [], stages: flat.stages, view: `${o.cutaway && !body.uncut ? '3D cutaway' : '3D view'}, ${name}`, scale: body.scale ?? 'Not to scale' };
}

/** Point of a body that turns about the horizontal line yc: angle (rad) from the top towards the viewer. */
export const onX = (yc: number, x: number, r: number, a: number): Px => Q(x, yc - r * Math.cos(a), r * Math.sin(a));
/** Radial bar between two x and two radii on such a body. */
export function bladeX(k: Kit, yc: number, x0: number, x1: number, r0: number, r1: number, a: number, w: number): TriangleMesh {
  const n = Q(0, Math.sin(a) * (w / 2), Math.cos(a) * (w / 2));
  const c = (x: number, r: number, s: number) => { const q = onX(yc, x, r, a); return Q(q.x, q.y + s * n.y, q.z + s * n.z); };
  return hexa(k, [c(x0, r0, -1), c(x0, r0, 1), c(x0, r1, 1), c(x0, r1, -1)], [c(x1, r0, -1), c(x1, r0, 1), c(x1, r1, 1), c(x1, r1, -1)]);
}
/** Meridian of a disc or ring about a horizontal line. */
export const disc = (x0: number, x1: number, r: number, r0 = 0): Pt[] => [P(x0, r0), P(x1, r0), P(x1, r), P(x0, r)];
/** Upright bar with a flat plan between two points of the ground plan. */
export function bar(k: Kit, a: { x: number; z: number }, b: { x: number; z: number }, w: number, y0: number, y1: number): TriangleMesh {
  const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const n = { x: (-(b.z - a.z) / L) * (w / 2), z: ((b.x - a.x) / L) * (w / 2) };
  return planPrism(k, [{ x: a.x + n.x, z: a.z + n.z }, { x: b.x + n.x, z: b.z + n.z }, { x: b.x - n.x, z: b.z - n.z }, { x: a.x - n.x, z: a.z - n.z }], y0, y1);
}

/** Rollers about axes along z: bodies, necks and the marks that show that they turn (degrees clockwise on the sheet). */
export function rollers(k: Kit, id: string, role: SolidPart['role'], Z: number, list: readonly { c: Pt; r: number; deg: number; neck?: number }[], back = 14): SolidPart[] {
  return [
    { id, role, mesh: mergeMeshes(list.map((q) => ringZ(k, q.c, 0, q.r, -Z, Z, { seg: 64 }))) },
    { id: `${id}-necks`, role: 'ram', mesh: mergeMeshes(list.map((q) => ringZ(k, q.c, 0, q.neck ?? q.r * 0.3, -Z - back, Z + 6, { seg: 28 }))) },
    { id: `${id}-marks`, role: 'insert', edges: false, mesh: mergeMeshes(list.map((q) => spoke(k, q.c, Math.max((q.neck ?? q.r * 0.3) + 1, q.r * 0.45), q.r * 0.88, q.deg, Math.max(1.6, q.r * 0.12), Z, Z + 0.7))) },
  ];
}

/**
 * Block with pockets cut into it: outline of every pocket on the sheet, half depth d, and where it opens (`left` … `bottom`
 * = range of y or x of the mouth on that side).
 */
export interface Pocket { pts: readonly Pt[]; d: number; left?: [number, number]; right?: [number, number]; top?: [number, number]; bottom?: [number, number] }
export function pocketBlock(k: Kit, x0: number, y0: number, x1: number, y1: number, d: number, pockets: readonly Pocket[]): TriangleMesh {
  const open = { left: [] as Pt[][], right: [] as Pt[][], top: [] as Pt[][], bottom: [] as Pt[][] };
  for (const q of pockets) {
    const f = k.half ? 0 : q.d;
    if (q.left) open.left.push(quad(-q.d, q.left[0], f, q.left[1]));
    if (q.right) open.right.push(quad(-q.d, q.right[0], f, q.right[1]));
    if (q.top) open.top.push(quad(q.top[0], -q.d, q.top[1], f));
    if (q.bottom) open.bottom.push(quad(q.bottom[0], -q.d, q.bottom[1], f));
  }
  return k.block(x0, y0, x1, y1, d, {
    cuts: pockets.map((q) => q.pts),
    shells: pockets.map((q) => k.wall(k.prism(q.pts, q.d), ...[...(q.left ? [{ x: x0 }] : []), ...(q.right ? [{ x: x1 }] : []), ...(q.top ? [{ y: y0 }] : []), ...(q.bottom ? [{ y: y1 }] : [])])),
    open,
  });
}

/** Part of closed loops on one side of the line x = v or y = v. */
export function cutLoops(loops: readonly (readonly Pt[])[], axis: 'x' | 'y', v: number, side: 'low' | 'high'): Pt[][] {
  const s = side === 'high' ? 1 : -1;
  const f = (q: Pt) => s * (q[axis] - v);
  return loops.map((l) => l.flatMap((a, i) => {
    const b = l[(i + 1) % l.length];
    const [fa, fb] = [f(a), f(b)];
    const out: Pt[] = fa >= 0 ? [a] : [];
    if (fa >= 0 !== fb >= 0) { const u = fa / (fa - fb); out.push(P(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u)); }
    return out;
  })).filter((l) => l.length > 2);
}

/** Liquid of a calculated plane flow between two depths; loops inside others are gas. */
export function liquidBody(k: Kit, loops: readonly (readonly Pt[])[], z0: number, z1: number): TriangleMesh {
  const area = (l: readonly Pt[]) => l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;
  const L = loops.filter((l) => l.length > 2 && Math.abs(area(l)) > 0.5);
  if (!L.length || !(z1 - z0 > 1e-6)) return EMPTY;
  const holds = (l: readonly Pt[], q: Pt) => l.reduce((c, a, i) => { const b = l[(i + 1) % l.length]; return a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x ? !c : c; }, false);
  const gas = L.map((l, i) => L.filter((m, j) => j !== i && holds(m, l[0])).length % 2 === 1);
  const r = region(L.filter((_, i) => !gas[i]), L.filter((_, i) => gas[i]));
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  L.forEach((l, i) => {
    // outside of the liquid on the sheet (y down): to the right of a loop with positive area
    const s = (area(l) > 0 ? 1 : -1) * (gas[i] ? -1 : 1);
    const n = l.length;
    const e = l.map((a, j) => { const b = l[(j + 1) % n]; const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return P((s * (b.y - a.y)) / d, (-s * (b.x - a.x)) / d); });
    l.forEach((a, j) => {
      const b = l[(j + 1) % n];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) return;
      const soft = (m: Pt) => { const c = m.x * e[j].x + m.y * e[j].y; if (c < 0.6) return e[j]; const [x, y] = [m.x + e[j].x, m.y + e[j].y]; const d = Math.hypot(x, y) || 1; return P(x / d, y / d); };
      const [na, nb] = [soft(e[(j + n - 1) % n]), soft(e[(j + 1) % n])];
      const at = pos.length / 3;
      for (const [q, m, z] of [[a, na, z0], [b, nb, z0], [b, nb, z1], [a, na, z1]] as const) { const w = k.at(q.x, q.y, z); pos.push(w.x, w.y, w.z); nrm.push(m.x, -m.y, 0); }
      idx.push(...(s > 0 ? [at, at + 2, at + 1, at, at + 3, at + 2] : [at, at + 1, at + 2, at, at + 2, at + 3]));
    });
  });
  const cap = (z: number, n: 1 | -1) => facet(r, (q) => k.at(q.x, q.y, z), { x: 0, y: 0, z: n });
  return mergeMeshes([{ positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) }, cap(z1, 1), cap(z0, -1)]);
}

/**
 * Part of a closed body behind the plane z = z1 (px), closed there by its section: for bodies that turn or are not symmetrical about the
 * section plane. The plane lies a hair in front, so that corners on z = z1 stay whole.
 */
export function behind(k: Kit, m: TriangleMesh, z1 = 0): TriangleMesh {
  const { positions: p, normals: n, indices } = m;
  const zs = p.filter((_, i) => i % 3 === 2);
  const v = z1 * k.u + 1.37e-5 * k.u;
  if (!zs.length || zs.every((z) => z <= v)) return m;
  if (zs.every((z) => z > v)) return EMPTY;
  type C = { q: number[]; n: number[] };
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const next = new Map<string, { at: Pt; to: string }>();
  const key = (q: number[]) => `${q[0].toFixed(4)},${q[1].toFixed(4)}`;
  const corner = (i: number): C => ({ q: [p[3 * i], p[3 * i + 1], p[3 * i + 2]], n: [n[3 * i], n[3 * i + 1], n[3 * i + 2]] });
  // the same edge gives the same point from both of its triangles
  const cross = (a: C, b: C): C => {
    if (a.q[2] > b.q[2]) [a, b] = [b, a];
    const u = (v - a.q[2]) / (b.q[2] - a.q[2]);
    return { q: [a.q[0] + (b.q[0] - a.q[0]) * u, a.q[1] + (b.q[1] - a.q[1]) * u, v], n: a.n.map((w, i) => w + (b.n[i] - w) * u) };
  };
  for (let t = 0; t < indices.length; t += 3) {
    const c = [0, 1, 2].map((i) => corner(indices[t + i]));
    const inside = c.map((q) => q.q[2] <= v);
    const out: C[] = [];
    let [leave, enter]: (C | undefined)[] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (inside[i]) out.push(c[i]);
      if (inside[i] !== inside[j]) { const w = cross(c[i], c[j]); out.push(w); if (inside[i]) leave = w; else enter = w; }
    }
    if (out.length < 3) continue;
    const at = pos.length / 3;
    for (const w of out) { pos.push(...w.q); nrm.push(...w.n); }
    for (let i = 1; i + 1 < out.length; i++) idx.push(at, at + i, at + i + 1);
    if (leave && enter && key(leave.q) !== key(enter.q)) next.set(key(leave.q), { at: P(leave.q[0], leave.q[1]), to: key(enter.q) });
  }
  const loops: Pt[][] = [];
  while (next.size) {
    const loop: Pt[] = [];
    let at = next.keys().next().value as string;
    for (let e = next.get(at); e; e = next.get(at)) { loop.push(e.at); next.delete(at); at = e.to; }
    if (loop.length > 2) loops.push(loop);
  }
  const holds = (l: readonly Pt[], q: Pt) => l.reduce((c, a, i) => { const b = l[(i + 1) % l.length]; return a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x ? !c : c; }, false);
  const hole = loops.map((l, i) => loops.filter((o, j) => j !== i && holds(o, l[0])).length % 2 === 1);
  const cut: TriangleMesh = { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
  if (!loops.length) return cut;
  return mergeMeshes([cut, facet(region(loops.filter((_, i) => !hole[i]), loops.filter((_, i) => hole[i])), (q) => V(q.x, q.y, v), V(0, 0, 1))]);
}
