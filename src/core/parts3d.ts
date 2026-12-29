/**
 * Machine parts and small moving bodies for the 3D scenes, built on `kit3d` (drawn px, y down, depth z in px towards the
 * viewer). Everything is a function of its arguments: no random numbers, no clock.
 */
import type { Pt } from './geometry2d';
import { clamp, lerp, linspace } from './numeric';
import { band, flip, type Kit } from './kit3d';
import { mergeMeshes, meshVolume, revolveProfile, rotateMesh, translateMesh, wireAlong, type Instance, type SolidPart, type SolidRole, type TriangleMesh, type Vec3 } from './solid3d';
import { DEG, P, TAU, hash, mod } from './tech';

/** Point of the sheet with its depth (px). */
export interface Px { x: number; y: number; z: number }
export const Q = (x: number, y: number, z = 0): Px => ({ x, y, z });
export const EMPTY: TriangleMesh = { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
const at = (k: Kit, q: Px): Vec3 => k.at(q.x, q.y, q.z);

// ───────────────────────────── small bodies ─────────────────────────────

/** Octahedron with the half axes (a, b, c), its corners cut unevenly by `rough`; `smooth` gives it round shading. */
function gem(a: number, b: number, c: number, rough: number, smooth: boolean, fine = false): TriangleMesh {
  let tris: Vec3[][] = [];
  const v = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]].map(([x, y, z]) => ({ x, y, z }));
  for (const z of [1, -1]) for (let i = 0; i < 4; i++) {
    const [p, q] = [v[i], v[(i + 1) % 4]];
    tris.push(z > 0 ? [p, q, { x: 0, y: 0, z }] : [q, p, { x: 0, y: 0, z }]);
  }
  if (fine) {
    const mid = (p: Vec3, q: Vec3) => { const m = { x: p.x + q.x, y: p.y + q.y, z: p.z + q.z }; const l = Math.hypot(m.x, m.y, m.z); return { x: m.x / l, y: m.y / l, z: m.z / l }; };
    tris = tris.flatMap(([p, q, r]) => { const [u, w, t] = [mid(p, q), mid(q, r), mid(r, p)]; return [[p, u, t], [u, q, w], [t, w, r], [u, w, t]]; });
  }
  const place = (p: Vec3): Vec3 => {
    const h = 1 - rough * hash(Math.round(p.x * 7 + p.y * 31 + p.z * 101 + 200), 5);
    return { x: p.x * a * h, y: p.y * b * h, z: p.z * c * h };
  };
  const pos: number[] = [];
  const nrm: number[] = [];
  for (const t of tris) {
    const [p, q, r] = t.map(place);
    const n = [(q.y - p.y) * (r.z - p.z) - (q.z - p.z) * (r.y - p.y), (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z), (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)];
    const l = Math.hypot(...n) || 1;
    t.forEach((w, i) => {
      const o = [p, q, r][i];
      pos.push(o.x, o.y, o.z);
      nrm.push(...(smooth ? [w.x, w.y, w.z] : n.map((x) => x / l)));
    });
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(pos.length / 3).map((_, i) => i) };
}
/** Unit bodies for `instances`: ball (r = 1), broken grain (≈ r = 1), streak along x (length 2, thin). */
export const BALL = gem(1, 1, 1, 0, true, true);
export const GRAIN = gem(1, 0.9, 0.85, 0.35, false);
export const STREAK = gem(1, 0.15, 0.15, 0, true);

/** Copies as a part; sizes of the instances are already in the unit of the scene. */
export const many = (id: string, role: SolidRole, mesh: TriangleMesh, instances: readonly Instance[], opacity?: number): SolidPart => ({ id, role, mesh, instances, edges: false, ...(opacity === undefined ? {} : { opacity }) });

/** Sparks, chips or spray: bodies fly from `from` along `dir` and fall. `t` = time in lives of one body, lengths in px. */
export function spray(k: Kit, from: Px, dir: Px, t: number, o: { n?: number; reach?: number; spread?: number; fall?: number; size?: number; width?: number; seed?: number; floor?: number } = {}): Instance[] {
  const { n = 26, reach = 100, spread = 0.35, fall = 40, size = 5, width = 0, seed = 0, floor = Infinity } = o;
  const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const out: Instance[] = [];
  for (let i = 0; i < n; i++) {
    const life = t + hash(i, seed + 1);
    const u = mod(life, 1);
    const g = Math.floor(life) * 17 + i; // every flight of a body has its own direction
    const h = (s: number) => hash(g, seed + s) - 0.5;
    const v = (0.55 + 0.45 * hash(g, seed + 9)) * reach;
    const d = Q(dir.x / l + 2 * spread * h(2), dir.y / l + 2 * spread * h(3), dir.z / l + 2 * spread * h(4));
    const q = Q(from.x + d.x * v * u, from.y + d.y * v * u + fall * u * u, from.z + d.z * v * u + width * h(6));
    if (q.y > floor) continue;
    const s = size * k.u * (1 - 0.65 * u) * Math.min(1, u * 12);
    if (s > 1e-6) out.push({ at: at(k, q), s, dir: { x: d.x * v, y: -(d.y * v + 2 * fall * u), z: d.z * v } });
  }
  return out;
}

