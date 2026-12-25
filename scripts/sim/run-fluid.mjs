/**
 * Calculates the flow of the given liquids (all without arguments) and writes src/processes/flow/liquid/<case>.json.
 *   node scripts/sim/run-fluid.mjs [case ...]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contour } from '../../src/core/contour.ts';
import { flow } from './fluid.mjs';
import { POURS } from './pours.mjs';

const out = process.env.OUT ?? join(dirname(fileURLToPath(import.meta.url)), '../../src/processes/flow/liquid');
mkdirSync(out, { recursive: true });
/** 1/SCALE px. */
const SCALE = 40;
/** Leaves out points that lie on a straight line within `tol`. */
function thin(l, tol) {
  const keep = new Uint8Array(l.length);
  const cut = (a, b) => {
    let [best, at] = [tol, -1];
    const [dx, dy] = [l[b].x - l[a].x, l[b].y - l[a].y];
    const L = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const d = L > 1e-6 ? Math.abs((l[i].x - l[a].x) * dy - (l[i].y - l[a].y) * dx) / L : Math.hypot(l[i].x - l[a].x, l[i].y - l[a].y);
      if (d > best) [best, at] = [d, i];
    }
    if (at > 0) { keep[at] = 1; cut(a, at); cut(at, b); }
  };
  keep[0] = 1; keep[l.length - 1] = 1;
  cut(0, l.length - 1);
  return l.filter((_, i) => keep[i]);
}
/**
 * Gaps narrower than 2·R cells are closed (the points of a liquid that spreads get too far apart there, the liquid does
 * not tear) and the surface is smoothed. Works on the filled share at the nodes; nodes in the solid count for nothing.
 */
function closed(f, open, nx, ny, R) {
  const disc = [];
  const m = Math.ceil(R);
  for (let b = -m; b <= m; b++) for (let a = -m; a <= m; a++) if (a * a + b * b <= R * R + 0.01) disc.push([a, b]);
  const pass = (src, best, bad) => {
    const r = new Float32Array(src.length);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const g = j * nx + i;
      if (!open[g]) continue;
      let v = bad;
      for (const [a, b] of disc) {
        const [x, y] = [i + a, j + b];
        if (x < 0 || y < 0 || x >= nx || y >= ny || !open[y * nx + x]) continue;
        v = best(v, src[y * nx + x]);
      }
      r[g] = v;
    }
    return r;
  };
  let r = pass(pass(f, Math.max, 0), Math.min, 9);
  for (let g = 0; g < r.length; g++) r[g] = Math.min(1, Math.max(r[g], f[g]));
  const W = [1, 2, 1];
  const t = new Float32Array(r.length);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const g = j * nx + i;
    if (!open[g]) { t[g] = f[g]; continue; }
    let [v, w] = [0, 0];
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const h = g + b * nx + a;
      if (open[h]) { v += W[a + 1] * W[b + 1] * r[h]; w += W[a + 1] * W[b + 1]; }
    }
    t[g] = v / w;
  }
  return t;
}
const size = (l) => { let a = 0; l.forEach((p, i) => { const q = l[(i + 1) % l.length]; a += p.x * q.y - q.x * p.y; }); return Math.abs(a / 2); };
for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(POURS)) {
  const t0 = performance.now();
  const o = POURS[name]();
  const r = flow(o);
  // per frame: number of loops, points per loop, coordinates
  const heads = [];
  const q = [];
  for (const f of r.frames) {
    const loops = contour(closed(f, r.open, r.grid.nx, r.grid.ny, o.close ?? 1.5), r.grid, 0.5).map((l) => thin(l, 0.12 * o.dx)).filter((l) => l.length > 2 && size(l) > 2 * o.dx * o.dx);
    heads.push(loops.map((l) => l.length));
    for (const l of loops) for (const p of l) q.push(Math.round(p.x * SCALE), Math.round(p.y * SCALE));
  }
  const b = Buffer.from(Int16Array.from(q).buffer).toString('base64');
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ frames: r.frames.length, filled: Math.round(r.share * 1000) / 1000, sizes: heads, q: b }));
  console.log(name, r.steps, 'steps', r.n, 'points', ((performance.now() - t0) / 1000).toFixed(1), 's', Math.round((b.length + JSON.stringify(heads).length) / 1024), 'KB');
}
