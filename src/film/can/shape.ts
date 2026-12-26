/**
 * Shape of the 330 ml can in every step, in mm. Real sizes: disc of about 140 mm from 0.28 mm sheet, cup of 90 mm, body of 66 mm
 * with a wall of about 0.1 mm, neck of 52 mm, height 115.2 mm. All steps hold the same metal (see `layer`): the height of the
 * cup and the length of the ironed wall are results, not choices.
 */
import { clamp } from '../../core/numeric';
import { between, blend, layer, lengths, Pen, resample, type P2, type Station } from '../kit/path';

export const CAN = {
  /** Sheet and disc. */
  t0: 0.28, D0: 136,
  /** Inner radius of cup and can. */
  rCup: 45, r: 33,
  /** Radii of punch and die (without the drawn thickness). */
  rPunch: 5, rDie: 4,
  /** Ring on which the can stands, height of the domed base. */
  rStand: 23.5, dome: 10.5, chime: 9,
  /** Wall after each ironing ring; thicker at the top, where the neck is made. */
  walls: [0.215, 0.155, 0.105], tTop: 0.16, topBand: 19,
  /** Neck and finished height. */
  rNeck: 26.1, H: 115.2, plug: 5.2,
} as const;
const HALF = Math.PI / 2;
/** Height of the straight trimmed body, rounded: the thick band at the top ends there. */
const STRAIGHT = { H: 116 };
const step = (x: number, a: number, b: number) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

export const V0 = Math.PI * (CAN.D0 / 2) ** 2 * CAN.t0;

/** Cup drawing: the punch has gone `depth` mm below the die face; `th` = drawn thickness of the sheet (mm). */
export function cupping(depth: number, th: number = CAN.t0): Station[] {
  const { rCup, rPunch: a, rDie } = CAN;
  const b = rDie + th; // the inner side runs around the die radius at the distance of the thickness
  const p = new Pen(0, -depth);
  p.line(rCup - a, 10);
  const { angle, len } = between(a + b, a + b, depth);
  p.arc(a, angle, 12).line(len, 12).arc(b, -angle, 12);
  p.h = 0;
  p.line(60, 24);
  return layer(p.pts, () => CAN.t0, V0);
}
/** Height of the free cup. */
export const CUP: readonly Station[] = (() => {
  const p = new Pen(0, 0);
  p.line(CAN.rCup - CAN.rPunch, 10).arc(CAN.rPunch, HALF, 12).line(80, 40);
  return layer(p.pts, () => CAN.t0, V0);
})();
export const CUP_H = CUP[CUP.length - 1].y;

/** Nose of the ram: flat ring and cone (chime) up to the wall. */
const NOSE = 2.2;
const CHIME = 0.72; // rad
function nose(p: Pen, base: number): Pen {
  p.line(CAN.rStand - base, 8).arc(NOSE, CHIME, 6);
  const r1 = CAN.r;
  const blendR = 7;
  const left = r1 - p.at[0] - blendR * (1 - Math.sin(CHIME));
  p.line(left / Math.cos(CHIME), 5).arc(blendR, HALF - CHIME, 8);
  p.h = HALF;
  return p;
}
/** Outline of the ram, from the axis to the start of the wall. */
export const ramNose = (): readonly P2[] => nose(new Pen(0, 0), 0).pts;
const NOSE_H = (() => { const q = ramNose(); return q[q.length - 1][1]; })();

/** Distances of the three ironing rings behind the redraw die (mm). */
export const RINGS = [66, 154, 268] as const;
/** The base is domed at this travel of the ram. */
export const TRAVEL = 432;

/** Wall thickness at the height `h` above the nose for a wall that is ironed down to `t`. */
const wallAt = (h: number, t: number) => {
  const foot = step(h, 8, 17);
  const top = Math.max(t, Math.min(CAN.t0, mixTop(h, t)));
  return CAN.t0 + (top - CAN.t0) * foot;
};
const mixTop = (h: number, t: number) => t + (Math.max(t, CAN.tTop) - t) * step(h, STRAIGHT.H - CAN.topBand - 4, STRAIGHT.H - CAN.topBand);