const segs = (path: readonly Px[]) => path.slice(1).map((q, i) => Math.hypot(q.x - path[i].x, q.y - path[i].y, q.z - path[i].z));

/** Point and direction after the length s (px) of a path. */
export function onPath(path: readonly Px[], s: number): { p: Px; d: Px } {
  const L = segs(path);
  let i = 0;
  let r = Math.max(0, s);
  while (i < L.length - 1 && r > L[i]) r -= L[i++];
  const [a, b] = [path[i], path[i + 1]];
  const u = clamp(r / (L[i] || 1), 0, 1);
  const l = L[i] || 1;
  return { p: Q(lerp(a.x, b.x, u), lerp(a.y, b.y, u), lerp(a.z, b.z, u)), d: Q((b.x - a.x) / l, (b.y - a.y) / l, (b.z - a.z) / l) };
}
export const pathLength = (path: readonly Px[]) => segs(path).reduce((a, b) => a + b, 0);

/** n bodies carried along a path, `travel` px have passed; `spread` px to the sides, `width` px in depth. */
export function carried(k: Kit, path: readonly Px[], travel: number, n: number, size: number, o: { seed?: number; spread?: number; width?: number; l?: number } = {}): Instance[] {
  const { seed = 0, spread = 0, width = 0, l } = o;
  const L = pathLength(path);
  if (!(L > 1e-6)) return [];
  return Array.from({ length: n }, (_, i) => {
    const s = mod(travel + ((i + 0.6 * hash(i, seed)) * L) / n, L);
    const { p, d } = onPath(path, s);
    const [a, b] = [(hash(i, seed + 7) - 0.5) * 2 * spread, (hash(i, seed + 8) - 0.5) * (width || 2 * spread)];
    const fade = Math.min(1, (6 * s) / L, (6 * (L - s)) / L); // grows in and shrinks out at the ends
    return { at: at(k, Q(p.x - d.y * a, p.y + d.x * a, p.z + b)), s: Math.max(1e-6, size * k.u * fade), ...(l ? { l } : {}), dir: { x: d.x, y: -d.y, z: d.z } };
  });
}

/** Bodies scattered in a box (px), the same ones for every call; `keep` leaves some out. */
export function scattered(k: Kit, a: Px, b: Px, n: number, size: number, seed = 0, keep: (q: Px) => boolean = () => true): Instance[] {
  const out: Instance[] = [];
  for (let i = 0; i < n; i++) {
    const q = Q(lerp(a.x, b.x, hash(i, seed + 1)), lerp(a.y, b.y, hash(i, seed + 2)), lerp(a.z, b.z, hash(i, seed + 3)));
    if (keep(q)) out.push({ at: at(k, q), s: size * k.u * (0.7 + 0.6 * hash(i, seed + 4)), dir: { x: hash(i, seed + 5) - 0.5, y: hash(i, seed + 6) - 0.5, z: hash(i, seed + 7) - 0.5 } });
  }
  return out;
}

// ───────────────────────────── pipes, rods, surfaces ─────────────────────────────

/** Round pipe, wire or jet along points of the sheet (px radius). */
export const pipe = (k: Kit, path: readonly Px[], r: number, sides = 14): TriangleMesh => wireAlong(path.map((q) => at(k, q)), r * k.u, sides);

/** Round body between two points with a radius at either end (nozzle, cone, beam). */
export function cone(k: Kit, a: Px, b: Px, ra: number, rb: number, sides = 28): TriangleMesh {
  const [p, q] = [at(k, a), at(k, b)];
  const d = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z };
  const L = Math.hypot(d.x, d.y, d.z);
  if (!(L > 1e-9)) return EMPTY;
  const m = revolveProfile([{ x: 0, r: 0 }, { x: L, r: 0 }, { x: L, r: rb * k.u }, { x: 0, r: ra * k.u }], { axis: 'x', segments: sides });
  return translateMesh(aim(m, d), p.x, p.y, p.z);
}

/** Turns a body whose axis is +x into the direction d. */
export function aim(m: TriangleMesh, d: Vec3): TriangleMesh {
  const L = Math.hypot(d.x, d.y, d.z) || 1;
  return rotateMesh(rotateMesh(m, 'z', Math.asin(clamp(d.y / L, -1, 1))), 'y', -Math.atan2(d.z, d.x));
}

