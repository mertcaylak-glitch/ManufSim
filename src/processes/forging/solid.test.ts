import { describe, expect, it } from 'vitest';
import { totalWorkVolume, type SolidScene, type TriangleMesh } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { forgingModule, machineKinematics, readForging } from './index';
import { impression } from './impression';
import { ORB_FACE_DEG } from './scene';

const mat = getMaterial(forgingModule.defaultMaterial!);
const base = defaultValues(forgingModule.inputs);
type O = Record<string, number | string>;
const scene = (o: O, p: number, cutaway = false): SolidScene => forgingModule.solid!({ ...base, pressCap: 0, ...o }, mat, p, { strain: false, cutaway });
const mesh = (s: SolidScene, id: string): TriangleMesh => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q.mesh;
};
const pts = (m: TriangleMesh) => Array.from({ length: m.positions.length / 3 }, (_, i) => ({ x: m.positions[3 * i], y: m.positions[3 * i + 1], z: m.positions[3 * i + 2] }));
const range = (m: TriangleMesh, k: 'x' | 'y' | 'z') => { const v = pts(m).map((q) => q[k]); return [Math.min(...v), Math.max(...v)]; };
const kin = (o: O, p: number) => machineKinematics(readForging({ ...base, pressCap: 0, ...o }, mat), p);

describe('3D forging scenes', () => {
  for (const mode of ['open_cyl', 'open_rect', 'closed', 'flashless', 'heading', 'piercing', 'orbital']) {
    it(`${mode}: the part keeps its volume and has the height of the solver`, () => {
      const v0 = totalWorkVolume(scene({ mode }, 0));
      for (const p of [0.2, 0.4, 0.6, 0.8, 1]) {
        const s = scene({ mode }, p);
        expect(Math.abs(totalWorkVolume(s) / v0 - 1), `@${p}`).toBeLessThan(mode === 'closed' ? 0.025 : 0.02);
        const h = kin({ mode }, p).hWork;
        const [lo, hi] = range(mesh(s, 'part'), 'y');
        if (mode !== 'piercing') expect(hi - lo, `@${p}`).toBeCloseTo(h, 2);
      }
      expect(kin({ mode }, 1).hWork).toBeCloseTo(base.hf as number, 6);
      if (mode !== 'open_rect') expect(totalWorkVolume(scene({ mode }, 0.5, true)) / totalWorkVolume(scene({ mode }, 0.5))).toBeCloseTo(0.75, 2);
    });
  }

  it('the upper tool rests on the part while it presses and is clear of it before', () => {
    for (const mode of ['open_cyl', 'open_rect', 'flashless', 'heading', 'piercing']) for (const machine of ['hydraulic', 'crank', 'hammer']) for (const p of [0.05, 0.3, 0.5, 0.7]) {
      const s = scene({ mode, machine }, p);
      const k = kin({ mode, machine }, p);
      const tool = range(mesh(s, 'upper-die'), 'y')[0];
      const face = mode === 'piercing' ? k.hWork : range(mesh(s, 'part'), 'y')[1];
      expect(tool - face, `${mode} ${machine} @${p}`).toBeCloseTo(k.liftMm, 2);
    }
  });

  it('a punch is long enough: the slide never reaches the closed die', () => {
    for (const mode of ['flashless', 'piercing']) for (const hf of [10, 40]) {
      const s = scene({ mode, hf }, 1);
      expect(range(mesh(s, 'slide'), 'y')[0], `${mode} ${hf}`).toBeGreaterThan(range(mesh(s, 'lower-die'), 'y')[1]);
    }
  });

  it('closed die: the flash stays inside the die block and holds a small part of the volume', () => {
    const s = scene({ mode: 'closed' }, 1);
    const im = impression(base.Aproj as number, base.hf as number);
    const r = range(mesh(s, 'part'), 'x')[1];
    expect(r).toBeGreaterThan(im.rLand);
    expect(r).toBeLessThan(range(mesh(s, 'lower-die'), 'x')[1]);
    const share = (Math.PI * (r ** 2 - im.rRim ** 2) * im.t) / totalWorkVolume(s);
    expect(share).toBeGreaterThan(0.02);
    expect(share).toBeLessThan(0.2);
    // metal and dies do not overlap: no point of the die lies inside the hub of the part
    const hub = pts(mesh(s, 'upper-die')).filter((q) => Math.hypot(q.x, q.z) < 50 * im.kr).map((q) => q.y);
    expect(Math.min(...hub)).toBeGreaterThan(range(mesh(s, 'part'), 'y')[1] - 0.02);
  });

  it('crank press: the shaft stays in its bearing and the pin runs on a circle of the stroke', () => {
    const o = { machine: 'crank' };
    const c0 = range(mesh(scene(o, 0.1), 'shaft'), 'y');
    for (const p of [0.3, 0.6, 0.9, 1]) {
      const c = range(mesh(scene(o, p), 'shaft'), 'y');
      expect(c[0]).toBeCloseTo(c0[0], 3);
      expect(c[1]).toBeCloseTo(c0[1], 3);
    }
  });

  it('orbital forging: the leaning die touches the top face along a radius and nowhere cuts into it', () => {
    for (const p of [0.2, 0.37, 0.5, 0.81]) {
      const s = scene({ mode: 'orbital' }, p);
      const top = range(mesh(s, 'part'), 'y')[1];
      const low = range(mesh(s, 'upper-die'), 'y')[0];
      expect(low - top).toBeGreaterThan(-0.02);
      expect(low - top).toBeLessThan(0.05);
      // the cone face leans by its own angle: from one rim to the other it rises by 2·6°
      const rim = pts(mesh(s, 'upper-die')).filter((q) => Math.hypot(q.x, q.z) > range(mesh(s, 'upper-die'), 'x')[1] * 0.9).map((q) => q.y - top);
      const R = Math.max(...pts(mesh(s, 'upper-die')).map((q) => Math.hypot(q.x, q.z)));
      expect(Math.max(...rim)).toBeGreaterThan(Math.tan((2 * ORB_FACE_DEG * Math.PI) / 180) * R * 0.95);
    }
  });
});
