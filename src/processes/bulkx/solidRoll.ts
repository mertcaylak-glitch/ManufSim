/** Rolling operations of the gallery in 3D: roll forging, skew rolling of balls, three-high and planetary mill, tube rolling (px of the drawings). */
import type { Pt } from '../../core/geometry2d';
import { markerXs } from '../../core/kinematics';
import { band, flip, kit3d, type Kit } from '../../core/kit3d';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { many, pipe, Q, ringZ, sheetOf, spoke, strip3d, turnZ } from '../../core/parts3d';
import { V, label, rollers, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, meshVolume, rotateMesh, sphereSolid, translateMesh, type SolidOptions, type SolidPart, type TriangleMesh, type Vec3 } from '../../core/solid3d';
import { P, TAU, mod } from '../../core/tech';
import { cy, planetaryFrame, rollForgingFrame, skewRollingFrame, threeHighFrame, tubeRollingFrame } from './frames';
import { flowRings } from './solidPress';

/** Closed outline of a strip (upper edge, then the lower one back) between two depths. */
function strip(k: Kit, pts: readonly Pt[], z0: number, z1: number): TriangleMesh {
  const n = pts.length / 2;
  return band(k, pts.slice(0, n), pts.slice(n).reverse(), z0, z1);
}

export function rollForgingBody(p: number, o: SolidOptions): Body {
  const { xr, C, S, hAt, s, total, tail, L0, Rm, xJ, bar, r0, spinS, rolling, h0 } = rollForgingFrame(p);
  const w = kit3d(1, xr, cy, false);
  const [W, F] = [34, 50]; // half width of the bar, outside of the flanges
  const z1 = (z: number) => (o.cutaway ? 0 : z);
  const segment = (sg: 1 | -1) => {
    const c = P(xr, cy - sg * C);
    const a = linspace(0, S, 45).map((q) => ({ q, a: (Math.PI / 2 - (q - spinS) / Rm) * sg }));
    const arc = (r: (q: number) => number) => a.map((v) => P(c.x + r(v.q) * Math.cos(v.a), c.y + r(v.q) * Math.sin(v.a)));
    const inside = arc(() => r0 - 1);
    const rim = arc(() => C - 1.5);
    return mergeMeshes([band(w, arc((q) => C - hAt(q) / 2), inside, -W - 2, z1(W + 2)), band(w, rim, inside, -F, -W - 2), ...(o.cutaway ? [] : [band(w, rim, inside, W + 2, F)])]);
  };
  const deg = spinS / Rm / DEG;
  const xE = xJ - L0;
  const grip = (sg: 1 | -1) => mergeMeshes([
    slab(w, xE - 8, Math.min(cy + sg * h0 / 2, cy + sg * (h0 / 2 + 8)), xE + 32, Math.max(cy + sg * h0 / 2, cy + sg * (h0 / 2 + 8)), -16, 16),
    pipe(w, [Q(xE - 4, cy + sg * (h0 / 2 + 4)), Q(xE - 44, cy + sg * 7), Q(xE - 120, cy + sg * 17)], 4.5, 12),
  ]);
  const xG = xr + total + tail;
  return {
    name: 'roll forging between die segments',
    parts: [
      { id: 'bar', role: 'hot', edges: false, mesh: strip(w, bar, -W, z1(W)) },
      { id: 'segments', role: 'tool', mesh: mergeMeshes([segment(1), segment(-1)]) },
      { id: 'rolls', role: 'frame', mesh: mergeMeshes([1, -1].map((sg) => ringZ(w, P(xr, cy - sg * C), 0, r0, -F - 22, z1(F + 22), { seg: 72 }))) },
      { id: 'necks', role: 'ram', mesh: mergeMeshes([1, -1].map((sg) => ringZ(w, P(xr, cy - sg * C), 0, 22, -F - 60, o.cutaway ? 2 : F + 50, { seg: 40 }))) },
      { id: 'marks', role: 'insert', edges: false, mesh: mergeMeshes([1, -1].map((sg) => spoke(w, P(xr, cy - sg * C), 24, r0 - 3, sg * (deg + 90) + 180, 4, z1(F + 22), z1(F + 22) + 0.7))) },
      { id: 'gauge', role: 'die', mesh: mergeMeshes([slab(w, xG, cy - 34, xG + 12, cy + 34, -40, 40), w.rod('x', xG + 12, xG + 72, 12, { y: cy })]) },
      { id: 'tongs', role: 'ram', mesh: mergeMeshes([grip(1), grip(-1)]) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([slab(w, xr - 44, cy - C - 44, xr + 44, cy + 190, -F - 52, -F - 34), slab(w, xr - 90, cy + 190, xG + 100, cy + 204, -F - 70, 70), slab(w, xG + 46, cy + 12, xG + 62, cy + 190, -10, 10)]) },
    ],
    vectors: rolling ? [{ from: w.at(xE - 6, cy + 54, 0), to: w.at(xE - 52, cy + 54, 0), kind: 'velocity', label: 'toward the operator' }] : [],
    labels: [
      label(w.at(xG + 6, cy - 24, 30), 'Back gauge (stop)'),
      label(w.at(xr + (o.cutaway ? 10 : 0), cy - C - r0 + 12, z1(F + 22)), 'Roll shaft'),
      label(w.at(xr - (C - 12) * Math.sin(clamp((S - spinS) / Rm, -1.5, 1.5) - 0.12), cy + C - (C - 12) * Math.cos(clamp((S - spinS) / Rm, -1.5, 1.5) - 0.12), z1(F)), 'Grooved die segment'),
      ...(s > 60 ? [label(w.at(xJ + s * 0.62, cy, z1(W)), 'Tapered bar')] : []),
    ],
    viewDir: V(-0.36, 0.36, 0.86),
  };
}

