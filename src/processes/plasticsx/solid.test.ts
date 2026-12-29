import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import { partVolume, type SolidScene } from '../../core/solid3d';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { bagFrame, calenderFrame, injBlowFrame, insertFrame, layupFrame, pottingFrame, pultrusionFrame, rotoFrame, transferFrame, tubeFrame, windingFrame } from './frames';
import { plasticsxModule } from './index';

const mat = getMaterial(plasticsxModule.defaultMaterial!);
const scene = (op: string, p: number, cutaway = false): SolidScene => plasticsxModule.solid!({ ...defaultValues(plasticsxModule.inputs), op }, mat, p, { strain: false, cutaway });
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

describe('3D polymer and composite scenes', () => {
  it('blow moulding: the bottle keeps the polymer of the preform', () => {
    const preform = vol(scene('injection_blow', 0.249), 'preform');
    for (const p of [0.1, 0.18, 0.25]) {
      const q = vol(scene('injection_blow', p), 'bottle') / preform; // the drawing gives the base of the bottle a little more
      expect(q, `@${p}`).toBeGreaterThan(0.95);
      expect(q, `@${p}`).toBeLessThan(1.1);
    }
    const wide = range(pts(scene('injection_blow', 0.26), 'bottle').map((q) => q.z))[1];
    expect(wide).toBeCloseTo(44, 0); // the blown wall lies on the mould
    expect(injBlowFrame(0.26).blowU).toBe(1);
  });

  it('transfer moulding: what leaves the pot is in the sprue, runners and cavities', () => {
    const f = transferFrame(0.5);
    const charge = (p: number) => vol(scene('transfer_molding', p), 'charge');
    const drop = [0.3, 0.4, 0.5].map((p) => charge(0.15) - charge(p));
    const resin = [0.3, 0.4, 0.5].map((p) => vol(scene('transfer_molding', p), 'resin'));
    expect(f.h).toBeLessThan(f.h0);
    for (let i = 1; i < 3; i++) {
      expect(drop[i]).toBeGreaterThan(drop[i - 1]);
      expect(resin[i]).toBeGreaterThan(resin[i - 1]);
    }
  });

  it('potting: the resin rises with the pour and at the end covers the coil', () => {
    let last = 0;
    for (const p of [0.12, 0.2, 0.3, 0.4, 0.5]) {
      const v = vol(scene('potting', p), 'resin');
      expect(v, `@${p}`).toBeGreaterThan(last);
      last = v;
    }
    const s = scene('potting', 0.6);
    expect(range(pts(s, 'resin').map((q) => q.y))[1]).toBeGreaterThan(range(pts(s, 'core').map((q) => q.y))[1]);
    expect(range(pts(s, 'resin').map((q) => q.y))[1]).toBeCloseTo(180 - pottingFrame(0.6).lvl, 0);
  });

  it('insert moulding: the insert sits on the pin and travels with it', () => {
    for (const p of [0.2, 0.3, 0.5, 0.7]) {
      const s = scene('insert_molding', p);
      expect(range(pts(s, 'insert').map((q) => q.x))[0]).toBeCloseTo(insertFrame(p).insNow - 390, 0);
      const bore = range(pts(s, 'insert').map((q) => Math.hypot(q.y - (170 - insertFrame(p).y), q.z)))[0];
      const pin = range(pts(s, 'pin').map((q) => Math.hypot(q.y - (170 - insertFrame(p).y), q.z)))[1];
      expect(pin).toBeLessThan(bore);
      expect(bore - pin).toBeLessThan(1);
    }
  });

  it('rotational moulding: the wall grows while the powder pool shrinks, both inside the mould', () => {
    let wall = 0;
    let powder = Infinity;
    for (const p of [0.2, 0.3, 0.4, 0.5]) {
      const s = scene('rotomolding', p);
      const [w, q] = [vol(s, 'skin'), part(s, 'powder').mesh.positions.length ? vol(s, 'powder') : 0];
      expect(w).toBeGreaterThan(wall);
      expect(q).toBeLessThan(powder);
      [wall, powder] = [w, q];
      const f = rotoFrame(p);
      const reach = range(pts(s, 'skin').map((v) => Math.hypot(v.x + 20, v.y)))[1];
      expect(reach).toBeLessThanOrEqual(Math.hypot(f.a, f.b));
    }
  });

  it('tube: the sized tube has the sleeve diameter and both layers meet', () => {
    const f = tubeFrame(0.8);
    const s = scene('tube_coextrusion', 0.8);
    const far = (id: string) => range(pts(s, id).filter((q) => q.x + 400 > f.xL + 100).map((q) => Math.hypot(q.y, q.z)));
    expect(far('tube-outer')[1]).toBeCloseTo(f.rT, 1);
    expect(far('tube-outer')[0]).toBeCloseTo(far('tube-inner')[1], 1);
    expect(range(pts(s, 'sleeve').map((q) => Math.hypot(q.y, q.z)))[0]).toBeGreaterThan(f.rT);
  });

  it('calender: the sheet leaves with the gauge of the last nip', () => {
    const f = calenderFrame(0.7);
    const s = scene('calendering', 0.7);
    const sheet = s.parts.filter((q) => q.id.startsWith('sheet-')).flatMap((q) => pts(s, q.id));
    const [lo, hi] = range(sheet.map((q) => q.y));
    expect(hi - lo).toBeCloseTo(f.g3, 3);
  });

  it('vacuum bag: the laminate gets thinner, never below its fibres', () => {
    let last = Infinity;
    for (const p of [0, 0.2, 0.4, 0.6, 0.9]) {
      const f = bagFrame(p);
      const s = scene('vacuum_bag', p);
      const [lo, hi] = range([...pts(s, 'plies-a'), ...pts(s, 'plies-b')].map((q) => q.y));
      expect(hi - lo).toBeCloseTo(f.H, 2);
      expect(hi - lo).toBeLessThanOrEqual(last + 1e-6);
      expect((hi - lo) * f.vf).toBeCloseTo(f.n * f.t0 * f.vf0, 1);
      last = hi - lo;
    }
  });

  it('lay-up: plies are added one after another', () => {
    const plies = (p: number) => scene('hand_layup', p).parts.filter((q) => q.id.startsWith('ply-')).length;
    expect(plies(0.05)).toBe(0);
    for (const p of [0.28, 0.48, 0.68, 0.95]) expect(plies(p), `@${p}`).toBe(layupFrame(p).k + 1);
  });

  it('filament winding: the band lies on the mandrel', () => {
    for (const p of linspace(0.1, 1, 5)) {
      const s = scene('filament_winding', p);
      const { R, cy } = windingFrame(p);
      for (const id of ['band-a', 'band-b']) {
        const { positions: v, indices: t } = part(s, id).mesh;
        // also the middle of every facet, so that no chord dips into the mandrel
        const mid = Array.from({ length: t.length / 3 }, (_, i) => {
          const m = (c: number) => (v[3 * t[3 * i] + c] + v[3 * t[3 * i + 1] + c] + v[3 * t[3 * i + 2] + c]) / 3;
          return Math.hypot(m(1) - (180 - cy), m(2));
        });
        const [lo, hi] = range(mid);
        expect(lo).toBeGreaterThan(R);
        expect(hi).toBeLessThan(R + 4);
      }
    }
  });

  it('pultrusion: the pads grip the profile without cutting into it', () => {
    for (const p of linspace(0, 1, 11)) {
      const { y, t } = pultrusionFrame(p);
      const d = pts(scene('pultrusion', p), 'pads').map((q) => Math.abs(q.y - (180 - y)));
      expect(Math.min(...d), `@${p}`).toBeGreaterThanOrEqual(t - 1e-3);
      expect(Math.min(...d), `@${p}`).toBeLessThan(t + 0.5);
    }
  });
});
