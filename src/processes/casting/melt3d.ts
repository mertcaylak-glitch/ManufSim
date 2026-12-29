/** Bodies of running metal for the 3D view: a height field over the plan of the cavity, the falling jet and the spray. */
import type { Pt } from '../../core/geometry2d';
import { linspace } from '../../core/numeric';
import { meshVolume, type TriangleMesh, type Vec3 } from '../../core/solid3d';
import { flip, type Kit, type Plan } from '../../core/kit3d';
import type { PourView } from './pour';

const TAU = 2 * Math.PI;
type Field = (x: number, z: number) => number;

/** Places in plan: rows of (x, z) in drawn px. */
export function planNodes(plan: Plan, cx: number, half: boolean, hole = 0): Pt[][] {
  const at = (x: number, y: number): Pt => ({ x, y });
  if (!('R' in plan) && !hole) {
    const nx = Math.min(72, Math.max(16, Math.round((2 * plan.hx) / 3)));
    const nz = Math.min(half ? 22 : 40, Math.max(8, Math.round(plan.hz / (half ? 3 : 1.5))));
    return linspace(-plan.hx, plan.hx, nx + 1).map((x) => linspace(-plan.hz, half ? 0 : plan.hz, nz + 1).map((z) => at(cx + x, z)));
  }
  const n = half ? 36 : 72;
  const ang = linspace(Math.PI, half ? TAU : 3 * Math.PI, n + 1);
  const rim = (a: number) => {
    if ('R' in plan) return plan.R;
    const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
    return Math.min(plan.hx / Math.max(1e-9, c), plan.hz / Math.max(1e-9, s));
  };
  return linspace(0, 1, 27).map((u) => ang.map((a) => {
    const r = hole + (rim(a) - hole) * Math.sin((u * Math.PI) / 2) ** 1.15; // closer together at the wall
    return at(cx + r * Math.cos(a), r * Math.sin(a));
  }));
}

