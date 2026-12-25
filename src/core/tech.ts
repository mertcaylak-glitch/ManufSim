/**
 * Building blocks of the technical drawings: machine elements, vectors, flow tracers and granular media
 * as plain `Shape` lists. Everything is deterministic (no Math.random) so a frame depends only on progress.
 */
import type { Pt } from './geometry2d';
import { arcPts, offsetPath } from './geometry2d';
import { markerXs, type FlowMap } from './kinematics';
import { clamp } from './numeric';
import { rect, type Fill, type Shape } from './shapes';

export const P = (x: number, y: number): Pt => ({ x, y });
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

/** Repeatable pseudo-random number in 0..1. */
export const hash = (i: number, s = 0): number => {
  const v = Math.sin(i * 127.1 + s * 311.7 + 11.3) * 43758.5453;
  return v - Math.floor(v);
};

/** Positive modulo. */
export const mod = (a: number, b: number): number => ((a % b) + b) % b;

// ───────────────────────────── annotation ─────────────────────────────

export const txt = (x: number, y: number, text: string, anchor: 'start' | 'middle' | 'end' = 'middle', tone?: 'note' | 'muted' | 'title' | 'on'): Shape => ({ k: 'text', at: P(x, y), text, anchor, tone });
/** Motion arrow on light metal: the pale blue of the dark theme would vanish there. */
export const ON_METAL = '#1d5fa8';
export const lead = (to: Pt, at: Pt, text: string, anchor?: 'start' | 'middle' | 'end'): Shape => ({ k: 'leader', to, at, text, anchor: anchor ?? (at.x < to.x - 4 ? 'end' : at.x > to.x + 4 ? 'start' : 'middle') });
/** Rough width of a label at the type size of the drawings (10.5 px, medium). */
export const labelWidth = (text: string): number => {
  let w = 0;
  for (const c of text) w += 'iljtfrI.,:;\'|()[] '.includes(c) ? 3.5 : 'mwMW%'.includes(c) ? 9 : c >= 'A' && c <= 'Z' ? 7.1 : 6.1;
  return w;
};

/** Where a leader leaves its label: at the edge of the text that faces the target, so the line never strikes the text through. */
export function leaderStart(at: Pt, to: Pt, text: string, anchor: 'start' | 'middle' | 'end', scale = 1): Pt {
  const w = labelWidth(text) * scale;
  const x0 = anchor === 'start' ? at.x : anchor === 'end' ? at.x - w : at.x - w / 2;
  const x1 = x0 + w;
  const side = P(0, at.y + (to.y > at.y - 3.5 ? 4 : -11));
  if (anchor === 'middle') return Math.abs(to.y - (at.y - 3.5)) < 9 ? P(to.x < at.x ? x0 - 4 : x1 + 4, at.y - 3.5) : P(at.x, side.y);
  if (to.x < x0 + 2) return P(x0 - 4, at.y - 3.5);
  if (to.x > x1 - 2) return P(x1 + 4, at.y - 3.5);
  return P(to.x, side.y);
}
export const dim = (a: Pt, b: Pt, off: number, text: string): Shape => ({ k: 'dim', a, b, off, text });
export const axis = (a: Pt, b: Pt): Shape => ({ k: 'axis', a, b });
export const vec = (a: Pt, b: Pt, stroke: Fill = 'velocity', text?: string, w = 1.6): Shape => ({ k: 'vec', a, b, stroke, text, w });
export const poly = (pts: Pt[], fill: Fill, extra: Partial<Extract<Shape, { k: 'poly' }>> = {}): Shape => ({ k: 'poly', pts, fill, ...extra });
export const box = (x: number, y: number, w: number, h: number, fill: Fill, extra: Partial<Extract<Shape, { k: 'poly' }>> = {}): Shape => ({ k: 'poly', pts: rect(x, y, w, h), fill, ...extra });
export const line = (pts: Pt[], stroke: Fill = 'edge', w = 1, extra: Partial<Extract<Shape, { k: 'line' }>> = {}): Shape => ({ k: 'line', pts, stroke, w, ...extra });
export const circ = (c: Pt, r: number, fill?: Fill, extra: Partial<Extract<Shape, { k: 'circle' }>> = {}): Shape => ({ k: 'circle', c, r, fill, ...extra });
export const group = (shapes: Shape[], extra: Partial<Extract<Shape, { k: 'group' }>> = {}): Shape => ({ k: 'group', shapes, ...extra });
export const clipTo = (clip: Pt[], shapes: Shape[]): Shape => ({ k: 'group', clip, shapes });
/** The same for several outlines that may overlap. */
export const clipAll = (loops: Pt[][], shapes: Shape[]): Shape => ({ k: 'group', clip: loops[0], clips: loops.slice(1), shapes });
/** A chart or detail beside the drawing: its text stays when the labels are switched off. */
export const panel = (shapes: Shape[]): Shape => ({ k: 'group', shapes, panel: true });