let sphere: TriangleMesh | undefined;
export function skewRollingBody(p: number): Body {
  const { r0, x0, cells, nAt, lenAt, adv, X, xEnd, barPts, ballXs, cellsDrawn } = skewRollingFrame(p);
  const k = kit3d(1, 330, cy, false);
  const D = 71.5; // from the axis of the bar to a roll axis
  // cell number at a place along the bar, and back
  const qs = linspace(0, cells + 3.6, 110);
  const table = qs.map(X);
  const look = (from: readonly number[], to: readonly number[], v: number) => {
    let [a, b] = [0, from.length - 1];
    if (v <= from[0]) return to[0] + (v - from[0]) * ((to[1] - to[0]) / (from[1] - from[0]));
    while (b - a > 1) { const m = (a + b) >> 1; if (from[m] <= v) a = m; else b = m; }
    return lerp(to[a], to[b], (v - from[a]) / (from[b] - from[a]));
  };
  /** Radius of the groove at x when the helix has gone on by t turns: the bar that fits into it. */
  const groove = (x: number, t: number, cell?: number) => {
    const f = mod(t, 1);
    const q = cell ?? Math.round(look(table, qs, x) - 0.5 - f) + 0.5 + f;
    if (q <= 0) return r0;
    const n = nAt(q);
    const xi = Math.abs(x - look(qs, table, q)) / (lenAt(q) / 2);
    return Math.max(r0 * clamp(1 - q / (cells - 1.6), 0.06, 1), xi >= 1 ? 0 : r0 * Math.sqrt(1 - xi ** n));
  };
  const [xa, xz] = [x0 - 10, xEnd + 10];
  const cols = 36;
  const xm = (x0 + xEnd) / 2;
  const tiltAt = (m: TriangleMesh, s: 1 | -1) => translateMesh(rotateMesh(translateMesh(m, -k.X(xm), 0, 0), 'z', s * 4 * DEG), k.X(xm), 0, 0);
  // both rolls turn the same way about +x; the ridge runs round them as a helix with one ball per turn. The rows follow the helix,
  // so that its crest stays sharp
  const as = Array.from({ length: cols + 1 }, (_, j) => (TAU * j) / cols);
  const steps = [0, 0.05, 0.13, 0.28, 0.5, 0.72, 0.87, 0.95, 1];
  const roll = (s: 1 | -1) => {
    const at = (x: number, r: number, a: number) => V(k.X(x), -s * r * Math.sin(a), -s * D + s * r * Math.cos(a));
    const surface = (x: number, a: number, cell?: number) => at(x, D + 0.4 - groove(x, adv - a / TAU, cell), a);
    const rows: Vec3[][] = [];
    for (let c = -2 - Math.ceil(adv); c < cells + 3; c++) for (const u of steps) {
      const f = as.map((a) => mod(adv, 1) - a / TAU);
      const line = f.map((v) => clamp(look(qs, table, c + u + v), xa, xz));
      // a place that is held back at an end of the roll belongs to the rim there
      if (line.some((x) => x > xa) && line.some((x) => x < xz)) rows.push(line.map((x, j) => surface(x, as[j], x > xa && x < xz ? c + 0.5 + f[j] : undefined)));
    }
    const rim = (x: number) => as.map((a) => surface(x, a));
    rows.unshift(rim(xa));
    rows.push(rim(xz));
    const cap = (x: number, back: boolean) => sheetOf([as.map((a) => at(x, 0, a)), rim(x)], back);
    const m = mergeMeshes([sheetOf(rows, false), cap(xa, false), cap(xz, true)]);
    return meshVolume(m) < 0 ? flip(m) : m;
  };
  const each = (f: (s: 1 | -1) => TriangleMesh) => mergeMeshes([1, -1].map((s) => tiltAt(f(s as 1 | -1), s as 1 | -1)));
  const rod = (s: number, a: number, b: number, r: number) => k.rod('x', a, b, r, { y: cy, z: -s * D });
  // finished balls leave along a trough and drop into the box
  const xDrop = X(cells + 1.6);
  const balls = ballXs.map((x) => { const f = Math.max(0, x - xDrop); return { at: k.at(x, cy + Math.min(118, f * f * 0.045), 0) }; });
  const spin = -(adv * TAU * 44.5) / r0;
  const chalk = (a: number) => k.at(0, cy - (r0 + 0.2) * Math.cos(a), (r0 + 0.2) * Math.sin(a));
  const xc = Math.max(22, (cellsDrawn[0]?.xm ?? x0) - (cellsDrawn[0]?.a ?? 0));
  const floor = cy + 150;
  return {
    name: 'skew rolling of steel balls',
    uncut: true,
    parts: [
      { id: 'bar', role: 'hot', edges: false, mesh: k.turnX(cy, [P(20, 0), ...barPts.filter((q, i) => i === 0 || i === barPts.length - 1 || Math.abs(barPts[i - 1].y - q.y) + Math.abs(barPts[i + 1].y - q.y) > 1e-3).map((q) => P(q.x, cy - q.y)), P(barPts[barPts.length - 1].x, 0)], 32) },
      { id: 'mark', role: 'tool', edges: false, mesh: mergeMeshes([0, Math.PI].map((d) => { const q = chalk(d - spin); return pipe(k, [Q(22, cy - q.y, q.z), Q(xc - 2, cy - q.y, q.z)], 0.9, 6); })) },
      ...(balls.length ? [many('balls', 'hot', (sphere ??= sphereSolid({ r: r0 - 0.3 })), balls)] : []),
      { id: 'rolls', role: 'tool', edges: false, mesh: each(roll) },
      { id: 'necks', role: 'ram', mesh: each((s) => mergeMeshes([rod(s, xa - 52, xa, 20), rod(s, xz, xz + 52, 20)])) },
      { id: 'bearings', role: 'frame', mesh: mergeMeshes([1, -1].flatMap((s) => [xa - 42, xz + 14].map((x) => { const lift = Math.tan(4 * DEG) * (x + 14 - xm) * -s; return slab(k, x, cy - 30 + lift, x + 28, floor, -s * D - 32, -s * D + 32); }))) },
      { id: 'guide', role: 'die', mesh: mergeMeshes([slab(k, xa, cy + r0 + 0.8, X(cells + 1.8), cy + r0 + 9, -7, 7), slab(k, 24, cy + r0 + 0.8, xa - 50, cy + r0 + 9, -16, 16), ...[60, 118].map((x) => slab(k, x, cy + r0 + 9, x + 8, floor, -16, 16)), ...[xa + 60, xEnd - 60].map((x) => slab(k, x, cy + r0 + 9, x + 8, floor, -7, 7))]) },
      { id: 'box', role: 'frame', mesh: (() => { const [a, b, y0, y1] = [xDrop + 16, X(cells + 3.6) + 42, cy + 66, floor]; return mergeMeshes([slab(k, a, y0, a + 5, y1, -44, 44), slab(k, b - 5, y0, b, y1, -44, 44), slab(k, a, y0, b, y1, -49, -44), slab(k, a, y0, b, y1, 44, 49)]); })() },
      { id: 'base', role: 'frame', mesh: slab(k, 20, floor, X(cells + 3.6) + 60, floor + 14, -120, 120) },
    ],
    vectors: [{ from: k.at(40, cy - 44, 0), to: k.at(92, cy - 44, 0), kind: 'velocity', label: 'axial feed from the skew angle' }],
    labels: [
      label(k.at(lerp(x0, xEnd, 0.72), cy - 24, D), 'Ridge rises along the helix: necks, then severs'),
      label(k.at(lerp(x0, xEnd, 0.2), cy - 40, -D), 'Rolls turn the same way, axes skewed'),
      ...(ballXs.some((x) => x > xEnd - 10 && x < xDrop + 20) ? [label(k.at(ballXs.filter((x) => x > xEnd - 10 && x < xDrop + 20)[0], cy - 20, 6), 'Ball')] : []),
    ],
    viewDir: V(-0.3, 0.76, 0.58),
  };
}

