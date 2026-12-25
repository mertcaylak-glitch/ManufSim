/** Diagrams and drawing options shared by the material-test drawings. Pure, no React. */
import { strainColor } from '../../core/colormap';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp, niceTicks } from '../../core/numeric';
import type { Fill, Grad, Scene, Shape } from '../../core/shapes';
import { P, circ, inset, line, txt } from '../../core/tech';

export const W = 760;

export interface TestDrawing extends Scene {
  H: number;
  scale: string;
  /** Load now (N), 0 when nothing is loaded; used by the 3D view. */
  load?: number;
}

export interface TestDrawOpts {
  strain: boolean;
  /** Full scale of the strain colours. */
  eMax: number;
  /** Fill of the specimen. */
  work: Fill;
}

export const TRUE: Fill = 'heat';
export const ENG: Fill = 'velocity';
export const eCol = (o: TestDrawOpts, e: number): Fill => strainColor(e, o.eMax) as Fill;
export const stress = (v: number) => `${fmt(v, 3)} MPa`;
export const force = (N: number) => fmtScaled(scaleForce(N), 3);

// ───────────────────────────── plots ─────────────────────────────

export interface PlotOpts {
  x: [number, number];
  y: [number, number];
  xl: string;
  yl: string;
  xt?: [number, string][];
  yt?: [number, string][];
  /** Live value at the right of the title. */
  val?: string;
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** 10 to an integer power with superscript digits. */
export const pow10 = (k: number) => `10${k < 0 ? '⁻' : ''}${String(Math.abs(k)).replace(/\d/g, (c) => SUP[Number(c)])}`;

/** Ticks of a log10 axis between lo and hi (log values): decades, or 1-2-5 steps when the range is short. */
export function logTicks(lo: number, hi: number): [number, string][] {
  const out: [number, string][] = [];
  const short = hi - lo < 1.6;
  for (let k = Math.floor(lo); k <= Math.ceil(hi); k++)
    for (const m of short ? [1, 2, 5] : [1]) {
      const v = k + Math.log10(m);
      if (v >= lo - 1e-9 && v <= hi + 1e-9) out.push([v, Math.abs(k) <= 3 ? String(Number((m * Math.pow(10, k)).toPrecision(2))) : m === 1 ? pow10(k) : `${m}·${pow10(k)}`]);
    }
  return out;
}

export type To = (a: number, b: number) => Pt;

/** Framed diagram with ticks; `content` draws in data coordinates. */
export function plot(x: number, y: number, w: number, h: number, title: string, o: PlotOpts, content: (to: To) => Shape[]): Shape[] {
  const gx = x + 42;
  const gy = y + h - 30;
  const gw = w - 56;
  const gh = h - 66;
  const to: To = (a, b) => P(gx + (gw * (a - o.x[0])) / (o.x[1] - o.x[0] || 1), gy - (gh * (b - o.y[0])) / (o.y[1] - o.y[0] || 1));
  const xt = o.xt ?? niceTicks(o.x[0], o.x[1], Math.max(2, Math.round(gw / 60))).map((v): [number, string] => [v, fmt(v, 3)]);
  const yt = o.yt ?? niceTicks(o.y[0], o.y[1], Math.max(2, Math.round(gh / 30))).map((v): [number, string] => [v, fmt(v, 3)]);
  const g: Shape[] = [];
  for (const [v, s] of xt) {
    const q = to(v, o.y[0]);
    if (q.x < gx - 0.5 || q.x > gx + gw + 0.5) continue;
    g.push(line([P(q.x, gy), P(q.x, gy - gh)], 'muted', 0.6, { op: 0.22 }), line([q, P(q.x, gy + 3)], 'ink', 0.9), txt(q.x, gy + 13, s, 'middle', 'note'));
  }
  for (const [v, s] of yt) {
    const q = to(o.x[0], v);
    if (q.y > gy + 0.5 || q.y < gy - gh - 0.5) continue;
    g.push(line([P(gx, q.y), P(gx + gw, q.y)], 'muted', 0.6, { op: 0.22 }), line([P(gx - 3, q.y), q], 'ink', 0.9), txt(gx - 6, q.y + 3.5, s, 'end', 'note'));
  }
  g.push(line([P(gx, gy - gh), P(gx, gy), P(gx + gw, gy)], 'ink', 1.1));
  g.push(txt(x + 8, y + 28, o.yl, 'start', 'note'), txt(gx + gw, gy + 25, o.xl, 'end', 'note'));
  if (o.val) g.push(txt(x + w - 8, y + 13, o.val, 'end'));
  g.push(...content(to));
  return inset(x, y, w, h, title, g);
}

/** Curve drawn thin as a whole and bold up to the live point. */
export function trace(to: To, pts: [number, number][], upto: number, color: Fill, opts: { dash?: string } = {}): Shape[] {
  const all = pts.map(([a, b]) => to(a, b));
  const n = clamp(upto, 0, 1) * (pts.length - 1);
  const i = Math.floor(n);
  const done = all.slice(0, i + 1);
  if (i < all.length - 1) done.push(P(lerp(all[i].x, all[i + 1].x, n - i), lerp(all[i].y, all[i + 1].y, n - i)));
  return [line(all, color, 1, { op: 0.45, dash: opts.dash }), line(done, color, 2)];
}
export const dot = (c: Pt, fill: Fill = 'force'): Shape => circ(c, 3.6, fill, { stroke: 'bg', w: 0.8 });
export const cross = (c: Pt, r = 4): Shape[] => [line([P(c.x - r, c.y - r), P(c.x + r, c.y + r)], 'force', 1.7), line([P(c.x - r, c.y + r), P(c.x + r, c.y - r)], 'force', 1.7)];

/** Shading of a turned surface between x0 and x1 (axis vertical), as an overlay for part of the body. */
export const turned = (x0: number, x1: number): Grad => ({ g: 'lin', a: P(x0, 0), b: P(x1, 0), stops: [[0, '#000', 0.36], [0.1, '#000', 0.14], [0.24, '#fff', 0.22], [0.33, '#fff', 0.4], [0.46, '#fff', 0.1], [0.64, '#000', 0.04], [0.88, '#000', 0.26], [1, '#000', 0.4]] });

