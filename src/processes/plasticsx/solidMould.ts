/**
 * 3D scenes of the polymer processes with a closed mould: plunger injection, insert moulding, RIM, injection blow moulding,
 * rotational moulding, transfer moulding and potting. The calculated plane flows get the depth of their cavity.
 */
import type { Pt } from '../../core/geometry2d';
import { band, kit3d, type Kit } from '../../core/kit3d';
import { lerp, linspace } from '../../core/numeric';
import { BALL, EMPTY, Q, STREAK, carried, heaterBands3d, hopper3d, many, pellets, pipe, ringZ, rounded, splitMould, spoke, tank } from '../../core/parts3d';
import { V, bar, bladeX, cutLoops, disc, label, liquidBody, pocketBlock, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, type SolidOptions, type SolidPart, type SolidVector, type TriangleMesh } from '../../core/solid3d';
import { P, TAU, hash, mod } from '../../core/tech';
import insertFlow from '../flow/liquid/insert.json';
import pottingFlow from '../flow/liquid/potting.json';
import rimFlow from '../flow/liquid/rim.json';
import transferFlow from '../flow/liquid/transfer.json';
import twinFlow from '../flow/liquid/twinMould.json';
import { liquidAt } from '../flow/liquid';
import { throatRing } from '../plastics/solid';
import { injBlowFrame, insertFrame, plungerFrame, pottingFrame, ramp, rimFrame, rotoFrame, smooth, transferFrame } from './frames';

/** Melt that becomes solid polymer, u = 0..1. */
export const cooling = (u: number): Pick<SolidPart, 'role' | 'tint'> => (u >= 0.999 ? { role: 'work' } : u <= 0.001 ? { role: 'polymelt' } : { role: 'polymelt', tint: ['work', u] });
/** Resin that cures. */
export const curing = (u: number): Pick<SolidPart, 'role' | 'tint'> => ({ role: 'resin', tint: ['polymelt', 0.55 * u] });
/** Bores along z that end in the section plane. */
const bores = (k: Kit, pts: readonly Pt[], r: number, d: number): TriangleMesh => mergeMeshes(pts.map((q) => k.rod('z', -d, k.half ? 0.35 : d, r, q)));
/** What lies in the section stands back a little, so that it never fights with the face of the mould. */
const BACK = 0.35;
const face = (k: Kit, d: number) => (k.half ? -BACK : d);
const same = <T extends Pt>(pts: readonly T[], dx: number, dy = 0) => pts.map((q) => P(q.x + dx, q.y + dy));

// ───────────────────────────── plunger injection ─────────────────────────────

