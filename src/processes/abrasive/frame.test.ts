import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { abrasiveModule } from './index';
import { BLANCHARD, blanchardFrame, centerlessFrame, cylExternalFrame, cylInternalFrame, grindFrame, grindValues, tableFrame } from './scene';

describe('abrasive grinding kinematics', () => {
  it('surface grinding: table moves +x and ground length grows monotonically', () => {
    let prev = -Infinity;
    for (const p of linspace(0, 1, 51)) {
      const f = grindFrame(200, 0.03, 3000, p);
      expect(f.xWork).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = f.xWork;
    }
  });
  it('centerless grinding: regulating wheel drives work without slip', () => {
    const f = centerlessFrame(200, 3000, 0.5);
    expect(Math.abs(f.angleW * f.rWk)).toBeCloseTo(Math.abs(f.angleR * f.rR), 6);
    // both wheels touch the work, which rests on the blade above the centre line
    expect(Math.hypot(f.xw - f.xG, f.yw - f.yG)).toBeCloseTo(f.rW + f.rWk, 6);
    expect(Math.hypot(f.xw - f.xR, f.yw - f.yG)).toBeCloseTo(f.rR + f.rWk, 6);
    expect(f.yw).toBeLessThan(f.yG);
  });
  it('the drawn values are the solved ones', () => {
    const m = getMaterial('steel4135');
    for (const mode of ['surface_traverse', 'cyl_external', 'centerless', 'creep_feed']) {
      const v = { ...defaultValues(abrasiveModule.inputs), mode };
      const r = abrasiveModule.compute(v, m);
      const g = grindValues(v);
      const out = (k: string) => r.outputs.find((o) => o.key === k)?.value ?? NaN;
      expect(g.V).toBeCloseTo(out('V'), 9);
      expect(g.l).toBeCloseTo(out('lc'), 9);
      expect(g.t * 1000).toBeCloseTo(out('t'), 9);
      expect(g.MRR).toBeCloseTo(out('MRR'), 9);
    }
  });
  it('traverse grinding reverses the table, plunge grinding feeds the wheel down only at the reversals', () => {
    const dirs = linspace(0, 1, 61).map((p) => tableFrame('traverse', 200, 0.03, 3000, p).dir);
    expect(new Set(dirs)).toEqual(new Set([1, -1]));
    const ys = linspace(0, 1, 241).map((p) => tableFrame('plunge', 200, 0.03, 3000, p));
    for (let i = 1; i < ys.length; i++) {
      expect(ys[i].yCenter).toBeGreaterThanOrEqual(ys[i - 1].yCenter - 1e-9);
      if (!ys[i].dwell && !ys[i - 1].dwell && ys[i].stroke === ys[i - 1].stroke) expect(ys[i].yCenter).toBeCloseTo(ys[i - 1].yCenter, 9);
    }
    // the wheel touches the floor of the pass it cuts
    for (const f of ys) if (f.contact) expect(f.yCenter + f.rW).toBeCloseTo(f.yGround, 6);
  });
  it('cylindrical: true diameter ratio and opposite surface velocities at the contact', () => {
    const e = cylExternalFrame(200, 80, 3000, 0.4);
    expect(e.rW / e.rWk).toBeCloseTo(200 / 80, 9);
    // both turn clockwise: the wheel surface moves down, the work surface moves up at the contact
    expect(Math.sign(e.angleW)).toBe(Math.sign(e.angleWk));
    const s = (deg: number, r: number) => (deg * Math.PI * r) / 180;
    expect(s(e.angleWk, e.rWk) / s(e.angleW, e.rW)).toBeCloseTo((15 * 1000) / (Math.PI * 200 * 3000), 9);
    const i = cylInternalFrame(40, 80, 3000, 0.4);
    expect(i.rW / i.rBore).toBeCloseTo(40 / 80, 9);
    expect(Math.sign(i.angleW)).toBe(-Math.sign(i.angleBore));
    expect(i.xW + i.rW).toBeCloseTo(i.contactX, 9);
  });
  it('rotary table: every part is ground to the same height by the end, never below the wheel face', () => {
    for (const p of linspace(0, 1, 101)) {
      const f = blanchardFrame(3000, p);
      for (const h of f.heights) expect(h).toBeGreaterThanOrEqual(f.face - 1e-9);
    }
    const end = blanchardFrame(3000, 1);
    expect(end.heights).toHaveLength(BLANCHARD.parts);
    for (const h of end.heights) expect(h).toBeCloseTo(0, 9);
    expect(end.face).toBeCloseTo(0, 12);
  });
});
