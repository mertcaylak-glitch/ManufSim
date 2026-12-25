/**
 * Plastic flow of a billet between rigid tools: material point method (MLS-MPM) for a rigid-plastic metal (von Mises,
 * small elastic part), plane strain or axisymmetric. Lengths are px of the drawing, y down. Runs offline; the paths of
 * marked points of the metal (surface and fibre lines) are written to a data file and played back by the app.
 */
const inside = (pts, x, y) => {
  let s = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = [pts[i], pts[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) s = !s;
  }
  return s;
};
const distance = (pts, x, y, open) => {
  let d = Infinity;
  for (let i = open ? 1 : 0, j = open ? 0 : pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j];
    const [bx, by] = [pts[i][0] - ax, pts[i][1] - ay];
    const L = bx * bx + by * by || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / L));
    d = Math.min(d, Math.hypot(ax + t * bx - x, ay + t * by - y));
  }
  return d;
};

/** Distance field of a tool (negative inside), sampled on a fine grid. */
function field(poly, box, h) {
  const nx = Math.ceil((box[2] - box[0]) / h) + 2;
  const ny = Math.ceil((box[3] - box[1]) / h) + 2;
  const f = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const [x, y] = [box[0] + i * h, box[1] + j * h];
    f[j * nx + i] = distance(poly, x, y) * (inside(poly, x, y) ? -1 : 1);
  }
  const at = (x, y) => {
    const u = Math.max(0, Math.min(nx - 1.001, (x - box[0]) / h));
    const v = Math.max(0, Math.min(ny - 1.001, (y - box[1]) / h));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    const n = j * nx + i;
    return (1 - b) * ((1 - a) * f[n] + a * f[n + 1]) + b * ((1 - a) * f[n + nx] + a * f[n + nx + 1]);
  };
  return at;
}

/**
 * o.box        [x0, y0, x1, y1] of the calculation
 * o.dx         cell size
 * o.billet     outline(s) of the metal
 * o.tools      [{ poly, move(s) → [dx, dy], mu }]   s = 0..1 share of the stroke
 * o.marks      polylines of points carried by the metal
 * o.symX/symY  symmetry planes x = box x0, y = box y1 or y0 ('top' | 'bottom')
 * o.axi        axisymmetric about y = box y1 ('bottom') : radius = y1 − y
 * o.speed      tool speed in cells per time unit, o.stroke = longest tool travel in px
 * o.skin      share of a cell by which the tool surfaces act earlier (0.5 keeps the product of an extrusion on size)
 * o.probe      records the mean (hydrostatic) stress on the axis of an extrusion
 * o.frames
 */
