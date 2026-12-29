import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { partVolume, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { blowSetup, compSetup, extruderFrame, filmFrame, injectionFrame, shearFrame, thermoSetup } from './frames';
import { plasticsModule } from './index';
import { blowTimeline } from './scene';

const mat = getMaterial(plasticsModule.defaultMaterial!);
const vals = (mode: string, o: Record<string, number | string> = {}) => ({ ...defaultValues(plasticsModule.inputs), mode, ...o });
const scene = (mode: string, p: number, cutaway = false, o = {}): SolidScene => plasticsModule.solid!(vals(mode, o), mat, p, { strain: false, cutaway });
const has = (s: SolidScene, id: string) => s.parts.some((q) => q.id === id);
const part = (s: SolidScene, id: string) => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q;
};
const range = (s: SolidScene, id: string, e: 0 | 1 | 2) => {
  const m = part(s, id).mesh.positions;
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = e; i < m.length; i += 3) { lo = Math.min(lo, m[i]); hi = Math.max(hi, m[i]); }
  return [lo, hi];
};
const vol = (s: SolidScene, ...ids: string[]) => ids.reduce((v, id) => v + (has(s, id) ? partVolume(part(s, id)) : 0), 0);

describe('3D polymer scenes', () => {
  it('injection: the melt fills the cavity in step with the screw, then skin + core keep the volume of the part', () => {
    const g = injectionFrame(vals('injection'), mat, 1);
    const V = g.t.V * 0.5 ** 3;
    for (const u of [0.25, 0.5, 0.75, 0.95]) {
      const f = injectionFrame(vals('injection'), mat, u * g.tl.end('inject'));
      const s = scene('injection', u * g.tl.end('inject'));
      expect(vol(s, 'melt') / V, `fill ${u}`).toBeCloseTo(f.shot, 1);
    }
    for (const p of [g.tl.end('pack'), (g.tl.end('pack') + g.tl.end('cool')) / 2, g.tl.end('cool'), 0.95, 1]) expect(vol(scene('injection', p), 'part', 'melt') / V, `@${p}`).toBeCloseTo(1, 2);
    // the part stays on the core until the ejector moves
    const s = scene('injection', g.tl.end('open'));
    expect(range(s, 'part', 0)[0]).toBeCloseTo(range(s, 'mould-moving', 0)[1] - (g.d - g.w) * 0.5, 1);
  });

  it('blow moulding: the wall keeps its volume and ends on the cavity', () => {
    const [a, b] = [blowTimeline.start('blow') + 1e-6, blowTimeline.end('blow')];
    const v = linspace(a, b, 9).map((p) => vol(scene('blow_molding', p), 'parison'));
    expect(Math.max(...v) / Math.min(...v)).toBeLessThan(1.03);
    const f = blowSetup(vals('blow_molding'), mat, b);
    const s = scene('blow_molding', b);
    expect(range(s, 'parison', 0)[1] * f.k).toBeCloseTo(f.Rb, 1);
    // the halves meet in the middle and move apart by the same way
    expect(range(s, 'mould-left', 0)[1]).toBeCloseTo(0, 6);
    const end = scene('blow_molding', 1);
    expect(range(end, 'mould-right', 0)[0]).toBeCloseTo(-range(end, 'mould-left', 0)[1], 6);
  });

  it('mould halves are full blocks less their half of the bottle', () => {
    const f = blowSetup(vals('blow_molding'), mat, 0.6);
    const box = ((f.Rb + 46) * (f.H + 42) * 2 * (f.Rb + 30)) / f.k ** 3;
    const s = scene('blow_molding', 0.6);
    expect(vol(s, 'mould-left')).toBeLessThan(box);
    expect(vol(s, 'mould-left')).toBeCloseTo(vol(s, 'mould-right'), 3);
    expect(vol(scene('blow_molding', 0.6, true), 'mould-left') / vol(s, 'mould-left')).toBeCloseTo(0.5, 2);
  });

  it('thermoforming: the sheet keeps its volume and never enters the mould', () => {
    const v = linspace(0, 1, 11).map((p) => vol(scene('thermoforming', p), 'sheet'));
    expect(Math.max(...v) / Math.min(...v)).toBeLessThan(1.02);
    const f = thermoSetup(vals('thermoforming'), mat, 1);
    expect(range(scene('thermoforming', 1), 'sheet', 1)[0] * f.k).toBeGreaterThan(-0.01);
  });

  it('extruder: true diameters, the screw runs inside the barrel', () => {
    const f = extruderFrame(vals('extrusion_poly'), mat, 0.4);
    const s = scene('extrusion_poly', 0.4);
    const [lo, hi] = range(s, 'screw', 1);
    expect(hi).toBeLessThan((f.R + 0.01) / f.k);
    expect(hi - lo).toBeGreaterThan((2 * f.R - 3) / f.k);
    expect(range(s, 'extrudate', 1)[1]).toBeCloseTo(f.extMm / 2, 2);
    expect(range(s, 'die-melt', 1)[1]).toBeLessThan(f.D / 2);
    // half a turn turns the flight to the other side
    expect(part(scene('extrusion_poly', 0.4), 'screw').mesh.positions).not.toEqual(part(scene('extrusion_poly', 0.44), 'screw').mesh.positions);
  });

  it('blown film: bubble and lay-flat web have the solved sizes', () => {
    const v = vals('blown_film');
    const f = filmFrame(v, 0.5);
    const s = scene('blown_film', 0.5);
    expect(range(s, 'bubble', 0)[1]).toBeCloseTo((f.Dd * f.BUR) / 2, 0);
    // the girth stays: flat width = π D_f / 2
    const [z0, z1] = range(s, 'web', 2);
    expect((z1 - z0) / ((Math.PI * f.Dd * f.BUR) / 2)).toBeCloseTo(1, 1);
    expect(range(scene('blown_film', 1), 'roll', 1)[1]).toBeGreaterThan(range(scene('blown_film', 0), 'roll', 1)[1]);
  });

  it('compression: charge and flash keep their volume, the punch rests on the charge', () => {
    const v = linspace(0.2, 1, 17).map((p) => vol(scene('compression_molding', p), 'charge', 'flash'));
    expect(Math.max(...v) / Math.min(...v)).toBeLessThan(1.03);
    for (const p of [0.3, 0.4, 0.6]) {
      const f = compSetup(vals('compression_molding'), mat, p);
      if (!f.f.touching) continue;
      const g = Math.min(f.f.gap, f.f.h0) / f.k;
      expect(range(scene('compression_molding', p), 'punch', 1)[0], `@${p}`).toBeCloseTo(g, 3);
    }
  });

  it('melt between plates: the plate moves γ·y, the melt stays in place', () => {
    const x = (p: number) => range(scene('viscosity', p), 'moving-plate', 0)[0];
    const f = shearFrame(vals('viscosity'), mat, 1);
    expect(x(1) - x(0)).toBeCloseTo(f.gam * f.h * 0.5, 4);
    expect(vol(scene('viscosity', 0), 'melt')).toBeCloseTo(vol(scene('viscosity', 1), 'melt'), 6);
  });

  it('composite: fibre content to scale, more strain across than along the fibres', () => {
    for (const Vf of [0.2, 0.5, 0.7]) {
      const s = scene('composite_rom', 0, false, { Vf });
      expect(vol(s, 'fibres-along') / vol(s, 'matrix-along'), `V_f ${Vf}`).toBeCloseTo(Vf, 1);
    }
    const grow = (id: string) => { const w = (p: number) => { const [a, b] = range(scene('composite_rom', p), id, 0); return b - a; }; return w(1) / w(0) - 1; };
    expect(grow('matrix-across')).toBeGreaterThan(5 * grow('matrix-along'));
    expect(grow('matrix-across')).toBeCloseTo(0.15, 2);
  });
});