/** Corner points of a bent hose or wire: straight pieces joined by arcs of radius r (px). */
export function rounded(path: readonly Px[], r: number, n = 6): Px[] {
  const out: Px[] = [path[0]];
  for (let i = 1; i + 1 < path.length; i++) {
    const [a, b, c] = [path[i - 1], path[i], path[i + 1]];
    const la = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) || 1;
    const lc = Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) || 1;
    const t = Math.min(r, la / 2, lc / 2);
    const p = Q(b.x + ((a.x - b.x) * t) / la, b.y + ((a.y - b.y) * t) / la, b.z + ((a.z - b.z) * t) / la);
    const q = Q(b.x + ((c.x - b.x) * t) / lc, b.y + ((c.y - b.y) * t) / lc, b.z + ((c.z - b.z) * t) / lc);
    for (let j = 0; j <= n; j++) {
      const u = j / n;
      const w = [(1 - u) ** 2, 2 * u * (1 - u), u * u];
      out.push(Q(w[0] * p.x + w[1] * b.x + w[2] * q.x, w[0] * p.y + w[1] * b.y + w[2] * q.y, w[0] * p.z + w[1] * b.z + w[2] * q.z));
    }
  }
  out.push(path[path.length - 1]);
  return out;
}

/**
 * Block whose upper side is a height field y(x, z) over the grid xs × zs, flat below at yBot. Neighbouring faces that meet
 * at less than 35° are shaded smoothly, sharper ones keep their edge.
 */
export function field(k: Kit, xs: readonly number[], zs: readonly number[], y: (x: number, z: number) => number, yBot: number | ((x: number, z: number) => number)): TriangleMesh {
  const [nx, nz] = [xs.length, zs.length];
  if (nx < 2 || nz < 2) return EMPTY;
  const bot = typeof yBot === 'number' ? () => yBot : yBot;
  const top = zs.map((z) => xs.map((x) => at(k, Q(x, y(x, z), z))));
  const low = zs.map((z) => xs.map((x) => at(k, Q(x, bot(x, z), z))));
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const normal = (a: Vec3, b: Vec3, c: Vec3, d: Vec3): Vec3 => {
    const [p, q] = [{ x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }, { x: d.x - b.x, y: d.y - b.y, z: d.z - b.z }];
    const n = { x: p.y * q.z - p.z * q.y, y: p.z * q.x - p.x * q.z, z: p.x * q.y - p.y * q.x };
    const l = Math.hypot(n.x, n.y, n.z) || 1;
    return { x: n.x / l, y: n.y / l, z: n.z / l };
  };
  const push = (v: Vec3, n: Vec3) => { pos.push(v.x, v.y, v.z); nrm.push(n.x, n.y, n.z); return pos.length / 3 - 1; };
  const quad = (v: Vec3[], n: Vec3[]) => { const i = v.map((q, j) => push(q, n[j])); idx.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
  const surface = (g: Vec3[][], up: boolean) => {
    const face = (i: number, j: number) => (up ? normal(g[j][i], g[j + 1][i], g[j + 1][i + 1], g[j][i + 1]) : normal(g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]));
    const F = Array.from({ length: nz - 1 }, (_, j) => Array.from({ length: nx - 1 }, (_, i) => face(i, j)));
    const soft = (i: number, j: number, f: Vec3): Vec3 => {
      const s = { x: 0, y: 0, z: 0 };
      for (const [a, b] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]]) {
        const n = F[b]?.[a];
        if (n && n.x * f.x + n.y * f.y + n.z * f.z > 0.82) { s.x += n.x; s.y += n.y; s.z += n.z; }
      }
      const l = Math.hypot(s.x, s.y, s.z) || 1;
      return { x: s.x / l, y: s.y / l, z: s.z / l };
    };
    for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
      const c = up ? [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] : [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      quad(c.map(([a, b]) => g[b][a]), c.map(([a, b]) => soft(a, b, F[j][i])));
    }
  };
  // seen from above, x runs to the right and z towards the viewer: (z, x) is right-handed about +y
  surface(top, true);
  surface(low, false);
  const wall = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3) => quad([a, b, c, d], [n, n, n, n]);
  for (let i = 0; i + 1 < nx; i++) {
    wall(low[nz - 1][i], low[nz - 1][i + 1], top[nz - 1][i + 1], top[nz - 1][i], { x: 0, y: 0, z: 1 });
    wall(low[0][i + 1], low[0][i], top[0][i], top[0][i + 1], { x: 0, y: 0, z: -1 });
  }
  for (let j = 0; j + 1 < nz; j++) {
    wall(low[j + 1][nx - 1], low[j][nx - 1], top[j][nx - 1], top[j + 1][nx - 1], { x: 1, y: 0, z: 0 });
    wall(low[j][0], low[j + 1][0], top[j + 1][0], top[j][0], { x: -1, y: 0, z: 0 });
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
}

/** Disc, ring or shaped roller about an axis parallel to z: meridian as (z, r) in px. */
export const turnZ = (k: Kit, c: Pt, pts: readonly { z: number; r: number }[], o: { cutaway?: boolean; seg?: number } = {}): TriangleMesh =>
  translateMesh(revolveProfile(pts.map((q) => ({ x: q.z * k.u, r: q.r * k.u })), { axis: 'z', cutaway: o.cutaway, segments: o.seg ?? (o.cutaway ? 60 : 80) }), k.X(c.x), k.Y(c.y), 0);