export function plungerBody(p: number, o: SolidOptions): Body {
  const { inj, back, eject, cool, xPl, y, stroke, xP, fill, cav, dxM, under, runner, runnerDx, xB, barrel, o: opened } = plungerFrame(p);
  const k = kit3d(1, 380, 160, o.cutaway);
  const w = kit3d(1, 380, 160, false);
  const [D, dc, dr] = [50, 20, 4.5];
  const mat = cooling(smooth(cool));
  const floor = 262;
  const upper = barrel.map((q) => P(q.x, y - q.y));
  const loops = inj > 0 && inj < 1 ? liquidAt(twinFlow, inj) : [];
  const both = [...loops, ...loops.map((l) => l.map(under))];
  const range = (l: readonly Pt[]): [number, number] => [Math.min(...l.map((q) => q.y)), Math.max(...l.map((q) => q.y))];
  // the three kinds of moulds as sections standing in front, opening with the machine
  const [mz, my] = [150, -36];
  const o3 = opened;
  const ty = 238;
  const B = (x: number, yy: number, ww: number, h: number, front = 0, d = 34) => slab(w, x, yy + my, x + ww, yy + h + my, mz - d, mz + front);
  const t2 = 96;
  const model = {
    a: [B(t2 - 46 - 20 * o3, ty - 24, 40, 70), B(340 - 56 - 26 * o3, ty - 24, 36, 70), B(340 + 18 + 14 * o3, ty - 24, 34, 70), B(610 - 54 - 22 * o3, ty - 24, 40, 70)],
    b: [B(t2, ty - 24, 46, 70), B(340 - 20 - 8 * o3, ty - 24, 22, 70), B(610 - 12, ty - 24, 66, 70)],
    part: [
      ...[ty - 12, ty + 18].flatMap((yy) => [B(t2 - 14 - 11 * o3, yy, 8, 16, 0.8, 18), B(340 - 28 - 22 * o3, yy, 8, 16, 0.8, 18), B(610 - 22 - 12 * o3, yy, 8, 16, 0.8, 18)]),
      // cold runners
      B(t2 - 7.5 - 11 * o3, ty - 4, 3, 30, 0.9, 3), B(t2 - 6 - 11 * o3, ty + 9.2, 46, 3.6, 0.9, 3),
      B(340 + 2 + 2 * o3, ty - 4, 4, 30, 0.9, 3), B(340 - 16 + 2 * o3, ty - 5.1, 20, 2.2, 0.9, 3), B(340 - 16 + 2 * o3, ty + 24.9, 20, 2.2, 0.9, 3), B(340 + 4 + 2 * o3, ty + 9.2, 42, 3.6, 0.9, 3),
    ],
    hot: [B(610 + 12.8, ty - 4, 4.5, 30, 1.6, 3), B(610 - 12, ty - 5.3, 27, 2.6, 1.6, 3), B(610 - 12, ty + 24.7, 27, 2.6, 1.6, 3), B(610 + 15, ty + 8.8, 39, 4.5, 1.6, 3)],
  };
  const vectors: SolidVector[] = [];
  if (p > 0.1 && p < 0.36) vectors.push({ from: k.at(740, y), to: k.at(698, y), kind: 'force' });
  if (opened > 0.05 && opened < 0.95) vectors.push({ from: k.at(150 + dxM + (back < 0.5 ? 20 : -20), 12, 0), to: k.at(150 + dxM + (back < 0.5 ? -20 : 20), 12, 0), kind: 'velocity' });
  return {
    name: 'plunger injection machine',
    parts: [
      { id: 'mould-moving', role: 'die', mesh: mergeMeshes([
        pocketBlock(k, 122 + dxM, 30, xPl + dxM, 178, D, [
          ...cav.map((c) => ({ pts: same(c, dxM), d: dc, right: range(c) })),
          { pts: quad(125 + dxM, 50, 157 + dxM, 158), d: 30 },
        ]),
        k.box(96 + dxM, 22, 122 + dxM, 186, D + 8),
      ]) },
      { id: 'ejector', role: 'ram', mesh: mergeMeshes([k.box(126 + dxM + eject, 54, 134 + dxM + eject, 154, 28), ...[60, 146].map((yy) => w.rod('x', 134 + dxM + eject, 218 + dxM + eject, 2.4, { y: yy }))]) },
      { id: 'mould-fixed', role: 'die2', mesh: mergeMeshes([
        pocketBlock(k, xPl, 30, xPl + 64, 178, D, [{ pts: cutLoops([runner], 'x', xPl + 64, 'low')[0], d: dr, left: [76, 132], right: [98.6, 109.4] }]),
        k.box(xPl + 64, 22, xPl + 82, 97.5, D + 8), k.box(xPl + 64, 110.5, xPl + 82, 186, D + 8),
      ]) },
      { id: 'cooling', role: 'fluid', opacity: 0.9, mesh: bores(k, [46, 78, 130, 162].map((yy) => P(178 + dxM, yy)), 3.6, D - 4) },
      { id: 'melt', ...mat, edges: false, mesh: inj > 0 && inj < 1
        ? mergeMeshes([liquidBody(k, cutLoops(both, 'x', xPl, 'low'), -dc + 0.2, face(k, dc - 0.2)), liquidBody(k, cutLoops(both, 'x', xPl, 'high'), -dr + 0.2, face(k, dr - 0.2)), inj > 0.3 ? slab(k, 256, y - 1.6, 330, y + 1.6, -dr + 0.2, face(k, dr - 0.2)) : EMPTY])
        : inj >= 1 && p < 0.95 ? mergeMeshes([k.prism(same(runner, runnerDx), dr - 0.2), ...cav.map((c) => k.prism(same(c, dxM + eject), dc - 0.2))]) : EMPTY },
      { id: 'barrel', role: 'die', mesh: mergeMeshes([
        k.turnX(y, upper.map((q) => P(Math.min(q.x, 528), q.y))),
        throatRing(k, y, 21, 34, 528, 564, 14),
        k.turnX(y, disc(564, 600, 34, 21)),
      ]) },
      { id: 'barrel-melt', role: 'polymelt', edges: false, mesh: k.turnX(y, [P(xB + 2, 0), P(xB + 2, 4.8), P(xB + 22, 5.8), P(xB + 40, 20.8), P(476, 20.8), P(476, 0)]) },
      many('pellets', 'work', BALL, pellets(k, 470, xP - 1, y, 21, 1, -stroke * (inj - back) + 200, 150, 2.6, 3)),
      { id: 'torpedo', role: 'tool', mesh: w.turnX(y, [P(xB + 46, 0), P(xB + 66, 15), P(xB + 106, 15), P(xB + 126, 0)], 56) },
      { id: 'torpedo-fins', role: 'tool', mesh: mergeMeshes([0, TAU / 3, (2 * TAU) / 3].filter((a) => !o.cutaway || Math.sin(a) < 0.1).map((a) => bladeX(w, y, xB + 76, xB + 92, 13, 20.9, a, 4))) },
      { id: 'heaters', role: 'copper', mesh: heaterBands3d(k, xB + 30, xB + 150, y, 34, 4, 5) },
      { id: 'plunger', role: 'ram', mesh: w.turnX(y, disc(xP, xP + 130, 20.4)) },
      { id: 'cylinder', role: 'frame', mesh: k.turnX(y, disc(600, 672, 42, 20.8)) },
      ...hopper3d(k, 'hopper', 546, y - 33, 58, 54, p * 2),
      { id: 'bed', role: 'frame', mesh: mergeMeshes([k.box(40, 194, 700, 208, D + 10), k.box(70, 208, 130, floor, D), k.box(600, 208, 660, floor, D), k.box(xPl, 178, xPl + 82, 194, D), k.box(610, 142, 660, 194, 24), ...[-1, 1].filter((s) => s < 0 || !k.half).map((s) => slab(k, 60, 186, xPl, 194, s < 0 ? -D - 4 : D - 12, s < 0 ? -D + 12 : D + 4))]) },
      { id: 'models-a', role: 'die', mesh: mergeMeshes(model.a) },
      { id: 'models-b', role: 'die2', mesh: mergeMeshes(model.b) },
      { id: 'models-part', ...mat, edges: false, mesh: mergeMeshes(model.part) },
      { id: 'models-hot', role: 'brass', mesh: B(610 + 4, ty - 18, 22, 58, 0.8, 20) },
      { id: 'models-melt', role: 'polymelt', edges: false, mesh: mergeMeshes(model.hot) },
      { id: 'models-foot', role: 'frame', mesh: mergeMeshes([[20, 160], [262, 400], [530, 670]].map(([a, b]) => slab(w, a, 248, b, floor, mz - 40, mz + 8))) },
    ],
    vectors,
    labels: [
      label(w.at(xB + 86, y - 13, 12), 'Torpedo spreader'),
      label(w.at(xP + 60, y - 18, 0), 'Hydraulic plunger'),
      ...(fill > 0.3 && o.cutaway ? [label(k.at(xPl + dxM - 11, 62, 0), 'Two cavities')] : []),
      label(w.at(90, floor - 6, mz + 8), 'Two-plate mould', 'dim'),
      label(w.at(331, floor - 6, mz + 8), 'Three-plate mould', 'dim'),
      label(w.at(600, floor - 6, mz + 8), 'Hot-runner mould', 'dim'),
    ],
    viewDir: V(0.06, 0.4, 0.92),
  };
}

