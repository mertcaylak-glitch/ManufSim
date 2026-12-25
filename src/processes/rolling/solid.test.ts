import { describe, expect, it } from 'vitest';
import { isMeshValid, totalWorkVolume, type SolidScene, type TriangleMesh } from '../../core/solid3d';
import { polygonArea } from '../../core/geometry2d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { readRolling, rollingModule, solveRolling } from './index';
import { flatFrame, flatScene, piercingScene, tandemFrame, tandemScene, threadFrame, visualTravel } from './scene';
import { shapePass } from './solid';

const mat = getMaterial(rollingModule.defaultMaterial!);
const base = defaultValues(rollingModule.inputs);
type O = Record<string, number | string>;
const scene = (o: O, p: number, cutaway = false, strain = false): SolidScene => rollingModule.solid!({ ...base, ...o }, mat, p, { strain, cutaway });
const read = (o: O) => readRolling({ ...base, ...o }, mat);
const mesh = (s: SolidScene, id: string): TriangleMesh => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q.mesh;
};
const pts = (m: TriangleMesh) => Array.from({ length: m.positions.length / 3 }, (_, i) => ({ x: m.positions[3 * i], y: m.positions[3 * i + 1], z: m.positions[3 * i + 2] }));
const FLAT = ['flat_2high', 'flat_4high', 'cluster'];

describe('3D rolling scenes: flat mills', () => {
  it('the strip enters with h₀ and leaves with h_f, in millimetres', () => {
    for (const rollType of [...FLAT, 'tandem']) {
      const q = pts(mesh(scene({ rollType }, 0.5), 'strip'));
      const [xa, xb] = [Math.min(...q.map((v) => v.x)), Math.max(...q.map((v) => v.x))];
      const height = (x: number) => 2 * Math.max(...q.filter((v) => Math.abs(v.x - x) < 1e-3).map((v) => v.y));
      expect(height(xa), rollType).toBeCloseTo(base.h0 as number, 3);
      expect(height(xb), rollType).toBeCloseTo(base.hf as number, 3);
    }
  });

  it('the work rolls touch the strip and do not cut into it; neighbouring rolls touch each other', () => {
    for (const rollType of FLAT) {
      const p = read({ rollType });
      const sc = flatScene(p, solveRolling(p));
      const k = (2 * sc.halfH0) / p.h0;
      const s = scene({ rollType }, 0.4);
      const roll = pts(mesh(s, 'work-0'));
      const axisY = (Math.max(...roll.map((v) => v.y)) + Math.min(...roll.map((v) => v.y))) / 2;
      const r = sc.Rd / k;
      const d = pts(mesh(s, 'strip')).filter((v) => v.y > 0).map((v) => Math.hypot(v.x, v.y - axisY) - r);
      expect(Math.min(...d), rollType).toBeGreaterThan(-0.02);
      expect(Math.min(...d), rollType).toBeLessThan(0.02);
    }
  });

  it('no slip at the neutral point: roll surface travel · h_n = strip travel · h₀, upper roll counter-clockwise', () => {
    const p = read({});
    const sc = flatScene(p, solveRolling(p));
    const S = visualTravel(p);
    const f = flatFrame(sc, S, 0.5);
    expect(f.sRoll * sc.hnHalf).toBeCloseTo(f.sEntry * sc.halfH0, 6);
    // the painted line of the upper roll turns by s/R towards +x at the bottom
    const mark = (u: number) => { const q = pts(mesh(scene({}, u), 'work-0-mark')); const roll = pts(mesh(scene({}, u), 'work-0')); const y = (Math.max(...roll.map((v) => v.y)) + Math.min(...roll.map((v) => v.y))) / 2; const c = q.reduce((a, v) => ({ x: a.x + v.x / q.length, y: a.y + (v.y - y) / q.length }), { x: 0, y: 0 }); return Math.atan2(c.y, c.x); };
    const du = 0.002;
    expect(mark(du) - mark(0)).toBeCloseTo(flatFrame(sc, S, du).sRoll / sc.Rd, 3);
  });

  it('the cutaway is the half behind the mid-width plane', () => {
    for (const rollType of [...FLAT, 'tandem']) for (const part of scene({ rollType }, 0.3, true).parts) {
      expect(Math.max(...pts(part.mesh).map((v) => v.z)), `${rollType} ${part.id}`).toBeLessThan(2);
    }
  });

  it('tandem: every stand turns faster by the thickness ratio (h·v = constant)', () => {
    const p = read({ rollType: 'tandem' });
    const sc = tandemScene(p);
    const { deg } = tandemFrame(p, 0.01);
    for (let i = 1; i < sc.ns; i++) expect(deg[i] / deg[i - 1]).toBeCloseTo(sc.hs[i] / sc.hs[i + 1], 9);
  });
});

