/**
 * Filling of a die cavity by the fast shot. The metal leaves the narrow gate as a jet that runs along the cover die to the
 * far end, piles up there and fills the cavity back towards the gate; the edges come first, the last air is beside the
 * gate (Frommer's picture of cavity filling). The shape is modelled, the volume is exact at any time. All lengths in drawn
 * px: s = distance from the gate end, z = depth from the section plane.
 */
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { P } from '../../core/tech';
import type { Plan } from '../../core/kit3d';
import type { DieSet } from './layout';
import { DEEP, halfDepth, ramp, type CastCtx } from './parts';

export interface ShotGeometry {
  /** Length of the cavity from the gate end, thickness across the parting plane (diameter for a ball). */
  length: number;
  thick: number;
  /** Ball: the thickness is the chord. */
  round: boolean;
  /** Outline of the cavity in the parting plane, radius of a core in its middle, half width of the gate. */
  plan: Plan;
  hole: number;
  gate: number;
}

export interface Shot {
  /** Thickness of the metal, measured from the cover die (ball: symmetric about the parting plane). */
  at: (s: number, z: number) => number;
  /** Drops ahead of the metal: s, z, distance from the cover die, radius. */
  drops: { s: number; z: number; x: number; r: number }[];
}

const rnd = (i: number, k: number): number => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Cavity thickness at a point, 0 outside. */
export function cavityThick(g: ShotGeometry, s: number, z: number): number {
  const R = g.length / 2;
  if (g.round) return 2 * Math.sqrt(Math.max(0, R * R - (s - R) ** 2 - z * z));
  if ('R' in g.plan) return Math.hypot(s - R, z) <= R + 1e-6 ? g.thick : 0;
  return s >= -1e-6 && s <= g.length + 1e-6 && Math.abs(z) <= g.plan.hz + 1e-6 ? g.thick : 0;
}

const NS = 56;
const NZ = 20;
let last: { key: string; shot: Shot } | undefined;

/** Metal in the cavity when the fraction u of its volume has passed the gate. */
export function shotMetal(g: ShotGeometry, u: number): Shot {
  const key = JSON.stringify([g, u]);
  if (last?.key === key) return last.shot;
  const H = g.length;
  const width = 'R' in g.plan ? g.plan.R : g.plan.hz;
  const gate = Math.min(g.gate, width);
  const tj = g.round ? 0.15 * g.thick : clamp(0.36 * g.thick, Math.min(3, 0.6 * g.thick), 0.6 * g.thick); // thickness of the jet
  const nose = Math.max(1.6 * tj, 0.05 * H);
  const heap = Math.min(0.3 * H, Math.max(0.9 * g.thick, 0.1 * H)); // length of the rounded front that comes back
  const half = (s: number) => ('R' in g.plan ? Math.sqrt(Math.max(1, width * width - (s - H / 2) ** 2)) : width);
  /** Thickness for the position q of the front: 0..1 the jet runs out, 1..2 the cavity fills back. */
  const thick = (q: number, s: number, z: number): number => {
    const c = cavityThick(g, s, z);
    if (c <= 0) return 0;
    const a = Math.abs(z);
    // the jet widens on its way and swings a little
    const w = Math.min(half(s), gate + 0.3 * s);
    const far = Math.min(1, q) * (H + nose);
    const side = 1 - (a / Math.max(1e-6, w)) ** 2;
    const lead = far - 0.22 * H * (a / Math.max(1e-6, gate + 0.3 * H)) ** 2 - s;
    let t = side > 0 && lead > 0 ? tj * (1 + 0.16 * Math.sin(s * 0.16 - q * 19) + 0.1 * Math.sin(s * 0.37 + q * 31)) * Math.sqrt(Math.min(1, lead / nose) * (2 - Math.min(1, lead / nose))) * Math.min(1, 2.2 * Math.sqrt(side)) : 0;
    if (q > 1) {
      const b = (q - 1) * (H + 2 * heap);
      // earlier along the walls, later round the jet; small waves on the front
      const e = a / Math.max(1e-6, half(s));
      const front = b * (0.86 + 0.24 * e * e) + 0.02 * H * Math.sin(z * 0.21 + q * 23) * Math.min(1, b / heap) - (H - s);
      const v = clamp(front / heap, 0, 1);
      // the metal climbs over from the jet to the ejector die
      if (v > 0) t = Math.max(t, lerp(Math.min(t, c), c, Math.sqrt(v * (2 - v))));
    }
    return Math.min(t, c);
  };
  const pts: { s: number; z: number; c: number }[] = [];
  let full = 0;
  for (let i = 0; i < NS; i++) for (let j = 0; j < NZ; j++) {
    const [s, z] = [((i + 0.5) / NS) * H, ((j + 0.5) / NZ) * width];
    if (g.hole > 0 && Math.hypot(s - H / 2, z) < g.hole) continue;
    const c = cavityThick(g, s, z);
    if (c > 0) { pts.push({ s, z, c }); full += c; }
  }
  let [lo, hi] = [0, 2];
  if (u >= 1) lo = 2;
  else for (let k = 0; k < 26; k++) {
    const m = (lo + hi) / 2;
    let v = 0;
    for (const p of pts) v += thick(m, p.s, p.z);
    if (v < u * full) lo = m; else hi = m;
  }
  const q = lo;
  const drops: Shot['drops'] = [];
  if (u > 0 && u < 0.93) for (let i = 0; i < 18; i++) {
    // spray torn off the jet: ahead of its tip, later in the air space beside it
    const n = Math.floor(q * 9 + rnd(i, 1)) + i * 17;
    const age = (q * 9 + rnd(i, 1)) % 1;
    const top = q < 1 ? q * H + (0.02 + 0.1 * age) * H * rnd(n, 2) : H - (q - 1) * (H + 2 * heap) - (0.05 + 0.4 * rnd(n, 2)) * H * age;
    const z = (rnd(n, 3) - 0.5) * 2 * Math.min(half(clamp(top, 0, H)), gate + 0.3 * Math.max(0, top));
    const r = clamp(0.012 * H, 0.7, 1.7) * (0.5 + 0.8 * rnd(n, 4)) * (1 - 0.6 * age);
    const c = top > 0 && top < H ? cavityThick(g, top, z) : 0;
    const t = c > 0 ? thick(q, top, z) : 0;
    const x = t + r + (c - t - 2 * r) * rnd(n, 5) * (0.3 + 0.7 * age);
    if (c - t > 2.4 * r && !(g.hole > 0 && Math.hypot(top - H / 2, z) < g.hole + r)) drops.push({ s: top, z, x, r });
  }
  const shot: Shot = { at: (s, z) => thick(q, s, z), drops };
  last = { key, shot };
  return shot;
}

