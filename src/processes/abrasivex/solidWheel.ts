/**
 * 3D scenes of the finishing operations with a wheel, a belt or stones: dressing, thread grinding, belt grinding, honing and
 * superfinishing. Places and motion are those of the drawings (px).
 */
import { kit3d, rims } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { EMPTY, GRAIN, Q, STREAK, cone, field, many, nozzleJet, pipe, planPrism, polar, ringZ, spoke, spray, strip3d, threadGroove, type Px } from '../../core/parts3d';
import { V, bladeX, disc, label, onX, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, rotateMesh, translateMesh, type SolidOptions, type TriangleMesh } from '../../core/solid3d';
import { DEG, P, TAU, hash, mod } from '../../core/tech';
import { coatedFrame, dressingFrame, honingFrame, rough, superfinishingFrame, threadGrindingFrame } from './frames';

// ───────────────────────────── dressing ─────────────────────────────

export function dressingBody(p: number, o: SolidOptions): Body {
  const { R, deg, k: pass, dir, x0, w, yF, xD, face, depth, tip } = dressingFrame(p);
  const yc = yF - R;
  const x1 = x0 + w;
  const xm = x0 + w / 2;
  const h = kit3d(1, xm, yF, o.cutaway);
  const k = kit3d(1, xm, yF, false);
  const s = clamp(xD, x0, x1);
  const piece = (a: number, b: number) => (b - a > 0.2 ? h.turnX(yc, [P(a, 0), P(b, 0), ...linspace(b - 0.01, a + 0.01, Math.max(2, Math.ceil((b - a) / 3))).map((x) => P(x, face(x) - yc))], 96) : EMPTY);
  const [L, M] = [piece(x0, s), piece(s, x1)];
  const a0 = deg * DEG;
  const grains = Array.from({ length: 260 }, (_, i) => {
    const x = lerp(x0 + 2, x1 - 2, hash(i, 1));
    const a = a0 + i * 2.399;
    return { q: onX(yc, x, face(x) - yc - 0.4, a), x, s: 1.1 + 1.1 * hash(i, 3), i };
  }).filter((g) => !o.cutaway || g.q.z < -1);
  const done = (x: number) => (dir > 0 ? x < xD : x > xD);
  const put = (f: boolean) => grains.filter((g) => done(g.x) === f).map((g) => ({ at: k.at(g.q.x, g.q.y, g.q.z), s: f ? g.s : g.s * 1.25, dir: V(hash(g.i, 5) - 0.5, hash(g.i, 6) - 0.5, hash(g.i, 7) - 0.5) }));
  const lean = Math.tan(14 * DEG);
  const foot = tip.y + 74;
  const cutting = xD > x0 && xD < x1;
  const old = { tint: ['grit', pass === 0 ? 0.45 : 0.28] as ['grit', number] };
  return {
    name: 'diamond dressing of a grinding wheel',
    parts: [
      { id: 'wheel-left', role: 'wheel', edges: false, mesh: L, ...(dir > 0 ? {} : old) },
      { id: 'wheel-right', role: 'wheel', edges: false, mesh: M, ...(dir > 0 ? old : {}) },
      many('grains-sharp', 'grit', GRAIN, put(true)),
      many('grains-dull', 'rubber', GRAIN, put(false)),
      { id: 'flanges', role: 'frame', mesh: mergeMeshes([h.turnX(yc, disc(x0 - 12, x0, 44)), h.turnX(yc, disc(x1, x1 + 12, 44)), h.turnX(yc, disc(x1 + 12, x1 + 24, 17), 6)]) },
      { id: 'spindle', role: 'ram', mesh: h.turnX(yc, disc(x0 - 60, x0 - 12, 18)) },
      { id: 'head', role: 'frame', mesh: h.turnX(yc, disc(x0 - 128, x0 - 60, 40)) },
      { id: 'mark', role: 'insert', edges: false, mesh: mergeMeshes([0, 1, 2].filter((i) => !o.cutaway || Math.sin(a0 + (i * TAU) / 3) < -0.12).map((i) => bladeX(k, yc, x1, x1 + 0.8, 52, 84, a0 + (i * TAU) / 3, 5))) },
      { id: 'diamond', role: 'diamond', edges: false, mesh: cone(k, Q(tip.x, tip.y, 0), Q(tip.x, tip.y + 12, 12 * lean), 0.3, 6, 8) },
      { id: 'holder', role: 'tool', mesh: mergeMeshes([cone(k, Q(tip.x, tip.y + 11, 11 * lean), Q(tip.x, tip.y + 20, 20 * lean), 6, 9), cone(k, Q(tip.x, tip.y + 20, 20 * lean), Q(tip.x, tip.y + 62, 62 * lean), 9, 9)]) },
      { id: 'block', role: 'die2', mesh: slab(k, tip.x - 20, tip.y + 46, tip.x + 20, foot, -12, 40) },
      { id: 'slide', role: 'frame', mesh: slab(k, x0 - 50, foot, x1 + 50, foot + 16, -44, 56) },
      ...(cutting ? [many('dust', 'grit', GRAIN, spray(k, Q(tip.x, tip.y - 1, -2), Q(0, 0.12, -1), p * 30, { n: 40, reach: 90, spread: 0.35, fall: 40, size: 2.4, width: 6, floor: foot - 2 }))] : []),
    ],
    vectors: [
      { from: k.at(tip.x + dir * 24, tip.y + 58, 42), to: k.at(tip.x + dir * 56, tip.y + 58, 42), kind: 'velocity', label: 'f_d' },
      ...(o.cutaway ? [] : [{ from: k.at(xm - 20, yc - 34, R + 6), to: k.at(xm - 20, yc + 26, R + 6), kind: 'velocity' as const }]),
    ],
    labels: [
      label(k.at(tip.x + 9, tip.y + 34, 40 * lean), 'Single-point diamond'),
      ...((dir > 0 ? x1 - s : s - x0) > 12 ? [label(k.at(dir > 0 ? x1 : x0, face(dir > 0 ? x1 - 2 : x0 + 2) - 14, 0), 'dull')] : []),
      ...(cutting && Math.abs(s - (dir > 0 ? x0 : x1)) > 30 ? [label(k.at(dir > 0 ? x0 : x1, depth - 14, 0), 'sharp')] : []),
    ],
    viewDir: V(0.36, 0.1, 0.93),
  };
}