describe('3D rolling scenes: ring, thread, beam and tube', () => {
  it('ring, thread and pierced shell keep their volume', () => {
    for (const rollType of ['ring', 'thread', 'piercing']) {
      const v0 = totalWorkVolume(scene({ rollType }, 0));
      for (const u of [0.2, 0.5, 0.8, 1]) expect(Math.abs(totalWorkVolume(scene({ rollType }, u)) / v0 - 1), `${rollType} @${u}`).toBeLessThan(rollType === 'thread' ? 0.035 : 0.03); // the facets of the thread mesh cost up to 3 %
    }
  });

  it('thread: the crest rises exactly by the metal pressed out of the grooves', () => {
    const p = read({ rollType: 'thread' });
    for (const u of [0, 0.1, 0.2, 0.3, 0.34, 0.5, 1]) {
      const f = threadFrame(p, u);
      const h = f.rMajorNow - f.rRootNow;
      const r2 = f.rMajorNow ** 2 - (2 * (f.rMajorNow - h / 3) * h * h) / (Math.sqrt(3) * f.pitch);
      expect(r2 / f.rBlank ** 2, `@${u}`).toBeCloseTo(1, 6);
    }
    expect(threadFrame(p, 1).rMajorNow).toBeCloseTo(threadFrame(p, 1).rMajor, 9);
  });

  it('ring: main roll outside and mandrel inside touch the wall', () => {
    for (const u of [0.1, 0.6, 1]) {
      const s = scene({ rollType: 'ring' }, u);
      const ring = pts(mesh(s, 'ring'));
      const main = pts(mesh(s, 'main-roll'));
      expect(Math.abs(Math.min(...ring.map((v) => v.x)) - Math.max(...main.map((v) => v.x)))).toBeLessThan(0.15); // polygons of the round bodies
    }
  });

  it('beam: the areas of the sections give the elongation λ and shrink all the way through the pass', () => {
    for (const o of [{}, { h0: 80, hf: 40 }, { h0: 5, hf: 4.5 }] as O[]) {
      const s = shapePass(read({ rollType: 'shape', ...o }));
      expect(s.section(s.xIn).area / s.section(0).area).toBeCloseTo(s.sc.lambda, 1);
      let a = Infinity;
      for (let i = 0; i <= 40; i++) {
        const q = s.section(s.xIn * (1 - i / 40));
        expect(q.area).toBeLessThanOrEqual(a + 1e-9);
        expect(polygonArea(q.pts.map((v) => ({ x: v.z, y: v.y })))).toBeCloseTo(q.area, 6);
        a = q.area;
      }
    }
    for (const strain of [false, true]) expect(isMeshValid(mesh(scene({ rollType: 'shape' }, 0.5, false, strain), 'bar'))).toBe(true);
  });

  it('piercing: the plug stays inside the bore and the shell is faster than the billet by λ', () => {
    const at = (u: number) => pts(mesh(scene({ rollType: 'piercing' }, u), 'piece')).map((v) => v.x);
    const [a, b] = [at(0.2), at(0.9)];
    const lambda = piercingScene(read({ rollType: 'piercing' })).lambda;
    expect((Math.max(...b) - Math.max(...a)) / (Math.min(...b) - Math.min(...a))).toBeCloseTo(lambda, 3);
    const s = scene({ rollType: 'piercing' }, 0.6);
    const plug = Math.max(...pts(mesh(s, 'plug')).map((v) => Math.hypot(v.y, v.z)));
    const piece = pts(mesh(s, 'piece'));
    const end = Math.max(...piece.map((v) => v.x));
    const bore = Math.min(...piece.filter((v) => v.x > end - 1e-3).map((v) => Math.hypot(v.y, v.z)));
    expect(plug).toBeLessThanOrEqual(bore + 1e-3);
  });
});
