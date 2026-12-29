/**
 * Pure view maths of the 3D scenes (no React, no WebGL): which points the camera must show, how far away it has to
 * stand, and where the text labels go so that they do not cover each other.
 */
import type { SolidScene, SolidVector, Vec3 } from './solid3d';

const add = (a: Vec3, b: Vec3, s = 1): Vec3 => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** Nearly uniform directions on the unit sphere plus the six axis directions. */
function sphereDirections(n: number): Vec3[] {
  const out: Vec3[] = [
    { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 },
  ];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    out.push({ x: r * Math.cos(golden * i), y, z: r * Math.sin(golden * i) });
  }
  return out;
}

/** Room for the label of an arrow: behind its tail. */
const labelPoint = (v: SolidVector): Vec3 => add(v.from, add(v.from, v.to, -1), 0.25);

/**
 * Outermost points of everything visible in the given frames (parts cut at the clip box, arrows). Passing the first,
 * middle and last frame of a process gives a camera position that holds during the whole animation.
 */
export function extentPoints(scenes: readonly SolidScene[], directions = 90): Vec3[] {
  const dirs = sphereDirections(directions);
  const best = new Float64Array(dirs.length).fill(-Infinity);
  const at: (Vec3 | undefined)[] = dirs.map(() => undefined);
  const take = (x: number, y: number, z: number) => {
    for (let i = 0; i < dirs.length; i++) {
      const d = dirs[i].x * x + dirs[i].y * y + dirs[i].z * z;
      if (d > best[i]) {
        best[i] = d;
        at[i] = { x, y, z };
      }
    }
  };
  for (const s of scenes) {
    const b = s.clipBox;
    for (const part of s.parts) {
      if (part.instances) {
        for (const { at: c } of part.instances) take(c.x, c.y, c.z);
        continue;
      }
      const p = part.mesh.positions;
      for (let i = 0; i < p.length; i += 3) {
        if (b) take(Math.min(b.max.x, Math.max(b.min.x, p[i])), Math.min(b.max.y, Math.max(b.min.y, p[i + 1])), Math.min(b.max.z, Math.max(b.min.z, p[i + 2])));
        else take(p[i], p[i + 1], p[i + 2]);
      }
    }
    for (const v of s.vectors ?? []) {
      const tail = v.label ? labelPoint(v) : v.from;
      take(tail.x, tail.y, tail.z);
      take(v.to.x, v.to.y, v.to.z);
    }
  }
  return at.filter((p): p is Vec3 => p !== undefined);
}

export interface CameraFit {
  target: Vec3;
  position: Vec3;
  distance: number;
}

/**
 * Closest camera on the side `dir` (from the target towards the camera) that still shows every point. `fovY` is the full
 * vertical opening angle (rad), `aspect` = width/height, `margin` > 1 leaves a free border. World up is +Y.
 */
export function fitCamera(points: readonly Vec3[], dir: Vec3, fovY: number, aspect: number, margin = 1.15): CameraFit {
  const d = unit(dir);
  const pts = points.length > 0 ? points : [{ x: -50, y: -50, z: -50 }, { x: 50, y: 50, z: 50 }];
  const lo = { x: Infinity, y: Infinity, z: Infinity };
  const hi = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const p of pts) {
    lo.x = Math.min(lo.x, p.x); lo.y = Math.min(lo.y, p.y); lo.z = Math.min(lo.z, p.z);
    hi.x = Math.max(hi.x, p.x); hi.y = Math.max(hi.y, p.y); hi.z = Math.max(hi.z, p.z);
  }
  const centre = { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2 };
  const up0 = Math.abs(d.y) > 0.999 ? { x: 0, y: 0, z: -1 } : { x: 0, y: 1, z: 0 };
  const right = unit(cross(up0, d));
  const up = cross(d, right);
  // half-width seen per unit of distance, reduced by the margin
  const tv = Math.tan(fovY / 2) / margin;
  const th = (Math.tan(fovY / 2) * aspect) / margin;
  // every point needs |u − s| ≤ (D − w)·t with w = its height towards the camera; s shifts the target sideways
  const axis = (e: Vec3, t: number) => {
    let a = -Infinity;
    let b = Infinity;
    for (const p of pts) {
      const q = add(p, centre, -1);
      const u = dot(q, e);
      const w = dot(q, d);
      a = Math.max(a, u + w * t);
      b = Math.min(b, u - w * t);
    }
    return { dist: (a - b) / (2 * t), shift: (a + b) / 2 };
  };
  const h = axis(right, th);
  const v = axis(up, tv);
  const front = Math.max(...pts.map((p) => dot(add(p, centre, -1), d)));
  const distance = Math.max(h.dist, v.dist, front * 1.05, 1);
  const target = add(add(centre, right, h.shift), up, v.shift);
  return { target, position: add(target, d, distance), distance };
}

