/**
 * Plane geometry of the product films, without three.js: outlines of tools, and sheet metal that runs along a path.
 * A sheet is laid along the path from the axis outward until its volume is used up, so that every forming step keeps
 * the volume: a thinner wall is a longer wall.
 */
import { clamp } from '../../core/numeric';

/** Point of a half section: radius and height. */
export type P2 = readonly [r: number, y: number];

/** Walks over the plane: straight pieces and arcs. Heading 0 = outward, π/2 = up; a positive turn goes to the left. */
export class Pen {
  readonly pts: [number, number][];
  h: number;
  constructor(r: number, y: number, h = 0) {
    this.pts = [[r, y]];
    this.h = h;
  }
  get at(): P2 { return this.pts[this.pts.length - 1]; }
  line(len: number, n = 1): this {
    if (len <= 1e-9) return this;
    const [r, y] = this.at;
    for (let i = 1; i <= n; i++) this.pts.push([r + (len * i * Math.cos(this.h)) / n, y + (len * i * Math.sin(this.h)) / n]);
    return this;
  }
  arc(radius: number, turn: number, n = 8): this {
    if (Math.abs(turn) < 1e-9) return this;
    const [r, y] = this.at;
    const k = Math.sign(turn);
    const [cx, cy] = [r - k * radius * Math.sin(this.h), y + k * radius * Math.cos(this.h)];
    for (let i = 1; i <= n; i++) {
      const h = this.h + (turn * i) / n;
      this.pts.push([cx + k * radius * Math.sin(h), cy - k * radius * Math.cos(h)]);
    }
    this.h += turn;
    return this;
  }
}

/**
 * Angle and length of the straight piece between two arcs of opposite turn (radii that add up to `sum`), whose centres are
 * `gap` apart sideways, when the second end lies `depth` beside the first one: a sheet between punch nose and die radius.
 */
export function between(sum: number, gap: number, depth: number): { angle: number; len: number } {
  const deep = (a: number) => sum * (1 - Math.cos(a)) + (gap - sum * Math.sin(a)) * Math.tan(a);
  let [a, b] = [0, Math.PI / 2 - 1e-4];
  if (gap <= sum + 1e-9 && depth >= sum) return { angle: Math.PI / 2, len: depth - sum };
  for (let i = 0; i < 44; i++) {
    const c = (a + b) / 2;
    if (deep(c) < depth) a = c; else b = c;
  }
  return { angle: a, len: Math.max(0, (gap - sum * Math.sin(a)) / Math.cos(a)) };
}

/** Length along a path up to each of its points. */
export const lengths = (pts: readonly P2[]): number[] => {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return s;
};
/** The same path with `n` + 1 points at equal distances. */
export function resample(pts: readonly P2[], n: number): [number, number][] {
  const s = lengths(pts);
  const L = s[s.length - 1];
  let k = 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    const q = (L * i) / n;
    while (k < pts.length - 2 && s[k + 1] < q) k++;
    const u = s[k + 1] > s[k] ? clamp((q - s[k]) / (s[k + 1] - s[k]), 0, 1) : 0;
    return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u];
  });
}
/** Path between two others with the same number of points. */
export const blend = (a: readonly P2[], b: readonly P2[], u: number): [number, number][] =>
  a.map(([r, y], i) => [r + (b[i][0] - r) * u, y + (b[i][1] - y) * u]);

/** Station of a sheet: point on its inner side, unit normal to the outer side, true thickness, volume from the axis up to here. */
export interface Station { r: number; y: number; nr: number; ny: number; t: number; v: number; s: number }

/**
 * Lays a sheet along the path, inner side on the path. `thick(s, r, y)` = thickness there; stops at the volume `to`.
 * `from` skips the first part (a ring that was cut off).
 */
export function layer(path: readonly P2[], thick: (s: number, r: number, y: number) => number, to: number, from = 0): Station[] {
  const n = path.length;
  const dir = (i: number): P2 => {
    const [a, b] = [path[i], path[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const out: Station[] = [];
  let [v, s] = [0, 0];
  const make = (i: number): Station => {
    const [a, b] = [dir(Math.max(0, i - 1)), dir(Math.min(n - 2, i))];
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return { r: path[i][0], y: path[i][1], nr: (a[1] + b[1]) / l, ny: -(a[0] + b[0]) / l, t: thick(s, path[i][0], path[i][1]), v, s };
  };
  const mixed = (a: Station, b: Station, u: number): Station => {
    const m = {} as Station;
    for (const k of Object.keys(a) as (keyof Station)[]) m[k] = a[k] + (b[k] - a[k]) * u;
    return m;
  };
  let last = make(0);
  if (from <= 0) out.push(last);
  for (let i = 1; i < n; i++) {
    const ds = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (ds < 1e-9) continue;
    s += ds;
    const next = make(i);
    const rm = (last.r + last.nr * last.t * 0.5 + next.r + next.nr * next.t * 0.5) / 2;
    v += 2 * Math.PI * rm * ds * ((last.t + next.t) / 2);
    next.v = v;
    if (v > from && last.v < from) out.push(mixed(last, next, (from - last.v) / (v - last.v)));
    if (v >= to) {
      const u = (to - last.v) / (v - last.v);
      if (u > 1e-6) out.push(mixed(last, next, u));
      return out;
    }
    if (v > from) out.push(next);
    last = next;
  }
  return out;
}

/** Closed outline with rounded corners: points [r, y] or [r, y, radius]. */
export function outline(pts: readonly (readonly [number, number] | readonly [number, number, number])[], n = 6): [number, number][] {
  const out: [number, number][] = [];
  pts.forEach((p, i) => {
    const R = p[2] ?? 0;
    if (!R) { out.push([p[0], p[1]]); return; }
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const [ax, ay, bx, by] = [a[0] - p[0], a[1] - p[1], b[0] - p[0], b[1] - p[1]];
    const [la, lb] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
    const half = Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1)) / 2;
    if (Math.PI / 2 - half < 1e-3) { out.push([p[0], p[1]]); return; } // no corner at all
    const d = Math.min(R / Math.tan(half), la * 0.999, lb * 0.999);
    const r = d * Math.tan(half);
    const [mx, my] = [ax / la + bx / lb, ay / la + by / lb];
    const lm = Math.hypot(mx, my) || 1;
    const c = [p[0] + (mx / lm) * (r / Math.sin(half)), p[1] + (my / lm) * (r / Math.sin(half))];
    const a0 = Math.atan2(p[1] + (ay / la) * d - c[1], p[0] + (ax / la) * d - c[0]);
    let da = Math.atan2(p[1] + (by / lb) * d - c[1], p[0] + (bx / lb) * d - c[0]) - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= n; k++) out.push([c[0] + r * Math.cos(a0 + (da * k) / n), c[1] + r * Math.sin(a0 + (da * k) / n)]);
  });
  return out;
}

/** A strip that is only bent: pieces of constant length, each with the angle by which it turns. */
export type Bend = readonly (readonly [len: number, turn: number])[];
export function bent(start: P2, heading: number, bend: Bend, per = 0.05): [number, number][] {
  const p = new Pen(start[0], start[1], heading);
  for (const [len, turn] of bend) {
    const n = Math.max(2, Math.ceil(len / per));
    if (Math.abs(turn) < 1e-4) p.line(len, n); else p.arc(len / Math.abs(turn), turn, n);
  }
  return p.pts;
}
/** Between two states of the same strip: lengths stay, angles turn. */
export const bendMix = (a: Bend, b: Bend, u: number): Bend => a.map(([l, w], i) => [l + (b[i][0] - l) * u, w + (b[i][1] - w) * u]);