export function threeHighBody(p: number): Body {
  const { xr, R, h1, h2, yMid, y1, y2, bar, spinPx, aTop, aMid, tableR, tableL } = threeHighFrame(p);
  const k = kit3d(1, xr, yMid, false);
  const [Z, W] = [82, 58];
  const floor = yMid + 2 * R + h2 + R + 26;
  const top = yMid - 2 * R - h1 - R - 26;
  const table = (id: string, xa: number, n: number, y: number): SolidPart[] => [
    ...rollers(k, id, 'die', 68, Array.from({ length: n }, (_, i) => ({ c: P(xa + i * 34, y + 8), r: 7.8, deg: (spinPx / 8 / DEG) * (p < 0.5 ? 1 : -1) * 0.4, neck: 3 })), 6),
    { id: `${id}-frame`, role: 'frame', mesh: mergeMeshes([-1, 1].flatMap((s) => [slab(k, xa - 14, y + 4, xa + n * 34 - 10, y + 24, s > 0 ? 75 : -82, s > 0 ? 82 : -75), ...[xa + 10, xa + (n - 1) * 34 - 18].map((x) => slab(k, x, y + 24, x + 10, floor, s > 0 ? 75 : -82, s > 0 ? 82 : -75))])) },
  ];
  const c = [P(xr, yMid - 2 * R - h1), P(xr, yMid), P(xr, yMid + 2 * R + h2)];
  const pass = p < 0.42 ? 1 : p < 0.56 ? 0 : 2;
  return {
    name: 'three-high rolling mill',
    uncut: true,
    parts: [
      { id: 'bar', role: 'hot', edges: false, mesh: strip(k, bar, -W, W) },
      ...rollers(k, 'rolls', 'tool', Z, [{ c: c[0], r: R, deg: aTop, neck: 20 }, { c: c[1], r: R, deg: aMid, neck: 20 }, { c: c[2], r: R, deg: aTop, neck: 20 }], 40),
      { id: 'stand', role: 'frame', mesh: mergeMeshes([slab(k, xr - 62, top, xr - 26, floor, -118, -96), slab(k, xr + 26, top, xr + 62, floor, -118, -96), slab(k, xr - 62, top - 22, xr + 62, top, -118, -96), ...c.map((q) => slab(k, xr - 26, q.y - 24, xr + 26, q.y + 24, -114, -98))]) },
      ...table('table-l', 60, 8, tableL),
      ...table('table-r', 468, 8, tableR),
      { id: 'floor', role: 'die', mesh: slab(k, 34, floor, 734, floor + 10, -124, 100) },
    ],
    vectors: pass === 1 ? [{ from: k.at(150, y1 - 40, 0), to: k.at(204, y1 - 40, 0), kind: 'velocity', label: 'Pass 1' }] : pass === 2 ? [{ from: k.at(610, y2 - 40, 0), to: k.at(556, y2 - 40, 0), kind: 'velocity', label: 'Pass 2' }] : [{ from: k.at(752, y1 + 10, 0), to: k.at(752, y2, 0), kind: 'velocity' }],
    labels: [
      label(k.at(690, tableR + 14, 82), 'Elevating roller table'),
      label(k.at(xr - 14, yMid - 14, Z), 'Middle roll, used by both passes'),
      label(k.at(xr + 40, top - 10, -96), 'Mill stand'),
    ],
    viewDir: V(0.3, 0.36, 0.88),
  };
}

