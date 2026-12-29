/** Places and motion of the finishing gallery (px of the drawings, progress p = 0..1), read by the 2D and the 3D view. */
import { arcPts, type Pt } from '../../core/geometry2d';
import { clamp } from '../../core/numeric';
import { DEG, P, TAU, mod } from '../../core/tech';

export const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
/** Repeatable ground-surface profile, −1..1. */
export const rough = (x: number, s = 0) => 0.5 * Math.sin(x * 0.31 + s) + 0.32 * Math.sin(x * 0.77 + 1.3 + s * 2) + 0.18 * Math.sin(x * 1.63 + 0.4 + s);

export function dressingFrame(p: number) {
  const c = P(176, 166);
  const R = 98;
  const deg = p * 4200;
  const passes = 3;
  const q = Math.min(passes - 1e-6, p * passes);
  const k = Math.floor(q);
  const u = q - k;
  const dir = k % 2 === 0 ? 1 : -1;
  const x0 = 372;
  const w = 130;
  const yF = 206; // dressed level after pass 0
  const inf = 5;
  const xD = dir > 0 ? x0 - 12 + (w + 24) * u : x0 + w + 12 - (w + 24) * u;
  // wheel face: worn, crowned and wavy profile cut down pass by pass
  const worn = (x: number) => yF + 11 - 9 * ((x - x0 - w / 2) / (w / 2)) ** 2 + 2.2 * rough(x, 1);
  const cutAt = (i: number) => yF + 8 - (i + 1) * inf;
  const face = (x: number) => {
    const passed = dir > 0 ? x < xD : x > xD;
    const lvl = Math.min(k > 0 ? cutAt(k - 1) : 1e9, passed ? cutAt(k) : 1e9);
    return Math.min(worn(x), lvl);
  };
  return { c, R, deg, k, u, dir, x0, w, yF, xD, face, depth: cutAt(k), tip: P(xD, cutAt(k)) };
}

export function threadGrindingFrame(p: number) {
  const cy = 226;
  const R = 46;
  const pitch = 22;
  const h = 13;
  const x0 = 150;
  const turns = 14 * p;
  const xW = x0 + pitch * (1 + turns); // wheel centre advances one pitch per revolution
  const x1 = 560;
  return { cy, R, pitch, h, x0, turns, xW, x1, Rw: 120, tip: cy - R + h };
}

export function coatedFrame(p: number) {
  const v = p * 2600;
  const a = P(120, 120);
  const b = P(400, 120);
  const R = 40;
  const yB = a.y + R;
  const wear = 10 * p;
  const yW = yB + 5; // belt surface
  const loop = [P(a.x, a.y - R), P(b.x, b.y - R), ...arcPts(b.x, b.y, R, -Math.PI / 2, Math.PI / 2, 16), P(a.x, a.y + R), ...arcPts(a.x, a.y, R, Math.PI / 2, (3 * Math.PI) / 2, 16)];
  const L = 2 * (b.x - a.x) + TAU * R;
  const pos = (s: number): { q: Pt; n: Pt } => {
    let d = mod(s, L);
    const w = b.x - a.x;
    if (d < w) return { q: P(b.x - d, yB), n: P(0, 1) };
    d -= w;
    if (d < Math.PI * R) {
      const t = Math.PI / 2 + d / R;
      return { q: P(a.x + R * Math.cos(t), a.y + R * Math.sin(t)), n: P(Math.cos(t), Math.sin(t)) };
    }
    d -= Math.PI * R;
    if (d < w) return { q: P(a.x + d, a.y - R), n: P(0, -1) };
    d -= w;
    const t = -Math.PI / 2 + d / R;
    return { q: P(b.x + R * Math.cos(t), b.y + R * Math.sin(t)), n: P(Math.cos(t), Math.sin(t)) };
  };
  return { v, a, b, R, yB, wear, yW, loop, L, pos };
}

export function honingFrame(p: number) {
  const cx = 250;
  const R0 = 70;
  const R = R0 + 5 * p; // bore grows as the stones expand
  const yT = 46;
  const yB = 276;
  const LS = 74; // stone length
  const strokes = 7;
  const turnsPer = 1.15;
  const travel = yB - yT - LS + 36; // over-run of about a third of the stone length
  const yAt = (q: number) => yT - 18 + LS / 2 + travel * (0.5 - 0.5 * Math.cos(Math.PI * q));
  const q = p * strokes;
  const th = q * turnsPer * TAU;
  const y = yAt(q);
  const alpha = Math.atan(travel / (TAU * R0 * turnsPer)) / DEG;
  return { cx, R0, R, yT, yB, LS, turnsPer, travel, yAt, q, th, y, alpha };
}

export function superfinishingFrame(p: number) {
  const cy = 190;
  const R = 52;
  const turns = p * 5;
  const oscN = 10; // oscillations per work turn (drawn)
  const amp = 13;
  const x0 = 70;
  const x1 = 440;
  const feed = p * 170;
  const xs = 190 + feed + amp * Math.sin(turns * oscN * TAU * 0.5);
  const wS = 62;
  const flat = clamp(p * 1.25, 0, 1);
  return { cy, R, turns, oscN, amp, x0, x1, feed, xs, wS, flat };
}

export function lappingFrame(p: number) {
  const turns = p * 3;
  const c = P(172, 168);
  const R = 132;
  const th = turns * TAU;
  const rr = 36;
  const ringR = 82;
  return { c, R, th, rr, ringR };
}

export function cmpFrame(p: number) {
  const c = P(168, 172);
  const R = 126;
  const th = p * 4 * TAU;
  const e = 66; // centre distance
  const w = P(c.x + e, c.y - 4);
  const rw = 46;
  return { c, R, th, e, w, rw };
}

export function magneticFrame(p: number) {
  const cx = 250;
  const yM = 248; // magnet top
  const rb = 24;
  const xb = 92; // ball orbit radius
  const yB = 150;
  const load = ramp(p, 0, 0.14);
  const yF = yB + rb; // float top
  const spin = p * 26;
  const orbit = p * 12;
  return { cx, yM, rb, xb, yB, load, yF, spin, orbit, lift: (1 - load) * 30 };
}

export function electroFrame(p: number) {
  const x0 = 70;
  const x1 = 470;
  const yC = 84;
  const y0 = 196;
  const rec = 26 * p; // mean recession (Faraday: ∝ charge)
  const amp = 22 * Math.exp(-3.4 * p);
  const prof = (x: number) => y0 + rec + amp * rough(x * 0.9, 3) + amp * 0.35 * Math.sin(x * 0.5);
  return { x0, x1, yC, y0, rec, amp, prof };
}

/** Copper over oxide with trenches: `top(x)` = height of the copper over the oxide (px). */
export function cmpTopography(p: number) {
  const over = 46 * (1 - p); // remaining overburden above the trenches
  const step = 24 * Math.exp(-3.2 * p);
  const trench = [34, 112, 176, 240, 318];
  const tw = [44, 30, 30, 30, 34];
  const top = (x: number) => {
    let d = 0;
    trench.forEach((t, k) => {
      const uu = clamp(1 - Math.abs(x - t - tw[k] / 2) / (tw[k] / 2 + 8), 0, 1);
      d = Math.max(d, Math.min(1, uu * 2.2));
    });
    return over + (step - step * d);
  };
  return { over, step, trench, tw, top };
}
