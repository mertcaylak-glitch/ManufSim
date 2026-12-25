import { describe, expect, it } from 'vitest';
import { polylineLength } from '../../core/geometry2d';
import { linspace } from '../../core/numeric';
import {
  EXPL,
  FLARE,
  HONEY,
  HONEY_GLUE,
  SEG,
  convSpinFrame,
  dimpleFrame,
  explosiveBlank,
  flangeEdgeStrain,
  flareFrame,
  fourSlideFrame,
  hemFrame,
  honeyFoil,
  progressiveFrame,
  redrawFrame,
  segFrame,
  tubeBendFrame,
  tubeSpinFrame,
} from './scene';

const grid = linspace(0, 1, 81);

describe('sheet-forming animations conserve material', () => {
  it('four-slide: strip length constant, the part closes (both ends folded 90°)', () => {
    const L0 = fourSlideFrame(0).length;
    for (const p of grid) expect(fourSlideFrame(p).length).toBeCloseTo(L0, 6);
    const end = fourSlideFrame(1);
    expect(end.th1).toBeGreaterThan(1.5);
    expect(end.th2L).toBeGreaterThan(1.4);
    expect(end.th2R).toBeGreaterThan(1.4);
    // bends are permanent: they never decrease while the slides retract
    let prev = 0;
    for (const p of grid) {
      const th = fourSlideFrame(p).th1;
      expect(th).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = th;
    }
  });
  it('tube bending: centreline length constant', () => {
    const L0 = tubeBendFrame(0).length;
    for (const p of grid) expect(tubeBendFrame(p).length / L0).toBeCloseTo(1, 3); // arcs drawn as polylines
  });
  it('hemming: outer-panel length constant, ends flat (180°)', () => {
    const L0 = hemFrame(0).length;
    for (const p of grid) expect(hemFrame(p).length / L0).toBeCloseTo(1, 3);
    expect(hemFrame(1).psi).toBeCloseTo(Math.PI, 9);
  });
  it('conventional spinning: meridian length constant, blank diameter only shrinks', () => {
    const L0 = convSpinFrame(0).length;
    let r = Infinity;
    for (const p of grid) {
      const f = convSpinFrame(p);
      expect(f.length).toBeCloseTo(L0, 6);
      expect(f.rEdge).toBeLessThanOrEqual(r + 1e-9);
      r = f.rEdge;
    }
  });
  it('tube spinning: wall volume constant, the free end never moves back', () => {
    const V0 = tubeSpinFrame(0).volume;
    let front = -Infinity;
    for (const p of grid) {
      const f = tubeSpinFrame(p);
      expect(f.volume).toBeCloseTo(V0, 6);
      expect(f.front).toBeGreaterThanOrEqual(front - 1e-9);
      front = f.front;
    }
    expect(tubeSpinFrame(1).Lrem).toBeCloseTo(0, 9);
  });
  it('redrawing: surface area constant; final height from area constancy', () => {
    for (const p of grid) {
      const f = redrawFrame(p);
      expect(f.area / f.Atot).toBeCloseTo(1, 9);
    }
    expect(redrawFrame(1).h).toBeCloseTo(redrawFrame(1).H2, 9);
  });
  it('honeycomb: each foil keeps its length while the cells open', () => {
    for (let i = 0; i < 4; i++) {
      const L = polylineLength(honeyFoil(i, 2 * (Math.PI / 180)));
      for (const th of [10, 30, 60]) expect(polylineLength(honeyFoil(i, (th * Math.PI) / 180))).toBeCloseTo(L, 6);
    }
    // neighbouring foils touch (glued) on their shared flats at 60°
    const a = honeyFoil(0, Math.PI / 3);
    const b = honeyFoil(1, Math.PI / 3);
    expect(Math.abs(a[2].y - b[2].y)).toBeCloseTo(HONEY_GLUE, 9); // only the glue layer between them
    expect(HONEY.foils).toBeGreaterThan(1);
  });
  it('segmented die: ring wall area 2πR·t is constant as it expands', () => {
    const A = (p: number) => {
      const f = segFrame(p);
      return (f.R + f.thick / 2) * f.thick;
    };
    for (const p of grid) expect(A(p)).toBeCloseTo(A(0), 6);
    expect(segFrame(1).R).toBeGreaterThan(SEG.R0);
  });
});

describe('sheet-forming kinematics', () => {
  it('progressive die: the strip only moves forward, one part per stroke after the first three', () => {
    let a = -1;
    for (const p of grid) {
      const f = progressiveFrame(p);
      expect(f.advance).toBeGreaterThanOrEqual(a - 1e-9);
      a = f.advance;
    }
    const end = progressiveFrame(1);
    expect([0, 1, 2, 3, 4, 5].filter((j) => end.done(j, 3)).length).toBe(3);
  });
  it('dimpling: the flange angle grows monotonically to nearly vertical', () => {
    let th = -1;
    for (const p of grid) {
      const f = dimpleFrame(p);
      expect(f.th).toBeGreaterThanOrEqual(th - 1e-9);
      th = f.th;
    }
    expect(dimpleFrame(0).th).toBe(0);
    expect(dimpleFrame(1).th).toBeGreaterThan((80 * Math.PI) / 180);
  });
  it('flaring: the flared length equals the travel of the cone contact line', () => {
    expect(flareFrame(0).Lfl).toBeCloseTo(0, 9);
    expect(flareFrame(1).Lfl).toBeCloseTo(FLARE.travel, 9);
  });
  it('explosive forming: the blank ends on the die cavity', () => {
    const b = explosiveBlank(1);
    const mid = b[Math.floor(b.length / 2)];
    expect(mid.y).toBeCloseTo(EXPL.yd - EXPL.t / 2 + EXPL.depth, 6);
  });
  it('flanging: convex edges shrink, concave edges stretch', () => {
    expect(flangeEdgeStrain(100, 40, Math.PI / 2, true)).toBeLessThan(0);
    expect(flangeEdgeStrain(135, 40, Math.PI / 2, false)).toBeGreaterThan(0);
    expect(flangeEdgeStrain(100, 40, 0, true)).toBeCloseTo(0, 12);
  });
});
