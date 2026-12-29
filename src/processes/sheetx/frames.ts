/**
 * Geometry of the sheet-forming gallery (Kalpakjian Ch. 7). Pure functions of progress (0…1) that
 * conserve sheet length / area / volume where the process does; frame.test.ts checks them and scene.ts draws them.
 */
import { arcPts, polylineLength, type Pt } from '../../core/geometry2d';
import { EASE, timeline } from '../../core/kinematics';
import { DEG, clamp, lerp } from '../../core/numeric';
import { shift } from '../../core/shapes';

export const cx = 360;

const P = (x: number, y: number): Pt => ({ x, y });
/** Deterministic pseudo-random 0…1. */
export const hash = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Repeated cycles: index, local progress. */
export function cyc(p: number, n: number) {
  const x = clamp(p, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(x));
  return { i, u: clamp(x - i, 0, 1) };
}

// ───────────────────────────── progressive die (perforate, notch, lance, part) ─────────────────────────────

export const PROG = { pitch: 110, x1: 150, strokes: 6, yTop: 70, wS: 80 };

export function progressiveFrame(p: number) {
  const { pitch, x1, strokes } = PROG;
  const { i, u } = cyc(p, strokes);
  const pu = clamp(u / 0.5, 0, 1);
  const fu = clamp((u - 0.5) / 0.5, 0, 1);
  const punched = i + (pu >= 0.5 ? 1 : 0);
  const advance = (i + EASE.inOut(fu)) * pitch;
  return { punched, advance, down: Math.sin(Math.PI * pu), partX: (j: number) => x1 + advance - j * pitch, done: (j: number, s: number) => j + s <= punched - 1 };
}

// ───────────────────────────── fine blanking ─────────────────────────────

export const fineTl = timeline([
  { name: 'clamp', share: 0.15, ease: EASE.inOut },
  { name: 'support', share: 0.1, ease: EASE.inOut },
  { name: 'blank', share: 0.45 },
  { name: 'eject', share: 0.3, ease: EASE.inOut },
] as const);

// ───────────────────────────── slitting ─────────────────────────────

export const SLIT = { yTop: 30, w: 112, xK: 330, r: 28, travelMax: 420 };

// ───────────────────────────── four-slide bending ─────────────────────────────

export const fourTl = timeline([
  { name: 'feed', share: 0.12, ease: EASE.inOut },
  { name: 'front', share: 0.33 },
  { name: 'left', share: 0.18 },
  { name: 'right', share: 0.18 },
  { name: 'retract', share: 0.19, ease: EASE.inOut },
] as const);

/** `park`: the side slides wait outside the arc on which the legs swing up. */
export const FOUR = { half: 45, yB: 62, yF: 152, tp: 8, endLen: 40, park: 102 };

/** Wiping: a corner passing a pivot at distance `gap` bends the piece by atan(travel / gap). */
const wipe = (travel: number, gap: number) => (travel <= 0 ? 0 : Math.atan2(travel, gap));

export function fourSlideFrame(p: number) {
  const { half, yB, yF, tp, endLen, park } = FOUR;
  const at = fourTl.at(p);
  const yf = yF + tp / 2;
  const yb = yB - tp / 2;
  const legLen = yf - yb;
  // front slide: notch corners start just below the strip, travel up to the back line
  // bends are plastic: the angles follow the furthest slide position, not the retracting slides
  const yFront = lerp(yf + tp / 2 + 2, yb + 6, fourTl.u(p, 'front'));
  const notchDepth = yf + tp / 2 - (yb + 6);
  const ySlide = lerp(yFront, yf + tp / 2 + 2, fourTl.e(p, 'retract')); // back to where it started
  const th1 = Math.min(Math.PI / 2, wipe(yf - (yFront - tp / 2), tp * 0.6));
  const xLf = lerp(cx - half - tp - park, cx - half + endLen - 4, fourTl.u(p, 'left'));
  const xRf = lerp(cx + half + tp + park, cx + half - endLen + 4, fourTl.u(p, 'right'));
  const back = (tp + park + endLen - 4) * fourTl.e(p, 'retract');
  const xL = xLf - back;
  const xR = xRf + back;
  const th2L = Math.min(Math.PI / 2, wipe(xLf - (cx - half - tp / 2), tp * 0.6));
  const th2R = Math.min(Math.PI / 2, wipe(cx + half + tp / 2 - xRf, tp * 0.6));
  const halfPath = (s: number, th2: number): Pt[] => {
    const piv = P(cx + s * (half + tp / 2), yf);
    const d1 = P(s * Math.cos(th1), -Math.sin(th1));
    const q = P(piv.x + d1.x * legLen, piv.y + d1.y * legLen);
    const r = -s * th2; // the end piece folds inward over the back
    const d2 = P(d1.x * Math.cos(r) - d1.y * Math.sin(r), d1.x * Math.sin(r) + d1.y * Math.cos(r));
    return [P(cx, yf), piv, q, P(q.x + d2.x * endLen, q.y + d2.y * endLen)];
  };
  const feed = (1 - fourTl.e(p, 'feed')) * 320;
  const left = halfPath(-1, th2L);
  const right = halfPath(1, th2R);
  const strip = shift([...left.reverse(), ...right.slice(1)], feed, 0);
  return { at, strip, ySlide, notchFloor: ySlide + notchDepth, xL, xR, th1, th2L, th2R, length: polylineLength(strip) };
}

