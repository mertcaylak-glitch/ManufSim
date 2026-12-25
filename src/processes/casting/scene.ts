/**
 * Motion of the casting animations: volume-true filling, riser feeding, shot sleeve, slush draining,
 * spinning melt and the withdrawal of a continuous strand. Pure maths in mm or drawn px, no drawing.
 */
import { clipBelow, offsetPath, polygonArea, settle, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { mirrorX, rotate } from '../../core/shapes';
import { DEG, P } from '../../core/tech';

// ───────────────────────────── filling ─────────────────────────────

/** A part of the mould cavity between two heights (mm, upwards) with its plan area. */
export interface Vessel {
  z0: number;
  z1: number;
  area: (z: number) => number;
}

/**
 * Liquid level of connected vessels that hold the fraction `frac` of their volume. At a constant flow rate the
 * level follows dz/dt = Q / A(z), so it slows down where the cavity is wide.
 */
export function fillLevel(vessels: readonly Vessel[], frac: number, n = 240): number {
  const lo = Math.min(...vessels.map((v) => v.z0));
  const hi = Math.max(...vessels.map((v) => v.z1));
  const dz = (hi - lo) / n;
  const A = (z: number) => vessels.reduce((s, v) => s + (z > v.z0 && z < v.z1 ? v.area(z) : 0), 0);
  const cum = [0];
  for (let i = 0; i < n; i++) cum.push(cum[i] + A(lo + (i + 0.5) * dz) * dz);
  const target = clamp(frac, 0, 1) * cum[n];
  if (target <= 0) return lo;
  if (target >= cum[n] * (1 - 1e-9)) return hi;
  const k = Math.max(1, cum.findIndex((c) => c >= target));
  return lo + (k - 1 + (target - cum[k - 1]) / Math.max(1e-12, cum[k] - cum[k - 1])) * dz;
}

// ───────────────────────────── solidification & feeding ─────────────────────────────

/** Solid volume fraction of a block whose shell has grown to x (0..1) of the half thickness of its thinnest side. */
export function frozen(dims: readonly number[], x: number): number {
  const m = Math.min(...dims);
  return 1 - dims.reduce((q, L) => q * Math.max(0, 1 - (clamp(x, 0, 1) * m) / L), 1);
}

export interface FeedInput {
  /** Riser radius and height, mm. */
  Rr: number;
  Hr: number;
  /** Casting: volume and bounding sizes (three sides), mm. */
  Vc: number;
  dims: readonly number[];
  /** Solidification shrinkage as a fraction. */
  s: number;
  tsC: number;
  tsR: number;
  n: number;
}

export interface Feed {
  /** Pipe surface from the rim to the liquid: [radius, depth] in mm. */
  profile: [number, number][];
  /** Depth of the liquid surface in the riser now. */
  depth: number;
  /** Radius of the liquid core of the riser now. */
  rl: number;
  /** Volume that left the riser (its own shrinkage and the feed of the casting), mm³. */
  Vpipe: number;
  /** Shrinkage cavity in a casting that is cut off from the riser, mm³. */
  Vcav: number;
}

/**
 * Riser feeding. The melt that replaces the shrinkage leaves through the liquid core of the riser, whose radius falls
 * with the parabolic law; the metal that froze at each moment keeps the level it had: this is the pipe.
 */
export function feeding(o: FeedInput, t: number, steps = 160): Feed {
  const x = (time: number, ts: number) => clamp(Math.pow(Math.max(0, time) / ts, 1 / o.n), 0, 1);
  const fR = (time: number) => 1 - (1 - x(time, o.tsR)) ** 2;
  const fC = (time: number) => frozen(o.dims, x(time, o.tsC));
  const Vr = Math.PI * o.Rr * o.Rr * o.Hr;
  const tEnd = Math.min(t, o.tsR);
  const profile: [number, number][] = [[o.Rr, 0]];
  let depth = 0;
  let Vpipe = 0;
  let a = 0;
  for (let i = 1; i <= steps; i++) {
    const b = tEnd * (i / steps) ** 2; // fine steps at the start, where the shell grows fastest
    const dV = o.s * (o.Vc * (fC(b) - fC(a)) + Vr * (fR(b) - fR(a)));
    const r = o.Rr * (1 - x((a + b) / 2, o.tsR));
    a = b;
    if (r < o.Rr * 0.015) break;
    const dd = Math.min(dV / (Math.PI * r * r), o.Hr * 0.92 - depth);
    depth += dd;
    Vpipe += dd * Math.PI * r * r;
    profile.push([r, depth]);
  }
  const Vcav = o.tsR < o.tsC ? o.s * o.Vc * (fC(Math.max(t, o.tsR)) - fC(o.tsR)) : 0;
  return { profile, depth, rl: o.Rr * (1 - x(tEnd, o.tsR)), Vpipe, Vcav };
}

// ───────────────────────────── die casting ─────────────────────────────

/** Height of the liquid in a horizontal cylinder of diameter D whose section is filled to the fraction f. */
export function segmentHeight(D: number, f: number): number {
  if (f >= 1) return D;
  if (f <= 0) return 0;
  let lo = 0;
  let hi = Math.PI * 2;
  for (let i = 0; i < 40; i++) {
    const th = (lo + hi) / 2;
    if ((th - Math.sin(th)) / (2 * Math.PI) < f) lo = th;
    else hi = th;
  }
  return (D / 2) * (1 - Math.cos((lo + hi) / 4));
}

export interface Shot {
  /** Plunger face. */
  x: number;
  /** Metal depth in the sleeve. */
  depth: number;
  /** Filled fraction of the cavity. */
  cavity: number;
  phase: 'slow' | 'fast';
}

/**
 * Two-stage shot: the slow approach closes the half-full sleeve (metal volume kept), the fast shot then transfers the
 * volume swept by the plunger into the cavity; a biscuit stays in front of the plunger.
 * x0 = die face, xs = plunger at rest, xb = plunger at the end (xs > x0); fill = initial filling ratio of the sleeve.
 */
export function shotFrame(x0: number, xs: number, xb: number, D: number, fill: number, u: number, slowShare = 0.45): Shot {
  const xFull = x0 + (xs - x0) * fill;
  if (u < slowShare) {
    const x = lerp(xs, xFull, u / slowShare);
    return { x, depth: segmentHeight(D, ((xs - x0) * fill) / (x - x0)), cavity: 0, phase: 'slow' };
  }
  const w = clamp((u - slowShare) / (1 - slowShare), 0, 1);
  return { x: lerp(xFull, xb, w), depth: D, cavity: w, phase: 'fast' };
}

// ───────────────────────────── slush casting ─────────────────────────────

/** Bore of the slush mould about the trunnion (0, 0), from the left lip round the bottom to the right lip. */
export const SLUSH_BORE: Pt[] = (() => {
  const half = [P(52, -84), P(50, -62), P(44, -38), P(46, -14), P(55, 14), P(58, 38), P(52, 60), P(38, 74), P(16, 78)];
  return [...mirrorX(half, 0), ...[...half].reverse()];
})();
/** Half thickness of the section that freezes (smallest bore radius). */
export const SLUSH_R = 44;

export interface SlushFrame {
  angle: number;
  bore: Pt[];
  inner: Pt[];
  liquid: Pt[];
  level: number;
  area: number;
  /** Area poured out so far. */
  drained: number;
  /** Lowest lip of the shell, where the melt leaves. */
  lip: Pt;
}

/** skin = solid layer as a fraction of SLUSH_R, fill = filled fraction, tilt = 0..1 of the final inversion. */
export function slushFrame(skin: number, fill: number, tilt: number, maxAngle = 140): SlushFrame {
  const O = P(0, 0);
  const d = skin * SLUSH_R;
  // the open top does not freeze: the shell keeps the mouth open
  const path = d > 0.2 ? offsetPath(SLUSH_BORE, d).map((q, i, a) => (i === 0 || i === a.length - 1 ? P(q.x, -84) : q)) : SLUSH_BORE;
  const inner = path;
  const full = polygonArea(inner) * 0.94;
  const at = (angle: number) => {
    const r = rotate(inner, O, angle * DEG);
    const lip = r[0].y > r[r.length - 1].y ? r[0] : r[r.length - 1];
    return { r, lip, cap: polygonArea(clipBelow(r, lip.y)) };
  };
  const angle = maxAngle * tilt;
  let area = full * fill;
  if (tilt > 0) for (let i = 1; i <= 24; i++) area = Math.min(area, at((angle * i) / 24).cap);
  const now = at(angle);
  const liq = area > 1 ? settle(now.r, area) : { pts: [], level: now.lip.y };
  return { angle, bore: rotate(SLUSH_BORE, O, angle * DEG), inner: now.r, liquid: liq.pts, level: liq.level, area, drained: full * fill - area, lip: now.lip };
}

// ───────────────────────────── centrifugal casting ─────────────────────────────

/** Free-surface radius of the melt in a spinning tube mould after the fraction `frac` of the metal is poured. */
export const boreRadius = (R: number, r: number, frac: number): number => Math.sqrt(R * R - clamp(frac, 0, 1) * (R * R - r * r));

// ───────────────────────────── continuous casting ─────────────────────────────

/** Centre line of a bow caster: vertical mould, quarter arc, horizontal run-out. Arc length in drawn px. */
export function bowPath(x0: number, y0: number, vertical: number, R: number) {
  const sArc = vertical;
  const sFlat = vertical + (Math.PI / 2) * R;
  const c = P(x0 + R, y0 + vertical);
  return {
    sArc,
    sFlat,
    c,
    /** Point and left normal (towards the outside of the bow) at arc length s. */
    at(s: number): { p: Pt; n: Pt } {
      if (s <= sArc) return { p: P(x0, y0 + s), n: P(-1, 0) };
      if (s >= sFlat) return { p: P(c.x + (s - sFlat), c.y + R), n: P(0, 1) };
      const a = (s - sArc) / R;
      return { p: P(c.x - R * Math.cos(a), c.y + R * Math.sin(a)), n: P(-Math.cos(a), Math.sin(a)) };
    },
  };
}

/** Shell thickness (fraction of the half section) at the distance z below the meniscus. */
export const strandShell = (z: number, Lmet: number, n: number): number => clamp(Math.pow(Math.max(0, z) / Lmet, 1 / n), 0, 1);

/** Depth of the cored hole: the full height h unless a smaller blind depth is entered. */
export const holeDepth = (p: { holeL?: number }, h: number): number => ((p.holeL ?? 0) > 0 && (p.holeL as number) < h ? (p.holeL as number) : h);