// ───────────────────────────── insert moulding ─────────────────────────────

export function insertBody(p: number, o: SolidOptions): Body {
  const { y, run, cool, xPl, gap, cav, insX, sprue, px, insNow } = insertFrame(p);
  const k = kit3d(1, 390, 170, o.cutaway);
  const w = kit3d(1, 390, 170, false);
  const [D, d] = [90, 58];
  const x = p < 0.2 || p > 0.78 ? insNow : insX;
  const outer = [P(0, 17), P(8, 17), P(8, 24), P(20, 24), P(20, 17), P(30, 17), P(30, 24), P(44, 24)];
  const mat = cooling(smooth(cool));
  const loops = run > 0 && run < 1 ? liquidAt(insertFlow, run) : [];
  const ys = 194;
  const partDx = p > 0.78 ? px : -gap;
  // splines of the knurl on both collars
  const knurl = [8, 30].flatMap((a) => Array.from({ length: 24 }, (_, i) => (i * TAU) / 24).filter((a1) => !o.cutaway || Math.sin(a1) < -0.05).map((a1) => bladeX(w, y, x + a + 0.6, x + a + (a > 20 ? 13.4 : 11.4), 23, 25, a1, 2.6)));
  return {
    name: 'insert moulding',
    parts: [
      { id: 'mould-moving', role: 'die', mesh: mergeMeshes([pocketBlock(k, 170 - gap, 70, xPl - gap, 250, D, [{ pts: same(cav, -gap), d, right: [106, 214] }]), k.box(146 - gap, 58, 170 - gap, 262, D + 8)]) },
      { id: 'pin', role: 'ram', mesh: w.turnX(y, disc(xPl - 110 - gap, xPl - 32 - gap, 9.4)) },
      { id: 'mould-fixed', role: 'die2', mesh: pocketBlock(k, xPl, 70, xPl + 130, 250, D, [{ pts: cutLoops([sprue], 'x', xPl + 130, 'low')[0], d: 6, left: [186, 198], right: [188, 200] }]) },
      { id: 'platen', role: 'frame', mesh: k.body({ hx: 102, hz: D + 8 }, [{ y: xPl + 130, r: 25 }, { y: xPl + 154, r: 25 }, { y: xPl + 154 }, { y: xPl + 130 }], 'x', 160) },
      { id: 'cooling', role: 'fluid', opacity: 0.9, mesh: bores(k, [92, 228].flatMap((yy) => [0, 1, 2].map((i) => P(xPl + 30 + i * 34, yy))), 4, D - 4) },
      { id: 'insert', role: 'brass', mesh: k.turnX(y, [...outer.map((q) => P(q.x + x, q.y)), P(x + 44, 10), P(x, 10)]) },
      { id: 'knurl', role: 'brass', edges: false, mesh: mergeMeshes(knurl) },
      { id: 'melt', ...mat, edges: false, mesh: run > 0 && run < 1
        ? mergeMeshes([liquidBody(k, cutLoops(loops, 'x', xPl, 'low'), -d + 0.3, face(k, d - 0.3)), liquidBody(k, cutLoops(loops, 'x', xPl, 'high'), -5.8, face(k, 5.8))])
        : run >= 1 ? mergeMeshes([
          slabPrism(k, same(cav, partDx), d - 0.3),
          slabPrism(k, same(sprue, p > 0.78 ? px : 0), 5.8),
        ]) : EMPTY },
      { id: 'nozzle', role: 'die', mesh: k.turnX(ys, [P(xPl + 154, 6), P(xPl + 154, 24), P(xPl + 196, 44), P(xPl + 300, 44), P(xPl + 300, 28), P(xPl + 200, 28)]) },
      { id: 'nozzle-melt', role: 'polymelt', edges: false, mesh: k.turnX(ys, [P(xPl + 131, 0), P(xPl + 131, 5.6), P(xPl + 154, 5.8), P(xPl + 200, 27.8), P(xPl + 300, 27.8), P(xPl + 300, 0)]) },
      { id: 'heaters', role: 'copper', mesh: heaterBands3d(k, xPl + 204, xPl + 300, ys, 44, 3, 5) },
      { id: 'bed', role: 'frame', mesh: k.box(20, 262, xPl + 310, 278, D + 14) },
    ],
    vectors: p < 0.18 ? [{ from: w.at(insNow + 60, y - 50, 0), to: w.at(insNow + 10, y - 50, 0), kind: 'velocity', label: 'load insert' }] : [],
    labels: [
      ...(o.cutaway || p < 0.3 || p > 0.8 ? [label(w.at(x + 14, y - 24, 0), 'Knurled, threaded brass insert')] : []),
      ...(o.cutaway ? [label(w.at(xPl - 106 - gap, y + 6, 7), 'Locating pin'), label(k.at(xPl + 70, 194, 0), 'Sprue and gate')] : []),
      ...(p > 0.9 ? [label(k.at(xPl - 20 + px, 112, 0), 'Moulded part')] : []),
    ],
    viewDir: V(-0.3, 0.36, 0.88),
  };
}
/** Prism whose section stands back a little. */
const slabPrism = (k: Kit, pts: readonly Pt[], d: number) => k.plate(pts, -d, face(k, d));

// ───────────────────────────── reaction injection moulding ─────────────────────────────

