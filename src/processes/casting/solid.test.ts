import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { creaseEdges, meshVolume, totalWorkVolume, type SolidScene, type TriangleMesh } from '../../core/solid3d';
import type { Values } from '../../core/types';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { castingModule, centrifugalTube, readCasting, solveCasting } from './index';
import { fillSection, grow, kit3d, region, rims, ring, tiltedLiquid } from '../../core/kit3d';
import { polygonArea } from '../../core/geometry2d';
import { segmentHeight } from './scene';

const al = getMaterial('al6061o');
const val = (o: Values): Values => ({ ...defaultValues(castingModule.inputs), ...o });
const scene = (o: Values, p: number, cutaway = false): SolidScene => castingModule.solid!(val(o), al, p, { strain: false, cutaway });
const find = (s: SolidScene, id: string): TriangleMesh | undefined => s.parts.find((q) => q.id === id)?.mesh;
const mesh = (s: SolidScene, id: string): TriangleMesh => {
  const m = find(s, id);
  if (!m) throw new Error(`no part ${id} in ${s.parts.map((q) => q.id).join(', ')}`);
  return m;
};
const range = (m: TriangleMesh, a: 0 | 1 | 2): [number, number] => {
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = a; i < m.positions.length; i += 3) { lo = Math.min(lo, m.positions[i]); hi = Math.max(hi, m.positions[i]); }
  return [lo, hi];
};
const size = (m: TriangleMesh, a: 0 | 1 | 2) => { const [lo, hi] = range(m, a); return hi - lo; };
const volume = (o: Values) => solveCasting(readCasting(val(o), al)).Vcast;

/** Parts that fill their mould exactly: shape and the state in which the casting is complete. */
const SHAPES: Values[] = [{ shape: 'plate' }, { shape: 'plate', a: 120, b: 80, cDim: 60, holeD: 40 }, { shape: 'cylinder' }, { shape: 'cylinder', cDim: 80, holeD: 50 }, { shape: 'cube', a: 90 }, { shape: 'cube', a: 90, holeD: 40 }, { shape: 'sphere' }];
const GRAVITY = ['sand', 'shell_investment', 'permanent_mold'];

describe('plane regions', () => {
  const area = (r: ReturnType<typeof region>) => r.tris.reduce((s, [a, b, c]) => s + polygonArea([r.pts[a], r.pts[b], r.pts[c]]), 0);
  const sq = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  it('union minus union has the right area', () => {
    expect(area(region([sq(0, 0, 10, 10)], []))).toBeCloseTo(100, 9);
    expect(area(region([sq(0, 0, 10, 10)], [sq(2, 2, 3, 3), sq(4, 4, 3, 3)]))).toBeCloseTo(100 - 17, 9);
    expect(area(region([sq(0, 0, 10, 10)], [sq(-5, 4, 20, 2)]))).toBeCloseTo(80, 9);
    expect(area(region([sq(0, 0, 10, 10), sq(5, 5, 10, 10)], [sq(8, 8, 1, 1)]))).toBeCloseTo(174, 9);
    const c = ring(5, 5, 3, 48);
    expect(area(region([sq(0, 0, 10, 10)], [c]))).toBeCloseTo(100 - polygonArea(c), 9);
  });
  it('no line is drawn inside a face: only the outline and the edge of the hole', () => {
    const k = kit3d(1, 0, 0, true);
    const lines = creaseEdges(k.face([sq(0, 0, 10, 10)], [sq(3, 3, 2, 2), ring(7.5, 7, 1.5, 24)]));
    let len = 0;
    for (let i = 0; i < lines.length; i += 6) len += Math.hypot(lines[i + 3] - lines[i], lines[i + 4] - lines[i + 1], lines[i + 5] - lines[i + 2]);
    expect(len).toBeCloseTo(40 + 8 + 24 * 2 * 1.5 * Math.sin(Math.PI / 24), 4);
  });
  it('an outline grows by the same distance on all sides', () => {
    const g = grow(sq(0, 0, 10, 4), 2);
    expect(polygonArea(g)).toBeCloseTo(14 * 8, 9);
    expect(polygonArea(grow([...sq(0, 0, 10, 4)].reverse(), 2))).toBeCloseTo(14 * 8, 9);
  });
});

