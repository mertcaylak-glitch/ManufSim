/**
 * Geometry of the PET bottle (0.5 l) in mm, without three.js. The wall is a row of points that belong to the same plastic from the
 * preform to the bottle: every piece keeps its volume, so the thickness follows from how far it is stretched.
 * y = 0 is the lower side of the support ring; the body hangs below it.
 */
import { clamp } from '../../core/numeric';
import { ease, mix } from '../timing';
import { layer, lengths, outline, type P2, type Station } from '../kit/path';

const PI = Math.PI;
export const PET = {
  /** Neck: bore, outside, support ring, height above and below. */
  bore: 10.87, neck: 12.47, ring: 16.5, ringH: 2.4, top: 21,
  /** Preform below the neck: inner radius, wall, depth. */
  r: 8.05, t: 3.2, deep: 76,
  /** Bottle: radius, depth, highest point of the base. */
  R: 32.5, H: 194, base: 184.5,
} as const;

// ───────────── preform ─────────────
/** Inner side of the preform from the middle of its closed end up to the mouth. */
export const INSIDE: readonly P2[] = (() => {
  const c = -(PET.deep - PET.r - PET.t);
  const p: [number, number][] = [];
  for (let i = 0; i <= 26; i++) { const a = -PI / 2 + (i * PI) / 52; p.push([PET.r * Math.cos(a), c + PET.r * Math.sin(a)]); }
  p[0][0] = 0;
  for (let i = 1; i <= 50; i++) p.push([PET.r, c + ((-16 - c) * i) / 50]);
  for (let i = 1; i <= 14; i++) { const u = i / 14; p.push([mix(PET.r, PET.bore, u * u * (3 - 2 * u)), -16 + 14 * u]); }
  for (let i = 1; i <= 90; i++) p.push([PET.bore, -2 + ((PET.top + 2) * i) / 90]);
  return p;
})();
const NECK_T = PET.neck - PET.bore;
/** Wall of the preform: thick below, thin in the neck, with support ring, sealing bead and thread. */
export const wall = (_s: number, r: number, y: number): number => {
  if (y <= -16) return PET.t;
  const u = clamp((r - PET.r) / (PET.bore - PET.r), 0, 1);
  if (y < 0) return mix(PET.t, NECK_T, u * u);
  const bump = (at: number, half: number, h: number) => h * clamp((half - Math.abs(y - at)) / 0.35 + 0.5, 0, 1);
  return NECK_T + Math.max(bump(PET.ringH / 2, PET.ringH / 2, PET.ring - PET.neck), bump(6.4, 0.9, 1.5), bump(11.2, 0.75, 1.15), bump(14.2, 0.75, 1.15), bump(17.2, 0.75, 1.15));
};
const whole = layer(INSIDE, wall, 1e9);
export const V_PREFORM = whole[whole.length - 1].v;
/** Part of the preform that is filled with this volume (mm³), from the gate. */
export const filled = (volume: number): Station[] => layer(INSIDE, wall, Math.min(volume, V_PREFORM - 1e-3));
/** Outside of the preform. */
export const OUTSIDE: readonly P2[] = whole.map((q) => [q.r + q.nr * q.t, q.y + q.ny * q.t] as const);

// ───────────── bottle ─────────────
/** Outside of the bottle = inside of the mold, from the middle of the base up to the neck. */
export const FORM: readonly P2[] = (() => {
  const ribs: [number, number, number][] = [];
  for (let k = 5; k >= 0; k--) { const y = -76 - k * 15; ribs.push([PET.R, y - 3.4, 1.4], [PET.R - 1.9, y, 2.2], [PET.R, y + 3.4, 1.4]); }
  const line = outline([
    [0, -PET.base], [7, -PET.base, 3], [15, -188, 4], [22.5, -PET.H, 2.6], [27.5, -PET.H, 4.5], [PET.R, -186, 5], [PET.R, -178, 2],
    ...ribs, [PET.R, -66, 6], [30.6, -52, 14], [22, -27, 16], [PET.neck + 0.5, -8, 9], [PET.neck, 0],
  ], 9);
  const s = lengths(line);
  const n = 420;
  const L = s[s.length - 1];
  let k = 0;
  return Array.from({ length: n + 1 }, (_, i) => { const q = (L * i) / n; while (k < line.length - 2 && s[k + 1] < q) k++; const u = clamp((q - s[k]) / (s[k + 1] - s[k] || 1), 0, 1); return [mix(line[k][0], line[k + 1][0], u), mix(line[k][1], line[k + 1][1], u)] as const; });
})();
/** Radius of the mold at a height (the widest place where the base folds back). */
export function formR(y: number): number {
  let r = 0;
  for (let i = 1; i < FORM.length; i++) { const [a, b] = [FORM[i - 1], FORM[i]]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) r = Math.max(r, a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])); }
  return r || (y > 0 ? PET.neck : 0);
}