/** Redrawing and ironing: the nose of the ram is `x` mm behind the face of the redraw die. */
export function ironing(x: number, th: number = CAN.t0): Station[] {
  if (x <= 0) return CUP.map((q) => ({ ...q, y: q.y + 0 }));
  const { r, rCup, rPunch } = CAN;
  const b = 3 + th;
  const rest = (p: Pen) => { p.h = 0; p.line(rCup - rPunch - p.at[0], 6).arc(rPunch, HALF, 10).line(90, 40); return p.pts; };
  // shallow: the sheet hangs as a cone between nose and die; deep: it lies on the nose and becomes the wall
  const shallow = (d: number) => {
    const p = new Pen(0, -d);
    p.line(CAN.rStand, 8);
    const { angle, len } = between(NOSE + b, r + b - CAN.rStand, d);
    return rest(p.arc(NOSE, angle, 10).line(len, 12).arc(b, -angle, 10));
  };
  const deep = (d: number) => {
    const p = nose(new Pen(0, -d), 0);
    const up = Math.max(0, d - NOSE_H - b);
    return rest(p.line(up, Math.max(4, Math.min(150, Math.ceil(up / 2)))).arc(b, -HALF, 10));
  };
  const full = NOSE_H + b;
  const [x1, x2] = [full * 0.62, full];
  let path: readonly P2[];
  if (x <= x1) path = shallow(x);
  else if (x >= x2) path = deep(x);
  else {
    const u = step(x, x1, x2);
    path = blend(resample(shallow(x), 120), resample(deep(full).map(([q, y]) => [q, y - x + full] as const).map(([q, y]) => [q, Math.min(y, 90)] as const), 120), u);
  }
  // the wall behind a ring has the gap of that ring; the entry of a ring is a short cone
  const thick = (_s: number, rr: number, y: number) => {
    if (rr > r + 0.5 || y > -b) return CAN.t0;
    let t: number = CAN.t0;
    RINGS.forEach((q, i) => { t += (wallAt(y + x, CAN.walls[i]) - (i ? wallAt(y + x, CAN.walls[i - 1]) : CAN.t0)) * clamp((-y - q + 5) / 5, 0, 1); });
    return t;
  };
  return layer(path, thick, V0);
}

/** Domed base: spherical cap, inner leg, ring on which the can stands. `d` = 0 flat … 1 finished. */
function base(d: number): readonly P2[] {
  const { rStand, dome } = CAN;
  const leg = 21.2;
  const N = 40;
  const domed = (() => {
    const drop = 4.4; // height of the inner leg
    const h = dome - drop;
    const R = (leg * leg + h * h) / (2 * h);
    const cap: [number, number][] = Array.from({ length: 25 }, (_, i) => { const q = (leg - 0.9) * (i / 24); return [q, dome - R + Math.sqrt(R * R - q * q)]; });
    const end = cap[24];
    const p = new Pen(end[0], end[1], -Math.asin(end[0] / R));
    p.arc(1.1, -(1.42 + p.h), 6); // into the leg
    const down = end[1] - (end[1] - p.at[1]) - 1.15;
    p.line(Math.max(0.1, down / Math.sin(1.42)), 4).arc(1.15, 1.42, 6);
    return [...cap, ...p.pts.slice(1)];
  })();
  const off = domed[domed.length - 1][1];
  const A = resample(domed.map(([r, y]) => [r, y - off] as const), N);
  const rEnd = A[N][0];
  const flat = Array.from({ length: N + 1 }, (_, i): [number, number] => [(rEnd * i) / N, 0]);
  void rStand;
  return blend(flat, A, d);
}