// ───────────────────────────── labels ─────────────────────────────

export interface Tag {
  key: string;
  text: string;
  tone: string;
  /** Projected point that the label belongs to (px). */
  x: number;
  y: number;
  /** Preferred place of the label relative to that point (px). */
  dx?: number;
  dy?: number;
}

export interface PlacedTag extends Tag {
  /** Centre of the label (px). */
  px: number;
  py: number;
  w: number;
  /** A leader line runs from the label edge (lx, ly) to (x, y). */
  led: boolean;
  lx: number;
  ly: number;
}

export const TAG_H = 19;
/** Width given to a label of 11 px semi-bold text, with its padding. */
export const tagWidth = (text: string) => 16 + text.length * 6;

/** Label of a projected arrow: above it when it runs across the picture, behind its tail when it points up or down. */
export function arrowTag(key: string, text: string, tone: string, a: { x: number; y: number }, b: { x: number; y: number }): Tag {
  const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
  const [w, h] = [Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
  if (w >= h) return { key, text, tone, x, y, dx: 0, dy: -(TAG_H / 2 + 8 + Math.min(h / 2, 14)) };
  return { key, text, tone, x, y, dx: 0, dy: (a.y < b.y ? -1 : 1) * (h / 2 + TAG_H / 2 + 3) };
}

const RANK: Record<string, number> = { force: 0, velocity: 1, dim: 2, part: 3, muted: 4 };

/** Which parts of the canvas show geometry: a coarse grid, stored as running sums so that a box is checked at once. */
export interface Occupancy {
  cell: number;
  cols: number;
  rows: number;
  sum: Uint32Array;
}

/** Marks the grid cells covered by the parts and arrows of a scene; `m` = projection × view matrix (column-major). */
export function occupancy(scene: SolidScene, m: ArrayLike<number>, W: number, H: number, cell = 8): Occupancy {
  const cols = Math.ceil(W / cell);
  const rows = Math.ceil(H / cell);
  const hit = new Uint8Array(cols * rows);
  const mark = (x: number, y: number) => {
    const i = Math.floor(x / cell);
    const j = Math.floor(y / cell);
    if (i >= 0 && j >= 0 && i < cols && j < rows) hit[j * cols + i] = 1;
  };
  const px = (x: number, y: number, z: number, out: Float64Array, k: number) => {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    out[k] = w > 1e-6 ? (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5) * W : NaN;
    out[k + 1] = w > 1e-6 ? (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5) * H : NaN;
  };
  const segment = (ax: number, ay: number, bx: number, by: number) => {
    const n = Math.min(400, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell * 0.5)));
    for (let k = 0; k <= n; k++) mark(ax + ((bx - ax) * k) / Math.max(1, n), ay + ((by - ay) * k) / Math.max(1, n));
  };
  /** Narrows `span` to the x where a row lies on the inner side of the edge a → b. */
  const span = new Float64Array(2);
  const side = (ax: number, ay: number, bx: number, by: number, y: number) => {
    const c = (bx - ax) * (y - ay);
    const d = by - ay;
    if (d > 0) span[0] = Math.max(span[0], ax + c / d);
    else if (d < 0) span[1] = Math.min(span[1], ax + c / d);
    else if (c > 0) span[1] = -1;
  };
  const b = scene.clipBox;
  const dot2 = new Float64Array(2);
  for (const part of scene.parts) {
    if (part.instances) {
      for (const { at } of part.instances) {
        px(at.x, at.y, at.z, dot2, 0);
        if (Number.isFinite(dot2[0])) mark(dot2[0], dot2[1]);
      }
      continue;
    }
    const p = part.mesh.positions;
    const q = new Float64Array((p.length / 3) * 2);
    for (let i = 0, k = 0; i < p.length; i += 3, k += 2) {
      if (b) px(Math.min(b.max.x, Math.max(b.min.x, p[i])), Math.min(b.max.y, Math.max(b.min.y, p[i + 1])), Math.min(b.max.z, Math.max(b.min.z, p[i + 2])), q, k);
      else px(p[i], p[i + 1], p[i + 2], q, k);
    }
    const idx = part.mesh.indices;
    for (let i = 0; i < idx.length; i += 3) {
      const [a, c, d] = [idx[i] * 2, idx[i + 1] * 2, idx[i + 2] * 2];
      const [ax, ay, bx, by, cx, cy] = [q[a], q[a + 1], q[c], q[c + 1], q[d], q[d + 1]];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!(area < 0)) continue; // turned away from the viewer (screen y points down) or not projectable
      const [x0, x1] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx)];
      const [y0, y1] = [Math.min(ay, by, cy), Math.max(ay, by, cy)];
      if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) continue;
      if (x1 - x0 <= cell && y1 - y0 <= cell) {
        mark(ax, ay);
        mark(bx, by);
        mark(cx, cy);
        continue;
      }
      segment(ax, ay, bx, by);
      segment(bx, by, cx, cy);
      segment(cx, cy, ax, ay);
      // middles of the cells inside the triangle, row by row between its sides (thin long triangles have large boxes)
      const xEnd = Math.min(W, x1);
      const xStart = Math.max(0, Math.floor(x0 / cell));
      for (let y = (Math.max(0, Math.floor(y0 / cell)) + 0.5) * cell; y < Math.min(H, y1); y += cell) {
        span[0] = x0;
        span[1] = xEnd;
        side(ax, ay, bx, by, y);
        side(bx, by, cx, cy, y);
        side(cx, cy, ax, ay, y);
        const row = Math.floor(y / cell) * cols;
        for (let i = Math.max(xStart, Math.ceil(span[0] / cell - 0.5)), x = (i + 0.5) * cell; x <= span[1] && x < xEnd; i++, x += cell) hit[row + i] = 1;
      }
    }
  }
  const e = new Float64Array(4);
  for (const v of scene.vectors ?? []) {
    px(v.from.x, v.from.y, v.from.z, e, 0);
    px(v.to.x, v.to.y, v.to.z, e, 2);
    if (e.every(Number.isFinite)) segment(e[0], e[1], e[2], e[3]);
  }
  const sum = new Uint32Array((cols + 1) * (rows + 1));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) sum[(j + 1) * (cols + 1) + i + 1] = hit[j * cols + i] + sum[j * (cols + 1) + i + 1] + sum[(j + 1) * (cols + 1) + i] - sum[j * (cols + 1) + i];
  return { cell, cols, rows, sum };
}

