import { describe, expect, it } from 'vitest';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { isMeshValid, totalWorkVolume } from '../../core/solid3d';
import { extrusionModule } from './index';

describe('extrusion 3D solid scenes (all 6 variants + multi-port & shaped dies)', () => {
  const base = defaultValues(extrusionModule.inputs);
  const mat = getMaterial('al1100o');
  const variants: { label: string; overrides: Record<string, number | string> }[] = [
    { label: 'direct round', overrides: { type: 'direct', shape: 'round', D0: 60, Df: 20 } },
    { label: 'indirect round', overrides: { type: 'indirect', shape: 'round', D0: 60, Df: 20 } },
    { label: 'hydrostatic round', overrides: { type: 'hydrostatic', shape: 'round', D0: 60, Df: 20 } },
    { label: 'tube over mandrel', overrides: { type: 'tube', D0: 60, Df: 28, Dm: 16 } },
    { label: 'impact backward can', overrides: { type: 'impact', D0: 60, Dp: 52, L0: 40, butt: 5 } },
    { label: 'lateral side extrusion', overrides: { type: 'lateral', D0: 60, Df: 20, L0: 100 } },
    { label: 'multi-hole 4-port die', overrides: { type: 'direct', shape: 'round', D0: 80, Df: 16, holes: 4 } },
    { label: 'rectangular bar die', overrides: { type: 'direct', shape: 'rect', D0: 80, sa: 36, sb: 16 } },
  ];

  for (const { label, overrides } of variants) {
    it(`${label}: builds valid meshes & conserves 3D workpiece volume across progress 0..1`, () => {
      const vals = { ...base, ...overrides };
      for (const cutaway of [false, true]) {
        const volumes: number[] = [];
        for (const p of [0, 0.25, 0.5, 0.75, 1]) {
          const scene = extrusionModule.solid!(vals, mat, p, { cutaway, strain: true });
          expect(scene.parts.length).toBeGreaterThan(1);
          for (const part of scene.parts) {
            expect(isMeshValid(part.mesh), `${label} cutaway=${cutaway} p=${p} part=${part.id}`).toBe(true);
          }
          const vol = totalWorkVolume(scene);
          expect(vol).toBeGreaterThan(0);
          volumes.push(vol);
        }
        // When cutaway is false (or single-axisymmetric cutaway), total conserving volume is constant across all frames
        if (!cutaway || (!overrides.holes && overrides.shape !== 'rect' && overrides.type !== 'lateral')) {
          const v0 = volumes[0];
          for (const vp of volumes) {
            expect(Math.abs(vp - v0) / v0, `${label} cutaway=${cutaway}: ${volumes.join(', ')}`).toBeLessThan(0.005);
          }
        }
      }
    });
  }
});