export const ringZ = (k: Kit, c: Pt, ri: number, ro: number, z0: number, z1: number, o: { cutaway?: boolean; seg?: number } = {}) => turnZ(k, c, [{ z: z0, r: ri }, { z: z1, r: ri }, { z: z1, r: ro }, { z: z0, r: ro }], o);

/** Point on a body that turns about z: radius r, angle in degrees as on the sheet (clockwise from +x). */
export const polar = (c: Pt, r: number, deg: number): Pt => P(c.x + r * Math.cos(deg * DEG), c.y + r * Math.sin(deg * DEG));

/** Bar from radius r0 to r1 on the face of a turning body: shows that it turns. */
export function spoke(k: Kit, c: Pt, r0: number, r1: number, deg: number, w: number, z0: number, z1: number): TriangleMesh {
  const n = P(-Math.sin(deg * DEG), Math.cos(deg * DEG));
  const [a, b] = [polar(c, r0, deg), polar(c, r1, deg)];
  const s = w / 2;
  return k.plate([P(a.x + n.x * s, a.y + n.y * s), P(b.x + n.x * s, b.y + n.y * s), P(b.x - n.x * s, b.y - n.y * s), P(a.x - n.x * s, a.y - n.y * s)], z0, z1);
}

/**
 * Bonded abrasive wheel about an axis parallel to z, with flanges, nut and grains on its rim. `z` = middle of the wheel,
 * `w` = its width, `form` = drop of the rim at the distance s from the middle (dressed profile), all px.
 */
export function abrasiveWheel(k: Kit, id: string, c: Pt, r: number, w: number, z: number, deg: number, o: { form?: (s: number) => number; back?: number; grains?: boolean } = {}): SolidPart[] {
  const [a, b] = [z - w / 2, z + w / 2];
  const form = o.form;
  const rim = form ? Array.from({ length: 25 }, (_, i) => { const s = lerp(w / 2, -w / 2, i / 24); return { z: z + s, r: r - form(s) }; }) : [{ z: b, r }, { z: a, r }];
  const [f, t] = [r * 0.42, Math.max(2, w * 0.14)];
  const n = Math.round(clamp(r * 1.6, 60, 150));
  return [
    { id, role: 'wheel', mesh: turnZ(k, c, [{ z: a, r: 0 }, { z: b, r: 0 }, ...rim]) },
    { id: `${id}-flange`, role: 'frame', mesh: mergeMeshes([ringZ(k, c, 0, f, b, b + t), ringZ(k, c, 0, f, a - t, a), ringZ(k, c, 0, r * 0.16, b + t, b + t + 7), ringZ(k, c, 0, r * 0.13, a - (o.back ?? 50), a - t)]) },
    // screws of the flange and a mark on the wheel
    { id: `${id}-screws`, role: 'tool', mesh: mergeMeshes([0, 1, 2, 3].map((i) => ringZ(k, polar(c, f * 0.72, deg + i * 90), 0, Math.max(1.6, r * 0.035), b + t, b + t + 2.2, { seg: 12 }))) },
    { id: `${id}-mark`, role: 'insert', edges: false, mesh: spoke(k, c, r * 0.52, r * 0.86, deg, Math.max(2, r * 0.045), b, b + 0.7) },
    ...(o.grains === false ? [] : [many(`${id}-grains`, 'grit', GRAIN, Array.from({ length: n }, (_, i) => {
      const s = (hash(i, 3) - 0.5) * w * 0.94;
      const q = polar(c, r - (form ? form(s) : 0) - 0.3, deg + (i * 360) / n + 5 * hash(i, 4));
      return { at: k.at(q.x, q.y, z + s), s: k.u * (0.7 + 0.8 * hash(i, 5)) };
    }))]),
  ];
}

/** Sheet-metal guard over a wheel between two angles (degrees on the sheet). */
export function wheelGuard(k: Kit, id: string, c: Pt, r: number, w: number, z: number, from: number, to: number): SolidPart {
  const n = 36;
  const arc = (q: number, a: number, b: number) => Array.from({ length: n + 1 }, (_, i) => polar(c, q, lerp(a, b, i / n)));
  const [a, b] = [z - w / 2 - 9, z + w / 2 + 9];
  return { id, role: 'die2', mesh: mergeMeshes([k.plate([...arc(r + 15, from, to), ...arc(r + 9, to, from)], a, b), k.plate([...arc(r + 9, from, to), ...arc(r * 0.5, to, from)], a - 4, a)]) };
}

