/**
 * How the melt runs into the mould: free-surface flow in plan (shallow water, staggered grid after Stelling & Duinmeijer)
 * with bed steps, dry ground, walls, cores and ceilings, fed by the jet from the gate. The volume poured is exact at any
 * time. Lengths in mm, times in s; z is the height above the parting plane, y the depth from the section plane (the flow
 * is symmetric about it, only y ≥ 0 is computed). Self-contained: no imports.
 */

const G = 9810; // mm/s²

export interface PourGeometry {
  /** Extent of the plan: x0..x1 along the section, half depth. */
  x0: number;
  x1: number;
  depth: number;
  /** Floor and ceiling of the cavity at a point; undefined = mould or core. */
  at: (x: number, y: number) => { floor: number; ceil: number } | undefined;
  /** Gate: x of its opening, half width, heights of its lower and upper edge. */
  gate: { x: number; half: number; z0: number; z1: number };
  /** First obstacle in front of the gate (core or far wall): the jet does not get beyond it. */
  stop: number;
  /** Pouring time and flow rate of the calculation. */
  tFill: number;
  Q: number;
  /** Speed in the choke: the metal cannot leave the gate faster. */
  vMax: number;
  /** Instead of the gate: metal that enters from above or below at x within the radius r, with the speed w. */
  inlet?: { x: number; r: number; w: number };
}

/** Path of the jet between gate and landing: centre line and thickness, from the gate downwards. */
export interface Jet {
  x: number;
  z: number;
  /** Thickness across the path and half width in depth. */
  t: number;
  half: number;
}

export interface Drop {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface PourState {
  /** Height of the free surface at (x, y), clipped to floor and ceiling; dry places give the floor. */
  level: (x: number, y: number) => number;
  /** Depth of the metal at (x, y). */
  depth: (x: number, y: number) => number;
  jet: Jet[];
  drops: Drop[];
  /** Volume on the ground and in the air, mm³ (whole mould). */
  volume: number;
}

export interface Pour {
  /** State after the fraction f of the pouring time. */
  state: (f: number) => PourState;
  /** Volume of the full mould as the grid sees it, mm³. */
  total: number;
  /** Time at which the metal first reaches the end of the cavity, s. */
  dx: number;
  frames: number;
}

const FRAMES = 240;
/** Cell updates allowed per pouring: about 0.1 s of computing. */
const BUDGET = 1.6e6;
/** Share of the speed that survives the impact on the floor, and in a jet that is drowned in the melt. */
const KEEP = 0.62;
const DROWNED = 0.22;

/** Deterministic noise 0..1. */
const rnd = (i: number, k: number): number => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const lim = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export function simulatePour(g: PourGeometry): Pour {
  const { gate, inlet } = g;
  const T = g.tFill;
  // ── jet: the metal leaves the gate with Q / A; a weak flow does not fill the gate (critical depth)
  const qw = g.Q / (2 * gate.half);
  const tj = Math.min(gate.z1 - gate.z0, Math.cbrt((qw * qw) / G));
  const ug = inlet ? Math.max(60, Math.min(inlet.w, 4500)) : Math.max(60, Math.min(qw / Math.max(1e-6, tj), g.vMax, 4500));
  const wide = Math.min(1.6, qw / tj / ug); // a slower stream is broader
  const zj = gate.z0 + tj / 2;

  // ── grid
  const L = g.x1 - g.x0;
  let high = 1; // height of the cavity between gate and first obstacle
  for (let i = 1; i < 24; i++) { const q = g.at(gate.x + ((g.stop - gate.x) * i) / 24, 0); if (q) high = Math.max(high, Math.min(q.ceil, 0.5 * (q.ceil + q.floor) + Math.abs(q.floor)) - q.floor); }
  const speed = ug + Math.sqrt(G * high);
  const Tdyn = Math.min(T, (16 * L) / Math.max(0.35 * ug, Math.sqrt(G * high * 0.3)));
  const dx = lim(Math.cbrt((L * g.depth * Tdyn * speed) / (0.35 * BUDGET)), L / 110, L / 26);
  const nx = Math.max(8, Math.round(L / dx));
  const ny = Math.max(3, Math.round(g.depth / dx));
  const hx = L / nx;
  const hy = g.depth / ny;
  const N = nx * ny;
  const b = new Float64Array(N);
  const H = new Float64Array(N);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = g.at(g.x0 + (i + 0.5) * hx, (j + 0.5) * hy);
    b[j * nx + i] = q ? q.floor : 0;
    H[j * nx + i] = q ? Math.max(0, q.ceil - q.floor) : 0;
  }
  const area = hx * hy;
  let total = 0;
  for (let n = 0; n < N; n++) total += H[n];
  total *= area; // half mould
  const Q = total / T;
  const h = new Float64Array(N);
  const U = new Float64Array((nx + 1) * ny);
  const V = new Float64Array(nx * (ny + 1));
  const qU = new Float64Array((nx + 1) * ny);
  const qV = new Float64Array(nx * (ny + 1));
  const U2 = new Float64Array(U.length);
  const V2 = new Float64Array(V.length);
  const over = new Float64Array(N);
  const DRY = 1e-3 * high;
  // liquid metal has a high surface tension: its edge is a few mm thick before it creeps on
  const FAT = Math.min(3, 0.1 * high);
  const CF = 0.014;
  const EDDY = 0.08;

