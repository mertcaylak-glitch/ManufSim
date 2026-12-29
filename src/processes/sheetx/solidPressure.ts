/** Forming by pressure and shock, and the two honeycomb processes in 3D (px of the drawings). */
import { BACK, turned, turnedX } from '../../core/carve3d';

import { facet, kit3d, type Kit } from '../../core/kit3d';
import { DEG, clamp, linspace } from '../../core/numeric';
import { Q, pipe, ringZ, sheetOf, spoke, strip3d, tank, zigzag, type Px } from '../../core/parts3d';
import { V, label, pocketBlock, post, quad, slab, type Body } from '../../core/pieces3d';
import { gearPts } from '../../core/shapes';
import { mergeMeshes, sphereSolid, translateMesh, type SolidOptions, type SolidPart, type SolidRole, type TriangleMesh, type Vec3 } from '../../core/solid3d';
import { P, TAU } from '../../core/tech';
import { HONEY, expTl, honeyFoil } from './frames';
import { corrugationPose, empPose, explosivePose, honeycombPose, ramp, smooth, spfDbPose, superplasticPose, tubeHydroPose } from './poses';
import { around, cup3d, fixed, laid, outward, ringY, sheet } from './tools3d';

/** One half of a split die along x with a round bore of the radius r(x); s = +1 above the parting plane, −1 below it. */
function boredDie(k: Kit, xs: readonly number[], r: (x: number) => number, yc: number, h: number, d: number, s: 1 | -1): TriangleMesh {
  const n = 24;
  const as = linspace(Math.PI, k.half ? Math.PI / 2 : 0, (k.half ? n / 2 : n) + 1);
  const at = (x: number, z: number, y: number) => k.at(x, yc - s * y, z);
  const arc = (x: number) => as.map((a) => ({ z: k.half && a === Math.PI / 2 ? 0 : r(x) * Math.cos(a), y: a === Math.PI || a === 0 ? 0 : r(x) * Math.sin(a) }));
  const z1 = k.half ? 0 : d;
  const outer = (x: number) => { const a = arc(x); return [a[a.length - 1], ...(k.half ? [] : [{ z: d, y: 0 }]), { z: z1, y: h }, { z: -d, y: h }, { z: -d, y: 0 }, a[0]]; };
  const m = outer(xs[0]).length;
  const sides = [sheetOf(xs.map((x) => arc(x).map((q) => at(x, q.z, q.y))), s < 0), ...Array.from({ length: m - 1 }, (_, i) => sheetOf(xs.map((x) => { const o = outer(x); return [at(x, o[i].z, o[i].y), at(x, o[i + 1].z, o[i + 1].y)]; }), s < 0))];
  const cap = (x: number, nx: 1 | -1) => facet({ pts: [...arc(x), ...outer(x).slice(1, -1)].map((q) => P(q.z, q.y)) }, (q) => at(x, q.x, q.y), V(nx, 0, 0));
  return outward(mergeMeshes([...sides, cap(xs[0], -1), cap(xs[xs.length - 1], 1)]));
}

// ───────────────────────────── tube hydroforming ─────────────────────────────

