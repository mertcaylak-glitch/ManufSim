/** Defects of the sand mould: penetration and mould shift. */
import type { Pt } from '../../core/geometry2d';
import { lerp } from '../../core/numeric';
import { rect, type Scene, type Shape } from '../../core/shapes';
import { P, box, circ, clipAll, clipTo, dim, group, hash, inset, lead, line, place, poly, scatter, txt, vec } from '../../core/tech';
import { rrect } from '../casting/parts';
import { runSection } from '../casting/section';
import { LIQUID, MX0, MX1, MY0, MY1, casting, flask, frozenMetal, gating, heated, openings, pouring, running, type Casting } from './foundry';
import { CH, blob, pair, ramp, smooth } from './parts';

// ───────────────────────────── penetration ─────────────────────────────

const TOP = 128;
const YP = 192;
const BLOCK = rrect(112, TOP, 232, 100, 5);
const g = gating(46, YP + 12, 12, 112);
const penCast = (): Casting => casting('pen', () => ({ x0: 8, y0: 40, w: 352, h: 228, metal: [BLOCK, g.metal], air: [g.air] }));

/** Metal that has run into the pores: needles of different height on the upper surface. */
function needles(v: number, row = 0): Pt[] {
  const pts: Pt[] = [P(124, TOP + 2)];
  let x = 126;
  for (let i = 0; x < 330; i++) {
    const w = 3.2 + 3.4 * hash(i, 31 + 7 * row);
    const swell = 0.35 + 0.65 * Math.sin(((x - 118) / 220) * Math.PI) ** 0.7;
    const h = (6 + 20 * hash(i, 32 + 7 * row) ** 1.4) * swell * v;
    const lean = 2.4 * (hash(i, 33 + 7 * row) - 0.5);
    pts.push(P(x, TOP - 1.5 * v * hash(i, 34 + 7 * row)), P(x + w * 0.28 + lean * 0.4, TOP - h * 0.62), P(x + w * 0.45 + lean, TOP - h), P(x + w * 0.72 + lean * 0.7, TOP - h * 0.7), P(x + w, TOP - 2 * v * hash(i, 35 + 7 * row)));
    x += w;
  }
  return [...pts, P(332, TOP + 2)];
}
export const PEN = { YP, TOP, BLOCK, g, cast: penCast, needles };
export const penPose = (p: number) => {
  const u = ramp(p, 0.5, 0.92);
  return { run: ramp(p, 0, 0.12), fill: ramp(p, 0.09, 0.36), v: 1 - (1 - ramp(p, 0.35, 0.52)) ** 2, u, cold: ramp(p, 0.9, 0.94), loose: ramp(p, 0.94, 1), solid: ramp(u, 0, 0.25) };
};
const COARSE = scatter(110, 78, 238, 50, 6.2, 5);

/** Metal and sand at the scale of the grains: v = depth of the penetration 0..1, solid, loose = the sand falls off. */
function grainsView(good: boolean, wet: number, v: number, solid: number, loose: number): Shape[] {
  const [x0, x1, y0, y1] = [8, 360, 302, 400];
  const ys = 376; // surface of the pattern
  const [r, pitch] = good ? [4.7, 10] : [10.4, 24.5];
  const rows = Math.ceil((ys - y0) / (pitch * 0.84)) + 1;
  const coat = good ? 5 : 0;
  const grains = Array.from({ length: rows }, (_, j) => Array.from({ length: Math.ceil((x1 - x0) / pitch) + 2 }, (_, i) => P(x0 - 8 + (i + (j % 2) / 2) * pitch + pitch * 0.14 * (hash(i, j) - 0.5), ys - coat - r * 0.98 - j * pitch * 0.84 + pitch * 0.1 * (hash(i, j + 9) - 0.5)))).flat();
  /** Front of the metal in the pores. */
  const front = (x: number): number => {
    if (good) return ys;
    const n = 0.5 + 0.3 * Math.sin(x * 0.041 + 1) + 0.26 * Math.sin(x * 0.113 + 2.4) + 0.12 * Math.sin(x * 0.21);
    return ys - 76 * v * Math.max(0.05, n) - 2.6 * Math.abs(Math.sin(((x - x0) / pitch) * Math.PI)) * Math.min(1, v * 6);
  };
  const line0 = Array.from({ length: 119 }, (_, i) => P(x0 + (i * (x1 - x0)) / 118, front(x0 + (i * (x1 - x0)) / 118)));
  const metal = [...line0, P(x1, y1), P(x0, y1)];
  const level = lerp(y1 + 2, ys, wet);
  const drop = 60 * loose ** 1.5;
  return inset(8, 284, 352, 116, good ? 'Close-up: fine grains with a mould wash' : 'Close-up: coarse, loose grains', [
    clipTo(rect(x0 + 1, y0, x1 - x0 - 2, y1 - y0 - 1), [
      ...(v > 0 ? [poly(metal, LIQUID), ...(solid > 0 ? [poly(metal, 'work', { op: solid })] : []), line(line0, solid >= 1 && !good ? 'force' : solid >= 1 ? 'edge' : '#8f4514', solid >= 1 ? 1.5 : 1)] : wet > 0 ? [box(x0, level, x1 - x0, y1 - level, LIQUID)] : []),
      ...(good ? [box(x0, ys - coat - drop, x1 - x0, coat, '#dfe7ee', { stroke: 'edge', w: 0.8, op: 1 - loose })] : []),
      ...grains.map((q, i) => { const held = !good && front(q.x) < q.y + 1; return poly(blob(held ? q : P(q.x + 8 * loose * (hash(i, 3) - 0.5), q.y - drop), r, r * 0.95, i, 0.1, good ? 7 : 11), 'sand', { stroke: 'edge', w: good ? 0.6 : 0.8, op: held ? 1 : 1 - loose }); }),
      ...(!good && v > 0.02 && v < 0.98 ? [70, 184, 298].map((x) => vec(P(x, y1 - 2), P(x, y1 - 24), 'velocity', undefined, 2)) : []),
    ]),
  ]);
}

