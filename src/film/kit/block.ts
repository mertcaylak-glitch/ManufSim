/** Plates and blocks that are cut open along the plane z = 0, with hatched faces. */
import * as THREE from 'three';
import type { P2 } from './path';
import type { Kit, Paint } from './set';
import { prism, shapeOf } from './solids';

const cutOut = (pts: readonly P2[], holes: readonly (readonly P2[])[]) => {
  const s = shapeOf(pts);
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return s;
};
/** Flat face in the cutting plane from points in units. */
export const faceGeo = (pts: readonly P2[], holes: readonly (readonly P2[])[] = []) => new THREE.ShapeGeometry(cutOut(pts, holes));
export const rectPts = (x0: number, x1: number, y0: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Block behind the cutting plane, with rooms for other parts. */
export function block(kit: Kit, outer: readonly P2[], rooms: readonly (readonly P2[])[], depth: number, paint: Paint, parent: THREE.Object3D): THREE.Group {
  const g = kit.group(parent);
  kit.mesh(prism(cutOut(outer, rooms), -depth, -0.004), paint, g);
  kit.mesh(faceGeo(outer, rooms), kit.face(paint), g, { cast: false });
  return g;
}
/** Plate that the round parts pass through: the pieces between their rooms. `at` = middles of the rooms, `half` = half of their height. */
export function slab(kit: Kit, x0: number, x1: number, y0: number, y1: number, at: readonly number[], half: number, depth: number, paint: Paint, parent: THREE.Object3D): THREE.Group {
  const g = kit.group(parent);
  const ends = [y0, ...[...at].sort((a, b) => a - b).flatMap((y) => [y - half, y + half]), y1];
  for (let i = 0; i < ends.length; i += 2) if (ends[i + 1] - ends[i] > 1e-3) block(kit, rectPts(x0, x1, ends[i], ends[i + 1]), [], depth, paint, g);
  return g;
}
