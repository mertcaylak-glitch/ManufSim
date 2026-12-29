import { describe, expect, it } from 'vitest';
import { kit3d } from './kit3d';
import { cutLoops, liquidBody, pocketBlock, quad } from './pieces3d';
import { meshVolume } from './solid3d';
import { P } from './tech';

const k = kit3d(1, 0, 0, false);
describe('shared 3D pieces', () => {
  it('liquid between two depths: closed, gas inside is left out, either direction of the loops', () => {
    for (const rev of [false, true]) {
      const [a, b] = [quad(0, 0, 10, 10), quad(3, 3, 5, 5)].map((l) => (rev ? [...l].reverse() : l));
      expect(meshVolume(liquidBody(k, [a, b], -2, 3))).toBeCloseTo((100 - 4) * 5, 3);
    }
  });
  it('a loop is cut along a line without losing area', () => {
    const L = [[P(0, 0), P(10, 2), P(8, 9), P(1, 7)]];
    const v = (l: typeof L) => meshVolume(liquidBody(k, l, 0, 1));
    expect(v(cutLoops(L, 'x', 4, 'low')) + v(cutLoops(L, 'x', 4, 'high'))).toBeCloseTo(v(L), 4);
  });
  it('a pocket takes its volume out of the block, whole and halved', () => {
    for (const half of [false, true]) {
      const q = kit3d(1, 0, 0, half);
      const m = pocketBlock(q, 0, 0, 20, 10, 6, [{ pts: quad(12, 3, 20, 7), d: 4, right: [3, 7] }]);
      expect(meshVolume(m)).toBeCloseTo((half ? 0.5 : 1) * (20 * 10 * 12 - 8 * 4 * 8), 2);
    }
  });
});
