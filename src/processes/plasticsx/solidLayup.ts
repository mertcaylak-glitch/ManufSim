/** 3D scenes of the open-mould composite processes: hand lay-up and spray-up, vacuum bag, filament winding. */
import type { Pt } from '../../core/geometry2d';
import { band, kit3d, type Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, EMPTY, Q, STREAK, carried, cone, field, many, pipe, rounded, sheetOf, tank, type Px } from '../../core/parts3d';
import { V, bladeX, disc, label, onX, quad, rollers, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, type Instance, type SolidOptions, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { DEG, P, TAU, along, hash, mod, pathLen } from '../../core/tech';
import { HULL, bagFrame, layupFrame, smooth, windingFrame } from './frames';

// ───────────────────────────── hand lay-up, spray-up ─────────────────────────────

export function layupBody(p: number): Body {
  const { plies, k: ply, tp, lay, rollU, base, total, t, gunX } = layupFrame(p);
  const k = kit3d(1, 385, 190, false);
  const Z = 66;
  const hull = HULL(0);
  const low = hull.map((q) => P(q.x, 284));
  const strip = (a: Pt[], b: Pt[], frac = 1) => { const n = Math.max(2, Math.round(a.length * frac)); return band(k, a.slice(0, n), b.slice(0, n), -Z, Z); };
  const on = p >= 0.1 && p < 0.9;
  const layers: SolidPart[] = [];
  for (let i = 0; i < plies; i++) {
    const done = i < ply || p >= 0.9;
    if (!done && !(i === ply && p >= 0.1)) continue;
    const frac = done ? 1 : lay;
    if (frac <= 0.04) continue;
    const loose = done ? 0 : 3.2 * (1 - rollU);
    const o0 = base + i * tp;
    const wet = done ? 1 : rollU;
    layers.push({ id: `ply-${i + 1}`, ...(i % 2 ? { role: 'resin' as const, tint: ['fiber', 0.1 + 0.5 * (1 - wet)] as ['fiber', number] } : { role: 'fiber' as const, tint: ['resin', 0.25 + 0.4 * wet] as ['resin', number] }), edges: false, mesh: strip(HULL(o0), HULL(o0 + tp + loose), frac) });
  }
  // strands of the fabric on the ply that is seen
  const surf = HULL(on || p >= 0.9 ? total + (on ? 3.2 * (1 - rollU) : 0) : base);
  const L = pathLen(surf);
  const shown = p < 0.1 ? 0 : p >= 0.9 ? 1 : lay;
  const strands: Instance[] = shown > 0.05 ? Array.from({ length: 420 }, (_, i) => {
    const s = hash(i, 11);
    if (s > shown - 0.02) return undefined;
    const q = along(surf, L * s);
    const a = ply % 2 ? hash(i, 12) * Math.PI : i % 2 ? 0 : Math.PI / 2; // mat: random, woven: two directions
    return { at: k.at(q.p.x, q.p.y - 0.3, lerp(-Z + 6, Z - 6, hash(i, 13))), s: 6, dir: V(q.t.x * Math.cos(a), -q.t.y * Math.cos(a), Math.sin(a)) };
  }).flatMap((q) => (q ? [q] : [])) : [];
  const tool: SolidPart[] = [];
  if (on && rollU > 0) {
    const flat = HULL(total);
    const Lf = pathLen(flat);
    const s = Math.abs(1 - 2 * mod(rollU * 1.5, 1)) * 0.9 + 0.05;
    const a = along(flat, Lf * s);
    const n = P(a.t.y, -a.t.x);
    const rc = P(a.p.x + n.x * 11, a.p.y + n.y * 11);
    tool.push(...rollers(k, 'roller', 'ram', 30, [{ c: rc, r: 11, deg: (Lf * s) / 11 / DEG, neck: 3 }], 6));
    // grooves of the metal roller, handle
    tool.push({ id: 'roller-rings', role: 'die2', edges: false, mesh: mergeMeshes(linspace(-26, 26, 9).map((z) => k.rod('z', z - 0.8, z + 0.8, 11.5, rc))) });
    tool.push({ id: 'handle', role: 'brass', mesh: mergeMeshes([pipe(k, rounded([Q(rc.x, rc.y, 34), Q(rc.x + n.x * 18, rc.y + n.y * 18, 34), Q(rc.x + n.x * 26, rc.y + n.y * 26, 0), Q(rc.x + 20 + n.x * 24, rc.y - 58, 0)], 7), 2), cone(k, Q(rc.x + 20 + n.x * 24, rc.y - 56, 0), Q(rc.x + 34 + n.x * 24, rc.y - 92, 0), 4.4, 5.2)]) });
    tool.push(many('air-bubbles', 'fiber', BALL, Array.from({ length: 60 }, (_, i) => i).filter((i) => hash(i, ply + 4) > rollU).map((i) => { const b = along(flat, Lf * hash(i, ply)); return { at: k.at(b.p.x, b.p.y - 0.4, lerp(-Z + 8, Z - 8, hash(i, 21))), s: 1.7 }; }), 0.8));
  }
  // spray-up
  const xs = linspace(470, 730, 40);
  const zs = linspace(-Z, Z, 8);
  const h = (x: number, z: number) => 2 + 13 * p * (0.94 + 0.06 * Math.sin(x * 0.4 + z * 0.3));
  const strewn = Array.from({ length: Math.round(320 * p) }, (_, i) => {
    const [x, z] = [474 + hash(i) * 252, lerp(-Z + 4, Z - 4, hash(i, 6))];
    const a = hash(i, 2) * Math.PI;
    return { at: k.at(x, 238 - h(x, z) - 0.2, z), s: 5, dir: V(Math.cos(a), 0.05, Math.sin(a)) };
  });
  const gunZ = 34 * Math.sin(p * TAU * 11);
  const jet = Array.from({ length: 90 }, (_, i) => {
    const s = mod(t + hash(i), 1);
    const a = hash(i, 3) * 6.2;
    return { i, at: k.at(gunX + (hash(i, 2) - 0.5) * 90 * s, lerp(108, 232 - 13 * p, s), gunZ + (hash(i, 5) - 0.5) * 70 * s), s: (i % 2 ? 4 : 1.2) * Math.min(1, s * 12 + 0.05), dir: V(Math.cos(a), Math.sin(a * 1.7), Math.sin(a)) };
  });
  return {
    name: 'open-mould lay-up and spray-up',
    uncut: true,
    parts: [
      { id: 'mould', role: 'die', mesh: mergeMeshes([band(k, [P(40, 118), ...hull, P(396, 118)], [P(40, 284), ...low, P(396, 284)], -Z - 10, Z)]) },
      { id: 'gel-coat', role: 'fiber', edges: false, mesh: strip(HULL(0.1), HULL(2.5)) },
      ...layers,
      many('strands', 'fiber', STREAK, strands),
      ...tool,
      { id: 'spray-mould', role: 'die2', mesh: slab(k, 470, 238, 732, 266, -Z - 6, Z + 6) },
      { id: 'sprayed', role: 'resin', edges: false, mesh: field(k, xs, zs, (x, z) => 238 - h(x, z), 238) },
      many('sprayed-fibres', 'fiber', STREAK, strewn),
      many('jet-fibres', 'fiber', STREAK, jet.filter((q) => q.i % 2)),
      many('jet-resin', 'resin', BALL, jet.filter((q) => !(q.i % 2))),
      { id: 'gun', role: 'ram', mesh: mergeMeshes([cone(k, Q(gunX, 92, gunZ), Q(gunX, 108, gunZ), 12, 5), turnAt(k, gunX, gunZ, quad(0, 64, 12, 92), true), k.rod('x', gunX + 10, gunX + 46, 6, { y: 76, z: gunZ })]) },
      { id: 'gun-roving', role: 'fiber', edges: false, mesh: pipe(k, rounded([Q(gunX + 4, 66, gunZ), Q(gunX + 20, 28, gunZ), Q(gunX + 70, 14, gunZ - 20)], 14), 2) },
      { id: 'gun-hose', role: 'rubber', edges: false, mesh: pipe(k, rounded([Q(gunX + 44, 76, gunZ), Q(gunX + 86, 70, gunZ - 10), Q(gunX + 104, 24, gunZ - 40)], 18), 4) },
      { id: 'tables', role: 'frame', mesh: mergeMeshes([slab(k, 24, 284, 412, 296, -Z - 20, Z + 10), slab(k, 456, 266, 746, 296, -Z - 16, Z + 10)]) },
    ],
    vectors: [],
    labels: [
      ...(p < 0.3 ? [label(k.at(90, 160, Z), 'Gel coat')] : []),
      ...(p > 0.14 ? [label(k.at(218, 250 - total * 0.6, Z), 'Mat and woven plies, wetted out')] : []),
      label(k.at(gunX + 14, 84, gunZ + 8), 'Chopper gun'),
      label(k.at(218, 292, Z + 10), 'Hand lay-up', 'dim'),
      label(k.at(600, 292, Z + 10), 'Spray-up: chopped roving + catalysed resin', 'dim'),
    ],
    viewDir: V(-0.08, 0.5, 0.86),
  };
}

// ───────────────────────────── vacuum bag ─────────────────────────────

export function bagBody(p: number, o: SolidOptions): Body {
  const { vac, auto, x0, x1, yT, n, t, H, bleed, yL, bag, pArrow } = bagFrame(p);
  const k = kit3d(1, 320, 190, o.cutaway);
  const w = kit3d(1, 320, 190, false);
  const D = 74; // half depth of the laminate
  const front = o.cutaway ? 0 : D;
  const bagAt = (x: number) => {
    const i = clamp(bag.findIndex((q) => q.x >= x), 1, bag.length - 1);
    const [a, b] = [bag[i - 1], bag[i]];
    return lerp(a.y, b.y, clamp((x - a.x) / (b.x - a.x || 1), 0, 1));
  };
  // the bag comes down to the plate behind and in front of the laminate as it does at its ends
  const edge = (z: number) => smooth(clamp((D + 58 - Math.abs(z)) / 46, 0, 1));
  const bagY = (x: number, z: number) => Math.min(yT - 1.6, lerp(yT - 1.6, bagAt(x) - 0.4, edge(z)) + (1 - vac) * 3.5 * Math.sin(z * 0.11 + x * 0.03) * edge(z));
  const zs = o.cutaway ? linspace(-D - 60, 0, 17) : linspace(-D - 60, D + 60, 33);
  const xs = bag.flatMap((q, i) => (i === 0 ? [q.x] : [(q.x + bag[i - 1].x) / 2, q.x]));
  const kinds = [0, 90, 45, -45, -45, 45, 90, 0];
  const plies = (m: 0 | 1) => mergeMeshes(Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === m).map((i) => slab(w, x0, yT - (i + 1) * t, x1, yT - i * t, -D, front)));
  const ends: Instance[] = [];
  const along0: TriangleMesh[] = [];
  kinds.forEach((kind, i) => {
    const y = yT - (i + 1) * t;
    if (kind === 0) for (const f of [0.3, 0.7]) along0.push(w.rod('x', x0 + 0.5, x1 - 0.5, t * 0.13, { y: y + t * f, z: front }));
    else { const step = kind === 90 ? 6 : 12; for (let x = x0 + 3; x < x1 - 1; x += step) ends.push({ at: w.at(x, y + t / 2, front), s: t * 0.27, l: kind === 90 ? 1 : 1.9, dir: V(1, 0, 0) }); }
  });
  const pack = (a: number, b: number, xa: number, xb: number, e = 0) => slab(w, xa, a, xb, b, -D - e, o.cutaway ? 0 : D + e);
  const port = bag[18].y;
  const arrows = vac > 0.05 ? Array.from({ length: 7 }, (_, i) => 150 + i * 48).filter((x) => Math.abs(x - 460) > 16) : [];
  return {
    name: 'vacuum bag on the tool plate',
    parts: [
      { id: 'tool', role: 'die', mesh: k.box(40, yT, 600, yT + 30, D + 80) },
      { id: 'legs', role: 'frame', mesh: mergeMeshes([k.box(70, yT + 30, 110, yT + 66, D + 50), k.box(530, yT + 30, 570, yT + 66, D + 50)]) },
      { id: 'plies-a', role: 'resin', tint: ['work', 0.25], mesh: plies(0) },
      { id: 'plies-b', role: 'resin', tint: ['fiber', 0.35], mesh: plies(1) },
      many('fibre-ends', 'fiber', BALL, ends),
      { id: 'fibres', role: 'fiber', edges: false, mesh: mergeMeshes(along0) },
      { id: 'dams', role: 'rubber', mesh: mergeMeshes([pack(yT - H, yT, x0 - 14, x0, 14), pack(yT - H, yT, x1, x1 + 14, 14), slab(w, x0, yT - H, x1, yT, -D - 14, -D), ...(o.cutaway ? [] : [slab(w, x0, yT - H, x1, yT, D, D + 14)])]) },
      { id: 'release-film', role: 'fluid', opacity: 1, tint: ['fiber', 0.2], mesh: pack(yL - 3, yL, x0 - 6, x1 + 6) },
      { id: 'breather', role: 'foam', mesh: pack(yL - 12, yL - 3 - 9 * Math.min(1, Math.max(0, bleed)), x0 - 10, x1 + 10) },
      { id: 'bled-resin', role: 'resin', edges: false, mesh: bleed > 0.02 ? pack(yL - 3 - 9 * Math.min(1, bleed), yL - 3, x0 - 10, x1 + 10) : EMPTY },
      { id: 'bag', role: 'clear', opacity: 0.42, edges: false, mesh: field(w, xs, zs, (x, z) => bagY(x, z) - 1.6, bagY) },
      { id: 'sealant', role: 'grit', mesh: mergeMeshes([slab(w, x0 - 72, yT - 5, x0 - 58, yT, -D - 66, o.cutaway ? 0 : D + 66), slab(w, x1 + 58, yT - 5, x1 + 72, yT, -D - 66, o.cutaway ? 0 : D + 66), slab(w, x0 - 58, yT - 5, x1 + 58, yT, -D - 66, -D - 54), ...(o.cutaway ? [] : [slab(w, x0 - 58, yT - 5, x1 + 58, yT, D + 54, D + 66)])]) },
      { id: 'port', role: 'brass', mesh: mergeMeshes([turnAt(w, 460, -14, quad(0, port - 6, 15, port + 1), true), turnAt(w, 460, -14, quad(0, port - 22, 7, port - 6), true)]) },
      { id: 'hose', role: 'rubber', edges: false, mesh: pipe(w, rounded([Q(460, port - 20, -14), Q(460, 60, -14), Q(640, 60, -14), Q(640, 170, -14)], 24), 5) },
      { id: 'pump', role: 'frame', mesh: mergeMeshes([turnAt(w, 640, -14, quad(0, 168, 22, 200), true), slab(w, 612, 200, 690, 298, -48, 20)]) },
      ...(vac > 0 && vac < 1.01 && p < 0.9 ? [many('suction', 'fiber', STREAK, carried(w, rounded([Q(460, port - 20, -8.6), Q(460, 60, -8.6), Q(640, 60, -8.6), Q(640, 160, -8.6)], 24), p * 900, 14, 4, { spread: 0.6 }), 0.9)] : []),
    ],
    vectors: arrows.map((x) => ({ from: w.at(x, bagAt(x) - 6 - pArrow, o.cutaway ? -10 : 0), to: w.at(x, bagAt(x) - 4, o.cutaway ? -10 : 0), kind: 'force' as const, ...(x === 294 ? { label: auto > 0.2 ? 'autoclave pressure' : 'air pressure' } : {}) })),
    labels: [
      ...(o.cutaway ? [label(w.at(190, yL + H / 2, front + 1), 'Laminate [0/90/±45]ₛ'), label(w.at(340, yL - 8, front), 'Breather / bleeder')] : []),
      label(w.at(x0 - 62, yT - 3, front), 'Sealant tape'),
      label(w.at(x0 + 10, bagAt(x0 + 10), o.cutaway ? -30 : 0), 'Vacuum bag'),
      label(w.at(660, 210, 20), 'to pump'),
    ],
    viewDir: V(-0.16, 0.42, 0.89),
  };
}

