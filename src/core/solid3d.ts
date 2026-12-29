/**
 * Pure declarative 3D solid scene & closed triangle-mesh builders (no React, no WebGL).
 *
 * Mirrors `src/core/shapes.ts` for 3D views: process modules build a `SolidScene` from their
 * solved dimensions (in mm) and `scene.ts` kinematics. Vitest verifies closed-mesh volume
 * conservation (`meshVolume`) and finite coordinates directly in Node; `SolidView.tsx`
 * lazily loads Three.js to render the scene on demand.
 */
import type { Pt } from './geometry2d';
import { signedArea } from './geometry2d';
import { strainColor } from './colormap';
import type { Material } from '../materials/materials';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ProfilePt {
  /** Axial coordinate (mm): along +X when `axis === 'x'`, along +Y when `axis === 'y'`. */
  x: number;
  /** Radial distance from the axis of revolution (mm, >= 0). */
  r: number;
  /** Optional local true strain ε for contour colouring. */
  strain?: number;
  /** Displacement (axial, radial) per unit of `RevolveOpts.ripple`. */
  shift?: { x: number; r: number };
}

export type SolidRole =
  | 'work'
  /** Freshly machined surface, chip and cutting insert. */
  | 'fresh'
  | 'chip'
  | 'insert'
  | 'hot'
  | 'melt'
  | 'mush'
  | 'die'
  | 'die2'
  | 'tool'
  | 'mandrel'
  | 'ram'
  | 'sand'
  | 'ceramic'
  | 'rubber'
  | 'diamond'
  | 'fluid'
  | 'frame'
  | 'ghost'
  /** Bonded abrasive, loose abrasive grains. */
  | 'wheel'
  | 'grit'
  | 'copper'
  | 'brass'
  /** Polymer melt, clear plastic or liquid resin, cured resin, fibres, foam or wax. */
  | 'polymelt'
  | 'clear'
  | 'resin'
  | 'fiber'
  | 'foam'
  | 'glass'
  | 'powder'
  /** Things that shine by themselves. */
  | 'laser'
  | 'uv'
  | 'ebeam'
  | 'spark'
  | 'crack';

export interface TriangleMesh {
  positions: Float32Array;
  normals: Float32Array;
  colors?: Float32Array;
  indices: Uint32Array;
}

export interface SolidOptions {
  strain: boolean;
  cutaway: boolean;
}

/** One copy of a small body: its place, its size and, for long bodies, the direction of their local x axis. */
export interface Instance {
  at: Vec3;
  /** Size factor (default 1). */
  s?: number;
  /** Extra stretch along the local x axis (default 1). */
  l?: number;
  dir?: Vec3;
}

export interface SolidPart {
  id: string;
  role: SolidRole;
  mesh: TriangleMesh;
  /** Many equal small bodies (grains, sparks, drops): `mesh` is drawn once for every entry. */
  instances?: readonly Instance[];
  opacity?: number;
  /** Colour on the way to another role, 0..1 (melt that becomes solid). */
  tint?: [SolidRole, number];
  edges?: boolean;
  /** Marks work-material parts checked for 3D volume conservation. */
  conserving?: boolean;
}

export interface SolidVector {
  from: Vec3;
  to: Vec3;
  kind: 'force' | 'velocity';
  label?: string;
}

export interface SolidLabel {
  at: Vec3;
  text: string;
  tone?: 'part' | 'dim' | 'muted';
}

export interface SolidScene {
  parts: SolidPart[];
  vectors?: SolidVector[];
  labels?: SolidLabel[];
  hud: [string, string][];
  stages?: [string, number][];
  view: string;
  scale?: string;
  strainMax?: number;
  strainNote?: string;
  /** Camera focus & visual render clip box (mm); underlying meshes stay unclipped for exact volume checks. */
  clipBox?: { min: Vec3; max: Vec3 };
  /** Nothing is cut open in this scene: the cutaway button is not offered. */
  uncut?: boolean;
  /** First view of this scene, from the part towards the camera (default: isometric). */
  viewDir?: Vec3;
  /** Material of the part when the process fixes it (resin, powder, paper) instead of the chosen one. */
  stock?: Material;
}

function srgbToLinear(u: number): number {
  return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
}

function parseRgbCss(css: string): [number, number, number] {
  const m = css.match(/rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)/);
  if (m) {
    return [
      srgbToLinear(Number(m[1]) / 255),
      srgbToLinear(Number(m[2]) / 255),
      srgbToLinear(Number(m[3]) / 255),
    ];
  }
  if (css.startsWith('#') && css.length === 7) {
    return [
      srgbToLinear(parseInt(css.slice(1, 3), 16) / 255),
      srgbToLinear(parseInt(css.slice(3, 5), 16) / 255),
      srgbToLinear(parseInt(css.slice(5, 7), 16) / 255),
    ];
  }
  return [0.5, 0.6, 0.75];
}

function cleanPolygon2D<T extends { x: number; y: number }>(pts: readonly T[]): T[] {
  const out: T[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-7) out.push(p);
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 1e-7) out.pop();
  }
  return out;
}

function cross2D(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function pointInTri2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): boolean {
  const c1 = cross2D(ax, ay, bx, by, px, py);
  const c2 = cross2D(bx, by, cx, cy, px, py);
  const c3 = cross2D(cx, cy, ax, ay, px, py);
  return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9;
}

/**
 * Ear-clipping triangulation of a simple CCW 2D polygon.
 * Returns index triples `[i0, i1, i2]` into `ccwPts` in CCW winding.
 */