export function tubeHydroBody(p: number, o: SolidOptions): Body {
  const { cy, R0, t, e, xl, xr, rDie, rTube, tn } = tubeHydroPose(p);
  const k = kit3d(1, 360, cy, o.cutaway);
  const w = kit3d(1, 360, cy, false);
  const [Z, FLOOR] = [104, cy + 156];
  // stations close together where the bore opens
  const xs = [84, ...linspace(256, 290, 14), ...linspace(430, 464, 14), 636];
  const ts = linspace(xl, xr, 97);
  // the wall is measured square to the surface, so that the volume of the tube stays on the slopes too
  const ro = (x: number) => rTube(x) + t / 2 - 0.15;
  const inner = (d: number) => ts.map((x) => { const g = (ro(x + 0.5) - ro(x - 0.5)) * (x > xl + 1 && x < xr - 1 ? 1 : 0); const l = Math.hypot(1, g); return P(x + (g / l) * d, ro(x) - d / l); });
  const wall = [...ts.map((x) => P(x, ro(x))), ...inner(tn).reverse()];
  const inside = [P(xl + 14, 0), ...inner(tn + 0.15).filter((q) => q.x >= xl + 14 && q.x <= xr - 14), P(xr - 14, 0)];
  const punch = (s: 1 | -1) => { const X = s < 0 ? xl : xr; return k.turnX(cy, [P(X - s * 14, 0), P(X - s * 14, R0 - t / 2 - 4), P(X, R0 - t / 2 - 0.4), P(X, R0 + t / 2 - 0.3), P(X + s * 112, R0 + t / 2 - 0.3), P(X + s * 112, 0)]); };
  const water = k.turnX(cy, inside, 60);
  return {
    name: 'tube hydroforming',
    parts: [
      { id: 'tube', role: 'work', mesh: k.turnX(cy, wall, 80) },
      { id: 'water', role: 'fluid', edges: false, mesh: o.cutaway ? translateMesh(water, 0, 0, -BACK) : water },
      { id: 'die-upper', role: 'die', mesh: fixed('hydro upper', o.cutaway, () => boredDie(k, xs, rDie, cy, 112, Z, 1)), ...(o.cutaway ? {} : { opacity: 0.34 }) },
      { id: 'die-lower', role: 'die2', mesh: fixed('hydro lower', o.cutaway, () => boredDie(k, xs, rDie, cy, 112, Z, -1)) },
      { id: 'punches', role: 'ram', mesh: mergeMeshes([punch(-1), punch(1)]) },
      { id: 'supply', role: 'insert', mesh: pipe(w, [Q(xl - 98, cy - 62, -30), Q(xl - 98, cy - 40, -12), Q(xl - 98, cy - 20, 0)].map((q) => Q(q.x, q.y, Math.min(q.z, -4))), 5, 14) },
      { id: 'base', role: 'frame', mesh: fixed('hydro base', o.cutaway, () => mergeMeshes([slab(k, 60, cy + 112, 660, cy + 132, -Z - 10, o.cutaway ? 0 : Z + 10), slab(k, -20, cy + 132, 740, FLOOR, -Z - 30, Z + 20)])) },
      { id: 'ram-plate', role: 'frame', mesh: slab(k, 60, cy - 132, 660, cy - 112, -Z - 10, o.cutaway ? 0 : Z + 10), ...(o.cutaway ? {} : { opacity: 0.34 }) },
    ],
    vectors: [
      ...(e > 0 && e < 1 ? [{ from: w.at(xl - 178, cy, 0), to: w.at(xl - 120, cy, 0), kind: 'force' as const }, { from: w.at(xr + 178, cy, 0), to: w.at(xr + 120, cy, 0), kind: 'force' as const }] : []),
      ...(e > 0.02 && o.cutaway ? [310, 360, 410].flatMap((x) => ([1, -1] as const).map((s) => ({ from: w.at(x, cy + s * (rTube(x) - 32), 2), to: w.at(x, cy + s * (rTube(x) - 5), 2), kind: 'velocity' as const }))) : []),
    ],
    labels: [
      label(k.at(180, cy - 84, o.cutaway ? 0 : Z), 'Die'),
      ...(o.cutaway ? [label(k.at(330, cy + 4, 0), 'Water under pressure')] : []),
      label(k.at(xr + 92, cy, o.cutaway ? 0 : R0), 'Sealing punch'),
      label(k.at(230, cy + R0 + 1, o.cutaway ? 0 : 0), 'Tube'),
    ],
    viewDir: V(0.24, 0.34, 0.91),
  };
}

// ───────────────────────────── superplastic forming ─────────────────────────────

/** Sheet of the thickness t about a grid of points; rows along z, columns along x. Closed at its rims. */
function shell(k: Kit, grid: readonly (readonly Px[])[], t: number): TriangleMesh {
  const [nz, nx] = [grid.length, grid[0].length];
  const g = grid.map((r) => r.map((q) => k.at(q.x, q.y, q.z)));
  const nrm = (i: number, j: number): Vec3 => {
    const [a, b, c, d] = [g[i][Math.max(0, j - 1)], g[i][Math.min(nx - 1, j + 1)], g[Math.max(0, i - 1)][j], g[Math.min(nz - 1, i + 1)][j]];
    const [u, v] = [V(b.x - a.x, b.y - a.y, b.z - a.z), V(d.x - c.x, d.y - c.y, d.z - c.z)];
    const n = V(v.y * u.z - v.z * u.y, v.z * u.x - v.x * u.z, v.x * u.y - v.y * u.x);
    const l = Math.hypot(n.x, n.y, n.z) || 1;
    return V(n.x / l, n.y / l, n.z / l);
  };
  const side = (s: number) => g.map((r, i) => r.map((q, j) => { const n = nrm(i, j); const flat = k.half && i === nz - 1; const h = s * (t / 2) * k.u; const l = flat ? Math.hypot(n.x, n.y) || 1 : 1; return V(q.x + (n.x / l) * h, q.y + (n.y / l) * h, flat ? q.z : q.z + n.z * h); }));
  const [a, b] = [side(1), side(-1)];
  return outward(mergeMeshes([sheetOf(a, true), sheetOf(b, false), sheetOf([a[0], b[0]], true), sheetOf([b[nz - 1], a[nz - 1]], true), sheetOf([a.map((r) => r[0]), b.map((r) => r[0])], false), sheetOf([b.map((r) => r[nx - 1]), a.map((r) => r[nx - 1])], false)]));
}