export function rimBody(p: number, o: SolidOptions): Body {
  const { run, shot, cure, open, running, t, cav, pumpA, pumpB, head, pathA, pathB } = rimFrame(p);
  const k = kit3d(1, 375, 170, o.cutaway);
  const w = kit3d(1, 375, 170, false);
  const [D, d, dr] = [92, 70, 6];
  const mat = curing(cure);
  const lvl = 58 + 14 * shot;
  const ends = k.half ? [[-D, -d]] : [[-D, -d], [d, D]];
  const upper = [P(440, 64), P(706, 64), P(706, 208), P(676, 208), P(676, 108), P(662, 94), P(484, 94), P(470, 108), P(470, 208), P(440, 208)];
  const upperEnd = [P(440, 64), P(706, 64), P(706, 208), P(660, 208), P(660, 116), P(650, 110), P(496, 110), P(486, 116), P(486, 208), P(440, 208)];
  const lower = [P(440, 250), P(440, 216), P(486, 216), P(486, 116), P(496, 110), P(650, 110), P(660, 116), P(660, 208), P(706, 208), P(706, 250)];
  const loops = run > 0 && run < 1 ? liquidAt(rimFlow, run) : [];
  const vessel = (x: number) => mergeMeshes([k.turn(x, [P(0, 121), P(35, 121), P(35, 44), P(40, 44), P(40, 126), P(0, 126)]), k.turn(x, quad(2, 38, 42, 44)), ...[-28, 28].map((s) => w.rod('y', 126, 262, 3.4, { x: x + s, z: -14 }))]);
  const paddle = (x: number, s: number) => mergeMeshes([w.rod('y', 24, 108, 2, { x }), bar(w, { x: x - 24 * Math.cos(s), z: -24 * Math.sin(s) }, { x: x + 24 * Math.cos(s), z: 24 * Math.sin(s) }, 5, 100, 107)]);
  const line = (path: readonly Pt[]) => rounded(path.map((q) => Q(q.x, q.y, 0)), 14);
  const pump = (c: Pt) => mergeMeshes([ringZ(w, c, 0, 20, -16, 14), slab(w, c.x - 14, c.y + 10, c.x + 14, 262, -12, 8)]);
  return {
    name: 'reaction injection moulding',
    parts: [
      { id: 'tank-a', role: 'frame', mesh: vessel(104) },
      { id: 'tank-b', role: 'frame', mesh: vessel(252) },
      { id: 'liquid-a', role: 'fluid', opacity: 0.75, edges: false, mesh: k.turn(104, quad(0, lvl, 34.8, 120.8)) },
      { id: 'liquid-b', role: 'resin', edges: false, mesh: k.turn(252, quad(0, lvl, 34.8, 120.8)) },
      { id: 'stirrers', role: 'ram', mesh: mergeMeshes([paddle(104, p * 70), paddle(252, p * 70 + 1)]) },
      { id: 'motors', role: 'die2', mesh: mergeMeshes([104, 252].map((x) => turnAt(w, x, 0, quad(0, 12, 13, 38), true))) },
      { id: 'pipe-a', role: 'die', edges: false, tint: ['fluid', 0.7], mesh: pipe(w, line(pathA), 4.4) },
      { id: 'pipe-b', role: 'resin', edges: false, mesh: pipe(w, line(pathB), 4.4) },
      ...(running ? [many('flow', 'fiber', STREAK, [...carried(w, line(pathA).map((q) => Q(q.x, q.y, 4.4)), t * 3, 16, 5, { seed: 1, spread: 1 }), ...carried(w, line(pathB).map((q) => Q(q.x, q.y, 4.4)), t * 3, 12, 5, { seed: 2, spread: 1 })])] : []),
      { id: 'pumps', role: 'die2', mesh: mergeMeshes([pump(pumpA), pump(pumpB)]) },
      { id: 'pump-marks', role: 'insert', edges: false, mesh: mergeMeshes([[pumpA, 1], [pumpB, -1]].flatMap(([c, s]) => [0, 180].map((a) => spoke(w, c as Pt, 4, 16, a + (s as number) * t * 4 * (running ? 1 : 0), 4, 14, 14.8)))) },
      { id: 'head', role: 'die', mesh: pocketBlock(k, head.x - 24, head.y - 40, head.x + 24, head.y + 24, 24, [{ pts: quad(head.x - 6, head.y - 40, head.x + 6, head.y + 8), d: 6, top: [head.x - 6, head.x + 6] }]) },
      { id: 'head-rod', role: 'ram', mesh: turnAt(w, head.x, 0, quad(0, head.y - 64 + (running ? 0 : 36), 5.6, head.y - 24 + (running ? 0 : 32)), true) },
      ...(running ? [{ id: 'mix', role: 'resin' as const, edges: false, mesh: slabPrism(k, quad(head.x - 5.8, head.y - 23, head.x + 5.8, head.y + 7.8), 5.6) }] : []),
      { id: 'mould-upper', role: 'die2', mesh: mergeMeshes([k.prism(same(upper, 0, -open), d), ...ends.map(([a, b]) => k.plate(same(upperEnd, 0, -open), a, b))]) },
      { id: 'mould-lower', role: 'die', mesh: mergeMeshes([k.prism(lower, d), ...ends.map(([a, b]) => k.plate(lower, a, b)), ...(k.half ? [[-d, -dr]] : [[-d, -dr], [dr, d]]).map(([a, b]) => slab(k, 440, 204, 470, 216, a, b))]) },
      { id: 'inlet', role: 'die2', mesh: k.block(head.x + 24, 194, 440, 226, 14, { cuts: [quad(head.x + 24, 204, 440, 216)] }) },
      { id: 'polymer', ...mat, edges: false, mesh: run <= 0 ? EMPTY : run < 1
        ? mergeMeshes([liquidBody(k, cutLoops(loops, 'x', 470, 'high'), -d + 0.3, face(k, d - 0.3)), liquidBody(k, cutLoops(loops, 'x', 470, 'low'), -dr + 0.2, face(k, dr - 0.2))])
        : mergeMeshes([slabPrism(k, same(cav, 0, -open * 0.4), d - 0.3), slabPrism(k, quad(398, 204, 470, 216), dr - 0.2)]) },
      { id: 'floor', role: 'frame', mesh: mergeMeshes([slab(w, 40, 262, 330, 274, -60, 60), k.box(420, 250, 726, 274, D + 10), slab(k, 372, 232, 412, 274, -20, k.half ? 0 : 20)]) },
    ],
    vectors: running ? [{ from: w.at(280, 268, 40), to: w.at(330, 268, 40), kind: 'velocity' }] : [],
    labels: [
      label(w.at(66, 86, 0), 'Isocyanate'),
      label(w.at(290, 86, 0), 'Polyol + catalyst'),
      label(w.at(pumpB.x + 14, pumpB.y + 12, 14), 'Metering pumps, 10–20 MPa'),
      label(k.at(head.x, head.y - 38, k.half ? 0 : 24), 'Impingement mixing head'),
      ...(o.cutaway && shot > 0.5 ? [label(k.at(600, 102 - open * 0.4, 0), 'Large thin part (bumper skin)')] : []),
    ],
    viewDir: V(-0.1, 0.32, 0.94),
  };
}

