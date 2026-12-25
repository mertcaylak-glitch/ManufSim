import { describe, expect, it } from 'vitest';
import { inside } from '../../core/contour';
import type { Pt } from '../../core/geometry2d';
import { linspace } from '../../core/numeric';
// @ts-expect-error the calculation is plain JavaScript
import { POURS } from '../../../scripts/sim/pours.mjs';
import { liquidAt, type LiquidFile } from './liquid';

const files = import.meta.glob<{ default: LiquidFile }>('./liquid/*.json', { eager: true });
type Case = { cavity: number[][]; cores?: number[][][]; area: number; dx: number };
const cases = Object.entries(POURS as unknown as Record<string, () => Case>).map(([name, make]) => ({ name, o: make(), f: files[`./liquid/${name}.json`]?.default }));
const pts = (l: number[][]): Pt[] => l.map(([x, y]) => ({ x, y }));

/** Area of the liquid inside the cavity, by counting. */
function wet(o: Case, loops: Pt[][], n = 160): number {
  const cav = pts(o.cavity);
  const cores = (o.cores ?? []).map(pts);
  const [x0, x1] = [Math.min(...cav.map((q) => q.x)), Math.max(...cav.map((q) => q.x))];
  const [y0, y1] = [Math.min(...cav.map((q) => q.y)), Math.max(...cav.map((q) => q.y))];
  const d = Math.max(x1 - x0, y1 - y0) / n;
  let a = 0;
  for (let y = y0 + d / 2; y < y1; y += d) for (let x = x0 + d / 2; x < x1; x += d) {
    const is = loops.filter((l) => inside(l, x, y)).length % 2 === 1;
    if (is && inside(cav, x, y) && !cores.some((c) => inside(c, x, y))) a++;
  }
  return a * d * d;
}

describe('calculated liquids', () => {
  it('every case has its data', () => {
    for (const c of cases) expect(c.f, c.name).toBeDefined();
    expect(Object.keys(files).length).toBe(cases.length);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s: the poured amount is in the cavity', (_, { o, f }) => {
    // the inflow is steady: the area grows with the time, and nothing is lost once it has ended
    const share = linspace(0.15, 1, 8).map((s) => wet(o, liquidAt(f, s * f.filled)) / (s * o.area));
    share.forEach((v) => { expect(v).toBeGreaterThan(0.86); expect(v).toBeLessThan(1.3); });
    const end = wet(o, liquidAt(f, 1));
    expect(end / o.area).toBeGreaterThan(0.9); // the rotor is squeezed by its own weight at high speed
    expect(end / o.area).toBeLessThan(1.1);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s: it does not run through the walls', (_, { o, f }) => {
    const walls = [o.cavity, ...(o.cores ?? [])].map(pts);
    const away = (q: Pt) => Math.min(...walls.flatMap((l) => l.map((a, i) => {
      const b = l[(i + 1) % l.length];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(a.x + t * dx - q.x, a.y + t * dy - q.y);
    })));
    const free = (q: Pt) => inside(walls[0], q.x, q.y) && !walls.slice(1).some((c) => inside(c, q.x, q.y));
    // the points are spread over the three nearest nodes, so the outline may reach two cells into the wall; the drawing clips it there
    for (const u of [0.3, 0.6, 1]) for (const l of liquidAt(f, u)) for (const q of l) if (!free(q)) expect(away(q)).toBeLessThan(2.3 * o.dx);
  });

  it('metal runs: it is never a flat level that rises', () => {
    // spread of the surface height over the width while the mould fills
    for (const name of ['slush', 'plaster', 'potting']) {
      const { f, o } = cases.find((c) => c.name === name)!;
      const cav = pts(o.cavity);
      const [x0, x1] = [Math.min(...cav.map((q) => q.x)), Math.max(...cav.map((q) => q.x))];
      for (const u of [0.25, 0.4, 0.55]) {
        const loops = liquidAt(f, u * f.filled);
        const tops = linspace(x0 + 4, x1 - 4, 24).map((x) => Math.min(...loops.flatMap((l) => l.filter((q) => Math.abs(q.x - x) < 6).map((q) => q.y))));
        const real = tops.filter(Number.isFinite);
        expect(Math.max(...real) - Math.min(...real), `${name} @${u}`).toBeGreaterThan(8);
      }
    }
  });
});
