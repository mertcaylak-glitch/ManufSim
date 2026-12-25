/** Slush casting: metal poured into the bore (calculated by scripts/sim, case `slush`) and poured out over the lip. */
import { rotate } from '../../core/shapes';
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import flow from '../flow/liquid/slush.json';
import { liquidAt } from '../flow/liquid';
import { SLUSH_BORE } from './scene';

const P = (x: number, y: number): Pt => ({ x, y });
/** Bore with the space above it through which the stream falls; coordinates about the trunnion. */
export const SLUSH_OPEN: Pt[] = [P(-52, -112), ...SLUSH_BORE, P(52, -112)];
/** x of the stream, and top of the calculated part of it. */
export const SLUSH_JET = { x: 10, y: -107 };
/** Share of the stage at which the ladle is empty; then the metal comes to rest. */
export const SLUSH_FILLED = flow.filled;

const area = (l: Pt[]) => Math.abs(l.reduce((a, p, i) => { const q = l[(i + 1) % l.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2;

/** Outlines of the metal at the share u of the filling stage. */
export const slushLoops = (u: number): Pt[][] => liquidAt(flow, u);

/** Highest metal over x without the stream: the free surface for the 3D body (NaN where it is dry). */
export function slushSurface(u: number): (x: number) => number {
  const loops = slushLoops(u).filter((l) => area(l) > 30);
  const read = (x: number) => {
    let y = Infinity;
    for (const l of loops) l.forEach((a, i) => { const b = l[(i + 1) % l.length]; if (a.x <= x !== b.x <= x) y = Math.min(y, a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x)); });
    return y < Infinity ? y : NaN;
  };
  const [a, b] = [SLUSH_JET.x - 9, SLUSH_JET.x + 9];
  const [ya, yb] = [read(a), read(b)];
  return (x) => (x > a && x < b ? lerp(ya, yb, (x - a) / (b - a)) : read(x));
}

/** Where the falling stream ends: its tip, or the metal it has reached. */
export function slushFoot(u: number): number {
  const loops = slushLoops(u);
  const y = slushSurface(u)(SLUSH_JET.x);
  if (Number.isFinite(y) && y > SLUSH_JET.y + 6) return y + 2;
  return Math.max(SLUSH_JET.y, ...loops.flatMap((l) => l.filter((q) => Math.abs(q.x - SLUSH_JET.x) < 6).map((q) => q.y)));
}

/** Path of the metal that leaves the shell: over the rim of the mould, then down in free fall. t = half thickness. */
export function slushOutflow(lip: Pt, outer: Pt[], angle: number, bottom: number, w: number): { x: number; y: number; t: number }[] {
  const o = rotate(outer, P(0, 0), (angle * Math.PI) / 180);
  const edge = o[o.length - 1];
  const len = Math.hypot(edge.x - lip.x, edge.y - lip.y) || 1;
  const [ux, uy] = [(edge.x - lip.x) / len, (edge.y - lip.y) / len];
  const n = P(uy, -ux); // out of the mouth
  const over = [0, 0.35, 0.7, 1].map((s) => { const t = lerp(0.62, 0.42, s) * w; return { x: lerp(lip.x, edge.x, s) + n.x * t, y: lerp(lip.y, edge.y, s) + n.y * t, t }; });
  const last = over[3];
  const h = Math.max(0, bottom - last.y);
  // it leaves the edge along the rim
  const fall = Array.from({ length: 12 }, (_, i) => {
    const s = ((i + 1) / 12) ** 1.6;
    const y = last.y + h * s;
    const dy = y - last.y;
    return { x: last.x + clamp(ux, 0, 1) * 9 * (1 - Math.exp(-dy / 26)), y, t: Math.max(0.9, last.t / (1 + dy / 22) ** 0.25) };
  });
  return [...over, ...fall];
}
