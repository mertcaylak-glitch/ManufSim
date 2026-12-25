import { describe, expect, it } from 'vitest';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { machiningModule, readMach, solveMachining } from './index';
import { chipZone } from '../../core/cutting';
import { broachFrame, broachTeethInCut, drillFrame, endMillFrame, grooveFrame, millFrame, passFrame, passTime, revolutions, shownPasses, taperFrame, threadFrame, toothLoad } from './scene';
import { passForce, type PassPlan } from './model';

const m = getMaterial('steel1045');
const read = (over: Record<string, number | string>) => readMach({ ...defaultValues(machiningModule.inputs), ...over }, m);

describe('peripheral milling', () => {
  it('material is removed only where the cutter has been; cutter just touches the stock at p = 0', () => {
    const p = read({ mode: 'milling' });
    const revs = revolutions(p, solveMachining(p));
    const f0 = millFrame(p, revs.vis, 0);
    expect(f0.surface.every((q) => q.y === f0.ySurfUncut)).toBe(true);
    const f = millFrame(p, revs.vis, 0.5);
    for (const q of f.surface) {
      if (q.x > f.xC + f.r) expect(q.y).toBe(f.ySurfUncut);
      if (q.x < f.xC) expect(q.y).toBe(f.ySurfCut);
    }
    expect(millFrame(p, revs.vis, 0.5).angle).toBeLessThan(0); // up milling: CCW for +x feed
    expect(millFrame(read({ mode: 'milling', millDir: 'climb' }), revs.vis, 0.5).angle).toBeGreaterThan(0); // climb: CW
  });
});

describe('lathe operations', () => {
  it('taper: the tool tip follows the taper line from the small end to the large end', () => {
    const p = read({ mode: 'taper', D: 60, Dsmall: 40, Lcut: 100 });
    const f0 = taperFrame(p, 0);
    const f1 = taperFrame(p, 1);
    expect(f0.rTool).toBeCloseTo(f0.halfR1, 9);
    expect(f1.rTool).toBeCloseTo(f1.halfR0, 9);
    expect(f0.halfR1 / f0.halfR0).toBeCloseTo(40 / 60, 9);
  });
  it('grooving: depth grows linearly and cut-off reaches the axis', () => {
    const p = read({ mode: 'grooving', D: 60, d: 30, wMill: 4 });
    expect(grooveFrame(p, 0.5).depthPx).toBeCloseTo(grooveFrame(p, 1).depthPx / 2, 9);
    expect(grooveFrame(p, 1).depthPx).toBeCloseTo(grooveFrame(p, 1).halfR0, 9);
    expect(grooveFrame(p, 1).separated).toBe(true);
    expect(grooveFrame(read({ mode: 'grooving', D: 60, d: 5 }), 1).separated).toBe(false);
  });
  it('threading: one pass = l/(pN) and the tool travels the whole thread length', () => {
    const p = read({ mode: 'threading', D: 30, threadPitch: 2, passes: 1, Lcut: 60, N: 300 });
    const sol = solveMachining(p);
    expect(sol.tm_s).toBeCloseTo((60 / (2 * 300)) * 60, 9);
    expect(revolutions(p, sol).real).toBeCloseTo(30, 9);
    const f = threadFrame(p, 1);
    expect(f.xTool).toBeCloseTo(f.xEnd, 9);
  });
});

describe('broaching', () => {
  it('each tooth removes one rise; the finished surface is uniform once all teeth have passed', () => {
    const p = read({ mode: 'broaching' });
    const sol = solveMachining(p);
    const f0 = broachFrame(p, sol, 0);
    expect(f0.surface.every((q) => q.y === f0.ySurf)).toBe(true);
    const f1 = broachFrame(p, sol, 1);
    expect(f1.surface.every((q) => Math.abs(q.y - (f1.ySurf + f1.nVis * f1.rise)) < 1e-9)).toBe(true);
    const fm = broachFrame(p, sol, 0.5);
    // deeper behind the leading tooth (to the left), never deeper than the teeth that passed
    for (let i = 1; i < fm.surface.length; i++) expect(fm.surface[i].y).toBeLessThanOrEqual(fm.surface[i - 1].y + 1e-9);
  });
});