export function superplasticBody(p: number, o: SolidOptions): Body {
  const { y0, xa, xb, D, t0, prof, tNow } = superplasticPose(p);
  const k = kit3d(1, 360, 130, o.cutaway);
  const w = kit3d(1, 360, 130, false);
  const [Zc, Z, FLOOR] = [104, 142, 282];
  const zf = o.cutaway ? 0 : Z;
  const e = clamp(p, 0, 1);
  const m = 2 + Math.max(0, (e - 0.645) / 0.355) * 16;
  // the same bulge across the depth, with more stations where the walls get steep
  const g = (z: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(z) / (Zc - 1)), m)), 1 / m);
  const yOf = (x: number) => { const u = clamp((x - xa) / (xb - xa), 0, 1) * (prof.length - 1); const i = Math.min(prof.length - 2, Math.floor(u)); return prof[i].y + (prof[i + 1].y - prof[i].y) * (u - i) - y0; };
  const steep = (n: number) => linspace(-1, 1, n).map((u) => Math.sin((u * Math.PI) / 2));
  const [xm, hx] = [(xa + xb) / 2, (xb - xa) / 2];
  // the profile runs over the whole opening; its wall stands inside the die by half the thickness of the sheet
  const us = steep(45);
  const inset = 1 - (0.6 + tNow / 2) / hx;
  const zs = (o.cutaway ? steep(33).filter((u) => u <= 1e-9) : steep(33)).map((u) => (Math.abs(u) < 1e-9 ? 0 : u * (Zc - 1)));
  const membrane = shell(k, zs.map((z) => us.map((u) => Q(xm + u * hx * inset, y0 + yOf(xm + u * hx) * g(z), z * (1 - tNow / 2 / Zc)))), tNow);
  const w0 = 0.6 + tNow; // the rim reaches over the top of the wall
  const rim = mergeMeshes([slab(k, 140, y0 - t0 / 2, xa + w0, y0 + t0 / 2, -Z, zf), slab(k, xb - w0, y0 - t0 / 2, 580, y0 + t0 / 2, -Z, zf), slab(k, xa + w0, y0 - t0 / 2, xb - w0, y0 + t0 / 2, -Z, -Zc + w0), ...(o.cutaway ? [] : [slab(k, xa + w0, y0 - t0 / 2, xb - w0, y0 + t0 / 2, Zc - w0, Z)])]);
  const heaters = (y: number, x: number, n: number, r: number) => Array.from({ length: n }, (_, i) => w.rod('z', -Z - 8, zf + 0.6, r, { x: x + i * 47, y }));
  const vents = [300, 420];
  const lid = o.cutaway ? {} : { opacity: 0.34 };
  return {
    name: 'superplastic forming in a heated tool',
    parts: [
      { id: 'sheet', role: 'hot', edges: false, mesh: mergeMeshes([membrane, rim]) },
      { id: 'die', role: 'die', mesh: pocketBlock(k, 140, y0 + t0 / 2, 580, 246, Z, [{ pts: quad(xa, y0 + t0 / 2, xb, y0 + D + t0 / 2), d: Zc, top: [xa, xb] }]) },
      { id: 'lid', role: 'tool', ...lid, mesh: pocketBlock(k, 140, 10, 580, y0 - t0 / 2, Z, [{ pts: quad(172, 34, 548, y0 - t0 / 2), d: Zc + 8, bottom: [172, 548] }]) },
      { id: 'heaters', role: 'melt', edges: false, mesh: mergeMeshes([...heaters(228, 172, 9, 5.5), ...heaters(22, 190, 8, 4.6)]) },
      { id: 'gas-pipe', role: 'insert', mesh: pipe(w, [Q(650, 60, -40), Q(582, 60, -40)], 6, 16) },
      { id: 'vent-pipes', role: 'ram', mesh: mergeMeshes(vents.map((x) => post(w, x, -30, 4, 246, FLOOR - 6))) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([...[150, 520].map((x) => slab(k, x, 246, x + 50, FLOOR, -Z + 6, zf ? zf - 6 : 0)), slab(k, 110, FLOOR, 610, FLOOR + 10, -Z - 20, o.cutaway ? 60 : Z + 20)]) },
    ],
    vectors: o.cutaway && p < 0.995 ? [-90, -30, 30, 90].map((d) => { const y = y0 + yOf(360 + d); return { from: k.at(360 + d, y - 44, 1), to: k.at(360 + d, y - 8, 1), kind: 'velocity' as const }; }) : [],
    labels: [
      label(k.at(640, 56, -40), 'argon'),
      label(k.at(560, 180, zf), 'Die'),
      label(k.at(172 + 47, 228, zf), 'Heaters'),
      label(k.at(vents[0], 262, -28), 'Vent'),
      ...(o.cutaway ? [label(k.at(360 - 60, y0 + yOf(300), 0), 'Sheet')] : []),
    ],
    viewDir: V(0.24, 0.4, 0.88),
  };
}

// ───────────────────────────── SPF / diffusion bonding ─────────────────────────────

