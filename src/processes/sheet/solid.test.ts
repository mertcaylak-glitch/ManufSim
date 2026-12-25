import { describe, expect, it } from 'vitest';
import { meshVolume, totalWorkVolume, type SolidScene, type TriangleMesh } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { sheetModule } from './index';
import { springback, readSheet } from './model';

const mat = getMaterial(sheetModule.defaultMaterial!);
const base = defaultValues(sheetModule.inputs);
type O = Record<string, number | string>;
const scene = (o: O, p: number, cutaway = false): SolidScene => sheetModule.solid!({ ...base, ...o }, mat, p, { strain: false, cutaway });
const mesh = (s: SolidScene, id: string): TriangleMesh => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q.mesh;
};
const pts = (m: TriangleMesh) => Array.from({ length: m.positions.length / 3 }, (_, i) => ({ x: m.positions[3 * i], y: m.positions[3 * i + 1], z: m.positions[3 * i + 2] }));
const max = (m: TriangleMesh, f: (q: { x: number; y: number; z: number }) => number) => pts(m).reduce((a, q) => Math.max(a, f(q)), -Infinity);
const min = (m: TriangleMesh, f: (q: { x: number; y: number; z: number }) => number) => -max(m, (q) => -f(q));
const r = (q: { x: number; z: number }) => Math.hypot(q.x, q.z);

