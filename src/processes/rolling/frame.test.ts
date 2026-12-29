import { describe, expect, it } from 'vitest';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { polygonArea, revolvedVolumeY } from '../../core/geometry2d';
import { rollingModule, solveRolling, type RollingParams } from './index';
import { VIEW, annulusPts, flatFrame, flatScene, piercingFrame, piercingHalfSection, piercingScene, ringFrame, threadFrame, visualTravel } from './scene';

const m = getMaterial('al6061o');
const params = (over: Record<string, number | string> = {}): RollingParams => {
  const v = { ...defaultValues(rollingModule.inputs), ...over };
  return {
    rollType: v.rollType as RollingParams['rollType'],
    model: 'high_fric',
    temp: 'cold',
    h0: Number(v.h0),
    hf: Number(v.hf),
    w: Number(v.w),
    R: Number(v.R),
    N: Number(v.N),
    mu: Number(v.mu),
    K: m.K,
    n: m.n,
    Y: m.Y,
  } as RollingParams;
};

describe('flat rolling kinematics', () => {
  for (const rollType of ['flat_2high', 'flat_4high', 'cluster']) {
    it(`${rollType}: V0 < Vr < Vf, roll speed = strip speed at the neutral point`, () => {
      const p = params({ rollType });
      const sol = solveRolling(p);
      const sc = flatScene(p, sol);
      const S = visualTravel(p);
      const f = flatFrame(sc, S, 0.6);
      const vEntry = f.sEntry;
      const vExit = (f.sEntry * sc.halfH0) / sc.halfHf;
      expect(f.sRoll).toBeGreaterThan(vEntry);
      expect(f.sRoll).toBeLessThan(vExit);
      expect(f.sRoll / vEntry).toBeCloseTo(sc.halfH0 / sc.hnHalf, 6);
      // drawn neutral point ratio equals the computed one
      expect(sc.hnHalf / sc.halfHf).toBeCloseTo(sol.hn / p.hf, 6);
      // top roll turns CCW (negative SVG angle), bottom roll CW, for a strip moving +x
      expect(f.rolls[0].angle).toBeLessThan(0);
      expect(f.rolls[1].angle).toBeGreaterThan(0);
      // contacting rolls: equal surface travel, opposite senses
      for (const r of f.rolls.filter((x) => x.role !== 'work')) {
        expect(Math.abs(r.angle * r.r)).toBeCloseTo(Math.abs(f.workAngle * sc.Rd), 6);
      }
    });
  }

  it('markers: exit pitch = entry pitch × h0/hf (A·v constant)', () => {
    const p = params();
    const sc = flatScene(p, solveRolling(p));
    const f = flatFrame(sc, visualTravel(p), 0.37);
    const xs = f.markers.map((q) => q.x);
    const before = xs.filter((x) => x < sc.xEntry);
    const after = xs.filter((x) => x > sc.xExit);
    const pitch = (a: number[]) => a[1] - a[0];
    expect(pitch(after) / pitch(before)).toBeCloseTo(sc.halfH0 / sc.halfHf, 6);
  });

  it('without bite the strip stands still at the entry while the rolls skid', () => {
    const p = params({ hf: 10, mu: 0.1 });
    const sol = solveRolling(p);
    const sc = flatScene(p, sol);
    expect(sc.bites).toBe(false);
    const a = flatFrame(sc, visualTravel(p), 0.1);
    const b = flatFrame(sc, visualTravel(p), 0.9);
    expect(a.markers.map((q) => q.x)).toEqual(b.markers.map((q) => q.x));
    expect(Math.abs(b.workAngle)).toBeGreaterThan(Math.abs(a.workAngle));
    expect(Math.max(...b.markers.map((q) => q.x))).toBeLessThanOrEqual(sc.xEntry);
  });

  it('strip stays inside the view and the bite lies on the roll circle', () => {
    const p = params();
    const sc = flatScene(p, solveRolling(p));
    const top = { x: sc.xExit, y: VIEW.cy - sc.halfHf - sc.Rd };
    for (const q of sc.biteTop) expect(Math.hypot(q.x - top.x, q.y - top.y)).toBeCloseTo(sc.Rd, 6);
  });
});

describe('ring rolling', () => {
  it('ring cross-section area is constant while the diameter grows', () => {
    const p = params({ rollType: 'ring', h0: 30, hf: 15 });
    const a0 = polygonArea(annulusPts(ringFrame(p, 0).ring.c, ringFrame(p, 0).ring.Ro, ringFrame(p, 0).ring.Ri, 360));
    const f1 = ringFrame(p, 1);
    const a1 = polygonArea(annulusPts(f1.ring.c, f1.ring.Ro, f1.ring.Ri, 360));
    expect(a1 / a0).toBeCloseTo(1, 3);
    expect((f1.ring.Ro + f1.ring.Ri) / (ringFrame(p, 0).ring.Ro + ringFrame(p, 0).ring.Ri)).toBeCloseTo(2, 3);
  });
  it('main roll and ring turn in opposite senses, mandrel with the ring', () => {
    const f = ringFrame(params({ rollType: 'ring' }), 0.5);
    expect(Math.sign(f.main.angle)).toBe(-Math.sign(f.ring.angle));
    expect(Math.sign(f.mandrel.angle)).toBe(Math.sign(f.ring.angle));
  });
});

describe('thread rolling', () => {
  it('moving die travels twice as far as the blank centre; blank rolls without slip', () => {
    const p = params({ rollType: 'thread' });
    const a = threadFrame(p, 0.2);
    const b = threadFrame(p, 0.7);
    const dc = b.c.x - a.c.x;
    expect(b.topShift - a.topShift).toBeCloseTo(2 * dc, 9);
    expect(((b.blankAngle - a.blankAngle) * Math.PI) / 180 * a.rBlank).toBeCloseTo(dc, 9);
  });
});

describe('rotary tube piercing', () => {
  it('billet volume consumed = tube volume produced; tube moves λ× faster', () => {
    const p = params({ rollType: 'piercing', tShell: 5 });
    const sc = piercingScene(p);
    const v = (pr: number) => revolvedVolumeY(piercingHalfSection(piercingFrame(sc, pr)), VIEW.cy);
    expect(v(1) / v(0)).toBeCloseTo(1, 6);
    const a = piercingFrame(sc, 0.2);
    const b = piercingFrame(sc, 0.8);
    expect((b.front - a.front) / (b.tail - a.tail)).toBeCloseTo(sc.lambda, 9);
    expect(sc.lambda).toBeGreaterThan(1);
  });
});