// ───────────────────────────── thread grinding ─────────────────────────────

export function threadBody(p: number, o: SolidOptions): Body {
  const { cy, R, pitch, h, x0, turns, xW, x1, Rw, tip } = threadGrindingFrame(p);
  const k = kit3d(1, 355, cy, false);
  const mk = kit3d(1, 0, cy, o.cutaway); // the wheel in its own place, x = 0 in the middle of the rib
  const yw = tip - Rw;
  const tau = (xW - x0) / pitch;
  const cut = threadGroove(k, { yc: cy, R, h, pitch, x0: xW, t0: 0, t1: tau });
  const plain = (t0: number, t1: number) => { const g = threadGroove(k, { yc: cy, R, h: 0, pitch, x0: xW, t0, t1 }); return mergeMeshes([g.crest, g.groove]); };
  // the wheel stands in the direction of the helix
  const lam = Math.atan(pitch / (TAU * (R - h / 2)));
  const tilt = (m: TriangleMesh) => translateMesh(rotateMesh(m, 'y', -lam), k.X(xW), 0, 0);
  const spin = p * 60;
  const rim = [P(-34, 0), P(34, 0), P(34, Rw - h - 11), P(pitch / 2 + 1, Rw - h - 2), P(1.3, Rw), P(-1.3, Rw), P(-pitch / 2 - 1, Rw - h - 2), P(-34, Rw - h - 11)];
  const post = (x: number, s: 1 | -1): TriangleMesh => mergeMeshes([k.turnX(cy, s < 0 ? disc(x - 60, x, 26) : disc(x, x + 60, 26)), slab(k, s < 0 ? x - 56 : x + 4, cy, s < 0 ? x - 8 : x + 56, cy + 84, -26, 26)]);
  const ang = turns * TAU;
  return {
    name: 'thread grinding with a single-rib wheel',
    parts: [
      { id: 'shank', role: 'work', mesh: mergeMeshes([k.turnX(cy, disc(x0 - 40, x0 - pitch * 0.5, R)), k.turnX(cy, disc(Math.min(x1, xW + pitch), x1 + 30, R))]) },
      { id: 'core', role: 'work', edges: false, mesh: k.turnX(cy, disc(x0 - pitch, Math.min(x1, xW + pitch) + 1, R - h - 0.4)) },
      { id: 'crest', role: 'work', edges: false, mesh: mergeMeshes([cut.crest, plain(-1.5, 0), plain(tau, tau + 1.5)]) },
      { id: 'thread', role: 'fresh', edges: false, mesh: cut.groove },
      { id: 'centres', role: 'ram', mesh: mergeMeshes([k.turnX(cy, [P(x0 - 62, 0), P(x0 - 36, 0), P(x0 - 62, 13)]), k.turnX(cy, [P(x1 + 26, 0), P(x1 + 52, 0), P(x1 + 52, 13)])]) },
      { id: 'posts', role: 'frame', mesh: mergeMeshes([post(x0 - 62, -1), post(x1 + 52, 1)]) },
      { id: 'dog', role: 'die', mesh: mergeMeshes([k.turnX(cy, disc(x0 - 36, x0 - 24, R + 8, R + 0.4)), bladeX(k, cy, x0 - 36, x0 - 24, R + 6, R + 26, ang, 10)]) },
      { id: 'bed', role: 'frame', mesh: slab(k, x0 - 130, cy + 84, x1 + 120, cy + 100, -50, 50) },
      { id: 'wheel', role: 'wheel', mesh: tilt(mk.turnX(yw, rim, 110)) },
      { id: 'flange', role: 'frame', mesh: tilt(mergeMeshes([mk.turnX(yw, disc(34, 46, 46)), mk.turnX(yw, disc(-46, -34, 46)), mk.turnX(yw, disc(46, 60, 14))])) },
      { id: 'wheel-mark', role: 'insert', edges: false, mesh: tilt(mergeMeshes([0, 1, 2].filter((i) => !o.cutaway || Math.sin(spin + (i * TAU) / 3) < -0.1).map((i) => bladeX(mk, yw, 34, 34.8, 54, 92, spin + (i * TAU) / 3, 6)))) },
      many('sparks', 'spark', STREAK, spray(k, Q(xW, tip, 2), Q(0.2, 0.25, 1), p * 40, { n: 46, reach: 110, spread: 0.26, fall: 60, size: 7, width: 4 })),
    ],
    vectors: [
      { from: k.at(xW + 66, yw + 40, 0), to: k.at(xW + 108, yw + 40, 0), kind: 'velocity', label: '1 pitch / rev' },
      { from: k.at(x1 + 14, cy - 24, R + 8), to: k.at(x1 + 14, cy + 24, R + 8), kind: 'velocity' },
    ],
    labels: [
      label(k.at(xW - 34, yw + 40, 0), 'Wheel dressed to the 60° profile'),
      ...(turns > 3 ? [label(k.at(x0 + pitch * 1.5, cy, R), 'Ground thread')] : []),
    ],
    viewDir: V(0.42, 0.34, 0.84),
  };
}

