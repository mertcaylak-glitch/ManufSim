import { describe, expect, it } from 'vitest';
import { kit3d } from '../../core/kit3d';
import { linspace } from '../../core/numeric';
import { behind } from '../../core/pieces3d';
import { cylinderSolid, isMeshValid, meshVolume, partVolume, rotateMesh, tubeSolid, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { bundleDrawingFrame, coggingFrame, coiningFrame, cy, planetaryFrame, portholeFrame, rollForgingFrame, skewRollingFrame, swagingFrame, threeHighFrame, tubeRollingFrame } from './frames';
import { bulkxModule } from './index';

const mat = getMaterial(bulkxModule.defaultMaterial!);
const scene = (op: string, p: number, cutaway = false): SolidScene => bulkxModule.solid!({ ...defaultValues(bulkxModule.inputs), op }, mat, p, { strain: false, cutaway });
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
const lo = (v: number[]) => Math.min(...v);
const hi = (v: number[]) => Math.max(...v);
const same = (op: string, id: string, ps: number[], digits = 2) => {
  const v = ps.map((p) => vol(scene(op, p), id));
  for (const q of v) expect(q / v[0], op).toBeCloseTo(1, digits);
};

describe('section of a body that is not symmetrical', () => {
  const k = kit3d(1, 0, 0, true);
  it('halves a turned cylinder and a ring, and closes them', () => {
    const rod = rotateMesh(cylinderSolid({ x0: -20, x1: 20, r: 6, axis: 'x', segments: 48 }), 'y', 0.4);
    const ring = tubeSolid({ x0: -8, x1: 8, rInner: 7, rOuter: 10, axis: 'x', segments: 48 });
    for (const m of [rod, ring]) {
      const h = behind(k, m);
      expect(isMeshValid(h)).toBe(true);
      expect(meshVolume(h) / meshVolume(m)).toBeCloseTo(0.5, 3);
    }
  });
  it('leaves what lies behind the plane and drops what lies in front of it', () => {
    const m = cylinderSolid({ x0: 2, x1: 5, r: 1, axis: 'z' });
    expect(behind(k, m).indices.length).toBe(0);
    expect(behind(k, m, 6)).toBe(m);
  });
});

describe('3D bulk-forming gallery', () => {
  it('swaging: the tube keeps its metal, and the dies touch it when they are closed', () => {
    same('swaging', 'tube', [0, 0.3, 0.7, 1]);
    const f = swagingFrame(0.5);
    expect(f.open).toBeCloseTo(0, 6);
    const r = lo(pts(scene('swaging', 0.5), 'dies').map((q) => Math.hypot(q.y, q.z)));
    expect(r).toBeGreaterThan(f.ro1 - 0.05);
    expect(r).toBeLessThan(f.ro1 + 0.6);
    const open = swagingFrame(0.5 + 1 / 48);
    expect(lo(pts(scene('swaging', 0.5 + 1 / 48), 'dies').map((q) => Math.hypot(q.y, q.z)))).toBeGreaterThan(open.ro1 + 3);
  });

  it('swaging: backers never enter the rollers', () => {
    for (const p of linspace(0, 1 / 24, 9)) {
      const s = scene('swaging', p);
      const c = Array.from({ length: 12 }, (_, i) => ({ y: 124.4 * Math.cos((i * Math.PI) / 6), z: 124.4 * Math.sin((i * Math.PI) / 6) }));
      const d = lo(pts(s, 'backers').flatMap((q) => c.map((v) => Math.hypot(q.y - v.y, q.z - v.z))));
      expect(d, `@${p}`).toBeGreaterThan(12.4 - 0.3);
    }
  });

  it('roll forging: the bar keeps its metal and gets thinner towards its end', () => {
    same('roll_forging', 'bar', [0.05, 0.4, 0.7, 1], 1);
    const f = rollForgingFrame(1);
    expect(f.hn).toBeLessThan(f.h0 * 0.4);
  });

  it('skew rolling: the ridges of the rolls stay clear of the bar and of each other', () => {
    for (const p of [0.13, 0.5, 0.94]) {
      const s = scene('skew_rolling', p);
      const f = skewRollingFrame(p);
      const rolls = pts(s, 'rolls');
      // radius of the bar at x from its axis
      const barAt = (x: number) => { let r = 0; for (let i = 1; i < f.barPts.length; i++) { const [a, b] = [f.barPts[i - 1], f.barPts[i]]; if (b.x > a.x && x >= a.x && x <= b.x) r = cy - (a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x)); } return r; };
      const gap = rolls.map((q) => Math.hypot(q.y, q.z) - barAt(q.x + 330));
      expect(lo(gap), `@${p}`).toBeGreaterThan(-2.5);
      expect(lo(rolls.map((q) => Math.hypot(q.y, q.z))), `@${p}`).toBeGreaterThan(0.3);
    }
  });

  it('coining: the volume of the coin does not change while the relief fills', () => {
    same('coining', 'coin', [0.1, 0.4, 0.6, 0.83, 1]);
    const f = coiningFrame(0.85);
    expect(f.fill).toBeGreaterThan(0.95);
    expect(hi(pts(scene('coining', 0.85), 'coin').map((q) => Math.hypot(q.x, q.z)))).toBeLessThanOrEqual(f.R + 0.8);
  });

  it('cogging: height, spread and length of a bite conserve the bar', () => {
    const v = [0.02, 0.3, 0.6, 1].map((p) => vol(scene('cogging', p), 'bar'));
    for (const q of v) expect(q / v[0]).toBeCloseTo(1, 1);
    const f = coggingFrame(0.62 / 6 + 1 / 6);
    expect(f.h).toBeCloseTo(f.h1, 1);
  });

  it('three-high mill: the bar rests on the table and keeps its metal through both passes', () => {
    same('three_high', 'bar', [0, 0.2, 0.5, 0.75, 1], 1);
    const f = threeHighFrame(0.5);
    const s = scene('three_high', 0.5);
    expect(lo(pts(s, 'bar').map((q) => q.y))).toBeCloseTo(f.yMid - f.tableR, 1);
  });

  it('planetary mill: the planets touch the slab and do not enter it', () => {
    for (const p of [0, 0.33, 0.8]) {
      const { b, xr } = planetaryFrame(p);
      const s = scene('planetary', p);
      const gap = pts(s, 'planets').filter((q) => q.x < 0 && q.x > b.xEntry - xr).map((q) => Math.abs(q.y) - b.half(q.x + xr));
      expect(lo(gap), `@${p}`).toBeGreaterThan(-0.2);
      expect(lo(gap), `@${p}`).toBeLessThan(2);
    }
  });

  it('tube rolling: the grooved rolls close round the tube without entering it', () => {
    const f = tubeRollingFrame(0.7);
    const s = scene('tube_rolling', 0.7);
    const d = pts(s, 'rolls').filter((q) => Math.abs(q.z) < 43).map((q) => Math.hypot(q.y, q.z) - f.b.half(q.x + 420));
    expect(lo(d)).toBeGreaterThan(-0.6);
    expect(lo(d)).toBeLessThan(0.6);
    same('tube_rolling', 'tube', [0, 0.5, 1]);
  });

  it('porthole die: what leaves the container comes out as the tube', () => {
    const v = [0, 0.5, 1].map((p) => { const s = scene('porthole_extrusion', p); return vol(s, 'billet') + vol(s, 'product'); });
    for (const q of v) expect(q / v[0]).toBeCloseTo(1, 1);
    const f = portholeFrame(1);
    expect(hi(pts(scene('porthole_extrusion', 1), 'product').map((q) => q.x)) + 380).toBeCloseTo(f.front, 1);
  });

  it('bundle drawing: sheath and wires shrink by the same factor, with constant metal', () => {
    same('bundle_drawing', 'sheath', [0, 0.5, 1]);
    const f = bundleDrawingFrame(0.5);
    const w = pts(scene('bundle_drawing', 0.5, true), 'wires').filter((q) => Math.abs(q.x + 380 - f.xN) < 0.01);
    expect(hi(w.map((q) => q.y))).toBeCloseTo((0.72 + f.rf) * f.R1, 0);
  });
});
