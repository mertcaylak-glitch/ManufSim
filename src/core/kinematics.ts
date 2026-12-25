/**
 * Shared, React-free kinematics helpers for the process animations.
 *
 * Every helper here exists because at least two process views need the same piece of
 * physics: phase timelines for multi-stage cycles, volume-conserving material markers
 * through a deformation zone, no-slip rotation, a single mm→px scale per scene and a
 * volume-conserving barrel profile.
 */
import { clamp } from './numeric';

// ───────────────────────────── easing ─────────────────────────────

export type Ease = (u: number) => number;

export const EASE = {
  linear: ((u) => u) as Ease,
  /** Starts from rest and accelerates (free fall of a hammer tup). */
  in2: ((u) => u * u) as Ease,
  /** Decelerates to rest (blow absorbed by the work, ram coming to a stop). */
  out2: ((u) => 1 - (1 - u) * (1 - u)) as Ease,
  /** Smooth start and stop (tool approach / retract). */
  inOut: ((u) => u * u * (3 - 2 * u)) as Ease,
};

// ───────────────────────────── timeline ─────────────────────────────

export interface PhaseDef<N extends string = string> {
  name: N;
  /** Share of the 0..1 playback bar. Normalised over all phases; 0 skips the phase. */
  share: number;
  /** Real duration of the phase in seconds (for the time readout). */
  seconds?: number;
  ease?: Ease;
}

export interface PhaseAt<N extends string> {
  name: N;
  index: number;
  /** Local linear progress within the phase, 0..1. */
  u: number;
  /** Eased local progress. */
  e: number;
}

export interface Timeline<N extends string> {
  readonly phases: readonly (PhaseDef<N> & { start: number; end: number })[];
  /** Phase containing `progress` (p = 1 → last non-empty phase with u = 1). */
  at(progress: number): PhaseAt<N>;
  /** Local progress of a named phase: 0 before it starts, 1 after it ends. */
  u(progress: number, name: N): number;
  /** Eased local progress of a named phase. */
  e(progress: number, name: N): number;
  /** Real time in seconds (piecewise linear), when every phase has `seconds`. */
  time(progress: number): number;
  /** Total real duration, or undefined when any phase lacks `seconds`. */
  readonly seconds: number | undefined;
  start(name: N): number;
  end(name: N): number;
}

export function timeline<N extends string>(defs: readonly PhaseDef<N>[]): Timeline<N> {
  const total = defs.reduce((s, d) => s + Math.max(0, d.share), 0) || 1;
  let acc = 0;
  const phases = defs.map((d) => {
    const start = acc / total;
    acc += Math.max(0, d.share);
    return { ...d, start, end: acc / total };
  });
  const byName = new Map<N, (typeof phases)[number]>();
  for (const ph of phases) byName.set(ph.name, ph);
  const nonEmpty = phases.filter((ph) => ph.end > ph.start);
  const hasSeconds = defs.every((d) => d.seconds !== undefined && Number.isFinite(d.seconds));
  const seconds = hasSeconds ? defs.reduce((s, d) => s + (d.share > 0 ? (d.seconds as number) : 0), 0) : undefined;

  const localU = (p: number, ph: { start: number; end: number }) =>
    ph.end > ph.start ? clamp((p - ph.start) / (ph.end - ph.start), 0, 1) : p >= ph.end ? 1 : 0;
  const ease = (ph: PhaseDef<N>, u: number) => (ph.ease ?? EASE.linear)(u);

  return {
    phases,
    seconds,
    at(progress) {
      const p = clamp(progress, 0, 1);
      if (nonEmpty.length === 0) return { name: phases[0]?.name as N, index: 0, u: 1, e: 1 };
      let ph = nonEmpty[nonEmpty.length - 1];
      for (const cand of nonEmpty) {
        if (p < cand.end) {
          ph = cand;
          break;
        }
      }
      const u = localU(p, ph);
      return { name: ph.name, index: phases.indexOf(ph), u, e: ease(ph, u) };
    },
    u(progress, name) {
      const ph = byName.get(name);
      return ph ? localU(clamp(progress, 0, 1), ph) : 0;
    },
    e(progress, name) {
      const ph = byName.get(name);
      return ph ? ease(ph, localU(clamp(progress, 0, 1), ph)) : 0;
    },
    time(progress) {
      const p = clamp(progress, 0, 1);
      if (seconds === undefined) return p;
      let t = 0;
      for (const ph of phases) {
        if (ph.share <= 0) continue;
        t += (ph.seconds as number) * localU(p, ph);
      }
      return t;
    },
    start: (name) => byName.get(name)?.start ?? 0,
    end: (name) => byName.get(name)?.end ?? 0,
  };
}