// ───────────────────────────── belt grinding ─────────────────────────────

export function beltBody(p: number): Body {
  const { v, a, b, R, yB, wear, yW, loop, L, pos } = coatedFrame(p);
  const k = kit3d(1, 400, 200, false);
  const deg = v / R / DEG;
  const Z = 44;
  const rows = 9;
  const table = 236 - wear;
  const grains = Array.from({ length: 104 * rows }, (_, i) => {
    const { q, n } = pos(v + ((i % 104) * L) / 104 + 4 * hash(i, 1));
    return { at: k.at(q.x + n.x * 2.6, q.y + n.y * 2.6, lerp(-Z + 3, Z - 3, ((i / 104) | 0) / (rows - 1)) + 5 * (hash(i, 2) - 0.5)), s: 1.6 + 0.9 * hash(i, 3), l: 1.3, dir: V(n.x, -n.y, 0) };
  });
  const splice = linspace(0, 12, 4).map((s) => { const { q, n } = pos(v + s); return P(q.x + n.x * 2, q.y + n.y * 2); });
  const roller = (c: { x: number; y: number }) => mergeMeshes([ringZ(k, c, 12, R - 2, -Z - 5, Z + 5), ...[0, 1, 2, 3].map((i) => ringZ(k, polar(c, 24, deg + i * 90), 0, 4.5, Z + 5, Z + 6, { seg: 14 }))]);
  // piece of the belt over the work, enlarged
  const [sx, sw, yS, zS] = [520, 200, 92, 30];
  const s = mod(v * 0.12, 31);
  const teeth: TriangleMesh[] = [];
  for (let i = -1; i < 8; i++) for (const row of [0, 1, 2]) {
    const x = sx + i * 31 + (31 - s) + row * 10 - 8;
    if (x < sx + 10 || x > sx + sw - 10) continue;
    const id = i + Math.floor((v * 0.12) / 31);
    const tall = 34 + 6 * hash(id * 3 + row, 2);
    teeth.push(cone(k, Q(x, yS - 17, -20 + row * 20), Q(x + 3 * (hash(id, row + 4) - 0.5), yS - 16 + tall, -20 + row * 20), 9.5, 2, 6));
  }
  return {
    name: 'belt grinder',
    uncut: true,
    parts: [
      { id: 'housing', role: 'frame', mesh: k.plate([P(64, 60), P(456, 60), P(456, 292), P(64, 292)], -Z - 26, -Z - 14) },
      { id: 'axles', role: 'ram', mesh: mergeMeshes([a, b].map((c) => ringZ(k, c, 0, 11, -Z - 14, Z + 12))) },
      { id: 'pulleys', role: 'die2', mesh: roller(a) },
      { id: 'pulley-2', role: 'die2', mesh: roller(b) },
      { id: 'pulley-marks', role: 'insert', edges: false, mesh: mergeMeshes([a, b].map((c) => spoke(k, c, 16, 34, deg + 45, 4, Z + 5, Z + 6))) },
      { id: 'belt', role: 'resin', edges: false, tint: ['brass', 0.4], mesh: strip3d(k, [...loop, loop[0]], 3.4, -Z, Z) },
      { id: 'splice', role: 'crack', edges: false, mesh: strip3d(k, splice, 1, -Z, Z) },
      many('belt-grains', 'grit', GRAIN, grains),
      { id: 'platen', role: 'die', mesh: slab(k, 190, yB - 18, 330, yB - 2, -Z - 14, Z - 2) },
      { id: 'work', role: 'work', mesh: slab(k, 206, yW + 2, 314, table, -34, 34) },
      { id: 'ground', role: 'fresh', edges: false, mesh: slab(k, 206, yW, 314, yW + 2, -34, 34) },
      { id: 'table', role: 'tool', mesh: slab(k, 186, table, 334, table + 14, -44, 44) },
      { id: 'column', role: 'ram', mesh: k.rod('y', table + 14, 292, 16, { x: 260 }) },
      many('sparks', 'spark', STREAK, spray(k, Q(206, yW + 1, 0), Q(-1, 0.1, 0.1), p * 46, { n: 60, reach: 120, spread: 0.2, fall: 40, size: 7, width: 60 })),
      { id: 'cloth', role: 'fiber', mesh: slab(k, sx, 40, sx + sw, 66, -zS, zS) },
      { id: 'make-coat', role: 'resin', mesh: slab(k, sx, 66, sx + sw, 77, -zS, zS) },
      { id: 'teeth', role: 'grit', mesh: mergeMeshes(teeth) },
      { id: 'size-coat', role: 'clear', edges: false, tint: ['resin', 0.6], mesh: slab(k, sx, 77, sx + sw, 88, -zS, zS) },
      { id: 'detail-work', role: 'work', mesh: slab(k, sx - 8, 112, sx + sw + 8, 160, -zS - 8, zS + 8) },
      { id: 'detail-stand', role: 'frame', mesh: mergeMeshes([slab(k, sx - 16, 160, sx + sw + 16, 170, -zS - 16, zS + 16), slab(k, sx + 80, 170, sx + 120, 280, -20, 20), slab(k, sx + 40, 280, sx + 160, 292, -40, 40)]) },
      many('detail-chips', 'chip', STREAK, spray(k, Q(sx + 70, 112, zS), Q(-1, -0.1, 0.5), p * 30, { n: 14, reach: 60, spread: 0.3, fall: 26, size: 6, width: 10 })),
    ],
    vectors: [
      { from: k.at(230, a.y - R - 16, 0), to: k.at(290, a.y - R - 16, 0), kind: 'velocity', label: 'belt, 10–50 m/s' },
      { from: k.at(222, table + 50, 44), to: k.at(222, table + 18, 44), kind: 'force', label: 'F' },
      { from: k.at(sx + 130, 30, 0), to: k.at(sx + 70, 30, 0), kind: 'velocity' },
    ],
    labels: [
      label(k.at(190, yB - 10, Z), 'Support platen'),
      label(k.at(sx + sw, 52, 0), 'Cloth or film backing'),
      label(k.at(sx + sw, 72, 0), 'Make coat'),
      label(k.at(sx, 83, zS), 'Size coat'),
      label(k.at(sx + sw / 2, 172, zS + 16), 'Section of the belt in the cutting zone', 'dim'),
    ],
    viewDir: V(-0.16, 0.3, 0.94),
  };
}

