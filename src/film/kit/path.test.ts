import { describe, expect, it } from 'vitest';
import { bendMix, bent, layer, lengths, outline, resample } from './path';
import { turnedVolume } from './volume';

describe('paths of the film kit', () => {
  it('a layer of constant thickness has the volume that was asked for', () => {
    const q = layer(resample([[0, 0], [80, 0]], 400), () => 0.5, 5000);
    const e = q[q.length - 1];
    expect(e.v).toBeCloseTo(5000, 6);
    expect(Math.PI * e.r ** 2 * 0.5).toBeCloseTo(5000, 0);
    expect(turnedVolume(q)).toBeCloseTo(5000, 0);
  });
  it('also around bends and with a thickness that changes', () => {
    const path = resample([...bent([0, 0], 0, [[30, 0], [12, Math.PI / 2], [60, 0]], 0.02)], 600);
    const q = layer(path, (s) => 0.6 - s / 250, 3000);
    // the length is measured on the inner side: a tight bend is off by thickness / (2 · radius)
    expect(Math.abs(turnedVolume(q) / 3000 - 1)).toBeLessThan(0.02);
  });
  it('rounds a corner inside the lines and leaves a straight one alone', () => {
    const round = outline([[0, 0], [10, 0, 2], [10, 10]]);
    for (const [x, y] of round) { expect(x).toBeLessThanOrEqual(10 + 1e-9); expect(y).toBeGreaterThanOrEqual(-1e-9); }
    expect(round.length).toBeGreaterThan(4);
    expect(outline([[5, 0], [5, 4, 2], [5, 9]]).every(([x]) => Math.abs(x - 5) < 1e-9)).toBe(true);
  });
  it('bending does not change the length', () => {
    const a = [[2, Math.PI], [1, 0]] as const, b = [[2, 0], [1, 1]] as const;
    for (const u of [0, 0.3, 1]) { const l = lengths(bent([0, 0], 0, bendMix(a, b, u), 0.02)); expect(l[l.length - 1]).toBeCloseTo(3, 2); }
  });
  it('resamples at equal distances', () => {
    const l = lengths(resample([[0, 0], [3, 0], [3, 4]], 71));
    for (let i = 1; i < l.length; i++) expect(l[i] - l[i - 1]).toBeLessThan(0.1001);
    expect(l).toHaveLength(72);
  });
});