  const cellX = (x: number) => lim(Math.floor((x - g.x0) / hx), 0, nx - 1);
  /** Landing point and time of flight for the present surface. */
  const landing = () => {
    if (inlet) return { x: inlet.x, t: 0 };
    let x = gate.x;
    let t = 0;
    const step = hx * 0.25;
    for (let k = 0; k < 4 * nx; k++) {
      const nxt = x + step;
      if (nxt > g.stop - 0.5 * hx) break;
      const i = cellX(nxt);
      const tt = (nxt - gate.x) / ug;
      const z = zj - 0.5 * G * tt * tt;
      const s = H[i] > 0 ? b[i] + h[i] : Infinity;
      if (z <= s && k > 0) break;
      x = nxt;
      t = tt;
    }
    return { x, t };
  };

  const rec = Array.from({ length: FRAMES + 1 }, () => new Float32Array(N));
  const flight = new Float64Array(FRAMES + 1);
  let stored = 0; // volume on the ground (half mould)
  let t = 0;
  let next = 1;
  let hit = -1; // time at which the front reaches the far end
  const iEnd = cellX(g.stop - 1.2 * hx);

  /** Mass above the ceiling moves on to the neighbours, then to the free surface that is connected. */
  const relieve = () => {
    let rest = 0;
    for (let pass = 0; pass < 6; pass++) {
      rest = 0;
      for (let n = 0; n < N; n++) { const e = h[n] - H[n]; over[n] = e > 0 && H[n] > 0 ? e : 0; if (over[n]) rest += over[n]; }
      if (rest < 1e-9) return;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const n = j * nx + i;
        const e = over[n];
        if (!e) continue;
        const z = b[n] + H[n];
        let k = 0;
        const ok = (m: number) => H[m] > 0 && h[m] < H[m] && b[m] < z;
        const [l, r, d, u] = [i > 0 && ok(n - 1), i < nx - 1 && ok(n + 1), j > 0 && ok(n - nx), j < ny - 1 && ok(n + nx)];
        k = +l + +r + +d + +u;
        if (!k) continue;
        h[n] -= e;
        if (l) h[n - 1] += e / k;
        if (r) h[n + 1] += e / k;
        if (d) h[n - nx] += e / k;
        if (u) h[n + nx] += e / k;
      }
    }
    rest = 0;
    for (let n = 0; n < N; n++) if (h[n] > H[n]) { rest += h[n] - H[n]; h[n] = H[n]; }
    for (let pass = 0; pass < 12 && rest > 1e-9; pass++) {
      // lowest free surfaces first: the metal rises where it is not yet up to the level
      let k = 0;
      const wet = pass < 8;
      for (let n = 0; n < N; n++) if (h[n] < H[n] && (!wet || h[n] > DRY)) k++;
      if (!k) continue;
      const add = rest / k;
      for (let n = 0; n < N; n++) if (h[n] < H[n] && (!wet || h[n] > DRY)) { const a = Math.min(add, H[n] - h[n]); h[n] += a; rest -= a; }
    }
  };

  /** Puts the volume dv (half mould) at the landing point, with the momentum of the jet. */
  const pourIn = (dv: number, at: { x: number; t: number }) => {
    if (dv <= 0) return;
    if (inlet) {
      // spreads to all sides from the place where it enters
      const list: number[] = [];
      for (let grow = 1; !list.length && grow < 40; grow++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (H[j * nx + i] > 0 && Math.hypot(g.x0 + (i + 0.5) * hx - inlet.x, (j + 0.5) * hy) <= Math.max(inlet.r, 0.8 * hx) * grow) list.push(j * nx + i);
      const dh = dv / area / list.length;
      for (const n of list) {
        const j = Math.floor(n / nx);
        const i = n - j * nx;
        const mix = dh / (h[n] + dh);
        const f = j * (nx + 1) + i;
        const push = 0.7 * ug;
        const dir = (x: number) => lim((x - inlet.x) / Math.max(inlet.r, hx), -1, 1);
        if (i + 1 < nx && H[n + 1] > 0) U[f + 1] += mix * (push * dir(g.x0 + (i + 1) * hx) - U[f + 1]);
        if (i > 0 && H[n - 1] > 0) U[f] += mix * (push * dir(g.x0 + i * hx) - U[f]);
        if (j + 1 < ny && H[n + nx] > 0) V[n + nx] += mix * (push * Math.min(1, ((j + 1) * hy) / Math.max(inlet.r, hy)) - V[n + nx]);
        h[n] += dh;
      }
      stored += dv;
      return;
    }
    const i0 = cellX(at.x);
    const rx = Math.max(1, Math.round(tj / hx));
    const ry = Math.max(1, Math.round((gate.half * wide * (1 + at.t * 4)) / hy));
    const list: number[] = [];
    for (let j = 0; j < Math.min(ny, ry); j++) for (let i = Math.max(0, i0 - rx + 1); i <= Math.min(nx - 1, i0 + (rx > 1 ? 1 : 0)); i++) if (H[j * nx + i] > 0) list.push(j * nx + i);
    if (!list.length) for (let n = 0; n < N && list.length < ny; n++) if (H[n] > 0) list.push(n);
    const dh = dv / area / list.length;
    const wz = G * at.t; // speed of the fall: turned into spreading on the ground
    const ux = ug * (at.t > 0.004 ? KEEP : DROWNED);
    for (const n of list) {
      const j = Math.floor(n / nx);
      const i = n - j * nx;
      const mix = dh / (h[n] + dh);
      const f = j * (nx + 1) + i;
      if (i + 1 < nx && H[n + 1] > 0) U[f + 1] += mix * (ux + 0.25 * wz - U[f + 1]);
      if (i > 0 && H[n - 1] > 0) U[f] += mix * (ux * 0.5 - 0.4 * wz - U[f]);
      if (j + 1 < ny && H[n + nx] > 0) V[n + nx] += mix * ((0.6 * wz + 0.25 * ux) * ((j + 1) / ry) - V[n + nx]);
      h[n] += dh;
    }
    stored += dv;
  };

  /** Stores a state; the ripple from cell to cell is smoothed for the eye (between neighbours on the same floor). */
  const record = (k: number) => {
    const r = rec[k];
    for (let n = 0; n < N; n++) r[n] = h[n];
    for (let pass = 0; pass < 2; pass++) for (const [step, count, stride] of [[1, nx, nx], [nx, ny, 1]] as const) {
      for (let line = 0; line < (step === 1 ? ny : nx); line++) {
        let last = 0;
        for (let i = 0; i + 1 < count; i++) {
          const n = line * stride + i * step;
          const m = n + step;
          // exchange between two cells keeps the volume
          let e = 0;
          if (r[n] > DRY && r[m] > DRY && Math.abs(b[n] - b[m]) < 0.02 * high && r[n] < H[n] && r[m] < H[m]) e = 0.22 * (r[n] - r[m]);
          r[n] += last - e;
          last = e;
        }
        r[line * stride + (count - 1) * step] += last;
      }
    }
  };

  const step = (dt: number) => {
    // momentum along x
    for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) {
      const r = j * nx + i;
      const l = r - 1;
      const f = j * (nx + 1) + i;
      if (!(H[l] > 0 && H[r] > 0) || (h[l] <= DRY && h[r] <= DRY)) { U2[f] = 0; continue; }
      const zb = b[l] > b[r] ? b[l] : b[r];
      const zl = b[l] + h[l];
      const zr = b[r] + h[r];
      const top = zl > zr ? zl : zr;
      const hf = top - zb;
      const u = U[f];
      if (hf <= DRY || (hf < FAT && Math.abs(u) < 300 && (h[l] <= DRY || h[r] <= DRY))) { U2[f] = 0; continue; }
      const hb = Math.max(DRY, 0.5 * (h[l] + h[r]));
      const qr = 0.5 * (qU[f] + qU[f + 1]);
      const ql = 0.5 * (qU[f - 1] + qU[f]);
      const qt = 0.5 * (qV[l + nx] + qV[r + nx]);
      const qb = 0.5 * (qV[l] + qV[r]);
      const ut = j + 1 < ny ? U[f + nx + 1] : u;
      const ub = j > 0 ? U[f - nx - 1] : u;
      const adv = (qr * ((qr > 0 ? u : U[f + 1]) - u) - ql * ((ql > 0 ? U[f - 1] : u) - u)) / (hx * hb) + (qt * ((qt > 0 ? u : ut) - u) - qb * ((qb > 0 ? ub : u) - u)) / (hy * hb);
      const grad = ((zr > zb ? zr : zb) - (zl > zb ? zl : zb)) / hx;
      const visc = EDDY * (Math.abs(u) + 200) * ((U[f + 1] + U[f - 1] - 2 * u) / hx + (ut + ub - 2 * u) / hy);
      U2[f] = (u - dt * (adv + G * grad - visc)) / (1 + (dt * CF * Math.abs(u)) / hf);
    }
    for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
      const r = j * nx + i;
      const l = r - nx;
      if (!(H[l] > 0 && H[r] > 0) || (h[l] <= DRY && h[r] <= DRY)) { V2[r] = 0; continue; }
      const zb = b[l] > b[r] ? b[l] : b[r];
      const zl = b[l] + h[l];
      const zr = b[r] + h[r];
      const hf = (zl > zr ? zl : zr) - zb;
      const v = V[r];
      if (hf <= DRY || (hf < FAT && Math.abs(v) < 300 && (h[l] <= DRY || h[r] <= DRY))) { V2[r] = 0; continue; }
      const hb = Math.max(DRY, 0.5 * (h[l] + h[r]));
      const qr = 0.5 * (qV[r] + qV[r + nx]);
      const ql = 0.5 * (qV[l] + qV[r]);
      const fx = j * (nx + 1) + i;
      const qt = 0.5 * (qU[fx + 1] + qU[fx - nx]);
      const qb = 0.5 * (qU[fx] + qU[fx - nx - 1]);
      const vt = i + 1 < nx ? V[r + 1] : v;
      const vb = i > 0 ? V[r - 1] : v;
      const vn = V[r + nx];
      const adv = (qr * ((qr > 0 ? v : vn) - v) - ql * ((ql > 0 ? V[l] : v) - v)) / (hy * hb) + (qt * ((qt > 0 ? v : vt) - v) - qb * ((qb > 0 ? vb : v) - v)) / (hx * hb);
      const grad = ((zr > zb ? zr : zb) - (zl > zb ? zl : zb)) / hy;
      const visc = EDDY * (Math.abs(v) + 200) * ((vn + V[l] - 2 * v) / hy + (vt + vb - 2 * v) / hx);
      V2[r] = (v - dt * (adv + G * grad - visc)) / (1 + (dt * CF * Math.abs(v)) / hf);
    }
    // discharge with the depth upstream, limited to what a cell holds
    const cap = 0.24;
    for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) {
      const r = j * nx + i;
      const l = r - 1;
      const f = j * (nx + 1) + i;
      const u = lim(U2[f], -6000, 6000);
      U[f] = u;
      if (!u) { qU[f] = 0; continue; }
      const zb = b[l] > b[r] ? b[l] : b[r];
      const s = u > 0 ? l : r;
      const hf = Math.max(0, Math.min(b[s] + h[s], b[s] + H[s]) - zb);
      qU[f] = Math.sign(u) * Math.min(Math.abs(u) * hf, (cap * h[s] * hx) / dt);
    }
    for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
      const r = j * nx + i;
      const l = r - nx;
      const v = lim(V2[r], -6000, 6000);
      V[r] = v;
      if (!v) { qV[r] = 0; continue; }
      const zb = b[l] > b[r] ? b[l] : b[r];
      const s = v > 0 ? l : r;
      const hf = Math.max(0, Math.min(b[s] + h[s], b[s] + H[s]) - zb);
      qV[r] = Math.sign(v) * Math.min(Math.abs(v) * hf, (cap * h[s] * hy) / dt);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n = j * nx + i;
      const f = j * (nx + 1) + i;
      h[n] += dt * ((qU[f] - qU[f + 1]) / hx + (qV[n] - qV[n + nx]) / hy);
    }
  };

  // ── run
  const dtF = T / FRAMES;
  for (let guard = 0; guard < 60000 && next <= FRAMES && t < Tdyn; guard++) {
    let s = ug;
    for (let n = 0; n < N; n++) if (h[n] > DRY) { const w = Math.abs(U[Math.floor(n / nx) * (nx + 1) + (n % nx)]) + Math.sqrt(G * h[n]); if (w > s) s = w; }
    const dt = Math.min((0.36 * Math.min(hx, hy)) / s, next * dtF - t + 1e-12);
    step(dt);
    t += dt;
    const at = landing();
    pourIn(Q * t - Q * Math.min(t, at.t) - stored, at);
    relieve();
    if (hit < 0 && h[iEnd] > FAT) hit = t;
    if (t >= next * dtF - 1e-9) { flight[next] = at.t; record(next); next++; }
  }
  // long pourings: the waves die down, the level follows the poured volume
  if (next <= FRAMES) {
    const wave = Float64Array.from(h);
    const from = next - 1;
    /** Still surface that holds the volume v. */
    const still = (v: number, out: Float64Array) => {
      let [lo, hi] = [Infinity, -Infinity];
      for (let n = 0; n < N; n++) if (H[n] > 0) { lo = Math.min(lo, b[n]); hi = Math.max(hi, b[n] + H[n]); }
      for (let k = 0; k < 44; k++) {
        const m = (lo + hi) / 2;
        let s = 0;
        for (let n = 0; n < N; n++) s += lim(m - b[n], 0, H[n]);
        if (s * area < v) lo = m; else hi = m;
      }
      for (let n = 0; n < N; n++) out[n] = lim((lo + hi) / 2 - b[n], 0, H[n]);
    };
    const s0 = new Float64Array(N);
    still(stored, s0);
    const s1 = new Float64Array(N);
    for (; next <= FRAMES; next++) {
      const at = landing();
      const v = Q * (next * dtF - Math.min(next * dtF, at.t));
      still(v, s1);
      const w = Math.exp(-(next - from) / 9);
      const ph = (next - from) * 0.55;
      for (let n = 0; n < N; n++) {
        const i = n % nx;
        const rip = 0.012 * high * Math.sin((i / nx) * 17 - ph) * Math.min(1, s1[n] / (0.2 * high + 1e-9));
        h[n] = s1[n] > 0 ? lim(s1[n] + w * (wave[n] - s0[n]) + (s1[n] < H[n] ? rip : 0), 0, H[n]) : 0;
      }
      flight[next] = at.t;
      stored = v;
      record(next);
    }
  }
  // the pouring ends with the full mould
  rec[FRAMES].set(H);
  flight[FRAMES] = 0;

  // ── read-out
  const frameAt = (f: number) => {
    const s = lim(f, 0, 1) * FRAMES;
    const k = Math.min(FRAMES - 1, Math.floor(s));
    return { k, w: s - k };
  };
  const state = (f: number): PourState => {
    const { k, w } = frameAt(f);
    const [A, B] = [rec[k], rec[k + 1]];
    const now = f * T;
    const get = (i: number, j: number) => A[j * nx + i] + (B[j * nx + i] - A[j * nx + i]) * w;
    /** Depth between the cell centres; cells of the mould and cells with another floor do not take part. */
    const depthAt = (x: number, y: number): number => {
      const q = g.at(x, y);
      if (!q) return 0;
      const gx = lim((x - g.x0) / hx - 0.5, 0, nx - 1);
      const gy = lim(Math.abs(y) / hy - 0.5, 0, ny - 1);
      const [i, j] = [Math.min(nx - 2, Math.floor(gx)), Math.min(ny - 2, Math.floor(gy))];
      let [sum, wt, wet, deep] = [0, 0, 0, 0];
      const tol = 0.45 * high;
      for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const n = (j + dj) * nx + i + di;
        if (!(H[n] > 0) || Math.abs(b[n] - q.floor) > tol) continue;
        const v = (di ? gx - i : 1 - gx + i) * (dj ? gy - j : 1 - gy + j);
        const d = get(i + di, j + dj);
        wt += v;
        if (d > DRY) { sum += v * (b[n] + d); wet += v; if (d > deep) deep = d; }
      }
      if (wet < 1e-6) return 0;
      const full = sum / wet - q.floor;
      // the edge of the metal is a round nose, not a wedge (surface tension)
      const u = wet / wt;
      return lim(u > 0.999 ? full : Math.min(full, deep) * Math.sqrt(Math.max(0, 1 - (1 - u) ** 2)), 0, q.ceil - q.floor);
    };
    // jet: free fall from the gate to the surface
    const tl = flight[k] + (flight[k + 1] - flight[k]) * w;
    const len = Math.min(tl, now);
    const jet: Jet[] = [];
    if (len > 0.006 && f < 1) for (let s = 0; s <= 16; s++) {
      const u = (len * s) / 16;
      const vz = G * u;
      const v = Math.hypot(ug, vz);
      const half = gate.half * wide * (1 + 1.2 * u);
      const nose = len < tl - 1e-6 ? Math.sqrt(Math.max(0.02, 1 - Math.max(0, (s - 12) / 4) ** 2)) : 1;
      jet.push({ x: gate.x + ug * u, z: zj - 0.5 * G * u * u, t: ((tj * ug) / v) * ((gate.half * wide) / half) * nose, half: half * nose });
    }
    // a jet that strikes a wall or a core runs down on it
    if (jet.length && len >= tl - 1e-6 && now > tl) {
      const e = jet[jet.length - 1];
      const q = g.at(lim(e.x, g.x0, g.stop - 0.6 * hx), 0);
      const gap = q ? e.z - e.t / 2 - (q.floor + depthAt(lim(e.x, g.x0, g.stop - 0.6 * hx), 0)) : 0;
      if (gap > 0.15 * tj) {
        const run = Math.min(gap + e.t / 2, 0.4 * ug * (now - tl) + 0.5 * G * (now - tl) ** 2);
        const [x0, t0, w0] = [e.x, e.t, e.half];
        for (let i = 1; i <= 7; i++) {
          const v = i / 7;
          jet.push({ x: x0 + (g.stop - 0.35 * t0 - x0) * Math.min(1, v * 1.6), z: e.z - run * v, t: t0 * (1 - 0.35 * v), half: w0 * (1 + 0.7 * v) });
        }
      }
    }
    // spray: thrown up where the jet strikes and where the front hits the far wall
    const drops: Drop[] = [];
    if (inlet && inlet.w < 500) return done();
    const put = (x: number, y: number, z: number, r: number) => {
      const q = g.at(x, y);
      if (!q || z > q.ceil - r || z < q.floor + Math.max(r, depthAt(x, y) - r * 0.3)) return;
      drops.push({ x, y, z, r });
    };
    const size = lim(0.012 * L, 0.5, 4);
    const xl = inlet ? inlet.x : gate.x + ug * tl;
    if (inlet && f < 0.97) for (let i = 0; i < 16; i++) {
      const life = 0.07 + 0.09 * rnd(i, 1);
      const turn = now / life + rnd(i, 2);
      const age = (turn % 1) * life;
      if (now < age) continue;
      const n = Math.floor(turn) + i * 31;
      const [a, out, up] = [2 * Math.PI * rnd(n, 3), (0.15 + 0.35 * rnd(n, 4)) * inlet.w, (0.2 + 0.35 * rnd(n, 5)) * inlet.w];
      const q = g.at(inlet.x, 0);
      if (!q) break;
      const r = inlet.r + out * age;
      put(inlet.x + r * Math.cos(a), r * Math.sin(a), q.floor + depthAt(inlet.x, 0) + up * age - 0.5 * G * age * age, size * (0.35 + 0.65 * rnd(n, 6)));
    }
    if (!inlet && f < 0.97 && tl > 0.012 && now > tl) for (let i = 0; i < 22; i++) {
      const life = 0.05 + 0.09 * rnd(i, 1);
      const age = (((now - tl) / life + rnd(i, 2)) % 1) * life;
      const born = now - age;
      if (born < tl) continue;
      const n = Math.floor((now - tl) / life + rnd(i, 2)) + i * 31;
      const up = (0.25 + 0.6 * rnd(n, 3)) * Math.min(900, 0.35 * ug + 0.8 * G * tl);
      const q = g.at(lim(xl, g.x0, g.stop - 0.01), 0);
      if (!q) continue;
      const z0 = q.floor + depthAt(xl, 0);
      put(xl + (rnd(n, 4) * 0.9 - 0.25) * ug * 0.7 * age, (rnd(n, 5) - 0.5) * 900 * age, z0 + up * age - 0.5 * G * age * age, size * (0.35 + 0.65 * rnd(n, 6)) * Math.min(1, tl / 0.03));
    }
    if (!inlet && hit > 0 && now > hit && now < hit + 0.32) for (let i = 0; i < 26; i++) {
      const age = now - hit - 0.1 * rnd(i, 11);
      if (age < 0) continue;
      const up = (0.3 + 0.7 * rnd(i, 12)) * Math.min(1500, ug * 0.75);
      const q = g.at(g.stop - 1.5 * hx, 0);
      if (!q) break;
      put(g.stop - hx - (0.1 + 0.9 * rnd(i, 13)) * ug * 0.45 * age, (rnd(i, 14) - 0.5) * (0.9 * g.depth + 500 * age), q.floor + 0.3 * high * rnd(i, 15) + up * age - 0.5 * G * age * age, size * (0.35 + 0.75 * rnd(i, 16)));
    }
    return done();

    function done(): PourState {
      let vol = 0;
      for (let n = 0; n < N; n++) vol += A[n] + (B[n] - A[n]) * w;
      return {
        level: (x, y) => { const q = g.at(x, y); return q ? q.floor + depthAt(x, y) : NaN; },
        depth: depthAt,
        jet,
        drops,
        volume: 2 * (vol * area + Q * len),
      };
    }
  };
  return { state, total: 2 * total, dx: hx, frames: FRAMES };
}
