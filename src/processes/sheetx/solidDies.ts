/** Cutting in dies in 3D: progressive, compound and transfer die, fine blanking, shaving, slitting (px of the drawings). */
import { carve, flat, turned } from '../../core/carve3d';
import type { Pt } from '../../core/geometry2d';
import { kit3d, ring, type Kit } from '../../core/kit3d';
import { DEG, clamp } from '../../core/numeric';
import { Q, ringZ, spoke, strip3d } from '../../core/parts3d';
import { V, hexa, label, post, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, rotateMesh, type SolidOptions, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { P } from '../../core/tech';
import { compoundPose, edgeProfile, fineBlankPose, progressivePose, ramp, shavingPose, slittingPose, smooth, transferPose } from './poses';
import { around, columns, cup3d, legs, plateY, ringY, springs } from './tools3d';

// ───────────────────────────── progressive die ─────────────────────────────

export function progressiveBody(p: number, o: SolidOptions): Body {
  const { pitch, strokes, wS, f, st, lastParted, front, down, yS, yP } = progressivePose(p);
  const k = kit3d(1, 380, 120, o.cutaway);
  const w = kit3d(1, 380, 120, false);
  const [Z, H, FLOOR] = [58, wS / 2, 232];
  const zf = o.cutaway ? 0 : Z;
  /** What has been cut out of the strip at the pitch position xc. */
  const cut = (j: number, xc: number): Pt[][] => [
    ...(f.done(j, 0) ? [ring(xc - 18, 0, 13)] : []),
    ...(f.done(j, 1) ? [-1, 1].map((s) => quad(xc + pitch / 2 - 14, Math.min(s * (H - 14), s * (H + 1)), xc + pitch / 2 + 14, Math.max(s * (H - 14), s * (H + 1)))) : []),
    ...(f.done(j, 2) ? [quad(xc + 8, -11, xc + 38, 11)] : []),
  ];
  /** Tongue of the lance: still joined to the strip on its left side. */
  const tongue = (xc: number): TriangleMesh => {
    const [a, b, z] = [xc + 7.9, xc + 37.4, o.cutaway ? 0 : 10.4];
    return hexa(k, [Q(a, yS + 4, -10.4), Q(a, yS + 4, z), Q(b, yS + 12, z), Q(b, yS + 12, -10.4)], [Q(a, yS, -10.4), Q(a, yS, z), Q(b, yS + 8, z), Q(b, yS + 8, -10.4)]);
  };
  const js = Array.from({ length: strokes }, (_, j) => j);
  const inStrip = js.filter((j) => !f.done(j, 3));
  const strip = flat(k, [quad(20, -H, front, H)], [...inStrip.flatMap((j) => cut(j, f.partX(j))), ...js.filter((j) => f.done(j, 3) && f.done(j, 1)).slice(-1).flatMap((j) => cut(j, f.partX(j)).slice(1, 3))], yS, yS + 4);
  const gone = Array.from({ length: lastParted + 1 }, (_, j) => {
    const since = clamp((f.advance - (j + 3) * pitch) / pitch, 0, 2);
    const x = f.partX(j) + 10 + 46 * since;
    // the finished part slides down the chute
    return { j, x, y: 40 * smooth(ramp(since, 0.25, 1.1)) };
  }).filter((q) => q.x < 800);
  const finished = gone.map(({ j, x, y }) => {
    const kk = kit3d(1, 380, 120 - y, o.cutaway);
    const holes = [...cut(j, x), ...[-1, 1].map((s) => quad(x - pitch / 2 - 14, Math.min(s * (H - 14), s * (H + 1)), x - pitch / 2 + 14, Math.max(s * (H - 14), s * (H + 1))))];
    const t = tongue(x);
    return mergeMeshes([flat(kk, [quad(x - pitch / 2, -H, x + pitch / 2 - 4, H)], holes, yS, yS + 4), { ...t, positions: t.positions.map((v, i) => (i % 3 === 1 ? v - y : v)) }]);
  });
  const lift = 9 * (1 - Math.min(1, down * 1.6));
  const punches: Pt[][] = [ring(st[0] - 18, 0, 12.4), ...[-1, 1].map((s) => quad(st[1] + pitch / 2 - 13.4, Math.min(s * (H - 13), s * (H + 8)), st[1] + pitch / 2 + 13.4, Math.max(s * (H - 13), s * (H + 8)))), quad(st[2] + 8.8, -10, st[2] + 37.2, 10), quad(st[3] - pitch / 2 - 3.4, -H - 4, st[3] - pitch / 2 + 3.4, H + 4)];
  const holes = (g: number): Pt[][] => [ring(st[0] - 18, 0, 13 + g), ...[-1, 1].map((s) => quad(st[1] + pitch / 2 - 14 - g, Math.min(s * (H - 14 - g), s * (H + 9)), st[1] + pitch / 2 + 14 + g, Math.max(s * (H - 14 - g), s * (H + 9)))), quad(st[2] + 7 - g, -11.6 - g, st[2] + 39 + g, 11.6 + g), quad(st[3] - pitch / 2 - 4 - g, -H - 6, st[3] - pitch / 2 + 4 + g, H + 6)];
  const slugs = down > 0.5 && f.punched > 0 ? ringSlug() : [];
  function ringSlug(): SolidPart[] {
    const y = yS + 6 + 26 * (down - 0.5);
    return [{ id: 'slugs', role: 'work', mesh: mergeMeshes([turnAt(k, st[0] - 18, 0, quad(0, y, 12.6, y + 4)), ...(f.punched > 1 ? (o.cutaway ? [-1] : [-1, 1]).map((s) => slab(k, st[1] + pitch / 2 - 13.6, y, st[1] + pitch / 2 + 13.6, y + 4, Math.min(s * (H - 13.6), s * H), Math.max(s * (H - 13.6), s * H))) : [])]) }];
  }
  const xz = [190, 300, 420].flatMap((x) => [-46, 46].map((z) => ({ x: x + 14, z })));
  return {
    name: 'progressive die',
    parts: [
      { id: 'strip', role: 'work', mesh: mergeMeshes([strip, ...inStrip.filter((j) => f.done(j, 2)).map((j) => tongue(f.partX(j)))]) },
      ...(finished.length ? [{ id: 'finished', role: 'fresh' as const, mesh: mergeMeshes(finished) }] : []),
      ...slugs,
      { id: 'die', role: 'die', mesh: mergeMeshes([plateY(k, 96, 536, Z, yS + 4, yS + 18, holes(0)), plateY(k, 96, 536, Z, yS + 18, yS + 40, [...holes(1.2).slice(0, 3), ...holes(1.2).slice(4)])]) },
      { id: 'die-shoe', role: 'frame', mesh: mergeMeshes([plateY(k, 78, 554, Z + 14, yS + 40, yS + 56, [...holes(3).slice(0, 3), ...holes(3).slice(4)]), slab(k, 78, yS + 56, 554, FLOOR, -Z - 14, -Z + 2), ...(o.cutaway ? [] : [slab(k, 78, yS + 56, 554, FLOOR, Z - 2, Z + 14)]), slab(k, 4, FLOOR, 790, FLOOR + 8, -Z - 34, Z + 34)]) },
      { id: 'punches', role: 'tool', mesh: mergeMeshes([flat(k, punches.filter((_, i) => i !== 3), [], yP - 44, yP), carve(k, [[P(st[2] + 8.8, yP - 44), P(st[2] + 37.2, yP - 44), P(st[2] + 37.2, yP + 6), P(st[2] + 8.8, yP - 3)]], [], -10, o.cutaway ? 0 : 10)]) },
      { id: 'punch-plate', role: 'frame', mesh: mergeMeshes([plateY(k, 90, 540, Z, yP - 66, yP - 44), turnAt(k, 316, 0, quad(0, yP - 110, 30, yP - 66))]) },
      { id: 'posts', role: 'ram', mesh: columns(k, [104, 526], Z - 10, 6, 20, yS + 8) },
      { id: 'springs', role: 'insert', edges: false, mesh: springs(k, xz, yP - 44, yS - 16 - lift, 6, 4, 1.3) },
      { id: 'stripper', role: 'die2', mesh: plateY(k, 118, 512, Z - 2, yS - 16 - lift, yS - 8 - lift, holes(0.4)) },
      { id: 'feed-rolls', role: 'tool', mesh: mergeMeshes([ringZ(k, P(44, yS - 15), 0, 15, -H - 4, o.cutaway ? 0 : H + 4), ringZ(k, P(44, yS + 19), 0, 15, -H - 4, o.cutaway ? 0 : H + 4)]) },
      { id: 'roll-marks', role: 'insert', edges: false, mesh: mergeMeshes([-1, 1].map((s) => spoke(w, P(44, s < 0 ? yS - 15 : yS + 19), 4, 13, (s * f.advance) / -15 / DEG, 2, o.cutaway ? 0 : H + 4, (o.cutaway ? 0 : H + 4) + 0.7))) },
      { id: 'feed-stand', role: 'frame', mesh: mergeMeshes([slab(k, 32, yS - 34, 56, FLOOR, -H - 18, -H - 6)]) },
      { id: 'chute', role: 'die2', mesh: mergeMeshes([carve(k, [[P(556, yS + 8), P(620, yS + 46), P(780, yS + 46), P(780, yS + 52), P(616, yS + 52), P(556, yS + 16)]], [], -H - 6, o.cutaway ? 0 : H + 6), slab(k, 640, yS + 52, 652, FLOOR, -H - 4, -H + 8), slab(k, 756, yS + 52, 768, FLOOR, -H - 4, -H + 8)]) },
    ],
    vectors: f.down <= 0.05 && p < 0.999 ? [{ from: k.at(64, yS - 40, 0), to: k.at(104, yS - 40, 0), kind: 'velocity' }] : [],
    labels: [
      label(k.at(150, yS - 12 - lift, zf ? Z - 2 : 0), 'Stripper'),
      label(k.at(500, yS + 30, zf), 'Die block'),
      label(k.at(440, yP - 55, zf), 'Punch plate'),
      ...(gone.length ? [label(k.at(gone[0].x + 30, yS + 1 + gone[0].y, zf ? H : 0), 'Finished parts')] : []),
    ],
    viewDir: V(0.24, 0.42, 0.87),
  };
}

// ───────────────────────────── compound die ─────────────────────────────

export function compoundDieBody(p: number, o: SolidOptions): Body {
  const { x0, yS, t, Ro, Ri, c, up, yU, done, sY, slugY, blow, washerY, knock, down } = compoundPose(p);
  const k = kit3d(1, 270, 170, o.cutaway);
  const FLOOR = 372;
  const zf = o.cutaway ? 0 : 1;
  const wide = Ro + 26;
  const rods = around(k, x0, 58, 4, Math.PI / 4);
  const washer = ringY(k, x0 - blow, Ri, Ro, washerY, washerY + t);
  const xT = x0 - 330;
  return {
    name: 'inverted compound die',
    parts: [
      { id: 'strip', role: 'work', mesh: mergeMeshes([flat(k, [quad(x0 - 210, -wide, x0 + 210, wide)], [ring(x0, 0, Ro, 96)], sY, sY + t), ...(done ? [] : [washer])]) },
      ...(done ? [{ id: 'washer', role: 'fresh' as const, mesh: washer }] : []),
      { id: 'slug', role: 'work', mesh: ringY(k, x0, 0, Ri, Math.min(slugY, FLOOR - 10 - t), Math.min(slugY, FLOOR - 10 - t) + t, 48) },
      { id: 'blanking-punch', role: 'tool', mesh: turned(k, x0, [[P(Ri + c, yS + t), P(Ro - c, yS + t), P(Ro - c, 262), P(Ri + c + 5, 262)]]) },
      { id: 'die-shoe', role: 'frame', mesh: mergeMeshes([plateY(k, x0 - 180, x0 + 180, 150, 262, 290, [ring(x0, 0, Ri + 8)]), slab(k, x0 - 170, 290, x0 - 120, FLOOR, -140, zf ? 140 : 0), slab(k, x0 + 120, 290, x0 + 170, FLOOR, -140, zf ? 140 : 0), slab(k, xT - 110, FLOOR, x0 + 220, FLOOR + 10, -160, 160)]) },
      { id: 'springs', role: 'insert', edges: false, mesh: springs(k, around(k, x0, 134, 8, Math.PI / 8), sY + t + 14, 262, 10, 5, 2) },
      { id: 'stripper', role: 'die2', mesh: ringY(k, x0, Ro + 6, 168, sY + t, sY + t + 14) },
      { id: 'blanking-die', role: 'die', mesh: ringY(k, x0, Ro + 0.5, 168, yU - 62, yU) },
      { id: 'piercing-punch', role: 'brass', mesh: ringY(k, x0, 0, Ri - 0.4, yU - 62, yU, 48) },
      { id: 'knock-out', role: 'ram', mesh: mergeMeshes([ringY(k, x0, Ri + 2, Ro - 2, knock - 16, knock), ...rods.map((q) => post(k, q.x, q.z, 4.5, yU - 62, knock - 16))]) },
      { id: 'upper-shoe', role: 'frame', mesh: mergeMeshes([ringY(k, x0, 0, 178, yU - 88, yU - 62), ringY(k, x0, 0, 34, yU - 150, yU - 88, 48)]) },
      { id: 'tray', role: 'die2', mesh: mergeMeshes([slab(k, xT - 104, yS - 34 + 56 - 70 + 5 + t + 1, x0 - 224, yS - 34 + 56 - 70 + 5 + t + 7, -Ro - 12, zf ? Ro + 12 : 0), ...[xT - 80, x0 - 252].map((x) => slab(k, x, yS - 23, x + 14, FLOOR, -Ro - 6, -Ro + 8))]) },
    ],
    vectors: down > 0 && up === 0 ? [{ from: k.at(x0 + 70, yU - 150, 0), to: k.at(x0 + 70, yU - 96, 0), kind: 'force' }] : [],
    labels: [
      label(k.at(x0 + 140, yU - 34, zf ? 90 : 0), 'Blanking die (outer edge)'),
      ...(o.cutaway ? [label(k.at(x0 + Ri - 6, yU - 40, 0), 'Piercing punch (hole)'), label(k.at(x0 - 66, knock - 8, 0), 'Knock-out')] : []),
      label(k.at(x0 + 60, 232, zf ? 66 : 0), 'Blanking punch, also the piercing die'),
      label(k.at(x0 - 140, sY + t + 8, zf ? 88 : 0), 'Spring stripper'),
    ],
    viewDir: V(0.2, 0.36, 0.91),
  };
}

// ───────────────────────────── transfer die ─────────────────────────────

export function transferDieBody(p: number, o: SolidOptions): Body {
  const { u, press, up, grip, down, X, yD, yB, t, PIN, CLEAR, D0, d1, d2, h2, Ds, cupPath, redrawnPath, travel, slug, pierced, carry, lifted, h, flange, dies, punches, seen, leave, enter } = transferPose(p);
  const k = kit3d(1, 370, 170, o.cutaway);
  const FLOOR = 366;
  const zf = o.cutaway ? 0 : 60;
  const cup = (x: number, y: number, d: number, hh: number, fl = 0, hole = 0) => cup3d(k, x, cupPath(y, d, hh, fl, hole), t);
  const parts3 = [
    h < 0.3 ? ringY(k, X[0], 0, D0 / 2, yD - t / 2, yD + t / 2) : cup(X[0] + carry, lifted(0) + CLEAR * down, d1, h, flange),
    up > 0 ? cup(X[1] + carry, lifted(1) + (h2 + CLEAR) * down, d2, h2) : cup3d(k, X[1], redrawnPath(clamp(travel(1), 0, h2)), t),
    cup(X[2] + carry, lifted(2) + (CLEAR + yB - t / 2 - yD) * down, d2, h2, 0, pierced ? 12 : 0),
    ...(u < 0.62 ? [cup(X[3] + leave, yB - t / 2 - h2, d2, h2, 0, 12)] : []),
    ...(u > 0.74 ? [ringY(k, X[0] - enter, 0, D0 / 2, yD - t / 2, yD + t / 2)] : []),
  ];
  // the feed bar goes back to its first place behind the dies while the press works
  const bar = u < 0.5 ? 170 * (1 - smooth(ramp(u, 0.04, 0.46))) : carry;
  const off = -78 * (1 - smooth(seen));
  const railY = yD - 29;
  const fingers = [0, 1, 2].flatMap((i) => ([1, -1] as const).map((s) => {
    const x = X[i] + bar + s * (Ds[i] / 2 + t / 2 + 8 + 12 * (1 - grip));
    return mergeMeshes([slab(k, x - 8, railY - 5, x + 8, railY + 5, -112, -14 + off), slab(k, x - 8, railY - 5, x + 8, railY + 5, -14 + off, 8 + off)]);
  }));
  const yT = 14 + press * 60;
  return {
    name: 'transfer die',
    parts: [
      { id: 'parts', role: 'work', mesh: mergeMeshes(parts3) },
      ...(pierced && slug < FLOOR - 10 ? [{ id: 'slug', role: 'work' as const, mesh: ringY(k, X[2], 0, 11, slug, slug + t, 32) }] : []),
      { id: 'dies', role: 'die', mesh: mergeMeshes(dies.map(({ R }, i) => k.body({ hx: 72, hz: 72 }, [{ y: yB, r: R }, { y: yB }, { y: yD + t / 2 }, { y: yD + t / 2, r: R + 5 }, { y: yD + t / 2 + 4, r: R }], 'y', X[i]))) },
      { id: 'pads', role: 'brass', mesh: mergeMeshes(dies.map(({ R, y, inner }, i) => ringY(k, X[i], inner, R - 1, y, y + 8))) },
      { id: 'pins', role: 'ram', mesh: mergeMeshes(dies.flatMap(({ R, y }, i) => around(k, X[i], R - 8, 4, Math.PI / 4).map((q) => post(k, q.x, q.z, 3, y + 8, yB + 26)))) },
      { id: 'pierce-die', role: 'tool', mesh: ringY(k, X[2], 13, dies[2].R - 14, dies[2].rest + 8, yB) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([plateY(k, 30, 790, 92, yB, yB + 14, [ring(X[2], 0, 14)]), legs(k, 40, 780, 84, yB + 14, FLOOR, 16), slab(k, 10, FLOOR, 810, FLOOR + 8, -124, 110)]) },
      { id: 'punches', role: 'tool', mesh: mergeMeshes(punches.map(({ R, y }, i) => (i === 2 ? ringY(k, X[i], 11.4, R, y - 100, y - 56) : k.turn(X[i], [P(0, yT + 22), P(R, yT + 22), P(R, y - 5), P(R - 5, y), P(0, y)])))) },
      { id: 'pierce-pin', role: 'brass', mesh: ringY(k, X[2], 0, 11, yT + 22, punches[2].y + PIN, 40) },
      { id: 'slide', role: 'ram', mesh: mergeMeshes([slab(k, 46, yT, 534, yT + 22, -70, o.cutaway ? 0 : 70), slab(k, 268, yT - 40, 312, yT, -22, o.cutaway ? 0 : 22)]) },
      { id: 'guides', role: 'frame', mesh: mergeMeshes([44, 536].map((x) => slab(k, x - 12, -34, x + 12, yB, -118, -94))) },
      { id: 'fingers', role: 'insert', mesh: mergeMeshes(fingers) },
      { id: 'feed-bar', role: 'ram', mesh: slab(k, 20, railY - 8, 720, railY + 8, -124, -112) },
      { id: 'feed-table', role: 'die2', mesh: mergeMeshes([slab(k, -140, yD + t / 2 + 0.6, 44, yD + t / 2 + 8, -70, zf ? 70 : 0), slab(k, -126, yD + t / 2 + 8, -112, FLOOR, -66, -52), slab(k, 6, yD + t / 2 + 8, 20, FLOOR, -66, -52), slab(k, 790, yB, 850, yB + 8, -60, zf)]) },
    ],
    vectors: u > 0.62 && u < 0.92 ? [{ from: k.at(330, 70, 0), to: k.at(420, 70, 0), kind: 'velocity' }] : press > 0.02 && u < 0.28 ? [{ from: k.at(580, 20, 0), to: k.at(580, 80, 0), kind: 'force' }] : [],
    labels: [
      ...['1  Draw', '2  Redraw', '3  Pierce'].map((s, i) => label(k.at(X[i], yB - 20, zf ? 72 : 0), s)),
      label(k.at(X[3], yB + 7, zf ? 92 : 0), 'Finished'),
    ],
    viewDir: V(0.2, 0.4, 0.9),
  };
}

// ───────────────────────────── fine blanking ─────────────────────────────

/** Block with a sheared edge, turned towards the viewer; the torn part of the edge is rough. */
function edgeBlock(k: Kit, id: string, x: number, y: number, T: number, fine: boolean, role: SolidPart['role'] = 'work'): SolidPart[] {
  const pr = fine ? [P(x + 30, y), P(x + 30, y + T)] : edgeProfile(x + 30, y, T, 1, false);
  const face = (m: TriangleMesh) => rotateMesh(m, 'y', -52 * DEG, k.at(x, y, 0));
  return [
    { id, role, mesh: face(carve(k, [[P(x - 34, y), ...pr, P(x - 34, y + T)]], [], -44, 44)) },
    ...(fine ? [] : [{ id: `${id}-torn`, role: 'sand' as const, tint: ['work', 0.45] as [SolidPart['role'], number], edges: false, mesh: face(strip3d(k, pr.slice(3, 7), 1.6, -44.2, 44.2)) }]),
  ];
}

/** Rack for the two blocks. */
const edgeStand = (k: Kit, x: number, y0: number, a: number, c: number, floor: number): TriangleMesh =>
  mergeMeshes([slab(k, x - 46, a, x + 46, a + 7, -46, 46), slab(k, x - 46, c, x + 46, c + 7, -46, 46), ...[-46, 34].map((d) => slab(k, x + d, y0, x + d + 12, floor, -58, -46))]);

export function fineBlankingBody(p: number, o: SolidOptions): Body {
  const { at, t, yS, half, c, x0, eC, hb, vr, dy, yPunch, cpTop, eject, fineTl } = fineBlankPose(p);
  const k = kit3d(1, 360, 170, o.cutaway);
  const [R, xv, FLOOR] = [178, half + 24, 330];
  const zf = o.cutaway ? 0 : 1;
  const ex = 590;
  return {
    name: 'fine blanking in a triple-action press',
    parts: [
      { id: 'sheet', role: 'work', mesh: turned(k, x0, [[P(R, yS), P(xv + 7, yS), P(xv, yS + vr), P(xv - 7, yS), P(half + c, yS), P(half + c, yS + t), P(R, yS + t)]]) },
      { id: 'blank', role: 'fresh', mesh: ringY(k, x0, 0, half, yS + dy, yS + dy + t) },
      { id: 'die', role: 'die', mesh: ringY(k, x0, half + c, R, yS + t, 290) },
      { id: 'v-ring', role: 'tool', mesh: turned(k, x0, [[P(half + c + 1, hb - 40), P(R, hb - 40), P(R, hb), P(xv + 7, hb), P(xv, hb + 7), P(xv - 7, hb), P(half + c + 1, hb)]]) },
      { id: 'counter-punch', role: 'ram', mesh: ringY(k, x0, 0, half - 1, cpTop, 322) },
      { id: 'punch', role: 'mandrel', mesh: ringY(k, x0, 0, half, yPunch - 150, yPunch) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([ringY(k, x0, half + 6, R + 12, 290, FLOOR), slab(k, x0 - R - 40, FLOOR, 700, FLOOR + 10, -R - 20, zf ? R + 20 : 70)]) },
      ...edgeBlock(k, 'rough-edge', ex, 62, 74, false),
      ...edgeBlock(k, 'fine-edge', ex, 206, 74, true, 'fresh'),
      { id: 'edge-stand', role: 'frame', mesh: edgeStand(k, ex, 62, 136, 280, FLOOR) },
    ],
    vectors: [
      ...(eC > 0.6 && eject === 0 ? [{ from: k.at(x0 + 140, hb - 82, 0), to: k.at(x0 + 140, hb - 44, 0), kind: 'force' as const }, { from: k.at(x0 - 140, hb - 82, 0), to: k.at(x0 - 140, hb - 44, 0), kind: 'force' as const }] : []),
      ...(fineTl.u(p, 'support') > 0.5 && eject === 0 && o.cutaway ? [{ from: k.at(x0, 306, 4), to: k.at(x0, 262, 4), kind: 'force' as const }] : []),
      ...(at.name === 'blank' ? [{ from: k.at(x0 + 40, yPunch - 200, 0), to: k.at(x0 + 40, yPunch - 154, 0), kind: 'force' as const }] : []),
    ],
    labels: [
      label(k.at(x0 + xv + 24, hb - 20, zf ? 110 : 0), 'V-ring (stinger)'),
      ...(o.cutaway ? [label(k.at(x0 - 50, 276, 0), 'Counter-punch')] : []),
      label(k.at(ex + 20, 62 + 16, 24), 'Conventional'),
      label(k.at(ex + 20, 206 + 16, 24), 'Fine blanked'),
    ],
    viewDir: V(0.3, 0.36, 0.88),
  };
}

// ───────────────────────────── shaving ─────────────────────────────

export function shavingBody(p: number): Body {
  const { t, yD, xd, z, app, yT, part, L, chip } = shavingPose(p);
  const k = kit3d(1, 370, 180, false);
  const [Z, FLOOR] = [62, 330];
  const ex = 640;
  const xl = 100;
  const body = part.map((q) => P(Math.max(xl, q.x), q.y));
  return {
    name: 'shaving at one edge of the part',
    uncut: true,
    parts: [
      { id: 'part', role: 'work', mesh: carve(k, [body], [], -Z, Z) },
      ...(L > 2 ? [{ id: 'chip', role: 'chip' as const, mesh: strip3d(k, chip, 6.6, -Z, Z) }, { id: 'shaved', role: 'fresh' as const, edges: false, mesh: slab(k, xd - 2, yD + 0.5, xd + 0.35, Math.min(yT + t, 300), -Z - 0.3, Z + 0.3) }] : []),
      { id: 'die', role: 'tool', mesh: carve(k, [[P(xd + 0.5, yD), P(xd + 150, yD), P(xd + 150, 300), P(xd + 5, 300), P(xd + 0.5, yD + 26)]], [], -Z - 14, Z + 14) },
      { id: 'punch', role: 'die2', mesh: slab(k, xl, yT - 90 - app * 40, xd - 3, yT - app * 40, -Z, Z) },
      { id: 'ram', role: 'ram', mesh: slab(k, 150, yT - 160 - app * 40, 270, yT - 90 - app * 40, -34, 34) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([slab(k, xd + 5, 300, xd + 150, FLOOR, -Z - 14, Z + 14), slab(k, xl - 30, FLOOR, 720, FLOOR + 10, -Z - 40, Z + 30)]) },
      ...edgeBlock(k, 'before', ex, 74, 70, false),
      ...edgeBlock(k, 'after', ex, 216, 70, true, 'fresh'),
      { id: 'edge-stand', role: 'frame', mesh: edgeStand(k, ex, 74, 144, 286, FLOOR) },
    ],
    vectors: z > 0 && p < 0.8 ? [{ from: k.at(210, yT - 226, 0), to: k.at(210, yT - 166, 0), kind: 'force' }] : [],
    labels: [
      label(k.at(xd + 40, yD, Z), 'Cutting edge of the shaving die'),
      ...(L > 8 ? [label(k.at(xd - 6, Math.min(286, yT + t - 5), Z), 'Shaved, square edge')] : []),
      label(k.at(ex, 74, 20), 'As blanked'),
      label(k.at(ex, 216, 20), 'After shaving'),
    ],
    viewDir: V(0.42, 0.36, 0.83),
  };
}

// ───────────────────────────── slitting ─────────────────────────────

export function slittingBody(p: number): Body {
  const { w, xK, travel, head, r, xe, yc, a, ov } = slittingPose(p);
  const k = kit3d(1, 340, yc, false);
  const H = w / 2;
  const FLOOR = yc + 104;
  const th = 4; // the sheet is drawn thinner than on the sheet, so that the overlap of the knives stays in sight
  const [xU, xR] = [70, xe + 20];
  const yCoil = yc + 34;
  const rU = Math.sqrt(46 ** 2 - (travel * th) / Math.PI);
  const wound = Math.max(0, head - xe);
  const rc = Math.sqrt(26 ** 2 + (wound * th) / Math.PI);
  const h = Math.min(head, xe);
  const knives = [1, 2, 3].map((q) => -H + (q * w) / 4);
  const topY = (x: number, s: number) => yc + (x > xK ? (s % 2 ? 1 : -1) * 1.6 * smooth(ramp(x, xK, xK + 50)) : 0);
  const strips = [0, 1, 2, 3].flatMap((s) => {
    if (head <= xK + 1) return [];
    const sp = (x: number) => (x - xK) * 0.03 * (s - 1.5);
    const xs = Array.from({ length: 13 }, (_, i) => xK + ((h - xK) * i) / 12);
    const z0 = -H + (s * w) / 4;
    // down to the coil, which grows by what has been wound up
    const y = (x: number) => topY(x, s) + (yCoil - rc - yc) * smooth(ramp(x, 480, xe));
    return xs.slice(1).map((x, i) => {
      const x1 = xs[i];
      const c = (q: number, yy: number, e: number) => Q(q, y(q) + yy, z0 + (e ? w / 4 - 0.8 : 0.8) + sp(q));
      return hexa(k, [c(x1, th / 2, 0), c(x, th / 2, 0), c(x, th / 2, 1), c(x1, th / 2, 1)], [c(x1, -th / 2, 0), c(x, -th / 2, 0), c(x, -th / 2, 1), c(x1, -th / 2, 1)]);
    });
  });
  const disc = (y: number, z: number, rr: number, d: number) => ringZ(k, P(xK, y), 0, rr, z - d, z, { seg: 64 });
  const [yU, yL] = [yc - r + ov, yc + r - ov];
  const gaps = [[-H - 14, knives[0] - 5], [knives[0] + 5, knives[1] - 5], [knives[1] + 5, knives[2] - 5], [knives[2] + 5, H + 14]];
  const marks = (c: Pt, rr: number, deg: number, z: number) => spoke(k, c, rr * 0.42, rr * 0.86, deg, 3, z, z + 0.7);
  const Zs = H + 44;
  return {
    name: 'rotary slitting line',
    uncut: true,
    parts: [
      { id: 'sheet', role: 'work', mesh: mergeMeshes([slab(k, xU, yc - th / 2, Math.min(head, xK), yc + th / 2, -H, H)]) },
      { id: 'coil', role: 'work', mesh: ringZ(k, P(xU, yc + rU - th / 2), 14, rU, -H, H, { seg: 72 }) },
      ...(strips.length ? [{ id: 'strips', role: 'fresh' as const, edges: false, mesh: mergeMeshes(strips) }] : []),
      ...(wound > 0 ? [{ id: 'wound', role: 'fresh' as const, mesh: mergeMeshes([0, 1, 2, 3].map((s) => { const sp = (xe - xK) * 0.03 * (s - 1.5); return ringZ(k, P(xe, yCoil), 26, rc, -H + (s * w) / 4 + 0.8 + sp, -H + ((s + 1) * w) / 4 - 0.8 + sp, { seg: 64 }); })) }] : []),
      { id: 'knives', role: 'insert', mesh: mergeMeshes(knives.flatMap((z) => [disc(yU, z, r, 4), disc(yL, z + 4.4, r, 4)])) },
      { id: 'spacers', role: 'rubber', mesh: mergeMeshes(gaps.flatMap(([z0, z1]) => [ringZ(k, P(xK, yU), 8, r - 7, z0, z1), ringZ(k, P(xK, yL), 8, r - 7, z0, z1)])) },
      { id: 'arbors', role: 'ram', mesh: mergeMeshes([yU, yL].map((y) => ringZ(k, P(xK, y), 0, 8, -Zs, H + 26, { seg: 32 }))) },
      { id: 'reels', role: 'ram', mesh: mergeMeshes([ringZ(k, P(xe, yCoil), 0, 26, -Zs, H + 18), ringZ(k, P(xU, yc + rU - th / 2), 0, 14, -Zs, H + 12)]) },
      { id: 'marks', role: 'die2', edges: false, mesh: mergeMeshes([marks(P(xK, yU), r - 7, -a / DEG, H + 14), marks(P(xK, yL), r - 7, a / DEG, H + 14), marks(P(xe, yCoil), 26, wound / 26 / DEG, H + 18), marks(P(xU, yc + rU - th / 2), rU, -travel / 40 / DEG, H)]) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([slab(k, xK - 24, yU - 24, xK + 24, FLOOR, -Zs - 14, -Zs), slab(k, xe - 20, yCoil - 20, xe + 20, FLOOR, -Zs - 14, -Zs), slab(k, xU - 20, yc + 20, xU + 20, FLOOR, -Zs - 14, -Zs), slab(k, 20, FLOOR, xR + 40, FLOOR + 10, -Zs - 24, H + 40)]) },
      { id: 'table', role: 'die2', mesh: mergeMeshes([slab(k, 170, yc + th / 2 + 0.8, xK - 44, yc + 9, -H - 6, H + 6), slab(k, 186, yc + 9, 198, FLOOR, -H, -H + 12), slab(k, 186, yc + 9, 198, FLOOR, H - 12, H), slab(k, xK - 68, yc + 9, xK - 56, FLOOR, -H, -H + 12), slab(k, xK - 68, yc + 9, xK - 56, FLOOR, H - 12, H)]) },
    ],
    vectors: [{ from: k.at(200, yc - 26, 0), to: k.at(256, yc - 26, 0), kind: 'velocity' }],
    labels: [
      label(k.at(xK - 20, yU - 18, knives[2]), 'Slitting knives'),
      label(k.at(xe + 4, yCoil - 14, H + 18), 'Recoiler'),
      ...(head > xK + 120 ? [label(k.at(xK + 90, yc, H + 2), '4 strips')] : []),
    ],
    viewDir: V(0.42, 0.5, 0.76),
  };
}