// ───────────────────────────── honing ─────────────────────────────

export function honingBody(p: number, o: SolidOptions): Body {
  const { cx, R, yT, yB, LS, turnsPer, yAt, q, th, y, alpha } = honingFrame(p);
  const k = kit3d(1, cx, 160, o.cutaway);
  const w = kit3d(1, cx, 160, false);
  const swept = { a: Math.max(yT, yAt(0) - LS / 2), b: Math.min(yB, Math.max(yAt(Math.min(1, q)), y) + LS / 2) };
  // around the head: rear wall at sin a > 0 as in the drawing
  const at = (r: number, a: number) => ({ x: cx + r * Math.cos(a), z: -r * Math.sin(a) });
  const seg = (r0: number, r1: number, a: number, half: number) => [...linspace(-half, half, 5).map((e) => at(r1, a + e / r1)), ...linspace(half, -half, 3).map((e) => at(r0, a + e / r1))];
  const stones = [0, 1, 2, 3].map((i) => th + (i * TAU) / 4);
  const traces: TriangleMesh[] = [];
  if (o.cutaway) for (let g = 0; g < 4; g++) for (let gr = -1; gr <= 1; gr++) {
    let run: Px[] = [];
    const flush = () => { if (run.length > 1) traces.push(pipe(w, run, 0.42, 3)); run = []; };
    for (let s = Math.max(0, q - 5); s <= q; s += 1 / 26) {
      const phi = s * turnsPer * TAU + (g * TAU) / 4;
      const yy = yAt(s) + gr * LS * 0.36;
      if (Math.sin(phi) > 0.02 && yy > yT && yy < yB) run.push(Q(cx + (R - 0.6) * Math.cos(phi), yy, -(R - 0.6) * Math.sin(phi)));
      else flush();
    }
    flush();
  }
  const top = y - LS / 2;
  return {
    name: 'honing of a bore',
    parts: [
      { id: 'work', role: 'work', mesh: k.body({ hx: 132, hz: 104 }, rims(yB, yT, { r: R, floor: yB }), 'y', cx) },
      { id: 'honed', role: 'fresh', edges: false, mesh: k.turn(cx, quad(R - 0.4, swept.a, R + 0.2, swept.b), 96) },
      { id: 'traces', role: 'grit', edges: false, mesh: mergeMeshes(traces) },
      { id: 'fixture', role: 'frame', mesh: mergeMeshes([slab(w, cx - 150, yB, cx - 88, yB + 22, -112, o.cutaway ? 0 : 112), slab(w, cx + 88, yB, cx + 150, yB + 22, -112, o.cutaway ? 0 : 112)]) },
      { id: 'head', role: 'tool', mesh: turnAt(w, cx, 0, quad(0, top - 8, 40, y + LS / 2 + 8), true, 64) },
      { id: 'carriers', role: 'die', mesh: mergeMeshes(stones.map((a) => planPrism(w, seg(36, R - 11, a, 7), top + 2, y + LS / 2 - 2))) },
      { id: 'stones', role: 'wheel', mesh: mergeMeshes(stones.map((a) => planPrism(w, seg(R - 11, R - 0.4, a, 6), top, y + LS / 2))) },
      { id: 'joint', role: 'ram', edges: false, mesh: turnAt(w, cx, 0, linspace(0, Math.PI, 13).map((a) => P(11 * Math.sin(a), top - 18 - 11 * Math.cos(a))), true) },
      { id: 'rod', role: 'ram', mesh: turnAt(w, cx, 0, quad(0, -60, 9, top - 24), true) },
      { id: 'spindle', role: 'frame', mesh: turnAt(w, cx, 0, quad(10, -84, 34, -44), true) },
      { id: 'mark', role: 'insert', edges: false, mesh: planPrism(w, [at(14, th + 0.7), at(36, th + 0.62), at(36, th + 0.78)], top - 8.7, top - 8) },
      ...nozzleJet(w, 'oil', Q(cx - 96, -8, -34), Q(cx - 50, yT + 26, -34), p * 900, { r: 4, end: 6, body: 22, hose: Q(cx - 170, -44, -60) }),
    ],
    vectors: [
      { from: w.at(cx - 42, y, 0), to: w.at(cx - R + 4, y, 0), kind: 'force' },
      { from: w.at(cx + 42, y, 0), to: w.at(cx + R - 4, y, 0), kind: 'force' },
      { from: w.at(cx + 56, -20, 0), to: w.at(cx + 56, 22, 0), kind: 'velocity', label: 'stroke' },
      { from: w.at(cx + 56, 22, 0), to: w.at(cx + 56, -20, 0), kind: 'velocity' },
    ],
    labels: [
      ...(o.cutaway || top < yT - 4 ? [label(w.at(cx - R + 5, o.cutaway ? y + 18 : top + 2, 6), 'Expanding stones')] : []),
      ...(o.cutaway && q > 2 ? [label(w.at(cx + R * 0.72, yB - 26, -R * 0.7), `Crosshatch 2α = ${Math.round(2 * alpha)}°, holds oil`)] : []),
    ],
    viewDir: V(0.28, o.cutaway ? 0.4 : 0.62, 0.86),
  };
}

