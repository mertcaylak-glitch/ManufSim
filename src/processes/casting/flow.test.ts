import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { totalWorkVolume } from '../../core/solid3d';
import type { Values } from '../../core/types';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { simulatePour, type PourGeometry } from './flow';
import { castingModule } from './index';
import { cavityThick, shotMetal, type ShotGeometry } from './shot';

/** Plate 200 × 100 × 25 mm, gate at the parting plane on its left side. */
const plate = (o: Partial<PourGeometry> = {}): PourGeometry => ({
  x0: 0, x1: 200, depth: 50, at: (x, y) => (x >= 0 && x <= 200 && Math.abs(y) <= 50 ? { floor: -25, ceil: 0 } : undefined),
  gate: { x: 0, half: 10, z0: -12, z1: 0 }, stop: 200, tFill: 1, Q: 5e5, vMax: 1980, ...o,
});

describe('melt running into a mould', () => {
  const run = simulatePour(plate());
  it('holds the poured volume at any time and ends with the full mould', () => {
    expect(run.total).toBeCloseTo(200 * 100 * 25, -1);
    for (const f of linspace(0.02, 1, 40)) expect(run.state(f).volume / run.total, `f = ${f}`).toBeCloseTo(f, 2);
    for (const x of [5, 100, 195]) expect(run.state(1).depth(x, 20)).toBeCloseTo(25, 3);
  });
  it('stays between floor and ceiling, also in extreme pourings', () => {
    const wide = plate({ depth: 230 });
    for (const r of [run, simulatePour(plate({ tFill: 0.02, Q: 2.5e7, vMax: 9000 })), simulatePour(plate({ tFill: 900, Q: 555 })), simulatePour({ ...wide, at: (x, y) => (x >= 0 && x <= 200 && Math.abs(y) <= 230 ? { floor: -25, ceil: 0 } : undefined) })]) {
      for (const f of [0.03, 0.2, 0.5, 0.9]) {
        const s = r.state(f);
        expect(s.volume / r.total).toBeCloseTo(f, 1);
        for (const x of linspace(1, 199, 34)) for (const y of [0, 24, 48]) {
          const d = s.depth(x, y);
          expect(Number.isFinite(d) && d >= 0 && d <= 25 + 1e-6, `${x} ${y} ${d}`).toBe(true);
        }
      }
    }
  });
  it('does not rise at once everywhere: the metal runs from the gate to the far wall and comes back', () => {
    const early = run.state(0.085);
    expect(early.depth(195, 0)).toBe(0); // far end still dry
    expect(Math.max(...linspace(20, 150, 30).map((x) => early.depth(x, 0)))).toBeGreaterThan(1);
    // later the wall has thrown it up: higher at the far end than in the middle
    const back = linspace(0.06, 0.4, 35).some((f) => { const s = run.state(f); return s.depth(190, 0) > 1.5 * s.depth(100, 0); });
    expect(back).toBe(true);
    // a real surface is not level while the metal runs
    const s = linspace(5, 195, 40).map((x) => run.state(0.25).depth(x, 0));
    expect(Math.max(...s) - Math.min(...s)).toBeGreaterThan(1);
  });
  it('falls from the gate on a parabola', () => {
    const { jet } = run.state(0.1);
    expect(jet.length).toBeGreaterThan(8);
    const [a, b] = [jet[0], jet[10]];
    const v = simulateSpeed(jet[1].x - jet[0].x, jet[0].z - jet[1].z);
    expect(a.z - b.z).toBeCloseTo((9810 * ((b.x - a.x) / v) ** 2) / 2, 1);
  });
  it('spreads to all sides from an inlet in the floor', () => {
    const r = simulatePour(plate({ inlet: { x: 100, r: 8, w: 300 }, tFill: 4 }));
    const s = r.state(0.02);
    expect(s.depth(100, 0)).toBeGreaterThan(0);
    expect(s.depth(3, 0) + s.depth(197, 0)).toBe(0);
    for (const x of [60, 80]) expect(r.state(0.1).depth(x, 0)).toBeCloseTo(r.state(0.1).depth(200 - x, 0), 1);
    for (const f of [0.1, 0.5, 0.9]) expect(r.state(f).volume / r.total).toBeCloseTo(f, 2);
  });
});
/** Horizontal speed of a free fall that drops by h on the way l. */
const simulateSpeed = (l: number, h: number) => l / Math.sqrt((2 * h) / 9810);

describe('fast shot into a die', () => {
  const G: ShotGeometry[] = [
    { length: 140, thick: 18, round: false, plan: { hx: 70, hz: 60 }, hole: 0, gate: 7 },
    { length: 104, thick: 104, round: true, plan: { R: 52 }, hole: 0, gate: 7 },
    { length: 100, thick: 40, round: false, plan: { R: 50 }, hole: 18, gate: 7 },
  ];
  /** Filled share of the cavity on a fine grid. */
  const share = (g: ShotGeometry, u: number) => {
    const m = shotMetal(g, u);
    const w = 'R' in g.plan ? g.plan.R : g.plan.hz;
    let [v, full] = [0, 0];
    for (const s of linspace(0.4, g.length - 0.4, 120)) for (const z of linspace(0.2, w - 0.2, 60)) {
      if (Math.hypot(s - g.length / 2, z) < g.hole) continue;
      full += cavityThick(g, s, z);
      v += m.at(s, z);
    }
    return v / full;
  };
  it('has the volume that the plunger pushed in', () => {
    for (const g of G) for (const u of [0.05, 0.2, 0.5, 0.8, 1]) expect(Math.abs(share(g, u) - u), `${g.length} ${u}`).toBeLessThan(0.025);
  });
  it('the jet reaches the far end first, then the cavity fills back to the gate', () => {
    const g = G[0];
    const tip = (u: number) => Math.max(0, ...linspace(1, 139, 139).filter((s) => shotMetal(g, u).at(s, 0) > 0.2));
    expect(tip(0.03)).toBeLessThan(120);
    expect(tip(0.25)).toBeGreaterThan(135);
    const half = shotMetal(g, 0.6);
    expect(half.at(135, 0)).toBeCloseTo(18, 1); // full at the far end
    expect(half.at(12, 40)).toBe(0); // air beside the gate
  });
});

describe('casting views while the metal runs', () => {
  const al = getMaterial('al6061o');
  const val = (o: Values): Values => ({ ...defaultValues(castingModule.inputs), ...o });
  const vol = (o: Values, p: number) => totalWorkVolume(castingModule.solid!(val(o), al, p, { strain: false, cutaway: false }));
  it('the drawn metal grows evenly with the poured volume (constant Q)', () => {
    const cases: Values[] = [{ castType: 'sand' }, { castType: 'sand', shape: 'sphere' }, { castType: 'sand', shape: 'plate', a: 120, b: 80, cDim: 60, holeD: 40 }, { castType: 'permanent_mold', shape: 'cylinder', riserType: 'top' }];
    for (const o of cases) {
      const at = [0.12, 0.2, 0.28, 0.36].map((p) => vol(o, p));
      const d = [at[1] - at[0], at[2] - at[1], at[3] - at[2]];
      expect(Math.min(...d) / Math.max(...d), JSON.stringify(o)).toBeGreaterThan(0.72);
    }
  });
});
