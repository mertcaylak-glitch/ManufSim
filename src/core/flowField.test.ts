import { describe, expect, it } from 'vitest';
import { coneFlow } from './flowField';

describe('spherical velocity field in a conical die', () => {
  const f = coneFlow(400, 50, 20, 60);
  it('is continuous at entry and exit and follows the die wall', () => {
    const wall = (x: number) => 50 - (30 * (x - 340)) / 60;
    for (let X = 300; X < 460; X += 1) {
      const a = f.at(1, X);
      const b = f.at(1, X + 1e-4);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-2);
      if (a.x > 340.001 && a.x < 399.999) expect(a.y).toBeCloseTo(wall(a.x), 6);
    }
  });
  it('speeds up by the area ratio on every streamline', () => {
    for (const s of [0, 0.4, 0.8, 1]) {
      const d = f.at(s, 901).x - f.at(s, 900).x;
      expect(d).toBeCloseTo((50 / 20) ** 2, 9);
      expect(f.at(s, 900).y / 20).toBeCloseTo(s, 12);
    }
  });
  it('the centre of a transverse line leads the surface', () => {
    const l = f.line(600, 0, 20);
    expect(l[10].x).toBeGreaterThan(l[0].x);
    for (let i = 1; i <= 10; i++) expect(l[i].x).toBeGreaterThan(l[i - 1].x);
  });
});