export function spfDbBody(p: number): Body {
  const { heat, bond, e, x0, L, n, t, yB, pitch, yBot, yTop, bw, core, tc, H } = spfDbPose(p);
  const k = kit3d(1, 360, 170, false);
  const [Z, FLOOR] = [92, 300];
  const warm = (role: SolidRole): Pick<SolidPart, 'role' | 'tint'> => (heat > 0.001 ? { role, tint: ['hot', heat] } : { role });
  const top = [P(x0 - 30, yB - 2.5 * t), P(x0 - 4, yB - 2.5 * t), P(x0 + 4, yTop), P(x0 + L - 4, yTop), P(x0 + L + 4, yB - 2.5 * t), P(x0 + L + 30, yB - 2.5 * t)];
  const yU = yB - 2.5 * t - 96 - t / 2; // face of the upper die
  const joints = Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + i * pitch, y: i % 2 === 0 ? yB - t : yTop + t / 2 }));
  return {
    name: 'three-sheet panel made by SPF/DB',
    uncut: true,
    parts: [
      { id: 'bottom-sheet', ...warm('work'), mesh: slab(k, x0 - 30, yBot - t / 2, x0 + L + 30, yBot + t / 2, -Z, Z) },
      { id: 'core', ...warm('fresh'), mesh: sheet(k, core, tc, -Z, Z) },
      { id: 'top-sheet', ...warm('work'), mesh: sheet(k, top, t, -Z, Z) },
      ...(bond > 0 ? [{ id: 'bonds', role: 'laser' as const, edges: false, mesh: mergeMeshes(joints.map((q) => slab(k, q.x - bw / 2, q.y - 0.5 - bond, q.x + bw / 2, q.y + 0.5 + bond, Z - 0.2, Z + 0.5))) }] : []),
      { id: 'upper-die', role: 'die', mesh: slab(k, x0 - 46, yU - 40, x0 + L + 46, yU, -Z - 10, Z + 10) },
      { id: 'lower-die', role: 'die2', mesh: slab(k, x0 - 46, yB + t / 2, x0 + L + 46, yB + 44, -Z - 10, Z + 10) },
      { id: 'heaters', role: heat > 0.02 ? 'melt' : 'copper', edges: false, mesh: mergeMeshes([yU - 20, yB + 26].flatMap((y) => Array.from({ length: 10 }, (_, i) => k.rod('z', -Z - 16, Z + 11, 5, { x: x0 + 9 + i * 58, y })))) },
      { id: 'frame', role: 'frame', mesh: mergeMeshes([...[x0 - 40, x0 + L + 24].map((x) => slab(k, x, yU - 66, x + 16, yB + 44, -Z - 36, -Z - 16)), slab(k, x0 - 46, yU - 66, x0 + L + 46, yU - 40, -Z - 36, Z), slab(k, x0 - 70, yB + 44, x0 + L + 70, FLOOR, -Z - 44, Z + 34)]) },
      { id: 'gas-pipes', role: 'insert', mesh: mergeMeshes([-1, 1].map((s) => pipe(k, [Q(s < 0 ? x0 - 84 : x0 + L + 84, yB - 60, 0), Q(s < 0 ? x0 - 74 : x0 + L + 74, yB - 18, 0), Q(s < 0 ? x0 - 30 : x0 + L + 30, yB - 2 * t, 0)], 3.4, 12))) },
    ],
    vectors: bond > 0 && e === 0 ? [180, 360, 540].map((x) => ({ from: k.at(x, yTop - 60, Z), to: k.at(x, yTop - 10, Z), kind: 'force' as const })) : e > 0 && e < 1 ? [0, 2, 4].map((i) => { const x = x0 + (i + 0.5) * pitch; return { from: k.at(x, yB - 30, Z + 3), to: k.at(x, yB - 34 - 0.5 * H - 6, Z + 3), kind: 'velocity' as const }; }) : [],
    labels: [
      label(k.at(x0 + 2 * pitch, yB - t, Z), 'Diffusion bond'),
      label(k.at(x0 + pitch * 4.5, (core[8].y + core[10].y) / 2, Z), 'Core sheet'),
      label(k.at(x0 + pitch * 3.5, yTop - t / 2, Z), 'Face sheet'),
      label(k.at(x0 + 0.5 * pitch, yB - t, Z), 'Stop-off: not bonded'),
    ],
    viewDir: V(0.26, 0.3, 0.92),
  };
}

// ───────────────────────────── explosive and electrohydraulic forming ─────────────────────────────

