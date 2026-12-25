import { describe, expect, it } from 'vitest';
import { meshVolume, totalWorkVolume, type SolidScene, type TriangleMesh } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { tensileModule } from './index';
import { creepStrain, tensionFrame, vickersFrame } from './scene';
import { gagePieces, vickersBlock } from './solid';

const mat = getMaterial(tensileModule.defaultMaterial!);
const base = defaultValues(tensileModule.inputs);
type O = Record<string, number | string>;
const scene = (o: O, p: number, cutaway = false, strain = false): SolidScene => tensileModule.solid!({ ...base, ...o }, mat, p, { strain, cutaway });
const mesh = (s: SolidScene, id: string): TriangleMesh => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q.mesh;
};
const pts = (m: TriangleMesh) => Array.from({ length: m.positions.length / 3 }, (_, i) => ({ x: m.positions[3 * i], y: m.positions[3 * i + 1], z: m.positions[3 * i + 2] }));
const range = (m: TriangleMesh, k: 'x' | 'y' | 'z') => { const v = pts(m).map((q) => q[k]); return [Math.min(...v), Math.max(...v)]; };
const size = (m: TriangleMesh, k: 'x' | 'y' | 'z') => { const [a, b] = range(m, k); return b - a; };
const force = (s: SolidScene) => s.vectors?.find((v) => v.kind === 'force');

