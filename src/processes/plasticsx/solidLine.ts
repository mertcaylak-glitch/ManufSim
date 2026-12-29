/**
 * 3D scenes of the continuous polymer and composite lines: tube coextrusion, calendering, fibre spinning, SMC and pultrusion.
 * The drawings are side views; here the web, the rolls and the dies get their width.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { kit3d, type Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { EMPTY, Q, STREAK, auger, carried, cone, heaterBands3d, hopper3d, many, pipe, rounded, strip3d, tank, type Px } from '../../core/parts3d';
import { V, bladeX, disc, label, quad, rollers, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, type SolidOptions, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { DEG, P, TAU, hash, mod } from '../../core/tech';
import { calenderFrame, pultrusionFrame, smcFrame, smooth, spinningFrame, tubeFrame } from './frames';
import { cooling, curing } from './solidMould';

// ───────────────────────────── tube extrusion, coextrusion ─────────────────────────────

export function tubeBody(p: number, o: SolidOptions): Body {
  const { cy, t, xL, ro, ri, rl, xF, rT, oR, iR, mR } = tubeFrame(p);
  const k = kit3d(1, 400, cy, o.cutaway);
  const w = kit3d(1, 400, cy, false);
  const end = Math.min(xF, 780);
  const xs = [...linspace(xL, Math.min(xL + 64, end), 16), ...(end > xL + 64 ? linspace(xL + 64, end, 10).slice(1) : [])];
  const layer = (f: (x: number) => number, g: (x: number) => number) => k.turnX(cy, [...xs.map((x) => P(x, g(x))), ...[...xs].reverse().map((x) => P(x, f(x)))], 88);
  const T = (pts: [number, number][]) => k.turnX(cy, pts.map(([x, r]) => P(x, r)), 88);
  const legs = [0, TAU / 3, (2 * TAU) / 3].filter((a) => !o.cutaway || Math.sin(a) < 0.1);
  // ink marks printed on the tube: they travel with it
  const marks = Array.from({ length: 9 }, (_, i) => xF - 26 - i * 56).filter((x) => x > xL + 66 && x < 776);
  const roll = (s: 1 | -1) => ({ c: P(672, cy + s * (rT + 22)), r: 22, deg: s * (t / 22 / DEG) });
  return {
    name: 'tube coextrusion line',
    parts: [
      { id: 'die-body', role: 'die', mesh: T([[40, 26], [64, 26], [110, 42], [170, 42], [212, 36], [212, 96], [40, 96]]) },
      { id: 'die-lip', role: 'die2', mesh: T([[226, 52], [250, 37], [xL, ro], [xL, 96], [226, 96]]) },
      { id: 'die-ring', role: 'tool', mesh: T([[214, 34.6], [240, 30.6], [262, 31.6], [250, 33], [226, 44]]) },
      { id: 'die-clamp', role: 'frame', mesh: mergeMeshes([k.turnX(cy, disc(212, 226, 104, 97), 88), k.turnX(cy, disc(24, 40, 70, 26), 64)]) },
      { id: 'torpedo', role: 'tool', mesh: T([[64, 0], [xL, 0], [xL, ri], [230, 20], [170, 26], [110, 26]]) },
      { id: 'legs', role: 'ram', mesh: mergeMeshes(legs.map((a) => bladeX(w, cy, 132, 148, 25.8, 42, a, 6))) },
      { id: 'melt', role: 'polymelt', edges: false, mesh: T([[24, 0], [64, 0], [110, 26], [170, 26], [230, 20], [xL, 22], [xL, rl], [262, 31.4], [240, 30.3], [170, 42], [110, 42], [64, 26], [24, 26]]) },
      { id: 'melt-outer', role: 'fluid', opacity: 1, tint: ['fiber', 0.25], edges: false, mesh: T([[212, 36.2], [214, 34.9], [226, 44.2], [250, 33.2], [262, 31.7], [xL, rl], [xL, ro], [250, 36.8], [226, 51.8], [226, 96], [212, 96]]) },
      { id: 'air-pipe', role: 'fiber', edges: false, mesh: pipe(w, rounded([Q(140, 34), Q(140, cy), Q(xL + 2, cy)], 8), 2.6) },
      { id: 'tube-inner', role: 'work', edges: false, mesh: layer(iR, mR) },
      { id: 'tube-outer', role: 'fluid', opacity: 1, tint: ['fiber', 0.25], edges: false, mesh: layer(mR, oR) },
      { id: 'marks', role: 'die2', edges: false, mesh: mergeMeshes(marks.map((x) => k.turnX(cy, disc(x - 1.2, x + 1.2, rT + 0.25, rT - 1), 64))) },
      { id: 'sleeve', role: 'brass', mesh: mergeMeshes([0, 1, 2, 3, 4, 5].map((i) => { const [a, b] = [400 + i * 16, 400 + i * 16 + (i === 5 ? 12 : 13)]; return k.turnX(cy, disc(a, b, rT + 12, rT + 0.4), 72); }).concat(k.turnX(cy, disc(400, 492, rT + 10, rT + 4), 72))) },
      { id: 'bath', role: 'glass', opacity: 0.28, mesh: tank(k, 392, 624, 62, 236, 86, 5) },
      { id: 'water', role: 'fluid', opacity: 0.22, edges: false, mesh: k.box(397.5, 78, 618.5, 230.5, 80.5) },
      many('spray', 'fiber', STREAK, [430, 500, 570].flatMap((x, i) => carried(w, [Q(x, 40, -10), Q(x - 3, cy - rT - 14, -8)], t * 1.5, 7, 3.4, { seed: i, spread: 4 })), 0.8),
      { id: 'sprays', role: 'ram', mesh: mergeMeshes([pipe(w, rounded([Q(422, 19, -10), Q(672, 19, -10), Q(672, 19, -70)], 10), 4), ...[430, 500, 570].map((x) => cone(w, Q(x, 22, -10), Q(x, 40, -10), 7, 3))]) },
      ...rollers(w, 'haul-off', 'rubber', 34, [roll(-1), roll(1)], 30),
      { id: 'stands', role: 'frame', mesh: mergeMeshes([k.box(80, cy + 90, 180, 292, 40), k.box(410, 236, 606, 292, 60), slab(w, 640, 10, 704, 292, -76, -62), k.box(20, 292, 730, 306, 96)]) },
    ],
    vectors: [
      { from: w.at(140, 6, 0), to: w.at(140, 32, 0), kind: 'velocity', label: 'air' },
      ...(xF > 700 ? [{ from: w.at(706, cy - 66, 0), to: w.at(746, cy - 66, 0), kind: 'velocity' as const }] : []),
    ],
    labels: [
      ...(o.cutaway ? [label(w.at(140, cy - 34, 3), 'Spider leg'), label(k.at(219, 78, 0), 'Second extruder'), label(k.at(446, cy + rT + 8, 0), 'Vacuum sizing sleeve')] : []),
      label(k.at(600, 222, k.half ? 0 : 80), 'Water bath'),
      label(w.at(672, cy + rT + 40, 34), 'Haul-off'),
    ],
    viewDir: V(-0.22, 0.3, 0.93),
  };
}

// ───────────────────────────── calendering ─────────────────────────────

export function calenderBody(p: number): Body {
  const { R, g1, g2, g3, x2, c1, c2, c3, c4, yOut, v, wrap2, wrap3, wrap4, xW, rW, yW } = calenderFrame(p);
  const k = kit3d(1, 380, 180, false);
  const Z = 72;
  const zs = Z - 8;
  const deg = (s: number, r: number) => s / r / DEG;
  const m = (c1.x + c2.x) / 2;
  const bank = [P(c1.x + 24, 46), P(c1.x + 34, 38), P(m, 35), P(c2.x - 34, 38), P(c2.x - 24, 46), P(c2.x - 32, 58), P(c2.x - R, 74), P(c1.x + R, 74), P(c1.x + 32, 58)];
  const floor = c4.y + R + 40;
  const chill = [370, 440, 510].map((x, i) => ({ c: P(x, i % 2 === 0 ? yOut - g3 / 2 - 24 : yOut + g3 / 2 + 24), r: 24, deg: deg(v, 24) * (i % 2 === 0 ? -1 : 1), neck: 7 }));
  const cool = (x: number) => clamp((x - 330) / 190, 0, 1);
  const piece = (a: number, b: number): SolidPart => ({ id: `sheet-${a}`, ...cooling(cool((a + b) / 2)), edges: false, mesh: slab(k, a, yOut - g3 / 2, b, yOut + g3 / 2, -zs, zs) });
  const stops = [c4.x, 330, 370, 410, 450, 490, 530, xW];
  return {
    name: 'four-roll calender',
    uncut: true,
    parts: [
      ...rollers(k, 'rolls', 'die', Z, [
        { c: c1, r: R, deg: deg(v * (g3 / g1), R), neck: 12 },
        { c: c2, r: R, deg: -deg(v * (g3 / g2), R), neck: 12 },
        { c: c3, r: R, deg: deg(v * 0.97, R), neck: 12 },
        { c: c4, r: R, deg: -deg(v, R), neck: 12 },
      ], 22),
      { id: 'housing', role: 'frame', mesh: mergeMeshes([k.plate([P(c1.x - 40, 26), P(x2 + 44, 26), P(x2 + 44, floor), P(x2 - 60, floor), P(x2 - 60, 150), P(c1.x - 40, 110)], -Z - 34, -Z - 18), slab(k, 310, yOut - 60, 560, floor, -Z - 34, -Z - 18)]) },
      { id: 'bank', role: 'polymelt', edges: false, mesh: k.plate(bank, -zs, zs) },
      { id: 'feed', role: 'polymelt', edges: false, mesh: strip3d(k, [P(m - 96, 2), P(m - 40, 2), ...arcPts(m - 40, 32, 30, -Math.PI / 2, -0.25, 8), P(m - 6, 38)], 8, -zs * 0.7, zs * 0.7) },
      { id: 'web-2', role: 'polymelt', edges: false, mesh: strip3d(k, wrap2, g2, -zs, zs) },
      { id: 'web-3', role: 'polymelt', edges: false, mesh: strip3d(k, wrap3, g3 + 0.8, -zs, zs) },
      { id: 'web-4', role: 'polymelt', edges: false, mesh: strip3d(k, wrap4, g3, -zs, zs) },
      ...stops.slice(1).map((b, i) => piece(stops[i], b)),
      ...rollers(k, 'chill', 'fluid', Z, chill, 22).map((q) => (q.role === 'fluid' ? { ...q, role: 'ram' as const, tint: ['fluid', 0.35] as ['fluid', number] } : q)),
      ...rollers(k, 'wound', 'work', zs, [{ c: P(xW, yW), r: rW, deg: -deg(v, rW), neck: 16 }], 44),
      { id: 'winder', role: 'frame', mesh: mergeMeshes([slab(k, xW - 24, yW - 30, xW + 24, floor, -zs - 46, -zs - 32), k.box(60, floor, xW + 70, floor + 14, Z + 40)]) },
    ],
    vectors: [
      { from: k.at(256, yOut + 14, zs + 10), to: k.at(306, yOut + 14, zs + 10), kind: 'velocity' },
    ],
    labels: [
      label(k.at(m, 40, zs), 'Bank: rolling reservoir of melt'),
      label(k.at(x2, c2.y + R + g2 / 2, zs), 'Nip 2: h₂'),
      label(k.at(x2, c3.y + R + g3 / 2, zs), 'Nip 3 sets the gauge h₃'),
      label(k.at(440, yOut + 46, Z), 'Chill rolls'),
      label(k.at(xW, yW - rW + 3, zs), 'Winder'),
    ],
    viewDir: V(-0.26, 0.26, 0.93),
  };
}

// ───────────────────────────── fibre melt spinning ─────────────────────────────

/** Filaments between spinneret and godet and the two chain pictures: the same at every time, so they are built once. */
function spunThreads() {
  const { cx, yS, yF, yG, n, dia } = spinningFrame(0);
  const w = kit3d(1, 385, 170, false);
  const rows = [-9, 0, 9];
  const ys = linspace(yS, yG, 13);
  const hot: TriangleMesh[] = [];
  const cold: TriangleMesh[] = [];
  for (let i = 0; i < n; i++) for (const z0 of rows) {
    const x0 = cx + (i - (n - 1) / 2) * 10.4;
    const s = (y: number) => smooth(clamp((y - yS) / (yG - yS), 0, 1));
    const at = (y: number) => Q(lerp(x0, cx + (i - (n - 1) / 2) * 1.6, s(y)), y, lerp(z0, z0 * 0.12, s(y)));
    for (let j = 0; j + 1 < ys.length; j++) (ys[j] < yF - 1 ? hot : cold).push(cone(w, at(ys[j]), at(ys[j + 1]), Math.max(0.7, dia(ys[j]) / 2), Math.max(0.7, dia(ys[j + 1]) / 2), 8));
  }
  // chains: coiled as spun, stretched after drawing
  const chain = (i: number, drawn: boolean) => (drawn
    ? Array.from({ length: 9 }, (_, j) => Q(638 + j * 11, 34 + (i % 6) * 11 + (hash(i, j) - 0.5) * 2.6, -16 + ((i / 6) | 0) * 16 + (hash(i, j + 9) - 0.5) * 2.6))
    : Array.from({ length: 9 }, (_, j) => Q(538 + (hash(i) - 0.5) * 44 + (hash(i, j + 5) - 0.5) * 34, 60 + (hash(i, 3) - 0.5) * 36 + (hash(i, j + 20) - 0.5) * 26, (hash(i, 4) - 0.5) * 24 + (hash(i, j + 40) - 0.5) * 22)));
  const chains = (drawn: boolean, m: number) => mergeMeshes(Array.from({ length: m }, (_, i) => pipe(w, rounded(chain(i, drawn), 6, 3), 0.9, 5)));
  return { hot: mergeMeshes(hot), cold: mergeMeshes(cold), coiled: chains(false, 14), drawn: chains(true, 18) };
}
let threads: ReturnType<typeof spunThreads> | undefined;

