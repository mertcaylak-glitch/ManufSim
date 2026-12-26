/** Drawing helpers of the additive module. */
import type { Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, circ, clipTo, line, poly } from '../../core/tech';
import { SHEET } from './scene';

export const H = SHEET.H;
export const MW = SHEET.main;
/** The two panels beside the main view. */
export const P1 = { x: SHEET.px, y: 10, w: SHEET.pw, h: 166 };
export const P2 = { x: SHEET.px, y: 186, w: SHEET.pw, h: 176 };

export interface AmDrawing extends Scene {
  H: number;
  scale: string;
}

export const E = (w = 1.1) => ({ stroke: 'edge' as const, w });
export const mm = (v: number) => `${fmt(v, 3)} mm`;
export const LASER: Fill = 'rgb(214 48 40)';
export const UV: Fill = 'rgb(122 92 214)';
export const EBEAM: Fill = 'rgb(84 112 232)';
export const GLASS: Fill = 'rgb(196 222 236)';
export const smooth = (u: number) => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t); };
export const ramp = (u: number, a: number, b: number) => clamp((u - a) / (b - a), 0, 1);

/** Section hatching drawn as lines over the part colour, fixed to o. */
export function hatch(pts: Pt[], o: Pt, deg = 45, pitch = 5, op = 0.5): Shape {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const d = P(Math.cos(deg * DEG), Math.sin(deg * DEG));
  const n = P(-d.y, d.x);
  const cs = [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)].map((c) => (c.x - o.x) * n.x + (c.y - o.y) * n.y);
  const L = Math.hypot(x1 - x0, y1 - y0) + 4;
  const mid = P((x0 + x1) / 2, (y0 + y1) / 2);
  const out: Shape[] = [];
  for (let i = Math.floor(Math.min(...cs) / pitch); i <= Math.ceil(Math.max(...cs) / pitch); i++) {
    const b = P(o.x + n.x * i * pitch, o.y + n.y * i * pitch);
    const t = (mid.x - b.x) * d.x + (mid.y - b.y) * d.y;
    const m = P(b.x + d.x * t, b.y + d.y * t);
    out.push(line([P(m.x - d.x * L, m.y - d.y * L), P(m.x + d.x * L, m.y + d.y * L)], 'edge', 0.55, { op }));
  }
  return clipTo(pts, out);
}
/** Part cut by the section plane: fill, hatch, outline. */
export const sect = (pts: Pt[], fill: Fill, o: Pt, deg = 45, pitch = 5): Shape[] => [poly(pts, fill), hatch(pts, o, deg, pitch), poly(pts, 'none', E())];
export const glow = (c: Pt, r: number, op = 1): Shape => circ(c, r, { g: 'rad', c, r, stops: [[0, '#fff6da', 1], [0.3, '#ffd27a', 0.9], [0.7, '#f08a2c', 0.35], [1, '#f08a2c', 0]] }, { op });
/** Light of a UV source. */
export const uvGlow = (c: Pt, r: number, op = 1): Shape => circ(c, r, { g: 'rad', c, r, stops: [[0, '#f3efff', 1], [0.35, '#b7a4f5', 0.8], [1, '#7a5cd6', 0]] }, { op });
export const main = (shapes: Shape[]): Shape => clipTo(rect(0, 0, MW, H), shapes);