/** Share of a box (px) that lies on geometry, 0…1. */
export function covered(o: Occupancy, x0: number, y0: number, x1: number, y1: number): number {
  const i0 = Math.max(0, Math.floor(x0 / o.cell));
  const j0 = Math.max(0, Math.floor(y0 / o.cell));
  const i1 = Math.min(o.cols, Math.ceil(x1 / o.cell));
  const j1 = Math.min(o.rows, Math.ceil(y1 / o.cell));
  if (i1 <= i0 || j1 <= j0) return 0;
  const s = (i: number, j: number) => o.sum[j * (o.cols + 1) + i];
  return (s(i1, j1) - s(i0, j1) - s(i1, j0) + s(i0, j0)) / ((i1 - i0) * (j1 - j0));
}

export interface TagOptions {
  occupied?: Occupancy;
  /** The previous frame: a label stays where it was, or moves along with its point, as long as that place is good. */
  previous?: ReadonlyMap<string, { px: number; py: number; x: number; y: number }>;
}

/** True when the segment a–b runs through the box of half-size (hw, hh) around c. */
function throughBox(a: { x: number; y: number }, b: { x: number; y: number }, c: { px: number; py: number }, hw: number, hh: number): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, m, h] of [[a.x, b.x - a.x, c.px, hw], [a.y, b.y - a.y, c.py, hh]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p - m) > h) return false;
      continue;
    }
    const [u, v] = [(m - h - p) / d, (m + h - p) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1;
}

/**
 * Finds the place of every label: in the canvas, clear of the other labels and beside the drawn part instead of on it, as
 * close as possible to the point it belongs to (or to the preferred place of an arrow label). Arrow labels choose first.
 */