// ───────────────────────────── stretch & shrink flanging ─────────────────────────────

export const FLANGE = { R1: 100, R2: 135, h: 42 };

/** Edge strain of a flange of height h raised by φ on a bend line of radius R (convex: shrink, concave: stretch). */
export const flangeEdgeStrain = (R: number, h: number, phi: number, convex: boolean) =>
  convex ? (R + h * Math.cos(phi)) / (R + h) - 1 : (R - h * Math.cos(phi)) / (R - h) - 1;

// ───────────────────────────── roll forming ─────────────────────────────

export const ROLLF = { stands: [130, 240, 350, 460, 570], r: 30, yWeb: 96, tp: 6, hF: 34 };

// ───────────────────────────── rotary-draw tube bending ─────────────────────────────

export const TUBE = { C: P(240, 150), Rc: 78, d: 26, Lc: 55, Ls: 400, beta: 100 * DEG };

export function tubeBendFrame(p: number) {
  const { C, Rc, Lc, Ls, beta } = TUBE;
  const b = beta * EASE.inOut(clamp((p - 0.05) / 0.9, 0, 1));
  const top = -Math.PI / 2;
  const T0 = P(C.x, C.y - Rc);
  const arc = arcPts(C.x, C.y, Rc, top - b, top, Math.max(2, Math.ceil(b / (4 * DEG))));
  const clampEnd = arc[0];
  const th = top - b;
  const dir = P(Math.sin(th), -Math.cos(th)); // tangent pointing away from the bend (decreasing angle)
  const clampStart = P(clampEnd.x + dir.x * Lc, clampEnd.y + dir.y * Lc);
  const centre = [clampStart, ...arc, P(T0.x + (Ls - Rc * b), T0.y)];
  return { b, centre, length: polylineLength(centre) };
}

// ───────────────────────────── dimpling (hole flanging) ─────────────────────────────

export const DIMPLE = { y0: 112, Rd: 72, r0: 46, t: 8 };

/**
 * Flange angle for a hemispherical punch nose (centre N, radius ρ = R_p + t/2 to the sheet centreline):
 * the straight flange from the die-edge hinge H stays tangent to the nose; before the tangent point reaches
 * the flange, the flange tip rides on the nose instead.
 */
export function dimpleAngle(N: Pt) {
  const { y0, Rd, r0, t } = DIMPLE;
  const H = P(cx - Rd, y0);
  const Lf = Rd - r0;
  const rho = Rd - 1;
  const dx = N.x - H.x;
  const dy = N.y - H.y;
  const R = Math.hypot(dx, dy);
  const thTan = clamp(Math.atan2(dy, dx) + Math.asin(clamp(rho / R, -1, 1)), 0, Math.PI / 2);
  const sT = dx * Math.cos(thTan) + dy * Math.sin(thTan);
  if (sT <= Lf) return thTan;
  // tip contact: |H + Lf·d(θ) − N| = ρ, smallest θ
  const g = (th: number) => Math.hypot(H.x + Lf * Math.cos(th) - N.x, H.y + Lf * Math.sin(th) - N.y) - rho;
  if (g(0) >= 0) return 0;
  let lo = 0;
  let hi = Math.PI / 2;
  for (let k = 0; k < 60; k++) {
    const mid = 0.5 * (lo + hi);
    if (g(mid) < 0) lo = mid;
    else hi = mid;
  }
  void t;
  return hi;
}