/** Rotation arrow: arc of radius r from angle a0 to a1 (radians, y down) with a head at a1. */
export function rotArrow(c: Pt, r: number, a0: number, a1: number, stroke: Fill = 'velocity', w = 1.6): Shape[] {
  const s = Math.sign(a1 - a0) || 1;
  const h = 7;
  const aEnd = a1 - (s * h * 0.8) / r;
  const tip = P(c.x + r * Math.cos(a1), c.y + r * Math.sin(a1));
  const base = P(c.x + r * Math.cos(aEnd), c.y + r * Math.sin(aEnd));
  const n = P(Math.cos(aEnd), Math.sin(aEnd));
  return [
    { k: 'line', pts: arcPts(c.x, c.y, r, a0, aEnd, 20), stroke, w },
    { k: 'poly', pts: [tip, P(base.x + n.x * h * 0.42, base.y + n.y * h * 0.42), P(base.x - n.x * h * 0.42, base.y - n.y * h * 0.42)], fill: stroke },
  ];
}

// ───────────────────────────── machine elements ─────────────────────────────

/**
 * End view of a cylindrical roll / wheel: ground body, neck (journal), centre cross and one index mark
 * that shows the true rotation. `deg` is an SVG angle (positive = clockwise).
 */
export function roll(c: Pt, r: number, deg: number, opts: { fill?: Fill; neck?: number; marks?: number; bore?: Fill } = {}): Shape[] {
  const neck = opts.neck ?? Math.max(2.5, r * 0.34);
  const a = deg * DEG;
  const marks = opts.marks ?? 1;
  const out: Shape[] = [{ k: 'circle', c, r, fill: opts.fill ?? 'steel', stroke: 'edge', w: 1.3, ball: true }];
  if (r > 12) out.push({ k: 'circle', c, r: r - Math.max(2, r * 0.07), stroke: 'edge', w: 0.6, op: 0.5 });
  out.push({ k: 'circle', c, r: neck, fill: opts.bore ?? 'frame', stroke: 'edge', w: 0.9 });
  for (let i = 0; i < marks; i++) {
    const b = a + (i * TAU) / marks;
    const r0 = neck + (r - neck) * 0.28;
    const r1 = r - Math.max(2.5, r * 0.1);
    out.push({ k: 'line', pts: [P(c.x + r0 * Math.cos(b), c.y + r0 * Math.sin(b)), P(c.x + r1 * Math.cos(b), c.y + r1 * Math.sin(b))], stroke: i === 0 ? 'accent' : 'edge', w: i === 0 ? Math.max(1.6, r * 0.045) : 0.9, op: i === 0 ? 1 : 0.55, cap: 'round' });
  }
  const t = Math.max(2, neck * 0.5);
  out.push({ k: 'line', pts: [P(c.x - t, c.y), P(c.x + t, c.y)], stroke: 'edge', w: 0.7 }, { k: 'line', pts: [P(c.x, c.y - t), P(c.x, c.y + t)], stroke: 'edge', w: 0.7 });
  return out;
}