describe('orthogonal cutting zone (Merchant panel)', () => {
  it('chip is thicker than the uncut layer (t_c = t₀ / r_c) and r_c is the solver value', () => {
    for (const [rake, mu] of [[10, 0.5], [0, 0.8], [-10, 0.3], [25, 1.2]]) {
      const p = read({ rake, muTool: mu });
      const sol = solveMachining(p);
      const z = chipZone({ x: 100, y: 100 }, 12, p.rake, sol.phiDeg, 60);
      expect(z.rc).toBeCloseTo(sol.rc, 9);
      expect(z.tc).toBeGreaterThan(12);
      // measured: distance of the shear-plane end B from the rake face line equals t_c
      const n = z.n;
      expect((z.B.x - 100) * n.x + (z.B.y - 100) * n.y).toBeCloseTo(z.tc, 9);
      // the chip polygon has the same thickness at its back end
      const [, back, outer] = z.chip;
      expect(Math.hypot(outer.x - back.x, outer.y - back.y)).toBeCloseTo(z.tc, 9);
    }
  });
  it('material lines bend at the shear plane and leave parallel to the rake face with v_c = r_c·V', () => {
    const z = chipZone({ x: 100, y: 100 }, 12, 10, 36.7, 60);
    // a line far ahead of the tool is straight and vertical
    const a = z.trace(40);
    expect(a.every((q) => q.x === 40)).toBe(true);
    // the same material line after the tool advanced by s: every point moved r_c·s along the rake face
    const s = 30;
    const b0 = z.trace(120);
    const b1 = z.trace(120 + s);
    for (let i = 0; i < b0.length; i++) {
      const d = { x: b1[i].x - b0[i].x, y: b1[i].y - b0[i].y };
      expect(Math.hypot(d.x, d.y)).toBeCloseTo(z.rc * s, 9);
      expect(d.x * z.up.y - d.y * z.up.x).toBeCloseTo(0, 9);
    }
  });
});

describe('milling force and broach engagement', () => {
  it('mean of the tooth loads over a revolution equals the analytic mean (so F_c(θ) averages to P/V)', () => {
    for (const over of <Record<string, string | number>[]>[{ mode: 'milling' }, { mode: 'milling', d: 12, zTeeth: 4 }, { mode: 'face_milling' }, { mode: 'face_milling', wMill: 20, zTeeth: 9 }, { mode: 'end_milling', wMill: 8 }, { mode: 'end_milling', wMill: 45, zTeeth: 4 }]) {
      const p = read(over);
      const N = 3600;
      let s = 0;
      for (let i = 0; i < N; i++) s += toothLoad(p, (i / N) * 2 * Math.PI).sum;
      expect(Math.abs(s / N / toothLoad(p, 0).mean - 1)).toBeLessThan(2e-3);
    }
  });
  it('climb milling meets the thick end of the chip first, up milling the thin end', () => {
    const up = read({ mode: 'milling', zTeeth: 1 });
    const climb = read({ mode: 'milling', zTeeth: 1, millDir: 'climb' });
    expect(toothLoad(up, 1e-3).sum).toBeLessThan(toothLoad(up, 0.3).sum);
    expect(toothLoad(climb, 1e-3).sum).toBeGreaterThan(toothLoad(climb, 0.3).sum);
  });
  it('broach: every tooth cuts for l; the tooth count integrates to n·l', () => {
    const p = read({ mode: 'broaching' });
    const sol = solveMachining(p);
    const stroke = sol.teeth * p.pitch + p.Lcut;
    const N = 20000;
    let s = 0;
    for (let i = 0; i < N; i++) s += broachTeethInCut(p, sol.teeth, ((i + 0.5) / N) * stroke) * (stroke / N);
    expect(s / p.Lcut).toBeCloseTo(sol.teeth, 2);
  });
});

