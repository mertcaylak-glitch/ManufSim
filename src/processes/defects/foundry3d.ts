/** The foundry of the casting defects in 3D: two sand moulds side by side, left with the defect, right the sound practice. */
import { BACK, carve, loopArea, outside, plain, steps, type Loops } from '../../core/carve3d';
import type { Pt } from '../../core/geometry2d';
import { kit3d, weave, type Kit } from '../../core/kit3d';
import { EMPTY } from '../../core/parts3d';
import { V, label, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, translateMesh, type SolidOptions, type SolidPart, type SolidRole, type TriangleMesh } from '../../core/solid3d';
import { linspace } from '../../core/numeric';
import { P } from '../../core/tech';
import { cavities, isotherm } from '../casting/freeze';
import { GLASS, ladle3d, stream3d } from '../castingx/metal3d';
import { FLOOR, MX0, MX1, MY0, MY1, type Casting, type Gating } from './foundry';
import { ramp } from './parts';

/** Half depths: flask, cavity, gating. */
export const DF = 84;
export const DC = 44;
export const DG = 14;
const TABLE = 138;

/** Kit of the left (defect) or right (sound) column. */
export const column = (good: boolean, half: boolean): Kit => kit3d(1, good ? -8 : 372, 160, half);
/** Names of the parts of the two columns. */
export const named = (good: boolean, parts: readonly SolidPart[]): SolidPart[] => parts.map((q) => ({ ...q, id: `${good ? 'good' : 'bad'}-${q.id}` }));

/** Region between the section plane and the half depth d; on both sides of it when the scene is whole. */
export const mass = (k: Kit, A: Loops, B: Loops, d: number, back = 0): TriangleMesh => (A.length ? carve(k, A, B, -d, k.half ? -back : d) : EMPTY);

interface Mould {
  yp: number;
  cavity: Pt[];
  g: Gating;
  /** Cope over and beside its final place. */
  lift?: number;
  aside?: number;
  /** Cope displaced for good. */
  dx?: number;
  pins?: boolean;
  damp?: boolean;
  /** More openings of the cope (vents). */
  holes?: Loops;
  /** 1 = the mould has been taken away. */
  loose?: number;
}
/** Cope and drag with the openings of the drawing; a mould that is not cut open is glass. */
export function mould3d(k: Kit, o: Mould): SolidPart[] {
  const loose = o.loose ?? 0;
  const op = (k.half ? 1 : GLASS) * (1 - 0.8 * loose);
  const see = op < 1 ? { opacity: Math.max(0.04, op) } : {};
  const dx = o.dx ?? 0;
  const front = k.half ? 0 : DF;
  const half = (id: string, y0: number, y1: number, x: number, role: SolidRole): SolidPart[] => {
    const A = [quad(MX0 + 7 + x, y0, MX1 - 7 + x, y1)];
    const move = (m: TriangleMesh) => (id === 'cope' ? translateMesh(m, o.aside ?? 0, o.lift ?? 0, 0) : m);
    return [
      { id, role: 'sand', ...see, ...(o.damp ? { tint: ['fluid', 0.24] as [SolidRole, number] } : {}), edges: false, mesh: move(steps(k, [...(o.holes && id === 'cope' ? [{ d: 2.2, A, B: [o.g.open, o.cavity, ...o.holes] }] : []), { d: DG, A, B: [o.g.open, o.cavity] }, { d: DC, A, B: [o.cavity] }, { d: DF, A }])) },
      { id: `${id}-flask`, role, ...see, mesh: move(mergeMeshes([slab(k, MX0 + x, y0, MX0 + 7 + x, y1, -DF - 7, front), slab(k, MX1 - 7 + x, y0, MX1 + x, y1, -DF - 7, front), slab(k, MX0 + 7 + x, y0, MX1 - 7 + x, y1, -DF - 7, -DF), ...(k.half ? [] : [slab(k, MX0 + x, y0, MX1 + x, y1, DF, DF + 7)]), ...(o.pins && id === 'cope' ? [MX0 - 9, MX1].map((e) => slab(k, e, y1 - 10, e + 9, y1, -42, -26)) : []), ...(o.pins && id !== 'cope' ? [MX0 - 9, MX1].map((e) => slab(k, e, y0, e + 9, y0 + 10, -42, -26)) : [])])) },
    ];
  };
  return [
    ...half('drag', o.yp, MY1, 0, 'die2'),
    ...half('cope', MY0, o.yp, dx, 'die'),
    ...(o.pins ? [{ id: 'pins', role: 'ram' as const, ...see, mesh: mergeMeshes([MX0 - 4.5, MX1 + 4.5].map((x) => turnAt(k, x, -34, [P(0, o.yp - 24), P(1.4, o.yp - 23), P(2.8, o.yp - 19), P(2.8, o.yp + 16), P(0, o.yp + 16)], true, 20))) }] : []),
  ];
}

