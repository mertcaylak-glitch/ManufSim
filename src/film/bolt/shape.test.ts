import { describe, expect, it } from 'vitest';
import { BLANK, BOLT, CONE_H, extruded, FOOT, FREE, hexR, LENGTH, preformed, RAM, rolledR, SLUG, threadR, TRIM_FACE, upset, V_BOLT, V_HEAD } from './shape';
import { cycle, machine, place, rolled, ROLL } from './script';

const vol = (d: { m: number }[]) => d[d.length - 1].m;
const steps = (a: number, b: number, n = 40) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

describe('bolt film: every step keeps the volume', () => {
  it('extrusion, cone and head', () => {
    for (const top of steps(SLUG, FREE)) expect(vol(extruded(top)) / V_BOLT).toBeCloseTo(1, 3);
    for (const h of steps(FREE, CONE_H)) expect(vol(preformed(h)) / V_BOLT).toBeCloseTo(1, 2);
    for (const h of steps(CONE_H, BOLT.k)) expect(vol(upset(h)) / V_BOLT).toBeCloseTo(1, 2);
  });
  it('thread at any depth', () => {
    for (const depth of steps(0, 1, 8)) {
      const m = steps(0, 1, 2000).slice(1).reduce((s, p) => s + rolledR(p, depth) ** 2, 0) / 2000;
      expect(Math.sqrt(m)).toBeCloseTo(BLANK, 3);
    }
    expect(threadR(0.5)).toBeCloseTo(BOLT.r, 6);
    expect(threadR(0)).toBeCloseTo(BOLT.root, 6);
  });
  it('fits between the steps: the end of one is the start of the next', () => {
    const last = (d: { y: number }[]) => d[d.length - 1].y;
    expect(last(extruded(FREE))).toBeCloseTo(FREE, 6);
    expect(extruded(FREE)[0].y).toBeCloseTo(-BOLT.L, 2);
    expect(last(preformed(CONE_H))).toBeCloseTo(last(upset(CONE_H)), 6);
    expect(last(upset(BOLT.k))).toBeCloseTo(BOLT.k, 6);
  });
  it('has the sizes of an M10 bolt and a free length that needs two blows', () => {
    expect(BLANK * 2).toBeGreaterThan(8.6);
    expect(BLANK * 2).toBeLessThan(9.05);
    expect(FREE / (2 * BOLT.r)).toBeGreaterThan(2.2);
    expect(FREE / (2 * BOLT.r)).toBeLessThan(4.5);
    expect(hexR(Math.PI / 6)).toBeCloseTo(BOLT.s / Math.cos(Math.PI / 6), 6);
    expect(hexR(Math.PI / 6)).toBeLessThan(BOLT.round);
    expect(V_HEAD).toBeLessThan(Math.PI * BOLT.round ** 2 * BOLT.k);
  });
});

describe('bolt film: the machine', () => {
  const us = steps(0, 0.9999, 2000);
  it('never lets a punch enter a piece or push it below its seat', () => {
    for (const u of us) {
      const m = machine(u);
      expect(m.ram).toBeGreaterThanOrEqual(-1e-9);
      expect(m.ram).toBeLessThanOrEqual(RAM.back + 1e-9);
      for (const s of [1, 2, 3] as const) {
        const { foot, tool } = place(s, m, u);
        const after = [0, BOLT.L + FREE, BOLT.L + CONE_H, BOLT.L + BOLT.k][s];
        if (u > 0.63) expect(foot + after, `station ${s} at ${u}`).toBeLessThanOrEqual(tool + 1e-6);
        else if (foot > (s === 1 ? -BOLT.shank : FOOT.in) + 1e-6) expect(foot + LENGTH[s]).toBeLessThanOrEqual(tool + 1e-6);
      }
    }
  });
  it('moves the pieces only while they are free, and the fingers let go before the punch comes', () => {
    for (const u of us) {
      const m = machine(u);
      if (m.carry < 1) for (const s of [1, 2, 3, 4] as const) { expect(place(s, m, u).foot).toBe(FOOT.out); expect(m.grip).toBe(1); }
      if (m.ram < 20 && u < 0.63) expect(m.grip).toBe(0);
    }
    expect(place(4, machine(0.62), 0.62).tool).toBeCloseTo(TRIM_FACE, 6);
  });
  it('has a steady cycle that only speeds up', () => {
    let last = -9;
    let rate = 0;
    for (let t = 17; t < 52; t += 0.02) {
      const { n, u } = cycle(t);
      const q = n + u;
      if (last > -9) { expect(q - last).toBeGreaterThan(rate * 0.98 - 1e-9); rate = q - last; }
      last = q;
    }
  });
  it('rolls the thread while the bolt turns', () => {
    expect(rolled(ROLL.run[0])).toEqual({ turn: 0, depth: 0 });
    expect(rolled(ROLL.run[1]).turn).toBeCloseTo(ROLL.turns, 6);
    expect(rolled(ROLL.run[1]).depth).toBe(1);
  });
});
