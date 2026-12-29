/** Shrinkage cavity: the cavity comes out of the freezing calculation, with and without a riser. */
import { clipBelow, type Pt } from '../../core/geometry2d';
import { rect, type Scene, type Shape } from '../../core/shapes';
import { P, circ, inset, lead, line, poly, txt, vec } from '../../core/tech';
import { runSection } from '../casting/section';
import { FLOOR, LIQUID, casting, flask, frozenMetal, gating, heated, once, openings, pouring, running, type Casting } from './foundry';
import { CH, pair, ramp } from './parts';

const YP = 192;
const PLATE = 226; // underside of the casting
const X0 = 108;
const X1 = 346;
const [B0, B1] = [196, 274]; // boss
const TOP = 140;
const [R0, R1] = [186, 284]; // riser
const g = gating(46, YP + 12, 12, X0);
const PART: Pt[] = [P(X0, YP), P(B0, YP), P(B0, TOP), P(B1, TOP), P(B1, YP), P(X1, YP), P(X1, PLATE), P(X0, PLATE)];
const WITH: Pt[] = [P(X0, YP), P(B0, YP), P(B0, TOP), P(R0, TOP - 8), P(R0, FLOOR), P(R1, FLOOR), P(R1, TOP - 8), P(B1, TOP), P(B1, YP), P(X1, YP), P(X1, PLATE), P(X0, PLATE)];
const RISER = rect(R0 - 2, FLOOR - 2, R1 - R0 + 4, TOP - FLOOR + 2);

const cast = (riser: boolean): Casting =>
  casting(`shrink ${riser}`, () => ({
    x0: 8, y0: 40, w: 352, h: 228, metal: [riser ? WITH : PART, g.metal], air: [g.air, ...(riser ? [rect(R0 - 6, 34, R1 - R0 + 12, FLOOR - 34)] : [])], shrink: 0.12, after: 0.25,
  }));

export const SHRINK = { YP, TOP, WITH, PART, X0, B0, B1, R0, R1, g, cast };
export const shrinkPose = (p: number) => ({ run: ramp(p, 0, 0.12), fill: ramp(p, 0.09, 0.36), u: ramp(p, 0.36, 0.94), cold: ramp(p, 0.94, 1) });

const curves = (riser: boolean) =>
  once(`shrink curves ${riser}`, () => {
    const { f } = cast(riser);
    const us = Array.from({ length: 25 }, (_, i) => i / 24);
    return { part: us.map((u) => f.solid(u, PART)), riser: riser ? us.map((u) => f.solid(u, RISER)) : [] };
  });

function chart(riser: boolean, u: number): Shape[] {
  const c = curves(riser);
  const [x, y, w, h] = [50, 312, 226, 68];
  const at = (i: number, s: number): Pt => P(x + w * (i / 24) ** 1.7, y + h - h * s);
  const plot = (v: number[], col: 'ink' | 'velocity', name: string, ty: number): Shape[] => {
    const n = u * 24;
    const i = Math.min(23, Math.floor(n));
    const s = v[i] + (v[i + 1] - v[i]) * (n - i);
    return [line(v.map((q, k) => at(k, q)), col, 1.8), circ(P(x + w * u ** 1.7, y + h - h * s), 3.4, col), txt(x + w + 8, ty, name, 'start', 'note'), line([P(x + w - 14, ty - 3.5), P(x + w + 3, ty - 3.5)], col, 1.8)];
  };
  return inset(8, 284, 352, 116, 'Solid share over the freezing time (calculated)', [
    line([P(x, y - 6), P(x, y + h), P(x + w, y + h)], 'ink', 1),
    txt(x - 5, y + 5, '100 %', 'end', 'note'), txt(x - 5, y + h, '0', 'end', 'note'),
    line([P(x, y), P(x + w, y)], 'muted', 0.7, { dash: '3 3' }),
    ...plot(c.part, 'ink', 'casting', y + 30),
    ...(riser ? plot(c.riser, 'velocity', 'riser', y + 48) : []),
  ]);
}

/** The riser is wider than the boss below it: its shoulders fill with the level. */
export function shoulders(fill: number): Pt[][] {
  if (fill <= 0) return [];
  const y = runSection(WITH, { x: X0, gate: [g.low, g.high] }, fill).top(235);
  return y < TOP ? [clipBelow([P(B0, TOP), P(R0, TOP - 8), P(R0, FLOOR), P(R1, FLOOR), P(R1, TOP - 8), P(B1, TOP)], y)] : [];
}

export function shrinkage(p: number): Scene {
  const { run, fill, u, cold } = shrinkPose(p);
  const col = (good: boolean): Shape[] => {
    const cav = good ? WITH : PART;
    const c = cast(good);
    return [
      ...flask(YP),
      ...heated(c, u, cold),
      ...openings([cav, g.open]),
      ...(u > 0 ? frozenMetal(c, u, { cold, hole: (q) => (!good && q.x > X0 ? { stroke: 'force', w: 1.4 } : {}) }) : [...g.run(run), ...running(cav, { x: X0, gate: [g.low, g.high] }, fill), ...(good ? shoulders(fill).map((q) => poly(q, LIQUID)) : [])]),
      ...pouring(46, ramp(p, 0, 0.36)),
      ...(good && u > 0.04 && u < 0.72 ? [vec(P(235, 120), P(235, 168), 'velocity', undefined, 2.2)] : []),
      ...chart(good, u),
    ];
  };
  return {
    shapes: pair(
      [...col(false), ...(u > 0.5 ? [lead(P(235, 156), P(300, 40), 'Shrinkage cavity', 'middle')] : []), txt(184, 418, 'The thick boss freezes last and is cut off:'), txt(184, 433, 'no liquid replaces what the freezing takes away', 'middle', 'note')],
      [...col(true), lead(P(268, 80), P(318, 40), 'Riser', 'middle'), txt(184, 418, 'The riser is thicker and freezes after the boss:'), txt(184, 433, 'it feeds the casting, the pipe stays in the riser', 'middle', 'note')],
      'No riser', 'With a riser', 92, CH,
    ),
    view: 'Section, sand mould',
    phase: u <= 0 ? 'the mould fills' : u < 1 ? 'the liquid shrinks while it freezes' : 'solid casting',
    stages: [['Fill', 0.36], ['Freeze and shrink', 0.94], ['Cold', 1]],
    hud: [['Defect class', 'cavity: rough walls, no gas'], ['Cause', 'solidification shrinkage, e.g. Al about 7 %'], ['Remedy', 'riser that freezes after the casting (Chvorinov), chills']],
  };
}