export function simulate(o) {
  const dx = o.dx ?? 1.5;
  const [bx0, by0, bx1, by1] = o.box;
  const pad = 3;
  const nx = Math.ceil((bx1 - bx0) / dx) + 1 + 2 * pad;
  const ny = Math.ceil((by1 - by0) / dx) + 1 + 2 * pad;
  const [ox, oy] = [bx0 - pad * dx, by0 - pad * dx];
  const Y = 1;
  const G = o.G ?? 40;
  const K = o.K ?? 130;
  const c = Math.sqrt(K + (4 / 3) * G);
  const dt = (o.cfl ?? 0.28) / c;
  const V = o.speed ?? 0.12;
  const steps = Math.ceil(o.stroke / dx / V / dt);
  const ppc = o.ppc ?? 2;
  /** The metal reaches a little past the last held node: the tools act this much earlier. */
  const skin = (o.skin ?? 0) * dx;
  const fix = o.fix ?? 0.05;

  // ── particles
  const P = [];
  const s = dx / ppc;
  const loops = o.billet;
  for (let y = by0 + s / 2; y < by1; y += s) for (let x = bx0 + s / 2; x < bx1; x += s) if (loops.some((q) => inside(q, x, y))) P.push([(x - ox) / dx, (y - oy) / dx]);
  const n = P.length;
  const X = Float64Array.from(P.flat());
  const U = new Float64Array(2 * n);
  const C = new Float64Array(4 * n);
  const S = new Float64Array(4 * n); // deviator xx yy zz xy
  const J = new Float64Array(n).fill(1);
  const E = new Float64Array(n); // plastic strain
  const vol0 = 1 / (ppc * ppc);
  const Rax = (by1 - oy) / dx; // axis in cells
  const W = new Float64Array(n).fill(vol0);
  if (o.axi) for (let p = 0; p < n; p++) W[p] = vol0 * (Rax - X[2 * p + 1]);

  const N = nx * ny;
  const gm = new Float64Array(N);
  const gx = new Float64Array(N);
  const gy = new Float64Array(N);

  const tools = o.tools.map((t) => {
    const b = [Math.min(...t.poly.map((q) => q[0])), Math.min(...t.poly.map((q) => q[1])), Math.max(...t.poly.map((q) => q[0])), Math.max(...t.poly.map((q) => q[1]))];
    const box = [Math.max(b[0], bx0 - 90) - 4 * dx, Math.max(b[1], by0 - 140) - 4 * dx, Math.min(b[2], bx1 + 90) + 4 * dx, Math.min(b[3], by1 + 140) + 4 * dx];
    return { ...t, box, f: field(t.poly, box, dx / 2) };
  });

  const cells = (l) => Float64Array.from(l.flatMap((q) => [(q[0] - ox) / dx, (q[1] - oy) / dx]));
  const marks = o.marks.map(cells);
  /** Lines marked during the stroke: [{ s, line }], they keep still before. */
  const late = (o.late ?? []).map((l) => ({ s: l.s, m: cells(l.line) }));
  /** Beyond the exit the product moves on as a rigid body. */
  const exit = o.exit ? (o.exit - ox) / dx : Infinity;
  let vExit = 0;
  const frames = [];
  const F = o.frames ?? 40;
  const snap = () => frames.push({ marks: [...marks, ...late.map((l) => l.m)].map((m) => Float32Array.from(m, (v, i) => v * dx + (i % 2 ? oy : ox))) });
  snap();
  const load = [];
  /** Mean stress (tension +) near the axis over the second half of the stroke, in yield stresses; bins of 4 px. */
  const nb = Math.ceil((bx1 - bx0) / 4);
  const axis = { s: new Float64Array(nb), w: new Float64Array(nb) };

  const w = new Float64Array(6);
  const weights = (x, y) => {
    const a = x - Math.floor(x - 0.5);
    const b = y - Math.floor(y - 0.5);
    w[0] = 0.5 * (1.5 - a) * (1.5 - a); w[1] = 0.75 - (a - 1) * (a - 1); w[2] = 0.5 * (a - 0.5) * (a - 0.5);
    w[3] = 0.5 * (1.5 - b) * (1.5 - b); w[4] = 0.75 - (b - 1) * (b - 1); w[5] = 0.5 * (b - 0.5) * (b - 0.5);
  };
  const damp = 1 - (o.damp ?? 0.15) * dt;
  const eta = o.eta ?? 0.6; // viscosity against ringing

  for (let k = 0; k < steps; k++) {
    gm.fill(0); gx.fill(0); gy.fill(0);
    for (let p = 0; p < n; p++) {
      const x = X[2 * p];
      if (x > exit) continue;
      const y = X[2 * p + 1];
      const i = Math.floor(x - 0.5);
      const j = Math.floor(y - 0.5);
      weights(x, y);
      const pr = K * Math.log(J[p]);
      const m = W[p];
      const v = W[p] * J[p];
      const cxx = C[4 * p];
      const cxy = C[4 * p + 1];
      const cyx = C[4 * p + 2];
      const cyy = C[4 * p + 3];
      const f = -4 * dt * v;
      const axx = f * (S[4 * p] + pr + eta * cxx) + m * cxx;
      const ayy = f * (S[4 * p + 1] + pr + eta * cyy) + m * cyy;
      const axy = f * (S[4 * p + 3] + 0.5 * eta * (cxy + cyx)) + m * cxy;
      const ayx = f * (S[4 * p + 3] + 0.5 * eta * (cxy + cyx)) + m * cyx;
      // hoop stress pushes along the radius (y towards the axis = +y)
      const hoop = o.axi ? (dt * v * (S[4 * p + 2] + pr)) / Math.max(0.3, Rax - y) : 0;
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
        const q = w[a] * w[3 + b];
        const g = (j + b) * nx + i + a;
        const ex = i + a - x;
        const ey = j + b - y;
        gm[g] += q * m;
        gx[g] += q * (m * U[2 * p] + axx * ex + axy * ey);
        gy[g] += q * (m * U[2 * p + 1] + ayx * ex + ayy * ey + hoop);
      }
    }
    const st = (k + 0.5) / steps;
    const at = tools.map((t) => {
      const h = 0.5 / steps;
      const [a, b, m] = [t.move(Math.max(0, st - h)), t.move(Math.min(1, st + h)), t.move(st)];
      return { m, v: [(b[0] - a[0]) / dx / dt, (b[1] - a[1]) / dx / dt] };
    });
    let push = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const g = j * nx + i;
      const m = gm[g];
      if (m < 1e-12) continue;
      let vx = (gx[g] / m) * damp;
      let vy = (gy[g] / m) * damp;
      const [x, y] = [ox + i * dx, oy + j * dx];
      for (let t = 0; t < tools.length; t++) {
        const T = tools[t];
        const { m: mv, v } = at[t];
        const [xl, yl] = [x - mv[0], y - mv[1]];
        if (xl < T.box[0] || xl > T.box[2] || yl < T.box[1] || yl > T.box[3]) continue;
        const d = T.f(xl, yl);
        if (d > skin) continue;
        const h = 0.6 * dx;
        let nxn = T.f(xl + h, yl) - T.f(xl - h, yl);
        let nyn = T.f(xl, yl + h) - T.f(xl, yl - h);
        const L = Math.hypot(nxn, nyn) || 1;
        nxn /= L; nyn /= L;
        let [rx, ry] = [vx - v[0], vy - v[1]];
        const vn = rx * nxn + ry * nyn;
        if (vn >= 0) continue;
        rx -= vn * nxn; ry -= vn * nyn;
        const vt = Math.hypot(rx, ry);
        const keep = vt > 1e-12 ? Math.max(0, 1 + ((T.mu ?? 0.2) * vn) / vt) : 0;
        if (T.gauge) push += (m * -vn * Math.abs(T.gauge === 'x' ? nxn : nyn)) / dt;
        vx = v[0] + rx * keep; vy = v[1] + ry * keep;
      }
      if (o.symX && x <= bx0 + 1e-6 && vx < 0) vx = 0;
      if (o.symX && x <= bx0 + 1e-6) vx = 0;
      if ((o.symY === 'bottom' || o.axi) && y >= by1 - 1e-6) vy = 0;
      if (o.symY === 'top' && y <= by0 + 1e-6) vy = 0;
      gx[g] = vx; gy[g] = vy;
    }
    load.push(push);
    for (let p = 0; p < n; p++) {
      const x = X[2 * p];
      if (x > exit) continue;
      const y = X[2 * p + 1];
      const i = Math.floor(x - 0.5);
      const j = Math.floor(y - 0.5);
      weights(x, y);
      let vx = 0; let vy = 0; let cxx = 0; let cxy = 0; let cyx = 0; let cyy = 0; let rho = 0;
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
        const q = w[a] * w[3 + b];
        const g = (j + b) * nx + i + a;
        if (gm[g] < 1e-12) continue;
        rho += q * gm[g];
        const ex = i + a - x;
        const ey = j + b - y;
        vx += q * gx[g]; vy += q * gy[g];
        cxx += 4 * q * gx[g] * ex; cxy += 4 * q * gx[g] * ey; cyx += 4 * q * gy[g] * ex; cyy += 4 * q * gy[g] * ey;
      }
      X[2 * p] = Math.min(nx - 2.01, Math.max(1.01, x + dt * vx));
      X[2 * p + 1] = Math.min(ny - 2.01, Math.max(1.01, y + dt * vy));
      U[2 * p] = vx; U[2 * p + 1] = vy;
      C[4 * p] = cxx; C[4 * p + 1] = cxy; C[4 * p + 2] = cyx; C[4 * p + 3] = cyy;
      const ezz = o.axi ? -vy / Math.max(0.3, Rax - y) : 0;
      const tr = cxx + cyy + ezz;
      J[p] = Math.min(1.02, Math.max(0.9, J[p] * (1 + dt * tr)));
      // the integrated volume drifts away from the density on the grid: pull it back where the metal is too dense
      if (o.axi) rho /= Math.max(1, Rax - y);
      if (rho * J[p] > 1) J[p] += dt * fix * (Math.max(0.9, 1 / rho) - J[p]);
      const wxy = 0.5 * (cxy - cyx);
      let a = S[4 * p];
      let b = S[4 * p + 1];
      let z = S[4 * p + 2];
      let t = S[4 * p + 3];
      const a0 = a;
      const b0 = b;
      const t0 = t;
      a += dt * (2 * G * (cxx - tr / 3) + 2 * wxy * t0);
      b += dt * (2 * G * (cyy - tr / 3) - 2 * wxy * t0);
      z += dt * 2 * G * (ezz - tr / 3);
      t += dt * (G * (cxy + cyx) - wxy * (a0 - b0));
      const q = Math.sqrt(1.5 * (a * a + b * b + z * z + 2 * t * t));
      if (q > Y) { const r = Y / q; a *= r; b *= r; z *= r; t *= r; E[p] += (q - Y) / (3 * G); }
      S[4 * p] = a; S[4 * p + 1] = b; S[4 * p + 2] = z; S[4 * p + 3] = t;
    }
    if (o.exit) {
      let [a, b] = [0, 0];
      const i = Math.floor(exit) - 4;
      for (let j = 0; j < ny; j++) { a += gm[j * nx + i] * gx[j * nx + i]; b += gm[j * nx + i]; }
      vExit = b > 1e-6 ? a / b : vExit;
    }
    for (const m of [...marks, ...late.filter((l) => l.s <= st).map((l) => l.m)]) for (let q = 0; q < m.length; q += 2) {
      if (m[q] > exit - 3) { m[q] += dt * vExit; continue; }
      weights(m[q], m[q + 1]);
      const i = Math.floor(m[q] - 0.5);
      const j = Math.floor(m[q + 1] - 0.5);
      let vx = 0; let vy = 0; let sw = 0;
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
        const g = (j + b) * nx + i + a;
        if (gm[g] < 1e-4) continue;
        const e = w[a] * w[3 + b];
        sw += e; vx += e * gx[g]; vy += e * gy[g];
      }
      if (sw > 0) { m[q] += (dt * vx) / sw; m[q + 1] += (dt * vy) / sw; }
      // a mark never enters a tool
      if (k % 4 === 0) for (let t = 0; t < tools.length; t++) {
        const T = tools[t];
        const xl = ox + m[q] * dx - at[t].m[0];
        const yl = oy + m[q + 1] * dx - at[t].m[1];
        if (xl < T.box[0] || xl > T.box[2] || yl < T.box[1] || yl > T.box[3]) continue;
        const d = T.f(xl, yl);
        if (d >= 0 || d < -4 * dx) continue;
        const h = 0.6 * dx;
        const a = T.f(xl + h, yl) - T.f(xl - h, yl);
        const b = T.f(xl, yl + h) - T.f(xl, yl - h);
        const L = Math.hypot(a, b) || 1;
        m[q] -= ((d * a) / L) / dx;
        m[q + 1] -= ((d * b) / L) / dx;
      }
    }
    if ((k + 1) % Math.max(1, Math.floor(steps / F)) === 0 && frames.length <= F) snap();
    if (o.probe && k > steps / 2 && k % 20 === 0) for (let p = 0; p < n; p++) if (Rax - X[2 * p + 1] < 3 && X[2 * p] < exit) {
      const b = Math.floor((X[2 * p] * dx + ox - bx0) / 4);
      if (b >= 0 && b < nb) { axis.s[b] += K * Math.log(J[p]); axis.w[b]++; }
    }
  }
  if (frames.length <= F) snap();
  const pts = Array.from({ length: n }, (_, p) => [X[2 * p] * dx + ox, X[2 * p + 1] * dx + oy, E[p], J[p]]);
  return { frames, load, steps, n, pts, axis: Array.from(axis.s, (v, i) => [bx0 + 4 * (i + 0.5), axis.w[i] ? v / axis.w[i] : 0]) };
}