export const explosiveBody = (spark: boolean) => (p: number, o: SolidOptions): Body => {
  const { yd, xb, t, charge, at, blank, cav, shock, low, bub } = explosivePose(p);
  const k = kit3d(1, 360, 130, o.cutaway);
  const w = kit3d(1, 360, 130, false);
  const [cx, R, D, FLOOR] = [360, 186, 206, 262];
  const right = blank.filter((q, i) => q.x >= cx - 1e-6 && (i % 3 === 0 || q.x > 518)).map((q) => P(q.x - cx, q.y));
  const die = [P(R, yd), P(xb - cx, yd), ...cav.filter((q) => q.x > cx + 0.01).reverse().map((q) => P(q.x - cx, q.y)).sort((a, b) => b.x - a.x), P(0, yd + 56), P(0, 248), P(R, 248)];
  // the wave runs as a sphere through the water, down to the blank
  const yB = (x: number) => { const i = clamp(Math.round(((cx + x - 200) / 320) * (blank.length - 1)), 0, blank.length - 1); return blank[i].y - t / 2 - 2; };
  const wave = (r: number) => { const pts = linspace(-Math.PI / 2, Math.PI / 2, 41).map((a) => P(r * Math.cos(a), charge.y + r * Math.sin(a))).filter((q) => q.y > 16 && q.y < yB(q.x) && q.x < 250); return pts.length > 2 ? cup3d(k, cx, pts, 1.2, 48) : mergeMeshes([]); };
  const on = at.name === 'shock' || at.name === 'form';
  const uF = expTl.u(p, 'form');
  const r = shock + (at.name === 'form' ? 40 * uF : 0);
  const fade = at.name === 'form' ? 1 - uF : 1;
  const waves = on && r > 6 ? [{ id: 'shock', role: 'spark' as const, opacity: Math.max(0.02, 0.6 * fade), edges: false, mesh: mergeMeshes([wave(r), wave(r * 0.9), wave(r * 0.8)]) }].filter((q) => q.mesh.indices.length) : [];
  const c = Q(charge.x, charge.y - low, 0);
  const water = o.cutaway
    ? k.plate([P(cx - D + 7, 14), P(cx + D - 7, 14), P(cx + D - 7, 253), P(cx + R + 0.5, 253), P(cx + R + 0.5, yd - 0.5), P(cx + 162, yd - 0.5), ...blank.filter((q, i) => i % 3 === 0 && Math.abs(q.x - cx) < 159).reverse().map((q) => P(q.x, q.y - t / 2 - 0.5)), P(cx - 162, yd - 0.5), P(cx - R - 0.5, yd - 0.5), P(cx - R - 0.5, 253), P(cx - D + 7, 253)], -D + 7, -BACK)
    : k.box(cx - D + 7, 14, cx + D - 7, 253, D - 7);
  const glass = o.cutaway ? {} : { opacity: 0.16 };
  return {
    name: spark ? 'electrohydraulic forming under water' : 'explosive forming under water',
    parts: [
      { id: 'blank', role: 'work', mesh: cup3d(k, cx, right, t) },
      { id: 'die', role: 'die', mesh: fixed('explosive die', o.cutaway, () => turned(k, cx, [die])) },
      { id: 'hold-down', role: 'tool', mesh: fixed('explosive ring', o.cutaway, () => ringY(k, cx, 106, 166, yd - t - 18, yd - t)) },
      { id: 'bolts', role: 'ram', mesh: fixed('explosive bolts', o.cutaway, () => mergeMeshes(around(k, cx, 150, 8, Math.PI / 8).map((q) => post(k, q.x, q.z, 6, yd - t - 27, yd - t - 18)))) },
      { id: 'vacuum-line', role: 'insert', mesh: fixed('explosive pipe', o.cutaway, () => mergeMeshes([pipe(w, [Q(cx, yd + 57, -4), Q(cx, 226, -4), Q(cx + 20, 232, -4), Q(cx + D + 40, 232, -4)], 3.4, 12)])) },
      { id: 'tank', role: 'frame', ...glass, mesh: fixed('explosive tank', o.cutaway, () => tank(k, cx - D, cx + D, -2, FLOOR, D, 8)) },
      { id: 'water', role: 'fluid', opacity: 0.2, edges: false, mesh: water },
      { id: 'floor', role: 'frame', mesh: slab(k, cx - D - 50, FLOOR, cx + D + 50, FLOOR + 10, -D - 20, o.cutaway ? 60 : D + 20) },
      ...(spark ? [
        { id: 'electrodes', role: 'copper' as const, mesh: mergeMeshes([-1, 1].map((s) => pipe(w, [Q(cx + s * 60, -60 - low, 0), Q(cx + s * 60, 22 - low, 0), Q(cx + s * 7, c.y, 0)], 4, 14))) },
        { id: 'insulators', role: 'ceramic' as const, mesh: mergeMeshes([-1, 1].map((s) => post(w, cx + s * 60, 0, 8, -46 - low, 10 - low))) },
        ...(at.name === 'shock' && expTl.u(p, 'shock') < 0.5 ? [{ id: 'arc', role: 'spark' as const, edges: false, mesh: zigzag(w, Q(cx - 7, c.y, 0), Q(cx + 7, c.y, 0), Math.floor(p * 600), 1.2, 2.4, 5) }] : []),
      ] : at.name === 'set-up' ? [
        { id: 'charge', role: 'brass' as const, mesh: post(w, cx, 0, 9, c.y - 9, c.y + 9) },
        { id: 'fuse', role: 'rubber' as const, mesh: pipe(w, [Q(cx, -60 - low, 0), Q(cx, c.y - 8, 0)], 1.4, 8) },
      ] : []),
      { id: 'beam', role: 'ram', mesh: mergeMeshes([slab(w, cx - 90, -72 - low, cx + 90, -60 - low, -8, 8), slab(w, cx - 9, -72 - low, cx + 9, -60 - low, -D - 26, -8), slab(w, cx - 11, -150, cx + 11, FLOOR, -D - 46, -D - 26)]) },
      ...(bub > 0.5 ? [{ id: 'bubble', role: 'glass' as const, opacity: 0.8, edges: false, mesh: translateMesh(sphereSolid({ r: bub }), w.X(charge.x), w.Y(charge.y), 0) }] : []),
      ...waves,
    ],
    vectors: [],
    labels: [
      ...(spark ? [label(w.at(cx + 60, 16 - low, 6), 'Electrodes')] : at.name === 'set-up' ? [label(w.at(cx + 6, c.y, 6), 'Charge')] : []),
      label(k.at(cx - 176, yd + 60, o.cutaway ? 0 : 60), 'Die'),
      label(k.at(cx + 128, yd - t - 10, o.cutaway ? 0 : 60), 'Hold-down ring'),
      label(w.at(cx + D + 32, 230, 0), 'Vacuum line'),
      ...(o.cutaway ? [label(k.at(cx - D + 40, 40, -BACK), 'Water')] : []),
    ],
    viewDir: V(0.22, 0.36, 0.91),
  };
};

