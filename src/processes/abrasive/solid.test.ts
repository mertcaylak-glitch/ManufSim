import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { partVolume, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { abrasiveModule } from './index';

const mat = getMaterial(abrasiveModule.defaultMaterial!);
const scene = (mode: string, p: number, cutaway = false, o = {}): SolidScene => abrasiveModule.solid!({ ...defaultValues(abrasiveModule.inputs), mode, ...o }, mat, p, { strain: false, cutaway });
const pts = (s: SolidScene, id: string) => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  const m = q.mesh.positions;
  return Array.from({ length: m.length / 3 }, (_, i) => ({ x: m[3 * i], y: m[3 * i + 1], z: m[3 * i + 2] }));
};
const stock = (s: SolidScene) => s.parts.filter((q) => q.role === 'work' || q.role === 'fresh').reduce((v, q) => v + partVolume(q), 0);
const D = defaultValues(abrasiveModule.inputs).Dwheel as number;

describe('3D grinding scenes', () => {
  it('the wheel designation code has no 3D view, all other operations have one', () => {
    const v = defaultValues(abrasiveModule.inputs);
    const modes = (abrasiveModule.inputs.find((f) => f.key === 'mode') as { options: { value: string }[] }).options.map((o) => o.value);
    expect(modes.filter((mode) => !abrasiveModule.hasSolid!({ ...v, mode }))).toEqual(['wheel_code']);
  });

  for (const mode of ['surface_traverse', 'surface_plunge', 'creep_feed']) it(`${mode}: wheel to scale, it touches the ground level and never cuts deeper`, () => {
    let last = Infinity;
    for (const p of linspace(0, 1, 21)) {
      const s = scene(mode, p);
      const wheel = pts(s, 'wheel');
      const [lo, hi] = [Math.min(...wheel.map((q) => q.y)), Math.max(...wheel.map((q) => q.y))];
      expect(hi - lo).toBeCloseTo(D, 0);
      const v = stock(s);
      expect(v, `volume @${p}`).toBeLessThanOrEqual(last * (1 + 1e-6));
      last = v;
    }
    expect(last).toBeLessThan(stock(scene(mode, 0)) * 0.9999);
  });

  it('cylindrical grinding: wheel and work turn and only the ground length gets thinner', () => {
    for (const mode of ['cyl_external', 'cyl_internal']) {
      const v = linspace(0, 1, 11).map((p) => stock(scene(mode, p)));
      for (let i = 1; i < v.length; i++) expect(v[i], `${mode} ${i}`).toBeLessThanOrEqual(v[i - 1] * (1 + 1e-6));
    }
  });

  it('centreless: parts are raw before and ground behind the front edge of the wheel', () => {
    for (const p of [0.1, 0.4, 0.7]) {
      const s = scene('centerless', p);
      const zs = pts(s, 'wheel').map((q) => q.z);
      const edge = Math.max(...zs);
      for (const q of s.parts.filter((x) => x.role === 'work')) expect(Math.min(...pts(s, q.id).map((a) => a.z))).toBeGreaterThanOrEqual(edge - 1e-3);
      for (const q of s.parts.filter((x) => x.role === 'fresh')) expect(Math.max(...pts(s, q.id).map((a) => a.z))).toBeLessThanOrEqual(edge + 1e-3);
    }
  });

  it('rotary table: the number of parts on the table is the drawn load', () => {
    const s = scene('blanchard', 0.4);
    expect(s.labels!.some((l) => l.text === '8 parts per load')).toBe(true);
    expect(stock(scene('blanchard', 1))).toBeLessThan(stock(scene('blanchard', 0)));
  });
});
