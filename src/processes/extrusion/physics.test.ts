import { describe, expect, it } from 'vitest';
import { getMaterial } from '../../materials/materials';
import { defaultValues } from '../../core/values';
import { extrusionModule } from './index';
import { readParams, solve } from './physics';

const base = defaultValues(extrusionModule.inputs);

describe('Extrusion physics', () => {
  it('tube extrusion uses annular areas and impact extrusion the punch area', () => {
    const m = getMaterial('al1100o');
    const tube = solve(readParams({ ...base, type: 'tube', D0: 100, Df: 40, Dm: 30 }, m));
    expect(tube.R).toBeCloseTo((100 ** 2 - 30 ** 2) / (40 ** 2 - 30 ** 2), 6);
    const imp = solve(readParams({ ...base, type: 'impact', D0: 60, Dp: 54 }, m));
    expect(imp.R).toBeCloseTo(60 ** 2 / (60 ** 2 - 54 ** 2), 6);
    expect(imp.Fmax).toBeCloseTo(imp.p * (Math.PI * 54 ** 2) / 4, 3);
    // volume constancy: A0·(l0 − l_butt) = A_wall·h_wall
    const can = solve(readParams({ ...base, type: 'impact', D0: 60, Dp: 54, L0: 20, butt: 5 }, m));
    expect(can.A0 * 15).toBeCloseTo(can.Af * can.lf, 6);
  });

  it('slab pressure reduces to the ideal pressure when μ → 0', () => {
    const m = getMaterial('steel_lowc');
    const a = solve(readParams({ ...base, model: 'ideal' }, m));
    const b = solve(readParams({ ...base, model: 'slab', mu: 0 }, m));
    expect(b.p).toBeCloseTo(a.p, 6);
  });
});
