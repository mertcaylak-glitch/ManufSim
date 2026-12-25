/**
 * Playback of the liquids calculated by scripts/sim/fluid.mjs (material point method with a free surface): outlines of
 * metal, polymer melt or resin that falls, runs, strikes a wall and closes over. One frame is a set of closed loops.
 */
import type { Pt } from '../../core/geometry2d';
import { clamp } from '../../core/numeric';
import type { Fill, Shape } from '../../core/shapes';
import { clipAll, poly } from '../../core/tech';

export interface LiquidFile {
  frames: number;
  /** Share of the time at which the last liquid has entered; afterwards it comes to rest. */
  filled: number;
  /** Points per loop, for every frame. */
  sizes: number[][];
  q: string;
}

const SCALE = 1 / 40;
interface Decoded {
  q: Int16Array;
  /** First number of every frame. */
  at: number[];
}
const decoded = new WeakMap<LiquidFile, Decoded>();
function numbers(f: LiquidFile): Decoded {
  let d = decoded.get(f);
  if (!d) {
    const s = atob(f.q);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    const at: number[] = [];
    let k = 0;
    for (const n of f.sizes) { at.push(k); k += 2 * n.reduce((a, c) => a + c, 0); }
    d = { q: new Int16Array(b.buffer), at };
    decoded.set(f, d);
  }
  return d;
}

/** Outlines of the liquid at the share u of the calculated time; loops inside others are gas (even-odd). */
export function liquidAt(f: LiquidFile, u: number): Pt[][] {
  const { q, at } = numbers(f);
  const i = Math.round(clamp(u, 0, 1) * (f.sizes.length - 1));
  let k = at[i];
  return f.sizes[i].map((n) => Array.from({ length: n }, () => { const p = { x: q[k] * SCALE, y: q[k + 1] * SCALE }; k += 2; return p; }));
}

/** Highest point of the liquid (px, y down) within a range of x; undefined where there is none. */
export function topOf(loops: Pt[][], x0 = -Infinity, x1 = Infinity): number | undefined {
  let y = Infinity;
  for (const l of loops) for (const p of l) if (p.x >= x0 && p.x <= x1) y = Math.min(y, p.y);
  return y < Infinity ? y : undefined;
}

/** The liquid in its cavity: `clip` = outlines of the cavity, `map` places the calculated section in the drawing. */
export function liquid(f: LiquidFile, u: number, clip: Pt[][], fill: Fill, o: { stroke?: Fill; map?: (p: Pt) => Pt; op?: number } = {}): Shape[] {
  if (u <= 0) return [];
  const loops = liquidAt(f, u).map((l) => (o.map ? l.map(o.map) : l));
  if (!loops.length) return [];
  return [clipAll(clip, [poly(loops[0], fill, { holes: loops.slice(1), stroke: o.stroke ?? '#b4601c', w: 0.9, op: o.op })])];
}
