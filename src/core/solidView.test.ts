import { describe, expect, it } from 'vitest';
import { boxSolid, cylinderSolid, isMeshValid, meshVolume, revolveProfile, twistExtrude, type SolidScene, type Vec3 } from './solid3d';
import { TAG_H, arrowTag, covered, extentPoints, fitCamera, layoutTags, occupancy, type Occupancy, type Tag } from './solidView';

const FOV = (34 * Math.PI) / 180;
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = (a: Vec3) => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };

/** Largest |x| and |y| of the projected points in normalised device coordinates (1 = edge of the canvas). */
function ndc(points: readonly Vec3[], cam: { position: Vec3; target: Vec3 }, aspect: number) {
  const f = unit(sub(cam.target, cam.position));
  const r = unit(cross(f, { x: 0, y: 1, z: 0 }));
  const u = cross(r, f);
  let mx = 0;
  let my = 0;
  for (const p of points) {
    const q = sub(p, cam.position);
    const depth = dot(q, f);
    expect(depth).toBeGreaterThan(0);
    mx = Math.max(mx, Math.abs(dot(q, r)) / (depth * Math.tan(FOV / 2) * aspect));
    my = Math.max(my, Math.abs(dot(q, u)) / (depth * Math.tan(FOV / 2)));
  }
  return { mx, my };
}

const sceneOf = (...parts: SolidScene['parts']): SolidScene => ({ parts, hud: [], view: 't' });
const corners = (x: number, y: number, z: number): Vec3[] => [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => ({ x: (a * x) / 2, y: (b * y) / 2, z: (c * z) / 2 }))));

describe('camera fit', () => {
  const dirs: Vec3[] = [{ x: 0.66, y: 0.5, z: 0.74 }, { x: 0, y: 0.08, z: 1 }, { x: 1, y: 0.12, z: 0.08 }];
  for (const [name, pts] of [['long horizontal bar', corners(900, 60, 60)], ['tall vertical can', corners(60, 800, 60)], ['flat plate', corners(400, 3, 300)], ['cube', corners(50, 50, 50)]] as const) {
    it(`${name}: everything is inside the canvas and the larger direction uses it`, () => {
      for (const dir of dirs) for (const aspect of [760 / 370, 1, 0.6]) {
        const cam = fitCamera(pts, dir, FOV, aspect, 1.1);
        const { mx, my } = ndc(pts, cam, aspect);
        expect(Math.max(mx, my)).toBeLessThanOrEqual(1 / 1.1 + 1e-6);
        expect(Math.max(mx, my)).toBeGreaterThan(0.8);
      }
    });
  }

  it('extent points cover parts cut at the clip box and the arrows', () => {
    const s = sceneOf({ id: 'bar', role: 'work', mesh: cylinderSolid({ x0: 0, x1: 5000, r: 20 }) });
    s.clipBox = { min: { x: -10, y: -30, z: -30 }, max: { x: 200, y: 30, z: 30 } };
    s.vectors = [{ from: { x: 0, y: 80, z: 0 }, to: { x: 0, y: 25, z: 0 }, kind: 'force' }];
    const p = extentPoints([s]);
    expect(Math.max(...p.map((q) => q.x))).toBeCloseTo(200, 6);
    expect(Math.max(...p.map((q) => q.y))).toBeCloseTo(80, 6);
    expect(Math.min(...p.map((q) => q.z))).toBeLessThan(-19);
  });
});