// ───────────────────────────── injection blow moulding ─────────────────────────────

export function injBlowBody(p: number, o: SolidOptions): Body {
  const { u, index, gap, X, top, neckH, Lp, rc, bottle, blowU, strip, pre, bot, f } = injBlowFrame(p);
  const k = kit3d(1, 380, 160, o.cutaway);
  const w = kit3d(1, 380, 160, false);
  // the head swings out behind the open moulds, turns to the next station and comes back
  const zz = -124 * smooth(ramp(index, 0, 0.32)) * (1 - smooth(ramp(index, 0.68, 1)));
  const dx = 224 * smooth(ramp(index, 0.24, 0.76));
  const g = gap * 2; // the halves open far enough to let the bottle out
  const D = 58;
  type B = ReturnType<typeof bottle>;
  const body = (b: B): Pt[] => { const r = b.out[b.out.length - 1].x; return [P(rc, top), P(17, top), P(17, top + neckH), ...b.out, P(r - 3, b.yB + b.tb), P(0, b.yB + b.tb), P(0, b.yB), ...[...b.inn].reverse(), P(rc, top + neckH)]; };
  const at = (x: number, z: number, pts: Pt[], whole = false, seg = 48) => turnAt(k, x, z, pts, whole, seg);
  const thread = (x: number, z: number, dy = 0) => mergeMeshes([0, 1, 2].map((i) => at(x, z, quad(16.8, top + 4 + i * 6 + dy, 20, top + 7 + i * 6 + dy))));
  const cavity = (b: B): Pt[] => { const r = b.out[b.out.length - 1].x; return [P(17.2, top), P(17.2, top + neckH), ...b.out.slice(1), P(r - 3, b.yB + b.tb), P(0.01, b.yB + b.tb)]; };
  const halves = (n: number, x: number, b: B, ww: number): SolidPart[] => ([-1, 1] as const).map((s) => ({ id: `mould-${n}-${s < 0 ? 'left' : 'right'}`, role: s < 0 ? 'die2' : 'die', mesh: splitMould(k, x + s * g, s, ww, top, 262, D, cavity(b)) }));
  const cores = [X[0] - 224, ...X].map((x) => x + dx).filter((x) => x > 44 && x < 716);
  const core = [P(0, 26), P(rc - 0.5, 26), P(rc - 0.5, top + neckH + Lp - 6), P(0, top + neckH + Lp - 1)];
  const shot = f > 0 ? cutLoops([body(pre)], 'y', lerp(pre.yB + pre.tb, top, f), 'high') : [];
  const mat = cooling(u > 0.55 ? 1 : ramp(u, 0.4, 0.55));
  const b2 = bottle(blowU);
  const drop = strip < 119;
  return {
    name: 'three-station injection blow moulding',
    parts: [
      { id: 'transfer-head', role: 'frame', mesh: slab(w, 40, 10, 720, 26, zz - 20, zz + 20) },
      ...halves(1, X[0], pre, 42),
      ...halves(2, X[1], bot, 60),
      { id: 'cores', role: 'tool', mesh: mergeMeshes(cores.map((x) => at(x, zz, core, true))) },
      { id: 'preform', ...mat, edges: false, mesh: mergeMeshes([...shot.map((l) => at(X[0] + dx, zz, l)), ...(f >= 1 ? [thread(X[0] + dx, zz)] : [])]) },
      { id: 'bottle', role: 'work', edges: false, mesh: mergeMeshes([at(X[1] + dx, zz, body(b2), false, 72), thread(X[1] + dx, zz)]) },
      ...(drop ? [{ id: 'stripped', role: 'work' as const, edges: false, mesh: mergeMeshes([at(X[2], 0, same(body(bot), 0, strip), false, 72), thread(X[2], 0, strip)]) }] : []),
      { id: 'stripper', role: 'die2', mesh: at(X[2], 0, quad(rc + 2, top - 14 + Math.min(strip, 30), 34, top - 6 + Math.min(strip, 30))) },
      { id: 'gate', role: 'brass', mesh: k.turn(X[0], quad(2.4, 262, 12, 296)) },
      { id: 'gate-melt', role: 'polymelt', edges: false, mesh: k.turn(X[0], quad(0, pre.yB + pre.tb, 2.3, 296)) },
      { id: 'table', role: 'frame', mesh: mergeMeshes([k.box(44, 296, 460, 310, D + 16), k.box(X[1] - 60, 262, X[1] + 60, 296, D - 10)]) },
      { id: 'bin', role: 'die2', mesh: tank(k, X[2] - 74, X[2] + 74, 286, 330, 74, 5) },
      ...(blowU > 0.02 && u < 0.62 ? [many('air', 'fiber', STREAK, [-1, 1].flatMap((s) => [5, 10, 15].flatMap((i) => (b2.inn[i].x - rc > 8 ? carried(k, [Q(X[1] + s * (rc + 1), b2.inn[i].y, -4), Q(X[1] + s * (b2.inn[i].x - 3), b2.inn[i].y, -6)], p * 900, 4, 4, { seed: i, spread: 2 }) : []))), 0.9)] : []),
    ],
    vectors: [
      ...(g < 1 ? [{ from: k.at(X[0] - 76, 160, 0), to: k.at(X[0] - 46, 160, 0), kind: 'force' as const }, { from: k.at(X[1] + 98, 160, 0), to: k.at(X[1] + 66, 160, 0), kind: 'force' as const }] : []),
      ...(index > 0.05 && index < 0.95 ? [{ from: w.at(340, 0, zz), to: w.at(400, 0, zz), kind: 'velocity' as const }] : []),
    ],
    labels: [
      label(k.at(X[0], 308, D + 16), '1  Inject the preform', 'dim'),
      label(k.at(X[1], 308, D + 16), '2  Blow', 'dim'),
      label(k.at(X[2] + 74, 312, 0), '3  Strip', 'dim'),
      label(w.at(700, 18, zz + 20), 'Transfer head with core rods'),
    ],
    viewDir: V(0.12, 0.28, 0.95),
  };
}

