/**
 * How the melt runs through the cavity of the elbow: open-channel flow along the pipe axis (one-dimensional shallow water
 * with the true cross-sections). The metal drops from the runner into the bend, runs to both flanges, fills their deeper
 * rims, comes back as a wave and rises until the risers are full. Volume poured = Q·t at any time. Lengths in dm.
 */
import { clamp } from '../core/numeric';
import { E, FL, FULL_Y, LB, PRINT, RISER, RUN, riserR } from './elbow';

const G = 98.1;
const N = 108;
const S0 = FL.a1;
const DX = (FL.b1 - FL.a1) / N;
/** Path coordinate at which the runner meets the pipe. */
export const GATE_S = Math.atan2(RUN.z1 - E.cz, RUN.x1 - E.cx) * E.Rb;
/** Seconds of filling that belong to the calculation, pictures per second. */
export const FILL_TIME = 6.3;
const FPS = 40;
export const FRAMES = Math.round(FILL_TIME * FPS);

const mid = (i: number) => S0 + (i + 0.5) * DX;
const flange = (s: number) => s <= FL.a0 || s >= FL.b0;
const outer = (s: number) => (flange(s) ? FL.r : E.ro);

/** Area below a height for each kind of section, in equal steps of the height. */
const M = 230;
const Y0 = -FL.r;
const DY = (FULL_Y - Y0) / M;
const chord = (r: number, y: number) => 2 * Math.sqrt(Math.max(0, r * r - y * y));
const table = (s: number): Float64Array => {
  const r = outer(s);
  const core = s > PRINT.a && s < PRINT.b;
  const c = new Float64Array(M + 1);
  for (let k = 0; k < M; k++) {
    let w = 0;
    for (const q of [0.17, 0.5, 0.83]) {
      const y = Y0 + (k + q) * DY;
      const ring = Math.abs(y) < r ? chord(r, y) - (core ? chord(E.rc, y) : 0) : 0;
      // the riser stands on the whole thickness of the flange
      const rise = flange(s) && y > RISER.y0 ? (Math.PI * riserR(y) ** 2) / (FL.a0 - FL.a1) : 0;
      w += Math.max(ring, rise) / 3;
    }
    c[k + 1] = c[k] + w * DY;
  }
  return c;
};

export interface ElbowFlow {
  /** Height of the metal along the pipe (N values per picture); below the wall where it is still dry. */
  levels: Float32Array;
  /** Volume of the cavity, dm³. */
  volume: number;
  /** Volume in the cavity in each picture. */
  filled: Float32Array;
}

let done: ElbowFlow | undefined;