export function penetration(p: number): Scene {
  const { run, fill, v, u, cold, loose, solid } = penPose(p);
  const c = penCast();
  const col = (good: boolean): Shape[] => {
    const spikes = needles(v);
    return [
      group([
        ...flask(YP),
        ...heated(c, u, cold),
        ...(good ? [] : COARSE.map((q, i) => circ(q, 2.2 + 0.5 * hash(i, 2), 'sand', { stroke: 'muted', w: 0.6, op: Math.min(1, (q.y - 74) / 26, (q.x - 108) / 22, (350 - q.x) / 22) }))),
        ...openings([BLOCK, g.open]),
      ], { op: 1 - 0.75 * loose }),
      ...(good || v <= 0 ? [] : [poly(spikes, LIQUID), ...(solid > 0 ? [poly(spikes, 'work', { op: solid })] : [])]),
      ...(u > 0 ? frozenMetal(c, u, { cold }) : [...g.run(run), ...running(BLOCK, { x: 112, gate: [g.low, g.high] }, fill)]),
      ...(good
        ? [line([P(112, TOP - 1.6), P(344, TOP - 1.6)], '#8fb4cf', 2.4, { op: 1 - loose })]
        : v > 0 ? [box(118, TOP + 0.4, 220, 3.4, u > 0 && solid >= 1 ? 'work' : LIQUID), line(spikes.slice(1, -1), solid >= 1 ? 'force' : '#8f4514', solid >= 1 ? 1.1 : 0.7),
            ...COARSE.filter((q) => q.y > TOP - 22 && hash(Math.round(q.x), 7) < 0.55).map((q) => circ(q, 2, 'sand', { stroke: 'edge', w: 0.6, op: Math.min(1, 0.4 + v) * (q.y > TOP - 15 || loose <= 0 ? 1 : 1 - loose) }))] : []),
      ...pouring(46, ramp(p, 0, 0.36)),
      ...grainsView(good, ramp(p, 0.3, 0.36), good ? (p >= 0.36 ? 1 : 0) : v, solid, loose),
    ];
  };
  return {
    shapes: pair(
      [...col(false), ...(v > 0.5 ? [lead(P(238, TOP - 12), P(300, 40), 'Penetration', 'middle')] : []), txt(184, 418, 'Very fluid metal runs into the pores between the grains:'), txt(184, 433, 'the surface becomes a mixture of metal and sand', 'middle', 'note')],
      [...col(true), lead(P(262, TOP - 1.6), P(318, 40), 'Mould wash', 'middle'), txt(184, 418, 'Fine, firmly packed sand and a mould wash:'), txt(184, 433, 'the pores are closed, the casting comes out smooth', 'middle', 'note')],
      'Coarse, loose sand', 'Fine sand with a wash', 92, CH,
    ),
    view: 'Section, sand mould',
    phase: p < 0.36 ? 'the mould fills' : p < 0.5 ? 'the metal enters the pores of the mould' : u < 1 ? 'solidification' : 'shake-out',
    stages: [['Fill', 0.36], ['Enters the pores', 0.5], ['Freeze', 0.92], ['Shake-out', 1]],
    hud: [['Defect class', 'defective surface: metal and sand grown together'], ['Cause', 'too fluid metal, coarse sand'], ['Remedy', 'packing density, finer sand, mould wash']],
  };
}

