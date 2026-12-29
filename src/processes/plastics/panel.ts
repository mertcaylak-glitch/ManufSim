/** Small x–y diagram for the supporting panels of a drawing: axes, curves, reference lines and the live point. */
import type { Pt } from '../../core/geometry2d';
import type { Fill, Shape } from '../../core/shapes';
import { P, circ, inset, line, txt } from '../../core/tech';

export interface Curve {
  pts: readonly (readonly [number, number])[];
  color?: Fill;
  w?: number;
  dash?: string;
  op?: number;
  /** Curve name, written at point index `at` (default: last point). */
  label?: string;
  at?: number;
  anchor?: 'start' | 'middle' | 'end';
  dy?: number;
}

export interface PlotSpec {
  x: [number, number];
  y: [number, number];
  xLabel: string;
  yLabel: string;
  xTicks?: [number, string][];
  yTicks?: [number, string][];
  curves: Curve[];
  /** Horizontal reference lines; the label sits at the right end unless 'start' or the x-value of its middle is given. */
  hRef?: ([number, string] | [number, string, 'start' | 'end' | number])[];
  /** Vertical reference lines. */
  vRef?: [number, string][];
  /** Live operating points. */
  live?: { at: [number, number]; text?: string; anchor?: 'start' | 'middle' | 'end'; dx?: number; dy?: number }[];
  left?: number;
}

/** Map from diagram to drawing coordinates of `plotPanel` with the same frame. */
export function plotMap(x: number, y: number, w: number, h: number, s: Pick<PlotSpec, 'x' | 'y' | 'left'>) {
  const X0 = x + (s.left ?? 40);
  const X1 = x + w - 14;
  const Y0 = y + h - 28;
  const Y1 = y + 36;
  return {
    X0,
    X1,
    Y0,
    Y1,
    at: (a: number, b: number): Pt => P(X0 + ((X1 - X0) * (a - s.x[0])) / (s.x[1] - s.x[0] || 1), Y0 + ((Y1 - Y0) * (b - s.y[0])) / (s.y[1] - s.y[0] || 1)),
  };
}

export function plotPanel(x: number, y: number, w: number, h: number, title: string, s: PlotSpec, extra: Shape[] = []): Shape[] {
  const m = plotMap(x, y, w, h, s);
  const { X0, X1, Y0, Y1 } = m;
  const out: Shape[] = [];
  for (const [v, t] of s.yTicks ?? []) {
    const q = m.at(s.x[0], v);
    out.push(line([P(X0 - 3, q.y), P(X0, q.y)], 'ink', 0.9), line([P(X0, q.y), P(X1, q.y)], 'muted', 0.5, { op: 0.35 }), txt(X0 - 6, q.y + 3.5, t, 'end', 'note'));
  }
  for (const [v, t] of s.xTicks ?? []) {
    const q = m.at(v, s.y[0]);
    out.push(line([P(q.x, Y0), P(q.x, Y0 + 3)], 'ink', 0.9), txt(q.x, Y0 + 12, t, 'middle', 'note'));
  }
  for (const [v, t, side] of s.hRef ?? []) {
    const q = m.at(s.x[0], v);
    out.push(line([P(X0, q.y), P(X1, q.y)], 'ink', 0.9, { dash: '5 3', op: 0.7 }), typeof side === 'number' ? txt(m.at(side, v).x, q.y - 4, t, 'middle', 'note') : side === 'start' ? txt(X0 + 4, q.y - 4, t, 'start', 'note') : txt(X1 - 2, q.y - 4, t, 'end', 'note'));
  }
  for (const [v, t] of s.vRef ?? []) {
    const q = m.at(v, s.y[0]);
    const right = q.x > X1 - 76;
    out.push(line([P(q.x, Y0), P(q.x, Y1)], 'ink', 0.9, { dash: '5 3', op: 0.7 }), txt(q.x + (right ? -4 : 4), Y1 + 5, t, right ? 'end' : 'start', 'note'));
  }
  out.push(...extra);
  for (const c of s.curves) out.push(line(c.pts.map(([a, b]) => m.at(a, b)), c.color ?? 'velocity', c.w ?? 1.7, { dash: c.dash, op: c.op }));
  for (const c of s.curves) {
    if (!c.label || c.pts.length === 0) continue;
    const q = c.pts[Math.min(c.pts.length - 1, c.at ?? c.pts.length - 1)];
    const at = m.at(q[0], q[1]);
    out.push({ k: 'text', at: P(at.x + (c.anchor === 'start' ? 5 : c.anchor === 'end' ? -5 : 0), at.y + (c.dy ?? -5)), text: c.label, anchor: c.anchor ?? 'end', tone: 'note', fill: c.color ?? 'velocity' });
  }
  out.push(line([P(X0, Y1 - 4), P(X0, Y0), P(X1, Y0)], 'ink', 1), txt(x + 8, y + 27, s.yLabel, 'start', 'note'), txt(X1, Y0 + 23, s.xLabel, 'end', 'note'));
  for (const l of s.live ?? []) {
    const q = m.at(l.at[0], l.at[1]);
    out.push(circ(q, 3.6, 'force', { stroke: 'var(--t-sheet)', w: 1 }));
    // keep the label inside the frame: flip it to the left near the right edge
    const flip = (l.anchor ?? 'start') === 'start' && q.x > X1 - 64;
    if (l.text) out.push(txt(q.x + (flip ? -Math.abs(l.dx ?? 7) : (l.dx ?? 7)), q.y + (l.dy ?? -6), l.text, flip ? 'end' : (l.anchor ?? 'start')));
  }
  return inset(x, y, w, h, title, out);
}

/** Round "nice" ticks from 0 to max (3–5 intervals). */
export function niceTicks(max: number, n = 4): [number, string][] {
  if (!(max > 0)) return [[0, '0']];
  const raw = max / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((q) => q * p).find((q) => q >= raw) ?? 10 * p;
  const out: [number, string][] = [];
  for (let v = 0; v <= max * 1.0001; v += step) out.push([v, String(Number(v.toPrecision(3)))]);
  return out;
}
