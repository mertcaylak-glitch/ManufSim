/** Bodies shared by the 3D scenes of the sheet-forming gallery (px of the drawings). */
import { carve, flat, turned } from '../../core/carve3d';
import type { Pt } from '../../core/geometry2d';
import type { Kit } from '../../core/kit3d';
import { coil } from '../../core/parts3d';
import { V, post, quad, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, meshVolume, rotateMesh, type TriangleMesh, type Vec3 } from '../../core/solid3d';
import { sheetBody } from '../../core/tech';

/** Outline of a sheet of the thickness t about its mid-line, as in the drawing. */
export const outline = (path: readonly Pt[], t: number): Pt[] => { const s = sheetBody(path, t); return s.k === 'poly' ? [...s.pts] : []; };
/** Sheet along a line of the drawing between two depths. */
export const sheet = (k: Kit, path: readonly Pt[], t: number, z0: number, z1: number): TriangleMesh => carve(k, [outline(path, t)], [], z0, z1);
/** Round sheet: the line runs from the axis outwards, x is the radius. */
export const cup3d = (k: Kit, xc: number, path: readonly Pt[], t: number, seg = 72): TriangleMesh => turned(k, xc, [outline(path, t)], [], { seg });
/** Ring or disc between two radii and two heights. */
export const ringY = (k: Kit, xc: number, r0: number, r1: number, y0: number, y1: number, seg = 72): TriangleMesh => (y1 - y0 > 1e-3 && r1 - r0 > 1e-3 ? k.turn(xc, quad(r0, y0, r1, y1), seg) : mergeMeshes([]));
/** Plate from x0 to x1 with the half depth d and holes (loops of x and z). */
export const plateY = (k: Kit, x0: number, x1: number, d: number, y0: number, y1: number, holes: readonly (readonly Pt[])[] = []): TriangleMesh => flat(k, [quad(x0, -d, x1, d)], holes, y0, y1);
/** Upright columns of a press or a die set behind the scene and, when nothing is cut away, in front of it. */
export const columns = (k: Kit, xs: readonly number[], z: number, r: number, y0: number, y1: number, front = !k.half): TriangleMesh =>
  mergeMeshes(xs.flatMap((x) => [post(k, x, -z, r, y0, y1), ...(front ? [post(k, x, z, r, y0, y1)] : [])]));
/** Coil springs between two heights. */
export const springs = (k: Kit, at: readonly { x: number; z: number }[], y0: number, y1: number, r: number, turns: number, wire: number): TriangleMesh =>
  mergeMeshes(at.filter((q) => !k.half || q.z <= 0).map((q) => coil(k, q.x, y0 + wire, y1 - wire, r, turns, wire, q.z)));
/** Four legs under a table. */
export const legs = (k: Kit, x0: number, x1: number, z: number, y0: number, y1: number, w = 12): TriangleMesh =>
  mergeMeshes([x0, x1 - w].flatMap((x) => [-z, z - w].map((q) => slab(k, x, y0, x + w, y1, q, q + w))));
/** Places round a circle; when halved, only those behind the section plane. */
export const around = (k: Kit, xc: number, r: number, n: number, from = 0): { x: number; z: number; a: number }[] =>
  Array.from({ length: n }, (_, i) => from + (2 * Math.PI * i) / n).map((a) => ({ x: xc + r * Math.cos(a), z: r * Math.sin(a), a })).filter((q) => !k.half || q.z <= 1e-6);

/** The plane of the drawing becomes a level table seen from above. */
export function laid(b: Body): Body {
  const f = (q: Vec3) => V(q.x, q.z, -q.y);
  return { ...b, parts: b.parts.map((q) => ({ ...q, mesh: rotateMesh(q.mesh, 'x', -Math.PI / 2) })), vectors: b.vectors?.map((q) => ({ ...q, from: f(q.from), to: f(q.to) })), labels: b.labels.map((q) => ({ ...q, at: f(q.at) })) };
}

/** Turns a closed body whose faces point inwards the right way round. */
export const outward = (m: TriangleMesh): TriangleMesh =>
  meshVolume(m) < 0 ? { ...m, normals: m.normals.map((v) => -v), indices: m.indices.map((_, i) => m.indices[i - (i % 3) + [0, 2, 1][i % 3]]) } : m;

const kept = new Map<string, TriangleMesh>();
/** A body that never moves is built once per view (whole or cut). */
export function fixed(name: string, half: boolean, build: () => TriangleMesh): TriangleMesh {
  const key = `${name}${half ? '/' : ''}`;
  const m = kept.get(key) ?? build();
  kept.set(key, m);
  return m;
}
