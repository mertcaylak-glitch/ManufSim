/** Metal drawn from the calculated temperatures (freeze.ts): colours of the mush, front, crystals, cavities, heat in the mould. */
import type { Pt } from '../../core/geometry2d';
import { rect, type Fill, type Shape } from '../../core/shapes';
import { clipAll, group, line, poly } from '../../core/tech';
import { cavities, freeze, isotherm, warm, type Freeze, type FreezeInput, type Frozen } from './freeze';

/** Liquid metal at the pouring temperature. */
export const LIQUID: Fill = '#fbb65a';
/** Bright surface of running metal. */
export const SHEEN: Fill = '#ffe6b8';
/** Mushy metal: [temperature, colour], from the solidus up. */
const MUSH: [number, Fill][] = [[0.86, '#c96a2c'], [0.875, '#d67831'], [0.89, '#e18638'], [0.905, '#ea9340'], [0.92, '#f19e48'], [0.94, '#f6aa51'], [0.965, LIQUID]];
/** Glow of the solid metal, laid over the metal colour. */
const GLOW = [0.56, 0.62, 0.68, 0.74, 0.79, 0.83];

const store = new Map<string, unknown>();
/** Result calculated once and kept while it is in use. */
export function once<T>(key: string, make: () => T): T {
  const v = (store.has(key) ? store.get(key) : make()) as T;
  store.delete(key);
  store.set(key, v); // most recent last
  if (store.size > 8) store.delete(store.keys().next().value as string);
  return v;
}

export interface Casting {
  f: Freeze;
  loops: Pt[][];
}

export const casting = (key: string, o: () => FreezeInput): Casting =>
  once(`cast ${key}`, () => {
    const q = o();
    return { f: freeze(q), loops: q.metal };
  });

/** Freezing metal: temperature colours, front, crystals, cavities. u = share of the calculated time, cold = fades to the cold casting. */
export function frozenMetal(c: Casting, u: number, o: { cold?: number; hole?: (q: Pt) => Partial<Extract<Shape, { k: 'poly' }>>; grains?: boolean } = {}): Shape[] {
  const { f, loops } = c;
  const z = f.at(u);
  const cold = o.cold ?? 0;
  const xs = loops.flat();
  const [x0, y0] = [Math.min(...xs.map((q) => q.x)), Math.min(...xs.map((q) => q.y))];
  const all = rect(x0, y0, Math.max(...xs.map((q) => q.x)) - x0, Math.max(...xs.map((q) => q.y)) - y0);
  const band = (T: number, fill: Fill, op?: number): Shape[] => {
    const l = isotherm(z, f, T);
    return l.length ? [poly(l[0], fill, { holes: l.slice(1), op })] : [];
  };
  const front = u >= f.uSolid ? [] : isotherm(z, f, 0.86);
  return [
    ...loops.map((q) => poly(q, 'none', { stroke: 'edge', w: 2.2 })),
    clipAll(loops, [
      poly(all, 'work'),
      ...(cold < 1 ? [group(GLOW.flatMap((T) => band(T, '#d2541a', 0.15)), { op: 1 - cold })] : []),
      ...(o.grains === false ? [] : f.grains.map((q) => q.filter((s) => s.u <= u).map((s) => s.p)).filter((q) => q.length > 2).map((q) => line(q, 'shade', 0.55, { op: 0.5 }))),
      ...MUSH.flatMap(([T, fill]) => band(T, fill)),
      ...front.map((q) => line([...q, q[0]], '#8f4514', 0.9, { op: 0.8 })),
      ...voids(z, f, o.hole),
    ]),
  ];
}

const voids = (z: Frozen, f: Freeze, look?: (q: Pt) => Partial<Extract<Shape, { k: 'poly' }>>): Shape[] => cavities(z, f).filter((l) => l.length > 9).map((l) => poly(l, 'bg', { stroke: 'edge', w: 1, ...look?.(l[0]) }));

/** Mould heated by the metal; draw it on the sand, before the cavity. */
export function heated(c: Casting, u: number, cold = 0, sand: Pt[][]): Shape[] {
  if (u <= 0 || cold >= 1) return [];
  const z = c.f.at(u);
  return [group([clipAll(sand, [0.12, 0.22, 0.34, 0.48].flatMap((T) => { const l = warm(z, c.f, T); return l.length ? [poly(l[0], '#a34a12', { holes: l.slice(1), op: 0.13 })] : []; }))], { op: 1 - cold })];
}
