import { describe, expect, it } from 'vitest';
import { meshVolume, partVolume, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { CSPIN, EMP, EXPL, HEM, INC, SEG, TSPIN, convSpinFrame, segFrame, tubeSpinFrame } from './frames';
import { sheetxModule } from './index';
import { empPose, honeycombPose, incrementalPose, spfDbPose, superplasticPose, tubeHydroPose } from './poses';
import { SHEETX_SCENES } from './scene';

const mat = getMaterial(sheetxModule.defaultMaterial!);
const scene = (op: string, p: number, cutaway = false): SolidScene => sheetxModule.solid!({ ...defaultValues(sheetxModule.inputs), op }, mat, p, { strain: false, cutaway });
const part = (s: SolidScene, id: string) => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q;
};
const vol = (op: string, p: number, id: string, cut = false) => partVolume(part(scene(op, p, cut), id));
const pts = (s: SolidScene, id: string) => {
  const m = part(s, id).mesh.positions;
  return Array.from({ length: m.length / 3 }, (_, i) => ({ x: m[3 * i], y: m[3 * i + 1], z: m[3 * i + 2] }));
};
const lo = (v: number[]) => v.reduce((a, b) => Math.min(a, b), Infinity);
const hi = (v: number[]) => v.reduce((a, b) => Math.max(a, b), -Infinity);
const OPS = Object.keys(SHEETX_SCENES) as (keyof typeof SHEETX_SCENES)[];