/** Metal between floor and surface; dry places are left out. `cx`, `hole`: axis and radius of a core that stands in it. */
export function meltBody(k: Kit, nodes: Pt[][], cx: number, hole: number, top: Field, floor: Field): TriangleMesh {
  const [ni, nj] = [nodes.length, nodes[0].length];
  const up: Vec3[] = [];
  const low: Vec3[] = [];
  const thick: number[] = [];
  let last = nodes.flat().map((q) => floor(q.x, q.y)).find(Number.isFinite) ?? 0;
  for (const row of nodes) for (const q of row) {
    // read a little inside the wall, where the cavity is defined
    const r = Math.hypot(q.x - cx, q.y);
    const s = hole > 0 && r < 1.02 * hole ? (1.02 * hole) / Math.max(1e-9, r) : 0.9985;
    const [x, z] = [cx + (q.x - cx) * s, q.y * s];
    const b = floor(x, z);
    const t = top(x, z);
    const ok = Number.isFinite(b) && Number.isFinite(t);
    const d = ok && b - t > 0.06 ? b - t : 0;
    // a place outside the cavity takes the height of the place before it
    const y = ok ? b : last;
    last = y;
    thick.push(d);
    low.push(k.at(q.x, y, q.y));
    up.push(k.at(q.x, y - d, q.y));
  }
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const id = (i: number, j: number) => i * nj + j;
  // smooth normals of the surface
  const N = up.map((): [number, number, number] => [0, 0, 0]);
  const M = up.map((): [number, number, number] => [0, 0, 0]); // of the floor
  const wet = (a: number, b: number, c: number, d: number) => thick[a] + thick[b] + thick[c] + thick[d] > 0;
  const quads: [number, number, number, number][] = [];
  for (let i = 0; i + 1 < ni; i++) for (let j = 0; j + 1 < nj; j++) {
    const q: [number, number, number, number] = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
    if (!wet(...q)) continue;
    quads.push(q);
    for (const [side, sum, sg] of [[up, N, 1], [low, M, -1]] as const) {
      const [a, b, c, d] = q.map((n) => side[n]);
      const [e, f] = [{ x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }, { x: d.x - b.x, y: d.y - b.y, z: d.z - b.z }];
      let m = [e.y * f.z - e.z * f.y, e.z * f.x - e.x * f.z, e.x * f.y - e.y * f.x];
      if (m[1] * sg < 0) m = m.map((v) => -v);
      for (const n of q) { sum[n][0] += m[0]; sum[n][1] += m[1]; sum[n][2] += m[2]; }
    }
  }
  const map = new Map<string, number>();
  const put = (key: string, v: Vec3, n: readonly number[]) => {
    let s = map.get(key);
    if (s === undefined) { s = pos.length / 3; map.set(key, s); pos.push(v.x, v.y, v.z); nrm.push(n[0], n[1], n[2]); }
    return s;
  };
  const unit = (v: readonly number[]) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  // orientation of the rows seen from above
  let turn = 0;
  for (const [a, b, c, d] of quads) turn += (up[c].z - up[a].z) * (up[d].x - up[b].x) - (up[c].x - up[a].x) * (up[d].z - up[b].z);
  const tri = (a: number, b: number, c: number, rev: boolean) => (rev ? idx.push(a, c, b) : idx.push(a, b, c));
  for (const q of quads) {
    const t = q.map((n) => put(`t${n}`, up[n], unit(N[n])));
    const b = q.map((n) => put(`b${n}`, low[n], unit(M[n])));
    tri(t[0], t[1], t[2], turn < 0);
    tri(t[0], t[2], t[3], turn < 0);
    tri(b[0], b[1], b[2], turn >= 0);
    tri(b[0], b[2], b[3], turn >= 0);
  }
  // sides along the border of the plan
  const closed = Math.hypot(nodes[0][0].x - nodes[0][nj - 1].x, nodes[0][0].y - nodes[0][nj - 1].y) + Math.hypot(nodes[ni - 1][0].x - nodes[ni - 1][nj - 1].x, nodes[ni - 1][0].y - nodes[ni - 1][nj - 1].y) < 1e-6;
  const side = (a: number, b: number) => {
    if (!(thick[a] + thick[b] > 0)) return;
    const [A, B, C, D] = [low[a], low[b], up[b], up[a]];
    const n = unit([-(B.z - A.z), 0, B.x - A.x]);
    if (!Number.isFinite(n[0]) || Math.hypot(B.x - A.x, B.z - A.z) < 1e-9) return;
    const s = pos.length / 3;
    for (const v of [A, B, C, D]) { pos.push(v.x, v.y, v.z); nrm.push(n[0], 0, n[2]); }
    idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
  };
  // the direction of travel keeps the metal on the left for turn < 0
  const run = (list: number[]) => { const l = turn >= 0 ? list : [...list].reverse(); for (let i = 0; i + 1 < l.length; i++) side(l[i], l[i + 1]); };
  const J = linspace(0, nj - 1, nj).map(Math.round);
  const I = linspace(0, ni - 1, ni).map(Math.round);
  run(J.map((j) => id(ni - 1, j)));
  run([...J].reverse().map((j) => id(0, j)));
  if (!closed) {
    run([...I].reverse().map((i) => id(i, nj - 1)));
    run(I.map((i) => id(i, 0)));
  }
  const mesh: TriangleMesh = { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
  return mesh;
}

/** The same body lying on its side: heights are measured from the parting plane `x0` towards the left. */
export function sideMelt(k: Kit, nodes: Pt[][], yc: number, hole: number, x0: number, left: Field, right: Field): TriangleMesh {
  // built upright in px (height = distance from the parting plane), then turned: up → −x, along → y
  const m = meltBody({ ...k, at: (x, y, z = 0) => ({ x, y: -y, z }) }, nodes, yc, hole, (y, z) => -left(y, z), (y, z) => right(y, z));
  const [p, n] = [m.positions.slice(), m.normals.slice()];
  for (let i = 0; i < p.length; i += 3) {
    const v = k.at(x0 - m.positions[i + 1], m.positions[i], m.positions[i + 2]);
    [p[i], p[i + 1], p[i + 2]] = [v.x, v.y, v.z];
    [n[i], n[i + 1], n[i + 2]] = [-m.normals[i + 1], -m.normals[i], m.normals[i + 2]];
  }
  const t = flip({ ...m, positions: p });
  return { ...t, normals: n };
}

/** Falling jet: elliptical sections along its path, closed at both ends. */
export function jetBody(k: Kit, jet: PourView['jet']): TriangleMesh {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const m = k.half ? 12 : 20;
  const ang = linspace(k.half ? Math.PI : 0, TAU, m + 1); // z = half · sin(a): behind the section when halved
  const ring = jet.map((q, i) => {
    const [a, b] = [jet[Math.max(0, i - 1)], jet[Math.min(jet.length - 1, i + 1)]];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [(b.y - a.y) / l, -(b.x - a.x) / l];
    return ang.map((w) => {
      const [c, s] = [Math.cos(w), Math.sin(w)];
      const v = k.at(q.x + nx * q.t * c, q.y + ny * q.t * c, q.half * s);
      const n = [(nx * c) / Math.max(0.05, q.t), (-ny * c) / Math.max(0.05, q.t), s / Math.max(0.05, q.half)];
      const ln = Math.hypot(n[0], n[1], n[2]) || 1;
      return { v, n: n.map((e) => e / ln) };
    });
  });
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
  ring.forEach((r) => r.forEach(({ v, n }) => { pos.push(v.x, v.y, v.z); nrm.push(n[0], n[1], n[2]); }));
  const w = m + 1;
  for (let i = 0; i + 1 < ring.length; i++) for (let j = 0; j < m; j++) quad(i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j);
  if (k.half) for (let i = 0; i + 1 < ring.length; i++) {
    // section face
    const s = pos.length / 3;
    for (const v of [ring[i][m].v, ring[i][0].v, ring[i + 1][0].v, ring[i + 1][m].v]) { pos.push(v.x, v.y, v.z); nrm.push(0, 0, 1); }
    quad(s, s + 1, s + 2, s + 3);
  }
  for (const [i, rev] of [[0, true], [ring.length - 1, false]] as const) {
    const s = pos.length / 3;
    for (const { v } of ring[i]) { pos.push(v.x, v.y, v.z); nrm.push(rev ? -1 : 1, 0, 0); }
    for (let j = 1; j < m; j++) idx.push(s, ...(rev ? [s + j + 1, s + j] : [s + j, s + j + 1]));
  }
  const mesh: TriangleMesh = { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
  return meshVolume(mesh) < 0 ? { ...flip(mesh), normals: mesh.normals } : mesh;
}

/** Small drops; cut open only those behind the section are shown. */
export function dropBodies(k: Kit, drops: PourView['drops']): TriangleMesh {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const [na, nb] = [8, 5];
  for (const d of drops) {
    const c = k.at(d.x, d.y, k.half ? -Math.abs(d.z) - d.r : d.z);
    const base = pos.length / 3;
    for (let j = 0; j <= nb; j++) for (let i = 0; i < na; i++) {
      const [th, ph] = [(Math.PI * j) / nb, (TAU * i) / na];
      const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      pos.push(c.x + n[0] * d.r * k.u, c.y + n[1] * d.r * k.u, c.z + n[2] * d.r * k.u);
      nrm.push(n[0], n[1], n[2]);
    }
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
      const [a, b, e, f] = [base + j * na + i, base + j * na + ((i + 1) % na), base + (j + 1) * na + ((i + 1) % na), base + (j + 1) * na + i];
      if (j > 0) idx.push(a, b, e);
      if (j + 1 < nb) idx.push(a, e, f);
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
}