// ───────────────────────────── electromagnetic forming ─────────────────────────────

let field: TriangleMesh | undefined;
export function magneticPulseBody(p: number, o: SolidOptions): Body {
  const { cy, t, xa, xb, rT, xs, fitR, fx, I, V: U } = empPose(p);
  const k = kit3d(1, 380, cy, o.cutaway);
  const w = kit3d(1, 380, cy, false);
  const FLOOR = cy + 158;
  const thin = <T,>(l: readonly T[]) => l.filter((_, i) => i % 2 === 0);
  const tube = [...thin(xs).map((x) => P(x, rT(x) + t / 2)), ...thin(xs).reverse().map((x) => P(x, rT(x) - t / 2))];
  const fitting = [P(fx[0], 0), ...fx.map((x) => P(x, fitR(x) - 0.2)), P(fx[fx.length - 1], 0)];
  const turns = Array.from({ length: 9 }, (_, i) => xa + 8 + ((xb - xa - 16) * i) / 8);
  const wire = (r: number) => turns.map((x) => Array.from({ length: 14 }, (_, i) => P(x + r * Math.cos((i * TAU) / 14), 84 + r * Math.sin((i * TAU) / 14))));
  // field lines round the wall of the coil, drawn on the section
  const loops = () => mergeMeshes([1, -1].flatMap((s) => [0, 1, 2].map((i) => pipe(w, linspace(0, TAU, 37).map((a) => Q(360 + (104 + 15 * i) * Math.cos(a), cy + s * 84 + (21 + 8 * i) * Math.sin(a), 1.2)), 0.9, 5))));
  field ??= loops();
  return {
    name: 'magnetic-pulse joining of a tube',
    parts: [
      { id: 'tube', role: 'copper', tint: ['work', 0.35], mesh: k.turnX(cy, tube, 72) },
      { id: 'fitting', role: 'die', mesh: fixed('emp fitting', o.cutaway, () => k.turnX(cy, fitting, 72)) },
      { id: 'coil', role: 'copper', edges: false, mesh: fixed('emp coil', o.cutaway, () => turnedX(k, cy, wire(7), [], 44)) },
      { id: 'coil-body', role: 'ceramic', mesh: fixed('emp coil body', o.cutaway, () => turnedX(k, cy, [quad(xa - 8, 72, xb + 8, 100)], wire(7), 44)), ...(o.cutaway ? {} : { opacity: 0.4 }) },
      ...(I > 0.02 && o.cutaway ? [{ id: 'field', role: 'uv' as const, opacity: Math.min(1, 0.95 * I), edges: false, mesh: field }] : []),
      { id: 'capacitors', role: 'die2', mesh: slab(k, 40, FLOOR - 96, 120, FLOOR, -118, -48) },
      { id: 'charge-level', role: 'uv', edges: false, mesh: slab(k, 52, FLOOR - 8 - 78 * Math.max(0.01, U), 66, FLOOR - 8, -48, -46.6) },
      { id: 'cables', role: 'rubber', mesh: fixed('emp cables', o.cutaway, () => mergeMeshes([[-100, xa + 4], [-76, xb - 4]].map(([z, x]) => pipe(w, [Q(100, FLOOR - 94, z), Q(100, FLOOR - 118, z), Q(150, FLOOR - 60, z - 20), Q(x - 20, FLOOR - 40, z - 30), Q(x, cy + 40, -104), Q(x, cy + 20, -96)], 4, 12)))) },
      { id: 'stand', role: 'frame', mesh: fixed('emp stand', o.cutaway, () => mergeMeshes([slab(k, xa - 8, cy + 101, xb + 8, FLOOR, -50, o.cutaway ? 0 : 50), slab(k, 122, cy - 30, 150, FLOOR, -42, o.cutaway ? 0 : 42), slab(k, 600, cy + 68, 632, FLOOR, -42, o.cutaway ? 0 : 42), slab(k, 20, FLOOR, 660, FLOOR + 10, -134, 90)])) },
    ],
    vectors: o.cutaway && I > 0.05 ? [320, 400].flatMap((x) => ([1, -1] as const).map((s) => ({ from: w.at(x, cy + s * (rT(x) + 34), 3), to: w.at(x, cy + s * (rT(x) + 5), 3), kind: 'force' as const }))) : [],
    labels: [
      label(k.at(xb - 8, cy - 92, o.cutaway ? 0 : 30), 'Coil'),
      label(k.at(606, cy - 62, o.cutaway ? 0 : 6), 'Tube (good conductor)'),
      label(k.at(190, cy + 20, o.cutaway ? 0 : 40), 'Grooved fitting'),
      label(k.at(58, FLOOR - 80, -48), 'Capacitor bank'),
    ],
    viewDir: V(0.3, 0.34, 0.89),
  };
}