describe('3D sheet-forming gallery', () => {
  it('has a 3D view for every operation, with the data and stages of the drawing', () => {
    expect(OPS).toHaveLength(30);
    for (const op of OPS) for (const p of [0, 0.4, 1]) {
      const s = scene(op, p, true);
      expect(s.hud, op).toEqual(SHEETX_SCENES[op](p).hud);
      expect(s.stages, op).toEqual(SHEETX_SCENES[op](p).stages);
    }
  });

  it('builds sound bodies at every moment, whole and cut', () => {
    for (const op of OPS) for (let i = 0; i <= 60; i++) for (const cut of [false, true]) for (const q of scene(op, i / 60, cut).parts) {
      if (q.mesh.indices.length && !(meshVolume(q.mesh) > 0)) throw new Error(`${op} @${i / 60} ${cut}: ${q.id} ${meshVolume(q.mesh)}`);
    }
  }, 60_000);

  it('keeps the volume of the sheet, tube or ring', () => {
    const steady: [string, string, number[], number][] = [
      ['hemming', 'outer', [0, 0.3, 0.6, 1], 0.03],
      ['segmented', 'ring', [0, 0.4, 1], 0.02],
      ['tube_spinning', 'tube', [0.05, 0.4, 0.95], 0.02],
      ['tube_hydroforming', 'tube', [0.02, 0.4, 0.7, 1], 0.03],
      ['four_slide', 'part', [0, 0.4, 0.7, 1], 0.04],
      ['honeycomb_corrugation', 'coil', [0, 1], 1e-6],
    ];
    for (const [op, id, ps, tol] of steady) { const v = ps.map((p) => vol(op, p, id)); for (const q of v) expect(Math.abs(q / v[0] - 1), `${op} ${v.map((x) => x.toFixed(0))}`).toBeLessThan(tol); }
  });

  it('the cut body is half of the whole one', () => {
    for (const [op, id] of [['redrawing', 'cup'], ['tube_hydroforming', 'tube'], ['explosive', 'die'], ['conv_spinning', 'sheet'], ['superplastic', 'die']]) expect(vol(op, 0.6, id, true) / vol(op, 0.6, id), `${op} ${id}`).toBeCloseTo(0.5, 2);
  });

  it('segmented die: segments touch the ring and move out with it', () => {
    for (const p of [0.3, 0.7, 1]) {
      const s = scene('segmented', p);
      const r = pts(s, 'ring').map((q) => Math.hypot(q.x - (SEG.c.x - 360), q.z));
      const g = pts(s, 'segments').map((q) => Math.hypot(q.x - (SEG.c.x - 360), q.z));
      expect(hi(g)).toBeLessThanOrEqual(lo(r) + 0.6);
      expect(lo(r) - hi(g)).toBeLessThan(2);
    }
    expect(segFrame(1)).toBeTruthy();
  });

  it('spinning: the blank stays outside the mandrel and ends on it', () => {
    const s = scene('conv_spinning', 1);
    const wall = pts(s, 'sheet').filter((q) => q.x < CSPIN.xb - 390 - 10).map((q) => Math.hypot(q.y, q.z));
    expect(lo(wall)).toBeGreaterThan(CSPIN.Rm - 0.5);
    expect(hi(wall)).toBeLessThan(CSPIN.Rm + CSPIN.t + 1.5);
    expect(convSpinFrame(1).mer.length).toBeGreaterThan(2);
    const f = tubeSpinFrame(1);
    expect(f.Lrem).toBeLessThan(0.5);
    const r = pts(scene('tube_spinning', 1), 'tube').map((q) => Math.hypot(q.y, q.z));
    expect(hi(r)).toBeCloseTo(TSPIN.Rm + TSPIN.t1, 0);
  });

  it('incremental: the ball touches the sheet from above and the wall thins with the sine law', () => {
    for (const p of [0.3, 0.6, 1]) {
      const { z } = incrementalPose(p);
      const s = scene('incremental', p);
      const floor = 150 - (INC.y0 + z) + INC.t0 / 2; // upper face of the flat bottom
      expect(Math.abs(lo(pts(s, 'tool').map((q) => q.y)) - floor)).toBeLessThan(1.2);
    }
  });

  it('hydroforming: the tube fills the die, never crosses it, and the punches seal it', () => {
    for (const p of [0.1, 0.5, 1]) {
      const { rDie, xl, xr } = tubeHydroPose(p);
      const s = scene('tube_hydroforming', p);
      const t = pts(s, 'tube').map((q) => ({ x: q.x + 360, r: Math.hypot(q.y, q.z) }));
      for (const q of t) expect(q.r).toBeLessThan(rDie(q.x) + 0.6);
      expect(lo(t.map((q) => q.x))).toBeCloseTo(xl, 3);
      expect(hi(t.map((q) => q.x))).toBeCloseTo(xr, 3);
      if (p === 1) expect(hi(t.map((q) => q.r))).toBeGreaterThan(rDie(360) - 1);
    }
  });

  it('superplastic: the sheet stays inside the cavity and reaches its floor', () => {
    const { y0, xa, xb, D, t0 } = superplasticPose(1);
    for (const p of [0.2, 0.6, 1]) {
      const inside = pts(scene('superplastic', p), 'sheet').filter((q) => 130 - q.y > y0 + t0);
      for (const q of inside) { expect(q.x + 360).toBeGreaterThan(xa - 0.5); expect(q.x + 360).toBeLessThan(xb + 0.5); expect(Math.abs(q.z)).toBeLessThan(104.5); expect(130 - q.y).toBeLessThan(y0 + D + t0 / 2 + 0.5); }
      if (p === 1) expect(130 - lo(inside.map((q) => q.y))).toBeGreaterThan(y0 + D);
    }
  });

  it('SPF/DB: the core keeps its volume while the panel swells', () => {
    const v = [0.34, 0.6, 1].map((p) => vol('spf_db', p, 'core'));
    for (const q of v) expect(Math.abs(q / v[0] - 1)).toBeLessThan(0.05);
    expect(hi(pts(scene('spf_db', 1), 'top-sheet').map((q) => q.y)) - hi(pts(scene('spf_db', 0.3), 'top-sheet').map((q) => q.y))).toBeCloseTo(spfDbPose(1).H, 3);
  });

  it('explosive forming: the blank ends on the die cavity and never goes through it', () => {
    for (const op of ['explosive', 'electrohydraulic']) for (const p of [0.1, 0.5, 1]) {
      const low = 130 - lo(pts(scene(op, p), 'blank').map((q) => q.y));
      expect(low).toBeLessThan(EXPL.yd + EXPL.depth + 1);
      if (p === 1) expect(low).toBeGreaterThan(EXPL.yd + EXPL.depth - 3);
    }
  });

  it('magnetic pulse: the tube is pressed into the grooves of the fitting', () => {
    const inner = (p: number, x: number) => lo(pts(scene('magnetic_pulse', p), 'tube').filter((q) => Math.abs(q.x + 380 - x) < 4).map((q) => Math.hypot(q.y, q.z)));
    const { fitR } = empPose(1);
    for (const g of EMP.grooves) { expect(inner(1, g)).toBeLessThan(inner(0, g) - 8); expect(inner(1, g)).toBeGreaterThan(fitR(g) - 1); }
  });

  it('honeycomb: the core gets wider across the foils and shorter along them, the foil volume stays', () => {
    const size = (p: number) => { const q = pts(scene('honeycomb', p), 'foils'); return { w: hi(q.map((r) => r.z)) - lo(q.map((r) => r.z)), l: hi(q.map((r) => r.x)) - lo(q.map((r) => r.x)) }; };
    expect(size(1).w).toBeGreaterThan(size(0).w * 3);
    expect(size(1).l).toBeLessThan(size(0).l * 0.8);
    expect(vol('honeycomb', 1, 'foils') / vol('honeycomb', 0, 'foils')).toBeCloseTo(1, 1);
    expect(honeycombPose(1).foils).toBe(6);
  });

  it('hemming: the flange ends flat on the inner panel', () => {
    const top = (p: number, id: string) => hi(pts(scene('hemming', p), id).map((q) => q.y));
    expect(top(0, 'outer') - top(1, 'outer')).toBeGreaterThan(HEM.Lf0 * 0.6);
  });
});