/** n equal repeated cycles (hammer blows, AM layers). p = 1 → { i: n-1, u: 1 }. */
export function cycles(progress: number, n: number): { i: number; u: number } {
  const N = Math.max(1, Math.floor(n));
  const x = clamp(progress, 0, 1) * N;
  const i = Math.min(N - 1, Math.floor(x));
  return { i, u: clamp(x - i, 0, 1) };
}

// ───────────────────── conserved material flow (1-D) ─────────────────────

/** Drawn section measure for a slice: proportional to its area. */
export const section = {
  /** Plane strain (flat rolling, plane extrusion): thickness. */
  plane: (h: number) => h,
  /** Round bar / wire: r². */
  round: (r: number) => r * r,
  /** Tube: ro² − ri². */
  tube: (ro: number, ri: number) => ro * ro - ri * ri,
};

/**
 * Steady flow through a deformation zone, in the tool frame. `pts` are the zone profile
 * (x increasing in the flow direction) with the section measure `a` at each x; upstream of
 * the first point and downstream of the last one the section is constant.
 */
export interface FlowProfile {
  pts: { x: number; a: number }[];
}

export interface FlowMap {
  /** a_first / a_last (elongation ratio of the drawn zone). */
  R: number;
  x0: number;
  x1: number;
  /** Volume coordinate (upstream-equivalent length) of the material now at x; q(x0) = 0. */
  q(x: number): number;
  /** Inverse of q. */
  x(q: number): number;
}

export function flowMap(profile: FlowProfile, samplesPerSeg = 24): FlowMap {
  const pts = profile.pts;
  if (pts.length < 2) throw new Error('flowMap needs at least two profile points');
  const a0 = pts[0].a;
  const aN = pts[pts.length - 1].a;
  const x0 = pts[0].x;
  const x1 = pts[pts.length - 1].x;
  // cumulative table q(x) = ∫ a/a0 dx (trapezoid on a fine sub-sampling)
  const xs: number[] = [x0];
  const qs: number[] = [0];
  for (let s = 0; s < pts.length - 1; s++) {
    const A = pts[s];
    const B = pts[s + 1];
    for (let k = 1; k <= samplesPerSeg; k++) {
      const t0 = (k - 1) / samplesPerSeg;
      const t1 = k / samplesPerSeg;
      const xa = A.x + (B.x - A.x) * t0;
      const xb = A.x + (B.x - A.x) * t1;
      const aa = A.a + (B.a - A.a) * t0;
      const ab = A.a + (B.a - A.a) * t1;
      xs.push(xb);
      qs.push(qs[qs.length - 1] + (0.5 * (aa + ab) * (xb - xa)) / a0);
    }
  }
  const qEnd = qs[qs.length - 1];
  const interp = (arr: number[], brr: number[], v: number) => {
    let lo = 0;
    let hi = arr.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= v) lo = mid;
      else hi = mid;
    }
    const span = arr[hi] - arr[lo];
    const t = span > 0 ? (v - arr[lo]) / span : 0;
    return brr[lo] + (brr[hi] - brr[lo]) * t;
  };
  return {
    R: a0 / aN,
    x0,
    x1,
    q(x) {
      if (x <= x0) return x - x0;
      if (x >= x1) return qEnd + ((x - x1) * aN) / a0;
      return interp(xs, qs, x);
    },
    x(q) {
      if (q <= 0) return x0 + q;
      if (q >= qEnd) return x1 + ((q - qEnd) * a0) / aN;
      return interp(qs, xs, q);
    },
  };
}

