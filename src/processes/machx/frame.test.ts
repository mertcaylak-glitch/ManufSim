import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { FORM, GSHAPE, TAP, formDepth, gearShapeFrame, profileR, tapFrame, PROF } from './frames';

describe('machining animations', () => {
  it('tapping: depth = turns × pitch at every instant; threads cut only while feeding in', () => {
    for (const p of linspace(0, 1, 101)) {
      const f = tapFrame(p);
      expect(f.z).toBeCloseTo(f.turns * TAP.pitch, 9);
    }
    expect(tapFrame(1).zCut).toBe(TAP.zMax);
    expect(tapFrame(1).z).toBeLessThan(0); // backed out
  });
  it('gear shaping: pitch circles roll (ω_c/ω_b = −N_b/N_c) and every tooth is cut after one blank turn', () => {
    const f = gearShapeFrame(0.6);
    expect(f.phiC / f.phiB).toBeCloseTo(-GSHAPE.Ng / GSHAPE.Nc, 12);
    expect(gearShapeFrame(1).phiB).toBeCloseTo(2 * Math.PI, 12);
    expect(gearShapeFrame(1).centreDist).toBeCloseTo(GSHAPE.rp + gearShapeFrame(1).rpc, 9);
  });
  it('profile and form-tool shapes stay inside the stock', () => {
    for (const x of linspace(PROF.xa, PROF.xb, 50)) {
      expect(profileR(x)).toBeLessThanOrEqual(PROF.R0);
      expect(profileR(x)).toBeGreaterThan(0);
    }
    for (const x of linspace(FORM.xa, FORM.xa + FORM.w, 50)) {
      expect(formDepth(x)).toBeGreaterThanOrEqual(0);
      expect(formDepth(x)).toBeLessThanOrEqual(FORM.depth);
    }
  });
});