/** Path of the body standing on its base: base, chime, wall, neck (radius `rn`), flange (0..1). */
function body(d: number, rn: number, flange: number, height: number): readonly P2[] {
  const b = base(d);
  const p = new Pen(b[b.length - 1][0], 0);
  nose(p, p.at[0]);
  const [, y0] = p.at;
  const { r } = CAN;
  const gap = r - rn;
  const [R, A] = [9, 0.62];
  let angle = A;
  let len = 0;
  if (2 * R * (1 - Math.cos(A)) >= gap) angle = Math.acos(1 - gap / (2 * R));
  else len = (gap - 2 * R * (1 - Math.cos(A))) / Math.sin(A);
  p.line(NECK_Y - y0, 24);
  if (gap > 1e-6) p.arc(R, angle, 14).line(len, 6).arc(R, -angle, 14);
  p.h = HALF;
  const rest = Math.max(0.2, height - p.at[1]);
  if (flange > 0) p.line(Math.max(0.2, rest - 1.6), 8).arc(1.9 / flange, -flange * 1.42, 8).line(6, 4);
  else p.line(rest, 12);
  return [...b, ...p.pts.slice(1)];
}
/** Height at which the neck begins. */
export const NECK_Y = 94.6;

const wallThick = (from: number) => (s: number) => wallAt(s - from + 1.5, CAN.walls[2]);
const footOf = (d: number) => { const b = base(d); return lengths(b)[b.length - 1]; };

/** Finished body: neck and flange. Its metal decides how much is trimmed. */
export const V_TRIM = (() => {
  const path = body(1, CAN.rNeck, 1, CAN.H);
  const th = wallThick(footOf(1));
  const all = layer(path, th, 1e9);
  // the flange ends 2.3 mm outside the neck
  const end = all.findIndex((q) => q.y > CAN.H - 2.5 && q.r > CAN.rNeck + 2.1);
  return all[end].v;
})();
/** Body with a neck of the inner radius `rn`, flange 0..1, dome 0..1. */
export const canBody = (o: { neck?: number; flange?: number; dome?: number; from?: number; to?: number } = {}): Station[] =>
  layer(body(o.dome ?? 1, o.neck ?? CAN.r, o.flange ?? 0, o.flange ? CAN.H : 400), wallThick(footOf(o.dome ?? 1)), o.to ?? V_TRIM, o.from ?? 0);

/** Height of the trimmed straight body and of the body as it leaves the ironing rings. */
export const H_TRIM = (() => { const q = canBody(); return q[q.length - 1].y; })();
export const H_RAW = (() => { const q = canBody({ to: V0 }); return q[q.length - 1].y; })();

/** Height on the straight trimmed can of the metal that has the volume `v` below it: the print sticks to the metal. */
const TABLE = canBody({ to: V0 }).filter((q) => q.r > 32.9 || q.v > 1300);
export function heightOf(v: number): number {
  let [a, b] = [0, TABLE.length - 1];
  if (v <= TABLE[0].v) return 0;
  while (b - a > 1) { const c = (a + b) >> 1; if (TABLE[c].v <= v) a = c; else b = c; }
  const [p, q] = [TABLE[a], TABLE[b]];
  return p.y + ((q.y - p.y) * (v - p.v)) / (q.v - p.v || 1);
}

/** Room inside the standing can up to the height y (mm³): the liquid first fills the ring around the dome. */
export const ROOM = (() => {
  const path = body(1, CAN.rNeck, 1, CAN.H);
  const inner = path.filter((q) => q[1] <= CAN.H);
  const at = (y: number) => {
    let [lo, hi] = [0, 0];
    for (let i = 1; i < inner.length; i++) {
      const [a, b] = [inner[i - 1], inner[i]];
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
      const r = a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
      if (b[1] < a[1]) lo = r; else hi = r;
    }
    return { lo, hi };
  };
  const n = 460;
  const y = Array.from({ length: n + 1 }, (_, i) => (CAN.H * i) / n);
  const v = [0];
  for (let i = 1; i <= n; i++) { const { lo, hi } = at((y[i] + y[i - 1]) / 2); v.push(v[i - 1] + Math.PI * (hi * hi - lo * lo) * (y[i] - y[i - 1])); }
  return { y, v, at };
})();
/** Level of a volume of liquid (mm³ → mm). */
export function levelOf(volume: number): number {
  const { y, v } = ROOM;
  let i = 1;
  while (i < v.length - 1 && v[i] < volume) i++;
  return y[i - 1] + (y[i] - y[i - 1]) * clamp((volume - v[i - 1]) / (v[i] - v[i - 1] || 1), 0, 1);
}