describe('3D sheet-metal scenes', () => {
  it('the plane layout and the formability diagram have no 3D view', () => {
    const has = (mode: string) => sheetModule.hasSolid!({ ...base, mode });
    expect(has('nesting')).toBe(false);
    expect(has('fld')).toBe(false);
    expect(has('deep_drawing')).toBe(true);
  });

  it('deep drawing: the blank starts with D₀, keeps its volume and ends as a cup of the punch diameter', () => {
    const o = { mode: 'deep_drawing' };
    const start = mesh(scene(o, 0), 'cup');
    expect(2 * max(start, r)).toBeCloseTo(base.Db as number, 1);
    expect(meshVolume(start) / ((Math.PI / 4) * (base.Db as number) ** 2 * (base.t as number))).toBeCloseTo(1, 2);
    const v0 = totalWorkVolume(scene(o, 0));
    for (const p of [0.3, 0.6, 0.9, 1]) expect(Math.abs(totalWorkVolume(scene(o, p)) / v0 - 1), `@${p}`).toBeLessThan(0.02);
    const end = scene(o, 1);
    expect(2 * min(mesh(end, 'cup'), (q) => (q.y > -(base.Dp as number) * 0.2 ? r(q) : 1e9))).toBeGreaterThanOrEqual((base.Dp as number) - 0.01);
    // no force is left when the rim has passed the die corner
    expect(end.hud.find((h) => h[0] === 'Punch force now')?.[1]).toMatch(/^0/);
  });

  it('deep drawing: ears at 0°/90° for ΔR > 0, at 45° for ΔR < 0, none for an isotropic sheet', () => {
    const rim = (o: O) => {
      const q = pts(mesh(scene({ mode: 'deep_drawing', ...o }, 1), 'cup'));
      const top = (deg: number) => Math.max(...q.filter((v) => Math.abs(((Math.atan2(v.x, v.z) * 180) / Math.PI - deg + 540) % 360 - 180) < 2 && r(v) > 30).map((v) => v.y));
      return top(0) - top(45);
    };
    expect(rim({ R0: 1, R45: 0.5, R90: 1 })).toBeGreaterThan(0.5);
    expect(rim({ R0: 0.5, R45: 1, R90: 0.5 })).toBeLessThan(-0.5);
    expect(Math.abs(rim({ R0: 1, R45: 1, R90: 1 }))).toBeLessThan(1e-3);
  });

  it('deep drawing above the LDR: the bottom tears off and goes on with the punch', () => {
    const o = { mode: 'deep_drawing', Db: 220 };
    const s = scene(o, 0.9);
    expect(max(mesh(s, 'torn-bottom'), (q) => q.y)).toBeLessThan(max(mesh(s, 'cup'), (q) => q.y));
    expect(min(mesh(scene(o, 1), 'torn-bottom'), (q) => q.y)).toBeLessThan(min(mesh(s, 'torn-bottom'), (q) => q.y));
  });

  it('ironing: cup volume constant, wall leaves the ring with the gap thickness', () => {
    const o = { mode: 'ironing' };
    const v0 = totalWorkVolume(scene(o, 0));
    for (const p of [0.25, 0.5, 0.75, 1]) expect(Math.abs(totalWorkVolume(scene(o, p)) / v0 - 1), `@${p}`).toBeLessThan(0.03);
    const cup = mesh(scene(o, 1), 'cup');
    const ring = mesh(scene(o, 1), 'ring');
    const outer = Math.max(...pts(cup).filter((q) => q.x > 1).map((q) => Math.hypot(q.y, q.z))); // behind the ring (x > 0)
    expect(Math.min(...pts(ring).map((q) => Math.hypot(q.y, q.z)))).toBeCloseTo(outer, 3);
  });

  it('blanking: the blank is as wide as the die opening and the hole as the punch', () => {
    const s = scene({ mode: 'shearing', aClear: 0.1 }, 1);
    const blank = mesh(s, 'blank');
    expect(max(blank, r)).toBeCloseTo(min(mesh(s, 'die'), r), 3);
    expect(max(mesh(s, 'punch'), r)).toBeCloseTo(min(mesh(s, 'strip'), r), 3);
    expect(max(blank, (q) => q.y)).toBeLessThan(min(mesh(s, 'strip'), (q) => q.y) + 1e-6);
  });

  it('guillotine: the strip keeps its volume and is cut off from one end to the other', () => {
    const o = { mode: 'guillotine' };
    const v0 = totalWorkVolume(scene(o, 0));
    for (const p of [0.3, 0.7, 1]) expect(totalWorkVolume(scene(o, p)) / v0).toBeCloseTo(1, 4);
    const drop = (p: number, side: 1 | -1) => {
      const q = pts(mesh(scene(o, p), 'strip'));
      const e = Math.max(...q.map((v) => side * v.x));
      return -Math.max(...q.filter((v) => side * v.x > e - 1).map((v) => v.y));
    };
    expect(drop(0.5, -1)).toBeGreaterThan(drop(0.5, 1) + 1);
    expect(drop(1, 1)).toBeGreaterThan(0);
  });

  it('bending: constant sheet volume, the legs end at the angle after springback', () => {
    for (const mode of ['bending', 'u_bending', 'wipe_bending']) {
      const v0 = totalWorkVolume(scene({ mode }, 0));
      for (const p of [0.3, 0.6, 1]) expect(Math.abs(totalWorkVolume(scene({ mode }, p)) / v0 - 1), `${mode} @${p}`).toBeLessThan(0.02);
    }
    const p = readSheet({ ...base, mode: 'bending' }, mat);
    // the two corners of the free end: the end face stands at a right angle to the leg
    const q = pts(mesh(scene({ mode: 'bending' }, 1), 'sheet')).filter((v) => v.z > 0).sort((u, v) => v.x - u.x);
    const other = q.find((v) => Math.hypot(v.x - q[0].x, v.y - q[0].y) > 0.5)!;
    expect(Math.hypot(other.x - q[0].x, other.y - q[0].y)).toBeCloseTo(base.t as number, 2);
    const wing = (Math.atan2(Math.abs(other.x - q[0].x), Math.abs(other.y - q[0].y)) * 180) / Math.PI;
    expect(2 * wing).toBeCloseTo(springback(p).alphaFinal, 1);
    const label = scene({ mode: 'bending' }, 1).labels!.find((l) => l.text.startsWith('Bend angle'))!.text;
    expect(Number(label.match(/[\d.]+/)![0])).toBeCloseTo(springback(p).alphaFinal, 0);
  });

  it('three-roll bending: the rolls turn without slip', () => {
    const at = (p: number) => pts(mesh(scene({ mode: 'roll_bending' }, p), 'roll-left'));
    const [a, b] = [at(0.4), at(0.6)];
    expect(a.some((q, i) => Math.hypot(q.x - b[i].x, q.y - b[i].y) > 0.1)).toBe(true);
  });

  it('shear spinning: the wall follows the cone and the flange shrinks to nothing at the rim', () => {
    const o = { mode: 'spinning' };
    expect(scene(o, 0.4).parts.some((q) => q.id === 'flange')).toBe(true);
    expect(scene(o, 1).parts.some((q) => q.id === 'flange')).toBe(false);
    const R = (p: number) => max(mesh(scene(o, p), 'wall'), (q) => Math.hypot(q.y, q.z));
    expect(R(0.3)).toBeLessThan(R(0.6));
    expect(2 * max(mesh(scene(o, 0.4), 'flange'), (q) => Math.hypot(q.y, q.z))).toBeCloseTo(base.Db as number, 1);
  });
});