const DIMPLE_STROKE = (() => {
  const { y0, Rd, r0 } = DIMPLE;
  const rho = Rd - 1;
  const yStart = y0 - Math.sqrt(rho * rho - r0 * r0) - 26;
  const yEnd = y0 + 46;
  // the flange is bent plastically: it keeps the largest angle reached so far (running maximum)
  const n = 1200;
  const thMax: number[] = [];
  let m = 0;
  for (let k = 0; k <= n; k++) {
    m = Math.max(m, dimpleAngle(P(cx, lerp(yStart, yEnd, k / n))));
    thMax.push(m);
  }
  return { yStart, yEnd, n, thMax };
})();

export function dimpleFrame(p: number) {
  const { yStart, yEnd, n, thMax } = DIMPLE_STROKE;
  const e = EASE.inOut(clamp(p, 0, 1));
  const yN = lerp(yStart, yEnd, e);
  const x = e * n;
  const k = Math.min(n - 1, Math.floor(x));
  return { N: P(cx, yN), th: lerp(thMax[k], thMax[k + 1], x - k) };
}

// ───────────────────────────── flaring ─────────────────────────────

export const FLARE = { Rt: 46, t: 8, yTop: 64, alpha: 40 * DEG, travel: 30 };

export function flareFrame(p: number) {
  const { Rt, t, yTop, alpha, travel } = FLARE;
  // the cone surface touches the tube's inner surface: the flare centreline is the surface offset by t/2
  const s0 = (Rt - (t / 2) * Math.cos(alpha)) / Math.sin(alpha);
  const ya0 = yTop + s0 * Math.cos(alpha) - (t / 2) * Math.sin(alpha);
  const ya = ya0 + travel * EASE.inOut(clamp(p, 0, 1));
  const yh = ya - s0 * Math.cos(alpha) + (t / 2) * Math.sin(alpha);
  const Lfl = Math.max(0, yh - yTop);
  return { ya, yh, Lfl, tip: P(cx + Rt + Lfl * Math.sin(alpha), yh - Lfl * Math.cos(alpha)) };
}

// ───────────────────────────── hemming ─────────────────────────────

export const hemTl = timeline([
  { name: 'approach', share: 0.07, ease: EASE.inOut },
  { name: 'pre-hem', share: 0.31, ease: EASE.inOut },
  { name: 'change', share: 0.13 },
  { name: 'hem', share: 0.35, ease: EASE.inOut },
  { name: 'release', share: 0.14, ease: EASE.inOut },
] as const);

export const HEM = { y0: 160, xb: 520, t: 8, ti: 8, Lf0: 74 };

export function hemFrame(p: number) {
  const { y0, xb, t, ti, Lf0 } = HEM;
  const psi = Math.PI / 2 + (Math.PI / 4) * hemTl.e(p, 'pre-hem') + (Math.PI / 4) * hemTl.e(p, 'hem');
  const rho = (t + ti) / 2 + 0.5;
  const c = P(xb, y0 - rho);
  const arc = arcPts(c.x, c.y, rho, Math.PI / 2, Math.PI / 2 - psi, 16);
  const end = arc[arc.length - 1];
  const a = Math.PI / 2 - psi;
  const dir = P(Math.sin(a), -Math.cos(a));
  const Lf = Lf0 - rho * (psi - Math.PI / 2);
  const outer = [P(100, y0), ...arc, P(end.x + dir.x * Lf, end.y + dir.y * Lf)];
  return { psi, outer, dir, tip: outer[outer.length - 1], length: polylineLength(outer) };
}

/**
 * The two hemming tools. The pre-hem steel has a 45° face, comes from outside and pushes the flange inwards; it is away
 * before the flat hem punch comes down. `pre` is how far the steel stands back from its end position (along 45°),
 * `yPunch` the face of the punch. Both touch the flange while they work.
 */