// ───────────────────────────── honeycomb ─────────────────────────────

const [FOIL, GLUE] = [1.2, 0.4];
export function honeycombBody(p: number): Body {
  const { foils, yBase, th } = honeycombPose(p);
  const k = kit3d(1, 360, 140, false);
  const H = 52;
  const last = honeyFoil(foils - 1, th);
  const dx = 320 - (HONEY.x0 + last[last.length - 1].x) / 2;
  const list = Array.from({ length: foils }, (_, i) => honeyFoil(i, th).map((q) => P(q.x + dx, q.y)));
  const yT = Math.min(...list[foils - 1].map((q) => q.y));
  const glue = list.slice(0, -1).flatMap((pts, i) => pts.slice(1).map((b, j) => ({ a: pts[j], b, seg: j === pts.length - 2 ? 0 : j % 5 })).filter((q) => (i % 2 === 0 ? q.seg === 2 : q.seg === 0)));
  const bars = [[yT - 19, yT - 5], [yBase + 5, yBase + 19]];
  // sample of the bonded stack before it is pulled
  const stack = Array.from({ length: 5 }, (_, i) => slab(k, 620, 100 + i * 9, 740, 101.6 + i * 9, 0, H));
  const lines = Array.from({ length: 4 }, (_, i) => [0, 1, 2].map((j) => slab(k, 628 + j * 42 + (i % 2) * 21, 101.6 + i * 9, 644 + j * 42 + (i % 2) * 21, 109 + i * 9, 0.4, H - 0.4)));
  return laid({
    name: 'expansion of a honeycomb core',
    uncut: true,
    parts: [
      { id: 'foils', role: 'work', edges: false, mesh: mergeMeshes(list.filter((_, i) => i % 2 === 0).map((q) => sheet(k, q, FOIL, 0, H))) },
      { id: 'foils-b', role: 'fresh', edges: false, mesh: mergeMeshes(list.filter((_, i) => i % 2 === 1).map((q) => sheet(k, q, FOIL, 0, H))) },
      { id: 'glue', role: 'crack', edges: false, mesh: mergeMeshes(glue.map(({ a: q, b }) => slab(k, q.x, q.y - 0.8 - GLUE / 2, b.x, q.y - 0.8 + GLUE / 2, 0.4, H + 0.4))) },
      { id: 'bars', role: 'tool', mesh: mergeMeshes(bars.map(([y0, y1]) => slab(k, 100, y0, 540, y1, -4, H + 8))) },
      { id: 'sample', role: 'work', edges: false, mesh: mergeMeshes(stack) },
      { id: 'sample-glue', role: 'crack', edges: false, mesh: mergeMeshes(lines.flat()) },
      { id: 'table', role: 'frame', mesh: slab(k, 70, -72, 764, 290, -18, -5) },
    ],
    vectors: [190, 450].flatMap((x) => [{ from: k.at(x, yT - 22, H / 2), to: k.at(x, yT - 56, H / 2), kind: 'force' as const }, { from: k.at(x, yBase + 22, H / 2), to: k.at(x, yBase + 56, H / 2), kind: 'force' as const }]),
    labels: [
      label(k.at(680, 118, H), 'Bonded stack before pulling'),
      label(k.at(300, (yT + yBase) / 2, H), `cell angle ${Math.round(th / DEG)}°`, 'dim'),
      label(k.at(520, bars[1][1], H), 'Pulling bar'),
    ],
    viewDir: V(0.14, 0.78, 0.6),
  });
}