/** Pieces of the wall below the ring: middle line of the preform with the volume of every piece. */
const N = 190;
const cold = (() => {
  const st = whole.filter((q) => q.y <= 0);
  const V = st[st.length - 1].v;
  const at = (v: number) => {
    let i = 1;
    while (i < st.length - 1 && st[i].v < v) i++;
    const [a, b] = [st[i - 1], st[i]];
    const u = clamp((v - a.v) / (b.v - a.v || 1), 0, 1);
    const f = (q: Station): P2 => [q.r + (q.nr * q.t) / 2, q.y + (q.ny * q.t) / 2];
    const [p, q] = [f(a), f(b)];
    return [mix(p[0], q[0], u), mix(p[1], q[1], u)] as const;
  };
  // finer steps where the plastic is stretched most
  const v = Array.from({ length: N + 1 }, (_, i) => V * (i / N) ** 1.15);
  return { V, v, p: v.map(at) };
})();
export const V_BODY = cold.V;
/** Where the same pieces lie in the bottle: the wanted thickness, scaled so that the volume fits, decides their places. */
const blown = (() => {
  const s = lengths(FORM);
  const L = s[s.length - 1];
  const want = (q: number) => { const [a, b] = [q, L - q]; return 0.3 + 1.5 * Math.exp(-((a / 13) ** 2)) + 0.16 * Math.exp(-(((a - 34) / 9) ** 2)) + 1.4 * Math.exp(-((b / 5) ** 2)) + 0.12 * Math.exp(-((b / 30) ** 2)); };
  const mid = (t: (i: number) => number) => FORM.map(([r, y], i): P2 => { const [a, b] = [FORM[Math.max(0, i - 1)], FORM[Math.min(FORM.length - 1, i + 1)]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [Math.max(0, r - ((b[1] - a[1]) / l) * (t(i) / 2)), y + ((b[0] - a[0]) / l) * (t(i) / 2)]; });
  let k = 1;
  let [vol, line]: [number[], P2[]] = [[], []];
  for (let round = 0; round < 6; round++) {
    const t = (i: number) => k * want(s[i]);
    line = mid(t);
    vol = [0];
    for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]]; vol.push(vol[i - 1] + PI * (a[0] + b[0]) * Math.hypot(b[0] - a[0], b[1] - a[1]) * ((t(i) + t(i - 1)) / 2)); }
    k *= V_BODY / vol[vol.length - 1];
  }
  let i = 1;
  return cold.v.map((v): P2 => { while (i < vol.length - 1 && vol[i] < v) i++; const u = clamp((v - vol[i - 1]) / (vol[i] - vol[i - 1]), 0, 1); return [mix(line[i - 1][0], line[i][0], u), mix(line[i - 1][1], line[i][1], u)]; });
})();

/** Depth of the inner end of the preform while the rod stretches it. */
export const REACH = { from: PET.deep - PET.t, to: PET.base - 1.7 } as const;
/**
 * The wall while the bottle is made: `long` = way of the stretching rod, `wide` = bubble (0..1). The bubble starts below the shoulder,
 * grows downward and to the neck, and reaches the corners of the base last.
 */