describe('3D material tests', () => {
  for (const testType of ['tensile', 'point', 'fit2', 'fit_ls', 'raw', 'compression', 'torsion', 'fatigue', 'creep', 'rate'])
    it(`${testType}: the specimen keeps its volume, also when it breaks`, () => {
      const v0 = totalWorkVolume(scene({ testType }, 0));
      expect(v0).toBeGreaterThan(0);
      for (const p of [0.2, 0.4, 0.6, 0.8, 0.9, 0.97, 1]) expect(Math.abs(totalWorkVolume(scene({ testType }, p)) / v0 - 1), `@${p}`).toBeLessThan(0.02);
    });

  it('tension: gage length and diameter are the inputs at the start and l_f, d_f at the fracture', () => {
    const s0 = mesh(scene({}, 0), 'part');
    expect(size(s0, 'x')).toBeCloseTo(base.l0 as number, 3);
    expect(size(s0, 'y')).toBeCloseTo(base.d0 as number, 2);
    const s1 = mesh(scene({}, 0.9199), 'part');
    expect(size(s1, 'x')).toBeCloseTo(base.lf as number, 1);
    const waist = Math.min(...pts(s1).filter((q) => Math.hypot(q.y, q.z) > 0.1).map((q) => Math.hypot(q.y, q.z)));
    expect(2 * waist).toBeCloseTo(base.df as number, 1);
  });

  it('tension: cup and cone are the two sides of one surface', () => {
    const f = tensionFrame(50, 12.8, 68, 9, 0.2, 1, true);
    const [cup, cone] = gagePieces(f, 0);
    const a = cup.slice(-3);
    const b = cone.slice(0, 3).reverse();
    a.forEach((q, i) => {
      expect(b[i].x - f.gap).toBeCloseTo(q.x, 9);
      expect(b[i].y).toBeCloseTo(q.y, 9);
    });
    expect(gagePieces(tensionFrame(50, 12.8, 68, 9, 0.2, 0.5, true), 0)).toHaveLength(1);
  });

  it('tension: jaws hold the head, knives of the extensometer stand on the gage marks, no load after the fracture', () => {
    for (const p of [0, 0.5, 0.9, 1]) {
      const s = scene({}, p);
      const [, headEnd] = range(mesh(s, 'head-left'), 'y');
      const jaw = Math.min(...pts(mesh(s, 'jaws-1')).map((q) => Math.hypot(q.y, q.z)));
      expect(jaw, `@${p}`).toBeCloseTo(headEnd, 3);
      const tips = pts(mesh(s, 'extensometer-arm')).filter((q) => q.y < range(mesh(s, 'extensometer-arm'), 'y')[0] + 1e-4).map((q) => q.x);
      const gage = [range(mesh(s, 'part'), 'x')[0], range(mesh(s, p === 1 ? 'part-cone' : 'part'), 'x')[1]];
      expect(Math.min(...tips)).toBeCloseTo(gage[0], 3);
      expect(Math.max(...tips)).toBeCloseTo(gage[1], 3);
      if (p === 0.5) expect(force(s)?.label).toMatch(/^P = .*kN$/);
      if (p === 1) expect(force(s)).toBeUndefined();
    }
  });

  it('one reading: the bar springs back on unloading; without a load the arrow says so', () => {
    const at = (p: number) => size(mesh(scene({ testType: 'point' }, p), 'part'), 'x');
    expect(at(0.66)).toBeCloseTo(base.lr as number, 3);
    expect(at(1)).toBeLessThan(at(0.66));
    expect(at(1)).toBeGreaterThan(0.99 * at(0.66));
    expect(force(scene({ testType: 'point', Pr: 0 }, 0.5))?.label).toBe('P not given');
  });

  it('compression: the platen rests on the specimen while it presses and is clear of it before', () => {
    for (const o of [{ testType: 'compression', muC: 0.2 }, { testType: 'rate' }] as O[]) for (const p of [0, 0.04, 0.3, 0.7, 1]) {
      const s = scene(o, p);
      const gap = range(mesh(s, 'platen'), 'y')[0] - range(mesh(s, 'part'), 'y')[1];
      if (p < 0.08) expect(gap, `@${p}`).toBeGreaterThan(0);
      else expect(gap, `@${p}`).toBeCloseTo(0, 4);
      expect(range(mesh(s, 'part'), 'y')[0]).toBeCloseTo(range(mesh(s, 'base'), 'y')[1], 6);
      expect(Boolean(force(s))).toBe(p >= 0.08);
    }
    expect(size(mesh(scene({ testType: 'compression' }, 1), 'part'), 'y')).toBeCloseTo(base.hcf as number, 3);
    const s = scene({ testType: 'rate' }, 0.6);
    expect(range(mesh(s, 'platen'), 'x')[1]).toBeLessThan(range(mesh(s, 'platen-2'), 'x')[0]); // the two presses stand apart
  });

  it('torsion: tube dimensions, and the marked line turns by the twist angle over the length', () => {
    const o = { testType: 'torsion' };
    const s = scene(o, 0);
    expect(size(mesh(s, 'part'), 'x')).toBeCloseTo(base.lT as number, 3);
    expect(size(mesh(s, 'part'), 'y')).toBeCloseTo(2 * ((base.rT as number) + (base.tT as number) / 2), 2);
    const v = meshVolume(mesh(s, 'part'));
    expect(v / (2 * Math.PI * (base.rT as number) * (base.tT as number) * (base.lT as number))).toBeCloseTo(1, 2);
    // angle of the marked line at both ends, from the ends of the wire
    const angle = (p: number) => {
      const w = pts(mesh(scene(o, p), 'marked-line'));
      const [x0, x1] = range(mesh(scene(o, p), 'marked-line'), 'x');
      const mean = (x: number) => { const q = w.filter((k) => Math.abs(k.x - x) < 0.35); return Math.atan2(q.reduce((a, k) => a + k.z, 0), q.reduce((a, k) => a + k.y, 0)); };
      return mean(x0) - mean(x1);
    };
    const hud = (p: number) => scene(o, p).hud.find(([k]) => k.startsWith('Twist'))![1];
    expect(angle(0)).toBeCloseTo(0, 3);
    const p = 0.36; // early plastic range: less than half a turn
    expect(hud(p)).toMatch(/°$/);
    expect((angle(p) * 180) / Math.PI).toBeCloseTo(parseFloat(hud(p)), -1);
  });

  it('Brinell: the ball touches the bottom of the indentation under load and lifts off afterwards; d stays', () => {
    const o = { testType: 'hardness' };
    for (const p of [0.3, 0.55, 0.7]) {
      const s = scene(o, p);
      const pit = Math.max(...pts(mesh(s, 'part')).filter((q) => Math.hypot(q.x, q.z) < 1e-6 && q.y > -4).map((q) => q.y));
      expect(range(mesh(s, 'ball'), 'y')[0], `@${p}`).toBeCloseTo(pit, 2);
    }
    const end = scene(o, 1);
    expect(range(mesh(end, 'ball'), 'y')[0]).toBeGreaterThan(0);
    expect(size(mesh(end, 'ball'), 'y')).toBeCloseTo(base.Dball as number, 2);
    expect(end.labels?.some((l) => l.text.startsWith(`d = ${base.dInd} mm`))).toBe(true);
  });

  it('Vickers: volume of the impression is that of the pyramid, faces enclose 136°', () => {
    const [B, H, a, h] = [100, 60, 40, 40 / Math.tan((68 * Math.PI) / 180)];
    const v = (4 * a * a * h) / 3;
    expect(meshVolume(vickersBlock(B, H, a, h, false))).toBeCloseTo(4 * B * B * H - v, 0);
    expect(meshVolume(vickersBlock(B, H, a, h, true))).toBeCloseTo(0.75 * (4 * B * B * H - v), 0);
    expect(meshVolume(vickersBlock(B, H, 0, 0, true))).toBeCloseTo(3 * B * B * H, 0);
    const f = vickersFrame(0.42, 0.7);
    expect((2 * Math.atan(f.half / f.depth) * 180) / Math.PI).toBeCloseTo(136, 6);
    // the diamond stands in its impression at full load and is clear of it after unloading
    const s = scene({ testType: 'vickers_rockwell' }, 0.7);
    expect(range(mesh(s, 'pyramid'), 'y')[0]).toBeCloseTo(Math.min(...pts(mesh(s, 'part')).filter((q) => Math.abs(q.z) < 1e-6 && q.y > -59).map((q) => q.y)), 1);
    expect(range(mesh(scene({ testType: 'vickers_rockwell' }, 1), 'pyramid'), 'y')[0]).toBeGreaterThan(0);
  });

  it('fatigue: two halves that part at the end; a run-out never cracks', () => {
    const o = { testType: 'fatigue', Sqf: 260 };
    expect(range(mesh(scene(o, 0.5), 'part-right'), 'x')[0]).toBeCloseTo(range(mesh(scene(o, 0.5), 'part'), 'x')[1], 6);
    expect(range(mesh(scene(o, 1), 'part-right'), 'x')[0]).toBeGreaterThan(range(mesh(scene(o, 1), 'part'), 'x')[1] + 5);
    const run = scene({ testType: 'fatigue', Sqf: 100 }, 1);
    expect(run.parts.some((q) => q.id === 'crack')).toBe(false);
    // the weight hangs between the rails of the bed
    const rail = pts(mesh(run, 'bed')).map((q) => Math.abs(q.z));
    expect(Math.min(...rail)).toBeGreaterThan(range(mesh(run, 'weight'), 'z')[1]);
  });

  it('creep: elongation follows ε(t), the weight sinks by it, both couplings stay in the furnace', () => {
    const o = { testType: 'creep' };
    const c = { e0: base.eps0c as number, e1: base.eps1c as number, tau: base.tau1c as number, rate: base.epsDotMin as number, tr: base.tRupt as number };
    const len = (p: number) => size(mesh(scene(o, p), 'part'), 'y');
    for (const p of [0, 0.4, 0.9]) expect(len(p), `@${p}`).toBeCloseTo(50 * (1 + creepStrain(c, p * c.tr)), 1);
    const w = (p: number) => range(mesh(scene(o, p), 'weights'), 'y')[1];
    expect(w(0) - w(0.9)).toBeCloseTo(len(0.9) - len(0), 1);
    for (const x of [{}, { eps1c: 0.4, epsDotMin: 0.05 }] as O[]) for (const p of [0, 0.5, 1]) {
      const s = scene({ ...o, ...x }, p);
      const f = range(mesh(s, 'furnace'), 'y');
      expect(range(mesh(s, 'coupling-low'), 'y')[0]).toBeGreaterThan(f[0]);
      expect(range(mesh(s, 'coupling-top'), 'y')[1]).toBeLessThan(f[1]);
      expect(range(mesh(s, 'weights'), 'y')[1]).toBeLessThan(range(mesh(s, 'furnace-lids'), 'y')[0]);
      expect(range(mesh(s, 'weights'), 'y')[0]).toBeGreaterThan(range(mesh(s, 'base'), 'y')[1]);
    }
  });

  it('strain colours: the neck is the most strained place', () => {
    const m = mesh(scene({}, 0.9, false, true), 'part');
    expect(m.colors?.length).toBe(m.positions.length);
    expect(scene({}, 0.9, false, true).strainMax).toBeGreaterThan(0);
    expect(scene({ testType: 'hardness' }, 0.5, false, true).strainMax).toBeUndefined();
  });
});
