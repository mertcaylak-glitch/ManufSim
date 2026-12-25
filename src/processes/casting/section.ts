/**
 * Metal running into a cavity that is given only by its section (galleries of methods and defects): the flow of flow.ts in
 * a plane, 1 px taken as 1 mm. The filled share of the section is exact at any time.
 */
import type { Pt } from '../../core/geometry2d';
import { polygonArea } from '../../core/geometry2d';
import { simulatePour, type Pour } from './flow';
import { jetOutline, wetRuns } from './pour';

export interface Entry {
  /** Place where the metal enters: x of the gate (its lower and upper edge in `gate`), or of a stream from above. */
  x: number;
  gate?: [low: number, high: number];
  /** Cores in the cavity: the metal runs through the opening below them. */
  cores?: Pt[][];
  /** Largest speed at the entry, mm/s; small = calm filling. Time of filling, s. */
  v?: number;
  T?: number;
}

export interface Running {
  /** Outlines of the metal. */
  metal: Pt[][];
  /** Surface at x (px, y down). */
  top: (x: number) => number;
  drops: { x: number; y: number; r: number }[];
}

const cache = new Map<string, Pour>();

export function runSection(cav: readonly Pt[], e: Entry, f: number): Running {
  const [x0, x1] = [Math.min(...cav.map((q) => q.x)), Math.max(...cav.map((q) => q.x))];
  const T = e.T ?? 1.6;
  const D = 10;
  /** Lowest stretch of the cavity above a point of the base line. */
  const at = (x: number): { floor: number; ceil: number } | undefined => {
    const ys: number[] = [];
    for (const loop of [cav, ...(e.cores ?? [])])
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length];
        if (a.x <= x !== b.x <= x) ys.push(a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
      });
    ys.sort((a, b) => b - a);
    return ys.length > 1 ? { floor: -ys[0], ceil: -ys[1] } : undefined;
  };
  /** Area below the cores. */
  const open = () => { let q = 0; for (let x = x0 + 0.5; x < x1; x++) { const c = at(x); if (c) q += c.ceil - c.floor; } return q; };
  const key = JSON.stringify([cav, e]);
  let run = cache.get(key);
  if (!run) {
    run = simulatePour({
      x0, x1, depth: D, at: (x) => at(x),
      gate: { x: e.x, half: D, z0: -(e.gate?.[0] ?? 0), z1: -(e.gate?.[1] ?? 0) + (e.gate ? 0 : 8) },
      inlet: e.gate ? undefined : { x: e.x, r: 4, w: e.v ?? 700 },
      stop: x1, tFill: T, Q: ((e.cores ? open() : polygonArea(cav)) * 2 * D) / T, vMax: e.v ?? 1500,
    });
    if (cache.size >= 12) cache.delete(cache.keys().next().value as string);
    cache.set(key, run);
  }
  const s = run.state(f);
  const top = (x: number) => -s.level(x, 0);
  const jet = jetOutline(s.jet.map((q) => ({ x: q.x, y: -q.z, t: q.t / 2, half: q.half })));
  return {
    metal: [...wetRuns(x0, x1, top, (x) => { const q = at(x); return q ? -q.floor : NaN; }), ...(jet.length ? [jet] : [])],
    top,
    drops: s.drops.map((q) => ({ x: q.x, y: -q.z, r: Math.min(2, Math.max(0.7, q.r)) })),
  };
}
