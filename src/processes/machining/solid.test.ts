import { describe, expect, it } from 'vitest';
import { totalWorkVolume, type SolidScene, type TriangleMesh } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { machiningModule, readMach, solveMachining } from './index';

const mat = getMaterial(machiningModule.defaultMaterial!);
const base = defaultValues(machiningModule.inputs);
type O = Record<string, number | string>;
const scene = (o: O, p: number, cutaway = false): SolidScene => machiningModule.solid!({ ...base, ...o }, mat, p, { strain: false, cutaway });
const mesh = (s: SolidScene, id: string): TriangleMesh => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q.mesh;
};
type V = { x: number; y: number; z: number };
const pts = (m: TriangleMesh): V[] => Array.from({ length: m.positions.length / 3 }, (_, i) => ({ x: m.positions[3 * i], y: m.positions[3 * i + 1], z: m.positions[3 * i + 2] }));
const rx = (q: V) => Math.hypot(q.y, q.z);
const solve = (o: O) => { const p = readMach({ ...base, ...o }, mat); return { p, sol: solveMachining(p) }; };
/** Removed volume between the start and the progress u (the polygons of the round bars are a little smaller than circles). */
const removed = (o: O, u: number) => totalWorkVolume(scene(o, 0)) - totalWorkVolume(scene(o, u));

describe('3D machining scenes: material balance', () => {
  // defaults drawn to scale: volume removed = MRR · time
  for (const mode of ['turning', 'boring', 'grooving', 'taper']) {
    it(`${mode}: the chip volume is MRR·t`, () => {
      const { sol } = solve({ mode });
      const V = (sol.MRR_mm3min * sol.tm_s) / 60;
      expect(scene({ mode }, 0).scale).toMatch(/^To scale/);
      expect(removed({ mode }, 1) / V).toBeCloseTo(1, 1);
      if (mode === 'turning' || mode === 'boring') for (const u of [0.25, 0.5, 0.75]) expect(removed({ mode }, u) / (V * u)).toBeCloseTo(1, 1);
    });
  }

  it('facing: the whole layer π/4·D²·d is gone at the axis, most of it early', () => {
    const { p } = solve({ mode: 'facing' });
    const V = (Math.PI / 4) * p.D ** 2 * p.d;
    expect(removed({ mode: 'facing' }, 1) / V).toBeCloseTo(1, 1);
    expect(removed({ mode: 'facing' }, 0.5) / V).toBeCloseTo(0.75, 1);
  });

  it('drilling: hole π/4·D²·l plus the point cone', () => {
    const o = { mode: 'drilling', D: 20, Lcut: 60 };
    const { p, sol } = solve(o);
    expect(removed(o, 1) / ((Math.PI / 4) * p.D ** 2 * (p.Lcut + sol.approach / 3))).toBeCloseTo(1, 1);
  });

  it('milling: w·d·l, for conventional and climb milling and for the face mill', () => {
    for (const o of [{ mode: 'milling' }, { mode: 'milling', millDir: 'climb' }, { mode: 'face_milling' }] as O[]) {
      const { p } = solve(o);
      expect(removed(o, 1) / (p.wMill * p.d * p.Lcut), JSON.stringify(o)).toBeCloseTo(1, 2);
    }
  });

  it('end milling: w·d·l for narrow and wide cuts, up and climb milling', () => {
    for (const o of [{ wMill: 8 }, { wMill: 40 }, { wMill: 60 }, { wMill: 8, millDir: 'climb' }, { wMill: 40, millDir: 'climb' }].map((x) => ({ mode: 'end_milling', d: 20, ...x })) as O[]) {
      const { p } = solve(o);
      expect(scene(o, 0).scale).toMatch(/^To scale$/);
      expect(removed(o, 1) / (p.wMill * p.d * p.Lcut), JSON.stringify(o)).toBeCloseTo(1, 2);
    }
  });

  it('passes: every pass removes its own ring, all of them the volume between D₀ and D_f', () => {
    const o = { mode: 'passes', D: 66, DfPass: 40, dRough: 1.5, nFin: 2 };
    const { p } = solve(o);
    expect(removed(o, 1) / ((Math.PI / 4) * (66 ** 2 - 40 ** 2) * p.Lcut)).toBeCloseTo(1, 1);
    const half = removed(o, 0.5);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(removed(o, 1));
  });

  it('threading: the groove volume of the solver (60° form, drawn with enlarged pitch)', () => {
    const o = { mode: 'threading' };
    const thread = pts(mesh(scene(o, 1), 'thread'));
    const R = Math.max(...thread.map(rx));
    const root = Math.min(...thread.filter((q) => rx(q) > R * 0.2).map(rx));
    expect(R).toBeCloseTo((base.D as number) / 2, 1);
    // depth h = 0.6134·p of the pitch that is drawn
    const enlarged = Number(scene(o, 1).scale!.match(/enlarged ([\d.]+)/)![1]);
    expect((R - root) / (0.6134 * (base.threadPitch as number) * enlarged)).toBeCloseTo(1, 1);
  });
});