export function spinningBody(p: number, o: SolidOptions): Body {
  const { t, cx, yS, yF, yG, n, gA, gB, v1, DR, path1, bob, rB } = spinningFrame(p);
  const k = kit3d(1, 385, 170, o.cutaway);
  const w = kit3d(1, 385, 170, false);
  const inner = (pts: readonly Pt[], d: number, proud = 0.4) => k.plate(pts, -d, k.half ? proud : d); // channel shown on the section
  const deg = (s: number, r: number) => s / r / DEG;
  const tz = 24 * Math.sin(v1 * 0.09); // traverse of the bobbin winder
  const yarn2: Px[] = [Q(gB.x + 24 * Math.cos(0.3 - 1.4), gB.y + 24 * Math.sin(0.3 - 1.4), 0), Q(bob.x - 6, bob.y - rB, tz)];
  const { hot, cold, coiled, drawn } = (threads ??= spunThreads());
  return {
    name: 'fibre melt spinning line',
    parts: [
      { id: 'barrel', role: 'die', mesh: mergeMeshes([k.turnX(47, disc(20, 50, 17, 10.4)), k.turnX(47, disc(74, 132, 17, 10.4)), k.turnX(47, disc(50, 74, 17, 10.4))]) },
      { id: 'screw', role: 'tool', edges: false, mesh: auger(k, 12, 124, 47, 10, t * 0.5, { pitch: 18, root: () => 5.5 }) },
      { id: 'screw-melt', role: 'polymelt', edges: false, mesh: k.turnX(47, [P(124, 0), P(150, 0), P(150, 4), P(132, 9.8), P(124, 9.8)]) },
      { id: 'drive', role: 'frame', mesh: k.box(-24, 24, 20, 70, 26) },
      ...hopper3d(k, 'hopper', 62, 31, 44, 28, p * 2),
      { id: 'heaters', role: 'copper', mesh: heaterBands3d(k, 84, 130, 47, 17, 2, 4) },
      { id: 'spin-block', role: 'die2', mesh: k.box(132, 28, 244, yS - 14, 34) },
      { id: 'spin-melt', role: 'polymelt', edges: false, mesh: o.cutaway ? inner([P(128, 44), P(146, 44), P(156, 56), P(224, 56), P(224, 78), P(156, 78), P(156, 62), P(140, 50), P(128, 50)], 20) : EMPTY },
      { id: 'filter', role: 'sand', mesh: o.cutaway ? inner(quad(156, 64, 224, 70), 20, 0.8) : EMPTY },
      { id: 'spinneret', role: 'tool', mesh: k.box(146, yS - 14, 234, yS, 28) },
      { id: 'holes', role: 'polymelt', edges: false, mesh: o.cutaway ? mergeMeshes(Array.from({ length: n }, (_, i) => { const x = cx + (i - (n - 1) / 2) * 10.4; return inner(quad(x - 1.6, yS - 14, x + 1.6, yS), 1.6); })) : EMPTY },
      { id: 'filaments-hot', role: 'polymelt', edges: false, mesh: hot },
      { id: 'filaments', role: 'work', edges: false, mesh: cold },
      { id: 'quench', role: 'frame', mesh: mergeMeshes([slab(w, 36, 100, 52, 190, -34, 34), slab(w, 38, 190, 50, 306, -10, 10)]) },
      { id: 'quench-screen', role: 'fiber', edges: false, mesh: mergeMeshes(Array.from({ length: 8 }, (_, i) => slab(w, 52, 105 + i * 10.5, 53, 111 + i * 10.5, -30, 30))) },
      many('air', 'fluid', STREAK, [-18, 0, 18].flatMap((z) => [0, 1, 2, 3, 4, 5].flatMap((i) => carried(w, [Q(56, 106 + i * 14, z), Q(142, 106 + i * 14, z)], t * 14 + i * 9, 4, 5.5, { seed: i, spread: 1.5 }))), 0.9),
      ...rollers(w, 'godets', 'tool', 20, [{ c: gA, r: 22.5, deg: -deg(v1, 22.5), neck: 6 }, { c: P(340, yG), r: 22.5, deg: -deg(v1, 22.5), neck: 6 }, { c: gB, r: 22.5, deg: deg(v1 * DR, 22.5), neck: 6 }], 26),
      { id: 'yarn', role: 'work', edges: false, mesh: mergeMeshes([pipe(w, path1.map((q) => Q(q.x, q.y, 0)), 1.7, 8), pipe(w, yarn2, 1.1, 8)]) },
      ...rollers(w, 'bobbin', 'work', 32, [{ c: bob, r: rB, deg: deg(v1 * DR, rB), neck: 14 }], 26),
      { id: 'flanges', role: 'die', mesh: mergeMeshes([-1, 1].map((s) => mergeMeshes([w.rod('z', Math.min(s * 32.4, s * 36), Math.max(s * 32.4, s * 36), 15, bob)]))) },
      { id: 'machine', role: 'frame', mesh: mergeMeshes([slab(w, 190, 236, 660, 306, -60, -46), slab(w, 398, 118, 462, 240, -60, -46), slab(w, 0, 306, 690, 318, -64, 64), slab(w, bob.x - 40, 150, bob.x + 40, 240, -72, -58)]) },
      { id: 'chains-coiled', role: 'copper', edges: false, mesh: coiled },
      { id: 'chains-drawn', role: 'copper', edges: false, mesh: drawn },
      { id: 'glass', role: 'glass', opacity: 0.16, mesh: mergeMeshes([slab(w, 498, 22, 590, 98, -26, 26), slab(w, 630, 22, 734, 98, -26, 26)]) },
    ],
    vectors: [
      { from: w.at(596, 60, 0), to: w.at(624, 60, 0), kind: 'velocity' },
    ],
    labels: [
      label(w.at(234, yS - 6, k.half ? 0 : 28), 'Spinneret'),
      label(w.at(48, 150, 34), 'Quench air'),
      label(w.at(cx + 10, yF, 6), 'freeze line', 'dim'),
      label(w.at(gA.x, yG, 20), 'Godets at v₁'),
      label(w.at(gB.x, gB.y - 14, 20), `Draw roll, v₂ = ${DR} v₁`),
      label(w.at(bob.x, bob.y + rB * 0.6, 32), 'Bobbin'),
      label(w.at(544, 98, 26), 'as spun', 'dim'),
      label(w.at(682, 98, 26), 'drawn', 'dim'),
    ],
    viewDir: V(-0.14, 0.22, 0.96),
  };
}