/** Bonded abrasive wheel, end view: grains on the rim, flange, bore. */
export function wheel(c: Pt, r: number, deg: number, opts: { grains?: boolean; fill?: Fill } = {}): Shape[] {
  const a = deg * DEG;
  const out: Shape[] = [{ k: 'circle', c, r, fill: opts.fill ?? 'wheel', stroke: 'edge', w: 1.2, rot: deg }];
  if (opts.grains !== false) {
    const n = Math.max(18, Math.round(r * 0.9));
    for (let i = 0; i < n; i++) {
      const b = a + (i * TAU) / n + (hash(i) - 0.5) * 0.06;
      const g = 1.3 + hash(i, 3) * 1.5;
      out.push({ k: 'poly', pts: [P(c.x + (r - g) * Math.cos(b - 0.02), c.y + (r - g) * Math.sin(b - 0.02)), P(c.x + (r + g * 0.75) * Math.cos(b), c.y + (r + g * 0.75) * Math.sin(b)), P(c.x + (r - g) * Math.cos(b + 0.035), c.y + (r - g) * Math.sin(b + 0.035))], fill: 'edge', op: 0.75 });
    }
  }
  out.push(
    { k: 'circle', c, r: r * 0.42, fill: 'steel', stroke: 'edge', w: 1, ball: true },
    { k: 'circle', c, r: r * 0.15, fill: 'frame', stroke: 'edge', w: 0.9 },
    { k: 'line', pts: [P(c.x + r * 0.2 * Math.cos(a), c.y + r * 0.2 * Math.sin(a)), P(c.x + r * 0.38 * Math.cos(a), c.y + r * 0.38 * Math.sin(a))], stroke: 'accent', w: 2.2, cap: 'round' },
  );
  return out;
}

/** Three-jaw chuck in side view, gripping a bar of radius rb; face at x. */
export function chuck(x: number, yc: number, R: number, rb: number, deg = 0): Shape[] {
  const jaw = Math.max(8, R * 0.24);
  const out: Shape[] = [
    box(x - 46, yc - R, 34, 2 * R, 'steel', { cyl: 'x', stroke: 'edge', w: 1.2 }),
    box(x - 12, yc - R * 0.9, 12, 1.8 * R, 'frame', { cyl: 'x', stroke: 'edge', w: 1 }),
  ];
  // wrench sockets pass by as the chuck turns
  for (let i = 0; i < 3; i++) {
    const a = deg * DEG + (i * TAU) / 3;
    if (Math.sin(a) > 0.1) out.push(box(x - 34, yc - R * 0.86 * Math.cos(a) - 2.5 * Math.sin(a), 10, 5 * Math.sin(a), 'edge', { op: 0.6 }));
  }
  for (const s of [-1, 1])
    out.push(poly([P(x, yc + s * rb), P(x + 18, yc + s * rb), P(x + 18, yc + s * (rb + jaw * 0.55)), P(x + 8, yc + s * (rb + jaw)), P(x, yc + s * (rb + jaw))], 'tool', { stroke: 'edge', w: 1 }));
  return out;
}

