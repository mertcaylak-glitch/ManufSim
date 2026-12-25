/** Shared drawing parts of the defect galleries: two columns, left with the defect, right the same process done well. */
import { arcPts, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import type { Fill, Shape } from '../../core/shapes';
import { P, TAU, hash, line, place, poly, txt } from '../../core/tech';

export const VW = 760;
export const VH = 340;
/** Height of the casting scenes: mould above, detail of the mechanism below. */
export const CH = 440;
/** Left edge of the right column. */
export const COL = 384;

export const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
export const smooth = (u: number) => u * u * (3 - 2 * u);

/** The two columns with their headings (tx: their left edge in the column). Both are drawn in the same local coordinates (368 × 340). */
export function pair(bad: Shape[], good: Shape[], badTitle: string, goodTitle: string, tx = 10, vh = VH): Shape[] {
  return [
    place(bad, 4, 0),
    place(good, COL, 0),
    line([P(COL - 6, 8), P(COL - 6, vh - 8)], 'muted', 0.8, { dash: '4 4' }),
    txt(4 + tx, 20, badTitle, 'start', 'title'),
    txt(COL + tx, 20, goodTitle, 'start', 'title'),
  ];
}

/** Void in the metal, outlined in red so that it is found at once. */
export const voidAt = (pts: Pt[]): Shape => poly(pts, 'bg', { stroke: 'force', w: 1.2 });
/** Dark red that is seen on hot (orange) and cold (grey) metal in both themes. */
export const CRACK = '#7d0f1c';
/** Crack, lap or seam. */
export const crack = (pts: Pt[], w = 1.6): Shape => line(pts, CRACK, w, { join: 'miter' });

/** Uneven round outline (gas bubble, globule, sand grain). */
export const blob = (c: Pt, a: number, b: number, seed: number, rough = 0.12, n = 18): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const k = 1 - rough + 2 * rough * hash(i, seed);
    return P(c.x + a * k * Math.cos((i * TAU) / n), c.y + b * k * Math.sin((i * TAU) / n));
  });

/** Zigzag from a to b, with the open length u (0..1) measured from a. */
export function zigzag(a: Pt, b: Pt, u: number, amp = 2.4, n = 7, seed = 1): Pt[] {
  if (u <= 0) return [];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l = Math.hypot(dx, dy) || 1;
  const m = Math.max(1, Math.ceil(n * u));
  return Array.from({ length: m + 1 }, (_, i) => {
    const t = Math.min(u, i / n);
    const o = i === 0 || i === m ? 0 : (hash(i, seed) > 0.5 ? 1 : -1) * amp * (0.5 + 0.5 * hash(i, seed + 3));
    return P(a.x + dx * t - (dy / l) * o, a.y + dy * t + (dx / l) * o);
  });
}

/** Outline between key shapes with the same number of points; u runs over all of them. */
export function morph(keys: readonly (readonly Pt[])[], u: number): Pt[] {
  const s = clamp(u, 0, 1) * (keys.length - 1);
  const i = Math.min(keys.length - 2, Math.floor(s));
  const t = smooth(s - i);
  return keys[i].map((q, j) => P(lerp(q.x, keys[i + 1][j].x, t), lerp(q.y, keys[i + 1][j].y, t)));
}

export const disc = (x: number, y: number, r: number, n = 40): Pt[] => arcPts(x, y, r, 0, TAU, n).slice(0, -1);
export const outline = (pts: Pt[], c: Fill = 'edge', w = 1): Shape => poly(pts, 'none', { stroke: c, w });