export function corrugationBody(p: number): Body {
  const { n, rp, pitch, h, W, sx, travel, y0, c1, c2, a, profile, foil, table, laying, first } = corrugationPose(p);
  const k = kit3d(1, 370, 170, false);
  const [Z, FLOOR] = [52, 346];
  const coilC = P(40, y0 + 30);
  const rolls = [{ c: c1, s: -1 }, { c: c2, s: 1 }].map(({ c, s }) => gearPts(c, rp - h * 0.62, h * 1.1, n, s * a - (s * Math.PI) / 2 + (s * Math.PI) / n / 2, 0.46));
  // the shear comes down at the moment a sheet is complete
  const near = Math.min(...Array.from({ length: 6 }, (_, i) => Math.abs(travel - first - i * W)));
  const drop = 24 * (1 - smooth(ramp(near, 0, 16)));
  const sheets = laying.map(({ y, slip }) => profile(sx + slip, sx + W + slip, sx + slip, y));
  const glue = laying.flatMap(({ u, y, slip }, i) => (u >= 1 && i > 0 ? Array.from({ length: 8 }, (_, j) => sx + slip + j * pitch).map((xm) => [Math.max(sx + pitch / 2, xm - pitch / 6), Math.min(sx + W, xm + pitch / 6), y + h / 2 + 1.2]).filter(([q, r]) => r > q) : []));
  const legsAt = [sx + 6, sx + W + 14];
  return {
    name: 'honeycomb from corrugated foil',
    uncut: true,
    parts: [
      { id: 'foil', role: 'work', edges: false, mesh: strip3d(k, foil, 1.5, -Z, Z) },
      { id: 'coil', role: 'work', mesh: ringZ(k, coilC, 9, 30, -Z, Z) },
      { id: 'coil-mark', role: 'insert', edges: false, mesh: spoke(k, coilC, 11, 27, -travel / 30 / DEG, 2, Z, Z + 0.7) },
      { id: 'corrugating-rolls', role: 'tool', mesh: mergeMeshes(rolls.map((q) => k.plate(q, -Z - 4, Z + 4))) },
      { id: 'shafts', role: 'ram', mesh: mergeMeshes([c1, c2, coilC].map((c) => k.rod('z', -Z - 40, Z + 12, 9, { x: c.x, y: c.y }))) },
      { id: 'roll-marks', role: 'insert', edges: false, mesh: mergeMeshes([spoke(k, c1, 12, 28, -a / DEG, 3, Z + 4, Z + 4.7), spoke(k, c2, 12, 28, a / DEG, 3, Z + 4, Z + 4.7)]) },
      ...(sheets.length ? [{ id: 'sheets', role: 'work' as const, edges: false, mesh: mergeMeshes(sheets.filter((_, i) => i % 2 === 0).map((q) => strip3d(k, q, 1.5, -Z, Z))) }] : []),
      ...(sheets.length > 1 ? [{ id: 'sheets-b', role: 'fresh' as const, edges: false, mesh: mergeMeshes(sheets.filter((_, i) => i % 2 === 1).map((q) => strip3d(k, q, 1.5, -Z, Z))) }] : []),
      ...(glue.length ? [{ id: 'glue', role: 'crack' as const, edges: false, mesh: mergeMeshes(glue.map(([q, r, y]) => slab(k, q, y - 0.7, r, y + 0.7, -Z + 0.4, Z + 0.4))) }] : []),
      { id: 'shear', role: 'die2', mesh: mergeMeshes([k.plate([P(sx - 5, 64 + drop), P(sx + 5, 64 + drop), P(sx + 5, 78 + drop), P(sx - 1, 88 + drop), P(sx - 5, 78 + drop)], -Z - 4, Z + 4), slab(k, sx - 9, 48 + drop, sx + 9, 64 + drop, -Z - 8, Z + 8)]) },
      { id: 'run-out', role: 'die', mesh: mergeMeshes([slab(k, 236, y0 + h / 2 + 1.4, sx - 8, y0 + h / 2 + 8, -Z - 2, Z + 2), ...[250, sx - 30].flatMap((x) => [slab(k, x, y0 + h / 2 + 8, x + 12, FLOOR, -Z, -Z + 12), slab(k, x, y0 + h / 2 + 8, x + 12, FLOOR, Z - 12, Z)])]) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([slab(k, sx - 14, table, sx + W + 38, table + 10, -Z - 8, Z + 8), ...legsAt.flatMap((x) => [slab(k, x, table + 10, x + 14, FLOOR, -Z, -Z + 14), slab(k, x, table + 10, x + 14, FLOOR, Z - 14, Z)]), slab(k, c1.x - 18, c1.y - 20, c1.x + 18, FLOOR, -Z - 40, -Z - 22), slab(k, coilC.x - 14, coilC.y - 14, coilC.x + 14, FLOOR, -Z - 40, -Z - 22), slab(k, sx - 9, 26, sx + 9, 40, -Z - 24, 20), slab(k, sx - 9, 30, sx + 9, FLOOR, -Z - 40, -Z - 24), slab(k, 0, FLOOR, sx + W + 60, FLOOR + 10, -Z - 60, Z + 30)]) },
    ],
    vectors: [{ from: k.at(74, y0 - 26, 0), to: k.at(118, y0 - 26, 0), kind: 'velocity' }],
    labels: [
      label(k.at(c2.x + 30, c2.y + 24, Z + 4), 'Corrugating rolls in mesh'),
      label(k.at(64, coilC.y, Z), 'Foil'),
      label(k.at(sx + 4, 56 + drop, Z + 8), 'Cut to length'),
      ...(laying.some((q) => q.u >= 1) ? [label(k.at(sx + W - 6, table - 6, Z), 'stacked and bonded at the nodes')] : []),
    ],
    viewDir: V(0.34, 0.42, 0.84),
  };
}