// ───────────────────────────── filament winding ─────────────────────────────

/** Flat band laid on the mandrel: along a helix (x, angle) with the width b, `r(i)` = its radius at every station. */
function tape(k: Kit, yc: number, path: readonly { x: number; a: number }[], b: number, r: (i: number) => number, h: number): TriangleMesh {
  if (path.length < 2) return EMPTY;
  const rows = path.map((q, i) => {
    const e = path[Math.min(path.length - 1, i + 1)];
    const s = path[Math.max(0, i - 1)];
    const [dx, da] = [e.x - s.x, (e.a - s.a) * r(i)];
    const l = Math.hypot(dx, da) || 1;
    const [nx, na] = [(-da / l) * (b / 2), ((dx / l) * (b / 2)) / r(i)];
    const at = (sg: number, rr: number) => { const w = onX(yc, q.x + sg * nx, rr, q.a + sg * na); return k.at(w.x, w.y, w.z); };
    return [at(-1, r(i)), at(-1, r(i) + h), at(1, r(i) + h), at(1, r(i))];
  });
  const side = (i: number, j: number) => sheetOf(rows.map((q) => [q[i], q[j]]), false);
  return mergeMeshes([side(0, 1), side(1, 2), side(2, 3), side(3, 0)]);
}

export function windingBody(p: number): Body {
  const { cy, R, x0, x1, turnsPerPass, passes, th, carr, xc, dir } = windingFrame(p);
  const k = kit3d(1, 370, 180, false);
  const dome = (s: 1 | -1) => linspace(0, Math.PI / 2, 12).map((a) => P((s < 0 ? x0 : x1) + s * R * 0.42 * Math.sin(a), Math.max(9, R * Math.cos(a))));
  const shell = [P(dome(-1)[11].x, 0), P(dome(1)[11].x, 0), ...[...dome(1)].reverse(), ...dome(-1)];
  // every pass is a band of its own, the later ones lie on the earlier ones
  const bands: { path: { x: number; a: number }[]; n: number }[] = [];
  const steps = 150; // stations 6° apart: the chords of the band stay above the cylinder
  for (let n = 0; n < passes; n++) {
    const end = Math.min(passes, n + 1);
    const m = Math.max(2, Math.ceil((end - n) * steps) + 1);
    bands.push({ n, path: linspace(n, end, m).map((q) => ({ x: carr(q), a: th - q * turnsPerPass * TAU })) });
  }
  const lay = (m: 0 | 1) => mergeMeshes(bands.filter((q) => q.n % 2 === m).map((q) => tape(k, cy, q.path, 9.5, () => R + 0.3 + 0.16 * q.n, 0.5)));
  const line: Px[] = [Q(xc - dir * 64, 6, -46), Q(xc - 26, 50, -24), Q(xc - 12, 71, -12), Q(xc + 8, 66, -6), Q(xc, 96, 0), Q(xc, cy - R - 1, 0)];
  const [ca, sb] = [xc - 44, xc + 44];
  return {
    name: 'filament winding machine',
    uncut: true,
    parts: [
      { id: 'mandrel', role: 'ram', mesh: k.turnX(cy, shell, 96) },
      { id: 'shaft', role: 'tool', mesh: k.turnX(cy, disc(24, 712, 9)) },
      { id: 'chuck', role: 'frame', mesh: mergeMeshes([k.turnX(cy, disc(34, 70, 34)), slab(k, -10, cy - 46, 34, 300, -40, 40), slab(k, 690, cy - 26, 726, 300, -26, 26)]) },
      { id: 'jaws', role: 'die', mesh: mergeMeshes([0, 1, 2].map((i) => bladeX(k, cy, 70, 86, 9.5, 28, th + (i * TAU) / 3, 14))) },
      { id: 'band-a', role: 'rubber', edges: false, mesh: lay(0) },
      { id: 'band-b', role: 'rubber', tint: ['resin', 0.35], edges: false, mesh: lay(1) },
      { id: 'band-new', role: 'rubber', edges: false, mesh: pipe(k, line, 1.8, 8) },
      { id: 'rails', role: 'ram', mesh: mergeMeshes([-34, 34].map((z) => k.rod('x', 40, 712, 5, { y: 36, z }))) },
      { id: 'portal', role: 'frame', mesh: mergeMeshes([slab(k, 8, 24, 40, cy - 46, -46, -30), slab(k, 8, 24, 40, 48, -46, 42), slab(k, 706, 24, 726, cy - 26, -46, -30), slab(k, 706, 24, 726, 48, -46, 42), slab(k, -20, 300, 742, 314, -80, 80)]) },
      { id: 'carriage', role: 'die2', mesh: mergeMeshes([slab(k, ca, 28, ca + 10, 78, -42, 42), slab(k, sb - 10, 28, sb, 78, -42, 42), slab(k, ca, 28, sb, 34, -42, -20)]) },
      { id: 'bath', role: 'ram', mesh: tank(k, xc - 34, xc + 34, 58, 82, 24, 3) },
      { id: 'resin', role: 'resin', opacity: 0.85, edges: false, mesh: slab(k, xc - 30.8, 64, xc + 30.8, 78.6, -20.8, 20.8) },
      ...rollers(k, 'drum', 'tool', 18, [{ c: P(xc - 10, 62), r: 8, deg: th * 40, neck: 2 }], 3),
      { id: 'eye', role: 'brass', mesh: mergeMeshes([turnAt(k, xc, 0, quad(2.4, 88, 7, 98), true), slab(k, xc - 3, 80, xc + 3, 90, -14, -6)]) },
    ],
    vectors: [
      { from: k.at(xc + dir * 54, 14, 0), to: k.at(xc + dir * 92, 14, 0), kind: 'velocity' },
      { from: k.at(108, cy - 20, R + 8), to: k.at(108, cy + 26, R + 8), kind: 'velocity' },
    ],
    labels: [
      label(k.at(xc + 34, 74, 24), 'Resin bath on the carriage'),
      label(k.at(x1 + 16, cy + 24, R * 0.7), 'Mandrel'),
      ...(passes > 1.5 ? [label(k.at(300, cy + 20, R), dir > 0 ? '+α layer' : '−α layer', 'dim')] : []),
    ],
    viewDir: V(-0.16, 0.24, 0.96),
  };
}
