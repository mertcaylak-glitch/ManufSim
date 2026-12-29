import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { partVolume, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { ajmDepth, sod } from './draw';
import { nontradModule } from './index';
import { WIRE, ebmFrame, ecgFrame, etchFrame, ntValues, sinkFrame, wireFrame } from './scene';

const mat = getMaterial(nontradModule.defaultMaterial!);
const vals = (mode: string, o: Record<string, number | string> = {}) => ({ ...defaultValues(nontradModule.inputs), mode, ...o });
const scene = (mode: string, p: number, cutaway = false, o = {}): SolidScene => nontradModule.solid!(vals(mode, o), mat, p, { strain: false, cutaway });
const part = (s: SolidScene, id: string) => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q;
};
const range = (s: SolidScene, id: string, k: 0 | 1 | 2) => {
  const { positions } = part(s, id).mesh;
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = k; i < positions.length; i += 3) { lo = Math.min(lo, positions[i]); hi = Math.max(hi, positions[i]); }
  return [lo, hi];
};
const vol = (s: SolidScene, id: string) => partVolume(part(s, id));
const P = [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1];

describe('3D non-traditional machining scenes', () => {
  for (const mode of ['edm', 'ecm']) it(`${mode}: the cavity is the tool plus the gap, as deep as in the 2D drawing`, () => {
    const g = ntValues(vals(mode), mat);
    const v0 = vol(scene(mode, 0), 'work');
    for (const p of P) {
      const f = sinkFrame(g.V, g.t, p, mode === 'ecm' ? 7 : 4);
      const s = scene(mode, p);
      const depth = f.floor - f.top < 0.3 ? 0 : (f.floor - f.top) / f.k;
      const side = (f.bpx + 2 * f.gap) / f.k;
      expect(v0 - vol(s, 'work'), `@${p}`).toBeCloseTo(side * side * depth, 0);
      const tool = range(s, mode === 'ecm' ? 'tool' : 'electrode', 1)[0];
      if (f.phase === 'machining' && depth > 0) expect(tool + depth, `gap @${p}`).toBeCloseTo(f.gap / f.k, 3);
    }
  });

  it('the wire never touches the front of the kerf', () => {
    let cutting = 0;
    for (const p of linspace(0.1, 0.9, 9)) {
      const f = wireFrame(p);
      if (f.phase !== 'machining') continue;
      cutting++;
      const { positions } = part(scene('wire_edm', p), 'wire').mesh;
      // the vertical run of the wire is the part of the mesh nearest to x = 0
      let right = -Infinity;
      for (let i = 0; i < positions.length; i += 3) if (Math.abs(positions[i]) < 1) right = Math.max(right, positions[i]);
      expect(right, `@${p}`).toBeGreaterThan(0.3);
      expect(right, `@${p}`).toBeLessThan((f.front - WIRE.xw) * 0.25);
    }
    expect(cutting).toBeGreaterThan(6);
    const v = P.map((p) => vol(scene('wire_edm', p), 'plate'));
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThanOrEqual(v[i - 1] + 1e-6);
    expect(v[v.length - 1]).toBeLessThan(v[0]);
  });

  it('electrochemical grinding: the wheel keeps its gap to the ground surface', () => {
    for (const p of [0.3, 0.6, 0.8]) {
      const f = ecgFrame(p);
      const s = scene('ecg', p);
      const ground = range(s, 'ground', 1)[1];
      const wheel = s.parts.filter((q) => q.id.startsWith('wheel')).reduce((lo, q) => { for (let i = 1; i < q.mesh.positions.length; i += 3) lo = Math.min(lo, q.mesh.positions[i]); return lo; }, Infinity);
      expect(f.phase).toBe('machining');
      expect(Number.isFinite(ground)).toBe(true);
      expect(wheel).toBeGreaterThan((f.yTop - f.yg) * 0.4 - 1e-3);
    }
  });

  it('chemical machining: depth and undercut are the etched ones, in mm', () => {
    const g = ntValues(vals('cm'), mat);
    const v0 = vol(scene('cm', 0), 'plate');
    let last = v0;
    for (const p of P) {
      const f = etchFrame(g.d, g.Ef, g.t, p);
      const s = scene('cm', p);
      const { positions } = part(s, 'plate').mesh;
      let low = 0;
      // the floor in the middle of the pocket: highest point of the plate there
      for (let i = 0; i < positions.length; i += 3) if (Math.abs(positions[i]) < 1e-3 && Math.abs(positions[i + 2]) < 1e-3 && positions[i + 1] > -g.d - 0.01) low = positions[i + 1];
      if (f.depth * f.k > 0.2) expect(-low, `@${p}`).toBeCloseTo(f.depth, 3);
      const v = vol(s, 'plate');
      expect(v).toBeLessThanOrEqual(last + 1e-6);
      last = v;
    }
    expect(last).toBeLessThan(v0);
  });

  for (const mode of ['wjm', 'awjm', 'lbm', 'ebm', 'usm', 'ajm']) it(`${mode}: material is only ever removed`, () => {
    const id = mode === 'usm' || mode === 'ebm' || mode === 'ajm' ? 'work' : 'plate';
    const v = linspace(0, 1, 13).map((p) => vol(scene(mode, p), id));
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThanOrEqual(v[i - 1] * (1 + 1e-6));
    expect(v[v.length - 1]).toBeLessThan(v[0] * 0.9999);
  });

  it('electron beam: every finished hole goes through the plate', () => {
    const solidPlate = vol(scene('ebm', 0), 'work');
    const holes = (p: number) => { const f = ebmFrame(p); return f.hole + f.depth; };
    const one = Math.PI * 26 * ((3.4 ** 2 + 3.4 * 2.4 + 2.4 ** 2) / 3) * 0.25 ** 3;
    const s = scene('ebm', 1);
    expect(holes(1)).toBeGreaterThan(3.9);
    expect((solidPlate - vol(s, 'work')) / one).toBeCloseTo(4, 0);
  });

  it('abrasive jet: the groove is as deep as in the 2D section', () => {
    const s = scene('ajm', 1);
    const { positions } = part(s, 'work').mesh;
    const deepest = Math.max(...linspace(0, 1, 200).map((u) => ajmDepth(sod(u))));
    let low = 0;
    for (let i = 0; i < positions.length; i += 3) if (positions[i + 1] > -20 * 0.25) low = Math.min(low, positions[i + 1]);
    expect(-low).toBeLessThanOrEqual(deepest * 0.25 + 1e-6);
    expect(-low).toBeGreaterThan(deepest * 0.25 * 0.9);
  });

  for (const mode of ['edm', 'ecm', 'usm', 'cm', 'wjm', 'awjm', 'lbm', 'ebm', 'ajm']) it(`${mode}: the cutaway shows one half of the work`, () => {
    const id = mode === 'cm' || mode === 'wjm' || mode === 'awjm' || mode === 'lbm' ? 'plate' : 'work';
    expect(vol(scene(mode, 0.6, true), id) / vol(scene(mode, 0.6), id)).toBeCloseTo(0.5, 2);
  });
});
