import { describe, expect, it } from 'vitest';
import { defaultValues } from '../../core/values';
import { clamp, linspace } from '../../core/numeric';
import { getMaterial } from '../../materials/materials';
import { castTiming, castingModule, centrifugalTube, readCasting, solveCasting, strandSection } from './index';

const al = getMaterial('al6061o');
const val = (over: Record<string, number | string> = {}) => ({ ...defaultValues(castingModule.inputs), ...over });

describe('casting timeline', () => {
  const timing = (over: Record<string, number | string>, progress: number, riser: boolean) => {
    const p = readCasting(val(over), al);
    return castTiming(p, solveCasting(p), progress, riser);
  };
  it('riser-less processes end when the casting is solid; die casting ends with ejection', () => {
    expect(castingModule.compute(val({ castType: 'die_casting' }), al).ok).toBe(true);
    const tm = timing({ castType: 'die_casting' }, 1, false);
    expect(tm.ejectPhase).toBe(1);
    expect(tm.castSolidFrac).toBeCloseTo(1, 9);
  });
  it('gravity pouring: the mould fills only after the sprue and runner are full, and monotonically', () => {
    let last = -1;
    for (const pr of linspace(0, 0.41, 30)) {
      const f = timing({}, pr, true).cavityRiseFrac;
      expect(f).toBeGreaterThanOrEqual(last);
      last = f;
    }
    expect(timing({}, 0.05, true).cavityRiseFrac).toBe(0);
  });
});

describe('centrifugal casting is a tube', () => {
  it('uses the tube volume and the mould-side surfaces', () => {
    const v = val({ castType: 'centrifugal', shape: 'cylinder', Dcast: 120, cDim: 80, holeD: 80 });
    const r = castingModule.compute(v, al);
    expect(r.ok).toBe(true);
    const tube = centrifugalTube({ shape: 'cylinder', Dcast: 120, cDim: 80, holeD: 80, a: 0 } as never);
    expect(tube.V).toBeCloseTo(Math.PI * (60 * 60 - 40 * 40) * 80, 6);
    expect(tube.A).toBeCloseTo(2 * Math.PI * 60 * 80 + 2 * Math.PI * (60 * 60 - 40 * 40), 6);
  });
});

describe('continuous casting', () => {
  it('metallurgical length = v_c · t_s of the strand section', () => {
    const st = strandSection({ shape: 'plate', a: 200, b: 100, Cmold: 2, nChv: 2, vc: 1.2, Dcast: 0, Vc: 0 } as never);
    const mod = (200 * 100) / (2 * 300);
    expect(st.ts).toBeCloseTo(2 * mod * mod, 9);
    expect(st.Lmet).toBeCloseTo((1.2 / 60) * st.ts, 9);
  });
});

describe('timing helper', () => {
  it('solid fraction is (t/t_s)^(1/n): 100 % exactly at t = t_s', () => {
    const p = { castType: 'sand', nChv: 1.7 } as never;
    const sol = { tsCast: 100, tsRiser: 150 } as never;
    const t = castTiming(p, sol, 0.42 + 0.58 * (100 / 150), true);
    expect(t.castSolidFrac).toBeCloseTo(1, 6);
    expect(t.riserSolidFrac).toBeCloseTo(Math.pow(100 / 150, 1 / 1.7), 6);
  });
});

import { polygonArea, revolvedVolume } from '../../core/geometry2d';
import { boreRadius, feeding, fillLevel, segmentHeight, shotFrame, slushFrame } from './scene';

describe('casting animation maths', () => {
  it('fill level holds the poured volume (sphere + cylindrical riser)', () => {
    const vs = [
      { z0: 0, z1: 100, area: (z: number) => Math.PI * z * (100 - z) },
      { z0: -10, z1: 50, area: () => 900 },
    ];
    const total = (4 / 3) * Math.PI * 50 ** 3 + 900 * 60;
    for (const f of [0.1, 0.4, 0.8]) {
      const z = fillLevel(vs, f, 2000);
      const zs = Math.min(z, 100);
      const v = Math.PI * (50 * zs * zs - zs ** 3 / 3) + 900 * clamp(z + 10, 0, 60);
      expect(v / (f * total)).toBeCloseTo(1, 2);
    }
  });
  it('riser pipe volume equals the fed shrinkage and its drawn profile encloses it', () => {
    const o = { Rr: 30, Hr: 60, Vc: 5e5, dims: [200, 100, 25], s: 0.03, tsC: 207, tsR: 258, n: 2 };
    const f = feeding(o, 400);
    expect(f.Vpipe / (o.s * (o.Vc + Math.PI * 900 * 60))).toBeGreaterThan(0.97);
    const prof = f.profile.map(([r, d]) => ({ x: r, y: d }));
    const V = revolvedVolume([{ x: 0, y: 0 }, ...prof, { x: 0, y: f.depth }], 0);
    expect(V / f.Vpipe).toBeCloseTo(1, 1);
    expect(f.Vcav).toBe(0);
    expect(feeding({ ...o, tsR: 150 }, 400).Vcav).toBeGreaterThan(0);
  });
  it('shot sleeve keeps the metal volume during the slow shot; plunger stops at the biscuit', () => {
    const D = 40;
    const seg = (h: number) => {
      const th = 2 * Math.acos(1 - (2 * h) / D);
      return ((D * D) / 8) * (th - Math.sin(th));
    };
    for (const u of [0, 0.2, 0.4]) {
      const s = shotFrame(0, 200, 20, D, 0.5, u, 0.5);
      expect((seg(s.depth) * s.x) / (seg(segmentHeight(D, 0.5)) * 200)).toBeCloseTo(1, 2);
    }
    expect(shotFrame(0, 200, 20, D, 0.5, 1, 0.5).x).toBeCloseTo(20, 6);
  });
  it('slush casting: retained + poured-out melt = melt filled in', () => {
    const full = slushFrame(0.4, 1, 0);
    for (const t of [0.3, 0.6, 1]) {
      const f = slushFrame(0.4, 1, t);
      expect(f.area + f.drained).toBeCloseTo(full.area, 6);
      expect(f.liquid.length === 0 || Math.abs(polygonArea(f.liquid) / f.area - 1) < 0.02).toBe(true);
    }
    expect(slushFrame(0.4, 1, 1).drained).toBeGreaterThan(0.9 * full.area);
  });
  it('centrifugal bore radius conserves the poured volume', () => {
    for (const f of [0.25, 0.5, 1]) expect((100 ** 2 - boreRadius(100, 64, f) ** 2) / (100 ** 2 - 64 ** 2)).toBeCloseTo(f, 9);
  });
});