export function triangulateCCW(ccwPts: readonly Pt[]): [number, number, number][] {
  const n = ccwPts.length;
  if (n < 3) return [];
  const avail = Array.from({ length: n }, (_, i) => i);
  const tris: [number, number, number][] = [];
  let guard = n * n + 8;

  while (avail.length > 3 && guard-- > 0) {
    let clipped = false;
    const m = avail.length;
    for (let i = 0; i < m; i++) {
      const iPrev = avail[(i - 1 + m) % m];
      const iCurr = avail[i];
      const iNext = avail[(i + 1) % m];
      const a = ccwPts[iPrev];
      const b = ccwPts[iCurr];
      const c = ccwPts[iNext];
      if (cross2D(a.x, a.y, b.x, b.y, c.x, c.y) <= 1e-9) continue;
      let hasInside = false;
      for (let j = 0; j < m; j++) {
        const idx = avail[j];
        if (idx === iPrev || idx === iCurr || idx === iNext) continue;
        const p = ccwPts[idx];
        if (
          (Math.hypot(p.x - a.x, p.y - a.y) > 1e-8 &&
            Math.hypot(p.x - b.x, p.y - b.y) > 1e-8 &&
            Math.hypot(p.x - c.x, p.y - c.y) > 1e-8) &&
          pointInTri2D(p.x, p.y, a.x, a.y, b.x, b.y, c.x, c.y)
        ) {
          hasInside = true;
          break;
        }
      }
      if (!hasInside) {
        tris.push([iPrev, iCurr, iNext]);
        avail.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) {
      // Degenerate / collinear vertex fallback: drop most-collinear vertex
      let best = 0;
      let bestAbs = Infinity;
      for (let i = 0; i < avail.length; i++) {
        const a = ccwPts[avail[(i - 1 + avail.length) % avail.length]];
        const b = ccwPts[avail[i]];
        const c = ccwPts[avail[(i + 1) % avail.length]];
        const cr = Math.abs(cross2D(a.x, a.y, b.x, b.y, c.x, c.y));
        if (cr < bestAbs) {
          bestAbs = cr;
          best = i;
        }
      }
      const m2 = avail.length;
      tris.push([avail[(best - 1 + m2) % m2], avail[best], avail[(best + 1) % m2]]);
      avail.splice(best, 1);
    }
  }
  if (avail.length === 3) {
    tris.push([avail[0], avail[1], avail[2]]);
  }
  return tris;
}

/**
 * Flips the inner edges of a triangulated polygon until it is Delaunay: no slivers, so a colour that varies along the
 * part is interpolated between neighbouring points and not across its whole length.
 */
export function delaunayFlip(pts: readonly Pt[], tris: readonly [number, number, number][]): [number, number, number][] {
  const n = pts.length;
  const out = tris.map((t): [number, number, number] => [...t]);
  const onRim = (a: number, b: number) => Math.abs(a - b) === 1 || Math.abs(a - b) === n - 1;
  const area = (a: number, b: number, c: number) => cross2D(pts[a].x, pts[a].y, pts[b].x, pts[b].y, pts[c].x, pts[c].y);
  /** d lies inside the circle through the CCW triangle a, b, c. */
  const inCircle = (a: number, b: number, c: number, d: number) => {
    const [ax, ay] = [pts[a].x - pts[d].x, pts[a].y - pts[d].y];
    const [bx, by] = [pts[b].x - pts[d].x, pts[b].y - pts[d].y];
    const [cx, cy] = [pts[c].x - pts[d].x, pts[c].y - pts[d].y];
    return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
  };
  const size = Math.max(1e-12, ...pts.map((p) => Math.abs(p.x - pts[0].x) + Math.abs(p.y - pts[0].y)));
  const eps = 1e-12 * size * size;
  for (let pass = 0; pass < 40; pass++) {
    const owner = new Map<number, [number, number]>(); // directed edge a→b: triangle and the corner opposite to it
    out.forEach((t, i) => { for (let j = 0; j < 3; j++) owner.set(t[j] * n + t[(j + 1) % 3], [i, t[(j + 2) % 3]]); });
    let flips = 0;
    const touched = new Set<number>();
    for (const [key, [i, c]] of owner) {
      const a = Math.floor(key / n);
      const b = key % n;
      if (a > b || onRim(a, b) || touched.has(i)) continue;
      const other = owner.get(b * n + a);
      if (!other || touched.has(other[0])) continue;
      const [j, d] = other;
      // quad a, d, b, c: the edge a–b may become d–c only if both new triangles keep their orientation
      if (area(a, d, c) <= eps || area(d, b, c) <= eps) continue;
      if (area(a, b, c) > eps && area(b, a, d) > eps && inCircle(a, b, c, d) <= 1e-9 * size ** 4) continue;
      out[i] = [a, d, c];
      out[j] = [d, b, c];
      touched.add(i).add(j);
      flips++;
    }
    if (flips === 0) break;
  }
  return out;
}

/** Neighbouring faces that meet at less than this angle are shaded as one curved surface. */
const SMOOTH_COS = Math.cos((32 * Math.PI) / 180);

/**
 * Unit normals at the two ends of every polygon edge: averaged with the neighbouring edge where the outline is a fine
 * polyline of a curve, the plain edge normal at real corners. `undefined` edges (on the axis) never take part.
 */
function edgeNormals(edges: readonly ([number, number] | undefined)[]): { a: [number, number]; b: [number, number] }[] {
  const n = edges.length;
  const mix = (e: [number, number], f: [number, number] | undefined): [number, number] => {
    if (!f || e[0] * f[0] + e[1] * f[1] < SMOOTH_COS) return e;
    const x = e[0] + f[0];
    const y = e[1] + f[1];
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  return edges.map((e, i) => {
    if (!e) return { a: [0, 0], b: [0, 0] };
    return { a: mix(e, edges[(i - 1 + n) % n]), b: mix(e, edges[(i + 1) % n]) };
  });
}

export interface RevolveOpts {
  /** Axis of revolution: `'x'`, `'y'` or `'z'`. Default `'x'`. */
  axis?: 'x' | 'y' | 'z';
  /** When true, sweeps 270° (3/4 cutaway) and caps both section planes so the mesh stays watertight. */
  cutaway?: boolean;
  /** Only the half behind the plane z = 0 (z ≤ 0), closed by that plane; for `axis` 'x' or 'y'. */
  half?: boolean;
  /** Circumferential subdivisions (default: 48 full, 36 cutaway). */
  segments?: number;
  /** Full-scale strain for per-vertex `strainColor(pt.strain, strainMax)`. */
  strainMax?: number;
  /** Departure from the round shape: every point moves by its `shift` × ripple(θ), e.g. the ears of a drawn cup. */
  ripple?: (theta: number) => number;
}

/**
 * Revolves a closed 2D meridian half-section `(x, r >= 0)` into a watertight 3D triangle mesh.
 * - Sharp profile corners keep crisp CAD crease normals while circumferential normals are smooth.
 * - In `cutaway` mode, the front-upper quadrant (`+Y, +Z` for `axis:'x'`; `+X, +Z` for `axis:'y'`)
 *   is opened and both planar section faces are triangulated and capped.
 */
export function revolveProfile(rawProfile: readonly ProfilePt[], opts: RevolveOpts = {}): TriangleMesh {
  const axis = opts.axis ?? 'x';
  const half = opts.half ?? false;
  const cutaway = opts.cutaway ?? false;
  const capped = half || cutaway;
  const segs = Math.max(8, opts.segments ?? (cutaway ? 36 : 48));
  const useStrain = opts.strainMax !== undefined && opts.strainMax > 0;
  const eMax = opts.strainMax ?? 1;

  const cleaned = cleanPolygon2D(
    rawProfile.map((p) => ({ x: p.x, y: Math.max(0, p.r), strain: p.strain ?? 0, shift: p.shift })),
  );
  const ripple = opts.ripple;
  if (cleaned.length < 3) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      indices: new Uint32Array(0),
    };
  }
  if (signedArea(cleaned) < 0) cleaned.reverse();

  // Exact trig endpoints prevent seam micro-gaps between revolved shell and cutaway end-caps
  const thetas: { cos: number; sin: number; w?: number }[] = [];
  for (let j = 0; j <= segs; j++) {
    if (half) {
      // z = r·sin θ for the x-axis, z = r·cos θ for the y-axis
      const x = axis === 'x';
      if (j === 0) thetas.push(x ? { cos: -1, sin: 0 } : { cos: 0, sin: 1 });
      else if (j === segs) thetas.push(x ? { cos: 1, sin: 0 } : { cos: 0, sin: -1 });
      else {
        const th = (x ? Math.PI : Math.PI / 2) + (Math.PI * j) / segs;
        thetas.push({ cos: Math.cos(th), sin: Math.sin(th) });
      }
    } else if (cutaway) {
      if (j === 0) thetas.push({ cos: 0, sin: 1 }); // θ = π/2
      else if (j === segs) thetas.push({ cos: 1, sin: 0 }); // θ = 2π
      else {
        const th = Math.PI * 0.5 + (Math.PI * 1.5 * j) / segs;
        thetas.push({ cos: Math.cos(th), sin: Math.sin(th) });
      }
    } else {
      if (j === 0 || j === segs) thetas.push({ cos: 1, sin: 0 });
      else {
        const th = (Math.PI * 2 * j) / segs;
        thetas.push({ cos: Math.cos(th), sin: Math.sin(th) });
      }
    }
  }

  if (ripple) for (const t of thetas) t.w = ripple(Math.atan2(t.sin, t.cos));
  type Corner = (typeof cleaned)[number];
  const axial = (p: Corner, w = 0) => p.x + (p.shift ? p.shift.x * w : 0);
  const radial = (p: Corner, w = 0) => (p.shift ? Math.max(0, p.y + p.shift.r * w) : p.y);

  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  // Cyclic proper rotations (det = +1) map X-axis revolution `(px, py, pz)` to Y-axis `(pz, px, py)` or Z-axis `(py, pz, px)`
  const pushVertex = (
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    strainVal: number,
  ): number => {
    const vIdx = pos.length / 3;
    if (axis === 'x') {
      pos.push(px, py, pz);
      nrm.push(nx, ny, nz);
    } else if (axis === 'y') {
      pos.push(pz, px, py);
      nrm.push(nz, nx, ny);
    } else {
      pos.push(py, pz, px);
      nrm.push(ny, nz, nx);
    }
    if (useStrain) {
      const [r, g, b] = parseRgbCss(strainColor(strainVal, eMax));
      col.push(r, g, b);
    }
    return vIdx;
  };

  const m = cleaned.length;
  // Outward 2D normal of a CCW polygon edge in (x, r) is (dr, -dx) / len; an on-axis edge sweeps zero area
  const normals = edgeNormals(
    cleaned.map((p0, k): [number, number] | undefined => {
      const p1 = cleaned[(k + 1) % m];
      if (p0.y <= 1e-8 && p1.y <= 1e-8) return undefined;
      const len = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
      return [(p1.y - p0.y) / len, -(p1.x - p0.x) / len];
    }),
  );
  for (let k = 0; k < m; k++) {
    const p0 = cleaned[k];
    const p1 = cleaned[(k + 1) % m];
    if (p0.y <= 1e-8 && p1.y <= 1e-8) continue;
    const { a: n0, b: n1 } = normals[k];

    const base = pos.length / 3;
    for (let j = 0; j <= segs; j++) {
      const { cos, sin, w } = thetas[j];
      const r0 = radial(p0, w);
      const r1 = radial(p1, w);
      pushVertex(axial(p0, w), r0 * cos, r0 * sin, n0[0], n0[1] * cos, n0[1] * sin, p0.strain);
      pushVertex(axial(p1, w), r1 * cos, r1 * sin, n1[0], n1[1] * cos, n1[1] * sin, p1.strain);
    }
    for (let j = 0; j < segs; j++) {
      const a = base + j * 2;
      const b = a + 1;
      const c = a + 3;
      const d = a + 2;
      if (p0.y > 1e-8) idx.push(a, b, c);
      else idx.push(a, b, c); // apex fan
      if (p1.y > 1e-8 && p0.y > 1e-8) idx.push(a, c, d);
      else if (p0.y > 1e-8) {
        // p1 is on axis: single triangle (a, c, d) where b and c coincide on axis, use (a, b, d)
        idx.pop();
        idx.pop();
        idx.pop();
        idx.push(a, b, d);
      }
    }
  }

  // Cap the two planar section faces so the cutaway is a watertight closed solid
  if (capped) {
    const tris = useStrain ? delaunayFlip(cleaned, triangulateCCW(cleaned)) : triangulateCCW(cleaned);
    // the face at the start looks against the sweep (normal (sin θ, −cos θ)), the one at the end along it
    for (const [j, d] of [[0, -1], [segs, 1]] as const) {
      const { cos, sin, w } = thetas[j];
      const base = pos.length / 3;
      for (const p of cleaned) pushVertex(axial(p, w), radial(p, w) * cos, radial(p, w) * sin, 0, -d * sin, d * cos, p.strain);
      for (const [i0, i1, i2] of tris) idx.push(base + i0, base + (d > 0 ? i1 : i2), base + (d > 0 ? i2 : i1));
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    colors: useStrain ? new Float32Array(col) : undefined,
    indices: new Uint32Array(idx),
  };
}

export interface ExtrudeOpts {
  /** Extrusion span along Z: `[z0, z1]` (mm). */
  z0: number;
  z1: number;
  strainAt?: (x: number, y: number, z: number) => number;
  strainMax?: number;
}

/** Extrudes a simple 2D polygon `(x, y)` between `z0` and `z1` into a closed triangle mesh. */
export function extrudePolygon(rawPts: readonly Pt[], opts: ExtrudeOpts): TriangleMesh {
  const zMin = Math.min(opts.z0, opts.z1);
  const zMax = Math.max(opts.z0, opts.z1);
  const useStrain = opts.strainMax !== undefined && opts.strainMax > 0 && Boolean(opts.strainAt);
  const eMax = opts.strainMax ?? 1;

  const pts = cleanPolygon2D(rawPts);
  if (pts.length < 3 || zMax - zMin <= 1e-8) {
    return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
  }
  if (signedArea(pts) < 0) pts.reverse();
  const tris = useStrain ? delaunayFlip(pts, triangulateCCW(pts)) : triangulateCCW(pts);

  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const addV = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    const i = pos.length / 3;
    pos.push(x, y, z);
    nrm.push(nx, ny, nz);
    if (useStrain && opts.strainAt) {
      const [r, g, b] = parseRgbCss(strainColor(opts.strainAt(x, y, z), eMax));
      col.push(r, g, b);
    }
    return i;
  };

  // Front cap (+Z)
  const frontBase = pos.length / 3;
  for (const p of pts) addV(p.x, p.y, zMax, 0, 0, 1);
  for (const [a, b, c] of tris) idx.push(frontBase + a, frontBase + b, frontBase + c);

  // Back cap (-Z)
  const backBase = pos.length / 3;
  for (const p of pts) addV(p.x, p.y, zMin, 0, 0, -1);
  for (const [a, b, c] of tris) idx.push(backBase + a, backBase + c, backBase + b);

  // Side walls
  const normals = edgeNormals(
    pts.map((p0, i): [number, number] => {
      const p1 = pts[(i + 1) % pts.length];
      const len = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
      return [(p1.y - p0.y) / len, -(p1.x - p0.x) / len];
    }),
  );
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    const { a: n0, b: n1 } = normals[i];
    const a = addV(p0.x, p0.y, zMin, n0[0], n0[1], 0);
    const b = addV(p1.x, p1.y, zMin, n1[0], n1[1], 0);
    const c = addV(p1.x, p1.y, zMax, n1[0], n1[1], 0);
    const d = addV(p0.x, p0.y, zMax, n0[0], n0[1], 0);
    idx.push(a, b, c, a, c, d);
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    colors: useStrain ? new Float32Array(col) : undefined,
    indices: new Uint32Array(idx),
  };
}

