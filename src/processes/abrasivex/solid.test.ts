import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { partVolume, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { cmpTopography, dressingFrame, electroFrame, honingFrame, magneticFrame, superfinishingFrame, threadGrindingFrame } from './frames';
import { abrasivexModule } from './index';

const mat = getMaterial(abrasivexModule.defaultMaterial!);
const scene = (op: string, p: number, cutaway = false): SolidScene => abrasivexModule.solid!({ ...defaultValues(abrasivexModule.inputs), op }, mat, p, { strain: false, cutaway });
const part = (s: SolidScene, id: string) => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q;
};
const pts = (s: SolidScene, id: string) => {
  const m = part(s, id).mesh.positions;
  return Array.from({ length: m.length / 3 }, (_, i) => ({ x: m[3 * i], y: m[3 * i + 1], z: m[3 * i + 2] }));
};
const range = (v: number[]) => [Math.min(...v), Math.max(...v)];
const PS = linspace(0, 1, 11);

describe('3D finishing scenes', () => {
  it('dressing: the diamond touches the face it cuts and the wheel only gets smaller', () => {
    let last = Infinity;
    for (const p of PS) {
      const s = scene('dressing', p);
      const f = dressingFrame(p);
      const v = partVolume(part(s, 'wheel-left')) + partVolume(part(s, 'wheel-right'));
      expect(v, `@${p}`).toBeLessThanOrEqual(last * 1.003); // stations of the meridian move with the diamond
      last = v;
      const top = range(pts(s, 'diamond').map((q) => q.y))[1];
      expect(top).toBeCloseTo(206 - f.depth, 0);
    }
  });

  it('thread grinding: groove as deep as the rib, ground up to the wheel and no further', () => {
    for (const p of [0.2, 0.6, 1]) {
      const f = threadGrindingFrame(p);
      const g = pts(scene('thread_grinding', p), 'thread');
      const [lo, hi] = range(g.map((q) => Math.hypot(q.y, q.z)));
      expect(lo).toBeCloseTo(f.R - f.h, 1);
      expect(hi).toBeCloseTo(f.R, 1);
      expect(range(g.map((q) => q.x + 355))[1]).toBeLessThanOrEqual(f.xW + f.pitch / 2 + 1e-3);
      // a groove stands under the wheel at the top of the work
      const root = g.filter((q) => q.y > 0 && Math.abs(q.z) < 1 && Math.hypot(q.y, q.z) < f.R - f.h + 0.1).map((q) => Math.abs(q.x + 355 - f.xW));
      expect(Math.min(...root)).toBeLessThan(1.5);
    }
  });

  it('honing: the stones touch the bore wall and stay inside it', () => {
    for (const p of PS) {
      const s = scene('honing', p, true);
      const r = range(pts(s, 'stones').map((q) => Math.hypot(q.x, q.z)))[1];
      expect(r).toBeCloseTo(honingFrame(p).R - 0.4, 0);
      expect(r).toBeLessThan(honingFrame(p).R);
    }
  });

  it('superfinishing: the stone lies on the cylinder without cutting into it', () => {
    for (const p of PS) {
      const s = scene('superfinishing', p);
      const f = superfinishingFrame(p);
      const q = pts(s, 'stone');
      expect(Math.min(...q.map((a) => Math.hypot(a.y, a.z)))).toBeGreaterThan(f.R - 0.6);
      const [a, b] = range(q.map((c) => c.x + 390));
      expect((a + b) / 2).toBeCloseTo(f.xs, 3);
    }
  });

  it('CMP: copper is removed from above, the trenches stay full', () => {
    const v = PS.map((p) => partVolume(part(scene('cmp', p), 'copper')));
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThanOrEqual(v[i - 1] + 1e-6);
    expect(v[v.length - 1]).toBe(0);
    expect(partVolume(part(scene('cmp', 1), 'copper-trench'))).toBeCloseTo(partVolume(part(scene('cmp', 0), 'copper-trench')), 6);
    // the pad never dips into the copper under it
    for (const p of PS) {
      const t = cmpTopography(p);
      expect(range(pts(scene('cmp', p), 'detail-pad').map((q) => q.y))[0]).toBeGreaterThanOrEqual(t.over + t.step);
    }
  });

  it('magnetic polishing: nine balls on the float, the shaft reaches them only when it is lowered', () => {
    const s = scene('magnetic_polishing', 0.5, true);
    expect(part(s, 'ball-marks').instances).toHaveLength(27);
    expect(range(pts(s, 'balls').map((q) => q.y))[0]).toBeCloseTo(range(pts(s, 'float').map((q) => q.y))[1], 3);
    const low = (p: number) => range(pts(scene('magnetic_polishing', p), 'shaft').map((q) => q.y))[0];
    expect(low(0) - low(0.5)).toBeCloseTo(magneticFrame(0).lift, 3);
  });

  it('electropolishing: peaks go first, the mean level sinks with the charge', () => {
    const h = (p: number) => { const y = pts(scene('electropolishing', p, true), 'work').map((q) => q.y).filter((v) => v > -80); return { mean: y.reduce((a, b) => a + b, 0) / y.length, span: range(y)[1] - range(y)[0] }; };
    const [a, b] = [h(0), h(1)];
    expect(b.span).toBeLessThan(a.span * 0.1);
    expect(a.mean - b.mean).toBeGreaterThan(electroFrame(1).rec * 0.7);
    expect(a.mean - b.mean).toBeLessThan(electroFrame(1).rec * 1.3);
  });
});
