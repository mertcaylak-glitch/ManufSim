import { describe, expect, it } from 'vitest';
import { meshVolume, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { PROCESS_MODULES } from '../registry';
import { BULK_DEFECTS } from './bulk';
import { frontAt, state, EXTRUDED, hotPose } from './bulkExtrude';
import { FORGED, forgePose, stroke } from './bulkForge';
import { BITE, MILL, jawPose, millPose, rollForm } from './bulkRoll';
import { CAST_DEFECTS } from './cast';
import { bulkDefectsModule, castDefectsModule } from './index';

type Mod = typeof castDefectsModule;
const scene = (mod: Mod, op: string, p: number, cutaway = false): SolidScene => mod.solid!({ ...defaultValues(mod.inputs), op }, getMaterial(mod.defaultMaterial!), p, { strain: false, cutaway });
const cast = (op: string, p: number, cut = false) => scene(castDefectsModule, op, p, cut);
const bulk = (op: string, p: number, cut = false) => scene(bulkDefectsModule, op, p, cut);
const part = (s: SolidScene, id: string) => {
  const q = s.parts.find((x) => x.id === id);
  if (!q) throw new Error(`no part ${id} in ${s.parts.map((x) => x.id).join(', ')}`);
  return q;
};
const box = (s: SolidScene, id: string) => {
  const m = part(s, id).mesh.positions;
  const of = (e: number) => { let [a, b] = [Infinity, -Infinity]; for (let i = e; i < m.length; i += 3) { a = Math.min(a, m[i]); b = Math.max(b, m[i]); } return [a, b]; };
  return { x: of(0), y: of(1), z: of(2) };
};
const area = (l: readonly { x: number; y: number }[]) => Math.abs(l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2);
const ALL = [...Object.keys(CAST_DEFECTS).map((op) => [castDefectsModule, op, CAST_DEFECTS] as const), ...Object.keys(BULK_DEFECTS).map((op) => [bulkDefectsModule, op, BULK_DEFECTS] as const)];

describe('3D defect galleries', () => {
  it('shows every defect with the data and stages of its drawing', () => {
    expect(ALL).toHaveLength(18);
    for (const [mod, op, flat] of ALL) for (const p of [0, 0.5, 1]) {
      const s = scene(mod, op, p, true);
      const d = (flat as Record<string, (p: number) => { hud?: unknown; stages?: unknown }>)[op](p);
      expect(s.hud, op).toEqual(d.hud);
      expect(s.stages, op).toEqual(d.stages);
    }
  });

  it('has red parts only in the left column, and there at the end of every animation', () => {
    for (const [mod, op] of ALL) for (const cut of [false, true]) for (const p of [0.2, 0.6, 1]) {
      const red = scene(mod, op, p, cut).parts.filter((q) => q.role === 'crack' && q.mesh.indices.length);
      expect(red.filter((q) => !q.id.startsWith('bad-')), `${op} ${p}`).toEqual([]);
      // wavy edges are a matter of shape, nothing is torn
      if (p === 1) expect(red.length > 0, op).toBe(op !== 'wavy_edges');
    }
  });

  it('builds sound bodies at every moment, whole and cut', () => {
    for (const [mod, op] of ALL) for (let i = 0; i <= 30; i++) for (const cut of [false, true]) for (const q of scene(mod, op, i / 30, cut).parts) {
      if (q.mesh.indices.length && !(meshVolume(q.mesh) > 0)) throw new Error(`${op} @${i / 30} ${cut}: ${q.id} ${meshVolume(q.mesh)}`);
    }
  }, 60_000);

  it('rolls: thin edges between bent rolls, a thin centre between crowned ones, never through the strip', () => {
    const gap = (bend: number, crown: number, y: number) => { const f = rollForm(bend, crown); return f.axis(y) - f.r(y); };
    expect(gap(5, 0, MILL.W)).toBeLessThan(gap(5, 0, 0) - 1);
    expect(gap(0, 4, MILL.W)).toBeGreaterThan(gap(0, 4, 0) + 1);
    expect(gap(0, 0, 0)).toBeCloseTo(MILL.T, 9);
    for (const [b, c] of [[5, 0], [0, 4]]) for (let y = -MILL.W; y <= MILL.W; y += 3) expect(gap(b, c, y)).toBeGreaterThan(0.5);
    // the strip leaves with the speed of the roll surface and reaches the place of the drawing
    for (const p of [0.3, 0.5]) expect(box(bulk('wavy_edges', p), 'good-metal').z[1]).toBeCloseTo(millPose(p).front, 3);
    expect(millPose(0.5).turn * MILL.RR).toBeCloseTo(millPose(0.5).travel, 9);
  });

  it('alligatoring: the mouth opens only in the weak slab and the plates touch the rolls', () => {
    expect(jawPose(1, true).jaw).toBeGreaterThan(100);
    expect(jawPose(1, false).jaw).toBe(0);
    for (const [id, bad] of [['bad', true], ['good', false]] as const) {
      const { hf, deg, head } = jawPose(0.6, bad);
      const r = box(bulk('alligatoring', 0.6), `${id}-rolls`);
      expect(r.y[1] - 4 * BITE.R - 2 * hf).toBeCloseTo(r.y[0], 1);
      expect(head).toBeGreaterThan(BITE.xc);
      expect(deg).toBeGreaterThan(0);
    }
  });

  it('forging: the dies never cut into each other, the metal keeps its volume apart from the calculation error', () => {
    for (const [op, d] of Object.entries(FORGED)) for (const f of [d.bad, d.good]) {
      const at = (p: number) => area(forgePose(f, stroke(p), { apart: 0, crack: 0, laps: false }).body);
      const a0 = at(0);
      // the flash of the closed dies runs out of the calculated range
      for (const p of [0.2, 0.4]) expect(Math.abs(at(p) / a0 - 1), `${op} ${p}`).toBeLessThan(0.06);
    }
    for (const op of Object.keys(FORGED)) for (const p of [0, 0.5, 0.88, 1]) {
      const s = bulk(op, p);
      for (const c of ['bad', 'good']) expect(box(s, `${c}-upper-die`).y[0], `${op} ${p}`).toBeGreaterThan(box(s, `${c}-lower-die`).y[1] - 17);
      expect(box(s, 'bad-lower-die').y).toEqual(box(bulk(op, 0), 'bad-lower-die').y);
    }
  });

  it('extrusion: ram on the billet, product with the radius of the die, slower when cool', () => {
    for (const [op, d] of Object.entries(EXTRUDED)) for (const cut of [false, true]) {
      const s = bulk(op, 0.5, cut);
      for (const [c, f] of [['bad', d.bad], ['good', d.good]] as const) {
        expect(box(s, `${c}-metal`).x[0], op).toBeCloseTo(box(s, `${c}-ram`).x[1], 1);
        expect(box(s, `${c}-metal`).y[1], op).toBeCloseTo(f.R as number, 0);
      }
    }
    const f = EXTRUDED.surface_cracking.good;
    expect(frontAt(f, hotPose(0.5, false).share)).toBeLessThan(frontAt(f, hotPose(0.5, true).share));
    const s = state(EXTRUDED.pipe.bad, 1);
    expect(s.ram).toBeLessThan(EXTRUDED.pipe.bad.xIn as number);
  });

  it('casting: only the unpinned cope is displaced, the misrun stops short, the riser takes the cavity', () => {
    const s = cast('mold_shift', 0.4);
    expect(box(s, 'bad-cope').x[0] - box(s, 'bad-drag').x[0]).toBeGreaterThan(5);
    expect(box(s, 'good-cope').x[0]).toBeCloseTo(box(s, 'good-drag').x[0], 6);
    const m = cast('misrun', 1);
    const w = (id: string) => { const b = box(m, id).x; return b[1] - b[0]; };
    expect(w('bad-casting')).toBeLessThan(w('good-casting') - 10);
    const r = cast('shrinkage', 1);
    expect(part(r, 'bad-cavity').role).toBe('crack');
    expect(part(r, 'good-cavity').role).toBe('rubber');
  });
});

describe('3D views of the app', () => {
  it('are missing only for the three plane schemes', () => {
    const flat: string[] = [];
    for (const mod of PROCESS_MODULES) {
      const sel = mod.inputs[0];
      for (const op of sel?.kind === 'select' ? sel.options.map((q) => q.value) : ['']) {
        const v = { ...defaultValues(mod.inputs), ...(op ? { [sel.key]: op } : {}) };
        if (!mod.solid || (mod.hasSolid && !mod.hasSolid(v))) flat.push(op || mod.id);
      }
    }
    expect(flat.sort()).toEqual(['fld', 'nesting', 'wheel_code']);
  });
});