// ───────────────────────────── sheet moulding compound ─────────────────────────────

export function smcBody(p: number): Body {
  const { v, y0, xE, deg, rU, rU2, tS, rW, compX, thick } = smcFrame(p);
  const k = kit3d(1, 370, 170, false);
  const Z = 62;
  const zs = Z - 6;
  const laid = (x0: number, x1: number, y: number, h: number, seed: number, front: boolean) => {
    const m = Math.round((x1 - x0) / 1.6);
    return Array.from({ length: m }, (_, i) => {
      const x = x0 + mod(hash(i, seed) * 900 + v, 900);
      const a = (hash(i, seed + 1) - 0.5) * 2.6;
      const e = clamp(Math.min(x - x0, x1 - x) / 8, 0.02, 1);
      return x > x1 ? undefined : { at: k.at(x, y + hash(i, seed + 2) * h, front ? zs + 0.2 : lerp(-zs + 4, zs - 2, hash(i, seed + 3))), s: 6 * e, dir: V(Math.cos(a), front ? 0.3 * Math.sin(a) : 0.12 * (hash(i, 8) - 0.5), front ? 0 : Math.sin(a)) };
    }).flatMap((q) => (q ? [q] : []));
  };
  const trough = (f: (q: Pt) => Pt): SolidPart['mesh'][] => {
    const wall = [P(-34, -32), P(-34, -1), P(26, -1), P(26, -32), P(20, -32), P(20, -6), P(-28, -6), P(-28, -32)].map(f);
    const full = [P(-34, -32), P(-34, -1), P(26, -1), P(26, -32)].map(f);
    return [k.plate(wall, -zs, zs), k.plate(full, -zs - 5, -zs), k.plate(full, zs, zs + 5)];
  };
  const box1 = (q: Pt) => P(q.x + 128, q.y + y0);
  const [ca, sa] = [Math.cos(-17 * DEG), Math.sin(-17 * DEG)];
  const box2 = (q: Pt) => { const [x, y] = [q.x * 0.72, q.y * 0.8]; return P(584 + x * ca - y * sa, 56 + x * sa + y * ca); };
  const paste = [P(-28, -24), P(20, -24), P(20, -6), P(-28, -6)];
  const falling = Array.from({ length: 110 }, (_, i) => {
    const u = mod(p * 14 + hash(i), 1);
    const a = hash(i, 3) * 3.1 + u * 4;
    const b = hash(i, 4) * 3.1;
    return { at: k.at(317 + (hash(i, 2) - 0.5) * (30 + 60 * u), lerp(94, y0 - 14, u * u * 0.4 + u * 0.6), lerp(-zs + 6, zs - 6, hash(i, 5))), s: 6 * Math.min(1, u * 10 + 0.05), dir: V(Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)) };
  });
  const wT = P(xE + 4, y0 - tS / 2 + rW);
  const sandwich = [438, 460, 480, 500, 520, 540, 560, 580, 600, xE];
  const film = (path: Pt[], t = 1.5) => strip3d(k, path, t, -zs - 3, zs + 3);
  return {
    name: 'SMC line',
    uncut: true,
    parts: [
      ...rollers(k, 'unwinders', 'clear', zs, [{ c: P(58, y0 + 38), r: Math.max(17, rU), deg: -deg(v, rU), neck: 8 }, { c: P(670, 54), r: Math.max(16, rU2), deg: deg(v, rU2), neck: 7 }], 24).map((q) => (q.role === 'clear' ? { ...q, opacity: 0.9, tint: ['ram', 0.3] as ['ram', number] } : q)),
      { id: 'film-low', role: 'clear', opacity: 0.9, edges: false, mesh: film([P(62, y0 + 38 - rU), P(94, y0), P(xE, y0)]) },
      { id: 'film-top', role: 'clear', opacity: 0.55, edges: false, mesh: film([P(662, 54 - rU2 + 1), P(430, 107), ...arcPts(424, 148, 40.5, -Math.PI / 2 + 0.05, (-3 * Math.PI) / 2 + 0.35, 18), P(442, y0 - thick(442) - 1), ...sandwich.slice(1).map((x) => P(x, y0 - thick(x) - 1))]) },
      { id: 'trough', role: 'ram', mesh: mergeMeshes([...trough(box1), ...trough(box2)]) },
      { id: 'paste', role: 'resin', edges: false, mesh: mergeMeshes([k.plate(paste.map(box1), -zs, zs), k.plate(paste.map(box2), -zs, zs), slab(k, 150, y0 - 6, 438, y0 - 0.8, -zs, zs), strip3d(k, [P(566, 64.6), P(424, 104.5), ...arcPts(424, 148, 43, -Math.PI / 2 - 0.05, (-3 * Math.PI) / 2 + 0.4, 18)], 4, -zs, zs)]) },
      ...rollers(k, 'chopper', 'die2', zs, [{ c: P(300, 74), r: 17, deg: deg(v, 17), neck: 4 }], 24),
      ...rollers(k, 'chopper-anvil', 'rubber', zs, [{ c: P(334, 74), r: 17, deg: -deg(v, 17), neck: 4 }], 24),
      { id: 'knives', role: 'insert', edges: false, mesh: mergeMeshes(Array.from({ length: 10 }, (_, i) => { const a = (deg(v, 17) + i * 36) * DEG; const q = (r: number, e: number) => P(300 + r * Math.cos(a + e), 74 + r * Math.sin(a + e)); return k.plate([q(16.8, -0.06), q(18.4, 0), q(16.8, 0.06)], -zs, zs); })) },
      { id: 'roving', role: 'fiber', edges: false, mesh: mergeMeshes(linspace(-zs + 10, zs - 10, 7).map((z) => pipe(k, [Q(226, 24, z), Q(292, 56, z), Q(316, 71, z)], 1.3, 6))) },
      { id: 'roving-spools', role: 'fiber', mesh: mergeMeshes(linspace(-zs + 10, zs - 10, 7).map((z) => k.rod('z', z - 6, z + 6, 13, { x: 220, y: 24 }))) },
      many('chopped', 'fiber', STREAK, falling),
      many('mat', 'fiber', STREAK, laid(284, 438, y0 - 14, 8, 3, false)),
      ...rollers(k, 'turn-roll', 'tool', Z, [{ c: P(424, 148), r: 39, deg: -deg(v, 39), neck: 12 }], 18),
      { id: 'sandwich', role: 'resin', edges: false, mesh: mergeMeshes(sandwich.slice(1).map((b, i) => { const a = sandwich[i]; return k.plate([P(a, y0 - thick(a)), P(b, y0 - thick(b)), P(b, y0 - 0.8), P(a, y0 - 0.8)], -zs, zs); })) },
      many('sandwich-fibres', 'fiber', STREAK, laid(442, xE - 4, y0 - tS + 1, tS - 3, 7, true)),
      ...rollers(k, 'compaction', 'die', Z, compX.flatMap((x) => [{ c: P(x, y0 - thick(x) - 15), r: 13, deg: -deg(v, 13), neck: 3.5 }, { c: P(x, y0 + 14.6), r: 13, deg: deg(v, 13), neck: 3.5 }]), 18),
      ...rollers(k, 'take-up', 'resin', zs, [{ c: wT, r: rW, deg: deg(v, rW), neck: 12 }], 24),
      { id: 'frame', role: 'frame', mesh: mergeMeshes([slab(k, 30, 40, 80, 306, -Z - 32, -Z - 20), slab(k, 200, 10, 360, 100, -Z - 32, -Z - 20), slab(k, 398, 120, 700, 306, -Z - 32, -Z - 20), slab(k, 640, 30, 700, 130, -Z - 32, -Z - 20), slab(k, 120, y0 + 2, 400, y0 + 12, -Z, Z), ...[140, 380].map((x) => slab(k, x - 8, y0 + 12, x + 8, 306, -Z + 6, Z - 6)), slab(k, 20, 306, 710, 318, -Z - 34, Z + 14)]) },
    ],
    vectors: [{ from: k.at(200, y0 + 30, Z + 6), to: k.at(256, y0 + 30, Z + 6), kind: 'velocity' }],
    labels: [
      label(k.at(118, y0 - 26, zs), 'Resin paste, doctor blade'),
      label(k.at(220, 18, zs), 'Glass roving'),
      label(k.at(334, 70, zs), 'Chopper, 25–50 mm strands'),
      label(k.at(518, y0 + 24, Z), 'Compaction rolls'),
      label(k.at(58, y0 + 60, zs), 'Carrier film'),
    ],
    viewDir: V(-0.18, 0.28, 0.94),
  };
}

