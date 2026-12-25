/** Drawing parts shared by the casting variants: ladle, freezing sections with grain structure, small plots. */
import { arcPts, polygonArea, settle, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import { rect, rotate, type Fill, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, box, circ, columnar, grain, hash, inset, line, poly, scatter, txt } from '../../core/tech';
import type { CastingParams, CastingSolution } from './index';
import { holeDepth } from './scene';

export const W = 760;
export const H = 380;
/** Left edge and width of the panel column. */
export const PX = 500;
export const PW = 250;
export const MELT_EDGE: Fill = '#b4601c';

export interface CastCtx {
  p: CastingParams;
  sol: CastingSolution;
  tm: { fillShare: number; fillPhase: number; solidPhase: number; ejectPhase: number; tMax: number; tNow: number; castSolidFrac: number; riserSolidFrac: number; cavityRiseFrac: number; frac: (ts: number) => number };
  progress: number;
  /** Result of compute(): value of an output by its key. */
  out: (key: string) => number;
  tube: { D: number; L: number; bore: number; V: number; A: number; assumedBore: boolean };
  strand: { mod: number; ts: number; Lmet: number; Q: number; A: number };
}

export type CastDrawing = Scene & { scale: string };

export const ramp = (p: number, a: number, b: number): number => clamp((p - a) / Math.max(1e-9, b - a), 0, 1);
export const smooth = (u: number): number => u * u * (3 - 2 * u);
export const melt = (pts: Pt[]): Shape => poly(pts, 'melt', { stroke: MELT_EDGE, w: 0.8 });
export const pct = (f: number): string => `${Math.round(clamp(f, 0, 1) * 100)} %`;

/** Section of the part: width × height in mm as it lies in the mould. */
export function partSize(p: CastingParams): { w: number; h: number; round: boolean } {
  const c = Math.cbrt(p.Vc ?? 1000);
  if (p.shape === 'custom') return { w: c, h: c, round: false };
  if (p.shape === 'cube') return { w: p.a, h: p.a, round: false };
  if (p.shape === 'sphere') return { w: p.Dcast, h: p.Dcast, round: true };
  if (p.shape === 'cylinder') return { w: p.Dcast, h: p.cDim, round: false };
  return { w: p.a, h: p.cDim, round: false };
}

/** Largest drawn half depth: very wide parts are shortened in depth (said in the scale note). */
export const DEEP = 230;
/** Half depth of the part behind the section plane, drawn px; `across` = drawn width, `s` = scale. */
export function halfDepth(p: CastingParams, across: number, s: number): number {
  return p.shape === 'plate' ? Math.max(2, (p.b * s) / 2) : across / 2;
}

/** Bounding sizes used for the solid volume fraction. */
export function partDims(p: CastingParams): number[] {
  const s = partSize(p);
  if (p.shape === 'plate') return [p.a, p.b, p.cDim];
  return [s.w, s.w, s.h];
}

/** Plan area of the part (mm²) at the height z above its bottom. */
export function partArea(p: CastingParams, z: number): number {
  const h = partSize(p).h;
  const hole = p.holeD > 0 && p.shape !== 'sphere' && p.shape !== 'custom' && z >= h - holeDepth(p, h) ? (Math.PI * p.holeD ** 2) / 4 : 0;
  if (p.shape === 'sphere') return Math.PI * Math.max(0, z * (p.Dcast - z));
  if (p.shape === 'cylinder') return (Math.PI * p.Dcast ** 2) / 4 - hole;
  if (p.shape === 'cube') return p.a * p.a - hole;
  if (p.shape === 'custom') return Math.cbrt(p.Vc ?? 1000) ** 2;
  return p.a * p.b - hole;
}

export const hasCore = (p: CastingParams): boolean => p.holeD > 0 && p.shape !== 'sphere' && p.shape !== 'custom' && p.holeD < partSize(p).w;

// ───────────────────────────── foundry equipment ─────────────────────────────

/** Free-falling stream: it thins as it accelerates (A·v = const). */
export function stream(x: number, y0: number, y1: number, w: number): Shape {
  if (y1 - y0 < 1) return poly([], 'melt');
  const ys = Array.from({ length: 9 }, (_, i) => lerp(y0, y1, i / 8));
  const hw = (y: number) => w / 2 / Math.pow(1 + (y - y0) / 14, 0.25);
  return poly([...ys.map((y) => P(x - hw(y), y)), ...ys.map((y) => P(x + hw(y), y)).reverse()], 'melt');
}

/** Lip-pour ladle whose lip is fixed at `lip`; tilt in degrees, filled to `frac`. */
export function ladle(lip: Pt, tilt: number, frac: number, s = 1): Shape[] {
  const at = (q: Pt) => P(q.x * s + lip.x, q.y * s + lip.y);
  const body = [P(0, 0), P(6, 40), P(48, 40), P(54, 0)].map(at);
  const inner = [P(3, 1), P(9, 35), P(45, 35), P(51, 1)].map(at);
  const a = tilt * DEG;
  const inR = rotate(inner, lip, a);
  return [poly(rotate(body, lip, a), 'refractory', { stroke: 'edge', w: 1.1 }), poly(inR, 'bg'), ...(frac > 0.02 ? [melt(settle(inR, polygonArea(inner) * frac).pts)] : [])];
}

/** Rectangle with rounded corners. */
export function rrect(x: number, y: number, w: number, h: number, r: number): Pt[] {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  if (q < 0.6) return rect(x, y, w, h);
  return [...arcPts(x + w - q, y + q, q, -Math.PI / 2, 0, 5), ...arcPts(x + w - q, y + h - q, q, 0, Math.PI / 2, 5), ...arcPts(x + q, y + h - q, q, Math.PI / 2, Math.PI, 5), ...arcPts(x + q, y + q, q, Math.PI, Math.PI * 1.5, 5)];
}

/** Width of the mushy zone as a fraction of the half thickness (qualitative: widest half-way through freezing). */
export const mushWidth = (f: number): number => Math.min(1 - f, 0.05 + 0.2 * Math.sin(Math.PI * clamp(f, 0, 1)));

const COLUMN = 0.7; // columnar zone: share of the half thickness, the centre freezes equiaxed

/** Freezing rectangular section: shell f of the half thickness with columnar grains, mushy zone, liquid core, equiaxed centre. */
export function freezeRect(x: number, y: number, w: number, h: number, f: number): Shape[] {
  if (f <= 0) return [poly(rect(x, y, w, h), 'melt')];
  const half = Math.min(w, h) / 2;
  const d = half * f;
  const out: Shape[] = [box(x, y, w, h, 'work')];
  const l = Math.min(d, half * COLUMN);
  const e = l * 0.6;
  if (l > 2) {
    out.push(...columnar(P(x + e, y + h), P(x + w - e, y + h), l), ...columnar(P(x + w - e, y), P(x + e, y), l));
    if (h - 2 * e > 6) out.push(...columnar(P(x, y + e), P(x, y + h - e), l), ...columnar(P(x + w, y + h - e), P(x + w, y + e), l));
  }
  const c = half * COLUMN;
  if (f > COLUMN && w - 2 * c > 6 && h - 2 * c > 3) {
    const pitch = clamp(Math.sqrt(((w - 2 * c) * (h - 2 * c)) / 46), 4.5, 12);
    scatter(x + c, y + c, w - 2 * c, h - 2 * c, pitch, 5).forEach((q, i) => {
      const wall = Math.min(q.x - x, x + w - q.x, q.y - y, y + h - q.y);
      if (wall < d - 1) out.push(poly(grain(q, pitch * 0.46, i), 'none', { stroke: 'shade', w: 0.6, op: 0.6 }));
    });
  }
  if (f < 1) {
    const m = half * mushWidth(f);
    const r = half * 0.5;
    out.push(poly(rrect(x + d, y + d, w - 2 * d, h - 2 * d, r), 'mush'));
    if (w - 2 * (d + m) > 1 && h - 2 * (d + m) > 1) out.push(poly(rrect(x + d + m, y + d + m, w - 2 * (d + m), h - 2 * (d + m), r), 'melt'));
  }
  return out;
}

/** The same for a part with a blind hole from above: walls of width `wall` beside a hole of depth `l`, closed below. */
export function freezeCup(x: number, y: number, w: number, h: number, wall: number, l: number, f: number): Shape[] {
  const [xl, xr] = [x + wall, x + w - wall]; // sides of the hole
  const cup = [P(x, y), P(xl, y), P(xl, y + l), P(xr, y + l), P(xr, y), P(x + w, y), P(x + w, y + h), P(x, y + h)];
  if (f <= 0) return [poly(cup, 'melt')];
  // half thickness of the walls and of the bottom
  const [hw, hb] = [Math.min(wall, h) / 2, (h - l) / 2];
  const out: Shape[] = [poly(cup, 'work')];
  const [lw, lb] = [hw, hb].map((q) => q * Math.min(f, COLUMN));
  if (h > wall) out.push(...columnar(P(x, y + lw * 0.6), P(x, y + h - lb), lw), ...columnar(P(xl, y + l), P(xl, y + lw * 0.6), lw), ...columnar(P(xr, y + lw * 0.6), P(xr, y + l), lw), ...columnar(P(x + w, y + h - lb), P(x + w, y + lw * 0.6), lw));
  else out.push(...columnar(P(xl, y), P(x + lw, y), lw), ...columnar(P(x + w - lw, y), P(xr, y), lw), ...columnar(P(x + lw, y + h), P(xl, y + h), lw), ...columnar(P(xr, y + h), P(x + w - lw, y + h), lw));
  if (xr - xl > 2) out.push(...columnar(P(h > wall ? x + lw : xl, y + h), P(h > wall ? x + w - lw : xr, y + h), lb), ...columnar(P(xr, y + l), P(xl, y + l), lb));
  /** What is left inside a shell of the fraction q of the half thicknesses. */
  const rest = (q: number, c: Fill): Shape[] => {
    const [a, b] = [hw * q, hb * q];
    return [x, xr].map((s) => poly(rect(s + a, y + a, wall - 2 * a, h - 2 * a), c)).concat(poly(rect(x + a, y + l + b, w - 2 * a, h - l - 2 * b), c));
  };
  if (f < 1) {
    const m = mushWidth(f);
    out.push(...rest(f, 'mush'));
    if (f + m < 0.99) out.push(...rest(f + m, 'melt'));
  }
  return out;
}

/** The same for a sphere or a round section. */
export function freezeDisc(c: Pt, r: number, f: number): Shape[] {
  const disc = (q: number) => arcPts(c.x, c.y, Math.max(0.1, q), 0, TAU, 48);
  if (f <= 0) return [poly(disc(r), 'melt')];
  const out: Shape[] = [poly(disc(r), 'work')];
  const l = Math.min(f, COLUMN) * r;
  const n = Math.round((TAU * r) / 6);
  if (l > 2)
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n;
      const q = r - l * (0.72 + 0.28 * hash(i, 7));
      out.push(line([P(c.x + r * Math.cos(a), c.y + r * Math.sin(a)), P(c.x + q * Math.cos(a), c.y + q * Math.sin(a))], 'shade', 0.6, { op: 0.6 }));
    }
  if (f > COLUMN) {
    const c0 = r * (1 - COLUMN);
    const pitch = clamp(c0 / 2.6, 4, 11);
    scatter(c.x - c0, c.y - c0, 2 * c0, 2 * c0, pitch, 5).forEach((q, i) => {
      const s = Math.hypot(q.x - c.x, q.y - c.y);
      if (s < c0 && r - s < f * r - 1) out.push(poly(grain(q, pitch * 0.46, i), 'none', { stroke: 'shade', w: 0.6, op: 0.6 }));
    });
  }
  if (f < 1) {
    out.push(poly(disc(r * (1 - f)), 'mush'));
    const q = r * (1 - f - mushWidth(f));
    if (q > 0.5) out.push(poly(disc(q), 'melt'));
  }
  return out;
}