describe('roughing and finishing passes', () => {
  const over = { mode: 'passes', D: 66, DfPass: 40, dRough: 1.5, nFin: 2, dFin: 0.5, Lcut: 300 };
  it('the passes join without a gap, remove the whole depth and their volumes add up to MRR·t', () => {
    const p = read(over);
    const plan = p.plan as PassPlan;
    expect(plan.passes[0].D0).toBe(66);
    expect(plan.passes[plan.passes.length - 1].D1).toBeCloseTo(40, 9);
    plan.passes.slice(1).forEach((q, i) => expect(q.D0).toBeCloseTo(plan.passes[i].D1, 9));
    const V = plan.passes.reduce((s, q) => s + q.MRR * q.t, 0);
    expect(V / ((Math.PI / 4) * (66 ** 2 - 40 ** 2) * 300)).toBeCloseTo(1, 9);
    // force of the first pass = force of the solver (P/V)
    expect(passForce(p, plan.passes[0])).toBeCloseTo(solveMachining(p).Fc, 6);
  });
  it('the radius never grows, the tool cuts at the finished radius and travels from the free end to the shoulder', () => {
    const p = read(over);
    let r = Infinity;
    let time = -1;
    for (let i = 0; i <= 2000; i++) {
      const f = passFrame(p, i / 2000);
      expect(f.rNow).toBeLessThanOrEqual(r + 1e-9);
      r = f.rNow;
      if (f.cutting) expect(f.rTool).toBeCloseTo(f.rNow, 9);
      expect(f.rTool).toBeGreaterThan(f.rNow - 1e-9 - (f.cutting ? 0 : f.rAhead - f.rNow + 5));
      const t = passTime(p.plan as PassPlan, f);
      expect(t).toBeGreaterThanOrEqual(time - 1e-9);
      time = t;
    }
    expect(time).toBeCloseTo((p.plan as PassPlan).t, 9);
    expect(passFrame(p, 0).xTool).toBeCloseTo(passFrame(p, 0).xStart, 9);
    expect(passFrame(p, 1).xTool).toBeCloseTo(passFrame(p, 1).xEnd, 9);
    expect((2 * passFrame(p, 1).rNow) / passFrame(p, 1).k).toBeCloseTo(40, 9);
  });
  it('a long plan shows chosen passes, always the first, the last roughing, the first finishing and the last one', () => {
    const plan = read({ mode: 'passes', D: 60, DfPass: 30, dRough: 0.5, nFin: 3 }).plan as PassPlan;
    const shown = shownPasses(plan);
    expect(shown.length).toBeLessThanOrEqual(12);
    for (const i of [0, 26, 27, plan.passes.length - 1]) expect(shown).toContain(i);
  });
  it('says why passes do not fit', () => {
    const v = { ...defaultValues(machiningModule.inputs), mode: 'passes' };
    expect(machiningModule.compute({ ...v, nFin: 40 }, m).warnings[0].message).toContain('finishing passes would remove 20 mm');
    expect(machiningModule.compute({ ...v, DfPass: 70 }, m).ok).toBe(false);
    expect(machiningModule.compute({ ...v, dRough: 0.01 }, m).ok).toBe(false);
  });
});

describe('end milling and the drill path', () => {
  it('the end mill starts touching the part and ends clear of it; the front follows its circle', () => {
    for (const wMill of [8, 25, 40, 60]) {
      const p = read({ mode: 'end_milling', D: 60, wMill });
      const f0 = endMillFrame(p, 5, 0);
      expect(Math.max(...f0.front.map((q) => q.x))).toBeCloseTo(f0.x0, 6);
      const f1 = endMillFrame(p, 5, 1);
      expect(Math.min(...f1.front.map((q) => q.x))).toBeCloseTo(f1.x1, 6);
      const f = endMillFrame(p, 5, 0.5);
      for (const q of f.front) if (q.x > f.x0 + 1e-6 && q.x < f.x1 - 1e-6) expect(Math.hypot(q.x - f.xC, f.r - q.y)).toBeCloseTo(f.r, 6);
      // the drawn overtravel is the one of the formula
      expect(f.A / f.k).toBeCloseTo(solveMachining(p).approach, 6);
    }
  });
  it('the drill starts at the given height and ends at the counted depth', () => {
    const board = read({ mode: 'drilling', D: 12, Lcut: 12, drillPath: 'clearance', hClear: 12.5 });
    const k = (2 * drillFrame(board, 0).halfW) / 12;
    expect(-drillFrame(board, 0).shift / k).toBeCloseTo(12.5, 6);
    expect(drillFrame(board, 1).shift / k).toBeCloseTo(12, 6);
    expect(drillFrame(board, 12.5 / 24.5).shift).toBeCloseTo(0, 6);
    const both = read({ mode: 'drilling', D: 12, Lcut: 12, drillPath: 'both', hClear: 12.5 });
    expect(drillFrame(both, 1).shift / k).toBeCloseTo(12 + solveMachining(both).pointA, 6);
  });
});
