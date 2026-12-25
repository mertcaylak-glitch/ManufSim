import { describe, expect, it } from 'vitest';
import { defaultValues } from '../../core/values';
import { integrate, linspace } from '../../core/numeric';
import { getMaterial } from '../../materials/materials';
import { forgingModule, hammerHeights, machineKinematics, readForging, stateAtHeight, CRANK_BDC } from './index';
import { forgingFrame, forgingScene } from './scene';

const m = getMaterial('al6061o');
const params = (over: Record<string, number | string> = {}) => readForging({ ...defaultValues(forgingModule.inputs), ...over }, m);

describe('hammer blows', () => {
  it('every blow absorbs η·½mv² (until h_f is reached)', () => {
    const p = params({ machine: 'hammer', mode: 'open_cyl', vImpact: 3 });
    const E = ((p.etaBlow ?? 80) / 100) * 0.5 * p.mTup * p.vImpact ** 2;
    const hs = hammerHeights(p);
    for (let i = 0; i < p.blows; i++) {
      const w = integrate((h) => stateAtHeight(p, h).F / 1000, hs[i + 1], hs[i], 400);
      if (hs[i + 1] > p.hf + 1e-6) expect(w / E).toBeCloseTo(1, 2);
      else expect(w).toBeLessThanOrEqual(E * 1.001);
    }
    // later blows deform less (the part is wider and harder)
    expect(hs[0] - hs[1]).toBeGreaterThan(hs[1] - hs[2]);
  });
  it('the tup is clear of the part while falling and the height never increases', () => {
    const p = params({ machine: 'hammer' });
    let h = p.h0;
    for (const t of linspace(0, 1, 401)) {
      const k = machineKinematics(p, t);
      expect(k.hWork).toBeLessThanOrEqual(h + 1e-9);
      h = k.hWork;
      if (!k.inContact) expect(k.liftMm).toBeGreaterThan(0);
    }
  });
});

describe('crank press (slider-crank)', () => {
  it('ram speed goes to zero at bottom dead centre and the part ends at h_f', () => {
    const p = params({ machine: 'crank' });
    const d = 1e-4;
    const a = machineKinematics(p, CRANK_BDC - d).hWork;
    const b = machineKinematics(p, CRANK_BDC).hWork;
    expect(b).toBeCloseTo(p.hf, 6);
    const early = machineKinematics(p, CRANK_BDC - 0.2).hWork - machineKinematics(p, CRANK_BDC - 0.2 - d).hWork;
    expect(Math.abs(a - b)).toBeLessThan(Math.abs(early) * 0.05);
    expect(machineKinematics(p, 1).hWork).toBeCloseTo(p.hf, 9);
    expect(machineKinematics(p, 1).inContact).toBe(false);
  });
});

describe('hydraulic press', () => {
  it('stalls where the force reaches the press capacity', () => {
    const p = params({ mode: 'open_cyl', pressCap: 0.5 });
    const k = machineKinematics(p, 1);
    expect(k.hStop).not.toBeNull();
    expect(stateAtHeight(p, k.hWork).F / 1e6).toBeCloseTo(0.5, 3);
  });
});

describe('impression die with flash', () => {
  const p = params({ mode: 'closed', pressCap: 0 });
  const sc = forgingScene(p);
  const at = (h: number, lift = 0) => forgingFrame(p, sc, h, lift, 1, lift === 0);
  const beyond = (l: { x: number; y: number }[]) => l.filter((q) => Math.abs(q.x - 360) > sc.rc * sc.k + 1.5 && Math.abs(q.x - 360) < (sc.im?.rLand ?? 0) * sc.k + 1);

  it('at closed dies the flash fills the gap of the land and lies inside the die block', () => {
    const f = at(p.hf);
    const gap = Math.min(...beyond(f.lowerDie[0]).map((q) => q.y)) - Math.max(...beyond(f.upperDie[0]).map((q) => q.y));
    expect(gap).toBeCloseTo((sc.im?.t ?? 0) * sc.k, 6);
    const flash = beyond(f.part[0].outline).map((q) => q.y);
    expect(Math.max(...flash) - Math.min(...flash)).toBeCloseTo(gap, 0);
    expect(f.flashRadiusMm).toBeGreaterThan(sc.im?.rLand as number);
    expect(f.flashRadiusMm).toBeLessThan(sc.im?.rBlock as number);
    // the projected area with the flash is the given one
    expect(Math.PI * (f.flashRadiusMm as number) ** 2 / p.Aproj).toBeCloseTo(1, 2);
  });

  it('the cavity fills first, the flash leaves at the end of the stroke', () => {
    expect(at(p.h0).flashRadiusMm).toBeUndefined();
    expect(at(p.hf + 0.2 * (p.h0 - p.hf)).flashRadiusMm).toBeUndefined();
    expect(at(p.hf + 0.02 * (p.h0 - p.hf)).flashRadiusMm).toBeGreaterThan(sc.rc);
  });

  it('billets taller and shorter than the calculated one keep the height of the solver', () => {
    for (const h0 of [55, 80, 150]) {
      const q = params({ mode: 'closed', pressCap: 0, h0 });
      const s = forgingScene(q);
      for (const h of [h0, (h0 + q.hf) / 2, q.hf]) {
        const y = forgingFrame(q, s, h, 0, 1, true).part[0].outline.map((v) => v.y);
        expect((Math.max(...y) - Math.min(...y)) / s.k).toBeCloseTo(h, 6);
      }
    }
  });
});
