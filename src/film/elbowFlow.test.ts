import { describe, expect, it } from 'vitest';
import { linspace } from '../core/numeric';
import { E, FL, FULL_Y, LB, riserR } from './elbow';
import { elbowFlow, FRAMES, GATE_S, levelAlong, levelsAt } from './elbowFlow';

describe('sand casting film: melt running through the elbow', () => {
  const f = elbowFlow();
  const at = (u: number, s: number) => levelAlong(levelsAt(u), s);
  it('holds the poured volume at any time', () => {
    for (const u of linspace(0, 1, 21)) expect(f.filled[Math.round(u * FRAMES)] / f.volume).toBeCloseTo(u, 2);
    // pipe wall + two flanges + two risers, from their dimensions
    const ring = (r: number) => Math.PI * (r * r - E.rc ** 2);
    const riser = linspace(0.66, FULL_Y, 400).reduce((v, y) => v + (Math.PI * riserR(y) ** 2 * (FULL_Y - 0.66)) / 400, 0);
    const exact = ring(E.ro) * (LB - 2 * FL.a0) + 2 * ring(FL.r) * (FL.a0 - FL.a1) + 2 * riser;
    expect(Math.abs(f.volume / exact - 1)).toBeLessThan(0.03);
  });
  it('runs from the gate to both flanges, fills their rims first and comes back', () => {
    expect(at(0.02, GATE_S)).toBeGreaterThan(-E.ro); // metal at the gate
    expect(at(0.02, 0)).toBeLessThan(-E.ro); // both ends still dry
    expect(at(0.02, LB)).toBeLessThan(-E.ro);
    expect(at(0.08, (FL.a0 + FL.a1) / 2)).toBeGreaterThan(-FL.r); // the rims fill
    // the wave that comes back is higher than the stream that feeds it
    expect(linspace(0.12, 0.3, 40).some((u) => at(u, 0.1) > at(u, 0.75) + 0.03)).toBe(true);
  });
  it('is full to the top of the risers when the stream ends, without a jump', () => {
    for (const s of [FL.a1, 0.4, LB, FL.b1]) expect(at(1, s)).toBeCloseTo(FULL_Y, 6);
    for (const u of linspace(0, 0.995, 200)) {
      const [p, q] = [levelsAt(u), levelsAt(u + 0.005)];
      expect(Number.isFinite(p[50])).toBe(true);
      // the surface in the flange moves by less than 0.35 dm in 30 ms
      expect(Math.abs(q[3] - p[3]), `u = ${u}`).toBeLessThan(0.35);
    }
  });
});