/** Nozzle with its jet: a flat one of the width `w` (coolant over a wheel) or a round one. `travel` px of flow. */
export function nozzleJet(k: Kit, id: string, from: Px, to: Px, travel: number, o: { r?: number; end?: number; width?: number; body?: number; role?: SolidRole; opacity?: number; hose?: Px } = {}): SolidPart[] {
  const { r = 4, end = r * 1.4, body = 36, width = 0, role = 'fluid' } = o;
  const L = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
  const d = Q((to.x - from.x) / L, (to.y - from.y) / L, (to.z - from.z) / L);
  const back = (s: number) => Q(from.x - d.x * s, from.y - d.y * s, from.z - d.z * s);
  const zs = width > 0 ? linspace(-width / 2 + r, width / 2 - r, Math.max(2, Math.round(width / (r * 2.2)))) : [0];
  const flat = (a: Px, b: Px, ra: number, rb: number, wa: number, wb: number): TriangleMesh => {
    const n = P(-d.y, d.x);
    const m = Math.hypot(n.x, n.y) || 1;
    // lofted from the sheet outline: a wedge with the depth of the jet
    const pts = [P(a.x + (n.x / m) * ra, a.y + (n.y / m) * ra), P(b.x + (n.x / m) * rb, b.y + (n.y / m) * rb), P(b.x - (n.x / m) * rb, b.y - (n.y / m) * rb), P(a.x - (n.x / m) * ra, a.y - (n.y / m) * ra)];
    return k.plate(pts, from.z - Math.max(wa, wb) / 2, from.z + Math.max(wa, wb) / 2);
  };
  const jet = width > 0 ? flat(from, to, r * 0.8, end, width, width) : cone(k, from, to, r * 0.8, end);
  const nz = width > 0
    ? mergeMeshes([flat(back(body), from, r * 2.4, r * 1.2, width + 6, width + 6), cone(k, back(body + 16), back(body), 5, 5)])
    : mergeMeshes([cone(k, back(body), from, r * 2.4, r * 1.25), cone(k, back(body + 14), back(body), r * 1.7, r * 1.7)]);
  const drops = zs.flatMap((z, i) => carried(k, [Q(from.x, from.y, from.z + z), Q(to.x, to.y, to.z + z)], travel, Math.max(3, Math.round(L / 16)), 3.4, { seed: 3 + i, spread: end * 0.4, width: 1 }));
  return [
    { id: `${id}-nozzle`, role: 'brass', mesh: nz },
    ...(o.hose ? [{ id: `${id}-hose`, role: 'rubber' as const, edges: false, mesh: pipe(k, rounded([back(body + 12), back(body + 46), o.hose], 26), 5) }] : []),
    { id: `${id}-jet`, role, mesh: jet, ...(o.opacity === undefined ? { opacity: 0.55 } : { opacity: o.opacity }) },
    many(`${id}-flow`, 'fiber', STREAK, drops, 0.8),
  ];
}

/** Discharge between two points: a thin zig-zag channel. */
export function zigzag(k: Kit, a: Px, b: Px, seed: number, r: number, amp: number, n = 5): TriangleMesh {
  return wireAlong(Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    const s = i === 0 || i === n ? 0 : amp;
    return k.at(lerp(a.x, b.x, u) + (hash(seed, i) - 0.5) * 2 * s, lerp(a.y, b.y, u) + (hash(seed, i + 20) - 0.5) * 2 * s, lerp(a.z, b.z, u) + (hash(seed, i + 40) - 0.5) * 2 * s);
  }), r * k.u, 6);
}

/** Open tank with its bottom: walls of the thickness t; when halved, the front is open at the section plane. */
export function tank(k: Kit, x0: number, x1: number, yTop: number, yBot: number, d: number, t = 8): TriangleMesh {
  const inner = k.wall(k.box(x0 + t, yTop, x1 - t, yBot - t, d - t), { y: yTop });
  return k.block(x0, yTop, x1, yBot, d, {
    cuts: [[P(x0 + t, yTop - 1), P(x1 - t, yTop - 1), P(x1 - t, yBot - t), P(x0 + t, yBot - t)]],
    shells: [inner],
    open: { top: [[P(x0 + t, -d + t), P(x1 - t, -d + t), P(x1 - t, k.half ? 1 : d - t), P(x0 + t, k.half ? 1 : d - t)]] },
  });
}

/** Coil spring or wound wire about a vertical axis (px). */
export const coil = (k: Kit, x: number, y0: number, y1: number, r: number, turns: number, wire: number, z = 0, phase = 0): TriangleMesh =>
  pipe(k, linspace(0, 1, Math.round(turns * 18) + 1).map((u) => Q(x + r * Math.cos(phase + TAU * turns * u), lerp(y0, y1, u), z + r * Math.sin(phase + TAU * turns * u))), wire, 8);