describe('bodies', () => {
  for (const half of [false, true]) it(`${half ? 'half' : 'whole'} block with a blind and a through hole`, () => {
    const k = kit3d(1, 0, 0, half);
    const f = half ? 0.5 : 1;
    const plan = { hx: 30, hz: 20 };
    const c = Math.PI * 100 * (Math.sin((2 * Math.PI) / 48) / ((2 * Math.PI) / 48));
    for (const axis of ['x', 'y'] as const) {
      expect(meshVolume(k.body(plan, rims(0, -40), axis, 0))).toBeCloseTo(f * 60 * 40 * 40, 1);
      // the four corner directions refine the polygon of the hole a little
      expect(Math.abs(meshVolume(k.body(plan, rims(0, -40, { r: 10, floor: -15 }), axis, 0)) / (f * (96000 - c * 25)) - 1)).toBeLessThan(1e-3);
      expect(Math.abs(meshVolume(k.body(plan, rims(0, -40, { r: 10, floor: 0 }), axis, 0)) / (f * (96000 - c * 40)) - 1)).toBeLessThan(1e-3);
    }
    if (half) expect(range(k.body(plan, rims(0, -40, { r: 10, floor: 0 }), 'y', 0), 2)[1]).toBeLessThan(1e-4);
  });
  it('metal round a horizontal pin fills the section up to the level', () => {
    for (const [plan, hy, full] of [[{ R: 20 }, 20, Math.PI * 400], [{ hx: 20, hz: 12 }, 20, 960]] as const) {
      expect(2 * polygonArea(fillSection(plan, 0, hy, -20, 6)) / (full - Math.PI * 36)).toBeCloseTo(1, 1);
      expect(2 * polygonArea(fillSection(plan, 0, hy, 0, 6)) / ((full - Math.PI * 36) / 2)).toBeCloseTo(1, 1);
      expect(2 * polygonArea(fillSection(plan, 0, hy, -20))).toBeGreaterThan(0.985 * full);
    }
    const h = segmentHeight(40, 0.3);
    expect(2 * polygonArea(fillSection({ R: 20 }, 0, 20, 20 - h)) / (0.3 * Math.PI * 400)).toBeCloseTo(1, 1);
  });
  it('liquid in a tilted cylinder: half full at any angle through its centre', () => {
    const st = linspace(-50, 50, 81).map((s) => ({ s, r: 20 }));
    for (const a of [0.4, 1.2, 2]) expect(meshVolume(tiltedLiquid(st, a, 0, false)) / (0.5 * Math.PI * 400 * 100)).toBeCloseTo(1, 1);
    expect(meshVolume(tiltedLiquid(st, 1.2, 0, true)) / (0.25 * Math.PI * 400 * 100)).toBeCloseTo(1, 1);
  });
});