describe('label layout', () => {
  const tag = (key: string, x: number, y: number, tone = 'part', text = 'Punch Ø54 mm'): Tag => ({ key, x, y, tone, text });
  const overlap = (a: { px: number; py: number; w: number }, b: { px: number; py: number; w: number }) => Math.abs(a.px - b.px) < (a.w + b.w) / 2 && Math.abs(a.py - b.py) < TAG_H;

  it('separates labels on the same point, keeps them in the canvas and gives vectors the first choice', () => {
    const t = layoutTags([tag('a', 300, 100), tag('b', 304, 102), tag('c', 298, 99), tag('f', 301, 101, 'force', 'F = 755.6 kN'), tag('edge', 758, 2)], 760, 370);
    expect(t).toHaveLength(5);
    for (let i = 0; i < t.length; i++) for (let j = 0; j < i; j++) expect(overlap(t[i], t[j]), `${t[i].key}/${t[j].key}`).toBe(false);
    for (const q of t) {
      expect(q.px - q.w / 2).toBeGreaterThanOrEqual(0);
      expect(q.px + q.w / 2).toBeLessThanOrEqual(760);
      expect(q.py - TAG_H / 2).toBeGreaterThanOrEqual(0);
    }
    expect(t.find((q) => q.key === 'f')?.px).toBe(301);
  });

  /** Orthographic picture of a scene: x, y in mm are px from the centre of the canvas. */
  const flat = (parts: SolidScene['parts'], W = 760, H = 370): Occupancy => occupancy(sceneOf(...parts), [2 / W, 0, 0, 0, 0, 2 / H, 0, 0, 0, 0, -0.001, 0, 0, 0, 0, 1], W, H);

  it('knows which cells of the canvas show the part', () => {
    const o = flat([{ id: 'b', role: 'work', mesh: boxSolid({ x0: -200, x1: 200, y0: -40, y1: 40, z0: 0, z1: 10 }) }]);
    expect(covered(o, 200, 160, 560, 210)).toBe(1);
    expect(covered(o, 190, 20, 560, 130)).toBe(0);
    expect(covered(o, 600, 150, 700, 220)).toBe(0);
  });

  it('moves labels off the part and joins them to their point with a leader line', () => {
    const o = flat([{ id: 'b', role: 'work', mesh: boxSolid({ x0: -300, x1: 300, y0: -60, y1: 60, z0: 0, z1: 10 }) }]);
    const t = layoutTags([tag('a', 200, 185), tag('b', 380, 185), tag('c', 560, 190), tag('d', 385, 175)], 760, 370, { occupied: o });
    expect(t).toHaveLength(4);
    for (const q of t) {
      expect(covered(o, q.px - q.w / 2, q.py - TAG_H / 2, q.px + q.w / 2, q.py + TAG_H / 2), q.key).toBe(0);
      expect(q.led).toBe(true);
    }
  });

  it('a label keeps its place while the part changes a little, and leaves it when the part gets there', () => {
    const part = (h: number) => flat([{ id: 'b', role: 'work', mesh: boxSolid({ x0: -300, x1: 300, y0: -60, y1: h, z0: 0, z1: 10 }) }]);
    const [first] = layoutTags([tag('a', 380, 180)], 760, 370, { occupied: part(60) });
    const previous = new Map([[first.key, first]]);
    const [same] = layoutTags([tag('a', 388, 178)], 760, 370, { occupied: part(58), previous });
    expect([same.px, same.py]).toEqual([first.px, first.py]);
    const o = flat([{ id: 'b', role: 'work', mesh: boxSolid({ x0: -300, x1: 300, y0: -60, y1: 110, z0: 0, z1: 10 }) }, { id: 'c', role: 'work', mesh: boxSolid({ x0: -300, x1: 300, y0: -110, y1: -60, z0: 0, z1: 10 }) }]);
    const [moved] = layoutTags([tag('a', 380, 180)], 760, 370, { occupied: o, previous });
    expect(covered(o, moved.px - moved.w / 2, moved.py - 9, moved.px + moved.w / 2, moved.py + 9)).toBe(0);
  });
});

describe('arrow labels', () => {
  it('stand above a horizontal arrow and behind the tail of a vertical one', () => {
    const [h] = layoutTags([arrowTag('v', 'v = 1 m/s', 'velocity', { x: 200, y: 200 }, { x: 260, y: 204 })], 760, 370);
    expect(h.py + TAG_H / 2).toBeLessThan(200);
    expect(h.led).toBe(false);
    const [f] = layoutTags([arrowTag('f', 'F = 20 kN', 'force', { x: 300, y: 100 }, { x: 302, y: 160 })], 760, 370);
    expect(f.py + TAG_H / 2).toBeLessThan(100);
  });
});

