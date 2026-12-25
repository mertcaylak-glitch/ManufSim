/** Easing and camera moves as pure functions of the film time. */
import { clamp } from '../core/numeric';

/** 0 → 1 between a and b, with soft start and end. */
export const ease = (t: number, a: number, b: number): number => {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * x * (x * (6 * x - 15) + 10);
};
export const lin = (t: number, a: number, b: number): number => clamp((t - a) / (b - a), 0, 1);
/** Falls in: slow start, sudden stop. */
export const fall = (t: number, a: number, b: number): number => lin(t, a, b) ** 2;
export const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
/** 0 → 1 → 0. */
export const pulse = (t: number, a: number, b: number, c: number, d: number): number => ease(t, a, b) * (1 - ease(t, c, d));
export const within = (t: number, a: number, b: number): boolean => t >= a && t < b;

/** Camera: looks at (x, y, z) from the azimuth az (0 = from +z, 90 = from +x), elevation el, distance d; opening angle fov. Degrees and dm. */
export interface Cam { x: number; y: number; z: number; az: number; el: number; d: number; fov: number }
export interface Shot {
  /** Camera positions at given times; the first one is the start of the shot. */
  keys: readonly (readonly [t: number, cam: Cam])[];
  /** Short dip to black before this shot (s); 0 = hard cut. */
  dip?: number;
}

/** Smooth curve through the keys (monotone cubic): no overshoot, stands still at both ends of a shot only as far as `drift` allows. */
export function shotCam(shot: Shot, t: number): Cam {
  const k = shot.keys;
  if (k.length === 1 || t <= k[0][0]) return k[0][1];
  const n = k.length - 1;
  if (t >= k[n][0]) return k[n][1];
  let i = 0;
  while (t > k[i + 1][0]) i++;
  const h = k[i + 1][0] - k[i][0];
  const u = (t - k[i][0]) / h;
  const out = {} as Cam;
  for (const c of Object.keys(k[0][1]) as (keyof Cam)[]) {
    const slope = (j: number) => (k[j + 1][1][c] - k[j][1][c]) / (k[j + 1][0] - k[j][0]);
    const m = (j: number) => {
      if (j === 0) return slope(0) * 0.6;
      if (j === n) return slope(n - 1) * 0.35;
      const [a, b] = [slope(j - 1), slope(j)];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    };
    const [a, b, ma, mb] = [k[i][1][c], k[i + 1][1][c], m(i) * h, m(i + 1) * h];
    out[c] = a * (2 * u ** 3 - 3 * u * u + 1) + ma * (u ** 3 - 2 * u * u + u) + b * (3 * u * u - 2 * u ** 3) + mb * (u ** 3 - u * u);
  }
  return out;
}
export const shotAt = (shots: readonly Shot[], t: number): number => {
  let i = 0;
  while (i + 1 < shots.length && t >= shots[i + 1].keys[0][0]) i++;
  return i;
};
/** Darkness of the dips to black at the shot changes. */
export function dipAt(shots: readonly Shot[], t: number): number {
  let f = 0;
  for (const s of shots.slice(1)) if (s.dip) f = Math.max(f, 1 - Math.abs(t - s.keys[0][0]) / s.dip);
  return clamp(f * 1.6, 0, 1);
}