/** Live centre and tailstock quill whose tip touches the end face at x. */
export function tailstock(x: number, yc: number, r = 16): Shape[] {
  return [
    poly([P(x, yc), P(x + r * 1.35, yc - r * 0.78), P(x + r * 1.35, yc + r * 0.78)], 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    box(x + r * 1.35, yc - r, r * 0.9, 2 * r, 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    box(x + r * 2.25, yc - r * 0.8, r * 2, 1.6 * r, 'frame', { cyl: 'x', stroke: 'edge', w: 1.1 }),
  ];
}

/** Electric heater bands around a horizontal barrel (hatched boxes above and below). */
export function heaterBands(x0: number, x1: number, yTop: number, yBot: number, n: number, h = 7): Shape[] {
  const out: Shape[] = [];
  const step = (x1 - x0) / n;
  for (let i = 0; i < n; i++)
    for (const y of [yTop - h, yBot]) out.push(box(x0 + i * step + step * 0.12, y, step * 0.76, h, 'heat', { stroke: 'edge', w: 0.8 }));
  return out;
}

/**
 * Plasticating screw (axial section through the channel): root radius tapers from feed to metering zone,
 * flights travel with the rotation phase (turns). Flight land runs on the barrel radius R.
 */
export function screw(x0: number, x1: number, yc: number, R: number, turns: number, opts: { pitch?: number; r0?: number; r1?: number; tip?: boolean; dir?: 1 | -1 } = {}): Shape[] {
  const pitch = opts.pitch ?? R * 1.9;
  const r0 = opts.r0 ?? R * 0.45;
  const r1 = opts.r1 ?? R * 0.74;
  const dir = opts.dir ?? 1; // +1: material conveyed toward +x
  const L = x1 - x0;
  const rootAt = (x: number) => {
    const u = dir > 0 ? (x - x0) / L : (x1 - x) / L;
    return u < 0.45 ? r0 : u > 0.75 ? r1 : r0 + ((r1 - r0) * (u - 0.45)) / 0.3;
  };
  const xs = Array.from({ length: 25 }, (_, i) => x0 + (L * i) / 24);
  const out: Shape[] = [poly([...xs.map((x) => P(x, yc - rootAt(x))), ...xs.map((x) => P(x, yc + rootAt(x))).reverse()], 'steel', { cyl: 'x', stroke: 'edge', w: 0.9 })];
  if (opts.tip !== false) {
    const xt = dir > 0 ? x1 : x0;
    const rr = rootAt(xt);
    out.push(poly([P(xt, yc - rr), P(xt + dir * rr * 1.5, yc), P(xt, yc + rr)], 'steel', { cyl: 'x', stroke: 'edge', w: 0.9 }));
  }
  const land = Math.max(2.4, pitch * 0.1);
  // a helix seen from the side: the flight crosses from bottom to top over half a pitch
  const ph = mod(turns * pitch * dir, pitch);
  for (let x = x0 - pitch + ph; x < x1 + pitch; x += pitch) {
    const a = clamp(x, x0, x1);
    const b = clamp(x + pitch / 2, x0, x1);
    if (b - a < 1) continue;
    const ya = yc + R - ((2 * R) * (a - x)) / (pitch / 2);
    const yb = yc + R - ((2 * R) * (b - x)) / (pitch / 2);
    out.push(poly([P(a, ya), P(Math.min(a + land, x1), ya), P(Math.min(b + land, x1), yb), P(b, yb)], 'steel', { stroke: 'edge', w: 0.8 }));
  }
  return out;
}

/** Feed hopper filled with pellets; the pellets sink with `phase`. Outlet centred at (x, y). */
export function hopper(x: number, y: number, w: number, h: number, phase: number, fill: Fill = 'pellet'): Shape[] {
  const n = w * 0.22;
  const inner = [P(x - w / 2 + 3, y - h), P(x + w / 2 - 3, y - h), P(x + n - 2, y - h * 0.3), P(x + n - 2, y), P(x - n + 2, y), P(x - n + 2, y - h * 0.3)];
  const grains: Shape[] = [];
  for (let i = 0; i < 70; i++) {
    const u = mod(hash(i) + phase * 0.6, 1);
    const yy = y - h * 0.86 + u * h * 0.86;
    const half = yy < y - h * 0.3 ? n + ((w / 2 - n) * (y - h * 0.3 - yy)) / (h * 0.7) : n;
    grains.push(circ(P(x + (hash(i, 2) - 0.5) * 2 * (half - 3), yy), 1.7, fill, { stroke: 'edge', w: 0.3 }));
  }
  return [
    clipTo(inner, grains),
    line([P(x - w / 2, y - h), P(x - n, y - h * 0.3), P(x - n, y)], 'edge', 2.2),
    line([P(x + w / 2, y - h), P(x + n, y - h * 0.3), P(x + n, y)], 'edge', 2.2),
  ];
}

/** Compression spring seen from the side between two points on a vertical axis. */
export function spring(x: number, y0: number, y1: number, w: number, coils = 5): Shape {
  const pts: Pt[] = [];
  for (let i = 0; i <= coils * 2; i++) pts.push(P(x + (i % 2 === 0 ? -w / 2 : w / 2), y0 + ((y1 - y0) * i) / (coils * 2)));
  return line(pts, 'edge', 1.4);
}

// ───────────────────────────── flow & media ─────────────────────────────

/** Point and unit tangent at arc length s along a polyline. */
export function along(path: readonly Pt[], s: number): { p: Pt; t: Pt } {
  let rest = Math.max(0, s);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (rest <= L || i === path.length - 1) {
      const u = L > 0 ? Math.min(1, rest / L) : 0;
      return { p: P(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u), t: L > 0 ? P((b.x - a.x) / L, (b.y - a.y) / L) : P(1, 0) };
    }
    rest -= L;
  }
  return { p: path[0] ?? P(0, 0), t: P(1, 0) };
}

export const pathLen = (path: readonly Pt[]): number => path.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - path[i].x, q.y - path[i].y), 0);

/** The first `s` px of a polyline. */
export function partial(path: readonly Pt[], s: number): Pt[] {
  const out: Pt[] = [path[0]];
  let rest = s;
  for (let i = 1; i < path.length; i++) {
    const L = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    if (rest <= L) {
      out.push(along([path[i - 1], path[i]], rest).p);
      return out;
    }
    out.push(path[i]);
    rest -= L;
  }
  return out;
}