export function planetaryBody(p: number): Body {
  const { xr, Rb, rw, Re, h0, h1, b, map, feed, xNose, out, n, thB, thC, spin, Rf, aF } = planetaryFrame(p);
  const k = kit3d(1, xr, cy, false);
  const [W, Z] = [46, 60];
  const sides = ([1, -1] as const).map((s) => ({ s, c: P(xr, cy - s * (h1 / 2 + Re)) }));
  const planets = sides.flatMap(({ s, c }) => Array.from({ length: n }, (_, i) => { const a = -s * thC + (i * TAU) / n; return { c: P(c.x + (Rb + rw) * Math.cos(a), c.y + (Rb + rw) * Math.sin(a)), deg: (s * spin) / DEG }; }));
  const lines = markerXs(map, feed, 24, 24, xNose - 4);
  const floor = cy + h1 / 2 + 2 * Re + 26;
  return {
    name: 'planetary rolling mill',
    uncut: true,
    parts: [
      { id: 'slab', role: 'hot', edges: false, mesh: strip(k, out, -W, W) },
      { id: 'lines', role: 'tool', edges: false, mesh: mergeMeshes(lines.map((x) => slab(k, x - 0.7, cy - b.half(x) - 0.4, x + 0.7, cy + b.half(x) + 0.4, -W - 0.4, W + 0.4))) },
      { id: 'planets', role: 'tool', edges: false, mesh: mergeMeshes(planets.map((q) => ringZ(k, q.c, 0, rw - 0.4, -Z, Z, { seg: 22 }))) },
      { id: 'journals', role: 'ram', edges: false, mesh: mergeMeshes(planets.map((q) => ringZ(k, q.c, 0, 5.4, -Z - 9, Z + 9, { seg: 14 }))) },
      { id: 'planet-marks', role: 'insert', edges: false, mesh: mergeMeshes(planets.map((q) => spoke(k, q.c, 0.4, 5, q.deg, 1.8, Z + 9, Z + 9.6))) },
      { id: 'cage', role: 'die', mesh: mergeMeshes(sides.flatMap(({ c }) => [[-Z - 7, -Z - 2], [Z + 2, Z + 7]].map(([a, e]) => ringZ(k, c, Rb + 1.5, Rb + 2 * rw - 1.5, a, e, { seg: 90 })))) },
      ...rollers(k, 'backing', 'frame', Z, sides.map(({ s, c }) => ({ c, r: Rb - 0.3, deg: (-s * thB) / DEG, neck: 20 })), 40),
      ...rollers(k, 'feed', 'ram', Z, [{ c: P(150, cy - h0 / 2 - Rf), r: Rf, deg: aF, neck: 12 }, { c: P(150, cy + h0 / 2 + Rf), r: Rf, deg: -aF, neck: 12 }], 40),
      { id: 'stand', role: 'frame', mesh: mergeMeshes([slab(k, 118, cy - h0 / 2 - 2 * Rf - 10, 182, floor, -112, -92), slab(k, xr - 52, cy - h1 / 2 - 2 * Re - 16, xr + 52, floor, -112, -92), slab(k, 90, floor, 700, floor + 10, -124, 90)]) },
    ],
    vectors: [
      { from: k.at(36, cy, W + 14), to: k.at(56, cy, W + 14), kind: 'velocity', label: 'v₀' },
      { from: k.at(590, cy + 24, 0), to: k.at(680, cy + 24, 0), kind: 'velocity', label: 'v₁' },
    ],
    labels: [
      label(k.at(150 - 10, cy - h0 / 2 - Rf - 12, Z), 'Feed rolls push the slab'),
      label(k.at(xr - (Rb + rw) * 0.8, cy - h1 / 2 - Re - (Rb + rw) * 0.6, Z + 7), 'Planet (work) rolls in a cage'),
      label(k.at(xr + 26, cy - h1 / 2 - Re - 22, Z), 'Driven backing roll'),
    ],
    viewDir: V(0.34, 0.34, 0.88),
  };
}

