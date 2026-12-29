/**
 * Pieces shared by the 3D scenes of the additive processes. The drawings show a section at mid-depth; the 3D scenes keep the
 * places of the drawing (px) and give the part its square footprint: z = 0 is the front face of the part, z = −W its back.
 * "Cutaway" takes away what stands in front of the part, so the scan is always seen as a whole.
 */
import type { Kit } from '../../core/kit3d';
import { clamp } from '../../core/numeric';
import { BALL, EMPTY, Q, many, pipe, type Px } from '../../core/parts3d';
import { PROUD, slab } from '../../core/pieces3d';
import { mergeMeshes, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { P } from '../../core/tech';

export { PROUD, V, hexa, label, post, quad, slab, turnAt, type Body } from '../../core/pieces3d';

/** Thin mirror about an axis along z, `deg` on the sheet. */
export const mirror = (k: Kit, id: string, x: number, y: number, z: number, r: number, deg: number, d = 9): SolidPart => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return { id, role: 'glass', opacity: 0.95, mesh: k.plate([P(x - c * r - s * 1.4, y - s * r + c * 1.4), P(x + c * r - s * 1.4, y + s * r + c * 1.4), P(x + c * r + s * 1.4, y + s * r - c * 1.4), P(x - c * r + s * 1.4, y - s * r - c * 1.4)], z - d, z + d) };
};

/** Beam along points; the spot where it hits shines. */
export const beam = (k: Kit, id: string, role: 'laser' | 'uv' | 'ebeam', path: readonly Px[], r = 1.2): SolidPart => ({ id, role, edges: false, opacity: 0.85, mesh: pipe(k, path, r, 10) });
export const spotGlow = (k: Kit, id: string, q: Px, r: number, role: 'spark' | 'uv' = 'spark'): SolidPart[] => [
  many(id, role, BALL, [{ at: k.at(q.x, q.y - r * 0.2, q.z), s: r * 0.55 * k.u }], 1),
  many(`${id}-halo`, role, BALL, [{ at: k.at(q.x, q.y - r * 0.2, q.z), s: r * k.u }], 0.3),
];

/** Square footprint of the part on the sheet: PL..PR to the right, as deep as it is wide. */
export interface Foot { PL: number; PR: number; a: number }
export const plan = (s: Foot, x: number, y: number, h: number): Px => Q(s.PL + (x / s.a) * (s.PR - s.PL), h, -(y / s.a) * (s.PR - s.PL));

/**
 * What the beam has solidified of the present layer: contour, finished tracks (each one a body, so that its edges are
 * seen) and the present track up to the spot. `y0`..`y1` = height of the layer on the sheet.
 */
export function tracks(k: Kit, s: Foot, f: { contour: number; hatches: number; nd: number; offset: number; spot: { x: number; y: number } }, y0: number, y1: number): TriangleMesh {
  const W = s.PR - s.PL;
  const t = W / f.nd;
  const off = (f.offset / s.a) * W;
  const e = t / 2;
  const top = y0 - PROUD;
  const out: TriangleMesh[] = [];
  const piece = (x0: number, x1: number, a: number, b: number) => out.push(slab(k, s.PL + x0, top, s.PL + x1, y1, -b, -a + (a <= 0 ? PROUD : 0)));
  // contour: front, right, back, left
  const q = clamp(f.contour, 0, 1) * 4;
  if (f.hatches < f.nd) {
    piece(0, W * clamp(q, 0, 1), 0, e);
    piece(W - e, W, 0, W * clamp(q - 1, 0, 1));
    piece(W * (1 - clamp(q - 2, 0, 1)), W, W - e, W);
    piece(0, e, W * (1 - clamp(q - 3, 0, 1)), W);
  }
  const n = Math.min(f.nd, Math.floor(f.hatches + 1e-9));
  const x = (j: number) => clamp(j * t + (j > 0 ? off : 0), 0, W);
  for (let j = 0; j < n; j++) piece(x(j), j === f.nd - 1 ? W : x(j + 1), 0, W);
  if (n < f.nd && f.hatches > n) {
    const w = (f.spot.y / s.a) * W;
    if (n % 2 === 0) piece(x(n), x(n + 1), 0, w);
    else piece(x(n), x(n + 1), w, W);
  }
  return mergeMeshes(out);
}
/** The last piece behind the spot, still glowing or soft. */
export function hotTail(k: Kit, s: Foot, f: { contour: number; hatches: number; nd: number; offset: number; spot: { x: number; y: number } }, y0: number, len: number): TriangleMesh {
  if (f.contour < 1 || f.hatches <= 0 || f.hatches >= f.nd) return EMPTY;
  const W = s.PR - s.PL;
  const t = W / f.nd;
  const n = Math.floor(f.hatches);
  const c = plan(s, f.spot.x, f.spot.y, y0);
  const w = (f.spot.y / s.a) * W;
  const L = Math.min(len, n % 2 === 0 ? w : W - w);
  const [a, b] = n % 2 === 0 ? [c.z, c.z + L] : [c.z - L, c.z];
  return slab(k, Math.max(s.PL, c.x - t / 2), y0 - PROUD - 0.35, Math.min(s.PR, c.x + t / 2), y0 + 1, a, b);
}
/** Finished layers of the part, one body each, from the height `y0` down to `y1`. */
export const layers = (k: Kit, s: Foot, y0: number, y1: number, L: number, solid = L): TriangleMesh =>
  mergeMeshes(Array.from({ length: Math.max(0, Math.ceil((y1 - y0) / L - 1e-6)) }, (_, i) => slab(k, s.PL, y0 + i * L + (i === 0 ? -PROUD : 0), s.PR, Math.min(y1, y0 + i * L + solid), -(s.PR - s.PL), PROUD)));
