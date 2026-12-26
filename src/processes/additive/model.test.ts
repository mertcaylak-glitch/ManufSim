import { describe, expect, it } from 'vitest';
import { integrate, linspace } from '../../core/numeric';
import type { ComputeResult, Values } from '../../core/types';
import { defaultValues } from '../../core/values';
import { AM_MODES, binderValues, compute, cureProfile, dedValues, dlpValues, inputs, jetValues, lomValues, scanBuild, slaValues } from './model';
import { cutPath } from './lom';
import { sessile } from './jet';
import { beadSum } from './ded';

const vals = (mode: string, extra: Values = {}): Values => ({ ...defaultValues(inputs), mode, ...extra });
const get = (r: ComputeResult, k: string) => r.outputs.find((o) => o.key === k)?.value ?? NaN;

/** The formulas are checked against an independent calculation: integrals over the beam, mass balances, counted lengths. */
describe('additive manufacturing formulas', () => {
  it('stereolithography: exposure of the scanned line = integral of the Gaussian beam over time', () => {
    const q = slaValues(vals('sla'));
    // irradiance 2P/(πW₀²)·exp(−2r²/W₀²) (mW/mm²) passes with v_s; exposure in mJ/mm² = 100 mJ/cm²
    const E = (y: number) => 100 * integrate((t) => ((2 * q.P) / (Math.PI * q.W0 ** 2)) * Math.exp((-2 * ((q.vs * t) ** 2 + y * y)) / q.W0 ** 2), (-5 * q.W0) / q.vs, (5 * q.W0) / q.vs, 2000);
    expect(E(0) / q.Emax).toBeCloseTo(1, 6);
    // the edge of the cured line and the depth in between follow from E(y) and the working curve
    expect(E(q.Lw / 2) / q.Ec).toBeCloseTo(1, 6);
    for (const y of linspace(0, 0.45 * q.Lw, 5)) expect(cureProfile(q, y)).toBeCloseTo(q.Dp * Math.log(E(y) / q.Ec), 6);
  });

  it('stereolithography by hand: 0.798·100/(0.125·2000)·100 = 31.9 mJ/cm², C_d = 0.14 ln 3.19 = 0.162 mm, 125 min', () => {
    const r = compute(vals('sla'));
    expect(get(r, 'Emax')).toBeCloseTo(31.915, 2);
    expect(get(r, 'Cd')).toBeCloseTo(0.1625, 3);
    expect(get(r, 'Lw')).toBeCloseTo(0.1904, 3);
    // 45 000/(2000·0.15·0.1) + 600·10 = 1500 + 6000 s
    expect(get(r, 't')).toBeCloseTo(125, 6);
  });

  it('mask projection: the time belongs to the depth, not to the area', () => {
    const r = compute(vals('dlp'));
    // 10·e^(0.1/0.14) = 20.43 mJ/cm² at 5 mW/cm² = 4.085 s; 1200 layers · 8.085 s = 161.7 min
    expect(get(r, 'E0')).toBeCloseTo(20.427, 2);
    expect(get(r, 'tExp')).toBeCloseTo(4.0855, 3);
    expect(get(r, 't')).toBeCloseTo(161.71, 1);
    expect(get(compute(vals('dlp', { Vpart: 450 })), 't')).toBeCloseTo(get(r, 't'), 9);
    const q = dlpValues(vals('dlp'));
    expect(q.Dp * Math.log((q.I * q.tExp) / q.Ec)).toBeCloseTo(q.Cd, 9);
  });

  it('material jetting: volume of all droplets = volume of the part', () => {
    const q = jetValues(vals('mjet'));
    // 192 · 20 000 · 30·10⁻⁶ · 0.1 = 11.52 mm³/s = 41.5 cm³/h; 45 000/11.52 + 2000·2 s = 131.8 min
    expect(q.Vdot).toBeCloseTo(11.52, 9);
    expect(q.t).toBeCloseTo((45000 / 11.52 + 4000) / 60, 9);
    expect(q.drops * q.N * q.Vd * 1e-6).toBeCloseTo(q.V, 6);
    expect((Math.PI / 6) * q.d ** 3).toBeCloseTo(30e-6, 12);
  });

  it('a droplet keeps its volume while it spreads', () => {
    for (const th of linspace(Math.PI, Math.PI / 3, 9)) {
      const s = sessile(0.04, th);
      // disc by disc from the surface to the top of the cap
      const V = integrate((z) => Math.PI * Math.max(0, s.R ** 2 - (z - (s.height - s.R)) ** 2), 0, s.height, 4000);
      expect(V / ((Math.PI / 6) * 0.04 ** 3)).toBeCloseTo(1, 5);
    }
  });

  it('powder beds: V̇ and energy density by hand', () => {
    const sls = compute(vals('sls'));
    // 5000·0.2·0.1 = 100 mm³/s, 30/100 = 0.3 J/mm³, 45 000/100 + 600·15 s + 300 min
    expect(get(sls, 'Vdot')).toBeCloseTo(360, 9);
    expect(get(sls, 'Ev')).toBeCloseTo(0.3, 9);
    expect(get(sls, 't')).toBeCloseTo((450 + 9000) / 60 + 300, 9);
    const ebm = compute(vals('ebm'));
    expect(get(ebm, 'P')).toBeCloseTo(900, 9);
    expect(get(ebm, 'Ev')).toBeCloseTo(45, 9);
    expect(get(ebm, 't')).toBeCloseTo((45000 / 20 + 1200 * 15) / 60, 9);
  });

  it('the energy put into a melted layer is P · t', () => {
    for (const mode of ['sls', 'lpbf', 'ebm']) {
      const b = scanBuild(vals(mode));
      const r = compute(vals(mode));
      const P = get(r, 'Ev') * b.Vdot;
      expect(get(r, 'Ev') * b.A * b.dz).toBeCloseTo(P * b.tScan, 6);
    }
  });

  it('binder jetting: powder keeps its mass, the binder fills S of the pores', () => {
    const q = binderValues(vals('binder'));
    // s = 1 − (0.55/0.98)^(1/3) = 17.5 %, H_g = 60/0.825 = 72.7 mm
    expect(q.s).toBeCloseTo(0.1751, 3);
    expect(q.Hg).toBeCloseTo(72.74, 1);
    expect(q.phiG * q.Vg).toBeCloseTo(q.phiS * 45000, 6);
    expect(q.ag ** 2 * q.Hg * (1 - q.s) ** 3).toBeCloseTo(45000, 6);
    expect(q.phiG * q.Vg + q.Vb / q.S).toBeCloseTo(q.Vg, 6);
  });

  it('directed energy deposition: mass balance', () => {
    const q = dedValues(vals('ded'));
    // 0.6·8/4.43 = 1.0835 cm³/min = 18.06 mm³/s, Δz = 18.06/(10·2) = 0.903 mm
    expect(q.Vdot).toBeCloseTo(18.06, 2);
    expect(q.dz).toBeCloseTo(0.903, 3);
    // powder blown in while the part is scanned
    expect((q.mdot / 60) * (q.V / q.Vdot)).toBeCloseTo(q.mFed, 9);
    expect(q.eta * q.mFed).toBeCloseTo(4.43 * 45, 9);
    // the drawn beads hold w · Δz each
    for (const s of [[1], [1, 1, 1, 1], [1, 0.4]]) expect(integrate((x) => beadSum(x, 2, s), -2, 12, 14000)).toBeCloseTo(2 * s.reduce((a, b) => a + b, 0), 4);
  });

  it('sheet lamination: the drawn path has the calculated length', () => {
    const q = lomValues(vals('lom', { Bsheet: 60, pCube: 1.5 }));
    const len = (kind: string, p: ReturnType<typeof cutPath>) => p.cuts.filter((c) => c.kind === kind).reduce((s, c) => s + c.len, 0);
    const p = cutPath(q);
    expect(len('outline', p)).toBeCloseTo(q.Lpart, 9);
    expect(len('frame', p)).toBeCloseTo(q.Lframe, 9);
    // a grid of squares c has 2/c mm of cut per mm²: exact in the limit of many lines (each drawn line stands for several)
    const fine = cutPath({ a: 24, B: 60, c: 60 / 12 });
    expect(len('cubes', fine)).toBeGreaterThan(0.8 * ((2 * (3600 - 576)) / 5));
    expect(len('cubes', fine)).toBeLessThan((2 * (3600 - 576)) / 5);
    let at = p.cuts[0].a;
    for (const c of p.cuts) {
      expect(Math.hypot(c.a.x - at.x, c.a.y - at.y)).toBeLessThan(1e-9);
      at = c.b;
    }
    // by hand for the default values: 4·27.39 + 4·60 + 2(3600 − 750)/8 = 1062 mm at 300 mm/s = 3.54 s
    const d = lomValues(vals('lom'));
    expect(d.tCut).toBeCloseTo(3.54, 2);
    expect(d.t).toBeCloseTo((600 * (d.tCut + 15)) / 60, 9);
    expect(d.use).toBeCloseTo(750 / 3600, 9);
  });

  it('warnings: no bond, gaps between lines, no gel, sheet too small', () => {
    const texts = (r: ComputeResult) => r.warnings.map((w) => w.message).join(' ');
    expect(texts(compute(vals('sla', { dzSla: 0.3 })))).toContain('do not bond');
    expect(texts(compute(vals('sla', { hSla: 0.3 })))).toContain('liquid resin stays');
    expect(compute(vals('sla', { vSla: 20000 })).ok).toBe(false);
    expect(compute(vals('lom', { Bsheet: 20 })).ok).toBe(false);
    expect(compute(vals('binder', { phiG: 60, phiS: 55 })).ok).toBe(false);
  });

  it('every process has a valid default', () => {
    for (const m of AM_MODES) {
      const r = compute(vals(m));
      expect(r.ok, m).toBe(true);
      expect(r.warnings.filter((w) => w.level !== 'info'), m).toEqual([]);
      for (const o of r.outputs) expect(Number.isFinite(o.value), `${m} ${o.key}`).toBe(true);
    }
  });
});