/**
 * x positions of material marker lines after the upstream material has moved `travel` px.
 * Markers are attached to the material (spacing pitch0 upstream, pitch0·R downstream), so the
 * same number of lines enters and leaves the zone in any time interval.
 */
export function markerXs(map: FlowMap, travel: number, pitch0: number, xMin: number, xMax: number): number[] {
  if (!(pitch0 > 0)) return [];
  const qMin = map.q(xMin);
  const qMax = map.q(xMax);
  const kMin = Math.ceil((qMin - travel) / pitch0);
  const kMax = Math.floor((qMax - travel) / pitch0);
  const out: number[] = [];
  for (let k = kMin; k <= kMax && out.length < 400; k++) out.push(map.x(k * pitch0 + travel));
  return out;
}

// ───────────────────────────── rotation ─────────────────────────────

/**
 * SVG rotate() angle (degrees) of a body of radius r whose surface has moved s px without slip.
 * SVG is y-down, so a positive angle is clockwise on screen. `contact` is the contact point
 * relative to the body centre and `dir` the direction the surface moves at that point.
 * Example: top roll (contact below its centre, (0,+r)) dragging a strip in +x → negative (CCW).
 */
export function spinDeg(s: number, r: number, contact: { x: number; y: number }, dir: { x: number; y: number }): number {
  if (!(r > 0)) return 0;
  // In SVG coords a positive rotation moves point c with velocity ∝ (−c.y, c.x).
  const sgn = Math.sign(-contact.y * dir.x + contact.x * dir.y) || 1;
  return ((sgn * s) / r) * (180 / Math.PI);
}

// ───────────────────────────── scale ─────────────────────────────

export interface Scale {
  /** px per mm. */
  k: number;
  /** True when min/max clamped k (some budget is then not exactly respected). */
  limited: boolean;
  px(mm: number): number;
}

/**
 * One uniform px/mm scale for the whole scene: the largest k such that every [mm, px]
 * budget fits (mm·k ≤ px). Use the extents of both the start and the end state.
 */
export function fitScale(budgets: readonly (readonly [number, number])[], opts: { min?: number; max?: number } = {}): Scale {
  let k = Infinity;
  for (const [mm, px] of budgets) if (mm > 0 && px > 0) k = Math.min(k, px / mm);
  if (!Number.isFinite(k)) k = 1;
  let limited = false;
  if (opts.max !== undefined && k > opts.max) {
    k = opts.max;
  }
  if (opts.min !== undefined && k < opts.min) {
    k = opts.min;
    limited = true;
  }
  return { k, limited, px: (mm) => mm * k };
}

// ───────────────────────────── barrelling ─────────────────────────────

/**
 * Volume-conserving barrel for a parabolic side profile r(s) = rEnd + 4·b·s(1−s), s = z/h
 * (max bulge b at mid-height, drawn as a quadratic Bézier with control rEnd + 2b).
 * axisym: mean r² = rHom²   →  rEnd = −2b/3 + √(rHom² − 4b²/45)
 * plane:  mean r  = aHom    →  rEnd = aHom − 2b/3
 */
export function barrelProfile(rHom: number, bulge: number, kind: 'axisym' | 'plane'): { rEnd: number; rMid: number; ctrl: number } {
  const b = Math.max(0, bulge);
  let rEnd: number;
  if (kind === 'plane') rEnd = rHom - (2 * b) / 3;
  else rEnd = (-2 * b) / 3 + Math.sqrt(Math.max(0, rHom * rHom - (4 * b * b) / 45));
  return { rEnd, rMid: rEnd + b, ctrl: rEnd + 2 * b };
}