export interface TwistOpts {
  /** Extent along the axis (mm). */
  x0: number;
  x1: number;
  axis?: 'x' | 'y' | 'z';
  /** Rotation of the section over the whole length (rad); positive = right-handed helix. */
  twist: number;
  /** Rotation of the section at x0 (rad). */
  phase?: number;
  slices?: number;
  /** Size of the section along the length (u = 0…1), e.g. for a conical drill point. Default 1. */
  scaleAt?: (u: number) => number;
}

/**
 * Sweeps a closed section along the axis while it turns: drill flutes, helical cutters, screw threads (the section of a
 * threaded rod normal to its axis turns by one revolution per lead). Section coordinates are (y, z) for `axis: 'x'`.
 */
export function twistExtrude(rawPts: readonly Pt[], opts: TwistOpts): TriangleMesh {
  const axis = opts.axis ?? 'x';
  const pts = cleanPolygon2D(rawPts);
  const L = opts.x1 - opts.x0;
  if (pts.length < 3 || L <= 1e-8) return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
  if (signedArea(pts) < 0) pts.reverse();
  const slices = Math.max(1, Math.round(opts.slices ?? Math.max(2, (Math.abs(opts.twist) / (2 * Math.PI)) * 48)));
  const size = (u: number) => Math.max(0, opts.scaleAt ? opts.scaleAt(u) : 1);
  const at = (p: Pt, u: number) => {
    const th = (opts.phase ?? 0) + opts.twist * u;
    const k = size(u);
    const c = Math.cos(th) * k;
    const s = Math.sin(th) * k;
    return { x: opts.x0 + L * u, y: p.x * c - p.y * s, z: p.x * s + p.y * c };
  };
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    if (axis === 'x') { pos.push(x, y, z); nrm.push(nx, ny, nz); }
    else if (axis === 'y') { pos.push(z, x, y); nrm.push(nz, nx, ny); }
    else { pos.push(y, z, x); nrm.push(ny, nz, nx); }
    return pos.length / 3 - 1;
  };
  const edges = pts.map((p, i): [number, number] => {
    const q = pts[(i + 1) % pts.length];
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return [(q.y - p.y) / l, -(q.x - p.x) / l];
  });
  const normals = edgeNormals(edges);
  const h = 1e-4;
  /** Surface normal: the section normal n turned with the section and tilted against the rise of the surface along x. */
  const tilt = (p: Pt, n: [number, number], u: number): [number, number, number] => {
    const th = (opts.phase ?? 0) + opts.twist * u;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const ny = n[0] * c - n[1] * s;
    const nz = n[0] * s + n[1] * c;
    const a = at(p, Math.max(0, u - h));
    const b = at(p, Math.min(1, u + h));
    const nx = -((b.y - a.y) * ny + (b.z - a.z) * nz) / (b.x - a.x);
    const l = Math.hypot(nx, 1);
    return [nx / l, ny / l, nz / l];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const base = pos.length / 3;
    for (let j = 0; j <= slices; j++) {
      const u = j / slices;
      const P = at(p, u);
      const Q = at(q, u);
      push(P.x, P.y, P.z, ...tilt(p, normals[i].a, u));
      push(Q.x, Q.y, Q.z, ...tilt(q, normals[i].b, u));
    }
    for (let j = 0; j < slices; j++) {
      const a = base + 2 * j;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const tris = triangulateCCW(pts);
  for (const u of [0, 1]) {
    if (size(u) < 1e-9) continue;
    const base = pos.length / 3;
    for (const p of pts) {
      const P = at(p, u);
      push(P.x, P.y, P.z, u === 0 ? -1 : 1, 0, 0);
    }
    for (const [a, b, c] of tris) idx.push(base + a, base + (u === 0 ? c : b), base + (u === 0 ? b : c));
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
}

/** Section of a threaded rod normal to its axis: the V-groove takes up the angle that its width is of one pitch. */
export function threadSection(R: number, h: number, pitch: number): Pt[] {
  const half = Math.min(Math.PI * 0.999, ((h / Math.sqrt(3)) / pitch) * 2 * Math.PI); // 60° form
  const out: Pt[] = [];
  const add = (a: number, r: number) => out.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
  for (let i = 0; i <= 8; i++) add(-half + (half * i) / 8, R - h * (i / 8));
  for (let i = 1; i <= 8; i++) add((half * i) / 8, R - h * (1 - i / 8));
  const rest = 2 * Math.PI - 2 * half;
  const n = Math.max(2, Math.ceil(rest / 0.18));
  for (let i = 1; i < n; i++) add(half + (rest * i) / n, R);
  return out;
}

/**
 * Solid through cross-sections (y, z) at increasing x that all have the same number of corners, e.g. a bloom that becomes an
 * I-beam in the roll gap. Faces are flat between the corners; the ends are closed.
 */
export function loftX(sections: readonly { x: number; pts: readonly { y: number; z: number }[]; strain?: number }[], strainMax?: number): TriangleMesh {
  const n = sections[0]?.pts.length ?? 0;
  if (sections.length < 2 || n < 3) return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
  // counter-clockwise seen from +x, where (y, z) is a right-handed plane
  const last = sections[sections.length - 1].pts;
  const turn = signedArea(last.map((q) => ({ x: q.y, y: q.z }))) < 0;
  const rings = sections.map((s) => (turn ? [...s.pts].reverse() : s.pts));
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const add = (i: number, q: { y: number; z: number }, nx: number, ny: number, nz: number) => {
    pos.push(sections[i].x, q.y, q.z);
    nrm.push(nx, ny, nz);
    if (strainMax) col.push(...parseRgbCss(strainColor(sections[i].strain ?? 0, strainMax)));
    return pos.length / 3 - 1;
  };
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) {
    const [a, b, c, d] = [rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j]];
    const dx = sections[i + 1].x - sections[i].x;
    // normal of the quad from its diagonals
    const u = { x: dx, y: c.y - a.y, z: c.z - a.z };
    const v = { x: dx, y: d.y - b.y, z: d.z - b.z };
    let [nx, ny, nz] = [u.z * v.y - u.y * v.z, u.x * v.z - u.z * v.x, u.y * v.x - u.x * v.y];
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    [nx, ny, nz] = [-nx / l, -ny / l, -nz / l];
    const k = [add(i, a, nx, ny, nz), add(i, b, nx, ny, nz), add(i + 1, c, nx, ny, nz), add(i + 1, d, nx, ny, nz)];
    idx.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  for (const [i, out] of [[0, -1], [rings.length - 1, 1]] as const) {
    const base = pos.length / 3;
    for (const q of rings[i]) add(i, q, out, 0, 0);
    for (const [a, b, c] of triangulateCCW(rings[i].map((q) => ({ x: q.y, y: q.z })))) idx.push(base + a, base + (out > 0 ? b : c), base + (out > 0 ? c : b));
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), colors: strainMax ? new Float32Array(col) : undefined, indices: new Uint32Array(idx) };
}

