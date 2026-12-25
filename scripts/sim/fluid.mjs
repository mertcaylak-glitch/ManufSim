/**
 * Free-surface flow of a liquid in a cavity given by its section: material point method (MLS-MPM), pressure from the
 * density on the grid (stiff liquid, no tension), viscosity, body forces. Lengths are px of the drawing, y down. Runs
 * offline; the outlines of the liquid are written to a data file and played back by the app.
 *
 * o.cavity     outline of the space open to the liquid; it may reach above the mould where the stream falls in
 * o.cores      solid bodies in the cavity
 * o.dx         cell size, px
 * o.inlet      { box: [x0, y0, x1, y1], v: [vx, vy] } cells per time unit; the metal enters here until `o.area` is reached
 * o.area       px² of liquid
 * o.g          gravity, cells / time²
 * o.turn       angular speed of a frame turning about the origin of the drawing (centrifugal and Coriolis force)
 * o.spin       centrifugal acceleration per cell of radius x about a vertical axis x = 0
 * o.visc       cells² per time unit
 * o.stick      wall friction: rate at which the liquid at a wall is braked, per time unit (0 = slips)
 * o.drag       braking of the whole section per time unit: a melt between two close mould faces, which spreads from the
 *              gate instead of shooting across the cavity
 * o.calm       the same once the filling has ended: the liquid comes to rest
 * o.axi        axisymmetric about x = 0 (radius = x)
 * o.settle     time after the end of the filling, share of the filling time
 * o.frames
 */
const crossings = (loops, x, y) => {
  let s = false;
  for (const pts of loops) for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = [pts[i], pts[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) s = !s;
  }
  return s;
};
const distance = (loops, x, y) => {
  let d = Infinity;
  for (const pts of loops) for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j];
    const [bx, by] = [pts[i][0] - ax, pts[i][1] - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1e-9)));
    d = Math.min(d, Math.hypot(ax + t * bx - x, ay + t * by - y));
  }
  return d;
};

