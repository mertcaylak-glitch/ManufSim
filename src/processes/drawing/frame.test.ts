import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { polygonArea, revolvedVolumeY } from '../../core/geometry2d';
import { solveDrawing, solveTandem, type DrawParams, type DrawProcessType } from './index';
import { LAYOUT, T_BREAK, passFrame, passScene, productPieces, tandemFrame, tandemScene } from './scene';

const base: DrawParams = { drawType: 'wire_single', model: 'slab', D0: 10, Df: 8, alpha: 8, mu: 0.1, vExit: 0.5, K: 1275, n: 0.45, t0: 1.5, tf: 1.2 };
const tubes: DrawProcessType[] = ['tube_sinking', 'tube_fixed_plug', 'tube_floating_plug', 'tube_moving_mandrel'];
const overload: Partial<DrawParams> = { Df: 4.2, tf: 0.8, mu: 0.12 };

describe('drawing kinematics', () => {
  it('outlet travel is A0/Af times the inlet travel and the die stands still', () => {
    const sc = passScene(base, solveDrawing(base));
    expect(sc.R).toBeCloseTo((10 / 8) ** 2, 6);
    const f = passFrame(sc, 1);
    expect(f.outTravel / f.inTravel).toBeCloseTo(sc.R, 9);
    expect(f.front - LAYOUT.front0).toBeCloseTo(LAYOUT.stroke, 9);
  });

  it('tube volume is conserved, also while the product necks and after it breaks', () => {
    for (const drawType of tubes)
      for (const extra of [{}, overload]) {
        const p = { ...base, ...extra, drawType };
        const sc = passScene(p, solveDrawing(p));
        const V = linspace(0, 1, 41).map((u) => productPieces(sc, passFrame(sc, u)).reduce((s, q) => s + revolvedVolumeY(q, 0), 0));
        expect(Math.max(...V) / Math.min(...V), `${drawType} ${sc.broken}`).toBeLessThan(1.015);
      }
  });

  it('the bore never enters the internal tool and meets it at the die exit', () => {
    for (const drawType of tubes.slice(1)) {
      const p = { ...base, drawType };
      const sc = passScene(p, solveDrawing(p));
      for (const x of linspace(sc.xC - 60, sc.xL, 120)) expect(sc.ri(x)).toBeGreaterThanOrEqual(sc.tool(x) - 1e-9);
      expect(sc.ri(sc.xE)).toBeCloseTo(sc.tool(sc.xE), 9);
      // sinking without wall change first, wall reduction on the tool after that
      expect(sc.ro(sc.xTouch) - sc.ri(sc.xTouch)).toBeLessThanOrEqual(sc.t0 + 1e-9);
    }
  });

  it('a product with σ_d ≥ Y_f breaks: the die side stands still, the puller side leaves', () => {
    const p = { ...base, ...overload };
    const sc = passScene(p, solveDrawing(p));
    expect(sc.broken).toBe(true);
    const a = passFrame(sc, T_BREAK + 0.01);
    const b = passFrame(sc, 1);
    expect(a.parted && b.parted).toBe(true);
    expect(b.inTravel).toBe(a.inTravel);
    expect(b.gap).toBeGreaterThan(a.gap + 50);
    expect(b.load).toBe(0);
    expect(productPieces(sc, b, -12)).toHaveLength(2);
    expect(polygonArea(productPieces(sc, b, -12)[1])).toBeGreaterThan(100);
  });

  it('tandem: every capstan turns at the speed of its wire, v·A is the same at all dies', () => {
    const p: DrawParams = { ...base, drawType: 'wire_tandem', model: 'ideal', D0: 6, Df: 2, passes: 9 };
    const tan = solveTandem(p);
    const sc = tandemScene(p, tan.passes);
    expect(sc.stations.map((s) => s.pass.index)).toEqual([1, 2, 8, 9]);
    const f = tandemFrame(sc, 0.7);
    const flux = sc.stations.map((s, i) => f.spin[i].travel * s.hout ** 2);
    for (const q of flux) expect(q / flux[0]).toBeCloseTo(1, 9);
    sc.stations.forEach((s, i) => {
      expect((f.spin[i].deg * Math.PI * s.r) / 180).toBeCloseTo(f.spin[i].travel, 6);
      expect(f.spin[i].travel / f.spin[0].travel).toBeCloseTo(s.pass.vOut / sc.stations[0].pass.vOut, 2);
    });
  });

  it('tandem: the first overloaded die is shown, its wire stops and the capstans behind it coast to rest', () => {
    const p: DrawParams = { ...base, drawType: 'wire_tandem', D0: 10, Df: 2.5, passes: 2, mu: 0.15 };
    const tan = solveTandem(p);
    const sc = tandemScene(p, tan.passes);
    expect(sc.fail).toBeGreaterThanOrEqual(0);
    const st = sc.stations.findIndex((s) => s.pass.index === sc.fail + 1);
    const a = tandemFrame(sc, 0.3);
    const b = tandemFrame(sc, 0.6);
    const c = tandemFrame(sc, 1);
    expect(a.parted).toBe(true);
    expect(c.up).toBe(a.up);
    expect(b.tail).toBeGreaterThan(a.tail);
    expect(c.tail).toBeCloseTo(b.tail, 9);
    // free end travels with the surface of the capstan that holds it
    expect(b.tail - a.tail).toBeCloseTo(b.spin[st].travel - a.spin[st].travel, 6);
  });
});