// ───────────────────────────── pultrusion ─────────────────────────────

export function pultrusionBody(p: number, o: SolidOptions): Body {
  const { y, v, deg, t, x0, x1, rov, yd, cureAt, cyc, sawing, xSaw, xEnd, pullerX, st } = pultrusionFrame(p);
  const k = kit3d(1, 380, 180, o.cutaway);
  const w = kit3d(1, 380, 180, false);
  const Z = 34;
  const zr = (o.cutaway ? [-28, -17, -6] : [-28, -14, 0, 14, 28]);
  const spool = rov.map((i) => P(24 + (i % 2 === 0 ? 0 : 34), y - 8 + i * 25));
  const strands = rov.flatMap((i, n) => zr.map((z) => [Q(spool[n].x, spool[n].y - 11, z * 1.5), Q(92, y + i * 9, z * 1.1), Q(112, y + i * 8, z), Q(150, yd + i * 1.6, z), Q(222, yd + i * 1.6, z), Q(272, y + i * 4, z), Q(300, y + i * 2.8, z), Q(x0, y + i * 2.4, z)]));
  const xProfile = Math.min(780, xEnd);
  const seg = [...linspace(x0, x1, 11), xProfile];
  const side = k.half ? [[-Z - 24, -Z]] : [[-Z - 24, -Z], [Z, Z + 24]];
  const die = (s: 1 | -1) => mergeMeshes([k.prism([P(x0 - 10, y + s * 14), P(x0 + 8, y + s * t), P(x1, y + s * t), P(x1, y + s * 44), P(x0 - 10, y + s * 44)], Z + 24)]);
  const pull = (base: number, ph: number) => {
    const grip = mod(v / st / 2 + ph, 1) < 0.5;
    return { x: pullerX(base, ph), g: grip ? 0 : 5, grip };
  };
  const pullers = [pull(504, 0), pull(588, 0.5)];
  // the disc runs across the profile while it moves along with it
  const u = clamp((cyc - 96) / 54, 0, 1);
  const zSaw = sawing ? lerp(-78, 78, smooth(u)) : lerp(78, -78, smooth(clamp(cyc / 60, 0, 1)));
  const ySaw = y - 28 - (sawing ? 0 : 26 * Math.sin(Math.PI * clamp(cyc / 60, 0, 1)));
  const spin = p * 9000 * DEG;
  // the cut length drops into the tray
  const fall = !sawing && v > 100 ? clamp(cyc / 46, 0, 1) : -1;
  const tray = 268;
  const piece = (dy: number, dz: number) => slab(k, xEnd - cyc + 7, y - t + dy, xEnd - cyc + 61, y + t + dy, -Z, k.half ? 0 : Z + dz);
  const rest = v > 150 || fall >= 1;
  return {
    name: 'pultrusion line',
    parts: [
      { id: 'creel', role: 'fiber', mesh: mergeMeshes(spool.flatMap((c) => zr.map((z) => w.rod('z', z * 1.5 - 7, z * 1.5 + 7, 11, c)))) },
      { id: 'creel-rods', role: 'ram', mesh: mergeMeshes(spool.map((c) => w.rod('z', -60, o.cutaway ? 6 : 56, 3, c))) },
      { id: 'creel-marks', role: 'insert', edges: false, mesh: mergeMeshes(spool.map((c) => { const a = deg(v, 11) * DEG; const z = zr[zr.length - 1] * 1.5 + 7; return w.plate([P(c.x + 4 * Math.cos(a - 0.4), c.y + 4 * Math.sin(a - 0.4)), P(c.x + 10 * Math.cos(a - 0.12), c.y + 10 * Math.sin(a - 0.12)), P(c.x + 10 * Math.cos(a + 0.12), c.y + 10 * Math.sin(a + 0.12)), P(c.x + 4 * Math.cos(a + 0.4), c.y + 4 * Math.sin(a + 0.4))], z, z + 0.7); })) },
      { id: 'creel-frame', role: 'frame', mesh: slab(w, 4, 54, 78, 306, -64, -54) },
      { id: 'guide', role: 'die2', mesh: mergeMeshes([...linspace(-3.5, 3.5, 8).map((i) => w.rod('z', -44, k.half ? 0 : 44, 1.6, { x: 92, y: y + i * 9 })), ...(k.half ? [-46] : [-46, 46]).map((z) => slab(w, 88, y - 40, 96, 306, z - 3, z + 3))]) },
      { id: 'rovings', role: 'fiber', edges: false, mesh: mergeMeshes(strands.map((q) => pipe(w, q, 1.15, 6))) },
      { id: 'bath', role: 'ram', mesh: tank(k, 118, 262, 168, 222, 50, 5) },
      { id: 'resin', role: 'resin', opacity: 0.72, edges: false, mesh: k.box(123.5, 179, 256.5, 216.8, 44.6) },
      { id: 'dip-bars', role: 'tool', mesh: mergeMeshes([150, 222].map((x) => w.rod('z', -44, k.half ? 0 : 44, 9, { x, y: yd - 15 }))) },
      { id: 'preformer', role: 'die2', mesh: mergeMeshes([[P(268, y - 30), P(282, y - 30), P(300, y - 11), P(300, y - 8), P(268, y - 14)], [P(268, y + 30), P(282, y + 30), P(300, y + 11), P(300, y + 8), P(268, y + 14)]].map((q) => k.prism(q, Z + 14)).concat(side.map(([a, b]) => slab(k, 268, y - 14, 300, y + 14, a < 0 ? -Z - 14 : b - 24, a < 0 ? -Z : b - 10)))) },
      { id: 'die-upper', role: 'die', mesh: die(-1) },
      { id: 'die-lower', role: 'die2', mesh: mergeMeshes([die(1), ...side.map(([a, b]) => slab(k, x0 - 10, y - 14, x1, y + 14, a, b))]) },
      { id: 'heaters', role: 'copper', mesh: mergeMeshes([0, 1, 2].flatMap((i) => [k.box(x0 + 8 + i * 50, y - 54, x0 + 46 + i * 50, y - 44, Z + 14), k.box(x0 + 8 + i * 50, y + 44, x0 + 46 + i * 50, y + 54, Z + 14)])) },
      ...seg.slice(1).map((b, i): SolidPart => { const a = seg[i]; const c = i < 10 ? cureAt((a + b) / 2) : 1; return { id: `profile-${i}`, ...(c > 0.995 ? { role: 'work' } : { ...curing(0), tint: ['work', c] as ['work', number] }), edges: false, mesh: slab(k, a, y - t + 0.05, b, y + t - 0.05, -Z + 0.2, k.half ? -0.3 : Z - 0.2) }; }),
      { id: 'marks', role: 'die2', edges: false, mesh: mergeMeshes(Array.from({ length: 12 }, (_, i) => x1 + 6 + mod(v + i * 26, 312)).filter((x) => x < xProfile - 3).map((x) => slab(k, x, y - t - 0.3, x + 1.6, y - t + 0.4, -Z + 1, k.half ? 0 : Z - 1))) },
      { id: 'pads', role: 'rubber', mesh: mergeMeshes(pullers.flatMap((q) => [slab(w, q.x, y - t - 20 - q.g, q.x + 34, y - t - q.g, -Z, k.half ? 0 : Z), slab(w, q.x, y + t + q.g, q.x + 34, y + t + 20 + q.g, -Z, k.half ? 0 : Z)])) },
      { id: 'clamps', role: 'ram', mesh: mergeMeshes(pullers.flatMap((q) => [slab(w, q.x - 3, y - t - 34 - q.g, q.x + 37, y - t - 20 - q.g, -Z - 14, k.half ? 0 : Z + 6), slab(w, q.x - 3, y + t + 20 + q.g, q.x + 37, y + t + 34 + q.g, -Z - 14, k.half ? 0 : Z + 6), slab(w, q.x + 6, y - t - 34 - q.g, q.x + 28, y + t + 34 + q.g, -Z - 14, -Z - 6)])) },
      { id: 'rail', role: 'frame', mesh: mergeMeshes([slab(w, 494, y + 74, 780, y + 84, -Z - 20, k.half ? 0 : Z + 10), slab(w, 510, y + 84, 530, 306, -Z - 10, -Z + 10), slab(w, 660, y + 84, 680, 306, -Z - 10, -Z + 10), k.box(360, y + 54, 380, 306, Z), k.box(440, y + 54, 460, 306, Z), k.box(130, 222, 250, 306, 40)]) },
      { id: 'saw', role: 'tool', mesh: mergeMeshes([bladeDisc(w, xSaw, ySaw, zSaw, 38, 1.4), bladeDisc(w, xSaw, ySaw, zSaw, 12, 4)]) },
      { id: 'saw-teeth', role: 'insert', edges: false, mesh: mergeMeshes(Array.from({ length: 18 }, (_, i) => { const a = spin + (i * TAU) / 18; const q = (r: number, e: number, x: number) => Q(xSaw + x, ySaw + r * Math.sin(a + e), zSaw + r * Math.cos(a + e)); return cone(w, q(36.5, 0, 0), q(42, 0.03, 0), 3, 0.6, 6); })) },
      { id: 'saw-motor', role: 'frame', mesh: mergeMeshes([w.rod('x', xSaw + 4, xSaw + 40, 14, { y: ySaw, z: zSaw }), slab(w, xSaw + 10, ySaw - 40, xSaw + 34, ySaw - 12, zSaw - 10, zSaw + 10)]) },
      ...(sawing ? [many('dust', 'grit', STREAK, carried(w, [Q(xSaw, y, zSaw), Q(xSaw - 8, y + 30, zSaw + 14), Q(xSaw - 14, y + 70, zSaw + 20)], p * 6000, 16, 2.4, { spread: 6, seed: 4 }))] : []),
      { id: 'cut-length', role: 'work', mesh: fall >= 0 && fall < 1 ? piece((tray - t - y) * fall * fall, 0) : EMPTY },
      { id: 'cut-lengths', role: 'work', mesh: rest ? slab(k, 733, tray - 2 * t, 787, tray, -Z, k.half ? 0 : Z) : EMPTY },
      { id: 'tray', role: 'die2', mesh: tank(k, 716, 804, tray - 34, tray + 6, Z + 14, 5) },
      { id: 'floor', role: 'frame', mesh: slab(w, 0, 306, 812, 316, -70, k.half ? 8 : 66) },
    ],
    vectors: pullers.filter((q) => q.grip).map((q) => ({ from: w.at(q.x + 2, y - t - 46, 0), to: w.at(q.x + 36, y - t - 46, 0), kind: 'force' as const })),
    labels: [
      label(w.at(spool[6].x, spool[6].y + 8, 0), 'Roving creel'),
      label(k.at(240, 214, k.half ? 0 : 50), 'Resin bath'),
      label(k.at(400, y - 34, k.half ? 0 : Z + 24), 'Heated die, profile shape'),
      ...(o.cutaway ? [label(k.at(404, y, 0), 'gel point', 'dim')] : []),
      label(w.at(pullers[1].x + 20, y - t - 30, k.half ? 0 : Z + 6), 'Alternating pullers'),
      label(w.at(xSaw, ySaw - 30, zSaw), 'Flying cut-off saw'),
    ],
    viewDir: V(-0.12, 0.3, 0.95),
  };
}
/** Thin disc about an axis along x. */
const bladeDisc = (k: Kit, x: number, y: number, z: number, r: number, h: number): TriangleMesh => k.rod('x', x - h, x + h, r, { y, z });