/** Upright body with the plan outline (x, z) between two heights; when halved, only what lies behind the section plane. */
export function planPrism(k: Kit, pts: readonly { x: number; z: number }[], yTop: number, yBot: number): TriangleMesh {
  let q = pts.map((p) => ({ x: p.x, z: p.z }));
  if (k.half) {
    const out: typeof q = [];
    q.forEach((a, i) => {
      const b = q[(i + 1) % q.length];
      if (a.z <= 0) out.push(a);
      if (a.z < 0 !== b.z < 0 && a.z !== 0 && b.z !== 0) out.push({ x: a.x + ((b.x - a.x) * a.z) / (a.z - b.z), z: 0 });
    });
    q = out;
  }
  const m = k.plate(q.map((p) => P(p.x, p.z)), 0, yBot - yTop);
  const pos = new Float32Array(m.positions.length);
  const nrm = new Float32Array(m.normals.length);
  // the plan lies in (X, Y = −z) with its height along Z: a quarter turn about x sets it upright
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = m.positions[i]; pos[i + 1] = m.positions[i + 2] + k.Y(yBot); pos[i + 2] = -(m.positions[i + 1] - k.Y(0));
    nrm[i] = m.normals[i]; nrm[i + 1] = m.normals[i + 2]; nrm[i + 2] = -m.normals[i + 1];
  }
  return { ...m, positions: pos, normals: nrm };
}
export const circle = (x: number, z: number, r: number, n = 40): { x: number; z: number }[] => Array.from({ length: n }, (_, i) => ({ x: x + r * Math.cos((TAU * i) / n), z: z + r * Math.sin((TAU * i) / n) }));

// ───────────────────────────── screws, hoppers, hoses ─────────────────────────────

/**
 * Conveying screw about the horizontal line yc: a flight of the radius R winds round a root of the radius root(x) (px).
 * Same phase as the 2D `screw`: material is carried towards +x for dir = 1.
 */
export function auger(k: Kit, x0: number, x1: number, yc: number, R: number, turns: number, o: { pitch: number; root: (x: number) => number; dir?: 1 | -1; land?: number }): TriangleMesh {
  const { pitch, root, dir = 1, land = Math.max(2.4, pitch * 0.1) } = o;
  if (!(x1 - x0 > 0.5)) return EMPTY;
  const n = Math.min(320, Math.max(8, Math.ceil(((x1 - x0) / pitch) * 20)));
  const b = Math.min(0.5, (Math.PI * land) / pitch);
  const xs = linspace(x0, x1, n + 1);
  const at = (x: number, q: number, r: number): Vec3 => {
    const a = TAU * ((x - x0) / pitch - dir * turns) - Math.PI / 2 + q;
    return { x: k.X(x), y: k.Y(yc) + r * k.u * Math.sin(a), z: r * k.u * Math.cos(a) };
  };
  // every face is smooth in itself: root, top of the flight and its two flanks
  const face = (row: (x: number) => Vec3[]) => sheetOf(xs.map(row), false);
  const root17 = linspace(b, TAU - b, 17);
  const end = (x: number, flipped: boolean) => sheetOf([[...[-b, 0, b].map((q) => at(x, q, R)), ...root17.map((q) => at(x, q, root(x)))], Array.from({ length: 20 }, () => at(x, 0, 0))], flipped);
  const m = mergeMeshes([
    face((x) => root17.map((q) => at(x, q, root(x)))),
    face((x) => [-b, 0, b].map((q) => at(x, q, R))),
    face((x) => [at(x, b, R), at(x, b, root(x))]),
    face((x) => [at(x, -b, root(x)), at(x, -b, R)]),
    end(x0, true),
    end(x1, false),
  ]);
  return meshVolume(m) < 0 ? flip(m) : m;
}

/** Root radius of a screw that compresses its channel: deep feed zone, transition, shallow metering zone. */
export const screwRoot = (x0: number, x1: number, r0: number, r1: number, dir: 1 | -1 = 1) => (x: number) => {
  const u = dir > 0 ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0);
  return u < 0.45 ? r0 : u > 0.75 ? r1 : r0 + ((r1 - r0) * (u - 0.45)) / 0.3;
};

/** Pellets in the channel of a screw: they lie round the root and move on with the screw. */
export function pellets(k: Kit, x0: number, x1: number, yc: number, R: number, r: number, travel: number, n: number, size: number, seed = 0): Instance[] {
  const L = x1 - x0;
  return Array.from({ length: n }, (_, i) => {
    const s = mod((i + 0.5) * (L / n) * 1.0 + travel, L);
    const a = (k.half ? Math.PI : 0) + hash(i, seed + 1) * (k.half ? Math.PI : TAU);
    const q = Math.sqrt(lerp((r + size) ** 2, (R - size) ** 2, hash(i, seed + 2)));
    return { at: k.at(x0 + s, yc + q * Math.cos(a), q * Math.sin(a)), s: size * k.u * (0.85 + 0.3 * hash(i, seed + 3)) * clamp(Math.min(s, L - s) / 6, 0.05, 1) };
  });
}

