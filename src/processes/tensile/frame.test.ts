import { describe, expect, it } from 'vitest';
import { revolvedVolumeY } from '../../core/geometry2d';
import { linspace } from '../../core/numeric';
import { FATIGUE_END, compressionFrame, compressionPlanes, creepFrame, creepRate, creepStrain, fatigueFrame, hardnessFrame, neckState, neckStress, rockwellFrame, scribedRings, tensionFrame, torsionFrame, vickersFrame } from './scene';

const vol = (f: ReturnType<typeof tensionFrame>) =>
  revolvedVolumeY([...f.profile, { x: f.xR, y: 0 }, { x: f.xL, y: 0 }], 0);

describe('tension test', () => {
  const l0 = 50, d0 = 12.5, lf = 68, df = 7, n = 0.2;
  it('gage volume is conserved through uniform elongation and necking', () => {
    const v0 = vol(tensionFrame(l0, d0, lf, df, n, 0, true));
    for (const p of linspace(0, 0.92, 24)) expect(vol(tensionFrame(l0, d0, lf, df, n, p, true)) / v0).toBeCloseTo(1, 2);
  });
  it('after the Considère point only the neck thins; the neck reaches d_f at fracture', () => {
    const lu = l0 * Math.exp(n);
    const pU = ((lu - l0) / (lf - l0)) * 0.92;
    const atU = tensionFrame(l0, d0, lf, df, n, pU, true);
    const end = tensionFrame(l0, d0, lf, df, n, 0.92, true);
    expect(end.profile[0].y).toBeCloseTo(atU.profile[0].y, 6); // ends stay at the uniform diameter
    expect(Math.min(...end.profile.map((q) => q.y)) / end.k).toBeCloseTo(df / 2, 3);
    expect(tensionFrame(l0, d0, lf, df, n, 1, true).gap).toBeGreaterThan(0);
  });
});

describe('compression', () => {
  it('the platen only pushes after touching; barrel conserves volume', () => {
    expect(compressionFrame(45, 30, 20, 0.3, 0.04).inContact).toBe(false);
    for (const p of [0.3, 0.7, 1]) {
      const f = compressionFrame(45, 30, 20, 0.3, p);
      const b = (f.ctrl - f.rEnd) / 2;
      const meanR2 = f.rEnd * f.rEnd + (4 / 3) * f.rEnd * b + (8 / 15) * b * b;
      const rHom = (20 / 2) * Math.sqrt(45 / f.h) * f.scale;
      expect(meanR2 / (rHom * rHom)).toBeCloseTo(1, 6);
    }
  });
});

describe('hardness test', () => {
  it('approach → load → dwell (constant depth) → unload (small elastic recovery)', () => {
    expect(hardnessFrame(10, 4.2, 0).depth).toBe(0);
    const a = hardnessFrame(10, 4.2, 0.6);
    const b = hardnessFrame(10, 4.2, 0.75);
    expect(a.phase).toBe('dwell');
    expect(b.depth).toBeCloseTo(a.depth, 9);
    const end = hardnessFrame(10, 4.2, 1);
    expect(end.depth).toBeLessThan(a.depth);
    expect(end.depth).toBeGreaterThan(0.85 * a.depth);
    expect(end.inContact).toBe(false);
  });
});

describe('scribed rings and neck', () => {
  const l0 = 50, d0 = 12.5, lf = 68, df = 7, n = 0.2;
  it('rings stay equally spaced while the elongation is uniform and crowd away from the neck later', () => {
    const f = tensionFrame(l0, d0, lf, df, n, 0.1, true);
    const r = scribedRings(f.profile, 10);
    const gaps = r.slice(1).map((x, i) => x - r[i]);
    for (const g of gaps) expect(g).toBeCloseTo((f.xR - f.xL) / 10, 6);
    const e = tensionFrame(l0, d0, lf, df, n, 0.92, true);
    const re = scribedRings(e.profile, 10);
    expect(re[5] - re[4]).toBeGreaterThan(re[1] - re[0]); // the slice through the neck is the longest
  });
  it('neck state: area strain at the neck reaches 2 ln(d0/df); Bridgman stress peaks at the centre', () => {
    const e = tensionFrame(l0, d0, lf, df, n, 0.92, true);
    const s = neckState(e);
    expect(s.eps).toBeCloseTo(2 * Math.log(d0 / df), 3);
    expect(Number.isFinite(s.R)).toBe(true);
    expect(neckStress(s.a, s.R, s.a)).toBeCloseTo(1, 9);
    expect(neckStress(s.a, s.R, 0)).toBeGreaterThan(1);
    expect(neckStress(s.a, Infinity, 0)).toBe(1);
  });
});

