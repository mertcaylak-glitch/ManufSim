/** The foundry of the casting-defect scenes: flask, gating system, and metal drawn from the calculated temperatures. */
import { clipBelow, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Shape } from '../../core/shapes';
import { P, box, circ, clipAll, hash, line, poly } from '../../core/tech';
import { LIQUID, SHEEN, heated as warmed, type Casting } from '../casting/frozen';
import { ladle } from '../casting/parts';
import { runSection, type Entry } from '../casting/section';
import { ramp, smooth } from './parts';

/** Drawn part of a column with the mould; below it the detail panel. */
export const MX0 = 8;
export const MX1 = 360;
export const MY0 = 50;
export const MY1 = 266;
/** Level of the metal in the pouring cup when the mould is full. */
const FULL = MY0 + 9;
/** The same for an open riser. */
export const FLOOR = FULL;

// ───────────────────────────── mould ─────────────────────────────

/** Sand in its flask, parted at yp. */
export function flask(yp: number, o: { x0?: number; x1?: number; y0?: number; y1?: number; dx?: number; pins?: boolean; damp?: boolean } = {}): Shape[] {
  const [x0, x1, y0, y1] = [o.x0 ?? MX0, o.x1 ?? MX1, o.y0 ?? MY0, o.y1 ?? MY1];
  const wall = (x: number, a: number, b: number): Shape[] => [box(x, a, 7, b - a, 'die', { stroke: 'edge', w: 1, at: P(x0, a) })];
  return [
    box(x0 + 7, y0, x1 - x0 - 14, yp - y0, 'sand', { at: P(x0, yp) }),
    box(x0 + 7, yp, x1 - x0 - 14, y1 - yp, 'sand', { at: P(x0, yp + 17) }),
    ...(o.damp ? [box(x0 + 7, y0, x1 - x0 - 14, y1 - y0, 'water', { op: 0.35 })] : []),
    ...wall(x0, y0, yp), ...wall(x1 - 7, y0, yp), ...wall(x0, yp, y1), ...wall(x1 - 7, yp, y1),
    line([P(x0, yp), P(x1, yp)], 'edge', 1.1),
    line([P(x0 + 7, y0), P(x1 - 7, y0)], 'edge', 1),
    line([P(x0, y1), P(x1, y1)], 'edge', 1),
    ...(o.pins ? [x0 - 3, x1 - 7].flatMap((x) => [box(x, yp - 9, 10, 18, 'steel', { stroke: 'edge', w: 1 }), box(x + 3, yp - 16, 4, 32, 'steel', { stroke: 'edge', w: 0.9 })]) : []),
  ];
}

// ───────────────────────────── gating ─────────────────────────────

export interface Gating {
  /** Cup, sprue and runner as one opening, and the part of it that holds metal at the end. */
  open: Pt[];
  metal: Pt[];
  /** Air over the metal in the cup. */
  air: Pt[];
  low: number;
  high: number;
  xEnd: number;
  /** Metal on its way through, u = 0..1: outlines that are cut off by the opening, and the drawing. */
  flow(u: number): Pt[][];
  run(u: number): Shape[];
}