export function bottleWall(long: number, wide: number): Station[] {
  const stretch = mix(1, (REACH.to + 1.6) / (PET.deep - PET.t / 2), long);
  const p = cold.p.map(([r, y], i): [number, number] => {
    const [r1, y1] = blown[i];
    const depth = -y1 / PET.H;
    const late = clamp(depth > 0.3 ? (depth - 0.3) / 0.7 : ((0.3 - depth) / 0.3) * 0.7, 0, 1) * 0.62;
    const b = ease(wide, late, late + 0.38);
    const [rs, ys] = [r * mix(1, 0.86, long * clamp(-y / 24, 0, 1)), y * stretch];
    const ny = mix(ys, y1, b);
    return [Math.min(mix(rs, r1, b ** 0.85), Math.max(r1, formR(ny) - 0.12)), ny];
  });
  p[0][0] = 0;
  return laid(p, cold.v);
}
/** Stations of a wall from its middle line and the volumes up to each point: the thickness follows. */
function laid(p: readonly P2[], v: readonly number[]): Station[] {
  const n = p.length;
  const ds = p.map((q, i) => (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0));
  const t = p.map((_, i) => { if (!i) return 0; const area = PI * (p[i][0] + p[i - 1][0]) * ds[i]; return area > 1e-6 ? (v[i] - v[i - 1]) / area : 0; });
  let s = 0;
  return p.map(([r, y], i) => {
    const [a, b] = [p[Math.max(0, i - 1)], p[Math.min(n - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nr, ny] = i ? [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] : [0, -1];
    const th = i === 0 ? t[1] : i === n - 1 ? t[n - 1] : (t[i] + t[i + 1]) / 2;
    s += ds[i];
    return { r: Math.max(0, r - (nr * th) / 2), y: y - (ny * th) / 2, nr, ny, t: th, v: v[i], s };
  });
}
/** Volume of a wall: control of `bottleWall`. */
export const wallVolume = (st: readonly Station[]) => st.slice(1).reduce((sum, q, i) => {
  const a = st[i];
  const m = (x: Station): P2 => [x.r + (x.nr * x.t) / 2, x.y + (x.ny * x.t) / 2];
  const [p, r] = [m(a), m(q)];
  return sum + PI * (p[0] + r[0]) * Math.hypot(p[0] - r[0], p[1] - r[1]) * ((a.t + q.t) / 2);
}, 0);
export const BOTTLE = bottleWall(1, 1);
/** Neck above the support ring, as a closed outline of its cut. */
export const neckOutline = (): P2[] => { const st = whole.filter((q) => q.y >= 0); return [...st.map((q) => [q.r + q.nr * q.t, q.y + q.ny * q.t] as const), ...st.map((q) => [q.r, q.y] as const).reverse()]; };

// ───────────── contents ─────────────
/** Room inside: volume up to a height, height of a volume. */
export const ROOM = (() => {
  const inner: P2[] = [...BOTTLE.map((q) => [q.r, q.y] as const), [PET.bore, 0], [PET.bore, PET.top]];
  const span = (y: number) => {
    let [lo, hi] = [0, 0];
    for (let i = 1; i < inner.length; i++) {
      const [a, b] = [inner[i - 1], inner[i]];
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
      const r = mix(a[0], b[0], (y - a[1]) / (b[1] - a[1]));
      if (b[1] < a[1]) lo = Math.max(lo, r); else hi = Math.max(hi, r);
    }
    return { lo, hi };
  };
  const low = Math.min(...inner.map((q) => q[1]));
  const n = 520;
  const y = Array.from({ length: n + 1 }, (_, i) => low + ((PET.top - low) * i) / n);
  const v = [0];
  for (let i = 1; i <= n; i++) { const { lo, hi } = span((y[i] + y[i - 1]) / 2); v.push(v[i - 1] + PI * (hi * hi - lo * lo) * (y[i] - y[i - 1])); }
  return { inner, span, low, y, v, full: v[n] };
})();
export function levelOf(volume: number): number {
  const { y, v } = ROOM;
  let [a, b] = [0, v.length - 1];
  while (b - a > 1) { const c = (a + b) >> 1; if (v[c] < volume) a = c; else b = c; }
  return mix(y[a], y[b], clamp((volume - v[a]) / (v[b] - v[a] || 1), 0, 1));
}
