import { carve, outside, steps, turned } from '../../core/carve3d';
import { describe, expect, it } from 'vitest';
import { polygonArea } from '../../core/geometry2d';
import { kit3d, weave } from '../../core/kit3d';
import { quad } from '../../core/pieces3d';
import { meshVolume, partVolume, type SolidScene } from '../../core/solid3d';
import { P } from '../../core/tech';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { liquidAt } from '../flow/liquid';
import plasterFlow from '../flow/liquid/plaster.json';
import { centrifugingFrame, czochralskiFrame, fluiditySpiralFrame, lowPressureFrame, meltSpinningFrame, semicentrifugalFrame, shellMoldingFrame, singleCrystalFrame, stripCastingFrame, verticalFlasklessFrame } from './frames';
import { castingxModule } from './index';
import { CASTX_SCENES } from './scene';

const mat = getMaterial(castingxModule.defaultMaterial!);
const scene = (op: string, p: number, cutaway = false): SolidScene => castingxModule.solid!({ ...defaultValues(castingxModule.inputs), op }, mat, p, { strain: false, cutaway });
const part = (s: SolidScene, id: string) => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q;
};
const has = (s: SolidScene, id: string) => s.parts.some((q) => q.id === id);
const vol = (s: SolidScene, id: string) => partVolume(part(s, id));
const pts = (s: SolidScene, id: string) => {
  const m = part(s, id).mesh.positions;
  return Array.from({ length: m.length / 3 }, (_, i) => ({ x: m[3 * i], y: m[3 * i + 1], z: m[3 * i + 2] }));
};
const lo = (v: number[]) => v.reduce((a, b) => Math.min(a, b), Infinity);
const hi = (v: number[]) => v.reduce((a, b) => Math.max(a, b), -Infinity);

describe('regions with holes as bodies', () => {
  const [full, half] = [kit3d(1, 0, 0, false), kit3d(1, 0, 0, true)];
  const [A, hole] = [quad(0, 0, 40, 30), quad(10, 8, 22, 20)];
  it('extrudes a plate with a hole', () => {
    expect(meshVolume(carve(full, [A], [hole], -2, 3))).toBeCloseTo((1200 - 144) * 5, 3);
    expect(meshVolume(carve(full, [weave([A, hole])], [], 0, 5))).toBeCloseTo((1200 - 144) * 5, 3);
    expect(meshVolume(carve(full, [quad(-20, -20, 60, 60)], [outside(A)], 0, 1))).toBeCloseTo(1200, 3);
  });
  it('takes an outline that crosses itself', () => {
    const bow = [P(0, 0), P(20, 20), P(20, 0), P(0, 20)];
    expect(meshVolume(carve(full, [bow], [], 0, 1))).toBeCloseTo(200, 3);
  });
  it('builds every scene at every moment', () => {
    for (const op of Object.keys(CASTX_SCENES)) for (let i = 0; i <= 80; i++) expect(scene(op, i / 80, i % 2 === 0).parts.length, op).toBeGreaterThan(3);
  }, 60_000);
  it('builds steps of depth on both sides of the section', () => {
    const list = [{ d: 4, A: [A], B: [hole] }, { d: 10, A: [A] }];
    const v = (1200 - 144) * 8 + 1200 * 12;
    expect(meshVolume(steps(full, list))).toBeCloseTo(v, 3);
    expect(meshVolume(steps(half, list))).toBeCloseTo(v / 2, 3);
  });
  it('turns a section with a hole about its axis', () => {
    // Pappus: area times the way of its centre
    const v = 2 * Math.PI * (1200 * 20 - 144 * 16);
    expect(meshVolume(turned(full, 0, [A], [hole], { seg: 240 })) / v).toBeCloseTo(1, 3);
    expect(meshVolume(turned(half, 0, [A], [hole], { seg: 240 })) / v).toBeCloseTo(0.5, 3);
  });
});