/** Cup and tapered sprue at xc, runner of height h with its floor at `low`, open into the cavity at xEnd. shift = sprue displaced against the runner. */
export function gating(xc: number, low: number, h: number, xEnd: number, shift = 0): Gating {
  const high = low - h;
  const xw = xc - shift;
  const open = [P(xc - 27, MY0), P(xc + 27, MY0), P(xc + 10, MY0 + 36), P(xc + 6.5, high), P(xEnd + 1.5, high), P(xEnd + 1.5, low), P(xw + 7, low), P(xw + 5, low + 5), P(xw - 9, low + 5), P(xw - 10, low), ...(shift ? [P(xw - 10, high)] : []), P(xc - 6.5, high), P(xc - 10, MY0 + 36)];
  const metal = clipBelow(open, FULL);
  const flow = (u: number): Pt[][] => {
      if (u <= 0) return [];
      if (u >= 1) return [metal];
      const fall = lerp(MY0 - 6, low + 4, Math.min(1, (u / 0.24) ** 1.6));
      const front = lerp(xc, xEnd + 8, smooth(ramp(u, 0.2, 0.6)));
      const level = lerp(low + 5, FULL, smooth(ramp(u, 0.26, 1)));
      const film = Math.min(h, lerp(3.5, h + 2, ramp(u, 0.26, 0.75)));
      const nose = Math.min(front - xc, film * 1.4);
      const s: Pt[][] = [[P(xc - 4, MY0 - 6), P(xc + 4, MY0 - 6), P(xc + 2.6, fall), P(xc - 2.6, fall)]];
      if (level < low + 5) s.push(clipBelow(open, level).filter((q) => q.x <= xw + 8));
      if (front > xc + 2) s.push([P(xw - 6, low), P(xw - 6, low - film), P(front - nose, low - film), P(front - nose * 0.35, low - film * 0.72), P(front, low - film * 0.2), P(front, low)]);
      return s;
  };
  return {
    open, metal, low, high, xEnd, flow,
    air: rect(xc - 34, MY0 - 14, 68, FULL - MY0 + 14),
    run: (u) => (u <= 0 ? [] : u >= 1 ? [poly(metal, LIQUID), line([P(xc - 23, FULL), P(xc + 23, FULL)], SHEEN, 1.2)] : [clipAll([open], flow(u).map((q) => poly(q, LIQUID)))]),
  };
}

/** Ladle and stream over the cup; u = 0..1 of the pouring. */
export const pouring = (xc: number, u: number): Shape[] => (u > 0 && u < 1 ? [poly([P(xc - 1.5, MY0 - 12), P(xc + 3.5, MY0 - 12), P(xc + 3, FULL + 1), P(xc - 2, FULL + 1)], LIQUID), ...ladle(P(xc + 2, MY0 - 13), -34 - 30 * u, 0.72 - 0.62 * u, 0.5)] : []);

export { LIQUID, casting, frozenMetal, once, type Casting } from '../casting/frozen';

// ───────────────────────────── metal ─────────────────────────────

/** Metal running into a cavity through the gate, with a bright surface. */
export function running(cav: Pt[], e: Entry, f: number): Shape[] {
  if (f <= 0) return [];
  const m = runSection(cav, e, f);
  return [...m.metal.flatMap((q) => [poly(q, LIQUID)]), ...m.metal.map((q) => { const top = q.slice(0, q.length / 2); return line(top.length > 1 ? top : q, SHEEN, 1.1, { op: 0.9 }); }), ...m.drops.map((q) => circ(P(q.x, q.y), q.r, LIQUID))];
}

/** The sand of a column heated by the metal. */
export const heated = (c: Casting, u: number, cold = 0, sand: Pt[][] = [rect(MX0 + 7, MY0, MX1 - MX0 - 14, MY1 - MY0)]): Shape[] => warmed(c, u, cold, sand);

/** Openings of the mould. */
export const openings = (l: Pt[][]): Shape[] => [...l.map((q) => poly(q, 'bg', { stroke: 'edge', w: 1.8 })), ...l.map((q) => poly(q, 'bg'))];

/** Bubbles, drops or steam that travel from a to b; t = running time. */
export function drift(a: Pt, b: Pt, t: number, n: number, seed: number, r = 1.6, fill: Fill = 'bg'): Shape[] {
  return Array.from({ length: n }, (_, i) => {
    const s = (t + i / n + 0.4 * hash(i, seed)) % 1;
    const w = 4 * Math.sin(9 * s + 6 * hash(i, seed + 1));
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const L = Math.hypot(dx, dy) || 1;
    return circ(P(a.x + dx * s - (dy / L) * w, a.y + dy * s + (dx / L) * w), r * (0.6 + 0.8 * hash(i, seed + 2)), fill, { stroke: 'velocity', w: 0.7, op: clamp(4 * Math.min(s, 1 - s), 0, 1) });
  });
}