// ───────────────────────────── superfinishing ─────────────────────────────

export function superfinishingBody(p: number): Body {
  const { cy, R, turns, oscN, amp, x0, x1, feed, xs, wS, flat } = superfinishingFrame(p);
  const k = kit3d(1, 390, cy, false);
  const s = 170 + feed;
  const ang = turns * TAU;
  const traces = [-2, -1, 0, 1, 2].map((g) => {
    const pts: Px[] = [];
    for (let i = 0; i <= 84; i++) {
      const tt = turns - (i / 84) * 1.2;
      if (tt < 0) break;
      pts.push(onX(cy, 190 + (tt / 5) * 170 + amp * Math.sin(tt * oscN * TAU * 0.5) + g * 12, R + 0.15, (turns - tt) * TAU));
    }
    return pts.length > 1 ? pipe(k, pts, 0.5, 4) : EMPTY;
  });
  const arc = (r: number, a: number) => linspace(-a, a, 13).map((t) => P(r * Math.sin(t), cy - r * Math.cos(t)));
  // (z, y) outline of the stone: it has taken the shape of the cylinder
  const stone = [...arc(R + 0.2, 0.5), P(26, cy - R - 26), P(-26, cy - R - 26)];
  const along = (pts: { x: number; y: number }[], a: number, b: number) => translateMesh(rotateMesh(kit3d(1, 0, cy, false).plate(pts.map((q) => P(-q.x, q.y)), a - 390, b - 390), 'y', Math.PI / 2), 0, 0, 0);
  // contact detail: heights enlarged
  const [gx, gw, gy, H, zD] = [540, 190, 116, 22, 30];
  const peak = lerp(-H, H * 0.45, flat);
  const film = clamp((flat - 0.55) / 0.45, 0, 1) * 7;
  const shift = (z: number) => 11 * Math.sin(z * 0.09) + z * 0.5;
  const prof = (x: number, z: number) => gy + Math.max(H * rough(x - gx + shift(z - zD), 4), peak);
  const osc = 9 * Math.sin(turns * oscN * Math.PI);
  const low = gy + peak - film;
  return {
    name: 'superfinishing of a shaft',
    uncut: true,
    parts: [
      { id: 'finished', role: 'fresh', mesh: k.turnX(cy, disc(x0, s, R), 96) },
      { id: 'work', role: 'work', mesh: k.turnX(cy, disc(s, x1, R + 0.1), 96) },
      { id: 'traces', role: 'die2', edges: false, mesh: mergeMeshes(traces) },
      { id: 'chuck', role: 'frame', mesh: k.turnX(cy, disc(x0 - 44, x0 - 6, R + 22), 96) },
      { id: 'jaws', role: 'die', mesh: mergeMeshes([0, 1, 2].map((i) => bladeX(k, cy, x0 - 6, x0 + 16, R + 0.5, R + 18, ang + (i * TAU) / 3, 22))) },
      { id: 'centre', role: 'ram', mesh: k.turnX(cy, [P(x1 - 4, 0), P(x1 + 40, 0), P(x1 + 40, 15), P(x1 + 24, 15)]) },
      { id: 'tailstock', role: 'frame', mesh: slab(k, x1 + 34, cy - 28, x1 + 66, cy + 100, -28, 28) },
      { id: 'stone', role: 'wheel', mesh: along(stone, xs - wS / 2, xs + wS / 2) },
      { id: 'holder', role: 'tool', mesh: mergeMeshes([slab(k, xs - wS / 2 - 8, cy - R - 48, xs + wS / 2 + 8, cy - R - 26, -30, 30), k.rod('y', cy - R - 92, cy - R - 48, 9, { x: xs, z: 0 })]) },
      { id: 'oscillator', role: 'frame', mesh: slab(k, 190 + feed - 44, cy - R - 116, 190 + feed + 44, cy - R - 84, -30, 30) },
      ...nozzleJet(k, 'oil', Q(190 + feed + 66, cy - R - 54, 34), Q(190 + feed + 40, cy - R + 4, 22), p * 700, { r: 3, end: 5, body: 20 }),
      { id: 'detail-work', role: 'work', edges: false, mesh: field(k, linspace(gx, gx + gw, 78), linspace(-zD, zD, 16), prof, 190) },
      { id: 'detail-oil', role: 'fluid', edges: false, opacity: 0.55, tint: ['resin', 0.6], mesh: slab(k, gx + 0.5, low, gx + gw - 0.5, gy + H * 0.9, -zD + 0.5, zD - 0.5) },
      { id: 'detail-stone', role: 'wheel', mesh: slab(k, gx + osc + 6, 40, gx + gw + osc - 6, low, -zD, zD) },
      { id: 'detail-stand', role: 'frame', mesh: mergeMeshes([slab(k, gx - 10, 190, gx + gw + 10, 200, -zD - 10, zD + 10), slab(k, gx + 75, 200, gx + 115, 280, -18, 18), slab(k, gx + 35, 280, gx + 155, 290, -36, 36)]) },
    ],
    vectors: [
      { from: k.at(xs - 6, cy - R - 37, 46), to: k.at(xs - 50, cy - R - 37, 46), kind: 'velocity' },
      { from: k.at(xs + 6, cy - R - 37, 46), to: k.at(xs + 50, cy - R - 37, 46), kind: 'velocity' },
      { from: k.at(190 + feed, cy - R - 150, 0), to: k.at(190 + feed, cy - R - 120, 0), kind: 'force', label: 'light pressure' },
      { from: k.at(x1 - 14, cy - 26, R + 8), to: k.at(x1 - 14, cy + 26, R + 8), kind: 'velocity' },
    ],
    labels: [
      label(k.at(gx + gw / 2, 202, zD + 10), 'Contact detail (height × 1000)', 'dim'),
      label(k.at(gx + gw - 8, 62, zD), 'Fine-grained stone'),
      ...(film > 0.6 ? [label(k.at(gx + gw, low + film / 2, zD), 'Oil film')] : []),
    ],
    viewDir: V(-0.1, 0.34, 0.93),
  };
}