describe('3D casting scenes', () => {
  for (const castType of [...GRAVITY, 'die_casting', 'hot_chamber', 'vacuum']) it(`${castType}: the finished part has the volume of the calculation, cut open exactly half of it`, () => {
    for (const s of SHAPES) {
      const o = { ...s, castType };
      const p = castType === 'die_casting' || castType === 'hot_chamber' ? 0.7 : 1;
      const name = JSON.stringify(o);
      const V = volume(o);
      const whole = totalWorkVolume(scene(o, p));
      expect(Math.abs(whole / V - 1), name).toBeLessThan(0.006);
      expect(Math.abs((2 * totalWorkVolume(scene(o, p, true))) / whole - 1), name).toBeLessThan(0.002);
    }
  });

  it('a blind hole keeps its bottom', () => {
    const o = { castType: 'sand', shape: 'cylinder', cDim: 90, holeD: 50, holeL: 60 };
    expect(Math.abs(totalWorkVolume(scene(o, 1)) / volume(o) - 1)).toBeLessThan(0.005);
  });

  it('squeeze casting: the melt shrinks by s and the punch stays on it', () => {
    const o = { castType: 'squeeze', shape: 'cylinder', cDim: 60, shrinkage: 6 };
    const poured = totalWorkVolume(scene(o, 0.29));
    expect(totalWorkVolume(scene(o, 0.74)) / poured).toBeCloseTo(0.94, 2);
    expect(Math.abs(totalWorkVolume(scene(o, 1)) / volume(o) - 1)).toBeLessThan(0.005);
    for (const p of [0.32, 0.5, 0.74]) {
      const s = scene(o, p);
      expect(range(mesh(s, 'punch'), 1)[0]).toBeCloseTo(range(mesh(s, 'part'), 1)[1], 3);
    }
  });

  it('centrifugal casting: tube with the bore of the calculation, metal volume kept while it freezes', () => {
    const o = { castType: 'centrifugal', shape: 'cylinder', Dcast: 120, cDim: 260, holeD: 80 };
    const s = scene(o, 1);
    const tube = centrifugalTube(readCasting(val(o), al));
    expect(size(mesh(s, 'part'), 1)).toBeCloseTo(120, 2);
    // the metal reaches the end plates of the mould, 6 px beyond the drawn length on each side
    const L = size(mesh(s, 'part'), 0);
    expect(totalWorkVolume(s) / (tube.V * (L / 260))).toBeCloseTo(1, 2);
    for (const p of [0.45, 0.6, 0.8]) expect(totalWorkVolume(scene(o, p)) / totalWorkVolume(s)).toBeCloseTo(1, 2);
    expect(totalWorkVolume(scene(o, 0.6, true)) / totalWorkVolume(s)).toBeCloseTo(0.75, 2);
  });

  it('the mould fills from below and never loses metal', () => {
    for (const castType of [...GRAVITY, 'die_casting', 'hot_chamber', 'squeeze', 'vacuum', 'centrifugal']) for (const shape of ['plate', 'sphere']) {
      let last = 0;
      for (const p of linspace(0, 0.29, 15)) {
        const v = totalWorkVolume(scene({ castType, shape }, p));
        expect(v, `${castType} ${shape} @${p}`).toBeGreaterThanOrEqual(last * (1 - 1e-6));
        last = v;
      }
      expect(last, castType).toBeGreaterThan(0);
    }
  });

  it('the metal keeps inside the mould and touches the ejector die until it is pushed off', () => {
    for (const castType of ['die_casting', 'hot_chamber']) {
      const s = scene({ castType }, 0.7);
      expect(range(mesh(s, 'part'), 0)[1]).toBeCloseTo(range(mesh(s, 'cover-die'), 0)[0], 3);
      const o = scene({ castType }, 0.85);
      expect(range(mesh(o, 'ejector-die'), 0)[1]).toBeLessThan(range(mesh(o, 'cover-die'), 0)[0] - 5);
      expect(range(mesh(o, 'part'), 0)[1]).toBeCloseTo(range(mesh(o, 'ejector-die'), 0)[1], 3);
      // at the end it has fallen below the die
      const e = scene({ castType }, 1);
      expect(range(mesh(e, 'part'), 1)[1]).toBeLessThan(range(mesh(e, 'ejector-die'), 1)[0]);
    }
  });

  it('cut open, nothing of the mould or the metal stands in front of the section', () => {
    for (const castType of [...GRAVITY, 'vacuum', 'die_casting', 'hot_chamber', 'squeeze', 'slush']) for (const p of [0.1, 0.25, 0.6, 0.9]) for (const q of scene({ castType }, p, true).parts) {
      if (/rod|plunger|water|pins|vacuum-line|pump/.test(q.id)) continue; // rods and pipes are not sectioned
      expect(range(q.mesh, 2)[1] / Math.max(size(q.mesh, 0), size(q.mesh, 1)), `${castType} ${q.id} @${p}`).toBeLessThan(0.08);
    }
  });

  it('riser: the pipe has the volume that was fed', () => {
    const o = { castType: 'sand' };
    const p = readCasting(val(o), al);
    const sol = solveCasting(p);
    const lost = (Math.PI / 4) * p.Driser ** 2 * p.Hriser - meshVolume(mesh(scene(o, 1), 'riser'));
    expect(lost / ((p.shrinkage / 100) * (sol.Vcast + sol.Vriser))).toBeCloseTo(1, 1);
  });

  it('slush casting: skin plus liquid fill the bore, the crucible takes what is poured out', () => {
    const o = { castType: 'slush' };
    const at = (p: number, id: string) => { const m = find(scene(o, p), id); return m ? meshVolume(m) : 0; };
    expect(at(0.45, 'part')).toBeGreaterThan(at(0.35, 'part'));
    expect(at(0.45, 'melt')).toBeLessThan(at(0.35, 'melt'));
    expect(at(0.9, 'melt')).toBeLessThan(0.3 * at(0.69, 'melt'));
    expect(at(1, 'part')).toBeCloseTo(at(0.71, 'part'), -1);
    expect(at(1, 'drained')).toBeGreaterThan(0);
    expect(at(0.6, 'drained')).toBe(0);
  });

  it('continuous casting: strand thickness is the input, a slab is cut off at the end', () => {
    const s = scene({ castType: 'continuous', shape: 'plate', a: 200, b: 100 }, 1);
    expect(size(mesh(s, 'slab-1'), 1)).toBeCloseTo(100, 0);
    expect(size(mesh(s, 'slab-1'), 2)).toBeCloseTo(200, 0);
    expect(find(scene({ castType: 'continuous' }, 0.3), 'slab-1')).toBeUndefined();
  });

  it('a very wide part is shortened in depth and says so', () => {
    expect(scene({ castType: 'sand', b: 9000 }, 0.5).scale).toMatch(/depth shortened/);
    expect(scene({ castType: 'sand' }, 0.5).scale).not.toMatch(/shortened/);
  });
});