/** Feed hopper with sinking pellets, outlet centred at (x, y) (px), as in the 2D drawings. */
export function hopper3d(k: Kit, id: string, x: number, y: number, w: number, h: number, phase: number, o: { role?: SolidRole; size?: number; n?: number } = {}): SolidPart[] {
  const { role = 'work', size = 2.1, n = 170 } = o;
  const m = w * 0.22;
  const yk = y - h * 0.3;
  const grains = Array.from({ length: n }, (_, i) => {
    // equal numbers per volume: most of them lie in the wide upper part
    const u = mod(Math.pow(hash(i, 1), 0.55) * -1 + phase * 0.6, 1);
    const yy = y - h * 0.86 + u * h * 0.86;
    const r = (yy < yk ? m + ((w / 2 - m) * (yk - yy)) / (h * 0.7) : m) - 2 - size;
    const a = (k.half ? Math.PI : 0) + hash(i, 2) * (k.half ? Math.PI : TAU);
    const q = Math.max(0, r) * Math.sqrt(hash(i, 3));
    return { at: k.at(x + q * Math.cos(a), yy, q * Math.sin(a)), s: size * k.u * (0.85 + 0.3 * hash(i, 4)) };
  });
  return [
    { id, role: 'frame', mesh: k.turn(x, [P(w / 2, y - h), P(m, yk), P(m, y), P(m - 2, y), P(m - 2, yk), P(w / 2 - 2.4, y - h)], 48) },
    many(`${id}-pellets`, role, BALL, grains),
  ];
}

/** Heater bands round a barrel between two x; the bands that would stand in [gap] are left out. */
export function heaterBands3d(k: Kit, x0: number, x1: number, yc: number, r: number, n: number, t = 6, gap?: [number, number]): TriangleMesh {
  const step = (x1 - x0) / n;
  return mergeMeshes(Array.from({ length: n }, (_, i) => [x0 + step * (i + 0.12), x0 + step * (i + 0.88)] as const)
    .filter(([a, b]) => !gap || b < gap[0] || a > gap[1])
    .map(([a, b]) => k.turnX(yc, [P(a, r), P(b, r), P(b, r + t), P(a, r + t)], 48)));
}