/** Round wire of radius `r` along a polyline (chips, springs). Frames are carried along without twisting. */
export function wireAlong(path: readonly Vec3[], r: number, sides = 8): TriangleMesh {
  const pts = path.filter((p, i) => i === 0 || Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y, p.z - path[i - 1].z) > 1e-6);
  if (pts.length < 2 || r <= 0) return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
  const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const unit = (a: Vec3): Vec3 => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  };
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const tangent = (i: number) => unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
  let t = tangent(0);
  let n = unit(cross(t, Math.abs(t.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }));
  pts.forEach((p, i) => {
    t = tangent(i);
    const d = n.x * t.x + n.y * t.y + n.z * t.z;
    n = unit({ x: n.x - d * t.x, y: n.y - d * t.y, z: n.z - d * t.z });
    const b = cross(t, n);
    for (let j = 0; j < sides; j++) {
      const a = (2 * Math.PI * j) / sides;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const q = { x: n.x * c + b.x * s, y: n.y * c + b.y * s, z: n.z * c + b.z * s };
      pos.push(p.x + r * q.x, p.y + r * q.y, p.z + r * q.z);
      nrm.push(q.x, q.y, q.z);
    }
  });
  for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j;
    const b = i * sides + ((j + 1) % sides);
    idx.push(a, b, b + sides, a, b + sides, a + sides);
  }
  for (const [end, sg] of [[0, -1], [pts.length - 1, 1]] as const) {
    const base = pos.length / 3;
    const dir = tangent(end);
    for (let j = 0; j < sides; j++) {
      const k = (end * sides + j) * 3;
      pos.push(pos[k], pos[k + 1], pos[k + 2]);
      nrm.push(dir.x * sg, dir.y * sg, dir.z * sg);
    }
    for (let j = 1; j + 1 < sides; j++) idx.push(base, base + (sg > 0 ? j : j + 1), base + (sg > 0 ? j + 1 : j));
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
}