// ───────────────────────────── rotational moulding ─────────────────────────────

export function rotoBody(p: number, o: SolidOptions): Body {
  const { c, cool, outer, inner, tF, t, lin, rot, pool, inOven, oven } = rotoFrame(p);
  const k = kit3d(1, c.x + 20, c.y, o.cutaway);
  const w = kit3d(1, c.x + 20, c.y, false);
  const D = 64;
  const front = k.half ? 0 : D;
  const loop = (q: Pt[]) => { const r = rot(q); return [...r, r[0]]; };
  const lids = k.half ? [[-D - 7, -D]] : [[-D - 7, -D], [D, D + 7]];
  const mat = cooling(smooth(ramp(cool, 0.2, 0.7)));
  const [zy, xy] = [D + 26, c.x + 138];
  const hot = Array.from({ length: 5 }, (_, i) => 60 + i * 50).flatMap((y) => [122, 418].map((x) => w.rod('z', -90, k.half ? 0 : 90, 4, { x, y })));
  const arm = (z: number) => slab(w, c.x - 14, c.y - 11, xy + 8, c.y + 11, z - 7, z + 7);
  return {
    name: 'rotational moulding in the oven',
    parts: [
      { id: 'oven', role: 'ceramic', mesh: mergeMeshes([slab(w, 96, 2, 444, 302, -118, -104), ...[quad(96, 2, 444, 18), quad(96, 286, 444, 302), quad(96, 18, 110, 286), quad(430, 18, 444, 286)].map((q) => k.plate(q, -104, k.half ? 0 : 104))]) },
      { id: 'heaters', role: 'frame', ...(oven > 0.01 ? { tint: ['laser', oven] as ['laser', number] } : {}), mesh: mergeMeshes(hot) },
      { id: 'mould', role: 'die', mesh: mergeMeshes([band(k, loop(outer), loop(inner), -D, front), ...lids.map(([a, b]) => k.plate(rot(outer), a, b))]) },
      { id: 'skin', ...mat, edges: false, ...(t < 2.4 ? { opacity: Math.max(0.1, t / 2.4) } : {}), mesh: t > 0.2 ? mergeMeshes([band(k, loop(inner), loop(lin), -D, front), ...(k.half ? [[-D, -D + t]] : [[-D, -D + t], [D - t, D]]).map(([a, b]) => k.plate(rot(lin), a, b))]) : EMPTY },
      { id: 'powder', role: 'powder', edges: false, tint: ['work', 0.4], mesh: pool.length > 2 ? k.plate(pool, -D + t, front - 0.4) : EMPTY },
      { id: 'clamps', role: 'ram', mesh: mergeMeshes([0, 180].flatMap((a) => lids.map(([z0, z1]) => { const q = rot([P(c.x + 92 * Math.cos((a * Math.PI) / 180), c.y)])[0]; return w.rod('z', Math.min(z0, z1) - (z0 < 0 ? 6 : 0), Math.max(z0, z1) + (z0 < 0 ? 0 : 6), 7, q); }))) },
      { id: 'yoke', role: 'tool', mesh: mergeMeshes([arm(-zy), ...(k.half ? [] : [arm(zy)]), slab(w, xy - 8, c.y - 11, xy + 8, c.y + 11, -zy - 7, k.half ? 0 : zy + 7), w.rod('z', -zy, -D - 7, 9, c), ...(k.half ? [] : [w.rod('z', D + 7, zy, 9, c)])]) },
      { id: 'shaft', role: 'ram', mesh: w.turnX(c.y, disc(xy + 8, 540, 9)) },
      { id: 'drive', role: 'frame', mesh: mergeMeshes([slab(w, 520, c.y - 40, 580, c.y + 40, -36, 36), slab(w, 530, c.y + 40, 570, 302, -26, 26)]) },
      ...(cool > 0 && cool < 1 ? [many('spray', 'fluid', BALL, Array.from({ length: 9 }, () => [-60, -20]).flat().flatMap((z, i) => carried(k, [Q(140 + (i >> 1) * 32, 22, z), Q(140 + (i >> 1) * 32 + 4, 82, z)], p * 900 + i * 7, 6, 2, { seed: i, spread: 5 })), 0.9)] : []),
    ],
    vectors: p < 0.92 ? [
      { from: w.at(c.x - 40, c.y - 128, front), to: w.at(c.x + 20, c.y - 130, front), kind: 'velocity', label: 'major axis' },
      { from: w.at(486, c.y - 16, 12), to: w.at(486, c.y + 18, 12), kind: 'velocity', label: 'minor axis' },
    ] : [],
    labels: [
      label(w.at(430, 270, k.half ? 0 : 104), inOven ? 'Oven, 300–400 °C' : cool > 0 ? 'Air / water-spray cooling' : 'Load', 'dim'),
      ...(pool.length > 2 && o.cutaway ? [label(k.at(c.x, Math.min(...pool.map((q) => q.y)) + 8, 0), 'Powder pool')] : []),
      ...(t > tF * 0.6 && o.cutaway ? [label(k.at(...(() => { const q = rot([P(c.x, c.y - 54)])[0]; return [q.x, q.y] as const; })(), 0), 'Fused wall')] : []),
    ],
    viewDir: V(-0.3, 0.24, 0.92),
  };
}

// ───────────────────────────── transfer moulding ─────────────────────────────