/** Shrinkage cavity of the given area: ragged, stretched along x. */
export function shrinkCavity(c: Pt, area: number, maxH: number): Shape[] {
  if (area < 1.5) return [];
  const b = Math.min(maxH / 2, Math.sqrt(area / Math.PI / 2.4));
  const a = area / (Math.PI * b);
  const n = 22;
  return [poly(Array.from({ length: n }, (_, i) => P(c.x + a * (0.82 + 0.36 * hash(i, 3)) * Math.cos((i * TAU) / n), c.y + b * (0.82 + 0.36 * hash(i, 6)) * Math.sin((i * TAU) / n))), 'bg', { stroke: 'force', w: 1.2 })];
}

// ───────────────────────────── plots ─────────────────────────────

export interface Curve {
  pts: [number, number][];
  c: Fill;
  dash?: string;
  w?: number;
  area?: boolean;
}

/** Small plot in an inset: x from 0 to X, y from Y0 to Y; `extra` draws on top with the same mapping. */
export function plot(x: number, y: number, w: number, h: number, title: string, o: { X: number; Y: number; Y0?: number; curves: Curve[]; xl?: string; yl?: string; extra?: (m: (a: number, b: number) => Pt) => Shape[] }): Shape[] {
  const gx = x + 14;
  const gw = w - 28;
  const gy = y + h - 19;
  const gh = h - 49;
  const Y0 = o.Y0 ?? 0;
  const m = (a: number, b: number) => P(gx + (gw * a) / o.X, gy - (gh * (b - Y0)) / Math.max(1e-12, o.Y - Y0));
  const z = clamp(0, Y0, o.Y);
  return inset(x, y, w, h, title, [
    ...o.curves.filter((c) => c.area && c.pts.length > 1).map((c) => poly([m(c.pts[0][0], z), ...c.pts.map((q) => m(q[0], q[1])), m(c.pts[c.pts.length - 1][0], z)], c.c, { op: 0.15 })),
    ...o.curves.filter((c) => c.pts.length > 1).map((c) => line(c.pts.map((q) => m(q[0], q[1])), c.c, c.w ?? 1.7, { dash: c.dash })),
    line([P(gx, gy - gh - 4), P(gx, gy), P(gx + gw, gy)], 'ink', 1),
    ...(z > Y0 ? [line([m(0, z), m(o.X, z)], 'muted', 0.8)] : []),
    ...(o.yl ? [txt(gx + 5, y + 27, o.yl, 'start', 'note')] : []),
    ...(o.xl ? [txt(gx + gw, gy + 13, o.xl, 'end', 'note')] : []),
    ...(o.extra?.(m) ?? []),
  ]);
}

