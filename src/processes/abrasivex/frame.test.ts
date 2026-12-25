import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { ABRASIVEX_SCENES, type AbrasiveXMode } from './scene';

describe('abrasive finishing gallery animations', () => {
  it('every scene renders distinct start and end frames', () => {
    for (const mode of Object.keys(ABRASIVEX_SCENES) as AbrasiveXMode[]) {
      const a = JSON.stringify(ABRASIVEX_SCENES[mode](0));
      const b = JSON.stringify(ABRASIVEX_SCENES[mode](0.65));
      expect(a, mode).not.toBe(b);
      for (const p of linspace(0, 1, 11)) {
        expect(ABRASIVEX_SCENES[mode](p).shapes.length).toBeGreaterThan(0);
      }
    }
  });
});