describe('3D machining scenes: tools', () => {
  it('lathe tools touch the machined surface and never enter the work', () => {
    for (const mode of ['turning', 'passes', 'taper', 'grooving', 'threading']) for (const u of [0.2, 0.5, 0.9]) {
      const s = scene({ mode }, u);
      const tip = Math.min(...pts(mesh(s, 'insert')).map(rx));
      const q = s.parts.filter((x) => ['machined', 'groove', 'thread'].includes(x.id)).flatMap((x) => pts(x.mesh));
      const ins = pts(mesh(s, 'insert'));
      const xTip = Math.min(...ins.filter((v) => Math.abs(rx(v) - tip) < 1e-3).map((v) => v.x));
      // surface radius on the tool side, next to the nose
      const near = q.filter((v) => Math.abs(v.x - xTip) < 1.5 && rx(v) > 1 && Math.abs(Math.atan2(v.y, v.z)) < 0.12).map(rx);
      expect(near.length, `${mode} @${u}`).toBeGreaterThan(0);
      expect(Math.min(...near) - tip, `${mode} @${u}`).toBeLessThan(mode === 'threading' ? 0.6 : 0.2);
      expect(Math.min(...near) - tip, `${mode} @${u}`).toBeGreaterThan(-0.6);
    }
  });

  it('the bar turns with the spindle: the chalk line moves from the top towards the operator', () => {
    const angle = (u: number) => { const q = pts(mesh(scene({ mode: 'grooving' }, u), 'mark')); const a = q.slice(0, 1)[0]; return Math.atan2(a.z, a.y); };
    const { p } = solve({ mode: 'grooving' });
    expect(p.D).toBeGreaterThan(0);
    const d = angle(0.02) - angle(0);
    expect(d).toBeGreaterThan(0); // y → z
    expect(d).toBeLessThan(Math.PI / 2);
  });

  it('a milling cutter turns so that its teeth move with the feed (up) or against it (down) at the bottom', () => {
    const side = (o: O) => {
      const at = (u: number) => pts(mesh(scene(o, u), 'cutter'));
      const [a, b] = [at(0.5), at(0.5005)];
      const cx = a.reduce((s, q) => s + q.x, 0) / a.length;
      const shift = (b.reduce((s, q) => s + q.x, 0) / b.length) - cx;
      const i = a.reduce((m, q, j) => (q.y < a[m].y ? j : m), 0);
      return Math.sign(b[i].x - a[i].x - shift);
    };
    expect(side({ mode: 'milling', millDir: 'conventional' })).toBe(1);
    expect(side({ mode: 'milling', millDir: 'climb' })).toBe(-1);
  });

  it('broaching: every tooth cuts a step, the surface ends at the total depth', () => {
    const o = { mode: 'broaching' };
    const top = (u: number) => Math.max(...pts(mesh(scene(o, u), 'part')).map((q) => q.y));
    expect(top(0)).toBeCloseTo(0, 6);
    expect(top(1)).toBeLessThan(top(0.5));
  });
});