/** Outlines of the metal in the section plane; yB = gate end of the cavity (px, y down), xp = parting plane. */
export function shotOutlines(g: ShotGeometry, m: Shot, xp: number, yB: number): Pt[][] {
  const n = 96;
  const out: Pt[][] = [];
  let run: { s: number; t: number }[] = [];
  const close = () => {
    if (run.length > 1) out.push(g.round
      ? [...run.map((q) => P(xp - q.t / 2, yB - q.s)), ...run.map((q) => P(xp + q.t / 2, yB - q.s)).reverse()]
      : [...run.map((q) => P(xp - q.t, yB - q.s)), P(xp, yB - run[run.length - 1].s), P(xp, yB - run[0].s)]);
    run = [];
  };
  for (let i = 0; i <= n; i++) {
    const s = (g.length * i) / n;
    const t = m.at(clamp(s, 1e-3 * g.length, (1 - 1e-3) * g.length), 0);
    if (t > 0.15) run.push({ s, t }); else close();
  }
  close();
  return out;
}

/** Metal in a die set during the shot: how far runner and overflow are filled (0..1) and the metal in the cavity. */
export function dieShot(c: CastCtx, d: DieSet, scale: number): { run: number; over: number; geo: ShotGeometry; metal?: Shot } {
  const disc = c.p.shape === 'cylinder' || c.p.shape === 'sphere';
  const hz = disc ? d.al / 2 : Math.min(DEEP, halfDepth(c.p, d.al, scale));
  const geo: ShotGeometry = { length: d.al, thick: d.round ? d.al : d.ac, round: d.round, plan: disc ? { R: d.al / 2 } : { hx: d.al / 2, hz }, hole: d.hole > 0 ? Math.min(d.hole / 2, 0.96 * hz) : 0, gate: Math.min(7, hz) };
  const u = ramp(d.fill, 0.06, 0.97);
  return { run: ramp(d.fill, 0, 0.06), over: ramp(d.fill, 0.8, 1), geo, metal: u > 0 ? shotMetal(geo, u) : undefined };
}