const range = (n: number): number[] => Array.from({ length: n + 1 }, (_, i) => i / n);

/** Growth of the solid layer x/x_max = (t/t_s)^(1/n) with the moving time line. */
export function growthPanel(x: number, y: number, w: number, h: number, c: CastCtx, withRiser: boolean, tEnd?: number): Shape[] {
  const { p, sol, tm } = c;
  const T = (tEnd ?? tm.tMax) * 1.04;
  const law = (ts: number): [number, number][] => [...range(60).map((u): [number, number] => [ts * u * u, Math.pow(u, 2 / p.nChv)]), ...(ts < T ? [[T, 1] as [number, number]] : [])];
  const f = tm.castSolidFrac;
  return plot(x, y, w, h, 'Solid layer x/x_max = (t/tₛ)^(1/n)', {
    X: T,
    Y: 1.16,
    xl: `t to ${fmt(T / 1.04, 3)} s`,
    curves: [...(withRiser ? [{ pts: law(sol.tsRiser), c: 'velocity' as Fill, dash: '5 3' }] : []), { pts: law(sol.tsCast).filter((q) => q[0] <= T), c: 'force' }],
    extra: (m) => [
      line([m(0, 1), m(T, 1)], 'muted', 0.7, { dash: '2 3' }),
      ...(tm.solidPhase > 0 ? [line([m(tm.tNow, 0), m(tm.tNow, 1.08)], 'ink', 0.8, { dash: '3 2' }), circ(m(tm.tNow, f), 3.6, 'force'), ...(withRiser ? [circ(m(tm.tNow, tm.riserSolidFrac), 3.4, 'velocity')] : [])] : []),
      txt(m(T, 0).x - 4, m(0, 0.2).y, `casting tₛ = ${fmt(sol.tsCast, 3)} s`, 'end'),
      ...(withRiser ? [txt(m(T, 0).x - 4, m(0, 0.2).y - 14, `riser tₛ = ${fmt(sol.tsRiser, 3)} s`, 'end', 'note')] : []),
    ],
  });
}

/** Horizontal bar with a label above and the value at its right end. */
export function bar(x: number, y: number, w: number, frac: number, label: string, value: string, c: Fill): Shape[] {
  return [txt(x, y - 5, label, 'start', 'note'), txt(x + w, y - 5, value, 'end'), box(x, y, w, 9, 'var(--t-sheet)', { stroke: 'var(--border)', w: 0.8 }), ...(frac > 0.002 ? [box(x, y, w * clamp(frac, 0, 1), 9, c, { stroke: 'edge', w: 0.6 })] : [])];
}

export const centre = (a: Pt, b: Pt): Shape => axis(a, b);