/** Convenience builder for a solid cylinder along `axis` (`'x'`, `'y'` or `'z'`). */
export function cylinderSolid(opts: {
  x0: number;
  x1: number;
  r: number;
  axis?: 'x' | 'y' | 'z';
  cutaway?: boolean;
  segments?: number;
  strain0?: number;
  strain1?: number;
  strainMax?: number;
}): TriangleMesh {
  const s0 = opts.strain0 ?? 0;
  const s1 = opts.strain1 ?? s0;
  return revolveProfile(
    [
      { x: opts.x0, r: 0, strain: s0 },
      { x: opts.x1, r: 0, strain: s1 },
      { x: opts.x1, r: opts.r, strain: s1 },
      { x: opts.x0, r: opts.r, strain: s0 },
    ],
    opts,
  );
}

/** Convenience builder for an annular hollow cylinder / die ring along `axis`. */
export function tubeSolid(opts: {
  x0: number;
  x1: number;
  rInner: number;
  rOuter: number;
  axis?: 'x' | 'y' | 'z';
  cutaway?: boolean;
  segments?: number;
  strain0?: number;
  strain1?: number;
  strainMax?: number;
}): TriangleMesh {
  if (opts.rInner <= 1e-6) {
    return cylinderSolid({ ...opts, r: opts.rOuter });
  }
  const s0 = opts.strain0 ?? 0;
  const s1 = opts.strain1 ?? s0;
  return revolveProfile(
    [
      { x: opts.x0, r: opts.rInner, strain: s0 },
      { x: opts.x1, r: opts.rInner, strain: s1 },
      { x: opts.x1, r: opts.rOuter, strain: s1 },
      { x: opts.x0, r: opts.rOuter, strain: s0 },
    ],
    opts,
  );
}

