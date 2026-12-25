/** Supporting panels of the sheet-metal drawings: charts, data rows, bend zone and springback overlay. Pure. */
import { arcPts, offsetPath, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import type { Fill, Scene, Shape } from '../../core/shapes';
import { P, axis, box, circ, inset, line, poly, txt, vec } from '../../core/tech';

export const W = 760;
/** Panel column on the right of the main view. */
export const PX = 506;
export const PW = 244;

export interface Drawing extends Scene {
  H: number;
  scale: string;
  /** Full scale of the strain colours; undefined when the view has no strain field. */
  eMax?: number;
  strainNote?: string;
}

export interface Curve {
  pts: [number, number][];
  c?: Fill;
  w?: number;
  dash?: string;
}

export interface ChartOpts {
  xMax: number;
  yMax: number;
  xMin?: number;
  curves: Curve[];
  /** Live point; the first curve is shaded up to it when `area` is set. */
  now?: [number, number];
  nowText?: string;
  area?: boolean;
  xText?: string;
  x0Text?: string;
  yText?: string;
  h?: { y: number; text: string; c?: Fill; left?: boolean; below?: boolean }[];
  v?: { x: number; text: string; left?: boolean; y?: number }[];
  extra?: (X: (v: number) => number, Y: (v: number) => number) => Shape[];
}

/** Small line chart in a framed panel with a live point. */
export function chart(x: number, y: number, w: number, h: number, title: string, o: ChartOpts): Shape[] {
  const gx = x + 14;
  const gy = y + h - 20;
  const gw = w - 28;
  const gh = h - 48;
  const x0 = o.xMin ?? 0;
  const X = (v: number) => gx + (gw * (v - x0)) / (o.xMax - x0 || 1);
  const Y = (v: number) => gy - (gh * clamp(v, 0, 1e30)) / (o.yMax || 1);
  const out: Shape[] = [];
  const first = o.curves[0];
  if (o.area && o.now && first) {
    const done = first.pts.filter((q) => q[0] <= (o.now as [number, number])[0]);
    if (done.length) out.push(poly([P(X(done[0][0]), gy), ...done.map((q) => P(X(q[0]), Y(q[1]))), P(X(o.now[0]), Y(o.now[1])), P(X(o.now[0]), gy)], 'velocity', { op: 0.16 }));
  }
  for (const q of o.h ?? []) {
    out.push(line([P(gx, Y(q.y)), P(gx + gw, Y(q.y))], q.c ?? 'force', 1.1, { dash: '6 3' }));
    out.push(txt(q.left ? gx + 5 : gx + gw, Y(q.y) + (q.below ? 12 : -5), q.text, q.left ? 'start' : 'end', 'note'));
  }
  for (const q of o.v ?? []) {
    out.push(line([P(X(q.x), gy), P(X(q.x), gy - gh)], 'ink', 0.9, { dash: '4 3' }));
    out.push(txt(X(q.x) + (q.left ? -4 : 4), q.y ?? gy - gh + 9, q.text, q.left ? 'end' : 'start', 'note'));
  }
  for (const c of o.curves) out.push(line(c.pts.map((q) => P(X(q[0]), Y(q[1]))), c.c ?? 'velocity', c.w ?? 1.7, c.dash ? { dash: c.dash } : {}));
  out.push(line([P(gx, gy - gh - 4), P(gx, gy), P(gx + gw + 4, gy)], 'ink', 1));
  if (o.extra) out.push(...o.extra(X, Y));
  if (o.now) out.push(circ(P(X(o.now[0]), Y(o.now[1])), 3.6, 'force'));
  if (o.xText) out.push(txt(gx + gw, gy + 13, o.xText, 'end', 'note'));
  if (o.x0Text) out.push(txt(gx, gy + 13, o.x0Text, 'start', 'note'));
  if (o.yText) out.push(txt(gx + 5, y + 27, o.yText, 'start', 'note'));
  if (o.nowText) out.push(txt(x + w - 10, y + 13, o.nowText, 'end'));
  return inset(x, y, w, h, title, out);
}

/** Rows of label and value. */
export function rows(x: number, y: number, w: number, h: number, title: string, items: [string, string][], step = 16): Shape[] {
  return inset(
    x,
    y,
    w,
    h,
    title,
    items.flatMap(([a, b], i) => [txt(x + 12, y + 32 + i * step, a, 'start', 'note'), txt(x + w - 12, y + 32 + i * step, b, 'end')]),
  );
}

/** Horizontal bar with its name and value. */
export function bar(x: number, y: number, w: number, frac: number, c: Fill, name: string, value: string): Shape[] {
  return [txt(x, y - 4, name, 'start', 'note'), txt(x + w, y - 4, value, 'end'), box(x, y, w, 9, 'none', { stroke: 'var(--border)', w: 0.8 }), box(x, y, Math.max(0.5, w * clamp(frac, 0, 1)), 9, c, { stroke: 'edge', w: 0.7, op: 0.85 })];
}

/** Stretch of the bend at the true ratio R : T with plane sections and the strain over the thickness. */
export function bendZone(x: number, y: number, w: number, h: number, o: { R: number; T: number; k: number; eOut: number; on: number }): Shape[] {
  const T = Math.min(40, h * 0.34);
  const R = (o.R / o.T) * T;
  const xc = x + w * 0.29;
  const yb = y + h - 14; // outer fibre at the symmetry line
  const c = P(xc, yb - R - T);
  const half = Math.min(0.72, Math.asin(Math.min(1, (w * 0.235) / (R + T))));
  const ring = (r: number, n = 24) => arcPts(c.x, c.y, r, Math.PI / 2 + half, Math.PI / 2 - half, n);
  const out: Shape[] = [poly([...ring(R), ...ring(R + T).reverse()], 'work', { stroke: 'edge', w: 1.1 })];
  for (let i = -3; i <= 3; i++) {
    const a = Math.PI / 2 + (i / 3.5) * half;
    out.push(line([P(c.x + R * Math.cos(a), c.y + R * Math.sin(a)), P(c.x + (R + T) * Math.cos(a), c.y + (R + T) * Math.sin(a))], 'shade', 0.8, { op: 0.7 }));
  }
  out.push(line(ring(R + o.k * T), 'force', 1.3, { dash: '7 3 2 3' }));
  // strain diagram beside the section: e = (y − kT)/(R + kT) about the neutral axis
  const xd = x + w * 0.79;
  const yi = yb - T;
  const eAt = (u: number) => ((u - o.k) * o.T) / (o.R + o.k * o.T);
  const eM = Math.max(Math.abs(eAt(0)), Math.abs(eAt(1)), 1e-9);
  const half2 = w * 0.135;
  const X = (u: number) => xd + (eAt(u) / eM) * half2 * o.on;
  const yn = yi + o.k * T;
  out.push(
    poly([P(xd, yi), P(X(0), yi), P(xd, yn)], 'velocity', { op: 0.3, stroke: 'velocity', w: 1 }),
    poly([P(xd, yb), P(X(1), yb), P(xd, yn)], 'force', { op: 0.3, stroke: 'force', w: 1 }),
    line([P(xd, yi - 5), P(xd, yb + 5)], 'ink', 1),
    line([P(xc, yn), P(xd + half2 + 4, yn)], 'ink', 0.7, { dash: '3 3', op: 0.6 }),
    txt(xd - 6, yi - 8, 'compression', 'middle', 'note'),
    txt(xd - 5, yb - 2, `e = ${fmt(o.eOut * 100, 3)} %`, 'end'),
    txt(xc, yi - 26 < y + 24 ? y + 30 : yi - 12, `R/T = ${fmt(o.R / o.T, 3)}, k = ${fmt(o.k, 3)}`, 'middle'),
  );
  return inset(x, y, w, h, 'Bend zone, R : T to scale', out);
}

/** Centrelines (any unit) of the part under load and after unloading, fitted into a panel. */
export function overlay(x: number, y: number, w: number, h: number, title: string, loaded: Pt[], free: Pt[], T: number, notes: string[], more: (m: (q: Pt) => Pt, s: number) => Shape[] = () => [], color: Fill = 'work'): Shape[] {
  const all = [...loaded, ...free];
  const xs = all.map((q) => q.x);
  const ys = all.map((q) => q.y);
  const foot = 8 + notes.length * 14;
  const bw = Math.max(...xs) - Math.min(...xs) + T;
  const bh = Math.max(...ys) - Math.min(...ys) + T;
  const s = Math.min((w - 36) / bw, (h - 26 - foot) / bh);
  const mx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const my = (Math.max(...ys) + Math.min(...ys)) / 2;
  const at = P(x + w / 2, y + 20 + (h - 22 - foot) / 2);
  const m = (q: Pt) => P(at.x + (q.x - mx) * s, at.y + (q.y - my) * s);
  const t = Math.max(1.6, T * s);
  const body = (pts: Pt[]) => {
    const c = pts.map(m).filter((q, i, a) => i === 0 || Math.hypot(q.x - a[i - 1].x, q.y - a[i - 1].y) > 0.05);
    return [...offsetPath(c, t / 2), ...offsetPath(c, -t / 2).reverse()];
  };
  return inset(x, y, w, h, title, [
    poly(body(free), color, { stroke: 'edge', w: 1 }),
    poly(body(loaded), 'none', { stroke: 'force', w: 1, dash: '4 2.5' }),
    ...more(m, s),
    ...notes.map((n, i) => txt(x + 12, y + h - 8 - (notes.length - 1 - i) * 14, n, 'start', i === notes.length - 1 ? undefined : 'note')),
  ]);
}

/** Straight-sided symmetric bend: arc of centreline radius rho and half angle th, wings of centreline length w. */
export function symBend(rho: number, th: number, wing: number): Pt[] {
  const arc = arcPts(0, -rho, rho, Math.PI / 2 + th, Math.PI / 2 - th, 24);
  const d = P(Math.cos(th), Math.sin(th));
  const a = arc[0];
  const b = arc[arc.length - 1];
  return [P(a.x - d.x * wing, a.y - d.y * wing), ...arc, P(b.x + d.x * wing, b.y - d.y * wing)];
}

/** Marks normal to a sheet centreline at equal arc length from its middle (they show bending without stretching). */
export function crossMarks(center: readonly Pt[], t: number, pitch: number, op = 0.6): Shape[] {
  const L = center.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - center[i].x, q.y - center[i].y), 0);
  const out: Shape[] = [];
  const n = Math.floor(L / 2 / pitch);
  let i = 1;
  let acc = 0;
  for (let k = -n; k <= n; k++) {
    const s = L / 2 + k * pitch;
    while (i < center.length - 1 && acc + Math.hypot(center[i].x - center[i - 1].x, center[i].y - center[i - 1].y) < s) {
      acc += Math.hypot(center[i].x - center[i - 1].x, center[i].y - center[i - 1].y);
      i++;
    }
    const a = center[i - 1];
    const b = center[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = clamp((s - acc) / seg, 0, 1);
    const q = P(lerp(a.x, b.x, u), lerp(a.y, b.y, u));
    const nx = (-(b.y - a.y) / seg) * (t / 2 - 0.7);
    const ny = ((b.x - a.x) / seg) * (t / 2 - 0.7);
    out.push(line([P(q.x - nx, q.y - ny), P(q.x + nx, q.y + ny)], 'shade', 0.8, { op }));
  }
  return out;
}

/** Vertical ram with its force arrow beside it. */
export const forceDown = (x: number, y: number, on: number, L = 34): Shape[] => (on > 0.02 ? [vec(P(x, y), P(x, y + 12 + L * clamp(on, 0, 1)), 'force', undefined, 2.4)] : []);

export const vAxis = (x: number, y0: number, y1: number): Shape => axis(P(x, y0), P(x, y1));
