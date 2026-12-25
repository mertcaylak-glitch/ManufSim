import { describe, expect, it } from 'vitest';
import { barrelProfile, cycles, EASE, fitScale, flowMap, markerXs, section, spinDeg, timeline } from './kinematics';
import { arcPts, gapToCircle, polygonArea, revolvedVolume, sampleQuad } from './geometry2d';
import { integrate, linspace } from './numeric';

describe('timeline', () => {
  const tl = timeline([
    { name: 'a', share: 1, seconds: 2 },
    { name: 'skip', share: 0, seconds: 5 },
    { name: 'b', share: 3, seconds: 6, ease: EASE.inOut },
  ] as const);

  it('phases are contiguous and cover 0..1', () => {
    expect(tl.start('a')).toBe(0);
    expect(tl.end('a')).toBeCloseTo(0.25);
    expect(tl.start('b')).toBeCloseTo(0.25);
    expect(tl.end('b')).toBeCloseTo(1);
  });
  it('p = 1 is inclusive and zero-share phases never produce NaN', () => {
    expect(tl.at(1)).toMatchObject({ name: 'b', u: 1 });
    expect(tl.at(0)).toMatchObject({ name: 'a', u: 0 });
    for (const p of linspace(0, 1, 41)) {
      const a = tl.at(p);
      expect(Number.isFinite(a.u) && Number.isFinite(a.e)).toBe(true);
      expect(Number.isFinite(tl.u(p, 'skip'))).toBe(true);
    }
  });
  it('local progress is 0 before and 1 after a phase; time is monotone', () => {
    expect(tl.u(0.1, 'b')).toBe(0);
    expect(tl.u(0.5, 'a')).toBe(1);
    let last = -1;
    for (const p of linspace(0, 1, 101)) {
      const t = tl.time(p);
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
    expect(tl.seconds).toBe(8);
    expect(tl.time(1)).toBeCloseTo(8);
    expect(tl.time(0.25)).toBeCloseTo(2);
  });
  it('cycles end on the last cycle at p = 1', () => {
    expect(cycles(1, 4)).toEqual({ i: 3, u: 1 });
    expect(cycles(0, 4)).toEqual({ i: 0, u: 0 });
    expect(cycles(0.5, 4)).toEqual({ i: 2, u: 0 });
  });
});

describe('flowMap / markerXs (volume constancy through a deformation zone)', () => {
  // plane-strain wedge: thickness 40 → 20 over 100 px
  const map = flowMap({ pts: [{ x: 100, a: section.plane(40) }, { x: 200, a: section.plane(20) }] });
  it('R is the area ratio and q/x are inverse', () => {
    expect(map.R).toBeCloseTo(2);
    for (const x of [50, 100, 130, 180, 200, 300]) expect(map.x(map.q(x))).toBeCloseTo(x, 6);
  });
  it('downstream marker pitch = pitch0·R and each slice holds the same volume', () => {
    const xs = markerXs(map, 7, 20, 0, 600);
    const down = xs.filter((x) => x > 200);
    for (let i = 1; i < down.length; i++) expect(down[i] - down[i - 1]).toBeCloseTo(40, 6);
    const up = xs.filter((x) => x < 100);
    for (let i = 1; i < up.length; i++) expect(up[i] - up[i - 1]).toBeCloseTo(20, 6);
    // volume between consecutive markers = pitch0·a0 everywhere (also inside the wedge)
    const h = (x: number) => (x <= 100 ? 40 : x >= 200 ? 20 : 40 - ((x - 100) / 100) * 20);
    for (let i = 1; i < xs.length; i++) expect(integrate(h, xs[i - 1], xs[i], 200)).toBeCloseTo(20 * 40, 0);
  });
  it('markers move with the material: exit speed = R × entry speed', () => {
    const a = markerXs(map, 0, 25, 0, 800);
    const b = markerXs(map, 5, 25, 0, 800);
    const firstDown = (xs: number[]) => xs.find((x) => x > 250) as number;
    expect(firstDown(b) - firstDown(a)).toBeCloseTo(10, 6);
  });
  it('round bar uses r² as the section measure', () => {
    const m = flowMap({ pts: [{ x: 0, a: section.round(10) }, { x: 10, a: section.round(5) }] });
    expect(m.R).toBeCloseTo(4);
  });
});

describe('spinDeg sign convention (SVG y-down)', () => {
  it('top roll dragging strip in +x turns CCW (negative), bottom roll CW (positive)', () => {
    expect(spinDeg(10, 5, { x: 0, y: 5 }, { x: 1, y: 0 })).toBeLessThan(0);
    expect(spinDeg(10, 5, { x: 0, y: -5 }, { x: 1, y: 0 })).toBeGreaterThan(0);
  });
  it('angle = s / r in degrees', () => {
    expect(Math.abs(spinDeg(Math.PI * 5, 5, { x: 0, y: 5 }, { x: 1, y: 0 }))).toBeCloseTo(180);
  });
});

describe('fitScale', () => {
  it('picks the tightest budget', () => {
    const s = fitScale([
      [100, 200],
      [50, 50],
    ]);
    expect(s.k).toBe(1);
    expect(s.px(20)).toBe(20);
    expect(s.limited).toBe(false);
  });
  it('flags a floor that overrides a budget', () => {
    expect(fitScale([[1000, 10]], { min: 0.5 }).limited).toBe(true);
  });
});

describe('barrelProfile conserves volume', () => {
  const h = 1;
  it('axisymmetric: ∫π r(z)² dz = π r_hom² h', () => {
    for (const b of [0, 2, 6, 12]) {
      const { rEnd } = barrelProfile(30, b, 'axisym');
      const r = (z: number) => rEnd + 4 * b * (z / h) * (1 - z / h);
      expect(integrate((z) => Math.PI * r(z) ** 2, 0, h, 400) / (Math.PI * 900 * h)).toBeCloseTo(1, 3);
    }
  });
  it('plane strain: mean width = homogeneous width', () => {
    const { rEnd } = barrelProfile(30, 9, 'plane');
    expect(integrate((z) => rEnd + 36 * z * (1 - z), 0, 1, 400)).toBeCloseTo(30, 4);
  });
  it('Bézier control point reproduces the parabola', () => {
    const { rEnd, ctrl, rMid } = barrelProfile(30, 6, 'axisym');
    const mid = sampleQuad({ x: rEnd, y: 0 }, { x: ctrl, y: 0.5 }, { x: rEnd, y: 1 }, 2)[1];
    expect(mid.x).toBeCloseTo(rMid, 9);
  });
});

describe('geometry2d', () => {
  it('revolved volume of a rectangle half-section is a cylinder', () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ];
    expect(revolvedVolume(rect, 0)).toBeCloseTo(Math.PI * 100 * 20, 6);
    expect(polygonArea(rect)).toBe(200);
  });
  it('revolved triangle is a cone', () => {
    const tri = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 30 },
    ];
    expect(revolvedVolume(tri, 0)).toBeCloseTo((Math.PI * 100 * 30) / 3, 6);
  });
  it('arc points lie on their circle', () => {
    expect(gapToCircle({ x: 5, y: 7 }, 12, arcPts(5, 7, 12, 0.2, 1.3, 9))).toBeLessThan(1e-9);
  });
});