export function hemTools(p: number) {
  const { t } = HEM;
  const skin = (q: number) => {
    const { outer, dir } = hemFrame(q);
    return outer.slice(1).map((c, i) => {
      // outside normal: turns from straight down (start of the bend) to the flange normal
      const a = Math.PI / 2 - ((hemFrame(q).psi * i) / Math.max(1, outer.length - 3)) * 1;
      const n = i >= outer.length - 3 ? P(-dir.y, dir.x) : P(Math.cos(a), Math.sin(a));
      return P(c.x + (n.x * t) / 2, c.y + (n.y * t) / 2);
    });
  };
  const s = Math.SQRT1_2;
  const reach = (q: number) => Math.min(...skin(q).map((c) => (c.y - c.x) * s));
  const top = (q: number) => Math.min(...skin(q).map((c) => c.y));
  const end = reach(hemTl.end('pre-hem'));
  const contact = end - reach(Math.min(p, hemTl.end('pre-hem')));
  const park = 130;
  const back = EASE.inOut(clamp(hemTl.u(p, 'change') / 0.6, 0, 1));
  const at = hemTl.at(p).name;
  const pre = at === 'approach' ? lerp(park, contact, hemTl.e(p, 'approach')) : at === 'pre-hem' ? contact : park * back;
  const yWait = -12;
  const yPunch = at === 'approach' || at === 'pre-hem' ? yWait : at === 'change' ? lerp(yWait, top(p), EASE.inOut(clamp((hemTl.u(p, 'change') - 0.35) / 0.65, 0, 1))) : top(p) - 60 * hemTl.e(p, 'release');
  return { pre, yPunch };
}

// ───────────────────────────── segmented die ─────────────────────────────

export const SEG = { c: P(360, 120), R0: 72, tr: 12, rIn: 30, n: 8 };

export function segFrame(p: number) {
  const { R0, tr } = SEG;
  const delta = 0.2 * R0 * EASE.inOut(clamp((p - 0.1) / 0.8, 0, 1));
  const R = R0 + delta;
  const C = (R0 + tr / 2) * tr; // wall area per radian: (R + t/2)·t = const
  return { delta, R, thick: -R + Math.sqrt(R * R + 2 * C) };
}

// ───────────────────────────── conventional spinning ─────────────────────────────

const CSPIN_WORK = 0.76;
export const CSPIN = { cy: 120, xb: 430, Rm: 44, Rb: 108, t: 6, passes: 4 };

export function convSpinFrame(p: number) {
  const { xb, Rm, Rb, t, passes } = CSPIN;
  const Rm2 = Rm + t / 2;
  const Lw = Rb - Rm2;
  const pp = clamp(p, 0, 1);
  // each pass: the roller runs outwards along the flange, lifts off and returns to the mandrel
  const c = cyc(pp, passes);
  const { i } = c;
  const u = clamp(c.u / CSPIN_WORK, 0, 1);
  const back = clamp((c.u - CSPIN_WORK) / (1 - CSPIN_WORK), 0, 1);
  const sf = Lw * Math.pow((i + u) / passes, 1.25);
  const g0 = 90 * (1 - i / passes);
  const g1 = 90 * (1 - (i + 1) / passes);
  const gamma = lerp(g0, g1, EASE.inOut(u)) * DEG;
  const Lr = Math.max(0, Lw - sf);
  // meridian in (x, r): bottom, wall along the mandrel, free flange
  const mer: Pt[] = [P(xb + t / 2, 0), P(xb + t / 2, Rm2), P(xb + t / 2 - sf, Rm2)];
  const d = P(-Math.cos(gamma), Math.sin(gamma));
  const C = mer[2];
  mer.push(P(C.x + d.x * Lr, C.y + d.y * Lr));
  const n = P(Math.sin(gamma), Math.cos(gamma));
  const last = i === passes - 1;
  const along = u * Lr * (last ? 1 : 1 - EASE.inOut(back));
  const lift = t / 2 + 10 + (last ? 46 * EASE.inOut(back) : 24 * Math.sin(Math.PI * back) ** 2);
  const tool = P(C.x + d.x * along + n.x * lift, C.y + d.y * along + n.y * lift);
  return { i, back, mer, tool, gamma, sf, Lr, length: polylineLength(mer), rEdge: Math.max(...mer.map((q) => q.y)) };
}

// ───────────────────────────── tube spinning ─────────────────────────────

export const TSPIN = { cy: 120, Rm: 42, t0: 14, t1: 7, L0: 190, x0: 130 };

