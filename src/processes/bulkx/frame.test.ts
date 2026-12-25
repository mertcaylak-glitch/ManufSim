import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { BULKX_SCENES, type BulkXMode } from './scene';

describe('bulk deformation gallery animations', () => {
  it('all 10 bulk-forming scenes animate cleanly', () => {
    for (const mode of Object.keys(BULKX_SCENES) as BulkXMode[]) {
      const a = JSON.stringify(BULKX_SCENES[mode](0));
      const b = JSON.stringify(BULKX_SCENES[mode](0.65));
      expect(a, mode).not.toBe(b);
      for (const p of linspace(0, 1, 11)) {
        expect(BULKX_SCENES[mode](p).shapes.length).toBeGreaterThan(0);
      }
    }
  });
});