export function layoutTags(tags: readonly Tag[], W: number, H: number, opt: TagOptions = {}): PlacedTag[] {
  const gap = 3;
  const order = tags.map((t, i) => ({ t, i })).sort((a, b) => (RANK[a.t.tone] ?? 3) - (RANK[b.t.tone] ?? 3) || a.i - b.i);
  const out: PlacedTag[] = [];
  const side = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  for (const { t } of order) {
    const w = Math.min(tagWidth(t.text), W - 8);
    const [x0, x1] = [4 + w / 2, W - 4 - w / 2];
    const [y0, y1] = [4 + TAG_H / 2, H - 4 - TAG_H / 2];
    const want = { x: t.x + (t.dx ?? 0), y: t.y + (t.dy ?? 0) };
    const arrow = t.dx !== undefined || t.dy !== undefined;
    let best: { px: number; py: number; cost: number } | undefined;
    const look = (cx: number, cy: number, bonus = 0) => {
      const px = Math.min(x1, Math.max(x0, cx));
      const py = Math.min(y1, Math.max(y0, cy));
      // a new place keeps clear of parts and labels by some px; a label that is already there stays until it is really touched
      const kept = bonus > 0;
      const near = (g: number) => out.some((o) => Math.abs(o.px - px) < (o.w + w) / 2 + g && Math.abs(o.py - py) < TAG_H + g - 1e-6);
      if (near(kept ? 1 : gap)) return;
      // distance from the box to the point, not from its centre: wide labels are no worse than short ones
      const dist = arrow ? Math.hypot(px - want.x, (py - want.y) * 1.2) : Math.hypot(Math.max(0, Math.abs(px - want.x) - w / 2), Math.max(0, Math.abs(py - want.y) - TAG_H / 2)) + Math.abs(px - want.x) * 0.12;
      let cost = dist - bonus + (!kept && near(14) ? 22 : 0);
      if (best && cost >= best.cost) return;
      const pad = kept ? -3 : 2;
      const on = opt.occupied ? covered(opt.occupied, px - w / 2 - pad, py - TAG_H / 2 - pad, px + w / 2 + pad, py + TAG_H / 2 + pad) : 0;
      if (on > (kept ? 0.06 : 0)) cost += 260 + 400 * on;
      else if (!kept && opt.occupied && covered(opt.occupied, px - w / 2 - 10, py - TAG_H / 2 - 8, px + w / 2 + 10, py + TAG_H / 2 + 8) > 0) cost += 14;
      // leader lines must not cross each other or run behind another label
      const c = { x: Math.min(px + w / 2, Math.max(px - w / 2, t.x)), y: Math.min(py + TAG_H / 2, Math.max(py - TAG_H / 2, t.y)) };
      for (const o of out) {
        if (throughBox(c, t, o, o.w / 2 + 2, TAG_H / 2 + 1)) cost += 280;
        if (!o.led) continue;
        const a = { x: o.lx, y: o.ly };
        if (throughBox(a, o, { px, py }, w / 2 + 2, TAG_H / 2 + 1)) cost += 280;
        if (side(a, o, c) * side(a, o, t) < 0 && side(c, t, a) * side(c, t, o) < 0) cost += 70;
      }
      if (!best || cost < best.cost) best = { px, py, cost };
    };
    const old = opt.previous?.get(t.key);
    if (old) {
      look(old.px + t.x - old.x, old.py + t.y - old.y, 150);
      if (!arrow) look(old.px, old.py, 155);
    }
    look(want.x, want.y);
    for (let k = 1; k <= 2; k++) for (const s of [-1, 1]) look(want.x, want.y + s * k * (TAG_H / 2 + 8));
    for (let cy = y0; cy <= y1 + 1e-6; cy += 9) for (let cx = x0; cx <= x1 + 1e-6; cx += 12) look(cx, cy);
    if (!best) continue; // no room: rather no label than two unreadable ones
    const { px, py } = best;
    const lx = Math.min(px + w / 2, Math.max(px - w / 2, t.x));
    const ly = Math.min(py + TAG_H / 2, Math.max(py - TAG_H / 2, t.y));
    out.push({ ...t, px, py, w, lx, ly, led: Math.hypot(lx - t.x, ly - t.y) > (arrow ? 34 : 5) });
  }
  return out;
}