/** Short streaks that travel along a path (flow visualisation); `travel` px have passed since the start. */
export function flow(path: readonly Pt[], travel: number, opts: { gap?: number; len?: number; stroke?: Fill; w?: number; op?: number } = {}): Shape[] {
  const L = pathLen(path);
  const gap = opts.gap ?? 22;
  const len = opts.len ?? 8;
  const out: Shape[] = [];
  for (let s = mod(travel, gap) - gap; s < L; s += gap) {
    const a = Math.max(0, s);
    const b = Math.min(L, s + len);
    if (b - a < 1) continue;
    const head = partial(path, b);
    const skip = pathLen(partial(path, a));
    // keep the bends of the path inside the streak
    const pts: Pt[] = [along(path, a).p];
    let acc = 0;
    for (let i = 1; i < head.length; i++) {
      acc += Math.hypot(head[i].x - head[i - 1].x, head[i].y - head[i - 1].y);
      if (acc > skip + 0.01) pts.push(head[i]);
    }
    out.push({ k: 'line', pts, stroke: opts.stroke ?? 'velocity', w: opts.w ?? 1.4, op: opts.op ?? 0.85, cap: 'round' });
  }
  return out;
}

/** Irregular crushed grain. */
export function grain(c: Pt, r: number, seed: number, rot = 0): Pt[] {
  const n = 6;
  return Array.from({ length: n }, (_, i) => {
    const a = rot + (i * TAU) / n + (hash(seed, i) - 0.5) * 0.5;
    const rr = r * (0.75 + hash(seed, i + 9) * 0.45);
    return P(c.x + rr * Math.cos(a), c.y + rr * Math.sin(a));
  });
}

/**
 * Swarf / spark stream leaving `from` along `dir` (radians): short streaks on ballistic paths.
 * `t` is any running time (turns, seconds); the stream is periodic in 1.
 */
export function swarf(from: Pt, dir: number, t: number, opts: { n?: number; speed?: number; spread?: number; stroke?: Fill; g?: number } = {}): Shape[] {
  const n = opts.n ?? 12;
  const v = opts.speed ?? 90;
  const spread = opts.spread ?? 0.35;
  const g = opts.g ?? 40;
  return Array.from({ length: n }, (_, i) => {
    const u = mod(t + i / n, 1);
    const a = dir + (hash(i) - 0.5) * spread;
    const s = v * (0.6 + hash(i, 4) * 0.6);
    const pos = (q: number) => P(from.x + Math.cos(a) * s * q, from.y + Math.sin(a) * s * q + g * q * q);
    return { k: 'line' as const, pts: [pos(u), pos(Math.min(1.1, u + 0.07))], stroke: opts.stroke ?? ('spark' as Fill), w: 1.1, op: 0.95 * (1 - u), cap: 'round' as const };
  });
}

/** Evenly scattered points in a rectangle (jittered grid). */
export function scatter(x: number, y: number, w: number, h: number, pitch: number, seed = 0): Pt[] {
  const nx = Math.max(1, Math.round(w / pitch));
  const ny = Math.max(1, Math.round(h / pitch));
  const out: Pt[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const id = j * 97 + i + seed * 1000;
      out.push(P(x + ((i + 0.5 + (hash(id) - 0.5) * 0.8) * w) / nx, y + ((j + 0.5 + (hash(id, 5) - 0.5) * 0.8) * h) / ny));
    }
  return out;
}

/** Columnar grains: short ticks growing normal to a wall segment a→b, `len` px long on its left side. */
export function columnar(a: Pt, b: Pt, len: number, pitch = 5): Shape[] {
  if (len < 2) return [];
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const t = P((b.x - a.x) / L, (b.y - a.y) / L);
  const n = P(t.y, -t.x);
  const out: Shape[] = [];
  for (let s = pitch / 2, i = 0; s < L; s += pitch, i++) {
    const l = len * (0.72 + 0.28 * hash(i, 7));
    out.push(line([P(a.x + t.x * s, a.y + t.y * s), P(a.x + t.x * s + n.x * l, a.y + t.y * s + n.y * l)], 'shade', 0.6, { op: 0.6 }));
  }
  return out;
}

