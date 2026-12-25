import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { PLASTICX_SCENES, type PlasticXMode } from './scene';

describe('plastics & composite gallery animations', () => {
  it('all 15 scenes animate and produce valid shapes', () => {
    for (const mode of Object.keys(PLASTICX_SCENES) as PlasticXMode[]) {
      const a = JSON.stringify(PLASTICX_SCENES[mode](0));
      const b = JSON.stringify(PLASTICX_SCENES[mode](0.6));
      expect(a, mode).not.toBe(b);
      for (const p of linspace(0, 1, 11)) {
        expect(PLASTICX_SCENES[mode](p).shapes.length).toBeGreaterThan(0);
      }
    }
  });
});