/** Closed axis-aligned rectangular block `[x0, x1] × [y0, y1] × [z0, z1]`. */
export function boxSolid(opts: {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  strainAt?: (x: number, y: number, z: number) => number;
  strainMax?: number;
}): TriangleMesh {
  const xa = Math.min(opts.x0, opts.x1);
  const xb = Math.max(opts.x0, opts.x1);
  const ya = Math.min(opts.y0, opts.y1);
  const yb = Math.max(opts.y0, opts.y1);
  if (xb - xa <= 1e-8 || yb - ya <= 1e-8) {
    return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
  }
  return extrudePolygon(
    [
      { x: xa, y: ya },
      { x: xb, y: ya },
      { x: xb, y: yb },
      { x: xa, y: yb },
    ],
    { z0: opts.z0, z1: opts.z1, strainAt: opts.strainAt, strainMax: opts.strainMax },
  );
}

/** Closed sphere (or 270° 3/4 cutaway sphere) centered at `c` with radius `r`. */
export function sphereSolid(opts: {
  c?: Vec3;
  r: number;
  cutaway?: boolean;
  segments?: number;
  latSegments?: number;
  strain?: number;
  strainMax?: number;
}): TriangleMesh {
  const lat = Math.max(10, opts.latSegments ?? 24);
  const prof: ProfilePt[] = [];
  for (let i = 0; i <= lat; i++) {
    const phi = -Math.PI * 0.5 + (Math.PI * i) / lat;
    prof.push({
      x: opts.r * Math.sin(phi),
      r: i === 0 || i === lat ? 0 : opts.r * Math.cos(phi),
      strain: opts.strain ?? 0,
    });
  }
  const mesh = revolveProfile(prof, {
    axis: 'y',
    cutaway: opts.cutaway,
    segments: opts.segments ?? 48,
    strainMax: opts.strainMax,
  });
  const c = opts.c;
  return c && (c.x !== 0 || c.y !== 0 || c.z !== 0) ? translateMesh(mesh, c.x, c.y, c.z) : mesh;
}

