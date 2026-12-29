/** Small numeric helpers shared by process modules. */

export const DEG = Math.PI / 180;

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** eˣ that stays a finite number: the pressure of a friction hill grows without limit for a very wide and thin part. */
export const finiteExp = (x: number) => Math.exp(Math.min(x, 600));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Evenly spaced samples, inclusive of both ends. */
export function linspace(a: number, b: number, n: number): number[] {
  if (n < 2) return [a];
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

/** Root of a monotone function on [lo, hi] by bisection. Returns NaN if no sign change. */
export function bisect(f: (x: number) => number, lo: number, hi: number, tol = 1e-9, maxIter = 200): number {
  let flo = f(lo);
  const fhi = f(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return NaN;
  for (let i = 0; i < maxIter; i++) {
    const mid = 0.5 * (lo + hi);
    const fm = f(mid);
    if (Math.abs(hi - lo) < tol * Math.max(1, Math.abs(mid))) return mid;
    if (flo * fm <= 0) {
      hi = mid;
    } else {
      lo = mid;
      flo = fm;
    }
  }
  return 0.5 * (lo + hi);
}

/** Trapezoidal integral of f over [a, b]. */
export function integrate(f: (x: number) => number, a: number, b: number, n = 200): number {
  const h = (b - a) / n;
  let s = 0.5 * (f(a) + f(b));
  for (let i = 1; i < n; i++) s += f(a + i * h);
  return s * h;
}

/** "Nice" axis tick values covering [min, max]. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) {
    const d = Math.abs(min) || 1;
    min -= d * 0.5;
    max += d * 0.5;
  }
  const step = niceStep((max - min) / count);
  const start = Math.ceil(min / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 1e-6; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return ticks;
}

export function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  const nf = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  return nf * p;
}