export function tubeSpinFrame(p: number) {
  const { Rm, t0, t1, L0, x0 } = TSPIN;
  const A0 = (2 * Rm + t0) * t0;
  const A1 = (2 * Rm + t1) * t1;
  const sEnd = (L0 * A0) / A1;
  const s = sEnd * clamp(p, 0, 1);
  const Lrem = Math.max(0, L0 - (s * A1) / A0);
  return { s, xr: x0 + s, Lrem, front: x0 + s + Lrem, A0, A1, volume: A1 * s + A0 * Lrem };
}

// ───────────────────────────── incremental (single-point) forming ─────────────────────────────

export const INC = { y0: 78, R0: 190, Z: 108, psi: 50 * DEG, turns: 6, t0: 6 };

// ───────────────────────────── tube hydroforming ─────────────────────────────

export const THYD = { cy: 120, R0: 40, t: 7, Rc: 74, xa: 290, xb: 430, feed: 38, x0: 110, x1: 610 };

export const bumpG = (x: number, xa: number, xb: number, ramp = 34) => {
  if (x <= xa - ramp || x >= xb + ramp) return 0;
  if (x >= xa && x <= xb) return 1;
  const u = x < xa ? (x - (xa - ramp)) / ramp : ((xb + ramp) - x) / ramp;
  return 0.5 - 0.5 * Math.cos(Math.PI * u);
};

// ───────────────────────────── superplastic forming ─────────────────────────────

export const SPF = { y0: 92, xa: 200, xb: 520, D: 100, t0: 7 };

export function spfProfile(p: number) {
  const { y0, xa, xb, D } = SPF;
  const e = clamp(p, 0, 1);
  const d = D * Math.min(1, 1.55 * e);
  const m = 2 + Math.max(0, (e - 0.645) / 0.355) * 16;
  const half = (xb - xa) / 2;
  const mid = (xa + xb) / 2;
  return Array.from({ length: 161 }, (_, i) => {
    const x = lerp(xa, xb, i / 160);
    const u = Math.min(1, Math.abs((x - mid) / half));
    return P(x, y0 + d * Math.pow(Math.max(0, 1 - Math.pow(u, m)), 1 / m));
  });
}

// ───────────────────────────── explosive & electrohydraulic forming ─────────────────────────────

export const expTl = timeline([
  { name: 'set-up', share: 0.2 },
  { name: 'shock', share: 0.2 },
  { name: 'form', share: 0.35, ease: EASE.out2 },
  { name: 'settle', share: 0.25 },
] as const);

export const EXPL = { yd: 150, xa: 262, xb: 458, depth: 56, t: 7, charge: P(360, 64) };

/** Blank sag profile following the circular die cavity. */
export function explosiveBlank(e: number): Pt[] {
  const { yd, xa, xb, depth, t } = EXPL;
  const half = (xb - xa) / 2;
  const R = (half * half + depth * depth) / (2 * depth);
  const cavity = (x: number) => (x <= xa || x >= xb ? 0 : Math.sqrt(R * R - (x - cx) ** 2) - (R - depth));
  return Array.from({ length: 121 }, (_, i) => {
    const x = lerp(200, 520, i / 120);
    return P(x, yd - t / 2 + e * Math.max(0, cavity(x)));
  });
}

// ───────────────────────────── electromagnetic (magnetic-pulse) forming ─────────────────────────────

export const empTl = timeline([
  { name: 'charge', share: 0.25 },
  { name: 'discharge', share: 0.15 },
  { name: 'form', share: 0.4, ease: EASE.out2 },
  { name: 'hold', share: 0.2 },
] as const);

export const EMP = { cy: 120, Rf: 46, R0: 62, t: 6, xa: 280, xb: 440, grooves: [335, 385] };

export function empTube(e: number) {
  const { Rf, R0, t, xa, xb, grooves } = EMP;
  const fit = (x: number) => Rf - grooves.reduce((s, g) => s + 7 * bumpG(x, g - 6, g + 6, 6), 0);
  const w = (x: number) => bumpG(x, xa, xb, 30);
  return (x: number) => R0 - e * w(x) * (R0 - (fit(x) + t / 2));
}

// ───────────────────────────── peen forming ─────────────────────────────

export const PEEN = { x0: 150, x1: 570, y0: 120, kMax: 0.0016, t: 7 };

