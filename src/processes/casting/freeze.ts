/**
 * Freezing of a casting in its mould, calculated on the drawn section: conduction with latent heat (enthalpy method) in
 * metal and sand, and the shrinkage of the liquid. The volume that freezing takes away is missing at the top of the
 * liquid pool that feeds it, so a pipe or an internal cavity appears where the calculation puts it. Temperatures are
 * scaled: 0 = cold mould, 1 = pouring temperature. Lengths in cells, times in cells² / diffusivity of the sand.
 */
import { contour, inside, rounded, type Grid } from '../../core/contour';
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { hash } from '../../core/tech';

export interface FreezeInput {
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** Cell size, px. */
  d?: number;
  /** Outlines filled with metal; cores inside them. */
  metal: Pt[][];
  cores?: Pt[][];
  /** Regions that conduct like a metal mould (chills). */
  chills?: Pt[][];
  /** Outside air: the open top of cup and riser. */
  air?: Pt[][];
  /** Shrinkage of the metal while it freezes (volume share). */
  shrink?: number;
  /** Metal content outside the drawn part of the time: how far it cools after the last liquid (share of the freezing time). */
  after?: number;
  /** Starting temperature of the metal at a point (default 1, the pouring temperature). */
  start?: (x: number, y: number) => number;
}

export const T_LIQ = 0.94;
export const T_SOL = 0.86;
const C = 1.6; // heat capacity of the metal per volume, sand = 1
const LATENT = 0.62;
const K_METAL = 5;
const K_AIR = 0.03;
/** Conductance of the edge of the drawn mould to the cold surroundings: flask and foundry floor. */
const K_EDGE = 0.3;
/** Above this solid share the crystals touch and the liquid no longer runs. */
const COHERENT = 0.75;

export interface Freeze {
  g: Grid;
  metal: Uint8Array;
  /** Time at which the last liquid has gone, share of the whole time. */
  uSolid: number;
  /** State at the share u (0..1) of the whole time. */
  at(u: number): Frozen;
  /** Share u at which the metal at a point becomes solid; -1 outside the metal. */
  when(x: number, y: number): number;
  /** Share of the metal of a region that is solid, 0..1, at u. */
  solid(u: number, region?: Pt[]): number;
  /** Lines along which the crystals have grown from the walls, with the time of every point. */
  grains: { p: Pt; u: number }[][];
  /** Volume (px²) of the metal that has frozen away, and of the cavities. */
  shrunk: number;
}

export interface Frozen {
  /** Temperature of the metal, carried on a little beyond its edge; of mould and metal together. */
  T: Float32Array;
  heat: Float32Array;
  /** Metal content of a cell, 0..1 (1 outside the metal). */
  m: Float32Array;
}

const temp = (H: number): number => {
  const hs = C * T_SOL;
  const hl = C * T_LIQ + LATENT;
  return H <= hs ? H / C : H >= hl ? T_LIQ + (H - hl) / C : T_SOL + ((H - hs) / (hl - hs)) * (T_LIQ - T_SOL);
};
const enthalpy = (T: number): number => (T <= T_SOL ? C * T : T >= T_LIQ ? C * T + LATENT : C * T_SOL + ((T - T_SOL) / (T_LIQ - T_SOL)) * (C * (T_LIQ - T_SOL) + LATENT));
const solidShare = (T: number): number => clamp((T_LIQ - T) / (T_LIQ - T_SOL), 0, 1);