export function transferBody(p: number, o: SolidOptions): Body {
  const { c, run, push, cure, open, potW, potBot, h0, h, yPl, yRam, lift, drop, cavs, at } = transferFrame(p);
  const k = kit3d(1, c, 140, o.cutaway);
  const w = kit3d(1, c, 140, false);
  const [D, dc, dr, dp] = [84, 34, 4.5, 56];
  const mat = curing(smooth(cure));
  /** Closed ends of a cavity that is half as deep as d. */
  const shut = (d: number) => (k.half ? [[-D, -d]] : [[-D, -d], [d, D]]);
  const fillers = (q: Pt[], d: number) => shut(d).map(([a, b]) => k.plate(q, a, b));
  const L = (s: 1 | -1, pts: Pt[]) => pts.map((q) => P(c + s * (q.x - c), q.y));
  const pot = [P(c + 190, 62), P(c + potW / 2, 62), P(c + potW / 2, potBot), P(c + 7, potBot), P(c + 5, 174), P(c + 190, 174)];
  const mid = [P(c + 190, 174), P(c + 5, 174), P(c + 5, 190), P(c + 100, 190), P(c + 100, 196), P(c + 152, 196), P(c + 152, 208), P(c + 190, 208)];
  const low = [P(c - 190, 208), P(c - 152, 208), P(c - 152, 242), P(c - 74, 242), P(c - 74, 196), P(c + 74, 196), P(c + 74, 242), P(c + 152, 242), P(c + 152, 208), P(c + 190, 208), P(c + 190, 284), P(c - 190, 284)];
  const loops = run > 0 && run < 1 ? liquidAt(transferFlow, run) : [];
  const both = [...loops.map((l) => l.map(at(1))), ...loops.map((l) => l.map(at(-1)))];
  const s0 = smooth(ramp(p, 0.06, 0.14));
  const hc = lerp(79, h0, s0);
  const wc = (potW * h0) / hc;
  const eject = drop * 0.4;
  // cavities are deep, sprue and runner narrow
  const deep = cutLoops(both, 'y', 196, 'high');
  const thin = cutLoops(both, 'y', 196, 'low');
  return {
    name: 'transfer moulding',
    parts: [
      { id: 'pot-plate', role: 'die', mesh: mergeMeshes([...([1, -1] as const).map((s) => k.prism(same(L(s, pot), 0, -lift), D)), ...fillers(quad(c - potW / 2, 62 - lift, c + potW / 2, potBot - lift), dp), ...fillers(same([P(c - 7, potBot), P(c + 7, potBot), P(c + 5, 174), P(c - 5, 174)], 0, -lift), dr)]) },
      { id: 'mould-upper', role: 'die2', mesh: mergeMeshes([...([1, -1] as const).map((s) => k.prism(L(s, mid), D)), ...fillers(quad(c - 5, 174, c + 5, 190), dr), ...fillers(quad(c - 100, 190, c + 100, 196), dr)]) },
      { id: 'mould-lower', role: 'die', mesh: mergeMeshes([k.prism(same(low, 0, drop), D), ...cavs.flatMap((q) => fillers(same(quad(q[0].x, 196, q[1].x, 242), 0, drop), dc))]) },
      { id: 'heaters', role: 'copper', mesh: bores(k, [-1, 1].flatMap((s) => [0, 1, 2].flatMap((i) => [P(c + s * (100 + i * 34), 148 - lift), P(c + s * (100 + i * 34), 264 + drop)])), 5, D + 4) },
      { id: 'plunger', role: 'tool', mesh: mergeMeshes([k.box(c - potW / 2 + 1, yRam - 34 - lift * 1.6, c + potW / 2 - 1, yRam - lift * 1.6, dp - 1), w.rod('y', yRam - 150 - lift * 1.6, yRam - 34 - lift * 1.6, 20, { x: c })]) },
      { id: 'charge', ...mat, edges: false, mesh: p < 0.14 ? slabPrism(k, quad(c - wc / 2, potBot - hc, c + wc / 2, potBot), (dp - 1) * (wc / potW)) : slabPrism(k, quad(c - potW / 2 + 0.2, yPl - lift, c + potW / 2 - 0.2, yPl - lift + h), dp - 0.3) },
      { id: 'resin', ...mat, edges: false, mesh: run <= 0 ? EMPTY : run < 1
        ? mergeMeshes([liquidBody(k, deep, -dc + 0.3, face(k, dc - 0.3)), liquidBody(k, thin, -dr + 0.2, face(k, dr - 0.2)), slabPrism(k, quad(c - 1.6, potBot - 1, c + 1.6, potBot - 1 + Math.min(62, 62 * (run / 0.09))), dr - 0.4)])
        : mergeMeshes([slabPrism(k, quad(c - 5, potBot - lift, c + 5, potBot - lift + (open > 0 ? 40 : 62)), dr - 0.2), slabPrism(k, quad(c - 100, 190 + eject, c + 100, 196 + eject), dr - 0.2), ...cavs.map((q) => slabPrism(k, same(q, 0, eject), dc - 0.3))]) },
      { id: 'pins', role: 'brass', mesh: mergeMeshes([-1, 1].map((s) => turnAt(k, c + s * 113, 0, quad(0, 196 + eject, 7, 242 + eject)))) },
      ...(open > 0 ? [{ id: 'ejectors', role: 'ram' as const, mesh: mergeMeshes([-1, 1].map((s) => w.rod('y', 242 + eject, 300 + eject, 4, { x: c + s * 113 }))) }] : []),
      { id: 'press', role: 'frame', mesh: mergeMeshes([k.box(c - 210, 322, c + 210, 338, D + 18), ...[-1, 1].flatMap((s) => (k.half ? [-D - 8] : [-D - 8, D + 8]).map((z) => w.rod('y', 20, 322, 7, { x: c + s * 202, z })))]) },
    ],
    vectors: push > 0 && push < 1 ? [{ from: w.at(c + 42, -10, 0), to: w.at(c + 42, 24, 0), kind: 'force' }] : [],
    labels: [
      ...(o.cutaway ? [
        label(k.at(c - 40, potBot - 6 - lift, 0), run < 1 ? 'Preheated thermoset charge' : 'Cull'),
        label(k.at(c + 113, 222 + eject, 0), 'Delicate inserts / pins'),
        label(k.at(c - 3, 160 - lift, 0), 'Sprue and runners'),
      ] : []),
      label(k.at(c + 168, 148 - lift, k.half ? 0 : D + 4), 'Heated plates, 150–175 °C'),
    ],
    viewDir: V(0.24, 0.26, 0.93),
  };
}

