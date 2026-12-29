import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { partVolume, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { additiveModule } from './index';
import { JET } from './jet';
import { LOM } from './lom';
import { solve, type DedValues, type DlpValues, type SlaValues } from './model';
import { BED, bedFrame, fffFrame, raster } from './scene';
import { dedPasses } from './solidHead';
import { dlpShape, slaField } from './solidVat';
import { TANK, VAT, dlpFrame, slaFrame } from './vat';

const mat = getMaterial(additiveModule.defaultMaterial!);
const vals = (mode: string, o: Record<string, number | string> = {}) => ({ ...defaultValues(additiveModule.inputs), mode, ...o });
const scene = (mode: string, p: number, cutaway = true, o = {}): SolidScene => additiveModule.solid!(vals(mode, o), mat, p, { strain: false, cutaway });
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

describe('3D additive scenes', () => {
  it('filament: the roads laid have the volume of the filament that was pushed in', () => {
    const g = solve(vals('fff'));
    for (const p of [0.2, 0.35, 0.8, 1]) {
      const f = fffFrame(g, p);
      const s = scene('fff', p);
      // the rounded sides of a road take a little less than h Δz
      const want = f.deposited * g.h * g.dz;
      expect(vol(s, 'layer-1', 'layer-2') / want, `@${p}`).toBeGreaterThan(0.86);
      expect(vol(s, 'layer-1', 'layer-2') / want, `@${p}`).toBeLessThan(1.02);
      // the tip rides on the road
      if (f.extruding) expect(range(s, 'nozzle', 1)[0]).toBeCloseTo(f.zTip * g.dz, 6);
    }
    expect(raster(g.a, g.h).nr).toBeGreaterThan(20);
  });

  it('powder beds: the powder is conserved while it is spread', () => {
    for (const mode of ['sls', 'lpbf', 'binder']) {
      const g = solve(vals(mode));
      const recoat = linspace(0, 1, 201).filter((p) => { const f = bedFrame(g, p); return f.layer === 1 && f.phase === 'recoat' && !f.lifted; });
      // supply, heap and bed together; the overflow is drawn with a smaller scale
      const v = recoat.filter((p) => bedFrame(g, p).blade < BED.overX[0]).map((p) => vol(scene(mode, p), 'powder'));
      expect(Math.max(...v) / Math.min(...v), mode).toBeLessThan(1.02);
    }
  });

  it('powder beds: the finished layer covers the whole footprint', () => {
    for (const [mode, p] of [['sls', 0.4999], ['lpbf', 0.4999], ['ebm', 0.4999], ['binder', 0.49]] as const) {
      const g = solve(vals(mode));
      const s = scene(mode, p);
      const L = (BED.L * g.a) / 90;
      expect(vol(s, 'layer') / (g.a * g.a * L), mode).toBeGreaterThan(0.95);
      // contour and tracks overlap at the edge (4 half tracks), the layer stands out a little
      expect(vol(s, 'layer') / (g.a * g.a * L), mode).toBeLessThan(1.2);
      expect(range(s, 'layer', 0)[1] - range(s, 'layer', 0)[0]).toBeCloseTo(g.a, 6);
    }
  });

  it('SLA: the resin keeps its volume when the part dips, rises and is levelled', () => {
    const g = solve(vals('sla')) as SlaValues;
    const W = VAT.PR - VAT.PL;
    for (const p of [0.01, 0.05, 0.08, 0.12, 0.15, 0.2, 0.23]) {
      const f = slaFrame(g, p);
      const { y, xs, zs } = slaField(f);
      const Z = zs(60);
      let v = 0;
      for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < Z.length; j++) v += (4 * VAT.level - y(xs[i], Z[j]) - y(xs[i + 1], Z[j]) - y(xs[i], Z[j + 1]) - y(xs[i + 1], Z[j + 1])) / 4 * (xs[i + 1] - xs[i]) * (Z[j + 1] - Z[j]);
      const all = (VAT.x1 - VAT.x0) * (W + 120);
      expect(Math.abs(v - VAT.arm ** 2 * f.depth) / all, `@${p}`).toBeLessThan(0.05);
      // nothing lies below the top of the part
      expect(y((VAT.PL + VAT.PR) / 2, -W / 2)).toBeLessThanOrEqual(VAT.level + f.depth + 1e-9);
    }
  });

  it('mask projection: the film stays on the layer until it lets go, the resin keeps its volume', () => {
    const g = solve(vals('dlp')) as DlpValues;
    const v: number[] = [];
    for (const p of linspace(0.201, 0.499, 12)) {
      const f = dlpFrame(g, p);
      const { film } = dlpShape(f);
      if (f.contact > 0) expect(film(242, -50)).toBeCloseTo(f.gap, 9);
      const s = scene('dlp', p, false);
      const k = g.a / (TANK.PR - TANK.PL);
      const [lo, hi] = range(s, 'resin', 1);
      expect(hi).toBeGreaterThan(lo);
      // resin block less the part that stands in it
      v.push(vol(s, 'resin') / k ** 3 - (hi / k - f.gap) * 100 * 100);
    }
    expect(Math.max(...v) / Math.min(...v)).toBeLessThan(1.02);
  });

  it('material jetting: the roller touches the layer, the layer behind it is flat', () => {
    const s = scene('mjet', 0.25);
    const k = range(s, 'part', 0)[1] - range(s, 'part', 0)[0];
    expect(k).toBeCloseTo(solve(vals('mjet')).a, 6);
    expect(range(s, 'roller', 1)[0]).toBeCloseTo(0, 6);
    expect(range(s, 'support-layer', 1)[1]).toBeCloseTo(0, 6);
    expect(range(s, 'support-layer', 1)[0]).toBeCloseTo((-JET.L * k) / 100, 6);
  });

  it('DED: every bead has the section w Δz', () => {
    const g = solve(vals('ded')) as DedValues;
    const [a, b] = [scene('ded', 0, false), scene('ded', 1, false)];
    const M = dedPasses(g);
    expect(M % 2).toBe(0);
    // from start to end: half of layer n (with the bead in the plane) and half of layer n + 1
    const beads = (2 * (M + 1)) / (2 * M + 1);
    expect((vol(b, 'beads') - vol(a, 'beads')) / (g.a * g.a * g.dz * beads)).toBeCloseTo(1, 1);
  });

  it('sheet lamination: the hot roller rolls on the sheet, the part keeps its footprint', () => {
    const g = solve(vals('lom'));
    const s = scene('lom', 0.16);
    expect(range(s, 'hot-roller', 1)[0]).toBeCloseTo(0, 6);
    expect(range(s, 'web', 1)[1]).toBeCloseTo(0, 6);
    expect(range(s, 'part', 0)[1] - range(s, 'part', 0)[0]).toBeCloseTo(g.a, 6);
    expect(LOM.L).toBeGreaterThan(0);
  });
});