export function flow(o) {
  const dx = o.dx;
  const pad = 3;
  const all = o.cavity;
  const [bx0, by0, bx1, by1] = [Math.min(...all.map((q) => q[0])), Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[0])), Math.max(...all.map((q) => q[1]))];
  const [ox, oy] = [bx0 - pad * dx, by0 - pad * dx];
  const nx = Math.ceil((bx1 - bx0) / dx) + 1 + 2 * pad;
  const ny = Math.ceil((by1 - by0) / dx) + 1 + 2 * pad;
  const N = nx * ny;
  const loops = [o.cavity, ...(o.cores ?? [])];
  // distance to the wall (positive in the open space) and wall normals at the nodes
  const sd = new Float64Array(N);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const [x, y] = [ox + i * dx, oy + j * dx];
    sd[j * nx + i] = distance(loops, x, y) * (crossings(loops, x, y) ? 1 : -1);
  }
  const nX = new Float64Array(N);
  const nY = new Float64Array(N);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const g = j * nx + i;
    const [a, b] = [sd[g + 1] - sd[g - 1], sd[g + nx] - sd[g - nx]];
    const L = Math.hypot(a, b) || 1;
    nX[g] = a / L; nY[g] = b / L;
  }
  const ppc = o.ppc ?? 2;
  const vol = 1 / (ppc * ppc);
  const s = 1 / ppc;
  const w = new Float64Array(6);
  const weights = (x, y) => {
    const a = x - Math.floor(x - 0.5);
    const b = y - Math.floor(y - 0.5);
    w[0] = 0.5 * (1.5 - a) * (1.5 - a); w[1] = 0.75 - (a - 1) * (a - 1); w[2] = 0.5 * (a - 0.5) * (a - 0.5);
    w[3] = 0.5 * (1.5 - b) * (1.5 - b); w[4] = 0.75 - (b - 1) * (b - 1); w[5] = 0.5 * (b - 0.5) * (b - 0.5);
  };
  const r0 = -ox / dx; // axis in cells
  const rad = (x) => (o.axi ? Math.max(0.25, x - r0) : 1);
  const splat = (f, x, y, m) => {
    weights(x, y);
    const i = Math.floor(x - 0.5);
    const j = Math.floor(y - 0.5);
    for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) f[(j + b) * nx + i + a] += w[a] * w[3 + b] * m;
  };
  // density a full cavity would have at the nodes: near a wall part of the kernel lies in the wall
  const full = new Float64Array(N);
  let room = 0;
  for (let y = s / 2; y < ny - 2; y += s) for (let x = s / 2; x < nx - 2; x += s) if (x > 1 && y > 1 && crossings(loops, ox + x * dx, oy + y * dx)) { splat(full, x, y, vol); room += vol * rad(x); }

  const area = o.area / dx / dx;
  const cap = Math.ceil((area / vol) * 1.05) + 400;
  const X = new Float64Array(2 * cap);
  const U = new Float64Array(2 * cap);
  const C = new Float64Array(4 * cap);
  const M = new Float64Array(cap); // mass per radian for axisymmetric flow
  let n = 0;
  let got = 0;
  const target = o.axi ? o.volume / dx ** 3 : area;
  const inl = o.inlet;
  const ib = [(inl.box[0] - ox) / dx, (inl.box[1] - oy) / dx, (inl.box[2] - ox) / dx, (inl.box[3] - oy) / dx];
  const speed = Math.hypot(...inl.v);
  const along = Math.abs(inl.v[0]) > Math.abs(inl.v[1]) ? 0 : 1; // axis of the inflow
  const back = inl.v[along] > 0 ? ib[along] : ib[along + 2];
  const [e0, e1] = along ? [ib[0], ib[2]] : [ib[1], ib[3]];
  const lanes = Math.max(1, Math.round((e1 - e0) * ppc));
  let Q = 0;
  for (let k = 0; k < lanes; k++) Q += ((e1 - e0) / lanes) * speed * (along ? rad(lerp(e0, e1, (k + 0.5) / lanes)) : 1);
  const tFill = target / Q;
  const total = tFill * (1 + (o.settle ?? 0.12));
  const vMax = o.vMax ?? 2.2;
  const c = (o.mach ?? 6.5) * vMax;
  const K = c * c / 7;
  const visc = o.visc ?? 0.02;
  const dt = Math.min(0.32 / (Math.sqrt(K) + vMax), 0.12 / Math.max(visc, 1e-6));
  const steps = Math.ceil(total / dt);
  const W = o.turn ?? 0;
  const S2 = o.spin ?? 0;
  const F = o.frames ?? 90;
  const frames = [];
  const gm = new Float64Array(N);
  const gx = new Float64Array(N);
  const gy = new Float64Array(N);
  const rho = new Float64Array(N);
  let since = 0;
  const slip = Math.exp(-(o.stick ?? 0.04) * dt);
  const creeps = [Math.exp(-(o.drag ?? 0) * dt), Math.exp(-((o.drag ?? 0) + (o.calm ?? 0)) * dt)];

  const snap = () => {
    // share of the open space filled by the liquid, at the nodes
    const f = new Float32Array(N);
    for (let p = 0; p < n; p++) splat(f, X[2 * p], X[2 * p + 1], vol);
    for (let g = 0; g < N; g++) f[g] = full[g] > 0.06 ? f[g] / full[g] : f[g] / 0.06;
    frames.push(f);
  };
  snap();
  for (let k = 0; k < steps; k++) {
    // inflow: rows of points at the back of the inlet
    if (got < target) {
      since += speed * dt;
      while (since >= s && n + lanes < cap) {
        since -= s;
        for (let l = 0; l < lanes && got < target; l++) {
          const e = lerp(e0, e1, (l + 0.5) / lanes);
          const b = back + Math.sign(inl.v[along]) * (since + s / 2);
          const [x, y] = along ? [e, b] : [b, e];
          X[2 * n] = x; X[2 * n + 1] = y; U[2 * n] = inl.v[0]; U[2 * n + 1] = inl.v[1];
          M[n] = (((e1 - e0) / lanes) * s) * rad(x);
          got += M[n];
          n++;
        }
      }
    }
    gm.fill(0); gx.fill(0); gy.fill(0); rho.fill(0);
    for (let p = 0; p < n; p++) splat(rho, X[2 * p], X[2 * p + 1], o.axi ? M[p] / rad(X[2 * p]) : vol);
    for (let g = 0; g < N; g++) if (rho[g] > 0) rho[g] /= Math.max(0.12, full[g]);
    for (let p = 0; p < n; p++) {
      const x = X[2 * p];
      const y = X[2 * p + 1];
      const i = Math.floor(x - 0.5);
      const j = Math.floor(y - 0.5);
      weights(x, y);
      let r = 0;
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) r += w[a] * w[3 + b] * rho[(j + b) * nx + i + a];
      const pr = r > 1 ? K * (r - 1) : 0;
      const m = M[p];
      const cxx = C[4 * p];
      const cxy = C[4 * p + 1];
      const cyx = C[4 * p + 2];
      const cyy = C[4 * p + 3];
      const f = -4 * dt * m;
      const sh = visc * (cxy + cyx);
      const axx = f * (-pr + 2 * visc * cxx) + m * cxx;
      const ayy = f * (-pr + 2 * visc * cyy) + m * cyy;
      const axy = f * sh + m * cxy;
      const ayx = f * sh + m * cyx;
      const hoop = o.axi ? (dt * m * pr) / rad(x) : 0;
      let bx = 0;
      let by = o.g ?? 0;
      if (W) { // rotating frame: centrifugal and Coriolis acceleration about the origin
        bx += W * W * (x + ox / dx) + 2 * W * U[2 * p + 1];
        by += W * W * (y + oy / dx) - 2 * W * U[2 * p];
      }
      if (S2) bx += S2 * (x + ox / dx);
      const ux = m * (U[2 * p] + dt * bx) + hoop;
      const uy = m * (U[2 * p + 1] + dt * by);
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
        const q = w[a] * w[3 + b];
        const g = (j + b) * nx + i + a;
        const ex = i + a - x;
        const ey = j + b - y;
        gm[g] += q * m;
        gx[g] += q * (ux + axx * ex + axy * ey);
        gy[g] += q * (uy + ayx * ex + ayy * ey);
      }
    }
    const creep = creeps[got < target ? 0 : 1];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const g = j * nx + i;
      if (gm[g] < 1e-12) continue;
      let vx = (gx[g] / gm[g]) * creep;
      let vy = (gy[g] / gm[g]) * creep;
      if (got < target && i >= ib[0] - 0.5 && i <= ib[2] + 0.5 && j >= ib[1] - 0.5 && j <= ib[3] + 0.5) { vx = inl.v[0]; vy = inl.v[1]; }
      else if (sd[g] <= 0.5 * dx) {
        const vn = vx * nX[g] + vy * nY[g];
        const keep = slip;
        const tx = (vx - vn * nX[g]) * keep;
        const ty = (vy - vn * nY[g]) * keep;
        const out = sd[g] <= 0 ? Math.max(0, vn) : Math.max(vn * (sd[g] / (0.5 * dx)), Math.max(0, vn));
        vx = tx + out * nX[g]; vy = ty + out * nY[g];
      }
      if (o.axi && ox + i * dx <= 1e-6) vx = 0;
      gx[g] = vx; gy[g] = vy;
    }
    for (let p = 0; p < n; p++) {
      const x = X[2 * p];
      const y = X[2 * p + 1];
      const i = Math.floor(x - 0.5);
      const j = Math.floor(y - 0.5);
      weights(x, y);
      let vx = 0; let vy = 0; let cxx = 0; let cxy = 0; let cyx = 0; let cyy = 0;
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
        const q = w[a] * w[3 + b];
        const g = (j + b) * nx + i + a;
        if (gm[g] < 1e-12) continue;
        const ex = i + a - x;
        const ey = j + b - y;
        vx += q * gx[g]; vy += q * gy[g];
        cxx += 4 * q * gx[g] * ex; cxy += 4 * q * gx[g] * ey; cyx += 4 * q * gy[g] * ex; cyy += 4 * q * gy[g] * ey;
      }
      const v = Math.hypot(vx, vy);
      if (v > 2 * vMax) { vx *= (2 * vMax) / v; vy *= (2 * vMax) / v; }
      U[2 * p] = vx; U[2 * p + 1] = vy;
      C[4 * p] = cxx; C[4 * p + 1] = cxy; C[4 * p + 2] = cyx; C[4 * p + 3] = cyy;
      X[2 * p] = Math.min(nx - 2.01, Math.max(1.01, x + dt * vx));
      X[2 * p + 1] = Math.min(ny - 2.01, Math.max(1.01, y + dt * vy));
    }
    while (frames.length <= F && k + 1 >= (frames.length * steps) / F) snap();
  }
  return { frames, open: Uint8Array.from(full, (v) => (v > 0.06 ? 1 : 0)), grid: { x0: ox - dx / 2, y0: oy - dx / 2, d: dx, nx, ny }, steps, n, tFill, share: tFill / total, room: room * (o.axi ? dx ** 3 : dx * dx) };
}
const lerp = (a, b, t) => a + (b - a) * t;