describe('strain colours on a section face', () => {
  it('a long bar whose strain grows along x has no triangle that spans a large part of it', () => {
    const n = 40;
    const top = Array.from({ length: n + 1 }, (_, i) => ({ x: i * 5, r: 10, strain: i / n }));
    const axis = Array.from({ length: n + 1 }, (_, i) => ({ x: (n - i) * 5, r: 0, strain: 1 - i / n }));
    const m = revolveProfile([...top, ...axis], { cutaway: true, segments: 12, strainMax: 1 });
    expect(meshVolume(m)).toBeGreaterThan(0);
    for (let i = 0; i < m.indices.length; i += 3) {
      const xs = [0, 1, 2].map((k) => m.positions[m.indices[i + k] * 3]);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(10.001);
    }
    const plain = revolveProfile([...top, ...axis], { cutaway: true, segments: 12 });
    expect(meshVolume(m)).toBeCloseTo(meshVolume(plain), 2);
  });
});

describe('twisted sweep', () => {
  const square = [{ x: -5, y: -5 }, { x: 5, y: -5 }, { x: 5, y: 5 }, { x: -5, y: 5 }];
  it('keeps the section area: volume = A·L for any twist, on every axis', () => {
    // the twisted faces are split into flat triangles: the small volume error must vanish with the slice width
    for (const axis of ['x', 'y', 'z'] as const) for (const twist of [0, Math.PI, -5]) {
      const err = [200, 400, 800].map((slices) => {
        const m = twistExtrude(square, { x0: 10, x1: 70, axis, twist, slices });
        expect(isMeshValid(m)).toBe(true);
        return Math.abs(meshVolume(m) / (100 * 60) - 1);
      });
      expect(err[2]).toBeLessThan(0.0025);
      if (twist !== 0) for (const i of [1, 2]) expect(err[i - 1] / err[i]).toBeCloseTo(2, 1);
    }
  });
  it('tapers to a point: a pyramid holds one third of the prism', () => {
    const m = twistExtrude(square, { x0: 0, x1: 30, twist: 0, slices: 1, scaleAt: (u) => 1 - u });
    expect(meshVolume(m)).toBeCloseTo((100 * 30) / 3, 3);
  });
  it('has outward unit normals', () => {
    const m = twistExtrude(square, { x0: 0, x1: 40, twist: 2, slices: 80 });
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const j = m.indices[i + k] * 3; return { x: m.positions[j], y: m.positions[j + 1], z: m.positions[j + 2] }; });
      const j = m.indices[i] * 3;
      const n = { x: m.normals[j], y: m.normals[j + 1], z: m.normals[j + 2] };
      expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 5);
      const face = cross(sub(b, a), sub(c, a));
      if (Math.hypot(face.x, face.y, face.z) > 1e-6) expect(dot(unit(face), n)).toBeGreaterThan(0.8);
    }
  });
});

describe('smooth shading', () => {
  const normalsAt = (m: { positions: Float32Array; normals: Float32Array }, x: number, r: number) => {
    const out: number[][] = [];
    for (let i = 0; i < m.positions.length; i += 3) if (Math.abs(m.positions[i] - x) < 1e-4 && Math.abs(Math.hypot(m.positions[i + 1], m.positions[i + 2]) - r) < 1e-4 && Math.abs(m.positions[i + 2]) < 1e-4 && m.positions[i + 1] > 0) out.push([m.normals[i], m.normals[i + 1]]);
    return out;
  };
  it('a finely divided arc has one normal per point, a real corner keeps two', () => {
    const arc = Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * (Math.PI / 2); return { x: 20 * Math.sin(a), r: 20 * Math.cos(a) }; });
    const m = revolveProfile([{ x: 0, r: 0 }, ...arc]);
    const mid = normalsAt(m, arc[6].x, arc[6].r);
    expect(mid.length).toBeGreaterThan(1);
    for (const n of mid) expect(n[0]).toBeCloseTo(Math.SQRT1_2, 3);
    const box = cylinderSolid({ x0: 0, x1: 10, r: 5 });
    const rim = normalsAt(box, 10, 5).map((n) => Math.round(n[0]));
    expect(new Set(rim)).toEqual(new Set([0, 1]));
    expect(meshVolume(boxSolid({ x0: 0, x1: 2, y0: 0, y1: 3, z0: 0, z1: 4 }))).toBeCloseTo(24, 6);
  });
});