describe('3D casting gallery', () => {
  it('has a 3D view for every operation, with the data and stages of the drawing', () => {
    for (const op of Object.keys(CASTX_SCENES) as (keyof typeof CASTX_SCENES)[]) for (const p of [0, 0.4, 1]) {
      const s = scene(op, p, true);
      expect(s.hud, op).toEqual(CASTX_SCENES[op](p).hud);
      expect(s.stages, op).toEqual(CASTX_SCENES[op](p).stages);
    }
  });

  it('shell molding: the shell grows on the pattern and leaves with it', () => {
    const v = [0.24, 0.32, 0.45].map((p) => vol(scene('shell_molding', p), 'shell'));
    expect(v[1]).toBeGreaterThan(v[0]);
    expect(v[2]).toBeGreaterThan(v[1]);
    const s = scene('shell_molding', 0.78);
    const f = shellMoldingFrame(0.78);
    // underside of the lifted pattern plate = upper side of the shell
    expect(hi(pts(s, 'shell').map((q) => q.y))).toBeCloseTo(170 - (f.yP + 12 - f.lift), 2);
    expect(vol(scene('shell_molding', 0.7), 'shell') / vol(s, 'shell')).toBeCloseTo(1, 4);
  });

  it('plaster mould: the metal in the section is that of the calculated flow', () => {
    const u = 0.5;
    const p = 0.26 + 0.36 * u;
    const loops = liquidAt(plasterFlow, u);
    const flat = polygonArea(loops[0]) - loops.slice(1).reduce((a, l) => a + polygonArea(l), 0);
    const s = scene('plaster_mold', p);
    expect(vol(s, 'metal')).toBeGreaterThan(flat * 12 * 0.9); // everything is at least as deep as the gating
    expect(hi(pts(s, 'metal').map((q) => q.z))).toBeCloseTo(46, 1);
  });

  it('lost foam: metal takes the place of the foam', () => {
    const foam = [0.56, 0.62, 0.7, 0.78].map((p) => vol(scene('lost_foam', p), 'foam'));
    const metal = [0.56, 0.62, 0.7, 0.78].map((p) => vol(scene('lost_foam', p), 'metal'));
    for (let i = 1; i < foam.length; i++) { expect(foam[i]).toBeLessThan(foam[i - 1]); expect(metal[i]).toBeGreaterThan(metal[i - 1]); }
    expect(has(scene('lost_foam', 0.9), 'foam')).toBe(false);
  });

  it('flaskless: the ram carries the cake up to the mould string', () => {
    const p = (1 + 0.755) / 3;
    const f = verticalFlasklessFrame(p);
    expect(f.push).toBeGreaterThan(0.99);
    const s = scene('vertical_flaskless', p);
    // no cake stands out of the string on the left of the pattern plate
    expect(lo(pts(s, 'cakes').map((q) => q.x))).toBeGreaterThan(f.xRam - 420 - 0.01);
    // swinging plate is clear of the string while it hangs open
    expect(lo(pts(s, 'swing-plate').map((q) => q.y))).toBeGreaterThan(170 - f.top);
  });

  it('low pressure: the bath sinks while the wheel fills, and the stalk drains at the end', () => {
    const level = (p: number) => hi(pts(scene('low_pressure', p), 'bath').map((q) => q.y));
    expect(level(0.46)).toBeLessThan(level(0));
    expect(level(1)).toBeCloseTo(180 - lowPressureFrame(1).lvlPot, 2);
    expect(hi(pts(scene('low_pressure', 1), 'stalk-metal').map((q) => q.y))).toBeCloseTo(level(1), 1);
    expect(hi(pts(scene('low_pressure', 1), 'wheel').map((q) => Math.hypot(q.x - (330 - 390), q.z)))).toBeCloseTo(116, 3);
  });

  it('semicentrifugal: nothing leaves the mould and the metal grows', () => {
    const v = [0.2, 0.35, 0.5].map((p) => vol(scene('semicentrifugal', p), 'metal'));
    expect(v[0]).toBeLessThan(v[1]);
    expect(v[1]).toBeLessThan(v[2]);
    for (const p of [0.2, 0.5, 0.8]) expect(hi(pts(scene('semicentrifugal', p), 'metal').map((q) => Math.hypot(q.x, q.z)))).toBeLessThan(186.01);
    expect(semicentrifugalFrame(1).turns).toBe(7);
  });

  it('centrifuging: the moulds turn as on the plan view and stay on the table', () => {
    for (const p of [0.2, 0.55]) {
      const f = centrifugingFrame(p);
      const corner = f.loc([P(134, 36)], (f.ang * Math.PI) / 180)[0];
      const s = scene('centrifuging', p, true);
      const d = lo(pts(s, 'moulds-low').map((q) => Math.hypot(q.x - (corner.x - f.c.x), q.z - (corner.y - f.c.y))));
      expect(d).toBeLessThan(0.01);
      expect(lo(pts(s, 'moulds-low').map((q) => q.y))).toBeCloseTo(180 - 214, 3);
    }
  });

  it('strip casting: pulleys, belts and strip have the same speed', () => {
    const [a, b] = [stripCastingFrame(0.5), stripCastingFrame(0.51)];
    expect((b.travel - a.travel) / a.R).toBeCloseTo((0.01 * 620) / 34, 6);
    const s = scene('strip_casting', 0.5, true);
    expect(vol(s, 'strip') / vol(scene('strip_casting', 0), 'strip')).toBeCloseTo(0.5, 3);
  });

  it('single crystal: the front stays at the baffle, metal only changes its state', () => {
    const f = singleCrystalFrame(0.6);
    const s = scene('single_crystal', 0.6);
    expect(lo(pts(s, 'melt').map((q) => q.y))).toBeCloseTo(180 - f.yF, 1);
    const all = (p: number) => ['melt', 'grain-1', 'grain-2', 'grain-3', 'grain-4', 'grain-5'].reduce((a, id) => a + vol(scene('single_crystal', p), id), 0);
    expect(all(0.85) / all(0.55)).toBeCloseTo(1, 2);
  });

  it('Czochralski: what the crystal gains the melt loses', () => {
    const drop = (p: number) => vol(scene('czochralski', 0.02), 'melt') - vol(scene('czochralski', p), 'melt');
    for (const p of [0.4, 0.6]) {
      const L = czochralskiFrame(p);
      expect((drop(p) * 2.57) / (Math.PI * L.vol * 2.33)).toBeCloseTo(1, 1);
      expect(lo(pts(scene('czochralski', p), 'boule').map((q) => q.y))).toBeCloseTo(150 - L.lvl, 1);
    }
  });

  it('melt spinning: the ribbon lies on the wheel and ends in the bin', () => {
    const f = meltSpinningFrame(0.4);
    const s = scene('melt_spinning', 0.4);
    const c = { x: f.c.x - 420, y: 180 - f.c.y };
    expect(lo(pts(s, 'ribbon').map((q) => Math.hypot(q.x - c.x, q.y - c.y)))).toBeGreaterThan(f.R - 0.2);
    const end = pts(s, 'ribbon').reduce((m, q) => (q.y < m.y ? q : m));
    const bin = pts(s, 'bin').map((q) => q.x);
    expect(end.x).toBeGreaterThan(lo(bin));
    expect(end.x).toBeLessThan(hi(bin));
  });

  it('fluidity spiral: the metal fills the channel up to the length read on the scale', () => {
    const v = [0.2, 0.35, 0.62].map((p) => vol(scene('fluidity_spiral', p), 'metal'));
    expect(v[1]).toBeGreaterThan(v[0]);
    const [a, b] = [fluiditySpiralFrame(0.35), fluiditySpiralFrame(0.62)];
    expect((v[2] - v[1]) / ((b.s - a.s) * 10.2 * 10)).toBeCloseTo(1, 1);
    expect(scene('fluidity_spiral', 1).labels?.some((l) => l.text === `Flow length ${Math.round(b.s * b.mmPx)} mm`)).toBe(true);
  });
});
