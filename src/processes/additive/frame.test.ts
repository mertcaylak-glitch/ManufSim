import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { additiveModule } from './index';
import { BED, FIL, amValues, fffFrame, heapArea, lpbfFrame, raster, rasterAt } from './scene';

const vals = (mode: string, extra: Record<string, number> = {}) => ({ ...defaultValues(additiveModule.inputs), mode, ...extra });

describe('additive manufacturing kinematics', () => {
  it('the drawn values are the solved ones', () => {
    for (const mode of ['fff', 'lpbf']) {
      const v = vals(mode);
      const r = additiveModule.compute(v, getMaterial('pp'));
      const g = amValues(v);
      const out = (k: string) => r.outputs.find((o) => o.key === k)?.value ?? NaN;
      expect(g.N).toBe(out('N'));
      expect(g.Vdot * 3.6).toBeCloseTo(out('Vdot'), 9);
      expect(g.t).toBeCloseTo(out('t'), 9);
    }
  });

  it('FFF raster: the path is continuous at v_s, roads step by h, one layer takes about A/(v_s h)', () => {
    const g = amValues(vals('fff'));
    const r = raster(g.a, g.h);
    let prev = rasterAt(g.a, g.h, 0);
    for (const s of linspace(0, r.L, 4001)) {
      const q = rasterAt(g.a, g.h, s);
      expect(Math.hypot(q.x - prev.x, q.y - prev.y)).toBeLessThanOrEqual(r.L / 4000 + 1e-6);
      expect(q.x).toBeGreaterThanOrEqual(0);
      expect(q.x).toBeLessThanOrEqual(g.a);
      prev = q;
    }
    expect(rasterAt(g.a, g.h, r.Lper + r.link + 2 * (r.Lroad + r.hh) + 1).x - rasterAt(g.a, g.h, r.Lper + r.link + 1).x).toBeCloseTo(2 * g.h, 9);
    expect(r.L / g.vs / (g.A / (g.vs * g.h))).toBeGreaterThan(0.97);
    expect(r.L / g.vs / (g.A / (g.vs * g.h))).toBeLessThan(1.03);
  });

  it('FFF continuity: filament in × A_f = road length × h × Δz; tip one layer up; time runs forward', () => {
    const g = amValues(vals('fff'));
    const Af = (Math.PI * FIL * FIL) / 4;
    let prevT = -Infinity;
    let prevDep = -Infinity;
    for (const p of linspace(0, 1, 201)) {
      const f = fffFrame(g, p);
      expect(f.filament * Af).toBeCloseTo(f.deposited * g.h * g.dz, 9);
      expect(f.tNow).toBeGreaterThanOrEqual(prevT);
      expect(f.deposited).toBeGreaterThanOrEqual(prevDep - 1e-9);
      prevT = f.tNow;
      prevDep = f.deposited;
      if (f.extruding) expect(f.zTip).toBe(f.layer + 1);
    }
  });

  it('LPBF: platform lowers one layer per recoat, blade on the bed, powder conserved in front of the blade', () => {
    const g = amValues(vals('lpbf'));
    let prev = -Infinity;
    for (const p of linspace(0, 1, 401)) {
      const f = lpbfFrame(g, p);
      expect(f.lowered).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = f.lowered;
      expect(f.lowered).toBeLessThanOrEqual(2);
    }
    const dose = BED.dose * BED.L * (BED.doseX[1] - BED.doseX[0]);
    for (const x of linspace(BED.buildX[0], BED.buildX[1], 21)) expect(heapArea(dose, x) + BED.L * (x - BED.buildX[0])).toBeCloseTo(dose, 9);
    expect(heapArea(dose, BED.overX[1])).toBeCloseTo(0, 9);
    // the dose covers one layer over the build well
    expect(dose).toBeGreaterThanOrEqual(BED.L * (BED.buildX[1] - BED.buildX[0]));
  });
});
