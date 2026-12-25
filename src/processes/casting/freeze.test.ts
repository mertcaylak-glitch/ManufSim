import { describe, expect, it } from 'vitest';
import { polygonArea } from '../../core/geometry2d';
import { linspace } from '../../core/numeric';
import { rect } from '../../core/shapes';
import { cavities, freeze, T_SOL } from './freeze';

const box = { x0: 0, y0: 0, w: 240, h: 200 };
const slab = (t: number) => freeze({ ...box, metal: [rect(60, 100 - t / 2, 120, t)] });

describe('freezing of a casting', () => {
  it('the solid share only grows, and everything is solid at the end', () => {
    const f = slab(50);
    const s = linspace(0, 1, 15).map((u) => f.solid(u));
    s.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(s[i] - 1e-6));
    expect(s[0]).toBe(0);
    expect(s[14]).toBe(1);
  });

  it('freezes from the walls to the centre', () => {
    const f = slab(60);
    expect(f.when(120, 74)).toBeLessThan(f.when(120, 84));
    expect(f.when(120, 84)).toBeLessThan(f.when(120, 100));
    expect(f.when(20, 20)).toBe(-1);
  });

  it('keeps a cooled drop solid only for a while, and heats the mould', () => {
    const f = slab(50);
    const z = f.at(0.4);
    const n = (x: number, y: number) => Math.floor(y / 2.5) * f.g.nx + Math.floor(x / 2.5);
    expect(z.heat[n(120, 68)]).toBeGreaterThan(0.1);
    expect(z.heat[n(120, 100)]).toBeGreaterThan(T_SOL);
    for (const v of z.heat) expect(v).toBeLessThan(1.05);
  });

  it('the missing metal equals the shrinkage', () => {
    const f = freeze({ ...box, metal: [rect(70, 60, 100, 80)], shrink: 0.12 });
    const holes = cavities(f.at(1), f).reduce((s, q) => s + polygonArea(q), 0);
    expect(f.shrunk / (0.12 * 8000)).toBeGreaterThan(0.85);
    expect(f.shrunk / (0.12 * 8000)).toBeLessThan(1.05);
    expect(holes / f.shrunk).toBeGreaterThan(0.75);
    expect(holes / f.shrunk).toBeLessThan(1.15);
  });

  it('a riser takes the cavity out of the casting', () => {
    const part = [{ x: 60, y: 110 }, { x: 95, y: 110 }, { x: 95, y: 80 }, { x: 145, y: 80 }, { x: 145, y: 110 }, { x: 180, y: 110 }, { x: 180, y: 140 }, { x: 60, y: 140 }];
    const with_ = [{ x: 60, y: 110 }, { x: 95, y: 110 }, { x: 95, y: 80 }, { x: 80, y: 75 }, { x: 80, y: 10 }, { x: 160, y: 10 }, { x: 160, y: 75 }, { x: 145, y: 80 }, { x: 145, y: 110 }, { x: 180, y: 110 }, { x: 180, y: 140 }, { x: 60, y: 140 }];
    const lost = (metal: { x: number; y: number }[], air: { x: number; y: number }[][]) => {
      const f = freeze({ ...box, metal: [metal], air, shrink: 0.12 });
      const z = f.at(1);
      let q = 0;
      for (let n = 0; n < z.m.length; n++) if (f.metal[n] && (Math.floor(n / f.g.nx) + 0.5) * 2.5 > 80) q += (1 - z.m[n]) * 6.25;
      return q;
    };
    expect(lost(part, [])).toBeGreaterThan(250);
    expect(lost(with_, [rect(76, 0, 88, 10)])).toBeLessThan(40);
  });
});