describe('compression planes', () => {
  it('slices of equal volume: thicker at the platens when the cylinder barrels', () => {
    const v = compressionPlanes(10, 16, 8);
    expect(v[0]).toBeGreaterThan(v[4] - v[3]);
    expect(v[3]).toBeCloseTo(0.5, 6);
    const flat = compressionPlanes(10, 10, 8);
    flat.forEach((x, i) => expect(x).toBeCloseTo((i + 1) / 8, 6));
  });
});

describe('torsion stages', () => {
  it('torque reaches the elastic reading, then plastic twist to the turns at fracture', () => {
    const a = torsionFrame(15, 50, 0.41, 2, 0.3);
    expect(a.torque).toBeCloseTo(1, 9);
    expect(a.phiTrue).toBeCloseTo((0.41 * Math.PI) / 180, 9);
    const b = torsionFrame(15, 50, 0.41, 2, 0.94);
    expect(b.phiTrue).toBeCloseTo(4 * Math.PI, 9);
    expect(b.gamma).toBeCloseTo((15 * 4 * Math.PI) / 50, 9);
    expect(torsionFrame(15, 50, 0.41, 2, 1).broken).toBe(true);
    expect(torsionFrame(15, 50, 0.41, 0, 1).exaggerate).toBeGreaterThan(1);
  });
});

describe('indenters', () => {
  it('Brinell: the measured diameter stays after unloading, force follows the cycle', () => {
    const a = hardnessFrame(10, 4.2, 0.7);
    const b = hardnessFrame(10, 4.2, 1);
    expect(b.a).toBeCloseTo(a.a, 9);
    expect(b.R).toBeGreaterThan(a.rBall);
    expect(b.force).toBe(0);
    expect(a.force).toBe(1);
  });
  it('Vickers: d/h = 2√2 tan 68° ≈ 7, diagonal reached at full load', () => {
    const f = vickersFrame(0.42, 0.7);
    expect(0.42 / f.depth).toBeCloseTo(2 * Math.SQRT2 * Math.tan((68 * Math.PI) / 180), 6);
    expect(f.diag).toBeCloseTo(0.42, 9);
  });
  it('Rockwell C: the permanent depth under the minor load is (100 − HRC)·0.002 mm', () => {
    const r = rockwellFrame(40, 1);
    expect(r.depth - r.h0).toBeCloseTo(0.12, 9);
    expect(r.force).toBeCloseTo(10, 9);
    expect(rockwellFrame(40, 0.6).force).toBeCloseTo(150, 9);
  });
});

describe('fatigue and creep', () => {
  it('cycles advance on the log scale to N_f; a run-out never cracks', () => {
    const a = fatigueFrame(4.5, 5.8, true, FATIGUE_END);
    expect(a.logN).toBeCloseTo(5.8, 9);
    expect(a.life).toBeCloseTo(1, 9);
    expect(fatigueFrame(4.5, 5.8, true, 1).broken).toBe(true);
    expect(fatigueFrame(4.5, 8, false, 1).crack).toBe(0);
    let last = -1;
    for (const p of linspace(0, 1, 41)) {
      const c = fatigueFrame(4.5, 5.8, true, p).crack;
      expect(c).toBeGreaterThanOrEqual(last);
      last = c;
    }
  });
  it('creep: drawn elongation follows ε(t), the gage volume is conserved and the rate has a minimum', () => {
    const c = { e0: 0.004, e1: 0.012, tau: 15, rate: 0.0008, tr: 200 };
    const v0 = vol(creepFrame(c, 0));
    for (const p of linspace(0, 0.99, 12)) {
      const f = creepFrame(c, p);
      expect(f.l).toBeCloseTo(50 * (1 + creepStrain(c, p * c.tr)), 6);
      expect(vol(f) / v0).toBeCloseTo(1, 2);
    }
    const rates = linspace(0, 200, 41).map((t) => creepRate(c, t));
    const i = rates.indexOf(Math.min(...rates));
    expect(i).toBeGreaterThan(2);
    expect(i).toBeLessThan(40);
  });
});