export function freeze(o: FreezeInput): Freeze {
  const d = o.d ?? 2.5;
  const g: Grid = { x0: o.x0, y0: o.y0, d, nx: Math.round(o.w / d), ny: Math.round(o.h / d) };
  const { nx, ny } = g;
  const N = nx * ny;
  const metal = new Uint8Array(N);
  const k = new Float32Array(N);
  const H = new Float32Array(N); // enthalpy
  const T = new Float32Array(N);
  const m = new Float32Array(N).fill(1);
  const cap = new Float32Array(N).fill(1);
  const cells: number[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const [x, y] = [o.x0 + (i + 0.5) * d, o.y0 + (j + 0.5) * d];
      const n = j * nx + i;
      const is = (l?: Pt[][]) => !!l?.some((q) => inside(q, x, y));
      if (is(o.metal) && !is(o.cores)) {
        metal[n] = 1;
        k[n] = K_METAL;
        T[n] = (o.start?.(x, y) ?? 1) * (1 + 0.012 * (hash(n, 3) - 0.5));
        H[n] = enthalpy(T[n]);
        cells.push(n);
      } else {
        k[n] = is(o.air) ? K_AIR : is(o.chills) ? K_METAL : 1;
        if (is(o.chills)) cap[n] = 2.2;
      }
    }
  const beta = o.shrink ?? 0;
  const dt = (0.23 * C) / K_METAL;

  // face conductivities; rebuilt when cells run empty
  const kx = new Float32Array(N);
  const ky = new Float32Array(N);
  const faces = (n: number) => {
    const c = metal[n] && m[n] < 0.5 ? K_AIR : k[n];
    if (n % nx < nx - 1) { const e = metal[n + 1] && m[n + 1] < 0.5 ? K_AIR : k[n + 1]; kx[n] = (2 * c * e) / (c + e); }
    if (n + nx < N) { const e = metal[n + nx] && m[n + nx] < 0.5 ? K_AIR : k[n + nx]; ky[n] = (2 * c * e) / (c + e); }
  };
  for (let n = 0; n < N; n++) faces(n);

  // ── liquid pools: connected cells that still run
  const pool = new Int32Array(N).fill(-1);
  const old = new Float32Array(N); // solid share already paid for
  let owed: number[] = [];
  let pools: number[][] = [];
  const stack: number[] = [];
  const label = () => {
    const before = pool.slice();
    const rest = owed;
    pool.fill(-1);
    pools = [];
    owed = [];
    for (const s of cells) {
      if (pool[s] >= 0 || m[s] <= 0.02 || solidShare(T[s]) >= COHERENT) continue;
      const id = pools.length;
      const list: number[] = [];
      pool[s] = id;
      stack.push(s);
      while (stack.length) {
        const n = stack.pop() as number;
        list.push(n);
        const i = n % nx;
        for (const q of [i > 0 ? n - 1 : -1, i < nx - 1 ? n + 1 : -1, n - nx, n + nx]) if (q >= 0 && q < N && metal[q] && pool[q] < 0 && m[q] > 0.02 && solidShare(T[q]) < COHERENT) { pool[q] = id; stack.push(q); }
      }
      // what the earlier pool still owes is shared by size
      const from = before[list[0]];
      owed.push(from >= 0 ? rest[from] * Math.min(1, list.length / Math.max(1, sizes[from])) : 0);
      list.sort((a, b) => a - b); // uppermost first
      pools.push(list);
    }
    sizes = pools.map((q) => q.length);
  };
  let sizes: number[] = [];
  /** Cells that froze pass their shrinkage to the pool beside them. */
  const near = (n: number): number => {
    if (pool[n] >= 0) return pool[n];
    const i = n % nx;
    for (let r = 1; r < 7; r++) for (const q of [i >= r ? n - r : -1, i + r < nx ? n + r : -1, n - r * nx, n + r * nx]) if (q >= 0 && q < N && pool[q] >= 0) return pool[q];
    return -1;
  };
  let shrunk = 0;
  const feed = () => {
    label();
    for (const n of cells) {
      const s = solidShare(T[n]);
      if (s <= old[n]) continue;
      const v = beta * (s - old[n]) * m[n];
      old[n] = s;
      const id = near(n);
      if (id >= 0) { owed[id] += v; shrunk += v; }
    }
    pools.forEach((list, id) => {
      let v = owed[id];
      for (let q = 0; q < list.length && v > 1e-6; ) {
        // one row of the pool sinks as a level
        const row = Math.floor(list[q] / nx);
        let e = q;
        let free = 0;
        while (e < list.length && Math.floor(list[e] / nx) === row) free += m[list[e++]];
        const f = Math.min(1, v / Math.max(1e-9, free));
        for (let c = q; c < e; c++) {
          const n = list[c];
          const was = m[n];
          m[n] *= 1 - f;
          if (was >= 0.5 !== m[n] >= 0.5) { faces(n); if (n % nx > 0) faces(n - 1); if (n >= nx) faces(n - nx); }
        }
        v -= free * f;
        q = e;
      }
      owed[id] = Math.max(0, v);
    });
  };

  // ── march; the states are kept at times that grow evenly on the square-root scale of the front
  const snap: { t: number; T: Float32Array; m: Float32Array }[] = [];
  let t = 0;
  let tSolid = 0;
  let tEnd = Infinity;
  let step = 0;
  const keep = () => snap.push({ t, T: T.slice(), m: m.slice() });
  keep();
  let gap = 1.2;
  // several small steps are joined to a long stable one (Runge-Kutta-Legendre)
  const edge = new Float32Array(N);
  for (let n = 0; n < N; n++) {
    const [i, j] = [n % nx, Math.floor(n / nx)];
    edge[n] = Math.min(k[n], K_EDGE) * ((i === 0 ? 1 : 0) + (i === nx - 1 ? 1 : 0) + (j === 0 ? 1 : 0) + (j === ny - 1 ? 1 : 0));
  }
  let H1 = new Float32Array(N);
  let H2 = new Float32Array(N);
  const flux = new Float32Array(N);
  const march = (S: number) => {
    H2.set(H);
    H1.set(H);
    for (let q = 1; q <= S; q++) {
      flux.fill(0);
      for (let n = 0; n < N; n++) {
        const Tn = T[n];
        let own = flux[n] - edge[n] * Tn;
        if (kx[n] > 0) { const e = kx[n] * (T[n + 1] - Tn); own += e; flux[n + 1] -= e; }
        if (ky[n] > 0) { const e = ky[n] * (T[n + nx] - Tn); own += e; flux[n + nx] -= e; }
        flux[n] = own;
      }
      const mu = q === 1 ? 1 : (2 * q - 1) / q;
      const nu = q === 1 ? 0 : (1 - q) / q;
      const f = mu * dt;
      for (let n = 0; n < N; n++) {
        const v = mu * H1[n] + nu * H2[n] + f * flux[n];
        H2[n] = v; // becomes the newest one after the exchange
        T[n] = metal[n] ? temp(v) : v / cap[n];
      }
      [H1, H2] = [H2, H1];
    }
    H.set(H1);
    t += ((S * S + S) / 2) * dt;
  };
  while (t < tEnd && step < 2000) {
    march(step < 6 ? 3 : t < 12 ? 5 : 9);
    step++;
    if (beta > 0) feed();
    if (tEnd === Infinity && !cells.some((n) => m[n] > 0.3 && T[n] > T_SOL + 0.002)) { tSolid = t; tEnd = t * (1 + (o.after ?? 0.25)); }
    if (t - snap[snap.length - 1].t >= gap) { keep(); gap = Math.max(1.2, 0.09 * t); }
  }
  if (!tSolid) tSolid = t;
  keep();

  // ── states between the kept ones, the metal carried on beyond its edge
  /** Time at the share u: the front moves about evenly. */
  const time = (u: number) => t * clamp(u, 0, 1) ** 1.7;
  const share = (s: number) => clamp(s / t, 0, 1) ** (1 / 1.7);
  const rim: [number, number[]][] = [];
  {
    let known = metal.slice();
    for (let pass = 0; pass < 2; pass++) {
      const add: number[] = [];
      for (let n = 0; n < N; n++) {
        if (known[n]) continue;
        const i = n % nx;
        const from = [i > 0 ? n - 1 : -1, i < nx - 1 ? n + 1 : -1, n - nx, n + nx, i > 0 ? n - nx - 1 : -1, i < nx - 1 ? n - nx + 1 : -1, i > 0 ? n + nx - 1 : -1, i < nx - 1 ? n + nx + 1 : -1].filter((q) => q >= 0 && q < N && known[q]);
        if (from.length) { rim.push([n, from]); add.push(n); }
      }
      known = known.slice();
      add.forEach((n) => (known[n] = 1));
    }
  }
  const between = (u: number): Frozen => {
    const s = time(u);
    let q = 1;
    while (q < snap.length - 1 && snap[q].t < s) q++;
    const [a, b] = [snap[q - 1], snap[q]];
    const f = clamp((s - a.t) / Math.max(1e-9, b.t - a.t), 0, 1);
    const heat = new Float32Array(N);
    const mm = new Float32Array(N);
    for (let n = 0; n < N; n++) {
      heat[n] = lerp(a.T[n], b.T[n], f);
      mm[n] = lerp(a.m[n], b.m[n], f);
    }
    const Tm = heat.slice();
    for (let n = 0; n < N; n++) if (!metal[n]) Tm[n] = 0;
    for (const [n, from] of rim) {
      let [ts, ms] = [0, 0];
      for (const c of from) { ts += Tm[c]; ms += mm[c]; }
      Tm[n] = ts / from.length;
      mm[n] = ms / from.length;
    }
    return { T: Tm, heat, m: mm };
  };
  let last: { u: number; s: Frozen } | undefined;
  const at = (u: number) => (last?.u === u ? last.s : (last = { u, s: between(u) }).s);

  // ── time at which every cell became solid, then the crystals: from the wall against the flow of heat
  const when = new Float32Array(N).fill(-1);
  for (const n of cells) {
    for (let q = 1; q < snap.length; q++) if (snap[q].T[n] <= T_SOL) {
      const [a, b] = [snap[q - 1], snap[q]];
      when[n] = lerp(a.t, b.t, clamp((a.T[n] - T_SOL) / Math.max(1e-9, a.T[n] - b.T[n]), 0, 1));
      break;
    }
    if (when[n] < 0) when[n] = t;
  }
  const full = snap[snap.length - 1].m;
  const grains: { p: Pt; u: number }[][] = [];
  const used = new Uint8Array(N);
  const val = (x: number, y: number): number => {
    const fx = (x - o.x0) / d - 0.5;
    const fy = (y - o.y0) / d - 0.5;
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return -1;
    const n = j * nx + i;
    if (!metal[n] || !metal[n + 1] || !metal[n + nx] || !metal[n + nx + 1]) return -1;
    const [a, b] = [fx - i, fy - j];
    return (1 - b) * ((1 - a) * when[n] + a * when[n + 1]) + b * ((1 - a) * when[n + nx] + a * when[n + nx + 1]);
  };
  const seeds = [...o.metal, ...(o.cores ?? [])].flatMap((loop, li) =>
    loop.flatMap((a, i) => {
      if (o.air?.some((q) => inside(q, a.x, a.y))) return []; // gas does not chill
      const b = loop[(i + 1) % loop.length];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const c = Math.floor(L / 5.5 + hash(i, li));
      return Array.from({ length: c }, (_, q) => { const s = (q + 0.5 + 0.7 * (hash(q, i + 7 * li) - 0.5)) / c; return { x: lerp(a.x, b.x, s), y: lerp(a.y, b.y, s), nx: (b.y - a.y) / L, ny: -(b.x - a.x) / L }; });
    }),
  );
  for (const s of seeds) {
    const sg = val(s.x + 2.2 * d * s.nx, s.y + 2.2 * d * s.ny) > 0 ? 1 : -1;
    let [x, y] = [s.x + sg * 1.6 * d * s.nx, s.y + sg * 1.6 * d * s.ny];
    if (val(x, y) < 0) continue;
    const pts = [{ p: { x: s.x, y: s.y }, u: 0 }];
    const own: number[] = [];
    let [dx, dy] = [sg * s.nx, sg * s.ny];
    for (let q = 0; q < 200; q++) {
      const v = val(x, y);
      if (v < 0) break;
      const c = Math.floor((y - o.y0) / d) * nx + Math.floor((x - o.x0) / d);
      if ((used[c] && !own.includes(c)) || full[c] < 0.6) break;
      own.push(c);
      pts.push({ p: { x, y }, u: share(v) });
      const e = 1.2 * d;
      const [gx, gy] = [val(x + e, y) - val(x - e, y), val(x, y + e) - val(x, y - e)];
      const G = Math.hypot(gx, gy);
      if (G < 1e-3 * t || val(x + e, y) < 0 || val(x - e, y) < 0 || val(x, y + e) < 0 || val(x, y - e) < 0) { if (pts.length > 3) break; x += sg * 0.8 * d * s.nx; y += sg * 0.8 * d * s.ny; continue; }
      if (gx * dx + gy * dy < 0.6 * G) break; // the crystals from the other side stand here
      [dx, dy] = [gx / G, gy / G];
      x += 0.8 * d * dx;
      y += 0.8 * d * dy;
    }
    own.forEach((c) => (used[c] = 1));
    if (pts.length > 4) grains.push(pts);
  }

  return {
    g,
    metal,
    uSolid: share(tSolid),
    at,
    when: (x, y) => {
      const v = val(x, y);
      return v < 0 ? -1 : share(v);
    },
    solid: (u, region) => {
      const s = at(u);
      let [a, b] = [0, 0];
      for (const n of cells) {
        if (region && !inside(region, o.x0 + ((n % nx) + 0.5) * d, o.y0 + (Math.floor(n / nx) + 0.5) * d)) continue;
        if (s.m[n] < 0.5) continue; // cavity
        b++;
        a += solidShare(s.heat[n]);
      }
      return b ? a / b : 0;
    },
    grains,
    shrunk: shrunk * d * d,
  };
}

/** Smooth outlines of the region with T > level. */
export const isotherm = (z: Frozen, f: Freeze, level: number): Pt[][] => contour(z.T, f.g, level).map((q) => rounded(q));
/** Mould hotter than the level. */
export const warm = (z: Frozen, f: Freeze, level: number): Pt[][] => contour(z.heat, f.g, level).map((q) => rounded(q));
/** Outlines of the cavities: metal that is missing. */
export const cavities = (z: Frozen, f: Freeze): Pt[][] => {
  const e = new Float32Array(z.m.length);
  for (let n = 0; n < e.length; n++) e[n] = 1 - z.m[n];
  return contour(e, f.g, 0.5).map((q) => rounded(q));
};