export function elbowFlow(): ElbowFlow {
  if (done) return done;
  const [tabF, tabP] = [table(FL.a1 + 0.01), table(LB / 2)];
  const tab = Array.from({ length: N }, (_, i) => (flange(mid(i)) ? tabF : tabP));
  const bed = Array.from({ length: N }, (_, i) => -outer(mid(i)));
  const cap = tab.map((t) => t[M]);
  const at = (t: Float64Array, y: number) => { const u = clamp((y - Y0) / DY, 0, M); const k = Math.min(M - 1, Math.floor(u)); return t[k] + (t[k + 1] - t[k]) * (u - k); };
  const height = (t: Float64Array, a: number) => {
    let [lo, hi] = [0, M];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= a) lo = m; else hi = m; }
    return Y0 + (lo + clamp((a - t[lo]) / Math.max(1e-12, t[hi] - t[lo]), 0, 1)) * DY;
  };
  const volume = cap.reduce((s, a) => s + a, 0) * DX;
  const Q = volume / FILL_TIME;
  const A = new Float64Array(N);
  const eta = Float64Array.from(bed);
  const U = new Float64Array(N + 1);
  const W = new Float64Array(N + 1);
  const F = new Float64Array(N + 1);
  const DRY = 2e-4;
  const src = Array.from({ length: N }, (_, i) => Math.max(0, 1 - Math.abs(mid(i) - GATE_S) / 0.12));
  const srcSum = src.reduce((s, v) => s + v, 0);

  const levels = new Float32Array((FRAMES + 1) * N);
  const filled = new Float32Array(FRAMES + 1);
  const save = (n: number) => {
    const isF = (i: number) => flange(mid(i));
    // head over the parts that are full: between the surfaces in the two risers
    const mean = (left: boolean) => { let [s, k] = [0, 0]; for (let i = 0; i < N; i++) if (isF(i) && i < N / 2 === left) { s += eta[i]; k++; } return s / k; };
    const [hA, hB] = [mean(true), mean(false)];
    let v = 0;
    for (let i = 0; i < N; i++) {
      v += A[i] * DX;
      const head = hA + ((hB - hA) * i) / (N - 1);
      levels[n * N + i] = A[i] <= DRY ? bed[i] - 0.03 : !isF(i) && eta[i] > E.ro - 0.04 ? Math.max(E.ro + 0.02, head) : eta[i];
    }
    // even out the ripple from cell to cell where both neighbours are wet
    for (let pass = 0; pass < 3; pass++) {
      const r = levels.slice(n * N, (n + 1) * N);
      for (let i = 1; i < N - 1; i++) if (A[i - 1] > DRY && A[i] > DRY && A[i + 1] > DRY) levels[n * N + i] = 0.5 * r[i] + 0.25 * (r[i - 1] + r[i + 1]);
    }
    filled[n] = v;
  };
  save(0);

  let t = 0;
  for (let n = 1; n <= FRAMES; n++) {
    const end = n / FPS;
    for (let guard = 0; t < end - 1e-9 && guard < 4000; guard++) {
      let c = 6;
      for (let i = 0; i < N; i++) c = Math.max(c, Math.abs(U[i]) + Math.sqrt(G * Math.max(0, Math.min(eta[i], E.ro) - bed[i])));
      const dt = Math.min((0.4 * DX) / c, end - t);
      for (let f = 1; f < N; f++) {
        const [l, r] = [f - 1, f];
        const zb = Math.max(bed[l], bed[r]);
        const top = Math.max(eta[l], eta[r]);
        const fullL = A[l] >= cap[l] * 0.999;
        const fullR = A[r] >= cap[r] * 0.999;
        if ((A[l] <= DRY && A[r] <= DRY) || top <= zb + 1e-4 || (fullL && fullR)) { W[f] = 0; continue; }
        const u = U[f];
        const adv = u > 0 ? (u * (u - U[f - 1])) / DX : (u * (U[f + 1] - u)) / DX;
        const grad = (Math.max(eta[r], zb) - Math.max(eta[l], zb)) / DX;
        const visc = 0.12 * (Math.abs(u) + 1.5) * ((U[f + 1] + U[f - 1] - 2 * u) / DX);
        const deep = Math.max(0.03, top - zb);
        W[f] = (u - dt * (adv + G * grad - visc)) / (1 + (dt * 0.03 * Math.abs(u)) / deep);
      }
      for (let f = 1; f < N; f++) {
        U[f] = clamp(W[f], -14, 14);
        const s = U[f] > 0 ? f - 1 : f;
        const zb = Math.max(bed[f - 1], bed[f]);
        const area = Math.max(0, Math.min(...[f - 1, f].map((i) => at(tab[i], eta[s]) - at(tab[i], zb))));
        F[f] = Math.sign(U[f]) * Math.min(Math.abs(U[f]) * area, (0.4 * A[s] * DX) / dt);
      }
      for (let i = 0; i < N; i++) {
        A[i] += (dt * (F[i] - F[i + 1])) / DX;
        if (src[i] > 0) {
          const dA = (Q * dt * src[i]) / srcSum / DX;
          // the falling metal is thrown to both sides
          const mix = dA / (A[i] + dA);
          const push = 3.2 * clamp((mid(i) - GATE_S) / 0.08, -1, 1);
          U[i + 1] += mix * (push - U[i + 1]);
          A[i] += dA;
        }
      }
      // what does not fit under the top of the pipe goes to the nearest free places on both sides
      for (let i = 0; i < N; i++) {
        let e = A[i] - cap[i];
        if (e <= 0) continue;
        A[i] = cap[i];
        for (let d = 1; d < N && e > 1e-12; d++) {
          const free = [i - d, i + d].filter((j) => j >= 0 && j < N && A[j] < cap[j]);
          const part = e / Math.max(1, free.length);
          for (const j of free) { const a = Math.min(part, cap[j] - A[j]); A[j] += a; e -= a; }
        }
      }
      for (let i = 0; i < N; i++) eta[i] = A[i] > DRY ? height(tab[i], A[i]) : bed[i];
      t += dt;
    }
    save(n);
  }
  for (let i = 0; i < N; i++) levels[FRAMES * N + i] = FULL_Y;
  filled[FRAMES] = volume;
  done = { levels, volume, filled };
  return done;
}

export const CELLS = N;
/** Heights of the metal along the pipe at the fraction u of the filling. */
export function levelsAt(u: number, out = new Float32Array(N)): Float32Array {
  const { levels } = elbowFlow();
  const s = clamp(u, 0, 1) * FRAMES;
  const k = Math.min(FRAMES - 1, Math.floor(s));
  for (let i = 0; i < N; i++) out[i] = levels[k * N + i] + (levels[(k + 1) * N + i] - levels[k * N + i]) * (s - k);
  return out;
}
/** Value of a row of levels at a path coordinate. */
export function levelAlong(row: Float32Array, s: number): number {
  const q = clamp((s - S0) / DX - 0.5, 0, N - 1);
  const i = Math.min(N - 2, Math.floor(q));
  return row[i] + (row[i + 1] - row[i]) * (q - i);
}
/** The same for the shaders: `uLv` holds the row. */
export const LEVEL_GLSL = /* glsl */ `
float lvAt(vec2 p) {
  float q = clamp((elPath(p).y - (${S0.toFixed(5)})) / ${DX.toFixed(6)} - 0.5, 0.0, ${(N - 1).toFixed(1)});
  int i = int(min(${(N - 2).toFixed(1)}, floor(q)));
  return mix(texelFetch(uLv, ivec2(i, 0), 0).r, texelFetch(uLv, ivec2(i + 1, 0), 0).r, q - float(i));
}
`;
