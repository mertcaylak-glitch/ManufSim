import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { partVolume, type SolidScene } from '../../core/solid3d';
import { TAU } from '../../core/tech';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { ENDM, FORM, GSHAPE, HOB, PROF, SAW, TAP, VBM, arborFrame, boringMillFrame, endMillFrame, faceGroovingFrame, formToolFrame, gearShapingFrame, hobbingFrame, knurlingFrame, profileR, reamingFrame, sawingFrame, tapFrame } from './frames';
import { machxModule } from './index';

const mat = getMaterial(machxModule.defaultMaterial!);
const scene = (op: string, p: number, cutaway = false): SolidScene => machxModule.solid!({ ...defaultValues(machxModule.inputs), op }, mat, p, { strain: false, cutaway });
const part = (s: SolidScene, id: string) => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q;
};
const vol = (s: SolidScene, id: string) => partVolume(part(s, id));
const pts = (s: SolidScene, id: string) => {
  const m = part(s, id).mesh.positions;
  return Array.from({ length: m.length / 3 }, (_, i) => ({ x: m[3 * i], y: m[3 * i + 1], z: m[3 * i + 2] }));
};
const range = (v: number[]) => [Math.min(...v), Math.max(...v)];
const width = (v: number[]) => range(v)[1] - range(v)[0];
const integral = (f: (x: number) => number, a: number, b: number, n = 400) => linspace(a, b, n + 1).slice(1).reduce((s, x, i, all) => { const x0 = i ? all[i - 1] : a; return s + ((f(x0) + f(x)) / 2) * (x - x0); }, 0);

