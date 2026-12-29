/**
 * Every 3D scene of every module: all select combinations, and each number input at its limits. The per-module
 * `solid.test.ts` files hold the process physics; here the meshes, texts and the camera frame must be sound.
 */
import { describe, expect, it } from 'vitest';
import { isMeshValid, meshVolume, type SolidScene } from '../core/solid3d';
import { extentPoints, fitCamera } from '../core/solidView';
import type { ProcessModule, Values } from '../core/types';
import { PROCESS_MODULES } from './registry';
import { materialOf, selectCombos, starts } from './testUtils';

const STEPS = [0, 0.25, 0.5, 0.75, 1];

/** Every operation with each visible number input at its minimum and maximum. */
function limits(mod: ProcessModule): Values[] {
  return starts(mod).flatMap((v) => mod.inputs.flatMap((f) => (f.kind === 'number' && (f.showIf?.(v) ?? true) ? [f.min, f.max].filter((x): x is number => x !== undefined).map((x) => ({ ...v, [f.key]: x })) : [])));
}

function check(s: SolidScene, name: string) {
  expect(s.parts.length, name).toBeGreaterThan(0);
  expect(new Set(s.parts.map((p) => p.id)).size, `${name}: part ids`).toBe(s.parts.length);
  for (const part of s.parts) {
    if (!isMeshValid(part.mesh)) throw new Error(`${name}: invalid mesh ${part.id}`);
    // closed and turned outwards
    if (part.mesh.indices.length > 0 && !(meshVolume(part.mesh) > 0)) throw new Error(`${name}: ${part.id} has volume ${meshVolume(part.mesh)}`);
  }
  for (const v of s.vectors ?? []) for (const q of [v.from, v.to]) if (![q.x, q.y, q.z].every(Number.isFinite)) throw new Error(`${name}: arrow ${v.label}`);
  for (const l of s.labels ?? []) if (![l.at.x, l.at.y, l.at.z].every(Number.isFinite)) throw new Error(`${name}: label ${l.text}`);
  const text = JSON.stringify([s.hud, s.view, s.scale, s.strainNote, s.stages, s.labels?.map((l) => l.text), s.vectors?.flatMap((v) => (v.label ? [v.label] : []))]);
  if (/NaN|Infinity|undefined/.test(text)) throw new Error(`${name}: ${text}`);
}

describe('3D scenes of every module', () => {
  for (const mod of PROCESS_MODULES.filter((m) => m.solid)) {
    it(mod.id, () => {
      const solid = mod.solid!;
      let seen = 0;
      for (const v of [...selectCombos(mod, 120), ...limits(mod)]) {
        const m = materialOf(mod, v);
        if (!(mod.hasSolid?.(v) ?? true) || !mod.compute(v, m).ok) continue;
        seen++;
        const name = `${mod.id} ${JSON.stringify(v)}`;
        const full = { strain: false, cutaway: false };
        const frames = STEPS.map((p) => solid(v, m, p, full));
        frames.forEach((s, i) => check(s, `${name} @${STEPS[i]}`));
        check(solid(v, m, 0.5, { strain: true, cutaway: true }), `${name} cut`);
        // the picture frame must not move or grow during the animation
        for (const s of frames) expect(s.clipBox, name).toEqual(frames[0].clipBox);
        const cam = fitCamera(extentPoints([frames[0], frames[2], frames[4]], 20), { x: 0.66, y: 0.5, z: 0.74 }, 0.6, 2);
        expect(Number.isFinite(cam.distance), name).toBe(true);
      }
      expect(seen).toBeGreaterThan(0);
    }, 240_000);
  }
});
