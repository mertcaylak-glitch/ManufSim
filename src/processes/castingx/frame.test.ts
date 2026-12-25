import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { CASTX_SCENES, type CastXMode } from './scene';

describe('casting gallery animations', () => {
  it('all 13 casting scenes animate cleanly', () => {
    for (const mode of Object.keys(CASTX_SCENES) as CastXMode[]) {
      const a = JSON.stringify(CASTX_SCENES[mode](0));
      const b = JSON.stringify(CASTX_SCENES[mode](0.65));
      expect(a, mode).not.toBe(b);
      for (const p of linspace(0, 1, 11)) {
        expect(CASTX_SCENES[mode](p).shapes.length).toBeGreaterThan(0);
      }
    }
  });
});
