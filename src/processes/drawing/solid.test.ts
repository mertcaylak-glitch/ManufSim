import { describe, expect, it } from 'vitest';
import { totalWorkVolume, type SolidScene, type TriangleMesh } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { drawingModule } from './index';

const mat = getMaterial(drawingModule.defaultMaterial!);
const base = defaultValues(drawingModule.inputs);
const scene = (o: Record<string, number | string>, p: number, cutaway = false): SolidScene => drawingModule.solid!({ ...base, ...o }, mat, p, { strain: false, cutaway });
const part = (s: SolidScene, id: string): TriangleMesh => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q.mesh;
};
/** Largest distance from the x axis of the vertices with x in [a, b]. */
const radius = (m: TriangleMesh, a: number, b: number) => {
  let r = 0;
  for (let i = 0; i < m.positions.length; i += 3) if (m.positions[i] >= a && m.positions[i] <= b) r = Math.max(r, Math.hypot(m.positions[i + 1], m.positions[i + 2]));
  return r;
};
const range = (m: TriangleMesh, k: 0 | 1 | 2) => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = k; i < m.positions.length; i += 3) { lo = Math.min(lo, m.positions[i]); hi = Math.max(hi, m.positions[i]); }
  return [lo, hi];
};

const SINGLE = ['wire_single', 'tube_sinking', 'tube_fixed_plug', 'tube_floating_plug', 'tube_moving_mandrel'];

describe('3D drawing scenes', () => {
  for (const drawType of SINGLE) {
    it(`${drawType}: the stock keeps its volume and leaves the die with the solved diameter`, () => {
      const v0 = totalWorkVolume(scene({ drawType }, 0));
      for (const p of [0.03, 0.25, 0.5, 0.75, 1]) expect(Math.abs(totalWorkVolume(scene({ drawType }, p)) / v0 - 1), `@${p}`).toBeLessThan(0.004);
      const s = scene({ drawType }, 0.6);
      expect(s.scale).toBe('To scale');
      const stock = part(s, 'stock-0');
      const [back, front] = range(stock, 0);
      expect(2 * radius(stock, back, back + 0.01)).toBeCloseTo(base.D0 as number, 2);
      expect(2 * radius(stock, front - 0.01, front)).toBeCloseTo(base.Df as number, 2);
      // cutting the picture open removes exactly a quarter of the stock
      expect(totalWorkVolume(scene({ drawType }, 0.6, true)) / totalWorkVolume(s)).toBeCloseTo(0.75, 2);
    });
  }

  it('front and rear end move in the ratio of the areas (v·A = constant)', () => {
    const at = (p: number) => range(part(scene({ drawType: 'wire_single' }, p), 'stock-0'), 0);
    const [a, b] = [at(0.3), at(0.9)];
    const R = ((base.D0 as number) / (base.Df as number)) ** 2;
    expect((b[1] - a[1]) / (b[0] - a[0])).toBeCloseTo(R, 3);
  });

  it('an overloaded wire necks and breaks: two pieces, same volume, the pull drops to zero', () => {
    const o = { drawType: 'wire_single', D0: 10, Df: 4 };
    const before = scene(o, 0.1);
    const after = scene(o, 0.6);
    expect(before.parts.filter((p) => p.id.startsWith('stock')).length).toBe(1);
    expect(after.parts.filter((p) => p.id.startsWith('stock')).length).toBe(2);
    expect(after.vectors).toHaveLength(0);
    expect(Math.abs(totalWorkVolume(after) / totalWorkVolume(scene(o, 0)) - 1)).toBeLessThan(0.02);
    expect(range(part(after, 'stock-1'), 0)[0]).toBeGreaterThan(range(part(after, 'stock-0'), 0)[1]);
  });

  it('the plug stands still, the moving mandrel travels with the product', () => {
    const x = (drawType: string, id: string, p: number) => range(part(scene({ drawType }, p), id), 0)[1];
    expect(x('tube_fixed_plug', 'plug', 0.9)).toBeCloseTo(x('tube_fixed_plug', 'plug', 0.2), 6);
    expect(x('tube_floating_plug', 'plug', 0.9)).toBeCloseTo(x('tube_floating_plug', 'plug', 0.2), 6);
    const front = (p: number) => range(part(scene({ drawType: 'tube_moving_mandrel' }, p), 'stock-0'), 0)[1];
    expect(x('tube_moving_mandrel', 'mandrel', 0.9) - x('tube_moving_mandrel', 'mandrel', 0.2)).toBeCloseTo(front(0.9) - front(0.2), 4);
  });

  it('tandem: one drum and one die per station, the data strip is that of the 2D view', () => {
    const s = scene({ drawType: 'wire_tandem', passes: 3 }, 0.5);
    for (const i of [1, 2, 3]) { part(s, `drum-${i}`); part(s, `nib-${i}`); }
    expect(s.hud.map((h) => h[0])).toContain('Speed ratio v_N / v₀');
  });
});
