/** Round and spinning moulds of the gallery in 3D: low-pressure, semicentrifugal casting and centrifuging (px of the drawings). */
import type { Pt } from '../../core/geometry2d';
import { BACK, carve, outside, turned } from '../../core/carve3d';
import { kit3d, weave } from '../../core/kit3d';
import { lerp } from '../../core/numeric';
import { BALL, Q, STREAK, carried, many, pipe, ringZ, spoke } from '../../core/parts3d';
import { V, label, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, rotateMesh, translateMesh, type SolidOptions, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { P, TAU, hash } from '../../core/tech';
import { liquidAt } from '../flow/liquid';
import rotorFlow from '../flow/liquid/rotor.json';
import spunFlow from '../flow/liquid/spun.json';
import wheelFlow from '../flow/liquid/wheel.json';
import { centrifugingFrame, lowPressureFrame, ramp, semicentrifugalFrame } from './frames';
import { GLASS, freezing, stream3d } from './metal3d';

// ───────────────────────────── low-pressure casting ─────────────────────────────

export function lowPressureBody(p: number, o: SolidOptions): Body {
  const { cx, run, pres, sol, open, yP, tube, half, cav, feed, lvlPot, stalkTop, c, pNow } = lowPressureFrame(p);
  const k = kit3d(1, 390, 180, o.cutaway);
  const FLOOR = 322;
  const cavity = [...half, P(0, 150)];
  const wide = (y: number) => lerp(130, 118, (y - (yP + 14)) / (292 - yP - 14)); // bore of the pot
  const bath = [P(0, 262), P(tube + 7, 262), P(tube + 7, lvlPot), P(wide(lvlPot), lvlPot), P(118, 292), P(0, 292)];
  const glass = (id: string, role: SolidPart['role'], mesh: TriangleMesh, opacity = GLASS): SolidPart => ({ id, role, mesh, ...(o.cutaway ? {} : { opacity }) });
  // gauge on the gas pipe
  const [G, zg] = [P(600, 130), 0];
  const deg = lerp(-225, 45, pNow / 0.12);
  const gas = pres > 0 && pres < 1 ? carried(k, [Q(700, 240, 0), Q(cx + 150, 240, 0)], p * 400, 7, 5, { l: 2.2 }) : [];
  const inPot = pNow > 0.001 ? Array.from({ length: 60 }, (_, i) => {
    const [a, r] = [Math.PI * (1 + hash(i)), lerp(26, 112, Math.sqrt(hash(i, 2)))];
    const [x, z] = [cx + r * Math.cos(a), r * Math.sin(a) * (o.cutaway ? 1 : i % 2 ? 1 : -1)];
    return { at: k.at(x, lerp(yP + 18, lvlPot - 4, hash(i, 3)), z), s: 1.5 };
  }) : [];
  return {
    name: 'low-pressure casting of a wheel',
    parts: [
      glass('pot', 'ceramic', turned(k, cx, [[P(0, 306), P(134, 306), P(148, yP + 14), P(130, yP + 14), P(118, 292), P(0, 292)]])),
      { id: 'bath', role: 'melt', edges: false, mesh: turned(k, cx, [bath], [], { back: BACK }) },
      { id: 'cover', role: 'die', mesh: turned(k, cx, [quad(tube + 7, yP, 156, yP + 14)]), ...(o.cutaway ? {} : { opacity: 0.5 }) },
      glass('stalk', 'fiber', turned(k, cx, [quad(tube, 190, tube + 7, 262)])),
      ...(stalkTop < 261 ? [{ id: 'stalk-metal', role: 'melt' as const, edges: false, mesh: turned(k, cx, [quad(0, stalkTop, tube, 262)], [], { back: BACK }) }] : []),
      glass('mould-low', 'rubber', turned(k, cx, [quad(0, 112, 150, 190)], [cavity, quad(0, 149, tube, 200)]), 0.3),
      glass('mould-top', 'rubber', turned(k, cx, [quad(0, 44 - open, 150, 112 - open)], [cavity.map((q) => P(q.x, q.y - open))]), 0.3),
      { id: 'platen', role: 'ram', mesh: mergeMeshes([slab(k, cx - 172, 32 - open, cx + 172, 44 - open, -150, o.cutaway ? 0 : 150)]) },
      { id: 'columns', role: 'frame', mesh: mergeMeshes([-1, 1].flatMap((s) => (o.cutaway ? [-1] : [-1, 1]).map((z) => turnAt(k, cx + s * 160, z * 128, quad(0, -8, 7, 306), true)))) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([slab(k, cx - 180, 306, cx + 180, FLOOR, -160, 160), slab(k, cx - 180, FLOOR, 680, FLOOR + 8, -160, 160)]) },
      ...(run > 0 && sol <= 0 ? [{ id: 'wheel', role: 'melt' as const, edges: false, mesh: turned(k, cx, [weave(liquidAt(wheelFlow, run))], [outside([...feed.slice(0, half.length), P(0, 150)])], { back: BACK }) }] : []),
      ...(sol > 0 ? [{ id: 'wheel', role: 'work' as const, mesh: turned(k, cx, [cavity]) }, ...(o.cutaway ? freezing(k, 'wheel', [{ c, u: sol, into: [cav] }]) : [])] : []),
      { id: 'gas-pipe', role: 'frame', mesh: mergeMeshes([pipe(k, [Q(cx + 138, 240, 0), Q(676, 240, 0)], 7), pipe(k, [Q(G.x, 240, 0), Q(G.x, G.y + 40, 0)], 5), slab(k, 660, 232, 672, FLOOR, -8, 8)]) },
      { id: 'gauge', role: 'frame', mesh: ringZ(k, G, 0, 44, zg - 10, zg + 8) },
      { id: 'dial', role: 'fiber', edges: false, mesh: ringZ(k, G, 0, 39, zg + 8, zg + 9) },
      { id: 'dial-marks', role: 'rubber', edges: false, mesh: mergeMeshes(Array.from({ length: 7 }, (_, i) => spoke(k, G, 31, 37, lerp(-225, 45, i / 6), 2, zg + 9, zg + 9.8))) },
      { id: 'needle', role: 'crack', edges: false, mesh: mergeMeshes([spoke(k, G, 0, 31, deg, 3, zg + 10, zg + 11.4), ringZ(k, G, 0, 4, zg + 9, zg + 12.4)]) },
      ...(gas.length ? [many('gas-flow', 'fluid', STREAK, gas.map((q) => ({ ...q, at: { ...q.at, z: 9 } })), 0.9)] : []),
      ...(inPot.length ? [many('gas', 'fluid', BALL, inPot, 0.35 + 0.5 * Math.min(1, pNow / 0.1))] : []),
    ],
    labels: [
      label(k.at(cx + 70, 58 - open, o.cutaway ? 0 : 130), 'Graphite mould'),
      label(k.at(cx + tube + 4, 246, 0), 'Refractory stalk'),
      label(k.at(cx - 96, 262, o.cutaway ? 0 : 60), 'Molten metal under gas pressure'),
      label(k.at(G.x, G.y - 40, 8), `p = ${Number((pNow).toPrecision(3))} MPa`, 'dim'),
      ...(sol > 0.3 ? [label(k.at(cx - 101, 120, 0), 'Wheel')] : []),
    ],
    viewDir: V(0.2, 0.3, 0.93),
  };
}

// ───────────────────────────── semicentrifugal casting ─────────────────────────────

export function semicentrifugalBody(p: number, o: SolidOptions): Body {
  const { cx, turns, fill, pour, sol, half, bore, metal, c, floor } = semicentrifugalFrame(p);
  const k = kit3d(1, cx, 170, o.cutaway);
  const w = kit3d(1, cx, 170, false);
  const FLOOR = 322;
  const a = turns * TAU;
  const behindCut = (z: number) => !o.cutaway || z < -7;
  // bolts and ribs of the mould show that it turns
  const marks = Array.from({ length: 6 }, (_, i) => a + (i * TAU) / 6).map((t) => ({ x: 206 * Math.cos(t), z: 206 * Math.sin(t), t }));
  const rib = (t: number) => rotateMesh(w.plate(quad(cx + 212, 78, cx + 222, 238), -6, 6), 'y', -t);
  const hole = [P(0, 66), P(16, 66), ...half.slice(0, 11), P(0, 226)];
  const both = [metal.map((q) => P(cx + q.x, q.y)), metal.map((q) => P(cx - q.x, q.y))];
  return {
    name: 'semicentrifugal casting',
    parts: [
      { id: 'mould', role: 'die', mesh: turned(k, cx, [quad(0, 66, 214, 250)], [hole], { seg: 96 }), ...(o.cutaway ? {} : { opacity: 0.3 }) },
      { id: 'bolts', role: 'ram', mesh: mergeMeshes([...marks.filter((q) => behindCut(q.z)).map((q) => turnAt(k, cx + q.x, q.z, quad(0, 58, 5, 66), true, 12))]) },
      { id: 'ribs', role: 'die2', mesh: mergeMeshes(marks.filter((q) => behindCut(218 * Math.sin(q.t))).map((q) => rib(q.t))) },
      { id: 'table', role: 'ram', mesh: turned(k, cx, [quad(0, 250, 230, 263)], [], { seg: 96 }) },
      { id: 'spindle', role: 'ram', mesh: w.rod('y', 263, 312, 22, { x: cx }) },
      { id: 'bearing', role: 'frame', mesh: mergeMeshes([turned(k, cx, [quad(23, 276, 62, 310)]), slab(k, cx - 130, 310, cx + 130, FLOOR, -120, o.cutaway ? 0 : 120)]) },
      ...(fill > 0 && sol <= 0 ? [{ id: 'metal', role: 'melt' as const, edges: false, mesh: turned(k, cx, [weave(liquidAt(rotorFlow, fill))], [outside(bore)], { back: BACK }) }] : []),
      ...(sol > 0 ? [{ id: 'metal', role: 'work' as const, mesh: turned(k, cx, [metal]) }, ...(o.cutaway ? freezing(k, 'metal', [{ c, u: sol, into: both }]) : [])] : []),
      ...(pour > 0 && pour < 1 ? stream3d(k, cx, 6, Math.max(72, floor), 13) : []),
      ...(fill >= 1 ? [many('inclusions', 'grit', BALL, Array.from({ length: 22 }, (_, i) => ({ at: k.at(cx + (i % 2 ? 1 : -1) * (6 + 36 * hash(i)), 132 + 86 * hash(i, 4), 0.6), s: 1.9 * ramp(p, 0.6, 0.66) + 0.01 })))] : []),
    ],
    vectors: [
      { from: k.at(cx + 238, 162, 0), to: k.at(cx + 282, 162, 0), kind: 'force', label: 'a = ω²r' },
      { from: w.at(cx - 40, 294, 66), to: w.at(cx + 40, 294, 66), kind: 'velocity', label: 'ω' },
    ],
    labels: [
      label(k.at(cx + 168, 198, 0), 'Rim fills first'),
      ...(fill >= 1 ? [label(k.at(cx - 30, 150, 0), 'Light inclusions stay at the hub')] : []),
      label(k.at(cx - 200, 200, o.cutaway ? 0 : 60), 'Rotating mould'),
      ...(o.cutaway ? [label(k.at(cx - 100, 316, 0), 'Spindle bearing')] : []),
    ],
    viewDir: V(0.16, 0.44, 0.88),
  };
}

// ───────────────────────────── centrifuging ─────────────────────────────

export function centrifugingBody(p: number, o: SolidOptions): Body {
  const { ang, fill, sol, cav, frozen, n } = centrifugingFrame(p);
  // seen from above: x and z of the table are x and y of the plan view, heights are those of the elevation
  const k = kit3d(1, 0, 180, o.cutaway);
  const w = kit3d(1, 0, 180, false);
  const plan = kit3d(1, 0, 0, false);
  /** Body of the plan view between two heights of the elevation. */
  const lay = (A: Pt[][], B: Pt[][], y0: number, y1: number) => carve(plan, A, B, 180 - y1, 180 - y0);
  const YM = 190.5; // parting plane of the moulds
  const [gate, deep, top, table] = [4.5, 9, 164, 214];
  const bracket = [P(84, -4), P(84, -8), P(92, -8), P(92, -26), P(126, -26), P(126, -12), P(112, -12), P(112, 10), P(126, 10), P(126, 26), P(92, 26), P(92, 8), P(84, 8)];
  const mould = quad(70, -36, 134, 36);
  const tube = quad(17, -10, 70, 10);
  const half = (y: (d: number) => number) => (outline: Pt[], s: number): TriangleMesh => {
    const piece = (A: Pt[][], B: Pt[][], d0: number, d1: number) => lay(A, B, Math.min(y(d0), y(d1)), Math.max(y(d0), y(d1)));
    return mergeMeshes([piece([outline], [cav], 0, gate), piece([outline], [bracket], gate, deep), piece([outline], [], deep, s)]);
  };
  const low = half((d) => YM + d);
  const high = half((d) => YM - d);
  const metalOf = (A: Pt[][], B: Pt[][]) => {
    const t = o.cutaway ? YM + 0.35 : YM - gate;
    const inner = [outside(bracket), ...B];
    return mergeMeshes([lay(A, B, t, YM + gate), lay(A, inner, YM + gate, YM + deep), ...(o.cutaway ? [] : [lay(A, inner, YM - deep, YM - gate)])]);
  };
  const flat = (m: TriangleMesh) => rotateMesh(m, 'x', -Math.PI / 2);
  const round = (m: TriangleMesh) => { const f = flat(m); return mergeMeshes(Array.from({ length: n }, (_, i) => rotateMesh(f, 'y', -(ang * (Math.PI / 180) + (i * TAU) / n)))); };
  const zones = sol > 0 && o.cutaway ? freezing(plan, 'metal', [{ c: frozen, u: sol }], 180 - YM - 0.35).map((q) => ({ ...q, mesh: round(q.mesh) })) : [];
  const a0 = (ang * Math.PI) / 180;
  const arrow = (r: number) => { const t = a0 + TAU / 10; return k.at(r * Math.cos(t), 176, r * Math.sin(t)); };
  /** Point of the mould that passes the direction `dir` (rad) just now. */
  const spot = (dir: number, u: number, v: number, y: number) => { const t = a0 + Math.round(((dir - a0) * n) / TAU) * (TAU / n); return k.at(u * Math.cos(t) - v * Math.sin(t), y, u * Math.sin(t) + v * Math.cos(t)); };
  return {
    name: 'centrifuging',
    parts: [
      { id: 'table', role: 'ram', mesh: turnAt(w, 0, 0, quad(0, table, 148, table + 12), true, 96) },
      { id: 'pins', role: 'frame', mesh: mergeMeshes(Array.from({ length: n }, (_, i) => { const t = a0 + (i * TAU) / n; return turnAt(w, 141 * Math.cos(t), 141 * Math.sin(t), quad(0, table - 8, 3, table), true, 12); })) },
      { id: 'spindle', role: 'ram', mesh: w.rod('y', table + 12, 292, 13, { x: 0 }) },
      { id: 'bearing', role: 'frame', mesh: mergeMeshes([turnAt(w, 0, 0, quad(14, 246, 44, 290), true), slab(w, -110, 290, 110, 302, -110, 110)]) },
      { id: 'moulds-low', role: 'die', mesh: round(low(mould, table - YM)) },
      { id: 'runners-low', role: 'ceramic', mesh: round(low(tube, table - YM)), edges: false },
      ...(o.cutaway ? [] : [
        { id: 'moulds-top', role: 'die2' as const, mesh: round(high(mould, YM - top)), opacity: 0.34 },
        { id: 'runners-top', role: 'ceramic' as const, mesh: round(high(tube, YM - 178)), opacity: 0.34 },
      ]),
      { id: 'sprue', role: 'ceramic', mesh: mergeMeshes([turned(k, 0, [quad(0, 118, 19, 185)], [quad(0, 100, 9, 185)]), turned(k, 0, [[P(9, 118), P(26, 100), P(31, 100), P(19, 118)]]), turnAt(w, 0, 0, quad(0, 196, 19, table), true)]) },
      ...(fill > 0 ? [{ id: 'sprue-metal', role: sol < 0.6 ? ('melt' as const) : ('work' as const), edges: false, mesh: translateMesh(mergeMeshes([turned(k, 0, [quad(0, fill < 1 ? 178 : 124, 8.8, 185)]), turnAt(w, 0, 0, quad(0, o.cutaway ? YM + 0.35 : 185, 15, 196), true)]), 0, 0, 0) }] : []),
      ...(fill > 0 && sol <= 0 ? [{ id: 'metal', role: 'melt' as const, edges: false, mesh: round(metalOf([weave(liquidAt(spunFlow, fill))], [outside(cav)])) }] : []),
      ...(sol > 0 ? [{ id: 'metal', role: 'work' as const, edges: false, mesh: round(metalOf([cav], [])) }, ...zones] : []),
      ...(fill > 0 && fill < 1 ? stream3d(w, 0, 56, 184, 8) : []),
    ],
    vectors: [{ from: arrow(84), to: arrow(128), kind: 'force' }],
    labels: [
      label(k.at(0, 112, o.cutaway ? 0 : 20), 'Central sprue'),
      label(k.at(40, 296, 110), 'Spindle bearing'),
      label(spot(2.9, 48, 0, o.cutaway ? YM : 178), 'Radial runner'),
      label(spot(0.5, 104, 34, 200), o.cutaway ? 'Lower mould half' : 'Mould with a bracket cavity'),
    ],
    viewDir: V(0.1, 0.74, 0.66),
  };
}
