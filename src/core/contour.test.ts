import { describe, expect, it } from 'vitest';
import { centreX, centreY, contour, inside, rounded, type Grid } from './contour';
import { signedArea } from './geometry2d';

const g: Grid = { x0: 0, y0: 0, d: 1, nx: 60, ny: 50 };
const field = (f: (x: number, y: number) => number) => Float32Array.from({ length: g.nx * g.ny }, (_, n) => f(centreX(g, n % g.nx), centreY(g, Math.floor(n / g.nx))));

describe('contour', () => {
  it('finds a circle with its area', () => {
    const l = contour(field((x, y) => 12 - Math.hypot(x - 30, y - 25)), g, 0);
    expect(l).toHaveLength(1);
    expect(Math.abs(signedArea(l[0])) / (Math.PI * 144)).toBeCloseTo(1, 1);
    expect(Math.abs(signedArea(rounded(l[0]))) / (Math.PI * 144)).toBeCloseTo(1, 1);
    for (const q of l[0]) expect(Math.hypot(q.x - 30, q.y - 25)).toBeCloseTo(12, 0);
  });
  it('gives a ring as two loops of opposite direction', () => {
    const l = contour(field((x, y) => 4 - Math.abs(Math.hypot(x - 30, y - 25) - 14)), g, 0);
    expect(l).toHaveLength(2);
    expect(Math.sign(signedArea(l[0]))).toBe(-Math.sign(signedArea(l[1])));
  });
  it('closes a region at the edge of the grid', () => {
    const l = contour(field((x) => 20 - x), g, 0);
    expect(l).toHaveLength(1);
    expect(Math.abs(signedArea(l[0]))).toBeGreaterThan(20 * 48);
    expect(inside(l[0], 5, 25)).toBe(true);
    expect(inside(l[0], 30, 25)).toBe(false);
  });
});