// ───────────────────────────── mould shift ─────────────────────────────

const YS = 164;
const [D0, D1] = [122, 324];
const SHIFT = 11;
const upper = (dx: number): Pt[] => [P(D0 + dx, YS), P(D0 + 5 + dx, 108), P(D0 + 11 + dx, 102), P(D1 - 11 + dx, 102), P(D1 - 5 + dx, 108), P(D1 + dx, YS)];
const LOWER: Pt[] = [P(D1, YS), P(D1 - 5, 220), P(D1 - 11, 226), P(D0 + 11, 226), P(D0 + 5, 220), P(D0, YS)];
const XC = 40; // sprue of the drag
const gate = (dx: number) => gating(XC + dx, YS + 13, 13, D0, dx);
const cavity = (dx: number): Pt[] => [...upper(dx), ...LOWER];
const shiftCast = (dx: number): Casting => casting(`shift ${dx}`, () => ({ x0: 8, y0: 40, w: 366, h: 228, metal: [cavity(dx), gate(dx).metal], air: [gate(dx).air] }));

export const MOVED = { YS, D0, D1, XC, SHIFT, upper, LOWER, gate, cavity, cast: shiftCast };
/** Cope over (dy) and beside (dx) its place, pouring, freezing, shake-out. */
export function shiftPose(p: number, good: boolean) {
  const close = ramp(p, 0, 0.14);
  return { close, dy: 19 * (1 - close) ** 2, dx: good ? 0 : SHIFT * smooth(ramp(p, 0.03, 0.125)), run: ramp(p, 0.17, 0.27), fill: ramp(p, 0.24, 0.46), u: ramp(p, 0.48, 0.9), cold: ramp(p, 0.88, 0.92), loose: smooth(ramp(p, 0.92, 1)) };
}

/** Half of the flask with its sand. */
const half = (y0: number, y1: number, at: number): Shape[] => [
  box(MX0 + 7, y0, MX1 - MX0 - 14, y1 - y0, 'sand', { at: P(MX0, at) }),
  ...[MX0, MX1 - 7].map((x) => box(x, y0, 7, y1 - y0, 'die', { stroke: 'edge', w: 1, at: P(x, y0) })),
  line([P(MX0 + 7, y0), P(MX1 - 7, y0)], 'edge', 1),
  line([P(MX0 + 7, y1), P(MX1 - 7, y1)], 'edge', 1),
];

/** The right end of the parting line, four times larger. */
function step(good: boolean, dx: number, dy: number, level: number, solid: number, loose: number): Shape[] {
  const K = 4.2;
  const [x0, x1, y0, y1] = [8, 360, 302, 400];
  const ym = 351;
  const xd = 176;
  const up = P(xd + dx * K, ym - dy * K);
  const upS = [P(up.x, up.y), P(up.x - 5, y0 - 90), P(x1 + 60, y0 - 90), P(x1 + 60, up.y)];
  const loS = [P(xd, ym), P(xd - 5, y1 + 4), P(x1 + 60, y1 + 4), P(x1 + 60, ym)];
  const metal = [P(x0, y0 - 90), P(up.x - 5, y0 - 90), P(up.x, ym), P(xd, ym), P(xd - 5, y1 + 4), P(x0, y1 + 4)];
  const y = ym + (level - YS) * K;
  return inset(8, 284, 352, 116, good ? 'Close-up: both halves flush at the parting line' : 'Close-up: step at the parting line', [
    clipTo(rect(x0 + 1, y0, x1 - x0 - 2, y1 - y0 - 1), [
      ...(y < y1 ? [clipAll([metal], [box(x0, y, 352, 900, LIQUID), ...(solid > 0 ? [box(x0, y0 - 90, 352, 220, 'work', { op: solid })] : [])])] : []),
      group([poly(loS, 'sand', { stroke: 'edge', w: 1 }), poly(upS, 'sand', { stroke: 'edge', w: 1 })], { op: 1 - loose }),
      ...(y < y0 ? [line(metal.slice(1, 5), solid >= 1 && !good ? 'force' : 'edge', solid >= 1 ? 2 : 1.2)] : []),
      ...(loose < 1 ? [txt(x1 - 10, y0 + 22, 'cope', 'end', 'note'), txt(x1 - 10, y1 - 14, 'drag', 'end', 'note')] : []),
      ...(!good && dy <= 0 ? [line([P(xd, ym), P(xd, ym - 36)], 'muted', 0.8, { dash: '3 3' }), dim(P(xd, ym - 26), P(up.x, ym - 26), 0, 'shift')] : []),
    ]),
  ]);
}

