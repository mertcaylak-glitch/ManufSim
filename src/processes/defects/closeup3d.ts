/** Enlarged samples of sand, melt and crystals that stand on the table in front of the moulds (px; not to the scale of the mould). */
import { carve } from '../../core/carve3d';
import type { Pt } from '../../core/geometry2d';
import type { Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, Q, cone, many } from '../../core/parts3d';
import { quad, slab } from '../../core/pieces3d';
import { mergeMeshes, translateMesh, type Instance, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { P, hash } from '../../core/tech';
import { MY1 } from './foundry';
import { ramp, smooth } from './parts';

/** Window of the sample on the sheet and its depth. */
export const WIN = { x0: 106, x1: 262, y0: MY1 - 80, y1: MY1 - 5, z0: 98, z1: 116 };
const { x0, x1, y0, y1, z0, z1 } = WIN;

const rack = (k: Kit): SolidPart => ({ id: 'sample-frame', role: 'frame', mesh: mergeMeshes([slab(k, x0 - 4, y0 - 4, x1 + 4, y1 + 5, z0 - 4, z0), slab(k, x0 - 4, y0 - 4, x0, y1 + 5, z0, z1 + 3), slab(k, x1, y0 - 4, x1 + 4, y1 + 5, z0, z1 + 3), slab(k, x0, y1, x1, y1 + 5, z0, z1 + 3)]) });
/** Melt that becomes solid: its glow fades on the solid metal. */
const metal = (s: number, mesh: TriangleMesh): SolidPart[] => [
  ...(s > 0 ? [{ id: 'sample-metal', role: 'work' as const, edges: false, mesh }] : []),
  ...(s < 1 ? [{ id: 'sample-melt', role: 'melt' as const, ...(s > 0 ? { opacity: 1 - s } : {}), edges: false, mesh: s > 0 ? translateMesh(mesh, 0, 0, 0.2) : mesh }] : []),
];

/** Grains in layers above the height y; `drop` lifts the loose ones away. */
function grains(k: Kit, r: number, pitch: number, y: number, keep: (q: { x: number; y: number }) => boolean = () => true): Instance[] {
  const out: Instance[] = [];
  const rows = Math.floor((y - y0 - r) / (pitch * 0.86)) + 1;
  const deep = Math.max(1, Math.round((z1 - z0) / pitch));
  for (let j = 0; j < rows; j++) for (let d = 0; d < deep; d++) for (let i = 0; i <= (x1 - x0) / pitch; i++) {
    const n = i + 40 * j + 900 * d;
    const q = { x: x0 + r + (i + ((j + d) % 2) / 2) * pitch + pitch * 0.12 * (hash(n, 1) - 0.5), y: y - r - j * pitch * 0.86 };
    if (q.x > x1 - r || q.y < y0 + r * 0.4 || !keep(q)) continue;
    out.push({ at: k.at(q.x, q.y, z1 - r - d * pitch * 0.9), s: r * (0.96 + 0.12 * hash(n, 2)), l: 0.86 + 0.3 * hash(n, 6), dir: { x: hash(n, 3) - 0.5, y: hash(n, 4) - 0.5, z: hash(n, 5) - 0.4 } });
  }
  return out;
}

/** Sand over the melt: water and steam press into the metal, or the gas leaves through open pores. */
export function poreSample(k: Kit, good: boolean, p: number, u: number): SolidPart[] {
  const ym = y1 - 24;
  const t = p * 6;
  const wet = p > 0.2 && u < 0.3;
  const swell = (i: number) => smooth(((t * 1.4 + i * 0.37) % 1) ** 0.8);
  const caps = good || p <= 0.2 ? [] : [0, 1, 2, 3, 4].map((i) => ({ at: k.at(x0 + 18 + i * 30, ym, z1 - 5), s: (3 + 5.5 * lerp(swell(i), 1, ramp(u, 0, 0.3))) * ramp(p, 0.2, 0.3) }));
  const rising = good && wet ? Array.from({ length: 26 }, (_, i) => { const s = (t * 1.6 + hash(i, 1)) % 1; return { at: k.at(x0 + 10 + (i * 5.6 + 3 * Math.sin(8 * s + i)) % (x1 - x0 - 20), lerp(ym, y0 - 8, s), z1 - 1 - 6 * hash(i, 2)), s: 1.5 * clamp(4 * Math.min(s, 1 - s), 0.05, 1) }; }) : [];
  return [
    rack(k),
    ...metal(ramp(u, 0, 0.45), slab(k, x0, ym, x1, y1, z0, z1)),
    many('sample-grains', 'sand', BALL, grains(k, good ? 5 : 6.1, good ? 13.4 : 12.4, ym)),
    ...(good ? [] : [{ id: 'sample-water', role: 'fluid' as const, opacity: 0.45, edges: false, mesh: slab(k, x0, y0 + 4, x1, ym - 0.4, z0, z1 - 4) }]),
    ...(caps.length ? [many('sample-gas', 'glass', BALL, caps, 0.85)] : []),
    ...(rising.length ? [many('sample-gas', 'glass', BALL, rising, 0.85)] : []),
  ];
}

/** Crystals that grow from the mould wall into the melt, with the gas they push into their gaps. */
export function crystalSample(k: Kit, good: boolean, u: number, p: number): SolidPart[] {
  const wall = y0 + 10;
  const L = 60 * Math.min(1, u * 1.25) ** 0.6;
  const pitch = 22;
  const xs = Array.from({ length: 7 }, (_, i) => x0 + 12 + i * pitch);
  const zc = z0 + 11;
  const stems = L < 2 ? [] : xs.flatMap((x, i) => {
    const l = Math.min(L * (0.9 + 0.2 * hash(i, 5)), y1 - wall - 1);
    const arms = Array.from({ length: Math.floor(l / 8) }, (_, j) => (j + 1) * 8).flatMap((s, j) => { const r = Math.min(9, (l - s) * 0.6); return r < 1.5 ? [] : [[-1, 0], [1, 0], [0, 1]].map(([a, b]) => cone(k, Q(x, wall + s, zc), Q(x + a * r, wall + s + r * 0.4, zc + b * r * 0.8), 1.7, 0.5, 5 + (j % 2))); });
    return [cone(k, Q(x, wall, zc), Q(x, wall + l, zc), 3.4, 0.6, 10), ...arms];
  });
  const gap = (x: number) => { const i = clamp(Math.round((x - xs[0]) / pitch - 0.5), 0, 5); return xs[0] + (i + 0.5) * pitch; };
  const front = wall + L;
  const gas = Array.from({ length: good ? 9 : 64 }, (_, i) => {
    const [x, y] = [x0 + 5 + (x1 - x0 - 10) * hash(i, 1) + 2.4 * Math.sin(p * 30 + i), wall + 8 + (y1 - wall - 12) * hash(i, 2) + 2 * Math.cos(p * 24 + 2 * i)];
    const s = ramp(front - y, -12, 20);
    const k1 = (1 - ramp(s, 0.7, 1)) * (1 - ramp(u, 0.7, 0.95));
    return { at: k.at(lerp(x, gap(x), s), y, z0 + 13 + 4 * hash(i, 3)), s: 1.7 * k1 };
  }).filter((q) => q.s > 0.1);
  const pores = good ? [] : xs.slice(0, 6).map((x, i) => { const y = wall + 14 + 10 * hash(i, 3); return { at: k.at(x + pitch / 2, y, z0 + 13), s: 4.8 * smooth(ramp(L, 12 + 9 * hash(i, 3), 44)), l: 1.7, dir: { x: 0, y: 1, z: 0 } }; }).filter((q) => q.s > 0.2);
  return [
    rack(k),
    { id: 'sample-sand', role: 'sand', edges: false, mesh: slab(k, x0, y0, x1, wall, z0, z1) },
    ...metal(ramp(u, 0.6, 1), slab(k, x0, wall, x1, y1, z0, z0 + 10)),
    ...(stems.length ? [{ id: 'sample-crystals', role: 'work' as const, edges: false, mesh: mergeMeshes(stems) }] : []),
    ...(gas.length ? [many('sample-gas', 'mandrel', BALL, gas)] : []),
    ...(pores.length ? [many('sample-pores', 'crack', BALL, pores)] : []),
  ];
}

/** Metal at the sand surface: it runs into wide pores, or the fine sand with its wash holds it back. */
export function grainSample(k: Kit, good: boolean, wet: number, v: number, solid: number, loose: number): SolidPart[] {
  const ys = y1 - 16;
  const [r, pitch] = good ? [2.9, 6.2] : [6.3, 13.6];
  const front = (x: number) => {
    const s = ((x - x0) / (x1 - x0)) * 352;
    return good ? ys : ys - 46 * v * Math.max(0.05, 0.5 + 0.3 * Math.sin(s * 0.041 + 1) + 0.26 * Math.sin(s * 0.113 + 2.4) + 0.12 * Math.sin(s * 0.21));
  };
  const top: Pt[] = linspace(x0, x1, 60).map((x) => P(x, v > 0 ? front(x) : lerp(y1 - 0.5, ys, wet)));
  const coat = good ? 3.4 : 0;
  const list = grains(k, r, pitch, ys - coat);
  const held = (q: Instance) => !good && 160 - q.at.y > front(q.at.x + (good ? -8 : 372)) - 1;
  const [fast, free] = [list.filter(held), list.filter((q) => !held(q))];
  const gone = loose > 0.97;
  return [
    rack(k),
    ...(wet > 0.02 ? metal(solid, carve(k, [[...top, P(x1, y1), P(x0, y1)]], [], z0, z1 - (good ? 0 : 5))) : []),
    ...(good && !gone ? [{ id: 'sample-wash', role: 'ceramic' as const, ...(loose > 0 ? { opacity: 1 - loose } : {}), edges: false, mesh: carve(k, [quad(x0, ys - coat, x1, ys)], [], z0, z1 + 0.4) }] : []),
    ...(fast.length ? [many('sample-held', 'sand', BALL, fast)] : []),
    ...(free.length && !gone ? [many('sample-grains', 'sand', BALL, free, loose > 0 ? 1 - loose : undefined)] : []),
  ];
}