export function peenSheet(p: number) {
  const { x0, x1, y0, kMax } = PEEN;
  const xn = lerp(x0 + 40, x1, clamp(p, 0, 1));
  const pts: Pt[] = [P(x0, y0)];
  let th = 0;
  const n = 140;
  const ds = (x1 - x0) / n;
  for (let i = 1; i <= n; i++) {
    const s = x0 + i * ds;
    if (s > x0 + 40 && s < xn) th += kMax * ds;
    const q = pts[i - 1];
    pts.push(P(q.x + ds * Math.cos(th), q.y + ds * Math.sin(th)));
  }
  return { pts, xn, angle: th };
}

// ───────────────────────────── laser forming ─────────────────────────────

export const LASER = { x0: 170, xb: 330, x1: 600, y0: 140, t: 7, scans: 5, dAlpha: 4.5 * DEG };

export function laserAngle(p: number) {
  const { scans, dAlpha } = LASER;
  const { i, u } = cyc(p, scans);
  const heat = u < 0.4;
  const extra = heat ? -0.15 * dAlpha * Math.sin((Math.PI * u) / 0.4) : dAlpha * EASE.inOut((u - 0.4) / 0.6);
  return { scan: i, heat, u, angle: i * dAlpha + extra };
}

// ───────────────────────────── embossing ─────────────────────────────

export const EMB = { y0: 120, t: 7, A: 26, centres: [220, 360, 500], w: 70 };

export function embossFrame(p: number) {
  const { y0, t, A, centres, w } = EMB;
  const b = (x: number) => centres.reduce((s, c) => s + (Math.abs(x - c) < w / 2 ? 0.5 + 0.5 * Math.cos((2 * Math.PI * (x - c)) / w) : 0), 0);
  const gap = 40 * (1 - EASE.inOut(clamp((p - 0.05) / 0.8, 0, 1))) + 40 * EASE.inOut(clamp((p - 0.88) / 0.12, 0, 1));
  const L = (x: number) => y0 + A * b(x);
  const U = (x: number) => L(x) - t - gap;
  const closed = 40 * (1 - EASE.inOut(clamp((p - 0.05) / 0.8, 0, 1)));
  const S = (x: number) => Math.min(L(x) - t / 2, Math.max(y0 - t / 2, L(x) - t - closed + t / 2));
  return { L, U, S, gap };
}

// ───────────────────────────── redrawing ─────────────────────────────

export const REDRAW = { yd: 112, D1: 160, H1: 50, D2: 116, t: 6 };

export function redrawFrame(p: number) {
  const { D1, H1, D2 } = REDRAW;
  const Atot = (Math.PI * D1 * D1) / 4 + Math.PI * D1 * H1;
  const H2 = (D1 * D1 / 4 + D1 * H1 - (D2 * D2) / 4) / D2;
  const h = H2 * EASE.inOut(clamp((p - 0.06) / 0.88, 0, 1));
  const h1 = (D1 * H1) / D2;
  const Hold = h < h1 ? H1 - (D2 * h) / D1 : 0;
  const Ro = h < h1 ? D1 / 2 : Math.sqrt(Math.max((D2 * D2) / 4, (D1 * D1) / 4 + D1 * H1 - D2 * h));
  const area = (Math.PI * D2 * D2) / 4 + Math.PI * D2 * h + Math.PI * (Ro * Ro - (D2 * D2) / 4) + Math.PI * D1 * Hold;
  return { h, H2, Hold, Ro, area, Atot };
}

// ───────────────────────────── honeycomb (expansion process) ─────────────────────────────

export const HONEY = { a: 24, foils: 6, periods: 4, yBase: 214, x0: 140 };
export const HONEY_GLUE = 1.6;

export function honeyFoil(i: number, theta: number): Pt[] {
  const { a, periods, yBase, x0 } = HONEY;
  const h = a * Math.sin(theta);
  const dx = a * Math.cos(theta);
  const base = Math.floor(i / 2) * 2 * h + i * HONEY_GLUE; // glue layer between neighbouring foils
  const lvl = (z: number) => yBase - base - (i % 2 === 0 ? h * z : 2 * h - h * z);
  const pts: Pt[] = [];
  let x = x0;
  for (let k = 0; k < periods; k++) {
    pts.push(P(x, lvl(0)), P((x += a), lvl(0)), P((x += dx), lvl(1)), P((x += a), lvl(1)), P((x += dx), lvl(0)));
  }
  pts.push(P(x + a, lvl(0))); // the last flat closes the row
  return pts;
}

