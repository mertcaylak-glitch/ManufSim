import { describe, expect, it } from 'vitest';
import { polygonArea, revolvedVolume } from './geometry2d';
import {
  cylinderSolid,
  extrudePolygon,
  isMeshValid,
  meshVolume,
  boxSolid,
  creaseEdges,
  loftX,
  mergeMeshes,
  revolveProfile,
  sameMesh,
  translateMesh,
  tubeSolid,
  wireAlong,
  type ProfilePt,
} from './solid3d';

/** Exact ratio between an inscribed N-sided regular prism/frustum and a smooth circle over sweep Δθ. */
const ngonFactor = (sweepRad: number, segs: number) => {
  const d = sweepRad / segs;
  return Math.sin(d) / d;
};

describe('solid3d closed-mesh builders & volume invariants', () => {
  it('computes exact watertight cylinder volume for 360° and 270° (3/4 cutaway) on X and Y axes', () => {
    const r = 30;
    const L = 120;
    const exactFull = Math.PI * r * r * L;

    for (const axis of ['x', 'y', 'z'] as const) {
      const full = cylinderSolid({ x0: 0, x1: L, r, axis, cutaway: false, segments: 96 });
      expect(isMeshValid(full)).toBe(true);
      expect(meshVolume(full) / exactFull).toBeCloseTo(ngonFactor(Math.PI * 2, 96), 5);

      const cut = cylinderSolid({ x0: 0, x1: L, r, axis, cutaway: true, segments: 72 });
      expect(isMeshValid(cut)).toBe(true);
      expect(meshVolume(cut) / (0.75 * exactFull)).toBeCloseTo(ngonFactor(Math.PI * 1.5, 72), 5);
    }
  });

  it('matches Pappus revolved volume for non-convex conical / stepped extrusion profiles & hollow tubes', () => {
    const profile: ProfilePt[] = [
      { x: 0, r: 0, strain: 0 },
      { x: 150, r: 0, strain: 1.8 },
      { x: 150, r: 10, strain: 1.8 },
      { x: 100, r: 10, strain: 1.8 },
      { x: 80, r: 30, strain: 0 },
      { x: 0, r: 30, strain: 0 },
    ];
    const expected = revolvedVolume(
      profile.map((p) => ({ x: p.r, y: p.x })),
      0,
    );

    const full = revolveProfile(profile, { cutaway: false, segments: 96, strainMax: 2.0 });
    expect(isMeshValid(full)).toBe(true);
    expect(full.colors).toBeDefined();
    // Unstrained billet vertices are blue-dominant (B > R); strained product vertices are warm/red-dominant (R > B)
    expect([...full.colors!].some((_, i) => i % 3 === 0 && full.colors![i + 2] > full.colors![i])).toBe(true);
    expect([...full.colors!].some((_, i) => i % 3 === 0 && full.colors![i] > full.colors![i + 2])).toBe(true);
    expect(meshVolume(full) / expected).toBeCloseTo(ngonFactor(Math.PI * 2, 96), 5);

    const cut = revolveProfile(profile, { cutaway: true, segments: 72, strainMax: 2.0 });
    expect(isMeshValid(cut)).toBe(true);
    expect(meshVolume(cut) / (0.75 * expected)).toBeCloseTo(ngonFactor(Math.PI * 1.5, 72), 5);

    const tubeExpected = Math.PI * (25 * 25 - 12 * 12) * 80;
    const tubeCut = tubeSolid({ x0: -40, x1: 40, rInner: 12, rOuter: 25, cutaway: true, segments: 72 });
    expect(isMeshValid(tubeCut)).toBe(true);
    expect(meshVolume(tubeCut) / (0.75 * tubeExpected)).toBeCloseTo(ngonFactor(Math.PI * 1.5, 72), 5);
  });

  it('extrudes non-convex polygons into watertight prisms of area × depth', () => {
    const lShape = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 20 },
      { x: 20, y: 20 },
      { x: 20, y: 50 },
      { x: 0, y: 50 },
    ];
    const depth = 35;
    const mesh = extrudePolygon(lShape, {
      z0: -depth / 2,
      z1: depth / 2,
      strainAt: (x) => x / 60,
      strainMax: 1,
    });
    expect(isMeshValid(mesh)).toBe(true);
    expect(meshVolume(mesh)).toBeCloseTo(polygonArea(lShape) * depth, 4);
  });
});