/** Proper rigid rotation of a mesh around `'x'`, `'y'` or `'z'` through `pivot` (default origin). */
export function rotateMesh(
  mesh: TriangleMesh,
  axis: 'x' | 'y' | 'z',
  angleRad: number,
  pivot: Vec3 = { x: 0, y: 0, z: 0 },
): TriangleMesh {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const positions = new Float32Array(mesh.positions.length);
  const normals = new Float32Array(mesh.normals.length);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const px = mesh.positions[i] - pivot.x;
    const py = mesh.positions[i + 1] - pivot.y;
    const pz = mesh.positions[i + 2] - pivot.z;
    const nx = mesh.normals[i];
    const ny = mesh.normals[i + 1];
    const nz = mesh.normals[i + 2];
    if (axis === 'x') {
      positions[i] = px + pivot.x;
      positions[i + 1] = py * c - pz * s + pivot.y;
      positions[i + 2] = py * s + pz * c + pivot.z;
      normals[i] = nx;
      normals[i + 1] = ny * c - nz * s;
      normals[i + 2] = ny * s + nz * c;
    } else if (axis === 'y') {
      positions[i] = px * c + pz * s + pivot.x;
      positions[i + 1] = py + pivot.y;
      positions[i + 2] = -px * s + pz * c + pivot.z;
      normals[i] = nx * c + nz * s;
      normals[i + 1] = ny;
      normals[i + 2] = -nx * s + nz * c;
    } else {
      positions[i] = px * c - py * s + pivot.x;
      positions[i + 1] = px * s + py * c + pivot.y;
      positions[i + 2] = pz + pivot.z;
      normals[i] = nx * c - ny * s;
      normals[i + 1] = nx * s + ny * c;
      normals[i + 2] = nz;
    }
  }
  return {
    positions,
    normals,
    colors: mesh.colors ? new Float32Array(mesh.colors) : undefined,
    indices: new Uint32Array(mesh.indices),
  };
}

/** Concatenates multiple triangle meshes into one combined mesh. */
export function mergeMeshes(meshes: readonly TriangleMesh[]): TriangleMesh {
  const valid = meshes.filter((m) => m.indices.length > 0);
  if (valid.length === 0) {
    return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
  }
  const hasColors = valid.every((m) => Boolean(m.colors));
  let totalPos = 0;
  let totalIdx = 0;
  for (const m of valid) {
    totalPos += m.positions.length;
    totalIdx += m.indices.length;
  }
  const positions = new Float32Array(totalPos);
  const normals = new Float32Array(totalPos);
  const colors = hasColors ? new Float32Array(totalPos) : undefined;
  const indices = new Uint32Array(totalIdx);
  let vOffset = 0;
  let iOffset = 0;
  for (const m of valid) {
    positions.set(m.positions, vOffset * 3);
    normals.set(m.normals, vOffset * 3);
    if (colors && m.colors) colors.set(m.colors, vOffset * 3);
    for (let j = 0; j < m.indices.length; j++) {
      indices[iOffset + j] = m.indices[j] + vOffset;
    }
    vOffset += m.positions.length / 3;
    iOffset += m.indices.length;
  }
  return { positions, normals, colors, indices };
}

/** Translates a mesh by `(dx, dy, dz)`, returning a new mesh. */
export function translateMesh(mesh: TriangleMesh, dx: number, dy: number, dz: number): TriangleMesh {
  const positions = new Float32Array(mesh.positions.length);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    positions[i] = mesh.positions[i] + dx;
    positions[i + 1] = mesh.positions[i + 1] + dy;
    positions[i + 2] = mesh.positions[i + 2] + dz;
  }
  return {
    positions,
    normals: new Float32Array(mesh.normals),
    colors: mesh.colors ? new Float32Array(mesh.colors) : undefined,
    indices: new Uint32Array(mesh.indices),
  };
}

/**
 * Signed tetrahedral volume of a closed triangle mesh (Divergence Theorem):
 *   V = (1/6) ∑ (a × b) · c
 * Positive when triangle normals face outward.
 */
export function meshVolume(mesh: TriangleMesh): number {
  const p = mesh.positions;
  const idx = mesh.indices;
  let vol6 = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i] * 3;
    const i1 = idx[i + 1] * 3;
    const i2 = idx[i + 2] * 3;
    const ax = p[i0],
      ay = p[i0 + 1],
      az = p[i0 + 2];
    const bx = p[i1],
      by = p[i1 + 1],
      bz = p[i1 + 2];
    const cx = p[i2],
      cy = p[i2 + 1],
      cz = p[i2 + 2];
    vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return vol6 / 6;
}

/**
 * Line segments (x, y, z pairs) along the edges where two faces meet at more than `angleDeg`, and along open borders.
 * Vertices are welded by position with typed hash tables, so that it is fast enough for every animation frame.
 */