/** Pass of the tube rolls: the groove stays clear of the tube all the way through the bite. Radius over the depth z. */
let pass: { z: number; r: number }[] | undefined;
function tubePass(): { z: number; r: number }[] {
  const { xr, ro0, ro1, R, b } = tubeRollingFrame(0);
  const Y = R + ro1;
  const L = xr - b.xEntry;
  return linspace(0, 44, 23).map((z) => ({ z, r: Math.min(Y - 1.5, ...linspace(0, L + 20, 60).map((d) => { const h = d > L ? ro0 : b.half(xr - d); return z >= h ? Infinity : Math.hypot(Y - Math.sqrt(h * h - z * z), d); })) }));
}

export function tubeRollingBody(p: number, o: SolidOptions): Body {
  const { xr, ro1, R, b, map, feed, xTail, xNose, up, a, rm } = tubeRollingFrame(p);
  pass ??= tubePass();
  const k = kit3d(1, 420, cy, o.cutaway);
  const w = kit3d(1, 420, cy, false);
  const Z = 60;
  const rim = pass[pass.length - 1].r;
  const back = [{ z: -Z, r: 0 }, { z: -Z, r: rim }, ...[...pass].reverse().map((q) => ({ z: -q.z, r: q.r }))];
  const meridian = o.cutaway ? [...back, { z: 0, r: 0 }] : [...back, ...pass.slice(1), { z: Z, r: rim }, { z: Z, r: 0 }];
  const front = o.cutaway ? 0 : Z;
  const rolls = [{ c: P(xr, cy - ro1 - R), deg: a }, { c: P(xr, cy + ro1 + R), deg: -a }];
  // roller leveller behind the mill: the strip is bent to and fro, less and less
  const ix = 690;
  const amp = (x: number) => 7 * clamp(1 - x / 150, 0, 1) ** 1.1;
  const wave = (x: number) => cy + amp(x) * Math.cos((x * Math.PI) / 26);
  const strip0 = linspace(-22, 186, 80).map((x) => P(ix + x, wave(Math.max(0, x)) + (x < 0 ? -x * 0.12 : 0)));
  const lev = Array.from({ length: 6 }, (_, i) => { const x = i * 26 + 1; const s = i % 2 === 0 ? 1 : -1; return { c: P(ix + x, wave(x) + s * 13.2), r: 10.5, deg: s * p * 900, neck: 4 }; });
  const run = p * 900 * DEG * 10.5;
  const ticks = Array.from({ length: 6 }, (_, i) => -18 + mod(run + i * 34, 204));
  return {
    name: 'tube rolling over a mandrel bar, and roller levelling',
    parts: [
      { id: 'tube', role: 'work', mesh: k.turnX(cy, up.map((q) => P(q.x, cy - q.y)), 84) },
      ...flowRings(k, map, feed, 16, xTail + 2, xNose - 2, b.half),
      { id: 'mandrel', role: 'mandrel', mesh: w.rod('x', 10, 610, rm, { y: cy }) },
      { id: 'rolls', role: 'tool', mesh: mergeMeshes(rolls.map((q) => turnZ(w, q.c, meridian, { seg: 96 }))) },
      { id: 'necks', role: 'ram', mesh: mergeMeshes(rolls.map((q) => ringZ(w, q.c, 0, 24, -Z - 40, front + (o.cutaway ? 1.5 : 24), { seg: 40 }))) },
      { id: 'marks', role: 'insert', edges: false, mesh: mergeMeshes(rolls.flatMap((q) => [0, 180].map((d) => spoke(w, q.c, 27, 66, q.deg + d, 3.4, front, front + 0.7)))) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([...rolls.map((q) => slab(w, xr - 46, q.c.y - 46, xr + 46, q.c.y + 46, -Z - 34, -Z - 14)), slab(w, xr + 46, cy - 190, xr + 74, cy + 216, -Z - 34, -Z - 14), slab(w, xr - 74, cy - 190, xr - 46, cy + 216, -Z - 34, -Z - 14)]) },
      { id: 'strip', role: 'fresh', edges: false, mesh: strip3d(w, strip0, 4.8, -34, 34) },
      { id: 'strip-lines', role: 'tool', edges: false, mesh: mergeMeshes(ticks.map((x) => { const y = wave(Math.max(0, x)) + (x < 0 ? -x * 0.12 : 0); return slab(w, ix + x - 0.7, y - 2.9, ix + x + 0.7, y + 2.9, -34.3, 34.3); })) },
      ...rollers(w, 'leveller', 'tool', 44, lev, 14),
      { id: 'leveller-frame', role: 'frame', mesh: mergeMeshes([slab(w, ix - 14, cy - 44, ix + 146, cy + 44, -60, -52), slab(w, ix + 46, cy + 44, ix + 86, cy + 216, -60, -46), slab(w, xr - 100, cy + 216, ix + 170, cy + 230, -100, 60)]) },
    ],
    vectors: [{ from: w.at(44, cy + 62, 0), to: w.at(84, cy + 62, 0), kind: 'velocity', label: 'v₀' }],
    labels: [
      label(w.at(590, cy, 0), 'Mandrel bar'),
      label(w.at(xr + 34, cy + ro1 + R + 20, front), 'Grooved roll'),
      ...(o.cutaway ? [label(w.at(xr + 8, cy - (ro1 + rm) / 2, 0), 'Wall between roll and mandrel')] : []),
      label(w.at(ix + 79, cy + 13, 44), 'Roller leveller (alternating bending)'),
    ],
    viewDir: V(0.26, 0.32, 0.91),
  };
}
