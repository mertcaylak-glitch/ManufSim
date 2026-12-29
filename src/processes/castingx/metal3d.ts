/** Bodies for the 3D views of the casting gallery (px of the drawings): running metal, the freezing section, ladle and stream. */
import type { Pt } from '../../core/geometry2d';
import { BACK, carve, loopArea, outside, plain, type Loops } from '../../core/carve3d';
import { weave, type Kit } from '../../core/kit3d';
import { linspace } from '../../core/numeric';
import { BALL, many } from '../../core/parts3d';
import { mergeMeshes, translateMesh, type SolidPart, type SolidRole, type TriangleMesh } from '../../core/solid3d';
import { P, TAU } from '../../core/tech';
import { cavities, isotherm } from '../casting/freeze';
import type { Casting } from '../casting/frozen';
import { meltBody } from '../casting/melt3d';
import { ladle, stream } from './scene';

/** Moulds that are not cut open are glass. */
export const GLASS = 0.24;

/**
 * Metal running in a round cavity: surface of the calculated plane section on both sides of the axis, blended round it. `steps` = roof of
 * the cavity up to each radius, `floor` = its bottom.
 */
export function roundPool(k: Kit, xc: number, roof: readonly (readonly [r: number, y: number])[], floor: (r: number) => number, top: (x: number) => number): TriangleMesh {
  const radii: number[] = [];
  let from = 0;
  for (const [r] of roof) { radii.push(...linspace(from, r - 0.1, Math.max(3, Math.round((r - from) / 4)))); from = r + 0.1; }
  const n = k.half ? 32 : 64;
  const ang = linspace(Math.PI, k.half ? TAU : 3 * Math.PI, n + 1);
  const R = roof[roof.length - 1][0];
  const nodes = radii.map((r) => ang.map((a) => P(xc + r * Math.cos(a), r * Math.sin(a))));
  const at = (x: number, z: number) => Math.hypot(x - xc, z);
  const m = meltBody(k, nodes, xc, 0, (x, z) => {
    const r = Math.min(at(x, z), R - 0.6);
    const c = r > 1e-6 ? (x - xc) / at(x, z) : 0;
    const [a, b] = [top(xc + r), top(xc - r)];
    const y = Number.isFinite(a) && Number.isFinite(b) ? b + ((a - b) * (1 + c)) / 2 : c > 0 ? a : b;
    return Math.max(y, roof.find(([q]) => at(x, z) <= q)?.[1] ?? roof[roof.length - 1][1]);
  }, (x, z) => floor(at(x, z)));
  return k.half ? translateMesh(m, 0, 0, -BACK * k.u) : m;
}

/** Mushy and liquid metal and cavities on the section of a freezing casting. `into` = outline of the metal, `map` places the calculation. */
export function freezing(k: Kit, id: string, list: readonly { c: Casting; u: number; into?: Loops; map?: (q: Pt) => Pt }[], z = 0): SolidPart[] {
  const out: [string, SolidRole, number, TriangleMesh[]][] = [['mush', 'mush', 0.5, []], ['melt', 'melt', 0.9, []], ['cavity', 'rubber', 1.3, []]];
  for (const { c, u, into = c.loops, map = (q: Pt) => q } of list) {
    if (u <= 0) continue;
    const s = c.f.at(u);
    const clip = [outside(...into)];
    // outlines without needless points: thousands of them make the first moments of freezing slow
    const front = (T: number) => (u >= c.f.uSolid ? [] : isotherm(s, c.f, T).filter((l) => loopArea(l) > 3).map((l) => plain(l, 0.3)));
    const loops = [front(0.86), front(0.94), cavities(s, c.f).filter((l) => l.length > 9).map((l) => plain(l, 0.15))];
    loops.forEach((l, i) => { if (l.length) out[i][3].push(carve(k, [weave(l).map(map)], [clip[0].map(map)], z, z + out[i][2])); });
  }
  return out.map(([name, role, , m]): SolidPart => ({ id: `${id}-${name}`, role, mesh: mergeMeshes(m), edges: false })).filter((q) => q.mesh.indices.length > 0);
}

/** Lip-pour ladle of the drawing with its side plates. */
export function ladle3d(k: Kit, lip: Pt, tilt: number, frac: number, s: number, role: { wall?: SolidRole; metal?: SolidRole } = {}): SolidPart[] {
  const [body, inner, metal] = ladle(lip, tilt, frac, s).map((q) => (q.k === 'poly' ? q.pts : []));
  const d = 24 * s;
  const plates = [k.plate(body, -d - 3, -d), ...(k.half ? [] : [k.plate(body, d, d + 3)])];
  return [
    { id: 'ladle', role: role.wall ?? 'ceramic', mesh: mergeMeshes([k.prism([...body, ...[...inner].reverse()], d), ...plates]) },
    ...(metal.length > 2 ? [{ id: 'ladle-melt', role: role.metal ?? ('melt' as SolidRole), mesh: k.prism(metal, d - 0.3), edges: false }] : []),
  ];
}
/** Falling stream; it gets thinner on its way down. */
export function stream3d(k: Kit, x: number, y0: number, y1: number, w: number, role: SolidRole = 'melt'): SolidPart[] {
  const s = stream(x, y0, y1, w);
  return y1 - y0 > 1 && s.k === 'poly' ? [{ id: 'stream', role, mesh: k.spin(s.pts), edges: false }] : [];
}
export const drops3d = (k: Kit, id: string, drops: readonly { x: number; y: number; r: number }[], role: SolidRole = 'melt'): SolidPart[] =>
  (drops.length ? [many(id, role, BALL, drops.map((q) => ({ at: k.at(q.x, q.y, k.half ? -q.r - BACK : 0), s: q.r * k.u })))] : []);
