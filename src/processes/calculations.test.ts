import { describe, expect, it } from 'vitest';
import { startMaterial, startValues } from '../core/values';
import type { Values } from '../core/types';
import { getMaterial } from '../materials/materials';
import { PROCESS_MODULES } from './registry';

/** Results of an operation: the values it opens with, then the ones given here. */
function solve(id: string, op: string, change: Values = {}, material?: string): Record<string, number> {
  const mod = PROCESS_MODULES.find((m) => m.id === id);
  if (!mod) throw new Error(id);
  const r = mod.compute({ ...startValues(mod, op), ...change }, getMaterial(material ?? startMaterial(mod, op)));
  expect(r.ok).toBe(true);
  return Object.fromEntries(r.outputs.map((o) => [o.key, o.value]));
}

/** Every expected number is worked out by hand from the dimensions given. */
function check(got: Record<string, number>, want: Record<string, number>) {
  for (const [k, x] of Object.entries(want)) {
    expect(got, k).toHaveProperty(k);
    expect(Math.abs(got[k] / x - 1), `${k}: ${got[k]} instead of ${x}`).toBeLessThan(5e-4);
  }
}

describe('Results against numbers worked out by hand', () => {
  it('thread rolling: the blank has the pitch diameter, no metal is lost', () => {
    // M10 × 1.5: 2 × 9.03 − 8.16, half the difference to 8.16, 2π × 9.03, 1 − (9.03/9.9)²
    check(solve('rolling', 'thread', { dBlank: 9.03, dRoot: 8.16 }), { crest: 9.9, depth: 0.87, travel: 56.737, saved: 16.803 });
  });

  it('rotary piercing: the shell keeps the volume of the billet', () => {
    // 1.05 × 100, 105 − 2 × 15, 100² / (105² − 75²) = 10000/5400, ln of it, π × 100 × tan 8°
    check(solve('rolling', 'piercing', { dBillet: 100, tShell: 15 }), { D1: 105, d1: 75, lambda: 1.85185, eps: 0.61619, feed: 44.152 });
  });

  it('continuous casting: freezing time, liquid pool and shell of the strand', () => {
    // A/P = 20000/600 mm, 0.18 × 33.33² s, 25 mm/s × 200 s, 50 × √(32/200), 20000 × 25 mm³/s, × 7850 kg/m³ × 3600 s
    check(solve('casting', 'continuous', { section: 'plate', a: 200, b: 100, Cmold: 0.18, nChv: 2, vc: 1.5, Lmould: 0.8 }, 'steel_lowc'), { tsStrand: 200, Lmet: 5, shell: 20, Qstrand: 500, mass: 14.13 });
  });

  it('continuous casting: a slow strand leaves the mould solid', () => {
    // 0.8 m at 0.1 m/min take 480 s, longer than the 200 s of the freezing: the shell is half the thickness
    check(solve('casting', 'continuous', { section: 'plate', a: 200, b: 100, Cmold: 0.18, nChv: 2, vc: 0.1, Lmould: 0.8 }), { shell: 50 });
  });

  it('slush casting: the skin grows from the wall and the closed end', () => {
    // V/A = 339292/28274, 0.4 × 12², 4 % of it, √0.04, a fifth of the radius of 30, 1 − 0.8² × 0.9
    check(solve('casting', 'slush', { shape: 'cylinder', Dcast: 60, cDim: 120, Cmold: 0.4, nChv: 2, slushFrac: 0.04 }), { V: 339.292, modC: 12, tsC: 57.6, tDwell: 2.304, skin: 20, wall: 6, shellV: 42.4 });
  });

  it('centrifugal casting: the tube cools through the mould side, the speed follows from the G-factor', () => {
    // V = π/4 (200² − 160²) 300, A = π 200 × 300 + 2 × π/4 (200² − 160²), (2π 800/60)² × 0.1/9.81, 800 √(60/71.54)
    check(solve('casting', 'centrifugal', { Dcast: 200, cDim: 300, holeD: 160, Cmold: 0.3, nChv: 2, Ncent: 800, GFtarget: 60 }), { V: 3392.92, modC: 16.0714, tsC: 77.487, GF: 71.543, Nreq: 732.62 });
  });

  it('die casting: clamping force from the projected area with its margin', () => {
    // 60 MPa × 15400 mm² × 1.2, and the same in tonnes of 9.81 kN
    check(solve('casting', 'die_casting', { pDie: 60, AprojDie: 15400, clampMargin: 20 }), { Fcl: 1.1088, ton: 113.03 });
  });

  it('tube extrusion: the wall of the container rubs on the whole billet, its section is a ring', () => {
    const off = solve('extrusion', 'tube', { container: 'off' }, 'al1100o');
    const on = solve('extrusion', 'tube', { container: 'on' }, 'al1100o');
    // Δp = Ȳ × π 60 × 100 / (2 × π/4 (60² − 20²)) = 3.75 Ȳ
    expect(on.p - off.p).toBeCloseTo(3.75 * on.Ybar, 3);
  });

  it('impact extrusion: the largest ratio of a press belongs to its force', () => {
    const v = { D0: 60, Dp: 54, L0: 15, butt: 3 };
    const { F, R } = solve('extrusion', 'impact', v, 'al1100o');
    expect(solve('extrusion', 'impact', { ...v, pressCap: F }, 'al1100o').Rmax / R).toBeCloseTo(1, 3);
  });

  it('orbital forging: a fifth of the force of upsetting, but the same work', () => {
    const v = { D0: 50, h0: 80, hf: 40, mu: 0.15 };
    const upset = solve('forging', 'open_cyl', v, 'al6061o');
    const orbital = solve('forging', 'orbital', { ...v, orbFrac: 20 }, 'al6061o');
    // 205 × 0.6931^0.2 = 190.5 MPa on π × 35.36² mm² with the factor 1 + 2 × 0.15 × 35.36/(3 × 40)
    check(upset, { F: 814.26, Df: 70.711 });
    check(orbital, { F: 814.26 / 5, W: upset.W });
  });

  it('wire EDM: kerf, removal rate and time', () => {
    // 0.25 + 2 × 0.025, 3 × 50 × 0.3, 300/3, 3 × 50
    check(solve('nontrad', 'wire_edm', { vWire: 3, hWire: 50, dWire: 0.25, sWire: 0.025, LWire: 300 }), { b: 0.3, mrr: 45, t: 100, area: 150 });
  });

  it('polymers: a wall cooled from one side needs four times as long', () => {
    // 0.5 MPa × 18000 mm²; 0.18 × 5²/0.12; + 4 s; 3600 s through it
    check(solve('plastics', 'blow_molding', { AprojMold: 180, pBlow: 0.5, sWall: 2.5 }, 'hdpe'), { F: 9, tCool: 37.5, tCycle: 41.5, rate: 86.747 });
    // 0.18 × 2.5²/0.12, then 60 s of curing and 15 s of handling
    check(solve('plastics', 'compression_molding', { AprojMold: 180, pComp: 25, sWall: 2.5, tCure: 60 }), { F: 450, tCool: 9.375, tCycle: 84.375, rate: 42.667 });
  });

  it('grinding wheel marking: grain size and share of the grains', () => {
    // 15.2/46 mm, 2 × (32 − 8) %
    check(solve('abrasive', 'wheel_code', { grit: 46, structure: 8 }), { dg: 0.33043, Vg: 48 });
  });

  it('grinding on a rotary table: speed of the rim, removal rate and power', () => {
    // π × 0.4 × 1000/60, 0.02 × 100 × 20000/60, × 40 W·s/mm³, 26667 W through 20.94 m/s
    check(solve('abrasive', 'blanchard', { Dwheel: 400, dGrind: 0.02, wGrind: 100, vWork: 20, Nwheel: 1000, uGrind: 40 }), { V: 20.944, MRR: 666.67, P: 26.667, Fc: 1.27324 });
  });
});
