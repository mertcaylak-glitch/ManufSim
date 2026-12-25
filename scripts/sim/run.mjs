/**
 * Calculates the metal flow of the given cases (all without arguments) and writes src/processes/flow/data/<case>.json.
 *   node scripts/sim/run.mjs [case ...]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CASES } from './cases.mjs';
import { simulate } from './mpm.mjs';

const out = process.env.OUT ?? join(dirname(fileURLToPath(import.meta.url)), '../../src/processes/flow/data');
mkdirSync(out, { recursive: true });
/** Points that touch a tool at (a, b), nearer than half of `tol`, are moved onto its outline, fading out to `tol`; points of the symmetry planes stay there. */
function onto(poly, m, a, b, tol) {
  const out = Float32Array.from(m);
  for (let q = 0; q < m.length; q += 2) {
    const [x, y] = [m[q] - a, m[q + 1] - b];
    let [best, bx, by] = [tol, NaN, NaN];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ex, ey] = [poly[i][0] - poly[j][0], poly[i][1] - poly[j][1]];
      const t = Math.max(0, Math.min(1, ((x - poly[j][0]) * ex + (y - poly[j][1]) * ey) / (ex * ex + ey * ey || 1)));
      const [px, py] = [poly[j][0] + t * ex, poly[j][1] + t * ey];
      const d = Math.hypot(px - x, py - y);
      if (d < best) [best, bx, by] = [d, px, py];
    }
    if (Number.isNaN(bx)) continue;
    const u = Math.min(1, Math.max(0, (tol - best) / (0.5 * tol)));
    const w = u * u * (3 - 2 * u);
    if (Math.abs(m[q]) > 0.02) out[q] += w * (bx - x);
    if (Math.abs(m[q + 1]) > 0.02) out[q + 1] += w * (by - y);
  }
  return out;
}
/** 1/SCALE px. */
const SCALE = 80;
for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(CASES)) {
  const { sim, meta, upright } = CASES[name]();
  const t0 = performance.now();
  const r = simulate(sim);
  // the calculated surface lies within a cell of the tools it touches: put it on them
  if (meta.open) r.frames.forEach((f, i) => sim.tools.forEach((t) => { const [a, b] = t.move(i / (r.frames.length - 1)); f.marks[0] = onto(t.poly, f.marks[0], a, b, sim.dx * 1.5); }));
  // calculated lying: turn it upright
  if (upright) { for (const f of r.frames) f.marks = f.marks.map((m) => m.map((_, i) => -m[i ^ 1])); meta.die = meta.die.map(([x, y]) => [-y, -x]); }
  const sizes = r.frames[0].marks.map((m) => m.length / 2);
  const total = sizes.reduce((a, b) => a + b, 0);
  const q = new Int16Array(total * 2 * r.frames.length);
  let k = 0;
  for (const f of r.frames) for (const m of f.marks) for (const v of m) q[k++] = Math.round(Math.max(-409, Math.min(409, v)) * SCALE);
  // press force over the stroke, 1 = largest
  const n = 60;
  const bin = Array.from({ length: n }, (_, i) => { const a = Math.floor((i * r.load.length) / n); const b = Math.floor(((i + 1) * r.load.length) / n); return r.load.slice(a, b).reduce((s, v) => s + v, 0) / (b - a); });
  const top = Math.max(...bin, 1e-9);
  const round = (v) => Math.round(v * 100) / 100;
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ ...meta, die: meta.die.map((p) => p.map(round)), late: (sim.late ?? []).map((l) => l.s), frames: r.frames.length, sizes, load: bin.map((v) => round(v / top)), ...(sim.probe ? { axis: r.axis.map((q) => q.map(round)) } : {}), q: Buffer.from(q.buffer).toString('base64') }));
  console.log(name, r.steps, 'steps', r.n, 'particles', ((performance.now() - t0) / 1000).toFixed(1), 's', Math.round((q.byteLength * 4) / 3 / 1024), 'KB');
}
