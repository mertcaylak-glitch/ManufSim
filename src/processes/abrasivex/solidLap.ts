/**
 * 3D scenes of the finishing operations with a lap, a pad or a bath: lapping, CMP, magnetic float polishing and
 * electropolishing. A plan view of the drawing becomes the ground plan: its y is the depth towards the viewer.
 */
import { band, kit3d, type Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, EMPTY, GRAIN, Q, circle, field, many, nozzleJet, pipe, planPrism, rounded, scattered, tank } from '../../core/parts3d';
import { V, bar, label, post, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, type SolidOptions, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { P, TAU, hash, mod } from '../../core/tech';
import { cmpFrame, cmpTopography, electroFrame, lappingFrame, magneticFrame, rough } from './frames';

/** Stand under an enlarged detail. */
const stand = (k: Kit, x0: number, x1: number, y: number, floor: number, zD: number): SolidPart => {
  const m = (x0 + x1) / 2;
  return { id: 'detail-stand', role: 'frame', mesh: mergeMeshes([slab(k, x0 - 10, y, x1 + 10, y + 10, -zD - 10, zD + 10), slab(k, m - 20, y + 10, m + 20, floor - 10, -18, 18), slab(k, m - 60, floor - 10, m + 60, floor, -36, 36)]) };
};

// ───────────────────────────── lapping ─────────────────────────────

export function lappingBody(p: number, o: SolidOptions): Body {
  const { c, R, th, rr, ringR } = lappingFrame(p);
  const k = kit3d(1, 360, 200, false);
  const y = 190;
  const h = 18 - 4 * p; // height of the work, removal enlarged
  const at = (r: number, a: number, m = { x: c.x, z: 0 }) => ({ x: m.x + r * Math.cos(a), z: m.z + r * Math.sin(a) });
  const ringsAt = [0, 1, 2].map((i) => { const a = -Math.PI / 2 + (i * TAU) / 3; return { a, ...at(ringR, a) }; });
  const spin = th * 0.92;
  const works = ringsAt.flatMap((q) => [0, 1, 2, 3].map((j) => ({ b: spin + (j * TAU) / 4, ...at(17, spin + (j * TAU) / 4, q) })));
  const arms = ringsAt.map((q) => {
    const go = q.a + Math.PI / 2; // the plate carries the ring in this direction
    const rolls = [-0.62, 0.62].map((d) => at(rr + 12, go + d, q));
    const mid = at(rr + 18, go + 0.62, q);
    return { rolls, mid, foot: at(R + 24, Math.atan2(rolls[1].z, rolls[1].x - c.x)) };
  });
  // gap detail
  const [gx, gw, yL, gap, zD] = [380, 270, 206, 17, 32];
  const amp = 15 * Math.exp(-3.4 * p);
  const s = p * 420;
  const under = (x: number, z: number) => yL - gap - amp * 0.5 + Math.min(amp * rough(x - gx - s * 0.5 + 0.5 * (z - zD) + 10 * Math.sin((z - zD) * 0.08), 1), amp * 0.5);
  const grains = Array.from({ length: 54 }, (_, i) => {
    const fixed = i % 4 === 0;
    const r = 5.6 + 2 * hash(i);
    const u = mod(i * 27.7 + (fixed ? 0 : s * 0.5), gw - 12);
    const a = fixed ? hash(i, 3) * TAU : (s * 0.5) / r + i;
    const edge = clamp(Math.min(u, gw - 12 - u) / 8, 0.05, 1);
    return { at: k.at(gx + 6 + u, fixed ? yL - 1.5 : yL - r * 0.9, lerp(-zD + 7, zD - 4, hash(i, 4))), s: r * edge, dir: V(Math.cos(a), -Math.sin(a), 0.3) };
  });
  return {
    name: 'lapping machine',
    parts: [
      { id: 'lap', role: 'die2', tint: ['rubber', 0.45], mesh: turnAt(k, c.x, 0, quad(0, y, R, y + 24), true, 110) },
      { id: 'grooves', role: 'rubber', edges: false, mesh: mergeMeshes([...Array.from({ length: 12 }, (_, i) => bar(k, at(28, th + (i * TAU) / 12), at(R - 3, th + (i * TAU) / 12), 1.6, y - 0.4, y)), ...[46, 64, 82, 100, 118].map((r) => turnAt(k, c.x, 0, quad(r - 0.7, y - 0.4, r + 0.7, y), true, 90))]) },
      { id: 'slurry', role: 'fluid', edges: false, opacity: 0.22, tint: ['grit', 0.3], mesh: turnAt(k, c.x, 0, quad(27, y - 0.9, R - 1, y), true, 90) },
      { id: 'hub', role: 'frame', mesh: turnAt(k, c.x, 0, quad(0, y - 7, 26, y), true) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([turnAt(k, c.x, 0, quad(0, y + 24, 60, y + 60), true), turnAt(k, c.x, 0, quad(0, y + 60, R + 34, y + 76), true, 90)]) },
      { id: 'rings', role: 'brass', mesh: mergeMeshes(ringsAt.map((q) => turnAt(k, q.x, q.z, quad(rr - 1, y - 24, rr + 6, y - 1), true, 64))) },
      { id: 'work', role: 'work', mesh: mergeMeshes(works.map((w) => post(k, w.x, w.z, 11.5, y - h - 1, y - 1))) },
      { id: 'work-marks', role: 'insert', edges: false, mesh: mergeMeshes(works.map((w) => bar(k, w, at(9, w.b, w), 1.6, y - h - 1.6, y - h - 1))) },
      ...(o.cutaway ? [] : [{ id: 'weights', role: 'ram' as const, mesh: mergeMeshes(ringsAt.flatMap((q) => [post(k, q.x, q.z, rr - 3, y - h - 26, y - h - 1.8), post(k, q.x, q.z, 7, y - h - 40, y - h - 26)])) }]),
      { id: 'ring-marks', role: 'insert', edges: false, mesh: mergeMeshes(ringsAt.map((q) => bar(k, at(rr, spin, q), at(rr + 5, spin, q), 5, y - 24.7, y - 24))) },
      { id: 'rollers', role: 'fiber', mesh: mergeMeshes(arms.flatMap((a) => a.rolls.map((r) => post(k, r.x, r.z, 6, y - 24, y - 3)))) },
      { id: 'yokes', role: 'die', mesh: mergeMeshes(arms.flatMap((a) => [bar(k, a.rolls[0], a.rolls[1], 9, y - 31, y - 25), bar(k, a.rolls[1], a.foot, 9, y - 31, y - 25), post(k, a.foot.x, a.foot.z, 7, y - 31, y + 60)])) },
      ...nozzleJet(k, 'feed', Q(c.x + 34, y - 62, -34), Q(c.x + 40, y - 1, -30), p * 500, { r: 2.6, end: 3.4, body: 18, hose: Q(c.x + 40, y - 120, -150) }),
      { id: 'detail-lap', role: 'die2', tint: ['rubber', 0.45], mesh: slab(k, gx, yL, gx + gw, yL + 44, -zD, zD) },
      { id: 'detail-slurry', role: 'fluid', edges: false, opacity: 0.4, tint: ['grit', 0.25], mesh: slab(k, gx + 0.5, yL - gap - amp, gx + gw - 0.5, yL, -zD + 0.5, zD - 0.5) },
      { id: 'detail-work', role: 'work', edges: false, mesh: field(k, linspace(gx, gx + gw, 96), linspace(-zD, zD, 14), () => 104 + 5 * p, under) },
      many('detail-grains', 'grit', GRAIN, grains),
      stand(k, gx, gx + gw, yL + 44, y + 76, zD),
    ],
    vectors: [
      { from: k.at(c.x - 30, y + 12, R + 12), to: k.at(c.x - 76, y + 12, R + 2), kind: 'velocity' },
      { from: k.at(gx + 90, 90, zD), to: k.at(gx + 150, 90, zD), kind: 'velocity', label: 'v' },
      { from: k.at(gx + 190, 60, 0), to: k.at(gx + 190, 98, 0), kind: 'force', label: 'p' },
    ],
    labels: [
      label(k.at(ringsAt[2].x - rr, y - 14, ringsAt[2].z + 10), 'Conditioning ring'),
      ...(o.cutaway ? [] : [label(k.at(ringsAt[0].x, y - h - 40, ringsAt[0].z), 'Pressure weight')]),
      label(k.at(gx + gw, yL - gap / 2, zD), 'Rolling grains'),
      label(k.at(gx + gw / 2, yL + 48, zD + 10), 'Gap detail, enlarged', 'dim'),
    ],
    viewDir: V(-0.06, 0.52, 0.85),
  };
}

// ───────────────────────────── CMP ─────────────────────────────

export function cmpBody(p: number, o: SolidOptions): Body {
  const { c, R, th, w: wd, rw } = cmpFrame(p);
  const k = kit3d(1, 350, 200, false);
  const h = kit3d(1, 350, 200, o.cutaway);
  const y = 190;
  const w = { x: wd.x, z: wd.y - c.y };
  const at = (r: number, a: number, m = { x: c.x, z: 0 }) => ({ x: m.x + r * Math.cos(a), z: m.z + r * Math.sin(a) });
  const pad = [P(0, y - 9), ...[40, 62, 84, 106].flatMap((r) => [P(r - 1.2, y - 9), P(r - 1.2, y - 6), P(r + 1.2, y - 6), P(r + 1.2, y - 9)]), P(R, y - 9), P(R, y), P(0, y)];
  const top = y - 9;
  const sw = at(78, 2.35 + 0.35 * Math.sin(p * 20));
  const pivot = { x: c.x - 152, z: 96 };
  // enlarged piece of the wafer
  const { over, step, trench, tw, top: hill } = cmpTopography(p);
  const [gx, gw, yb, zD] = [390, 224, 200, 32];
  const xs = linspace(0, gw, 113);
  const yPad = yb - over - step;
  const mouth = trench.map((t, i) => [t, t + tw[i]]).filter(([, b]) => b < gw);
  const oxide = [P(gx, yb), ...mouth.flatMap(([a, b]) => [P(gx + a, yb), P(gx + a, yb + 34), P(gx + b, yb + 34), P(gx + b, yb)]), P(gx + gw, yb), P(gx + gw, yb + 50), P(gx, yb + 50)];
  const padLow = xs.map((x) => P(gx + x, yPad - 3 - 3.4 * Math.abs(rough(gw - x + p * 500, 1))));
  const film = (i: number) => P(gx + xs[i], yb - Math.max(0.02, hill(xs[i])));
  return {
    name: 'chemical-mechanical polishing',
    parts: [
      { id: 'platen', role: 'frame', mesh: mergeMeshes([turnAt(k, c.x, 0, quad(0, y, R + 4, y + 18), true, 100), turnAt(k, c.x, 0, quad(0, y + 18, 40, y + 70), true)]) },
      { id: 'floor', role: 'frame', mesh: slab(k, c.x - 176, y + 70, c.x + 172, y + 82, -150, 150) },
      { id: 'pad', role: 'rubber', mesh: turnAt(k, c.x, 0, pad, true, 110) },
      { id: 'pad-lines', role: 'die', edges: false, mesh: mergeMeshes(Array.from({ length: 6 }, (_, i) => bar(k, at(4, th + (i * TAU) / 6), at(R - 2, th + (i * TAU) / 6), 1.4, top - 0.4, top))) },
      { id: 'slurry', role: 'fluid', edges: false, opacity: 0.6, mesh: mergeMeshes(Array.from({ length: 26 }, (_, i) => { const q = at(34 + i * 3, -1.9 + i * 0.13); return planPrism(k, circle(q.x, q.z, 4.5 + 3 * hash(i), 14), top - 1 - 0.02 * i, top); })) },
      { id: 'wafer', role: 'work', mesh: post(k, w.x, w.z, rw, top - 5, top - 1.2) },
      { id: 'wafer-copper', role: 'copper', edges: false, mesh: post(k, w.x, w.z, rw, top - 1.2, top) },
      { id: 'retainer', role: 'fiber', mesh: turnAt(h, w.x, w.z, quad(rw + 0.6, top - 9, rw + 8, top - 0.6), false, 72) },
      { id: 'carrier', role: 'tool', mesh: turnAt(h, w.x, w.z, [P(0, top - 26), P(rw - 8, top - 26), P(rw + 8, top - 16), P(rw + 8, top - 9), P(rw + 0.6, top - 9), P(rw, top - 7), P(0, top - 7)], false, 72) },
      { id: 'membrane', role: 'rubber', edges: false, mesh: turnAt(h, w.x, w.z, quad(0, top - 7, rw, top - 5), false, 72) },
      { id: 'carrier-shaft', role: 'ram', mesh: post(k, w.x, w.z, 13, top - 84, top - 26) },
      { id: 'carrier-marks', role: 'insert', edges: false, mesh: mergeMeshes([0, 1, 2].map((i) => th + i * 2.094).filter((a) => !o.cutaway || Math.sin(a) < -0.12).map((a) => bar(k, at(18, a, w), at(rw - 10, a, w), 4, top - 26.7, top - 26))) },
      { id: 'head-arm', role: 'frame', mesh: mergeMeshes([slab(k, w.x - 26, top - 104, w.x + 26, top - 78, -110, 26), slab(k, w.x - 20, top - 104, w.x + 20, y + 70, -148, -132 + 14)]) },
      { id: 'conditioner', role: 'die2', mesh: mergeMeshes([post(k, sw.x, sw.z, 22, top - 9, top - 2), post(k, sw.x, sw.z, 6, top - 30, top - 9)]) },
      { id: 'conditioner-grit', role: 'diamond', edges: false, mesh: post(k, sw.x, sw.z, 21, top - 2, top - 0.2) },
      { id: 'conditioner-arm', role: 'die', mesh: mergeMeshes([bar(k, sw, pivot, 12, top - 38, top - 28), post(k, sw.x, sw.z, 10, top - 40, top - 26), post(k, pivot.x, pivot.z, 12, top - 42, y + 70)]) },
      ...nozzleJet(k, 'feed', Q(c.x - 12, top - 34, -36), Q(c.x - 12, top, -36), p * 420, { r: 2.4, end: 3.2, body: 12, hose: Q(c.x - 148, top - 74, -140) }),
      { id: 'oxide', role: 'ceramic', mesh: k.plate(oxide, -zD, zD) },
      { id: 'copper-trench', role: 'copper', mesh: mergeMeshes(mouth.map(([a, b]) => slab(k, gx + a, yb, gx + b, yb + 34, -zD, zD))) },
      { id: 'copper', role: 'copper', edges: false, mesh: over + step > 1.4 ? band(k, xs.map((_, i) => film(i)), xs.map((x) => P(gx + x, yb)), -zD, zD) : EMPTY },
      { id: 'detail-pad', role: 'rubber', edges: false, mesh: band(k, xs.map((x) => P(gx + x, 78)), padLow, -zD, zD) },
      { id: 'detail-slurry', role: 'fluid', edges: false, opacity: 0.35, mesh: slab(k, gx + 0.5, yPad - 5, gx + gw - 0.5, yb, -zD + 0.5, zD - 0.5) },
      many('detail-grains', 'fiber', BALL, Array.from({ length: 70 }, (_, i) => { const u = mod(i * 13.3 + p * 420, gw - 6); return { at: k.at(gx + 3 + u, yPad - 1 + 2 * hash(i), lerp(-zD + 2, zD - 1, hash(i, 2))), s: 1.6 * clamp(Math.min(u, gw - 6 - u) / 6, 0.05, 1) }; })),
      stand(k, gx, gx + gw, yb + 50, y + 82, zD),
    ],
    vectors: [
      { from: k.at(c.x + 30, y + 9, R + 14), to: k.at(c.x - 20, y + 9, R + 14), kind: 'velocity' },
      { from: k.at(w.x, top - 140, 0), to: k.at(w.x, top - 108, 0), kind: 'force', label: 'p' },
      { from: k.at(gx + 140, 94, zD + 4), to: k.at(gx + 80, 94, zD + 4), kind: 'velocity' },
    ],
    labels: [
      label(k.at(w.x + rw, top - 5, w.z + 22), 'Wafer, face down in its carrier'),
      label(k.at(sw.x - 16, top - 6, sw.z + 12), 'Diamond conditioner'),
      label(k.at(gx + gw, 96, 0), 'polyurethane pad'),
      ...(over > 12 ? [label(k.at(gx + gw, yb - over / 2, zD), 'copper overburden')] : []),
      label(k.at(gx + gw, yb + 42, zD), 'oxide'),
      label(k.at(gx + gw / 2, yb + 54, zD + 10), 'Wafer topography (drawn face up)', 'dim'),
    ],
    viewDir: V(-0.02, 0.5, 0.87),
  };
}

// ───────────────────────────── magnetic float polishing ─────────────────────────────

export function magneticBody(p: number, o: SolidOptions): Body {
  const { cx, yM, rb, xb, yB, yF, spin, orbit, lift } = magneticFrame(p);
  const k = kit3d(1, cx, 150, o.cutaway);
  const w = kit3d(1, cx, 150, false);
  const balls = Array.from({ length: 9 }, (_, i) => orbit + (i * TAU) / 9);
  const sphere = (r: number) => linspace(0, Math.PI, 17).map((a) => P(r * Math.sin(a), yB - r * Math.cos(a)));
  const up = (x: number, y: number) => P(x, y - lift - 2);
  const magnets = (n: 0 | 1) => mergeMeshes(Array.from({ length: 100 }, (_, i) => [i % 10, Math.floor(i / 10)]).filter(([i, j]) => (i + j) % 2 === n && Math.hypot(i - 4.5, j - 4.5) < 5.2 && (!o.cutaway || j < 5)).map(([i, j]) => slab(w, cx - 150 + i * 30 + 0.6, yM, cx - 120 + i * 30 - 0.6, yM + 34, -150 + j * 30 + 0.6, -120 + j * 30 - 0.6)));
  return {
    name: 'magnetic float polishing',
    parts: [
      { id: 'chamber', role: 'brass', mesh: k.turn(cx, [P(0, yM - 8), P(138, yM - 8), P(138, 70), P(150, 70), P(150, yM), P(0, yM)], 96) },
      { id: 'magnets-n', role: 'copper', mesh: magnets(0) },
      { id: 'magnets-s', role: 'ram', mesh: magnets(1) },
      { id: 'yoke', role: 'frame', mesh: k.box(cx - 158, yM + 34, cx + 158, yM + 46, 158) },
      { id: 'fluid', role: 'fluid', edges: false, opacity: 0.4, tint: ['rubber', 0.55], mesh: k.turn(cx, quad(0, 106, 137.5, yM - 8.5), 96) },
      many('abrasive', 'grit', GRAIN, scattered(k, Q(cx - 132, 112, -132), Q(cx + 132, yM - 14, o.cutaway ? -2 : 132), 150, 2, 4, (q) => Math.hypot(q.x - cx, q.z) < 132 && (q.y > yF + 16 || Math.hypot(q.x - cx, q.z) > 120))),
      { id: 'float', role: 'foam', mesh: turnAt(w, cx, 0, quad(0, yF, 126, yF + 14), true, 90) },
      { id: 'balls', role: 'fiber', edges: false, mesh: mergeMeshes(balls.map((a) => turnAt(w, cx + xb * Math.cos(a), xb * Math.sin(a), sphere(rb), true, 28))) },
      many('ball-marks', 'insert', BALL, balls.flatMap((a) => [0, 1, 2].map((i) => {
        const g = spin + (i * TAU) / 3;
        const r = xb + (rb - 2.2) * Math.cos(g);
        return { at: w.at(cx + r * Math.cos(a), yB + (rb - 2.2) * Math.sin(g), r * Math.sin(a)), s: i === 0 ? 5 : 3.6 };
      }))),
      { id: 'shaft', role: 'tool', mesh: turnAt(w, cx, 0, [up(0, -10), up(22, -10), up(22, 62), up(xb + 12, 62), up(xb + 12, 102), up(xb - rb * 0.72 + 4, yB - rb * 0.7), up(40, yB - 4), up(0, yB - 4)], true, 90) },
      { id: 'shaft-marks', role: 'insert', edges: false, mesh: mergeMeshes([0, 1, 2].map((i) => { const a = orbit * 2 + (i * TAU) / 3; return bar(w, { x: cx + 34 * Math.cos(a), z: 34 * Math.sin(a) }, { x: cx + 92 * Math.cos(a), z: 92 * Math.sin(a) }, 5, 59.3 - lift, 60 - lift); })) },
      { id: 'spindle', role: 'frame', mesh: turnAt(w, cx, 0, quad(23, -52, 44, -14), true) },
    ],
    vectors: [
      ...[-0.72, 0.72].map((u) => ({ from: w.at(cx + u * 120, yF + 52, 4), to: w.at(cx + u * 120, yF + 18, 4), kind: 'force' as const })),
      { from: w.at(cx - 22, 10, 40), to: w.at(cx + 26, 10, 40), kind: 'velocity' },
    ],
    labels: [
      label(w.at(cx + 104, 80 - lift, 0), 'Drive shaft, up to 10 000 rpm'),
      ...(o.cutaway ? [
        label(w.at(cx + 126, yF + 7, 0), 'Acrylic float'),
        label(w.at(cx + 134, 222, 0), 'Magnetic fluid + fine abrasive'),
      ] : []),
      label(w.at(cx + 150, yM + 18, 0), 'Permanent magnets'),
      ...(o.cutaway ? [label(w.at(cx - xb - rb, yB + 6, 8), 'Si₃N₄ balls (work)')] : []),
    ],
    viewDir: V(0.12, o.cutaway ? 0.34 : 0.6, 0.93),
  };
}

// ───────────────────────────── electropolishing ─────────────────────────────

export function electroBody(p: number, o: SolidOptions): Body {
  const { x0, x1, yC, y0, rec, amp, prof } = electroFrame(p);
  const k = kit3d(1, 270, 180, o.cutaway);
  const w = kit3d(1, 270, 180, false);
  const D = 56;
  const front = o.cutaway ? 0 : D;
  // the front face has the drawn profile, the ridges wander with the depth
  const surf = (x: number, z: number) => { const s = z - front; return y0 + rec + (prof(x + 0.35 * s + 9 * Math.sin(s * 0.11)) - y0 - rec) * (0.82 + 0.18 * Math.cos(s * 0.17)); };
  const zs = linspace(-D, front, o.cutaway ? 15 : 27);
  const film = y0 + rec - amp * 0.9 - 11;
  const lines: TriangleMesh[] = [];
  const ions: { at: ReturnType<typeof w.at>; s: number }[] = [];
  const xs = linspace(x0, x1, 134);
  for (const z of o.cutaway ? [-34, -4] : [-28, 28]) {
    const y = xs.map((x) => surf(x, z));
    let last = -99;
    for (let i = 3; i < xs.length - 3; i++) {
      const peak = amp > 2.5 ? y[i] < y[i - 2] && y[i] <= y[i + 2] && y[i] < y[i - 3] && y[i] < y[i + 3] : i % 14 === 0;
      if (!peak || xs[i] - last < 15) continue;
      last = xs[i];
      for (const d of [-9, 0, 9]) lines.push(pipe(w, [Q(xs[i] + d * 1.7, yC + 4, z), Q(xs[i] + d, lerp(yC, y[i], 0.6), z), Q(xs[i] + d * 0.2, y[i], z)], 0.5, 4));
      const u = mod(p * 16 + hash(i), 1);
      ions.push({ at: w.at(xs[i] + 4 * Math.sin(i), lerp(y[i], yC + 10, u), z), s: 3.2 * clamp(Math.min(u, 1 - u) * 8, 0.05, 1) });
    }
  }
  const bubbles = Array.from({ length: 46 }, (_, i) => {
    const u = mod(p * 9 + hash(i, 6), 1);
    const side = i % 3 === 0 && !o.cutaway ? 1 : -1; // hydrogen rises along the long sides of the cathode
    return { at: w.at(lerp(x0 + 6, x1 - 6, hash(i, 7)), lerp(yC + 6, 62, u), side * (D - 6 + 9 * hash(i, 8))), s: (1.4 + 1.1 * u) * Math.min(1, u * 10, (1 - u) * 10 + 0.05) };
  });
  const walls = tank(k, x0 - 34, x1 + 34, 44, 302, D + 24, 6);
  return {
    name: 'electropolishing cell',
    parts: [
      { id: 'tank', role: 'glass', opacity: 0.3, mesh: walls },
      { id: 'electrolyte', role: 'fluid', edges: false, opacity: 0.2, mesh: k.box(x0 - 27.5, 58, x1 + 27.5, 295.5, D + 17.5) },
      { id: 'work', role: 'fresh', edges: false, mesh: field(w, linspace(x0, x1, 134), zs, surf, 278) },
      { id: 'viscous-film', role: 'fluid', edges: false, opacity: 0.45, tint: ['resin', 0.75], mesh: slab(w, x0 + 0.5, film, x1 - 0.5, y0 + rec + amp + 2, -D + 0.5, front - 0.5) },
      { id: 'supports', role: 'rubber', mesh: mergeMeshes([slab(w, x0 + 30, 278, x0 + 70, 295, -D + 6, Math.min(front, D - 6)), slab(w, x1 - 70, 278, x1 - 30, 295, -D + 6, Math.min(front, D - 6))]) },
      { id: 'cathode', role: 'tool', mesh: slab(w, x0, yC - 10, x1, yC + 4, -D + 8, Math.min(front, D - 8)) },
      { id: 'current', role: 'ebeam', edges: false, opacity: 0.25 + 0.45 * clamp(amp / 22, 0, 1), mesh: mergeMeshes(lines) },
      many('ions', 'brass', BALL, ions),
      many('hydrogen', 'fiber', BALL, bubbles, 0.85),
      { id: 'supply', role: 'frame', mesh: slab(w, 214, -14, 318, 34, -30, 14) },
      { id: 'leads', role: 'rubber', edges: false, mesh: pipe(w, rounded([Q(214, 10, -10), Q(x0 + 70, 10, -10), Q(x0 + 70, yC - 9, -10)], 14), 2.6) },
      { id: 'leads-plus', role: 'crack', edges: false, mesh: pipe(w, rounded([Q(318, 10, -10), Q(x1 + 14, 10, -10), Q(x1 + 14, 262, -10), Q(x1 - 2, 262, -10)], 14), 2.6) },
    ],
    vectors: [],
    labels: [
      label(w.at(266, 10, 14), 'DC 5–15 V'),
      label(w.at(x0 + 4, yC - 3, front - 8), 'cathode'),
      label(w.at(x0 + 4, 262, front), 'anode (work)'),
      label(w.at(x1 - 12, film + 3, front), 'Viscous film: thin on the peaks'),
    ],
    viewDir: V(-0.14, 0.3, 0.94),
  };
}