describe('3D machining gallery', () => {
  it('contour turning: the turned length has the radius of the program', () => {
    const p = 0.7;
    const { xT } = profilingBounds(p);
    const v = vol(scene('profiling', p), 'contour');
    expect(v / integral((x) => Math.PI * profileR(x) ** 2, xT, PROF.xb)).toBeCloseTo(1, 1);
    expect(width(pts(scene('profiling', p), 'contour').map((q) => q.x))).toBeCloseTo(PROF.xb - xT, 3);
  });

  it('form tool: the part is the negative of the edge at every plunge', () => {
    for (const p of [0.3, 0.6, 0.95]) {
      const f = formToolFrame(p);
      expect(vol(scene('form_tool', p), 'profile') / integral((x) => Math.PI * f.R(x) ** 2, FORM.xa, FORM.xa + FORM.w), `@${p}`).toBeCloseTo(1, 1);
    }
  });

  it('face grooving: blade and groove end at the same depth, and the blade fits between the walls', () => {
    const f = faceGroovingFrame(0.6);
    const s = scene('face_grooving', 0.6, true);
    const face = range(pts(s, 'groove').map((q) => q.x));
    expect(face[1] - face[0] - 0.8).toBeCloseTo(f.z, 2); // the machined skin is 0.8 thick
    expect(range(pts(s, 'blade').map((q) => q.x))[0]).toBeCloseTo(face[1] - f.z, 2);
    expect(f.r2 - f.r1).toBeGreaterThan(10);
  });

  it('knurling: the diamonds stand higher than the bar, without loss of metal', () => {
    const { R, xT, xb } = knurlingFrame(0.6);
    const s = scene('knurling', 0.6);
    const q = vol(s, 'knurl') / (Math.PI * R * R * (xb - xT));
    expect(q).toBeGreaterThan(0.93);
    expect(q).toBeLessThan(1.02);
  });

  it('reaming: the finished wall has the radius of the reamer, down to the depth cut', () => {
    const f = reamingFrame(0.5);
    const s = scene('reaming', 0.5);
    const [lo, hi] = range(pts(s, 'reamed').map((q) => Math.hypot(q.x - axis(s, 'reamer').x, q.z)));
    expect(lo).toBeCloseTo(f.r1, 1);
    expect(hi).toBeLessThan(f.r1 + 1.5);
    expect(width(pts(s, 'reamed').map((q) => q.y))).toBeCloseTo(f.cut - f.ch - f.top, 1);
  });

  it('tapping: one pitch per turn, and the thread stays when the tap goes back', () => {
    const [a, b] = [0.2, 0.4];
    const tip = (p: number) => range(pts(scene('tapping', p, true), 'tap').map((q) => q.y))[0];
    expect(tip(a) - tip(b)).toBeCloseTo((tapFrame(b).turns - tapFrame(a).turns) * TAP.pitch, 1);
    expect(vol(scene('tapping', 0.4), 'part')).toBeLessThan(vol(scene('tapping', 0.1), 'part'));
    expect(vol(scene('tapping', 0.7), 'part') / vol(scene('tapping', 0.95), 'part')).toBeCloseTo(1, 4);
  });

  it('end milling: the slot is as wide as the cutter', () => {
    const f = endMillFrame(0.6);
    const lost = vol(scene('end_milling', 0), 'part') - vol(scene('end_milling', 0.6), 'part');
    const plan = 2 * ENDM.rc * (f.x - ENDM.xa) + (Math.PI * ENDM.rc ** 2) / 2;
    expect(lost / (plan * 18)).toBeCloseTo(1, 1);
  });

  it('arbor cutters: the metal is gone only where a cutter passed', () => {
    for (const [op, kind] of [['straddle', 'straddle'], ['slitting_saw', 'slit']] as const) {
      const f = arborFrame(1, kind);
      const lost = vol(scene(op, 0), 'part') - vol(scene(op, 1), 'part');
      const w = kind === 'slit' ? 2 * f.finished : 2 * (f.hw + 14 - f.finished);
      expect(lost / (w * f.d * (f.xb - f.xa)), op).toBeCloseTo(1, 1);
    }
  });

  it('band saw: the cut follows the teeth through the bar', () => {
    const y = (p: number) => range(pts(scene('sawing', p, true), 'band').map((q) => q.y))[0];
    expect(y(0.2) - y(0.6)).toBeCloseTo(sawingFrame(0.6).y - sawingFrame(0.2).y, 1);
    expect(sawingFrame(1).y).toBeGreaterThan(SAW.c.y + SAW.r);
  });

  it('gear shaping: 30 equal teeth at the end, and the metal of the spaces is gone', () => {
    const v = [0.1, 0.4, 0.7, 1].map((p) => vol(scene('gear_shaping', p), 'blank'));
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThan(v[i - 1]);
    const f = gearShapingFrame(1);
    expect(Array.from({ length: GSHAPE.Ng }, (_, i) => f.depthOf(i)).every((d) => d === 1)).toBe(true);
  });

  it('hobbing: the hob never enters the table, and advances one tooth per turn', () => {
    for (const p of [0, 0.5, 1]) {
      const s = scene('hobbing', p);
      const hob = pts(s, 'hob');
      const c = axis(s, 'blank');
      for (const q of pts(s, 'table').filter((v) => Math.hypot(v.x - c.x, v.z) < 80)) expect(Math.hypot(q.x - c.x, q.z)).toBeLessThan(range(hob.map((v) => v.z))[0]);
      const base = range(pts(s, 'table').filter((v) => Math.hypot(v.x - c.x, v.z) > 100).map((v) => v.y))[1];
      expect(range(hob.map((v) => v.y))[0], `@${p}`).toBeGreaterThan(base);
    }
    expect((hobbingFrame(1).phi * HOB.nT) / TAU).toBeCloseTo(45, 6);
  });

  it('boring mill: the bore opens by the depth of cut down to the tool', () => {
    const f = boringMillFrame(0.6);
    const metal = (s: SolidScene) => s.parts.filter((q) => q.id === 'ring' || q.id === 'bore').reduce((v, q) => v + partVolume(q), 0);
    const lost = metal(scene('boring_mill', 0)) - metal(scene('boring_mill', 0.6));
    expect(lost / (Math.PI * ((VBM.xi + VBM.d) ** 2 - VBM.xi ** 2) * (f.cutY - VBM.yTop))).toBeCloseTo(1, 1);
  });
});

function profilingBounds(p: number) {
  return { xT: PROF.xb + (PROF.xa - PROF.xb) * p };
}
/** Middle of the box of a part. */
function axis(s: SolidScene, id: string) {
  const q = pts(s, id);
  const mid = (v: number[]) => (range(v)[0] + range(v)[1]) / 2;
  return { x: mid(q.map((v) => v.x)), z: mid(q.map((v) => v.z)) };
}
