import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { nontradModule } from './index';
import { ECG, EBM, USM, ebmFrame, ecgFrame, ecgSurface, etchFrame, ntValues, sinkFrame, traverseFrame, usmFrame, wireFrame } from './scene';

const m = getMaterial('steel4135');
const vals = (mode: string, extra: Record<string, number> = {}) => ({ ...defaultValues(nontradModule.inputs), mode, ...extra });

describe('non-traditional machining kinematics', () => {
  it('the drawn values are the solved ones', () => {
    for (const mode of ['edm', 'wire_edm', 'ecm', 'ecg', 'cm', 'wjm']) {
      const v = vals(mode);
      const r = nontradModule.compute(v, m);
      const g = ntValues(v, m);
      const out = (k: string) => r.outputs.find((o) => o.key === k)?.value ?? NaN;
      expect(g.t, mode).toBeCloseTo(out('t'), 9);
      if (mode !== 'cm' && mode !== 'wjm') expect(g.MRR, mode).toBeCloseTo(out('mrr'), 9);
      if (mode === 'cm') expect(g.u).toBeCloseTo(out('u'), 9);
      if (mode === 'wjm') expect(g.vj).toBeCloseTo(out('vj'), 9);
    }
  });

  it('die sinking: removed volume = b² × depth = MRR × t, the servo holds the gap, the floor never rises', () => {
    const g = ntValues(vals('edm'), m);
    let prev = -Infinity;
    for (const p of linspace(0, 1, 121)) {
      const f = sinkFrame(g.V, g.t, p, 4);
      expect(f.b * f.b * (f.depth / f.k)).toBeCloseTo(f.removed, 6);
      expect(f.removed).toBeCloseTo(g.MRR * f.time, 6);
      expect(f.floor).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = f.floor;
      // no penetration: the electrode face stays one gap (or more) above the floor
      expect(f.floor - f.face).toBeGreaterThanOrEqual(f.gap - 1e-9);
      if (f.phase === 'machining') expect(f.floor - f.face).toBeCloseTo(f.gap, 9);
    }
    const end = sinkFrame(g.V, g.t, 1, 4);
    expect(end.removed).toBeCloseTo(g.V, 9);
    expect(end.h).toBeCloseTo(end.b / 2, 12);
  });

  it('wire EDM: the table feeds monotonically and the kerf front stays at the wire', () => {
    let prev = Infinity;
    for (const p of linspace(0, 1, 81)) {
      const f = wireFrame(p);
      expect(f.plateX).toBeLessThanOrEqual(prev + 1e-9);
      prev = f.plateX;
      expect(f.plateX + f.cut + 24).toBeCloseTo(f.front, 9);
    }
  });

  it('ECG: the dissolved surface follows the wheel at the gap, never inside the wheel', () => {
    for (const p of linspace(0.1, 0.9, 9)) {
      const f = ecgFrame(p);
      for (const x of linspace(ECG.xc - 80, ECG.xc + 80, 41)) {
        const y = ecgSurface(f, x);
        const r = Math.hypot(x - ECG.xc, y - ECG.yc);
        if (Math.abs(x - ECG.xc) < ECG.R) expect(r).toBeGreaterThanOrEqual(ECG.R + ECG.gap - 1e-6);
      }
      expect(f.yg - (ECG.yc + ECG.R)).toBeCloseTo(ECG.gap, 9);
    }
  });

  it('chemical machining: d = r_e t and u = E_f d during the etch', () => {
    const g = ntValues(vals('cm'), m);
    for (const p of linspace(0, 1, 101)) {
      const f = etchFrame(g.d, g.Ef, g.t, p);
      expect(f.depth).toBeCloseTo(g.re * f.time, 9);
      expect(f.under).toBeCloseTo(g.Ef * f.depth, 9);
    }
    const end = etchFrame(g.d, g.Ef, g.t, 1);
    expect(end.depth).toBeCloseTo(g.d, 9);
    expect(end.under).toBeCloseTo(g.u, 9);
  });

  it('traverse: the head never moves back; USM tool strikes the grains without passing through them', () => {
    let prev = -Infinity;
    for (const p of linspace(0, 1, 101)) {
      const f = traverseFrame(p);
      expect(f.x).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = f.x;
      const u = usmFrame(p);
      expect(u.floor - USM.grain - u.face).toBeGreaterThanOrEqual(-1e-9);
    }
    // contact once per cycle during machining
    const hits = linspace(0.1, 0.9, 4001).filter((p) => usmFrame(p).osc < 1e-3).length;
    expect(hits).toBeGreaterThan(0);
  });

  it('EBM: holes are drilled one after the other, depth grows pulse by pulse', () => {
    let prev = -Infinity;
    for (const p of linspace(0, 1, 201)) {
      const f = ebmFrame(p);
      const s = f.hole + f.depth;
      expect(s).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = s;
      expect(f.depth).toBeLessThanOrEqual(1);
    }
    expect(ebmFrame(0.93).hole).toBe(EBM.holes - 1);
  });
});