/** Distribution diagram: ordinates over a base line (pressure hill, velocity profile). pts = [x, value]. */
export function distribution(base: readonly Pt[], values: readonly number[], normal: Pt, scale: number, color: Fill = 'force', arrows = 8): Shape[] {
  const top = base.map((q, i) => P(q.x + normal.x * values[i] * scale, q.y + normal.y * values[i] * scale));
  const out: Shape[] = [poly([...base, ...[...top].reverse()], color, { op: 0.14 }), line(top, color, 1.5)];
  const step = Math.max(1, Math.floor(base.length / arrows));
  for (let i = 0; i < base.length; i += step) if (values[i] * scale > 8) out.push({ k: 'vec', a: top[i], b: base[i], stroke: color, w: 0.9, op: 0.85 });
  return out;
}

/** Scale bar of a "nice" length for a drawing with k px per mm, drawn right-aligned at (x, y). */
export function scaleBar(x: number, y: number, k: number, maxPx = 90): Shape[] {
  if (!(k > 0)) return [];
  const raw = maxPx / k;
  const p10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const nice = raw / p10 >= 5 ? 5 * p10 : raw / p10 >= 2 ? 2 * p10 : p10;
  const L = nice * k;
  const label = nice >= 1000 ? `${nice / 1000} m` : nice >= 1 ? `${nice} mm` : `${Number((nice * 1000).toPrecision(2))} µm`;
  return [
    line([P(x - L, y), P(x, y)], 'ink', 1.4),
    line([P(x - L, y - 3.5), P(x - L, y + 3.5)], 'ink', 1),
    line([P(x, y - 3.5), P(x, y + 3.5)], 'ink', 1),
    line([P(x - L / 2, y - 2), P(x - L / 2, y + 2)], 'ink', 0.8),
    txt(x - L / 2, y - 6, label, 'middle', 'muted'),
  ];
}

// ───────────────────────────── deformation zones ─────────────────────────────

/** Roll bite: strip half-thickness hi → ho under a roll of radius R whose centre is above x = xExit. */
export function bite(xExit: number, yc: number, hi: number, ho: number, R: number, n = 16) {
  const alpha = Math.acos(clamp(1 - (hi - ho) / R, -1, 1));
  const xEntry = xExit - R * Math.sin(alpha);
  const top = arcPts(xExit, yc - ho - R, R, Math.PI / 2 + alpha, Math.PI / 2, n);
  const half = (x: number) => (x <= xEntry ? hi : x >= xExit ? ho : ho + R - Math.sqrt(Math.max(0, R * R - (xExit - x) ** 2)));
  return { alpha, xEntry, top, half, center: P(xExit, yc - ho - R) };
}

/** Closed outline symmetric about y = yc from its upper edge (left → right). */
export const symmetric = (top: readonly Pt[], yc: number): Pt[] => [...top, ...top.map((q) => P(q.x, 2 * yc - q.y)).reverse()];

/** Material lines across the section, carried by the conserved flow: they spread as the stock elongates. */
export function sectionLines(map: FlowMap, travel: number, pitch: number, x0: number, x1: number, yTop: (x: number) => number, yBot: (x: number) => number, op = 0.5): Shape[] {
  return markerXs(map, travel, pitch, x0, x1).map((x) => ({ k: 'line' as const, pts: [P(x, yTop(x)), P(x, yBot(x))], stroke: 'shade' as const, w: 0.9, op }));
}

/** Framed inset for a second view. */
export function inset(x: number, y: number, w: number, h: number, title: string, shapes: Shape[]): Shape[] {
  return [panel([box(x, y, w, h, 'var(--panel)', { stroke: 'var(--border)', w: 1 }), clipTo(rect(x + 1, y + 1, w - 2, h - 2), shapes), txt(x + 7, y + 13, title, 'start', 'note')])];
}

/** Section of a sheet of thickness t along its centreline (true solid, not a thick line). */
export function sheetBody(pts: readonly Pt[], t: number, fill: Fill = 'work', extra: Partial<Extract<Shape, { k: 'poly' }>> = {}): Shape {
  const clean = pts.filter((q, i) => i === 0 || Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) > 0.05);
  return { k: 'poly', pts: [...offsetPath(clean, t / 2), ...offsetPath(clean, -t / 2).reverse()], fill, stroke: 'edge', w: 1, ...extra };
}

/** Move (and scale) a drawing. */
export const place = (shapes: Shape[], dx: number, dy: number, s = 1): Shape => ({ k: 'group', shapes, tf: s === 1 ? `translate(${dx} ${dy})` : `translate(${dx} ${dy}) scale(${s})` });