export function moldShift(p: number): Scene {
  const { close, run, fill, u, cold, loose } = shiftPose(p, true);
  const col = (good: boolean): Shape[] => {
    // the cope comes down; without pins it lands beside its place
    const { dx, dy } = shiftPose(p, good);
    const q = gate(good ? 0 : SHIFT);
    const cav = cavity(good ? 0 : SHIFT);
    const c = shiftCast(good ? 0 : SHIFT);
    const e = { x: D0, gate: [q.low, q.high] as [number, number] };
    const pins: Shape[] = good ? [MX0 - 3, MX1 - 7].flatMap((x) => [box(x, YS, 10, 12, 'steel', { stroke: 'edge', w: 1 }), poly([P(x + 3, YS + 16), P(x + 3, YS - 18), P(x + 5, YS - 22), P(x + 7, YS - 18), P(x + 7, YS + 16)], 'steel', { stroke: 'edge', w: 0.9 })]) : [];
    const ears: Shape[] = good ? [MX0 - 3, MX1 - 7].map((x) => box(x, YS - 12, 10, 12, 'steel', { stroke: 'edge', w: 1 })) : [];
    const cope = [...half(MY0, YS, YS), ...ears, ...(close < 1 ? [poly(upper(0), 'bg', { stroke: 'edge', w: 1.2 }), poly([P(XC - 27, MY0), P(XC + 27, MY0), P(XC + 10, 86), P(XC + 6.5, YS), P(XC - 6.5, YS), P(XC - 10, 86)], 'bg', { stroke: 'edge', w: 1.2 })] : [])];
    const level = fill > 0 ? runSection(cav, e, fill).top(D1 - 20) : 999;
    return [
      group([
        ...half(YS, MY1, YS + 17), ...pins,
        ...(close < 1 ? [poly(LOWER, 'bg', { stroke: 'edge', w: 1.2 }), poly([P(XC - 10, YS), P(XC - 10, q.low), P(XC - 9, q.low + 5), P(XC + 5, q.low + 5), P(XC + 7, q.low), P(D0 + 2, q.low), P(D0 + 2, YS)], 'bg', { stroke: 'edge', w: 1.2 }), poly([P(D0 - 2, YS + 0.8), P(D0 + 5, YS + 0.8), P(D0 + 5, q.low - 0.8), P(D0 - 2, q.low - 0.8)], 'bg')] : []),
        place(cope, dx, -dy),
        ...(close >= 1 ? [...heated(c, u, cold, [rect(MX0 + 7 + dx, MY0, MX1 - MX0 - 14, YS - MY0), rect(MX0 + 7, YS, MX1 - MX0 - 14, MY1 - YS)]), ...openings([cav, q.open])] : []),
      ], { op: 1 - loose }),
      ...(u > 0 ? frozenMetal(c, u, { cold }) : [...q.run(run), ...running(cav, e, fill)]),
      ...pouring(XC + (good ? 0 : SHIFT), ramp(p, 0.17, 0.46)),
      ...(good ? [] : [
        ...(p > 0.03 && p < 0.17 ? [vec(P(188, 74), P(222, 74), 'velocity', undefined, 2.4)] : []),
        ...(u >= 1 ? [line([P(D0, YS), P(D0 + SHIFT, YS), P(D0 + SHIFT + 1, YS - 12)], 'force', 2.2), line([P(D1 - 1, YS + 12), P(D1, YS), P(D1 + SHIFT, YS)], 'force', 2.2)] : []),
      ]),
      ...step(good, dx, dy, level, ramp(u, 0.02, 0.4), loose),
    ];
  };
  return {
    shapes: pair(
      [...col(false), ...(close >= 1 ? [lead(P(D1 + SHIFT / 2, YS), P(306, 40), 'Step', 'middle')] : []), txt(184, 418, 'The cope has shifted sideways on the drag:'), txt(184, 433, 'the casting has a step at the parting line', 'middle', 'note')],
      [...col(true), ...(loose < 0.2 ? [lead(P(MX1 - 2, YS - 14), P(318, 40), 'Pin', 'middle')] : []), txt(184, 418, 'Pins and bushings guide the cope onto the drag:'), txt(184, 433, 'both halves of the cavity fit together', 'middle', 'note')],
      'Flask without pins', 'Flask with pins', 92, CH,
    ),
    view: 'Section, sand mould',
    phase: close < 1 ? 'the cope is put on the drag' : p < 0.48 ? 'pouring' : u < 1 ? 'solidification' : 'shake-out',
    stages: [['Close the mould', 0.16], ['Pour', 0.48], ['Freeze', 0.92], ['Shake-out', 1]],
    hud: [['Defect class', 'incorrect shape: step at the parting line'], ['Cause', 'cope displaced against the drag'], ['Remedy', 'locating pins, tight flasks']],
  };
}