export function creaseEdges(mesh: TriangleMesh, angleDeg = 24): Float32Array {
  const p = mesh.positions;
  const idx = mesh.indices;
  const nV = p.length / 3;
  const nT = idx.length / 3;
  if (nT === 0) return new Float32Array(0);
  let size = 1e-9;
  for (let i = 0; i < p.length; i++) size = Math.max(size, Math.abs(p[i]));
  const q = 2e5 / size; // grid of 5 ppm of the part size
  const table = (n: number) => 1 << Math.ceil(Math.log2(Math.max(8, n * 2)));
  const capV = table(nV);
  const slotV = new Int32Array(capV).fill(-1);
  const grid = new Int32Array(p.length);
  const weld = new Int32Array(nV);
  for (let i = 0; i < nV; i++) {
    const x = (grid[3 * i] = Math.round(p[3 * i] * q));
    const y = (grid[3 * i + 1] = Math.round(p[3 * i + 1] * q));
    const z = (grid[3 * i + 2] = Math.round(p[3 * i + 2] * q));
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (capV - 1);
    for (;;) {
      const j = slotV[h];
      if (j < 0) { slotV[h] = i; weld[i] = i; break; }
      if (grid[3 * j] === x && grid[3 * j + 1] === y && grid[3 * j + 2] === z) { weld[i] = j; break; }
      h = (h + 1) & (capV - 1);
    }
  }
  const capE = table(nT * 3);
  const slotE = new Int32Array(capE).fill(-1);
  const ea = new Int32Array(nT * 3);
  const eb = new Int32Array(nT * 3);
  const en = new Float32Array(nT * 9); // normal of the first face at each edge
  const state = new Uint8Array(nT * 3); // 0 open border, 1 crease, 2 smooth
  let nE = 0;
  const cosMin = Math.cos((angleDeg * Math.PI) / 180);
  for (let t = 0; t < nT; t++) {
    const v = [weld[idx[3 * t]], weld[idx[3 * t + 1]], weld[idx[3 * t + 2]]];
    if (v[0] === v[1] || v[1] === v[2] || v[2] === v[0]) continue;
    const [a, b, c] = [3 * v[0], 3 * v[1], 3 * v[2]];
    const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const [wx, wy, wz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    if (!(l > 0)) continue;
    nx /= l; ny /= l; nz /= l;
    for (let e = 0; e < 3; e++) {
      const i = Math.min(v[e], v[(e + 1) % 3]);
      const j = Math.max(v[e], v[(e + 1) % 3]);
      let h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & (capE - 1);
      for (;;) {
        const k = slotE[h];
        if (k < 0) {
          slotE[h] = nE;
          ea[nE] = i; eb[nE] = j;
          en[3 * nE] = nx; en[3 * nE + 1] = ny; en[3 * nE + 2] = nz;
          nE++;
          break;
        }
        if (ea[k] === i && eb[k] === j) {
          if (state[k] !== 1) state[k] = en[3 * k] * nx + en[3 * k + 1] * ny + en[3 * k + 2] * nz <= cosMin ? 1 : 2;
          break;
        }
        h = (h + 1) & (capE - 1);
      }
    }
  }
  let n = 0;
  for (let k = 0; k < nE; k++) if (state[k] !== 2) n++;
  const out = new Float32Array(n * 6);
  let o = 0;
  for (let k = 0; k < nE; k++) {
    if (state[k] === 2) continue;
    for (const i of [3 * ea[k], 3 * eb[k]]) {
      out[o++] = p[i];
      out[o++] = p[i + 1];
      out[o++] = p[i + 2];
    }
  }
  return out;
}

/** True when two meshes are the same, number by number (parts that stand still keep their GPU buffers). */
export function sameMesh(a: TriangleMesh, b: TriangleMesh): boolean {
  if (a.positions.length !== b.positions.length || a.indices.length !== b.indices.length || Boolean(a.colors) !== Boolean(b.colors)) return false;
  for (let i = 0; i < a.positions.length; i++) if (a.positions[i] !== b.positions[i]) return false;
  if (a.colors && b.colors) for (let i = 0; i < a.colors.length; i++) if (a.colors[i] !== b.colors[i]) return false;
  for (let i = 0; i < a.indices.length; i++) if (a.indices[i] !== b.indices[i]) return false;
  return true;
}

/** Volume of a part with all its copies. */
export function partVolume(part: SolidPart): number {
  const v = meshVolume(part.mesh);
  return part.instances ? part.instances.reduce((sum, i) => sum + v * (i.s ?? 1) ** 3 * (i.l ?? 1), 0) : v;
}

/** Sums the volume of all `conserving: true` work-material parts in a `SolidScene`. */
export function totalWorkVolume(scene: SolidScene): number {
  let v = 0;
  for (const part of scene.parts) {
    if (part.conserving) v += partVolume(part);
  }
  return v;
}

/** Checks that every coordinate, normal, colour and index of a mesh is finite and in bounds. */
export function isMeshValid(mesh: TriangleMesh): boolean {
  const nVerts = mesh.positions.length / 3;
  if (mesh.positions.length % 3 !== 0 || mesh.normals.length !== mesh.positions.length) return false;
  for (let i = 0; i < mesh.positions.length; i++) {
    if (!Number.isFinite(mesh.positions[i]) || !Number.isFinite(mesh.normals[i])) return false;
  }
  if (mesh.colors) {
    if (mesh.colors.length !== mesh.positions.length) return false;
    for (let i = 0; i < mesh.colors.length; i++) {
      if (!Number.isFinite(mesh.colors[i])) return false;
    }
  }
  for (let i = 0; i < mesh.indices.length; i++) {
    const k = mesh.indices[i];
    if (k < 0 || k >= nVerts) return false;
  }
  return true;
}