/** Surface through rows of points; `flipped` turns its normals round. Smooth. */
export function sheetOf(rows: readonly (readonly Vec3[])[], flipped: boolean): TriangleMesh {
  const m = rows[0].length;
  const pos = new Float32Array(rows.length * m * 3);
  const nrm = new Float32Array(pos.length);
  const idx: number[] = [];
  rows.forEach((r, i) => r.forEach((q, j) => pos.set([q.x, q.y, q.z], (i * m + j) * 3)));
  const tri = (a: number, b: number, c: number) => {
    const [i, j, l] = flipped ? [a, c, b] : [a, b, c];
    const p = (q: number) => [pos[3 * q], pos[3 * q + 1], pos[3 * q + 2]];
    const [A, B, C] = [p(i), p(j), p(l)];
    const [u, v] = [[B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (!(Math.hypot(...n) > 1e-18)) return;
    for (const q of [i, j, l]) for (let e = 0; e < 3; e++) nrm[3 * q + e] += n[e];
    idx.push(i, j, l);
  };
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < m; j++) {
    const a = i * m + j;
    tri(a, a + 1, a + m + 1);
    tri(a, a + m + 1, a + m);
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
    for (let e = 0; e < 3; e++) nrm[i + e] /= l;
    if (l === 1 && !nrm[i] && !nrm[i + 1] && !nrm[i + 2]) nrm[i + 1] = 1;
  }
  return { positions: pos, normals: nrm, indices: new Uint32Array(idx) };
}

/**
 * Hose with an oval section about the vertical line cx: stations from top to bottom with half axes a (across) and b (in
 * depth) and the wall t (px). When halved, only the part behind the section plane.
 */
export function ovalTube(k: Kit, cx: number, st: readonly { y: number; a: number; b: number; t: number }[], n = 64): TriangleMesh {
  const ang = k.half ? linspace(Math.PI, TAU, n / 2 + 1) : linspace(0, TAU, n + 1);
  const row = (q: { y: number; a: number; b: number }) => ang.map((g) => k.at(cx + q.a * Math.cos(g), q.y, k.half && (g === Math.PI || g === TAU) ? 0 : q.b * Math.sin(g)));
  const S = [...st].sort((p, q) => p.y - q.y);
  const out = S.map(row);
  const inn = S.map((q) => row({ y: q.y, a: Math.max(0.02, q.a - q.t), b: Math.max(0.02, q.b - q.t) }));
  const last = S.length - 1;
  const parts = [sheetOf(out, false), sheetOf(inn, true), sheetOf([inn[0], out[0]], false), sheetOf([out[last], inn[last]], false)];
  if (k.half) parts.push(sheetOf([inn.map((r) => r[0]), out.map((r) => r[0])], true), sheetOf([inn.map((r) => r[ang.length - 1]), out.map((r) => r[ang.length - 1])], false));
  const m = mergeMeshes(parts);
  return meshVolume(m) < 0 ? flip(m) : m;
}

/** Half axis in depth of an oval with the half axis a and the girth of a circle of radius r. */
export function ovalDepth(a: number, r: number): number {
  let [lo, hi] = [0, (Math.PI / 2) * r * 1.001];
  const girth = (b: number) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (girth(m) < TAU * r) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** Web or plate of the thickness t along a path in the sheet, between two depths. */
export function strip3d(k: Kit, path: readonly Pt[], t: number, z0: number, z1: number): TriangleMesh {
  const nrm = path.map((_, i) => {
    const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return P(-(b.y - a.y) / l, (b.x - a.x) / l);
  });
  const side = (s: number) => path.map((q, i) => P(q.x + nrm[i].x * s, q.y + nrm[i].y * s));
  const m = band(k, side(t / 2), side(-t / 2), z0, z1);
  return meshVolume(m) < 0 ? flip(m) : m;
}

/**
 * Half mould whose cavity is a body of revolution about the vertical parting line x = xp; sg = 1: it lies on the right.
 * `cav` = (r, y) from the top of the block to the lowest point of the cavity, `w` = width of the block, `d` = half depth.
 */
export function splitMould(k: Kit, xp: number, sg: 1 | -1, w: number, y0: number, y1: number, d: number, cav: readonly Pt[], pocket?: { y0: number; y1: number; w: number; d: number }): TriangleMesh {
  const [a0, a1] = sg > 0 ? [-Math.PI / 2, k.half ? 0 : Math.PI / 2] : [k.half ? Math.PI : Math.PI / 2, 1.5 * Math.PI];
  const ang = linspace(a0, a1, k.half ? 17 : 33);
  const snap = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);
  const rows = cav.map((q) => ang.map((g) => k.at(xp + snap(q.x * Math.cos(g)), q.y, snap(q.x * Math.sin(g)))));
  let wall = sheetOf(rows, false);
  // the wall looks at the axis
  const mid = (Math.floor(rows.length / 2) * ang.length + (ang.length >> 1)) * 3;
  if (wall.normals[mid] * sg > 0) wall = flip(wall);
  const [xa, xb] = sg > 0 ? [xp, xp + w] : [xp - w, xp];
  const front = k.half ? 0 : 1;
  const sil = [...cav.map((q) => P(-q.x, q.y)), ...[...cav].reverse().map((q) => P(q.x * front, q.y))];
  const rTop = cav[0].x;
  const lid = [...ang].map((g) => P(xp + snap(rTop * Math.cos(g)), snap(rTop * Math.sin(g))));
  if (k.half) lid.push(P(xp, 0));
  const cuts: Pt[][] = [[...cav.map((q) => P(xp + sg * q.x, q.y)), P(xp - sg, cav[cav.length - 1].y), P(xp - sg, cav[0].y)]];
  const open: Pt[][] = [sil];
  const shells = [wall];
  if (pocket) {
    const [pa, pb] = sg > 0 ? [xp, xp + pocket.w] : [xp - pocket.w, xp];
    cuts.push([P(pa, pocket.y0), P(pb, pocket.y0), P(pb, pocket.y1), P(pa, pocket.y1)]);
    open.push([P(-pocket.d, pocket.y0), P(pocket.d * front, pocket.y0), P(pocket.d * front, pocket.y1), P(-pocket.d, pocket.y1)]);
    shells.push(k.wall(k.box(pa, pocket.y0, pb, pocket.y1, pocket.d), { x: xp }));
  }
  return k.block(xa, y0, xb, y1, d, { cuts, shells, open: { top: [lid], [sg > 0 ? 'left' : 'right']: open } });
}

/**
 * Screw thread on a bar about the horizontal line yc (px): a V groove of the depth h whose middle lies at the angle 360°·t
 * (from the top towards the viewer) at x = x0 − pitch·t, between the turns t0 and t1. `crest` keeps the old surface, `groove` is new.
 */
export function threadGroove(k: Kit, o: { yc: number; R: number; h: number; pitch: number; x0: number; t0: number; t1: number; flat?: number; per?: number }): { crest: TriangleMesh; groove: TriangleMesh } {
  const { yc, R, h, pitch, x0, t0, t1, flat = 1.3, per = 36 } = o;
  if (!(t1 - t0 > 1e-3)) return { crest: EMPTY, groove: EMPTY };
  const ts = linspace(t0, t1, Math.max(3, Math.ceil((t1 - t0) * per) + 1));
  const at = (t: number, dx: number, r: number): Vec3 => k.at(x0 - pitch * t + dx, yc - r * Math.cos(TAU * t), r * Math.sin(TAU * t));
  const face = (a: [number, number], b: [number, number]) => sheetOf(ts.map((t) => [at(t, ...a), at(t, ...b)]), true);
  const e = pitch / 2 - flat;
  const end = (t: number, flipped: boolean) => sheetOf([[at(t, -e, R), at(t, -flat, R - h)], [at(t, e, R), at(t, flat, R - h)]], flipped);
  return {
    crest: mergeMeshes([face([e, R], [pitch / 2, R]), face([-pitch / 2, R], [-e, R])]),
    groove: mergeMeshes([face([-e, R], [-flat, R - h]), face([-flat, R - h], [flat, R - h]), face([flat, R - h], [e, R]), end(t0, true), end(t1, false)]),
  };
}