// ───────────────────────────── potting ─────────────────────────────

export function pottingBody(p: number, o: SolidOptions): Body {
  const { run, pour, degas, cure, bell, ladle, x0, x1, yB, yT, core, lvl, calm } = pottingFrame(p);
  const k = kit3d(1, 350, 180, o.cutaway);
  const w = kit3d(1, 350, 180, false);
  const D = 74;
  const mat = curing(cure);
  const loops = run > 0 ? liquidAt(pottingFlow, run).map((l) => (calm > 0 ? l.map((q) => (q.y < 136 ? P(q.x, lerp(q.y, lvl, calm)) : q)) : l)) : [];
  const yc = Math.max(yT - 4, lvl - 12); // above it there is only the falling stream
  const pool = cutLoops(loops, 'y', yc, 'high');
  const stream = calm > 0 ? [] : cutLoops(cutLoops(cutLoops(loops, 'y', yc, 'low'), 'x', 214, 'high'), 'x', 243, 'low');
  const turns = Array.from({ length: 9 }, (_, i) => Array.from({ length: 5 }, (_, j) => P(302 + i * 12, 161 + j * 12))).flat();
  const zc = 30;
  const dy = -300 * (1 - bell);
  const dome = (r: number) => [P(r, 278), P(r, 100), ...linspace(0, Math.PI / 2, 10).map((a) => P(r - 64 + 64 * Math.cos(a), 100 - 64 * Math.sin(a)))];
  const glass = [...dome(200), P(0, 36), P(0, 39), ...dome(197).reverse()];
  const bubbles = pour > 0.2 && degas < 1 ? Array.from({ length: 60 }, (_, i) => {
    const u = mod(p * 7 + hash(i), 1);
    return { q: Q(lerp(x0 + 8, x1 - 8, hash(i, 2)), lerp(yB - 6, lvl + 2, u), o.cutaway ? 0 : lerp(-D + 14, D - 14, hash(i, 5))), s: (1.3 + 1.5 * u) * Math.min(1, 1.4 * (1 - degas)) * Math.min(1, 8 * u + 0.05, 10 * (1 - u) + 0.05) };
  }).filter(({ q }) => !(q.x > 254 && q.x < 446 && q.y > 134 && q.y < 244 && Math.abs(q.z) < zc + 14)) : [];
  return {
    name: 'potting of a coil',
    parts: [
      { id: 'housing', role: 'die', mesh: tank(k, x0 - 12, x1 + 12, yT - 8, yB + 12, D + 10, 12) },
      { id: 'core', role: 'tool', mesh: k.prism(core, zc) },
      { id: 'windings', role: 'copper', edges: false, mesh: mergeMeshes([...turns.map((q) => k.rod('z', -zc - 8, k.half ? 0.3 : zc + 8, 5.2, q)), ...(k.half ? [-1] : [-1, 1]).map((s) => slab(k, 297, 156, 403, 214, s < 0 ? -zc - 14 : zc + 6, s < 0 ? -zc - 6 : zc + 14))]) },
      { id: 'leads', role: 'copper', edges: false, mesh: mergeMeshes([300, 400].map((x) => w.rod('y', 66, 158, 1.9, { x, z: -zc - 9 }))) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([k.box(258, 232, 442, 240, zc + 6), k.box(290, 240, 300, yB, zc), k.box(400, 240, 410, yB, zc)]) },
      { id: 'resin', ...mat, edges: false, opacity: o.cutaway ? 1 : 0.8, mesh: pour <= 0 ? EMPTY : mergeMeshes([liquidBody(k, pool, -D + 2.3, face(k, D - 2.3)), liquidBody(k, stream, -4, k.half ? -BACK : 4)]) },
      ...(run > 0 && run < pottingFlow.filled ? [{ id: 'stream', ...mat, edges: false, mesh: turnAt(w, 228.5, 0, quad(0, 44, 4.2, 64), true, 20) }] : []),
      ...(ladle > -77 ? [{ id: 'cup', role: 'ram' as const, mesh: turnAt(w, 228.5, 0, same([P(14, 14), P(18.5, 14), P(14.5, 32), P(5.5, 46), P(4.4, 46), P(12, 30)], 0, ladle), true) }] : []),
      ...(bubbles.length ? [many('bubbles', 'fiber', BALL, bubbles.map(({ q, s }) => ({ at: k.at(q.x, q.y, q.z), s })), 0.8)] : []),
      { id: 'plate', role: 'frame', mesh: turnAt(k, 350, 0, quad(0, 279, 216, 291), true, 100) },
      ...(bell > 0 ? [{ id: 'bell', role: 'glass' as const, opacity: 0.22, edges: false, mesh: k.turn(350, same(glass, 0, dy), 90) }, { id: 'bell-knob', role: 'ram' as const, mesh: w.rod('y', 22 + dy, 38 + dy, 10, { x: 350 }) }] : []),
    ],
    vectors: degas > 0 && degas < 1 ? [{ from: w.at(556, 262, 0), to: w.at(606, 262, 0), kind: 'velocity', label: 'vacuum' }] : [],
    labels: [
      ...(o.cutaway ? [label(k.at(398, 184, 0), 'Coil windings')] : []),
      ...(pour > 0.15 ? [label(k.at(x1 - 14, Math.min(lvl + 14, yB - 8), o.cutaway ? 0 : D - 3), 'Epoxy or silicone resin')] : []),
      label(k.at(x0 - 8, 220, 0), 'Housing (potting) or mould (encapsulation)'),
    ],
    viewDir: V(0.2, 0.42, 0.88),
    clipBox: { min: V(-222, -112, -222), max: V(222, 172, 222) },
  };
}