/** Ladle and stream; u = 0..1 of the pouring. */
export const pouring3d = (k: Kit, xc: number, u: number): SolidPart[] => (u > 0 && u < 1 ? [...ladle3d(k, P(xc + 2, MY0 - 13), -34 - 30 * u, 0.72 - 0.62 * u, 0.5), ...stream3d(k, xc + 0.7, MY0 - 12, FLOOR + 1, 5)] : []);

/** Running metal: gating and the outlines inside the cavity. */
export function flowing(k: Kit, g: Gating, run: number, cav: readonly Pt[], loops: Loops, o: { cores?: Loops; role?: SolidRole; tint?: [SolidRole, number] } = {}): SolidPart[] {
  const cut = [outside(cav), ...(o.cores ?? [])];
  const list: SolidPart[] = [
    { id: 'gate-metal', role: 'melt', edges: false, mesh: mass(k, g.flow(run), [outside(g.open), [...cav]], DG, BACK) },
    { id: 'metal', role: o.role ?? 'melt', ...(o.tint ? { tint: o.tint } : {}), edges: false, mesh: mass(k, loops.filter((l) => l.length > 2), cut, DC, BACK) },
  ];
  return list.filter((q) => q.mesh.indices.length > 0);
}

interface Solidify {
  /** Metal of the cavity (outline) if it is not the first loop of the calculation. */
  cav?: Pt[];
  cores?: Loops;
  /** Openings in the metal by depth, deepest last. */
  voids?: { d: number; B: Loops }[];
  /** Many small openings in the first layer: it is built in this many upright strips, which is faster. */
  strips?: number;
  /** Cavities of the calculation: red in the casting (defect) or dark in the riser. */
  shrink?: SolidRole;
  /** See-through when whole, so that what lies inside can be found. */
  clear?: boolean;
}
type Frozen = ReturnType<Casting['f']['at']>;
let last: { c: Casting; u: number; s: Frozen; iso: Map<number, ReturnType<typeof isotherm>> } | undefined;
/** Temperatures at the time u; both columns may show the same casting. */
function frozen(c: Casting, u: number) {
  if (last?.c !== c || last.u !== u) last = { c, u, s: c.f.at(u), iso: new Map() };
  const now = last;
  return { s: now.s, line: (T: number) => { const l = now.iso.get(T) ?? isotherm(now.s, c.f, T).filter((q) => loopArea(q) > 3).map((q) => plain(q, 0.3)); now.iso.set(T, l); return l; } };
}
/** Freezing and cold casting: solid metal with its glow, mushy and liquid metal on the section, cavities. */
export function solidifying(k: Kit, c: Casting, u: number, cold: number, o: Solidify = {}): SolidPart[] {
  const [cav0, gate] = c.loops;
  const cav = o.cav ?? cav0;
  const { s, line } = frozen(c, u);
  const pipes = o.shrink ? cavities(s, c.f).filter((l) => l.length > 9).map((l) => plain(l, 0.15)) : [];
  const holes: Loops = pipes.length ? [weave(pipes)] : [];
  const cores = o.cores ?? [];
  const voids = o.voids ?? [];
  const list = [...voids.map((q) => ({ d: q.d, A: [cav, gate], B: [...cores, ...q.B, ...(q.d <= DG ? holes : [])] })), ...(voids.some((q) => q.d >= DG) ? [] : [{ d: DG, A: [cav, gate], B: [...cores, ...holes] }]), { d: DC, A: [cav], B: cores }];
  const warm = 1 - cold;
  const n = k.half && voids.length ? o.strips ?? 0 : 0;
  const body = () => {
    if (!n) return steps(k, list);
    const [first, ...rest] = list;
    const span = (l: readonly Pt[]) => [Math.min(...l.map((q) => q.x)), Math.max(...l.map((q) => q.x))];
    const x = [MX0, ...linspace(...(span(cav) as [number, number]), n + 1).slice(1, -1), MX1];
    const face = x.slice(1).map((b, i) => carve(k, first.A, [quad(-900, -900, x[i], 900), quad(b, -900, 1300, 900), ...first.B.filter((l) => { const [l0, l1] = span(l); return l1 > x[i] && l0 < b; })], -first.d, 0));
    return mergeMeshes([steps(k, rest, first.d), ...face]);
  };
  const parts: SolidPart[] = [k.half
    ? { id: 'casting', role: 'work', ...(warm > 0.01 ? { tint: ['hot', 0.85 * warm * (1 - 0.45 * u)] as [SolidRole, number] } : {}), edges: false, mesh: body() }
    : { id: 'casting', role: 'work', ...(warm > 0.01 ? { tint: [u < 0.5 ? 'melt' : 'hot', u < 0.5 ? 1 - 0.8 * u : 0.6 * warm] as [SolidRole, number] } : {}), ...(o.clear ? { opacity: 1 - 0.62 * ramp(u, 0.1, 0.7) } : {}), edges: false, mesh: steps(k, list) }];
  if (k.half && u < c.f.uSolid) {
    const cut = [outside(cav, gate), ...cores, ...holes, ...(o.strips ? [] : voids[0]?.B ?? [])];
    for (const [id, role, T, z] of [['mush', 'mush', 0.86, 0.5], ['melt', 'melt', 0.94, 0.9]] as const) {
      const l = line(T);
      if (l.length) parts.push({ id, role, edges: false, mesh: carve(k, [weave(l)], cut, 0.02, z) });
    }
  }
  // the cavity in the casting has the colour of the defect; the sunken cup is only dark
  const inCup = (l: readonly Pt[]) => Math.max(...l.map((q) => q.x)) < Math.min(...cav.map((q) => q.x)) + 2;
  for (const [id, role, l] of [['cavity', o.shrink ?? 'rubber', pipes.filter((q) => !inCup(q))], ['cup', 'rubber', pipes.filter(inCup)]] as const) if (l.length) parts.push({ id, role, edges: false, mesh: k.half ? carve(k, [weave(l)], [], -DG + 0.2, -DG + 2) : carve(k, [weave(l)], [], -DG, DG) });
  return parts.filter((q) => q.mesh.indices.length > 0);
}

/** Both moulds on one table with the headings of the drawing. */
export function pair3d(name: string, o: SolidOptions, titles: [string, string], col: (good: boolean, k: Kit) => { parts: SolidPart[]; labels?: Body['labels']; vectors?: Body['vectors'] }, block = false): Body {
  const cols = [false, true].map((good) => ({ good, k: column(good, o.cutaway), ...col(good, column(good, o.cutaway)) }));
  const w = kit3d(1, 0, 160, false);
  const z = o.cutaway ? 0 : DF;
  return {
    name,
    parts: [
      ...cols.flatMap((c) => named(c.good, c.parts)),
      { id: 'table', role: 'frame', mesh: slab(w, -392, MY1, 392, MY1 + 10, -DF - 26, block ? TABLE : z + 30) },
    ],
    vectors: cols.flatMap((c) => c.vectors ?? []),
    labels: [...cols.map((c, i) => label(c.k.at(150, MY0, -DF), titles[i])), ...cols.flatMap((c) => c.labels ?? [])],
    viewDir: V(0.1, 0.42, 0.9),
  };
}