describe('edges, wires and unchanged parts', () => {
  const length = (e: Float32Array) => { let s = 0; for (let i = 0; i < e.length; i += 6) s += Math.hypot(e[i + 3] - e[i], e[i + 4] - e[i + 1], e[i + 5] - e[i + 2]); return s; };

  it('a box has its twelve edges and no diagonals, a cylinder the two rims', () => {
    const box = boxSolid({ x0: 0, x1: 20, y0: 0, y1: 10, z0: 0, z1: 5 });
    expect(creaseEdges(box).length / 6).toBe(12);
    expect(length(creaseEdges(box))).toBeCloseTo(4 * 35, 4);
    const cyl = cylinderSolid({ x0: 0, x1: 50, r: 10, segments: 60 });
    expect(creaseEdges(cyl).length / 6).toBe(120);
    expect(length(creaseEdges(cyl))).toBeCloseTo(2 * 60 * 2 * 10 * Math.sin(Math.PI / 60), 2);
    // a 3/4 section adds the outline of its two faces
    expect(length(creaseEdges(cylinderSolid({ x0: 0, x1: 50, r: 10, segments: 60, cutaway: true })))).toBeGreaterThan(1.5 * Math.PI * 20 * 0.99 + 2 * 50);
  });

  it('a wire along a straight path is a closed prism', () => {
    const w = wireAlong([{ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 }, { x: 6, y: 8, z: 0 }], 0.5, 24);
    expect(isMeshValid(w)).toBe(true);
    expect(meshVolume(w)).toBeCloseTo(0.5 * 24 * 0.25 * Math.sin((2 * Math.PI) / 24) * 10, 4);
  });

  it('recognises unchanged meshes', () => {
    const a = tubeSolid({ x0: 0, x1: 10, rInner: 2, rOuter: 5 });
    expect(sameMesh(a, tubeSolid({ x0: 0, x1: 10, rInner: 2, rOuter: 5 }))).toBe(true);
    expect(sameMesh(a, translateMesh(a, 0.01, 0, 0))).toBe(false);
    expect(sameMesh(a, mergeMeshes([a, a]))).toBe(false);
  });
});

describe('loftX', () => {
  const sq = (a: number) => [{ y: -a, z: -a }, { y: a, z: -a }, { y: a, z: a }, { y: -a, z: a }];
  it('a straight loft is a prism and a tapered one a frustum, closed and turned outwards', () => {
    const prism = loftX([{ x: 0, pts: sq(1) }, { x: 5, pts: sq(1) }]);
    expect(isMeshValid(prism)).toBe(true);
    expect(meshVolume(prism)).toBeCloseTo(20, 5);
    expect(meshVolume(loftX([{ x: 0, pts: sq(2) }, { x: 3, pts: sq(1) }]))).toBeCloseTo((3 / 3) * (16 + 4 + 8), 4);
    // the order of the corners does not matter
    expect(meshVolume(loftX([{ x: 0, pts: sq(1).reverse() }, { x: 5, pts: sq(1).reverse() }]))).toBeCloseTo(20, 5);
  });
  it('normals point away from the axis', () => {
    const m = loftX([{ x: 0, pts: sq(1) }, { x: 5, pts: sq(1) }]);
    for (let i = 0; i < m.positions.length; i += 3) {
      const side = Math.abs(m.normals[i]) < 0.5;
      if (side) expect(m.positions[i + 1] * m.normals[i + 1] + m.positions[i + 2] * m.normals[i + 2]).toBeGreaterThan(0);
    }
  });
});
